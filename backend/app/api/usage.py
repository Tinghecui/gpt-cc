"""/api/app/usage/me — daily + summary usage stats."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlmodel import Session, select

from app.core.envelope import ok
from app.core.utils import utcnow
from app.db import get_session
from app.deps import get_current_user
from app.models.usage_record import UsageRecord
from app.models.user import User

router = APIRouter(prefix="/api/app/usage", tags=["usage"])


PeriodLiteral = Literal["7d", "30d", "today"]


def _period_start(period: str) -> datetime:
    today_utc = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "today":
        return today_utc
    if period == "30d":
        return today_utc - timedelta(days=29)
    # default 7d
    return today_utc - timedelta(days=6)


@router.get("/me")
def get_my_usage(
    period: PeriodLiteral = Query("7d"),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    start = _period_start(period)

    # Aggregate by day in SQL — avoids loading every row into Python
    daily_rows = session.exec(
        select(
            func.date(UsageRecord.created_at).label("day"),
            func.count().label("requests"),
            func.sum(UsageRecord.input_tokens).label("input_tokens"),
            func.sum(UsageRecord.output_tokens).label("output_tokens"),
            func.sum(UsageRecord.cache_read_input_tokens).label("cache_read_input_tokens"),
            func.sum(UsageRecord.cache_creation_input_tokens).label("cache_creation_input_tokens"),
        )
        .where(UsageRecord.user_id == user.id, UsageRecord.created_at >= start)
        .group_by(func.date(UsageRecord.created_at))
    ).all()

    # Build by_day lookup and running summary from the aggregated rows
    by_day: dict[str, dict] = {}
    summary = {
        "total_requests": 0,
        "input_tokens": 0,
        "output_tokens": 0,
        "cache_read_input_tokens": 0,
        "cache_creation_input_tokens": 0,
    }
    for row in daily_rows:
        d = str(row.day)  # func.date() returns a string in SQLite
        req = row.requests or 0
        inp = row.input_tokens or 0
        out = row.output_tokens or 0
        cr = row.cache_read_input_tokens or 0
        cc = row.cache_creation_input_tokens or 0
        by_day[d] = {
            "date": d,
            "requests": req,
            "input_tokens": inp,
            "output_tokens": out,
            "cache_read_input_tokens": cr,
            "cache_creation_input_tokens": cc,
        }
        summary["total_requests"] += req
        summary["input_tokens"] += inp
        summary["output_tokens"] += out
        summary["cache_read_input_tokens"] += cr
        summary["cache_creation_input_tokens"] += cc

    # Fill missing days with zero rows so the frontend chart looks right.
    today = utcnow().date()
    cur = start.date()
    daily: list[dict] = []
    while cur <= today:
        key = cur.isoformat()
        if key in by_day:
            daily.append(by_day[key])
        else:
            daily.append(
                {
                    "date": key,
                    "requests": 0,
                    "input_tokens": 0,
                    "output_tokens": 0,
                    "cache_read_input_tokens": 0,
                    "cache_creation_input_tokens": 0,
                }
            )
        cur += timedelta(days=1)

    return ok({"summary": summary, "daily": daily})
