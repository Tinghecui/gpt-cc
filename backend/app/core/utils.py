"""Shared utility helpers."""

from __future__ import annotations

from datetime import datetime, timezone


def utcnow() -> datetime:
    """Return the current UTC time as a timezone-aware datetime.

    Replaces the deprecated ``datetime.utcnow()`` (which returns a naive
    datetime) with ``datetime.now(timezone.utc)`` so that comparisons with
    other aware datetimes (e.g. those produced by pool.py) do not raise
    ``TypeError``.
    """
    return datetime.now(timezone.utc)


def ensure_aware(dt: datetime) -> datetime:
    """Ensure datetime is timezone-aware (assume UTC if naive).

    SQLite stores/retrieves naive datetimes. This helper makes comparison
    safe by adding UTC timezone to naive datetimes.
    """
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt
