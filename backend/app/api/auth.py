"""/api/auth/* — register / login / logout flows."""

from __future__ import annotations

import hmac
import logging
from datetime import datetime, timedelta

from app.core.utils import ensure_aware, utcnow

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

logger = logging.getLogger(__name__)

from app.config import settings
from app.core import auth as auth_core
from app.core import errors, rate_limit
from app.core.envelope import ok
from app.db import get_session
from app.models.email_code import EmailCode
from app.models.user import User
from app.schemas import (
    AuthTokenResponse,
    EmailCodeRequest,
    LoginRequest,
    RegisterRequest,
    UserOut,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


EMAIL_CODE_TTL_SECONDS = 600  # 10 minutes
EMAIL_CODE_COOLDOWN_SECONDS = 60

LOGIN_MAX_ATTEMPTS = 5
LOGIN_WINDOW_SECONDS = 60


def _user_to_out(user: User) -> dict:
    return UserOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        plan=user.plan,
        status=user.status,
        created_at=user.created_at,
    ).model_dump(mode="json")


def _normalize_email(email: str) -> str:
    return email.strip().lower()


@router.post("/register/email-code")
def request_register_code(
    payload: EmailCodeRequest,
    session: Session = Depends(get_session),
):
    email = _normalize_email(payload.email)
    rate_key = f"register:{email}"

    if not rate_limit.check_and_mark(rate_key, EMAIL_CODE_COOLDOWN_SECONDS):
        wait = rate_limit.seconds_until_allowed(rate_key, EMAIL_CODE_COOLDOWN_SECONDS)
        raise errors.email_code_too_frequent(
            f"Please wait {wait} seconds before requesting another code"
        )

    # Invalidate any previous active codes for the same (email, purpose).
    now = utcnow()
    stmt = select(EmailCode).where(
        EmailCode.email == email,
        EmailCode.purpose == "register",
        EmailCode.consumed_at.is_(None),
    )
    for old in session.exec(stmt).all():
        old.consumed_at = now
        session.add(old)

    code = auth_core.generate_email_code()
    record = EmailCode(
        email=email,
        purpose="register",
        code_hash=auth_core.hash_email_code(code),
        expires_at=now + timedelta(seconds=EMAIL_CODE_TTL_SECONDS),
        created_at=now,
    )
    session.add(record)
    session.commit()

    if settings.is_dev:
        logger.debug("[EMAIL] register code for %s: %s", email, code)

    body: dict = {"ttl": EMAIL_CODE_TTL_SECONDS}
    if settings.is_dev:
        body["dev_code"] = code
    return ok(body)


@router.post("/register")
def register(
    payload: RegisterRequest,
    session: Session = Depends(get_session),
):
    email = _normalize_email(payload.email)
    if len(payload.password) < 8:
        raise errors.validation_error("Password must be at least 8 characters")

    # 1) email must not exist
    existing = session.exec(select(User).where(User.email == email)).first()
    if existing:
        raise errors.email_taken()

    # 2) verify code
    now = utcnow()
    stmt = (
        select(EmailCode)
        .where(
            EmailCode.email == email,
            EmailCode.purpose == "register",
            EmailCode.consumed_at.is_(None),
        )
        .order_by(EmailCode.created_at.desc())
    )
    record = session.exec(stmt).first()
    if not record:
        raise errors.email_code_invalid()
    if ensure_aware(record.expires_at) < now:
        raise errors.email_code_expired()
    if not hmac.compare_digest(record.code_hash, auth_core.hash_email_code(payload.code)):
        raise errors.email_code_invalid()

    # 3) create user
    display_name = email.split("@", 1)[0]
    user = User(
        email=email,
        password_hash=auth_core.hash_password(payload.password),
        display_name=display_name,
        status="active",
        plan="free",
        created_at=now,
        updated_at=now,
    )
    session.add(user)

    # 4) consume the code
    record.consumed_at = now
    session.add(record)
    session.commit()
    session.refresh(user)

    token = auth_core.create_access_token(sub=str(user.id), email=user.email)
    return ok(
        AuthTokenResponse(token=token, user=UserOut(**_user_to_out(user))).model_dump(mode="json")
    )


@router.post("/login")
def login(
    payload: LoginRequest,
    session: Session = Depends(get_session),
):
    email = _normalize_email(payload.email)

    if not rate_limit.check_and_mark_count(
        f"login:{email}", LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_SECONDS
    ):
        wait = rate_limit.seconds_until_count_allowed(
            f"login:{email}", LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_SECONDS
        )
        raise errors.email_code_too_frequent(
            f"Too many login attempts. Please wait {wait} seconds before trying again."
        )

    user = session.exec(select(User).where(User.email == email)).first()
    if not user:
        raise errors.invalid_credentials()
    if not auth_core.verify_password(payload.password, user.password_hash):
        raise errors.invalid_credentials()
    if user.status != "active":
        raise errors.forbidden("User is not active")

    token = auth_core.create_access_token(sub=str(user.id), email=user.email)
    return ok(
        AuthTokenResponse(token=token, user=UserOut(**_user_to_out(user))).model_dump(mode="json")
    )


@router.post("/logout")
def logout():
    # MVP: stateless — frontend just drops its token.
    return ok(None)
