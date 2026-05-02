"""/api/app/devices — User device management."""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends
from sqlmodel import Session, col, func, select

from app.config import settings
from app.core import errors
from app.core.envelope import ok
from app.db import get_session
from app.deps import get_current_user
from app.models.user import User
from app.schemas import DeviceOut, DeviceQuotaResponse

# Import Device model that may be created by Backend-Models agent
try:
    from app.models.device import Device
except ImportError:
    Device = None  # type: ignore

router = APIRouter(prefix="/api/app/devices", tags=["devices"])


def _device_to_out(device) -> dict:
    """Convert Device to output dict."""
    return DeviceOut(
        id=device.id,
        device_name=device.device_name,
        last_ip=device.last_ip,
        last_used_at=device.last_used_at,
        created_at=device.created_at,
    ).model_dump(mode="json")


@router.get("")
def list_devices(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """List all devices for the current user."""
    if Device is None:
        raise errors.internal_error("Device model not available")

    stmt = (
        select(Device)
        .where(Device.user_id == user.id)
        .order_by(col(Device.last_used_at).desc())
    )
    devices = session.exec(stmt).all()
    return ok([_device_to_out(d) for d in devices])


@router.delete("/{device_id}")
def delete_device(
    device_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Delete a device (releases quota)."""
    if Device is None:
        raise errors.internal_error("Device model not available")

    device = session.get(Device, device_id)
    if not device or device.user_id != user.id:
        raise errors.not_found("Device not found")

    session.delete(device)
    session.commit()
    return ok(None)


@router.get("/quota")
def get_quota(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Get device quota for the current user."""
    if Device is None:
        raise errors.internal_error("Device model not available")

    used = session.exec(
        select(func.count()).select_from(Device).where(Device.user_id == user.id)
    ).one()

    # Get max devices from user (Wave 3 field) or use default
    max_devices = getattr(user, "max_devices", None) or settings.default_max_devices

    return ok(DeviceQuotaResponse(used=used, max=max_devices).model_dump(mode="json"))
