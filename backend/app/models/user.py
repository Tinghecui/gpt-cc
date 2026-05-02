"""User model — corresponds to the `users` table in SPEC.md."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel

from app.core.utils import utcnow


class User(SQLModel, table=True):
    __tablename__ = "users"

    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True, nullable=False)
    password_hash: str = Field(nullable=False)
    display_name: Optional[str] = Field(default=None)
    avatar_url: Optional[str] = Field(default=None)
    status: str = Field(default="active", nullable=False)
    plan: str = Field(default="free", nullable=False)
    max_devices: int = Field(default=3)  # Wave 3: device quota
    subscription_expires_at: Optional[datetime] = Field(default=None)  # Wave 3: subscription expiry
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
    updated_at: datetime = Field(default_factory=utcnow, nullable=False)
