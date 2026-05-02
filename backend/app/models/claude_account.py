"""ClaudeAccount model — Claude Max account pool for request routing."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Index
from sqlmodel import Field, SQLModel

from app.core.utils import ensure_aware, utcnow


class ClaudeAccount(SQLModel, table=True):
    """
    Claude Max account with OAuth session token.

    Status state machine:
    - active: Available for requests
    - suspended: Manually paused by admin
    - revoked: Token expired/invalid (needs re-login)
    - cooldown: Temporarily unavailable due to rate limit/errors
    """

    __tablename__ = "claude_accounts"
    __table_args__ = (
        Index("ix_claude_accounts_status_cooldown_until", "status", "cooldown_until"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(unique=True, nullable=False, index=True)
    display_name: Optional[str] = Field(default=None)
    session_token: str = Field(nullable=False)  # Encrypted with Fernet
    organization_id: Optional[str] = Field(default=None)
    status: str = Field(default="active", nullable=False, index=True)
    tier: str = Field(default="max", nullable=False)  # max / pro
    daily_limit: int = Field(default=0)  # 0 = unlimited
    daily_used: int = Field(default=0)
    daily_reset_at: Optional[datetime] = Field(default=None)
    last_used_at: Optional[datetime] = Field(default=None)
    last_error: Optional[str] = Field(default=None)
    error_count: int = Field(default=0)
    cooldown_until: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=utcnow, nullable=False)

    def is_available(self, now: Optional[datetime] = None) -> bool:
        """Check if account is available for requests."""
        if now is None:
            now = utcnow()

        if self.status != "active":
            return False

        # Check cooldown
        if self.cooldown_until and now < ensure_aware(self.cooldown_until):
            return False

        # Check daily limit (0 = unlimited)
        if self.daily_limit > 0 and self.daily_used >= self.daily_limit:
            return False

        return True

    def usage_ratio(self) -> float:
        """Return usage ratio for load balancing (0.0 to 1.0)."""
        if self.daily_limit <= 0:
            return 0.0
        return self.daily_used / self.daily_limit
