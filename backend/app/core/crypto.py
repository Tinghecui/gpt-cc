"""Fernet encryption for sensitive fields (session_token, proxy password)."""

from __future__ import annotations

import base64
import hashlib
import logging

from cryptography.fernet import Fernet, InvalidToken
from functools import lru_cache

from app.config import settings

logger = logging.getLogger(__name__)

# Deterministic dev-only seed — NOT for production use
_DEV_SEED = b"reclaude-dev-only-not-for-production"


@lru_cache(maxsize=1)
def _get_fernet() -> Fernet:
    """Get Fernet instance, creating key if not configured."""
    key = settings.account_encryption_key
    if not key:
        # In dev mode, use a deterministic key for convenience
        # In production, this MUST be set via env var
        if settings.is_dev:
            # Generate a stable dev key derived from a fixed seed
            # (not secure, just for local testing — consistent across restarts)
            key = base64.urlsafe_b64encode(hashlib.sha256(_DEV_SEED).digest()).decode()
        else:
            raise ValueError(
                "ACCOUNT_ENCRYPTION_KEY must be set in production. "
                "Generate with: python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'"
            )
    return Fernet(key.encode() if isinstance(key, str) else key)


def encrypt_token(plaintext: str) -> str:
    """
    Encrypt a sensitive token (e.g., session_token).

    Args:
        plaintext: The token to encrypt

    Returns:
        Base64-encoded encrypted string
    """
    if not plaintext:
        return ""
    fernet = _get_fernet()
    return fernet.encrypt(plaintext.encode()).decode()


def decrypt_token(ciphertext: str) -> str:
    """
    Decrypt a sensitive token.

    Args:
        ciphertext: Base64-encoded encrypted string

    Returns:
        Decrypted plaintext

    Raises:
        InvalidToken: If decryption fails (wrong key or corrupted data)
    """
    if not ciphertext:
        return ""
    fernet = _get_fernet()
    return fernet.decrypt(ciphertext.encode()).decode()


def try_decrypt_token(ciphertext: str, default: str = "") -> str:
    """
    Attempt to decrypt a token, returning default on failure.

    Useful when you're not sure if the token is encrypted or plaintext.
    """
    if not ciphertext:
        return default
    try:
        return decrypt_token(ciphertext)
    except InvalidToken:
        return default
    except Exception as e:
        # Log unexpected errors but still return default for graceful degradation
        logger.exception("Unexpected error during token decryption: %s", e)
        return default


def generate_encryption_key() -> str:
    """Generate a new Fernet encryption key."""
    return Fernet.generate_key().decode()
