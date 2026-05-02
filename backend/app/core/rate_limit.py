"""Tiny in-process rate limiter for email-code issuance and login protection.

Resets on process restart (acceptable for MVP per task spec).
"""

from __future__ import annotations

import threading
import time
from collections import deque

_lock = threading.Lock()
_last_sent: dict[str, float] = {}

# Sliding-window attempt log: key -> deque of timestamps
_attempts: dict[str, deque] = {}


def check_and_mark(key: str, cooldown_seconds: int) -> bool:
    """Return True if allowed (and mark now); False if still in cooldown."""
    now = time.time()
    with _lock:
        last = _last_sent.get(key, 0.0)
        if now - last < cooldown_seconds:
            return False
        _last_sent[key] = now
        return True


def seconds_until_allowed(key: str, cooldown_seconds: int) -> int:
    now = time.time()
    with _lock:
        last = _last_sent.get(key, 0.0)
    remaining = cooldown_seconds - (now - last)
    return max(0, int(remaining))


def check_and_mark_count(key: str, max_attempts: int, window_seconds: int) -> bool:
    """Sliding-window counter rate limiter.

    Returns True if the request is allowed (attempt count is below max_attempts
    within the rolling window_seconds window) and records the attempt.
    Returns False if the limit has already been reached.
    """
    now = time.time()
    cutoff = now - window_seconds
    with _lock:
        dq = _attempts.setdefault(key, deque())
        # Evict timestamps outside the current window.
        while dq and dq[0] <= cutoff:
            dq.popleft()
        if len(dq) >= max_attempts:
            return False
        dq.append(now)
        return True


def seconds_until_count_allowed(key: str, max_attempts: int, window_seconds: int) -> int:
    """Return seconds until the oldest attempt falls outside the window."""
    now = time.time()
    with _lock:
        dq = _attempts.get(key, deque())
        if len(dq) < max_attempts:
            return 0
        oldest = dq[0]
    remaining = window_seconds - (now - oldest)
    return max(0, int(remaining) + 1)
