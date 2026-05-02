"""Auth primitives: password hashing, JWT, email codes, API key generation."""

from __future__ import annotations

import base64
import hashlib
import secrets
from datetime import timedelta
from typing import Any, Optional

from jose import JWTError, jwt
from passlib.context import CryptContext
from passlib.exc import UnknownHashError

from app.config import settings
from app.core.utils import utcnow


# ---------------------------------------------------------------------------
# Password hashing (argon2id)
# ---------------------------------------------------------------------------

_pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")


def hash_password(plain: str) -> str:
    return _pwd_context.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _pwd_context.verify(plain, hashed)
    except (ValueError, TypeError, UnknownHashError):
        return False


# ---------------------------------------------------------------------------
# JWT (HS256)
# ---------------------------------------------------------------------------


def create_access_token(*, sub: str, email: str) -> str:
    now = utcnow()
    payload = {
        "sub": str(sub),
        "email": email,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=settings.jwt_expire_days)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> Optional[dict[str, Any]]:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError:
        return None


# ---------------------------------------------------------------------------
# Email verification codes
# ---------------------------------------------------------------------------


def generate_email_code() -> str:
    """6-digit numeric code as a zero-padded string."""
    n = secrets.randbelow(1_000_000)
    return f"{n:06d}"


def hash_email_code(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# API keys: rcl_<32 base32 chars>
# ---------------------------------------------------------------------------


def generate_api_key() -> str:
    """`rcl_` + 32 base32 chars (uppercase, no padding). 20 random bytes -> 32 b32 chars."""
    raw = secrets.token_bytes(20)
    body = base64.b32encode(raw).decode("ascii").rstrip("=")
    return f"rcl_{body}"


def hash_api_key(plain: str) -> str:
    return hashlib.sha256(plain.encode("utf-8")).hexdigest()


def mask_api_key(plain: str) -> str:
    """`rcl_xxxx...xxxx` — first 4 + last 4 of the body part."""
    if not plain.startswith("rcl_"):
        return plain
    body = plain[len("rcl_"):]
    if len(body) <= 8:
        return plain
    return f"rcl_{body[:4]}...{body[-4:]}"


def api_key_prefix(plain: str) -> str:
    """First 8 characters of the plain key (e.g. `rcl_AAAA`)."""
    return plain[:8]
