"""RequestLog model — extended request logging with account/proxy tracking."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel

from app.core.utils import utcnow


class RequestLog(SQLModel, table=True):
    """
    Extended request log capturing account pool and proxy usage.

    Status values:
    - ok: Request completed successfully
    - error: Generic error
    - rate_limited: Hit rate limit
    - account_error: Account-specific error (token revoked, etc.)
    """

    __tablename__ = "request_logs"

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", nullable=False, index=True)
    api_key_id: Optional[int] = Field(default=None, foreign_key="api_keys.id", index=True)
    account_id: Optional[int] = Field(default=None, foreign_key="claude_accounts.id", index=True)
    proxy_id: Optional[int] = Field(default=None, foreign_key="proxies.id", index=True)
    model: str = Field(nullable=False, index=True)
    input_tokens: int = Field(default=0)
    output_tokens: int = Field(default=0)
    cache_read_tokens: int = Field(default=0)
    cache_write_tokens: int = Field(default=0)
    latency_ms: Optional[int] = Field(default=None)
    status: str = Field(nullable=False, index=True)  # ok / error / rate_limited / account_error
    error_code: Optional[str] = Field(default=None)
    error_message: Optional[str] = Field(default=None)
    client_ip: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow, nullable=False, index=True)
