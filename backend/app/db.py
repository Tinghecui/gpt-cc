"""SQLModel engine + session helpers."""

from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

from sqlalchemy import event
from sqlmodel import Session, SQLModel, create_engine

from app.config import settings


def _ensure_sqlite_dir(url: str) -> None:
    """If using sqlite:///./xxx.db, make sure the parent directory exists."""
    if url.startswith("sqlite:///"):
        rel = url.replace("sqlite:///", "", 1)
        if rel.startswith("./"):
            rel = rel[2:]
        db_path = Path(rel)
        db_path.parent.mkdir(parents=True, exist_ok=True)


_ensure_sqlite_dir(settings.database_url)

# SQLite needs check_same_thread=False for the FastAPI thread pool model.
connect_args: dict = {}
if settings.database_url.startswith("sqlite"):
    connect_args["check_same_thread"] = False

engine = create_engine(
    settings.database_url,
    echo=False,
    connect_args=connect_args,
)

if settings.database_url.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_conn, connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=5000")
        cursor.close()


def create_db_and_tables() -> None:
    """Import all model modules and call SQLModel.metadata.create_all()."""
    # Importing models registers them with SQLModel.metadata.
    from app.models import (  # noqa: F401
        user,
        email_code,
        api_key,
        usage_record,
        cli_auth_session,
        # Wave 3: Account pool, proxy pool, devices
        claude_account,
        proxy,
        device,
        request_log,
    )

    SQLModel.metadata.create_all(engine)


def get_session() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a Session."""
    with Session(engine) as session:
        yield session
