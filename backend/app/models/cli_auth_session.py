"""CliAuthSession model — backs the OAuth 2.0 device authorization flow (Wave 2)."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel

from app.core.utils import utcnow


class CliAuthSession(SQLModel, table=True):
    __tablename__ = "cli_auth_sessions"

    id: Optional[int] = Field(default=None, primary_key=True)
    # 64 hex chars — long opaque secret held by the CLI for polling.
    device_code: str = Field(nullable=False, unique=True, index=True)
    # 8 chars, normalized (no dash, uppercase) — entered/displayed by user.
    user_code: str = Field(nullable=False, unique=True, index=True)
    device_name: str = Field(nullable=False)
    client_version: Optional[str] = Field(default=None)
    # Set on approve.
    user_id: Optional[int] = Field(default=None, foreign_key="users.id", index=True)
    api_key_id: Optional[int] = Field(default=None, foreign_key="api_keys.id", index=True)
    # Plain APIKey value, stored only between approve and the first successful
    # poll. Cleared (set NULL) once the CLI consumes it.
    issued_token: Optional[str] = Field(default=None)
    # pending / approved / denied / expired / consumed
    status: str = Field(default="pending", nullable=False, index=True)
    expires_at: datetime = Field(nullable=False)
    approved_at: Optional[datetime] = Field(default=None)
    consumed_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
