"""/api/app/api-keys — list / create / revoke API keys."""

from __future__ import annotations

from datetime import datetime

from app.core.utils import utcnow

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from app.core import auth as auth_core
from app.core import errors
from app.core.envelope import ok
from app.db import get_session
from app.deps import get_current_user
from app.models.api_key import ApiKey
from app.models.user import User
from app.schemas import ApiKeyOut, CreateApiKeyRequest, CreateApiKeyResponse

router = APIRouter(prefix="/api/app/api-keys", tags=["api-keys"])


def _to_out(k: ApiKey) -> dict:
    return ApiKeyOut(
        id=k.id,
        name=k.name,
        masked=k.masked,
        key_prefix=k.key_prefix,
        last_used_at=k.last_used_at,
        created_at=k.created_at,
    ).model_dump(mode="json")


@router.get("")
def list_keys(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    stmt = (
        select(ApiKey)
        .where(ApiKey.user_id == user.id, ApiKey.revoked_at.is_(None))
        .order_by(ApiKey.created_at.desc())
    )
    keys = session.exec(stmt).all()
    return ok([_to_out(k) for k in keys])


@router.post("")
def create_key(
    payload: CreateApiKeyRequest,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    plain = auth_core.generate_api_key()
    now = utcnow()
    record = ApiKey(
        user_id=user.id,
        name=payload.name.strip(),
        key_hash=auth_core.hash_api_key(plain),
        key_prefix=auth_core.api_key_prefix(plain),
        masked=auth_core.mask_api_key(plain),
        created_at=now,
    )
    session.add(record)
    session.commit()
    session.refresh(record)

    body = CreateApiKeyResponse(
        id=record.id,
        name=record.name,
        key=plain,
        masked=record.masked,
        key_prefix=record.key_prefix,
        created_at=record.created_at,
    ).model_dump(mode="json")
    return ok(body)


@router.delete("/{key_id}")
def revoke_key(
    key_id: int,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    key = session.get(ApiKey, key_id)
    if not key or key.user_id != user.id:
        raise errors.not_found("API key not found")
    if key.revoked_at is None:
        key.revoked_at = utcnow()
        session.add(key)
        session.commit()
    return ok(None)
