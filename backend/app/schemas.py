"""Pydantic request / response schemas. Keep flat — 1 module is fine for MVP."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------


class EmailCodeRequest(BaseModel):
    email: EmailStr


class EmailCodeResponse(BaseModel):
    ttl: int
    dev_code: Optional[str] = None


class RegisterRequest(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: int
    email: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    plan: str
    status: str
    created_at: datetime


class AuthTokenResponse(BaseModel):
    token: str
    user: UserOut


# ---------------------------------------------------------------------------
# Profile
# ---------------------------------------------------------------------------


class UpdateMeRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, max_length=64)
    avatar_url: Optional[str] = Field(default=None, max_length=512)


# ---------------------------------------------------------------------------
# API Keys
# ---------------------------------------------------------------------------


class ApiKeyOut(BaseModel):
    id: int
    name: str
    masked: str
    key_prefix: str
    last_used_at: Optional[datetime] = None
    created_at: datetime


class CreateApiKeyRequest(BaseModel):
    name: str = Field(min_length=1, max_length=64)


class CreateApiKeyResponse(BaseModel):
    id: int
    name: str
    key: str  # plain — returned only on creation
    masked: str
    key_prefix: str
    created_at: datetime


# ---------------------------------------------------------------------------
# Usage (user-facing summaries)
# ---------------------------------------------------------------------------


class UsageDay(BaseModel):
    date: str
    requests: int
    input_tokens: int
    output_tokens: int
    cache_read_input_tokens: int
    cache_creation_input_tokens: int


class UsageSummary(BaseModel):
    total_requests: int
    input_tokens: int
    output_tokens: int
    cache_read_input_tokens: int
    cache_creation_input_tokens: int


class UsageResponse(BaseModel):
    summary: UsageSummary
    daily: list[UsageDay]


# ---------------------------------------------------------------------------
# Internal endpoints (LiteLLM hook)
# ---------------------------------------------------------------------------


class VerifyKeyRequest(BaseModel):
    key: str


class VerifyKeyResponse(BaseModel):
    user_id: int
    api_key_id: int
    plan: str
    allowed: bool


class RecordUsageRequest(BaseModel):
    user_id: int
    api_key_id: Optional[int] = None
    requested_model: str
    target_model: Optional[str] = None
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_input_tokens: int = 0
    cache_creation_input_tokens: int = 0
    latency_ms: Optional[int] = None
    status: str = "ok"


# ---------------------------------------------------------------------------
# CLI device authorization flow (Wave 2)
# ---------------------------------------------------------------------------


class CliInitRequest(BaseModel):
    device_name: str = Field(min_length=1, max_length=64)
    client_version: Optional[str] = Field(default=None, max_length=64)


class CliInitResponse(BaseModel):
    device_code: str
    user_code: str
    verification_uri: str
    expires_in: int
    interval: int


class CliPollRequest(BaseModel):
    device_code: str = Field(min_length=1, max_length=128)


class CliPollApprovedResponse(BaseModel):
    token: str
    user: UserOut


class CliDescribeRequest(BaseModel):
    user_code: str = Field(min_length=1, max_length=32)


class CliDescribeResponse(BaseModel):
    user_code: str
    device_name: str
    client_version: Optional[str] = None
    status: str
    expires_at: datetime
    created_at: datetime


class CliApproveRequest(BaseModel):
    user_code: str = Field(min_length=1, max_length=32)
    decision: str = Field(pattern="^(approve|deny)$")


class CliApproveResponse(BaseModel):
    user_code: str
    status: str


# ---------------------------------------------------------------------------
# Wave 3 — Admin: Claude Accounts
# ---------------------------------------------------------------------------


class ClaudeAccountOut(BaseModel):
    id: int
    email: str
    display_name: Optional[str] = None
    status: str
    tier: str
    daily_limit: int
    daily_used: int
    daily_reset_at: Optional[datetime] = None
    last_used_at: Optional[datetime] = None
    last_error: Optional[str] = None
    error_count: int
    cooldown_until: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class CreateClaudeAccountRequest(BaseModel):
    email: EmailStr
    session_token: str = Field(min_length=1)
    display_name: Optional[str] = Field(default=None, max_length=128)
    tier: str = Field(default="max", pattern="^(max|pro)$")
    daily_limit: int = Field(default=0, ge=0)


class UpdateClaudeAccountRequest(BaseModel):
    status: Optional[str] = Field(default=None, pattern="^(active|suspended|revoked|cooldown)$")
    tier: Optional[str] = Field(default=None, pattern="^(max|pro)$")
    daily_limit: Optional[int] = Field(default=None, ge=0)
    session_token: Optional[str] = Field(default=None, min_length=1)
    display_name: Optional[str] = Field(default=None, max_length=128)


class RefreshAccountResponse(BaseModel):
    status: str


# ---------------------------------------------------------------------------
# Wave 3 — Admin: Proxies
# ---------------------------------------------------------------------------


class ProxyOut(BaseModel):
    id: int
    name: str
    type: str
    protocol: str
    host: str
    port: int
    username: Optional[str] = None
    status: str
    priority: int
    region: Optional[str] = None
    last_used_at: Optional[datetime] = None
    last_check_at: Optional[datetime] = None
    last_error: Optional[str] = None
    error_count: int
    created_at: datetime
    updated_at: datetime


class CreateProxyRequest(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    type: str = Field(pattern="^(egress|hop)$")
    protocol: str = Field(pattern="^(http|https|socks5)$")
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(ge=1, le=65535)
    username: Optional[str] = Field(default=None, max_length=128)
    password: Optional[str] = Field(default=None, max_length=256)
    priority: int = Field(default=100, ge=0, le=1000)
    region: Optional[str] = Field(default=None, max_length=32)


class UpdateProxyRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=64)
    type: Optional[str] = Field(default=None, pattern="^(egress|hop)$")
    protocol: Optional[str] = Field(default=None, pattern="^(http|https|socks5)$")
    host: Optional[str] = Field(default=None, min_length=1, max_length=255)
    port: Optional[int] = Field(default=None, ge=1, le=65535)
    username: Optional[str] = Field(default=None, max_length=128)
    password: Optional[str] = Field(default=None, max_length=256)
    status: Optional[str] = Field(default=None, pattern="^(active|suspended|dead)$")
    priority: Optional[int] = Field(default=None, ge=0, le=1000)
    region: Optional[str] = Field(default=None, max_length=32)


class ProxyCheckResponse(BaseModel):
    reachable: bool
    latency_ms: Optional[int] = None


# ---------------------------------------------------------------------------
# Wave 3 — Admin: Stats
# ---------------------------------------------------------------------------


class AccountsStats(BaseModel):
    total: int
    active: int
    cooldown: int
    suspended: int
    revoked: int


class ProxiesStats(BaseModel):
    total: int
    active: int
    dead: int


class TodayStats(BaseModel):
    requests: int
    success_rate: float
    total_tokens: int


class AdminStatsResponse(BaseModel):
    accounts: AccountsStats
    proxies: ProxiesStats
    today: TodayStats


# ---------------------------------------------------------------------------
# Wave 3 — User Devices
# ---------------------------------------------------------------------------


class DeviceOut(BaseModel):
    id: int
    device_name: str
    last_ip: Optional[str] = None
    last_used_at: Optional[datetime] = None
    created_at: datetime


class DeviceQuotaResponse(BaseModel):
    used: int
    max: int


# ---------------------------------------------------------------------------
# Wave 3 — Internal: Session acquisition
# ---------------------------------------------------------------------------


class AcquireSessionRequest(BaseModel):
    user_id: int
    model: str
    client_ip: Optional[str] = None


class ProxyInfo(BaseModel):
    protocol: str
    host: str
    port: int
    auth: Optional[str] = None  # "user:pass" or None


class AcquireSessionResponse(BaseModel):
    account_id: int
    session_token: str
    proxy: Optional[ProxyInfo] = None


class ReleaseSessionRequest(BaseModel):
    account_id: int
    success: bool
    tokens_used: int = 0
    error_code: Optional[str] = None
