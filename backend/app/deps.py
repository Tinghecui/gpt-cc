"""FastAPI dependencies: current user from JWT, internal-token guard."""

from __future__ import annotations

import hmac

from fastapi import Depends, Header, Request
from sqlmodel import Session, select

from app.config import settings
from app.core import auth as auth_core
from app.core import errors
from app.db import get_session
from app.models.user import User


def _extract_bearer_token(request: Request) -> str:
    auth_header = request.headers.get("authorization") or request.headers.get("Authorization")
    if not auth_header:
        raise errors.unauthorized("Missing Authorization header")
    parts = auth_header.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise errors.unauthorized("Invalid Authorization header")
    token = parts[1].strip()
    if not token:
        raise errors.unauthorized("Empty token")
    return token


def get_current_user(
    request: Request,
    session: Session = Depends(get_session),
) -> User:
    token = _extract_bearer_token(request)
    payload = auth_core.decode_access_token(token)
    if not payload:
        raise errors.unauthorized("Invalid or expired token")
    sub = payload.get("sub")
    if not sub:
        raise errors.unauthorized("Token missing subject")
    try:
        user_id = int(sub)
    except (TypeError, ValueError):
        raise errors.unauthorized("Token subject malformed")
    user = session.get(User, user_id)
    if not user:
        raise errors.unauthorized("User no longer exists")
    if user.status != "active":
        raise errors.forbidden("User is not active")
    return user


def require_internal_token(
    x_internal_token: str | None = Header(default=None, alias="X-Internal-Token"),
) -> None:
    if not x_internal_token or not hmac.compare_digest(x_internal_token, settings.internal_token):
        raise errors.invalid_api_key("Invalid internal token")


def require_admin_user(
    user: User = Depends(get_current_user),
) -> User:
    """Require user to be an admin (plan='admin' or status contains admin flag).

    For MVP, we check if plan == 'admin'. In production, this would be a
    separate role field on the User model.
    """
    # Check if user has admin privileges (plan == 'admin' for MVP)
    if user.plan != "admin":
        raise errors.forbidden("Admin access required")
    return user
