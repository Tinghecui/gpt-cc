"""OAuth 2.0 Device Authorization Grant style CLI login (Wave 2 SPEC)."""

from __future__ import annotations

import secrets
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlmodel import Session, select

from app.config import settings
from app.core import auth as auth_core
from app.core import errors, rate_limit
from app.core.crypto import decrypt_token, encrypt_token
from app.core.envelope import ok
from app.core.utils import ensure_aware, utcnow
from app.db import get_session
from app.deps import get_current_user
from app.models.api_key import ApiKey
from app.models.cli_auth_session import CliAuthSession
from app.models.device import Device
from app.models.user import User
from app.schemas import (
    CliApproveRequest,
    CliApproveResponse,
    CliDescribeRequest,
    CliDescribeResponse,
    CliInitRequest,
    CliInitResponse,
    CliPollApprovedResponse,
    CliPollRequest,
    UserOut,
)

router = APIRouter(prefix="/api/cli/auth", tags=["cli-auth"])


SESSION_TTL_SECONDS = 600
POLL_INTERVAL_SECONDS = 2
USER_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
USER_CODE_LENGTH = 8
USER_CODE_RETRY_LIMIT = 5
CLI_POLL_MAX_PER_MINUTE = 30
CLI_DESCRIBE_MAX_PER_MINUTE = 30


def _normalize_user_code(raw: str) -> str:
    return raw.replace("-", "").replace(" ", "").strip().upper()


def _format_user_code(normalized: str) -> str:
    if len(normalized) >= 8:
        return normalized[:4] + "-" + normalized[4:]
    return normalized


def _generate_user_code() -> str:
    return "".join(secrets.choice(USER_CODE_ALPHABET) for _ in range(USER_CODE_LENGTH))


def _generate_unique_user_code(session: Session) -> str:
    for _ in range(USER_CODE_RETRY_LIMIT):
        candidate = _generate_user_code()
        existing = session.exec(
            select(CliAuthSession).where(CliAuthSession.user_code == candidate)
        ).first()
        if not existing:
            return candidate
    return secrets.token_hex(4).upper().replace("0", "2").replace("1", "3")[:USER_CODE_LENGTH]


def _user_to_out_dict(user: User) -> dict:
    return UserOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        plan=user.plan,
        status=user.status,
        created_at=user.created_at,
    ).model_dump(mode="json")

def _expire_if_needed(record: CliAuthSession, session: Session, now) -> bool:
    if ensure_aware(record.expires_at) < now and record.status in {"pending", "approved"}:
        record.status = "expired"
        record.issued_token = None
        session.add(record)
        session.commit()
        session.refresh(record)
        return True
    return False


@router.post("/init")
def cli_init(payload: CliInitRequest, session: Session = Depends(get_session)):
    now = utcnow()
    device_code = secrets.token_hex(32)
    user_code = _generate_unique_user_code(session)
    record = CliAuthSession(
        device_code=device_code,
        user_code=user_code,
        device_name=payload.device_name.strip(),
        client_version=(payload.client_version or "").strip() or None,
        status="pending",
        expires_at=now + timedelta(seconds=SESSION_TTL_SECONDS),
        created_at=now,
    )
    session.add(record)
    session.commit()
    session.refresh(record)
    formatted_code = _format_user_code(record.user_code)
    verification_uri = settings.frontend_origin.rstrip("/") + "/cli-auth?code=" + formatted_code
    body = CliInitResponse(
        device_code=record.device_code,
        user_code=formatted_code,
        verification_uri=verification_uri,
        expires_in=SESSION_TTL_SECONDS,
        interval=POLL_INTERVAL_SECONDS,
    ).model_dump(mode="json")
    return ok(body)


@router.post("/poll")
def cli_poll(payload: CliPollRequest, request: Request, session: Session = Depends(get_session)):
    client_ip = request.client.host if request.client else "unknown"
    if not rate_limit.check_and_mark_count(
        f"cli_poll:{client_ip}", CLI_POLL_MAX_PER_MINUTE, 60
    ):
        wait = rate_limit.seconds_until_count_allowed(
            f"cli_poll:{client_ip}", CLI_POLL_MAX_PER_MINUTE, 60
        )
        raise errors.rate_limit_exceeded(
            f"Too many poll requests. Please wait {wait} seconds."
        )
    record = session.exec(
        select(CliAuthSession).where(CliAuthSession.device_code == payload.device_code)
    ).first()
    if not record:
        raise errors.cli_session_not_found("Unknown device_code")
    now = utcnow()
    _expire_if_needed(record, session, now)
    status = record.status
    if status == "pending":
        raise errors.authorization_pending("User has not yet approved")
    if status == "denied":
        raise errors.cli_session_denied("Authorization was denied by the user")
    if status == "expired":
        raise errors.cli_session_expired("Authorization session has expired")
    if status == "consumed":
        raise errors.cli_session_already_consumed("Authorization session has already been used")
    if status == "approved" and record.issued_token:
        plain_token = decrypt_token(record.issued_token)
        user_id = record.user_id
        record.status = "consumed"
        record.consumed_at = now
        record.issued_token = None
        session.add(record)
        session.commit()
        session.refresh(record)
        user = session.get(User, user_id) if user_id is not None else None
        if not user:
            raise errors.internal_error("Approved session has no associated user")
        body = CliPollApprovedResponse(
            token=plain_token,
            user=UserOut(**_user_to_out_dict(user)),
        ).model_dump(mode="json")
        return ok(body)
    raise errors.cli_session_already_consumed("Authorization session has already been used")


@router.post("/describe")
def cli_describe(payload: CliDescribeRequest, request: Request, session: Session = Depends(get_session)):
    client_ip = request.client.host if request.client else "unknown"
    if not rate_limit.check_and_mark_count(
        f"cli_describe:{client_ip}", CLI_DESCRIBE_MAX_PER_MINUTE, 60
    ):
        wait = rate_limit.seconds_until_count_allowed(
            f"cli_describe:{client_ip}", CLI_DESCRIBE_MAX_PER_MINUTE, 60
        )
        raise errors.rate_limit_exceeded(
            f"Too many describe requests. Please wait {wait} seconds."
        )
    normalized = _normalize_user_code(payload.user_code)
    if not normalized:
        raise errors.cli_session_not_found("Invalid user_code")
    record = session.exec(
        select(CliAuthSession).where(CliAuthSession.user_code == normalized)
    ).first()
    if not record:
        raise errors.cli_session_not_found("Unknown user_code")
    now = utcnow()
    _expire_if_needed(record, session, now)
    body = CliDescribeResponse(
        user_code=_format_user_code(record.user_code),
        device_name=record.device_name,
        client_version=record.client_version,
        status=record.status,
        expires_at=record.expires_at,
        created_at=record.created_at,
    ).model_dump(mode="json")
    return ok(body)

@router.post("/approve")
def cli_approve(
    payload: CliApproveRequest,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    normalized = _normalize_user_code(payload.user_code)
    if not normalized:
        raise errors.cli_session_not_found("Invalid user_code")
    record = session.exec(
        select(CliAuthSession).where(CliAuthSession.user_code == normalized)
    ).first()
    if not record:
        raise errors.cli_session_not_found("Unknown user_code")
    now = utcnow()

    if payload.decision == "deny":
        if ensure_aware(record.expires_at) < now and record.status in {"pending", "approved"}:
            record.status = "expired"
            record.issued_token = None
            session.add(record)
            session.commit()
            session.refresh(record)
            return ok(CliApproveResponse(
                user_code=_format_user_code(record.user_code),
                status=record.status,
            ).model_dump(mode="json"))
        if record.status == "pending":
            record.status = "denied"
            record.issued_token = None
            session.add(record)
            session.commit()
            session.refresh(record)
        return ok(CliApproveResponse(
            user_code=_format_user_code(record.user_code),
            status=record.status,
        ).model_dump(mode="json"))

    if ensure_aware(record.expires_at) < now:
        if record.status in {"pending", "approved"}:
            record.status = "expired"
            record.issued_token = None
            session.add(record)
            session.commit()
        raise errors.cli_session_expired("Authorization session has expired")

    if record.status != "pending":
        if record.status == "denied":
            raise errors.cli_session_denied("Authorization was denied by the user")
        if record.status == "expired":
            raise errors.cli_session_expired("Authorization session has expired")
        raise errors.cli_session_already_consumed("Authorization session is no longer pending")

    # Device quota check
    device_count = len(
        session.exec(
            select(Device).where(Device.user_id == user.id)
        ).all()
    )
    if device_count >= user.max_devices:
        raise errors.device_limit_reached(
            f"Device limit reached ({user.max_devices})"
        )

    plain = auth_core.generate_api_key()
    api_key = ApiKey(
        user_id=user.id,
        name=("CLI: " + record.device_name)[:64],
        key_hash=auth_core.hash_api_key(plain),
        key_prefix=auth_core.api_key_prefix(plain),
        masked=auth_core.mask_api_key(plain),
        created_at=now,
    )
    session.add(api_key)

    # CODE-1 fix: create Device row so devices table is populated.
    device = Device(
        user_id=user.id,
        api_key_id=None,  # filled after flush assigns api_key.id
        device_name=record.device_name,
        created_at=now,
    )
    session.add(device)

    # Flush to get api_key.id without committing yet.
    session.flush()

    # Wire FK now that api_key.id is known.
    device.api_key_id = api_key.id
    session.add(device)

    record.user_id = user.id
    record.api_key_id = api_key.id
    record.status = "approved"
    record.approved_at = now
    record.issued_token = encrypt_token(plain)
    session.add(record)

    # Single atomic commit: api_key + device + session state change.
    session.commit()
    session.refresh(record)

    return ok(CliApproveResponse(
        user_code=_format_user_code(record.user_code),
        status=record.status,
    ).model_dump(mode="json"))
