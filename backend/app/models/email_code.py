"""EmailCode model — short-lived 6-digit codes for register / forgot-password flows."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Index
from sqlmodel import Field, SQLModel

from app.core.utils import utcnow


class EmailCode(SQLModel, table=True):
    __tablename__ = "email_codes"
    __table_args__ = (
        Index("ix_email_codes_email_purpose_consumed_at", "email", "purpose", "consumed_at"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(index=True, nullable=False)
    purpose: str = Field(nullable=False)  # "register" | "forgot_password"
    code_hash: str = Field(nullable=False)
    expires_at: datetime = Field(nullable=False)
    consumed_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
