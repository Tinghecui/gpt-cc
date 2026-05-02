"""Device model — user device tracking for quota enforcement."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel, UniqueConstraint

from app.core.utils import utcnow


class Device(SQLModel, table=True):
    """
    User device record for enforcing device quotas.

    Each user has a max_devices limit. When a new device connects,
    check if quota is exceeded before allowing the request.
    """

    __tablename__ = "devices"
    __table_args__ = (
        UniqueConstraint("user_id", "device_name", name="uq_devices_user_device"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", nullable=False, index=True)
    api_key_id: Optional[int] = Field(default=None, foreign_key="api_keys.id", index=True)
    device_name: str = Field(nullable=False)
    device_fingerprint: Optional[str] = Field(default=None)
    last_ip: Optional[str] = Field(default=None)
    last_used_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow, nullable=False)
