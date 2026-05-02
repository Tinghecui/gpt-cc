"""/api/app/me — current user profile."""

from __future__ import annotations

from datetime import datetime

from app.core.utils import utcnow

from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.envelope import ok
from app.db import get_session
from app.deps import get_current_user
from app.models.user import User
from app.schemas import UpdateMeRequest, UserOut

router = APIRouter(prefix="/api/app", tags=["me"])


def _user_to_out(user: User) -> dict:
    return UserOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        plan=user.plan,
        status=user.status,
        created_at=user.created_at,
    ).model_dump(mode="json")


@router.get("/me")
def read_me(user: User = Depends(get_current_user)):
    return ok(_user_to_out(user))


@router.patch("/me")
def update_me(
    payload: UpdateMeRequest,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if payload.display_name is not None:
        user.display_name = payload.display_name.strip() or None
    if payload.avatar_url is not None:
        user.avatar_url = payload.avatar_url.strip() or None
    user.updated_at = utcnow()
    session.add(user)
    session.commit()
    session.refresh(user)
    return ok(_user_to_out(user))
