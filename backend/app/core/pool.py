"""Account and proxy pool selection algorithms."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlmodel import Session, col, or_, select

from app.models.claude_account import ClaudeAccount
from app.models.proxy import Proxy


# Models that require Claude Max tier
MAX_TIER_MODELS = {
    "claude-sonnet-4",
    "claude-opus-4",
    "claude-4-sonnet",
    "claude-4-opus",
}


def select_account(
    session: Session,
    model: str,
    user_plan: str = "free",
    now: Optional[datetime] = None,
) -> Optional[ClaudeAccount]:
    """
    Select an available Claude account from the pool.

    Selection strategy:
    1. Filter: status=active, not in cooldown, daily_used < daily_limit
    2. If model requires max tier, filter tier='max'
    3. Sort by (daily_used / daily_limit) ASC (load balancing)
    4. Tie-breaker: last_used_at ASC (round-robin)
    5. Return first match

    Args:
        session: Database session
        model: Requested model name
        user_plan: User's subscription plan
        now: Current time (for testing)

    Returns:
        Selected ClaudeAccount or None if pool exhausted
    """
    if now is None:
        now = datetime.now(timezone.utc)

    # Push all filters to SQL WHERE clause (avoid full table scan)
    query = select(ClaudeAccount).where(
        ClaudeAccount.status == "active",
        or_(
            col(ClaudeAccount.cooldown_until).is_(None),
            ClaudeAccount.cooldown_until <= now,
        ),
        or_(
            ClaudeAccount.daily_limit == 0,
            ClaudeAccount.daily_used < ClaudeAccount.daily_limit,
        ),
    )

    # Filter by tier if model requires max
    if model in MAX_TIER_MODELS:
        query = query.where(ClaudeAccount.tier == "max")

    available = list(session.exec(query).all())

    if not available:
        return None

    # Sort by load (usage ratio) then by last_used_at
    def sort_key(a: ClaudeAccount) -> tuple:
        ratio = a.usage_ratio()
        # Use epoch 0 for never-used accounts to prioritize them
        last_used = a.last_used_at.timestamp() if a.last_used_at else 0
        return (ratio, last_used)

    available.sort(key=sort_key)

    return available[0]


def select_proxy(
    session: Session,
    account: Optional[ClaudeAccount] = None,
    region_hint: Optional[str] = None,
    proxy_type: str = "egress",
    now: Optional[datetime] = None,
) -> Optional[Proxy]:
    """
    Select an available proxy from the pool.

    Selection strategy:
    1. Filter: status=active, type matches
    2. If region_hint provided, prefer matching region
    3. Sort by priority DESC, last_used_at ASC
    4. Return first match

    Args:
        session: Database session
        account: The selected account (for future IP affinity features)
        region_hint: Preferred region (us/eu/asia)
        proxy_type: egress or hop
        now: Current time (for testing)

    Returns:
        Selected Proxy or None if pool exhausted
    """
    if now is None:
        now = datetime.now(timezone.utc)

    # Query active proxies of the specified type
    query = select(Proxy).where(
        Proxy.status == "active",
        Proxy.type == proxy_type,
    )

    proxies = session.exec(query).all()

    if not proxies:
        return None

    # Sort: region match first, then priority DESC, then last_used_at ASC
    def sort_key(p: Proxy) -> tuple:
        # Region match: 0 if matches, 1 if not
        region_match = 0 if (region_hint and p.region == region_hint) else 1
        # Priority: negate for DESC sort
        priority = -p.priority
        # Last used: earlier is better for round-robin
        last_used = p.last_used_at.timestamp() if p.last_used_at else 0
        return (region_match, priority, last_used)

    proxies.sort(key=sort_key)

    return proxies[0]


def select_hop_and_egress(
    session: Session,
    account: Optional[ClaudeAccount] = None,
    region_hint: Optional[str] = None,
    needs_hop: bool = False,
    now: Optional[datetime] = None,
) -> tuple[Optional[Proxy], Optional[Proxy]]:
    """
    Select both hop and egress proxies if needed.

    Args:
        session: Database session
        account: The selected account
        region_hint: Preferred region
        needs_hop: Whether a hop proxy is required
        now: Current time

    Returns:
        Tuple of (hop_proxy, egress_proxy). hop_proxy may be None if not needed.
    """
    hop_proxy = None
    if needs_hop:
        hop_proxy = select_proxy(
            session, account, region_hint, proxy_type="hop", now=now
        )

    egress_proxy = select_proxy(
        session, account, region_hint, proxy_type="egress", now=now
    )

    return (hop_proxy, egress_proxy)


def mark_account_used(
    session: Session,
    account: ClaudeAccount,
    tokens_used: int = 0,
    success: bool = True,
    error_code: Optional[str] = None,
    cooldown_seconds: int = 300,
    max_errors: int = 3,
) -> None:
    """
    Update account after a request.

    On success:
    - Reset error_count to 0
    - Increment daily_used by tokens_used
    - Update last_used_at

    On failure:
    - Increment error_count
    - If error_count >= max_errors, set status to 'revoked' or 'cooldown'
    - Set cooldown_until if entering cooldown

    Args:
        session: Database session
        account: The account to update
        tokens_used: Number of tokens consumed
        success: Whether the request succeeded
        error_code: Error code if failed
        cooldown_seconds: Cooldown duration in seconds
        max_errors: Max consecutive errors before status change
    """
    now = datetime.now(timezone.utc)
    account.last_used_at = now
    account.updated_at = now

    if success:
        account.error_count = 0
        account.last_error = None
        account.daily_used += tokens_used
    else:
        account.error_count += 1
        account.last_error = error_code

        if error_code in ("token_revoked", "unauthorized", "invalid_token"):
            # Permanent failure - mark as revoked
            account.status = "revoked"
        elif account.error_count >= max_errors:
            # Too many errors - enter cooldown
            account.status = "cooldown"
            account.cooldown_until = now + timedelta(seconds=cooldown_seconds)

    session.add(account)
    # Let caller commit for atomicity with RequestLog


def mark_proxy_used(
    session: Session,
    proxy: Proxy,
    success: bool = True,
    error_message: Optional[str] = None,
    max_errors: int = 5,
) -> None:
    """
    Update proxy after a request.

    On success:
    - Reset error_count to 0
    - Update last_used_at

    On failure:
    - Increment error_count
    - If error_count >= max_errors, set status to 'dead'
    """
    now = datetime.now(timezone.utc)
    proxy.last_used_at = now
    proxy.updated_at = now

    if success:
        proxy.error_count = 0
        proxy.last_error = None
    else:
        proxy.error_count += 1
        proxy.last_error = error_message

        if proxy.error_count >= max_errors:
            proxy.status = "dead"

    session.add(proxy)
    # Let caller commit for atomicity with RequestLog


def reset_daily_usage(session: Session, now: Optional[datetime] = None) -> int:
    """
    Reset daily_used for accounts whose reset time has passed.

    Called by the health check background task.

    Returns:
        Number of accounts reset
    """
    if now is None:
        now = datetime.now(timezone.utc)

    # Handle NULL daily_reset_at (new accounts that were never reset)
    query = select(ClaudeAccount).where(
        ClaudeAccount.daily_used > 0,
        or_(
            col(ClaudeAccount.daily_reset_at).is_(None),
            ClaudeAccount.daily_reset_at <= now,
        ),
    )

    accounts = session.exec(query).all()
    count = 0

    for account in accounts:
        account.daily_used = 0
        # Set next reset to tomorrow midnight UTC
        account.daily_reset_at = datetime(
            now.year, now.month, now.day, tzinfo=timezone.utc
        ) + timedelta(days=1)
        account.updated_at = now
        session.add(account)
        count += 1

    if count > 0:
        session.commit()

    return count


def recover_cooldown_accounts(session: Session, now: Optional[datetime] = None) -> int:
    """
    Recover accounts from cooldown status.

    Called by the health check background task.

    Returns:
        Number of accounts recovered
    """
    if now is None:
        now = datetime.now(timezone.utc)

    # Explicitly check cooldown_until IS NOT NULL to avoid recovering accounts with NULL
    query = select(ClaudeAccount).where(
        ClaudeAccount.status == "cooldown",
        col(ClaudeAccount.cooldown_until).is_not(None),
        ClaudeAccount.cooldown_until <= now,
    )

    accounts = session.exec(query).all()
    count = 0

    for account in accounts:
        account.status = "active"
        account.error_count = 0
        account.cooldown_until = None
        account.updated_at = now
        session.add(account)
        count += 1

    if count > 0:
        session.commit()

    return count
