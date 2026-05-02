"""Proxy model — HTTP/SOCKS5 proxy pool for request routing."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel

from app.core.crypto import try_decrypt_token
from app.core.utils import utcnow


class Proxy(SQLModel, table=True):
    """
    Proxy configuration for routing requests to Claude API.

    Type:
    - egress: Direct exit proxy to claude.ai
    - hop: Jump proxy (first connect to hop, then to egress)

    Status:
    - active: Available for routing
    - suspended: Manually paused by admin
    - dead: Failed health checks, auto-disabled
    """

    __tablename__ = "proxies"

    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(nullable=False)
    type: str = Field(nullable=False)  # egress / hop
    protocol: str = Field(nullable=False)  # http / https / socks5
    host: str = Field(nullable=False)
    port: int = Field(nullable=False)
    username: Optional[str] = Field(default=None)
    password: Optional[str] = Field(default=None)  # Encrypted with Fernet
    status: str = Field(default="active", nullable=False, index=True)
    priority: int = Field(default=100)  # Higher = more preferred
    region: Optional[str] = Field(default=None)  # us / eu / asia
    last_used_at: Optional[datetime] = Field(default=None)
    last_check_at: Optional[datetime] = Field(default=None)
    last_error: Optional[str] = Field(default=None)
    error_count: int = Field(default=0)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=utcnow, nullable=False)

    def is_available(self) -> bool:
        """Check if proxy is available for routing."""
        return self.status == "active"

    def get_url(self, include_auth: bool = True) -> str:
        """Build proxy URL string."""
        if include_auth and self.username and self.password:
            password = try_decrypt_token(self.password)
            return f"{self.protocol}://{self.username}:{password}@{self.host}:{self.port}"
        return f"{self.protocol}://{self.host}:{self.port}"

    def to_dict_for_litellm(self) -> dict:
        """Return proxy config dict for LiteLLM/httpx."""
        auth = None
        if self.username:
            password = try_decrypt_token(self.password) if self.password else ""
            auth = f"{self.username}:{password}"
        return {
            "protocol": self.protocol,
            "host": self.host,
            "port": self.port,
            "auth": auth,
        }
