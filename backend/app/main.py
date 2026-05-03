"""FastAPI application entrypoint."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware

from app.api import admin, auth, cli_auth, devices, internal, keys, me, usage
from app.config import settings
from app.core.envelope import fail, ok
from app.core.errors import AppError
from app.db import create_db_and_tables

logger = logging.getLogger("reclaude")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")


_LOCALHOST_HOSTS = {"127.0.0.1", "::1", "localhost"}


class InternalOnlyMiddleware(BaseHTTPMiddleware):
    """Block /internal/* requests that did not originate from localhost."""

    async def dispatch(self, request: Request, call_next):
        if request.url.path.startswith("/internal"):
            client_host = request.client.host if request.client else None
            if client_host not in _LOCALHOST_HOSTS:
                logger.warning(
                    "Rejected /internal request from non-localhost host: %s", client_host
                )
                return JSONResponse(
                    status_code=403,
                    content={"ok": False, "error": {"code": "forbidden", "message": "Forbidden"}},
                )
        return await call_next(request)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach common security response headers to every response."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        return response


@asynccontextmanager
async def lifespan(_app: FastAPI):
    create_db_and_tables()
    logger.info("DB ready (env=%s)", settings.app_env)
    yield


app = FastAPI(
    title="reclaude-clone API",
    version="0.1.0",
    description="Wave 1-3 MVP — auth, api keys, usage, CLI auth, admin pool, devices.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# SEC-1: Reject /internal/* requests from any non-localhost origin.
# This runs before any route handler or auth dependency, so even if
# X-Internal-Token were leaked, external callers cannot reach these endpoints.
app.add_middleware(InternalOnlyMiddleware)

# SEC-2: Common security response headers on every response.
# Intentionally omits CSP (breaks Vite dev mode) and HSTS (belongs on reverse proxy).
app.add_middleware(SecurityHeadersMiddleware)


@app.exception_handler(AppError)
async def handle_app_error(_request: Request, exc: AppError):
    return fail(exc.code, exc.message, exc.status_code)


@app.exception_handler(RequestValidationError)
async def handle_validation_error(_request: Request, exc: RequestValidationError):
    msg = "; ".join(f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors())
    return fail("validation_error", msg or "Validation failed", 422)


@app.exception_handler(StarletteHTTPException)
async def handle_http_exception(_request: Request, exc: StarletteHTTPException):
    code_map = {401: "unauthorized", 403: "forbidden", 404: "not_found", 429: "email_code_too_frequent"}
    code = code_map.get(exc.status_code, "internal_error" if exc.status_code >= 500 else "validation_error")
    detail = exc.detail if isinstance(exc.detail, str) else "HTTP error"
    return fail(code, detail, exc.status_code)


@app.exception_handler(Exception)
async def handle_unexpected(_request: Request, exc: Exception):
    logger.exception("Unhandled exception: %s", exc)
    return fail("internal_error", "Internal server error", 500)


app.include_router(auth.router)
app.include_router(me.router)
app.include_router(keys.router)
app.include_router(usage.router)
app.include_router(internal.router)
app.include_router(cli_auth.router)
app.include_router(admin.router)
app.include_router(devices.router)


@app.get("/healthz")
def healthz():
    return ok({"status": "ok", "env": settings.app_env})
