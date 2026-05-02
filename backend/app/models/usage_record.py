"""UsageRecord model — per-request accounting written by LiteLLM hook."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Index
from sqlmodel import Field, SQLModel

from app.core.utils import utcnow


class UsageRecord(SQLModel, table=True):
    __tablename__ = "usage_records"
    __table_args__ = (
        Index("ix_usage_records_user_id_created_at", "user_id", "created_at"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", nullable=False, index=True)
    api_key_id: Optional[int] = Field(default=None, foreign_key="api_keys.id", index=True)
    requested_model: str = Field(nullable=False)
    target_model: Optional[str] = Field(default=None)
    input_tokens: int = Field(default=0, nullable=False)
    output_tokens: int = Field(default=0, nullable=False)
    cache_read_input_tokens: int = Field(default=0, nullable=False)
    cache_creation_input_tokens: int = Field(default=0, nullable=False)
    latency_ms: Optional[int] = Field(default=None)
    status: str = Field(default="ok", nullable=False)
    created_at: datetime = Field(default_factory=utcnow, nullable=False, index=True)
