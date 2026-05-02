"""/internal/* - endpoints called by LiteLLM hook."""

from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from app.config import settings
from app.core import auth as auth_core
from app.core import errors
from app.core.crypto import decrypt_token, try_decrypt_token
from app.core.envelope import ok
from app.core.utils import utcnow
from app.db import get_session
from app.deps import require_internal_token
from app.models.api_key import ApiKey
from app.models.usage_record import UsageRecord
from app.models.user import User
from app.schemas import (
    AcquireSessionRequest,
    AcquireSessionResponse,
    ProxyInfo,
    RecordUsageRequest,
    ReleaseSessionRequest,
    VerifyKeyRequest,
)
from cryptography.fernet import InvalidToken

try:
    from app.models.claude_account import ClaudeAccount
except ImportError:
    ClaudeAccount = None  # type: ignore

try:
    from app.models.proxy import Proxy
except ImportError:
    Proxy = None  # type: ignore

try:
    from app.core.pool import select_account, select_proxy
except ImportError:
    select_account = None  # type: ignore
    select_proxy = None  # type: ignore

router = APIRouter(
    prefix="/internal",
    tags=["internal"],
    dependencies=[Depends(require_internal_token)],
)


@router.post("/verify-key")
def verify_key(
    payload: VerifyKeyRequest,
    session: Session = Depends(get_session),
):
    plain = (payload.key or "").strip()
    if not plain.startswith("rcl_"):
        raise errors.invalid_api_key()
    key_hash = auth_core.hash_api_key(plain)
    record = session.exec(select(ApiKey).where(ApiKey.key_hash == key_hash)).first()
    if not record or record.revoked_at is not None:
        raise errors.invalid_api_key()
    user = session.get(User, record.user_id)
    if not user or user.status != "active":
        raise errors.invalid_api_key()
    return ok({
        "user_id": user.id,
        "api_key_id": record.id,
        "plan": user.plan,
        "allowed": True,
    })

@router.post("/record-usage")
def record_usage(
    payload: RecordUsageRequest,
    session: Session = Depends(get_session),
):
    user = session.get(User, payload.user_id)
    if not user:
        raise errors.not_found("User not found")

    api_key: ApiKey | None = None
    if payload.api_key_id is not None:
        api_key = session.get(ApiKey, payload.api_key_id)
        if api_key and api_key.user_id != user.id:
            api_key = None

    now = utcnow()
    record = UsageRecord(
        user_id=user.id,
        api_key_id=api_key.id if api_key else None,
        requested_model=payload.requested_model,
        target_model=payload.target_model,
        input_tokens=payload.input_tokens,
        output_tokens=payload.output_tokens,
        cache_read_input_tokens=payload.cache_read_input_tokens,
        cache_creation_input_tokens=payload.cache_creation_input_tokens,
        latency_ms=payload.latency_ms,
        status=payload.status,
        created_at=now,
    )
    session.add(record)

    if api_key is not None:
        api_key.last_used_at = now
        session.add(api_key)

    session.commit()
    return ok(None)


@router.post("/acquire-session")
def acquire_session(
    payload: AcquireSessionRequest,
    session: Session = Depends(get_session),
):
    if ClaudeAccount is None:
        raise errors.internal_error("ClaudeAccount model not available")

    user = session.get(User, payload.user_id)
    if not user or user.status != "active":
        raise errors.unauthorized("User not found or inactive")

    subscription_expires = getattr(user, "subscription_expires_at", None)
    if subscription_expires and subscription_expires < utcnow():
        raise errors.subscription_expired()

    if select_account is not None:
        account = select_account(session, payload.model, user.plan)
    else:
        now = utcnow()
        stmt = (
            select(ClaudeAccount)
            .where(
                ClaudeAccount.status == "active",
                (ClaudeAccount.cooldown_until.is_(None)) | (ClaudeAccount.cooldown_until <= now),
                (ClaudeAccount.daily_limit == 0) | (ClaudeAccount.daily_used < ClaudeAccount.daily_limit),
            )
            .order_by(ClaudeAccount.last_used_at.asc())
        )
        account = session.exec(stmt).first()

    if not account:
        raise errors.no_available_account()

    proxy_info = None
    if Proxy is not None:
        if select_proxy is not None:
            proxy = select_proxy(session, account)
        else:
            stmt = (
                select(Proxy)
                .where(Proxy.status == "active")
                .order_by(Proxy.priority.desc(), Proxy.last_used_at.asc())
            )
            proxy = session.exec(stmt).first()

        if proxy:
            auth = None
            if proxy.username:
                password = try_decrypt_token(proxy.password) if proxy.password else ""
                auth = proxy.username + ":" + password

            proxy_info = ProxyInfo(
                protocol=proxy.protocol,
                host=proxy.host,
                port=proxy.port,
                auth=auth,
            )

            proxy.last_used_at = utcnow()
            session.add(proxy)

    # CODE-2 fix: use decrypt_token() (raises) instead of try_decrypt_token (silent).
    try:
        decrypted_token = decrypt_token(account.session_token)
    except InvalidToken:
        raise errors.internal_error("Account token decryption failed")

    account.last_used_at = utcnow()
    session.add(account)
    session.commit()

    return ok(AcquireSessionResponse(
        account_id=account.id,
        session_token=decrypted_token,
        proxy=proxy_info,
    ).model_dump(mode="json"))

@router.post("/release-session")
def release_session(
    payload: ReleaseSessionRequest,
    session: Session = Depends(get_session),
):
    if ClaudeAccount is None:
        raise errors.internal_error("ClaudeAccount model not available")

    account = session.get(ClaudeAccount, payload.account_id)
    if not account:
        return ok(None)

    now = utcnow()

    if payload.success:
        account.daily_used += payload.tokens_used
        account.error_count = 0
        account.last_error = None
    else:
        # CODE-3 fix: align error handling with pool.mark_account_used().
        account.error_count += 1
        account.last_error = payload.error_code or "unknown_error"

        if payload.error_code in {"token_revoked", "unauthorized", "invalid_token"}:
            # Permanent failure: token is no longer valid.
            account.status = "revoked"
        elif account.error_count >= settings.account_max_errors:
            # Threshold reached: enter cooldown (not revoked).
            account.status = "cooldown"
            account.cooldown_until = now + timedelta(seconds=settings.account_cooldown_seconds)
        # else: single transient error - only count incremented, status unchanged.

    account.updated_at = now
    session.add(account)
    session.commit()

    return ok(None)
