"""ApiKey model — long-lived secret tokens of the form `rcl_<32 base32 chars>`."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel

from app.core.utils import utcnow


class ApiKey(SQLModel, table=True):
    __tablename__ = "api_keys"

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", nullable=False, index=True)
    name: str = Field(nullable=False)
    key_hash: str = Field(nullable=False, unique=True, index=True)
    key_prefix: str = Field(nullable=False)
    masked: str = Field(nullable=False)
    revoked_at: Optional[datetime] = Field(default=None)
    last_used_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
