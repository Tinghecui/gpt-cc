"""/api/admin/* - Account pool + Proxy pool management (admin only)."""

from __future__ import annotations

import time
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends
from sqlmodel import Session, func, select

from app.core import errors
from app.core.crypto import encrypt_token
from app.core.envelope import ok
from app.core.utils import utcnow
from app.db import get_session
from app.deps import require_admin_user
from app.schemas import (
    AccountsStats,
    AdminStatsResponse,
    ClaudeAccountOut,
    CreateClaudeAccountRequest,
    CreateProxyRequest,
    ProxiesStats,
    ProxyCheckResponse,
    ProxyOut,
    RefreshAccountResponse,
    TodayStats,
    UpdateClaudeAccountRequest,
    UpdateProxyRequest,
)
try:
    from app.models.claude_account import ClaudeAccount
except ImportError:
    ClaudeAccount = None  # type: ignore

try:
    from app.models.proxy import Proxy
except ImportError:
    Proxy = None  # type: ignore

try:
    from app.models.request_log import RequestLog
except ImportError:
    RequestLog = None  # type: ignore

router = APIRouter(
    prefix="/api/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin_user)],
)


def _account_to_out(account) -> dict:
    """Convert ClaudeAccount to output dict."""
    return ClaudeAccountOut(
        id=account.id,
        email=account.email,
        display_name=account.display_name,
        status=account.status,
        tier=account.tier,
        daily_limit=account.daily_limit,
        daily_used=account.daily_used,
        daily_reset_at=account.daily_reset_at,
        last_used_at=account.last_used_at,
        last_error=account.last_error,
        error_count=account.error_count,
        cooldown_until=account.cooldown_until,
        created_at=account.created_at,
        updated_at=account.updated_at,
    ).model_dump(mode="json")


def _proxy_to_out(proxy) -> dict:
    """Convert Proxy to output dict."""
    return ProxyOut(
        id=proxy.id,
        name=proxy.name,
        type=proxy.type,
        protocol=proxy.protocol,
        host=proxy.host,
        port=proxy.port,
        username=proxy.username,
        status=proxy.status,
        priority=proxy.priority,
        region=proxy.region,
        last_used_at=proxy.last_used_at,
        last_check_at=proxy.last_check_at,
        last_error=proxy.last_error,
        error_count=proxy.error_count,
        created_at=proxy.created_at,
        updated_at=proxy.updated_at,
    ).model_dump(mode="json")


# ---------------------------------------------------------------------------
# Claude Accounts CRUD
# ---------------------------------------------------------------------------


@router.get("/accounts")
def list_accounts(
    session: Session = Depends(get_session),
):
    """List all Claude accounts in the pool."""
    if ClaudeAccount is None:
        raise errors.internal_error("ClaudeAccount model not available")

    stmt = select(ClaudeAccount).order_by(ClaudeAccount.created_at.desc())
    accounts = session.exec(stmt).all()
    return ok([_account_to_out(a) for a in accounts])


@router.post("/accounts")
def create_account(
    payload: CreateClaudeAccountRequest,
    session: Session = Depends(get_session),
):
    """Add a new Claude account to the pool."""
    if ClaudeAccount is None:
        raise errors.internal_error("ClaudeAccount model not available")

    # Check email uniqueness
    existing = session.exec(
        select(ClaudeAccount).where(ClaudeAccount.email == payload.email)
    ).first()
    if existing:
        raise errors.validation_error("Account with this email already exists")

    now = utcnow()
    account = ClaudeAccount(
        email=payload.email,
        display_name=payload.display_name,
        session_token=encrypt_token(payload.session_token),
        tier=payload.tier,
        daily_limit=payload.daily_limit,
        daily_used=0,
        status="active",
        error_count=0,
        created_at=now,
        updated_at=now,
    )
    session.add(account)
    session.commit()
    session.refresh(account)
    return ok(_account_to_out(account))


@router.patch("/accounts/{account_id}")
def update_account(
    account_id: int,
    payload: UpdateClaudeAccountRequest,
    session: Session = Depends(get_session),
):
    """Update a Claude account."""
    if ClaudeAccount is None:
        raise errors.internal_error("ClaudeAccount model not available")

    account = session.get(ClaudeAccount, account_id)
    if not account:
        raise errors.not_found("Account not found")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if value is not None:
            if field == "session_token":
                value = encrypt_token(value)
            setattr(account, field, value)

    account.updated_at = utcnow()
    session.add(account)
    session.commit()
    session.refresh(account)
    return ok(_account_to_out(account))


@router.delete("/accounts/{account_id}")
def delete_account(
    account_id: int,
    session: Session = Depends(get_session),
):
    """Delete a Claude account from the pool."""
    if ClaudeAccount is None:
        raise errors.internal_error("ClaudeAccount model not available")

    account = session.get(ClaudeAccount, account_id)
    if not account:
        raise errors.not_found("Account not found")

    session.delete(account)
    session.commit()
    return ok(None)


@router.post("/accounts/{account_id}/refresh")
def refresh_account_token(
    account_id: int,
    session: Session = Depends(get_session),
):
    """Attempt to refresh account session token.

    In practice, this would call Claude's OAuth refresh endpoint.
    For MVP, we just mark the status as active/revoked based on whether
    the token appears valid.
    """
    if ClaudeAccount is None:
        raise errors.internal_error("ClaudeAccount model not available")

    account = session.get(ClaudeAccount, account_id)
    if not account:
        raise errors.not_found("Account not found")

    # TODO: Actually call Claude OAuth refresh endpoint
    # For now, we just check if token exists and mark as active
    if account.session_token and len(account.session_token) > 10:
        account.status = "active"
        account.error_count = 0
        account.cooldown_until = None
        account.last_error = None
    else:
        account.status = "revoked"

    account.updated_at = utcnow()
    session.add(account)
    session.commit()

    return ok(RefreshAccountResponse(status=account.status).model_dump(mode="json"))


# ---------------------------------------------------------------------------
# Proxies CRUD
# ---------------------------------------------------------------------------


@router.get("/proxies")
def list_proxies(
    session: Session = Depends(get_session),
):
    """List all proxies in the pool."""
    if Proxy is None:
        raise errors.internal_error("Proxy model not available")

    stmt = select(Proxy).order_by(Proxy.priority.desc(), Proxy.created_at.desc())
    proxies = session.exec(stmt).all()
    return ok([_proxy_to_out(p) for p in proxies])


@router.post("/proxies")
def create_proxy(
    payload: CreateProxyRequest,
    session: Session = Depends(get_session),
):
    """Add a new proxy to the pool."""
    if Proxy is None:
        raise errors.internal_error("Proxy model not available")

    now = utcnow()
    proxy = Proxy(
        name=payload.name,
        type=payload.type,
        protocol=payload.protocol,
        host=payload.host,
        port=payload.port,
        username=payload.username,
        password=encrypt_token(payload.password) if payload.password else None,
        priority=payload.priority,
        region=payload.region,
        status="active",
        error_count=0,
        created_at=now,
        updated_at=now,
    )
    session.add(proxy)
    session.commit()
    session.refresh(proxy)
    return ok(_proxy_to_out(proxy))


@router.patch("/proxies/{proxy_id}")
def update_proxy(
    proxy_id: int,
    payload: UpdateProxyRequest,
    session: Session = Depends(get_session),
):
    """Update a proxy."""
    if Proxy is None:
        raise errors.internal_error("Proxy model not available")

    proxy = session.get(Proxy, proxy_id)
    if not proxy:
        raise errors.not_found("Proxy not found")

    update_data = payload.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if value is not None:
            if field == "password":
                value = encrypt_token(value)
            setattr(proxy, field, value)

    proxy.updated_at = utcnow()
    session.add(proxy)
    session.commit()
    session.refresh(proxy)
    return ok(_proxy_to_out(proxy))


@router.delete("/proxies/{proxy_id}")
def delete_proxy(
    proxy_id: int,
    session: Session = Depends(get_session),
):
    """Delete a proxy from the pool."""
    if Proxy is None:
        raise errors.internal_error("Proxy model not available")

    proxy = session.get(Proxy, proxy_id)
    if not proxy:
        raise errors.not_found("Proxy not found")

    session.delete(proxy)
    session.commit()
    return ok(None)


@router.post("/proxies/{proxy_id}/check")
def check_proxy(
    proxy_id: int,
    session: Session = Depends(get_session),
):
    """Test proxy connectivity."""
    if Proxy is None:
        raise errors.internal_error("Proxy model not available")

    proxy = session.get(Proxy, proxy_id)
    if not proxy:
        raise errors.not_found("Proxy not found")

    # TODO: Actually test proxy connectivity
    # For now, we simulate a check
    start = time.time()

    try:
        # Placeholder for actual proxy check
        # In production: use httpx/aiohttp with proxy to check connectivity
        time.sleep(0.1)  # Simulate network call

        latency_ms = int((time.time() - start) * 1000)

        proxy.last_check_at = utcnow()
        proxy.status = "active"
        proxy.error_count = 0
        proxy.last_error = None
        session.add(proxy)
        session.commit()

        return ok(ProxyCheckResponse(reachable=True, latency_ms=latency_ms).model_dump(mode="json"))

    except Exception as e:
        proxy.last_check_at = utcnow()
        proxy.status = "dead"
        proxy.error_count += 1
        proxy.last_error = str(e)
        session.add(proxy)
        session.commit()

        return ok(ProxyCheckResponse(reachable=False, latency_ms=None).model_dump(mode="json"))


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------


@router.get("/stats")
def get_stats(
    session: Session = Depends(get_session),
):
    """Get admin dashboard statistics."""
    # Account stats — single GROUP BY query instead of 5 COUNT queries
    accounts_total = 0
    accounts_active = 0
    accounts_cooldown = 0
    accounts_suspended = 0
    accounts_revoked = 0

    if ClaudeAccount is not None:
        account_rows = session.exec(
            select(ClaudeAccount.status, func.count()).group_by(ClaudeAccount.status)
        ).all()
        for status, cnt in account_rows:
            accounts_total += cnt
            if status == "active":
                accounts_active = cnt
            elif status == "cooldown":
                accounts_cooldown = cnt
            elif status == "suspended":
                accounts_suspended = cnt
            elif status == "revoked":
                accounts_revoked = cnt

    # Proxy stats — single GROUP BY query instead of 3 COUNT queries
    proxies_total = 0
    proxies_active = 0
    proxies_dead = 0

    if Proxy is not None:
        proxy_rows = session.exec(
            select(Proxy.status, func.count()).group_by(Proxy.status)
        ).all()
        for status, cnt in proxy_rows:
            proxies_total += cnt
            if status == "active":
                proxies_active = cnt
            elif status == "dead":
                proxies_dead = cnt

    # Today's request stats — single query instead of 3
    today_requests = 0
    today_success_rate = 0.0
    today_tokens = 0

    if RequestLog is not None:
        today_start = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)

        today_stats = session.exec(
            select(
                func.count(),
                func.sum(case((RequestLog.status == "ok", 1), else_=0)),
                func.coalesce(
                    func.sum(RequestLog.input_tokens + RequestLog.output_tokens), 0
                ),
            ).where(RequestLog.created_at >= today_start)
        ).one()

        today_requests = today_stats[0] or 0
        today_success = today_stats[1] or 0
        today_tokens = today_stats[2] or 0

        if today_requests > 0:
            today_success_rate = round(today_success / today_requests * 100, 2)

    return ok(AdminStatsResponse(
        accounts=AccountsStats(
            total=accounts_total,
            active=accounts_active,
            cooldown=accounts_cooldown,
            suspended=accounts_suspended,
            revoked=accounts_revoked,
        ),
        proxies=ProxiesStats(
            total=proxies_total,
            active=proxies_active,
            dead=proxies_dead,
        ),
        today=TodayStats(
            requests=today_requests,
            success_rate=today_success_rate,
            total_tokens=today_tokens,
        ),
    ).model_dump(mode="json"))
