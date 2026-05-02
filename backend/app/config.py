"""Application config — reads from env / .env file via pydantic-settings."""

from __future__ import annotations

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All env-driven config lives here."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_env: str = "dev"
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_days: int = 7
    internal_token: str = "internal-shared-secret-change-me"
    database_url: str = "sqlite:///./data/app.db"
    cors_origins: str = "http://localhost:5173"
    frontend_origin: str = "http://localhost:5173"

    # Wave 3 — Account pool
    account_cooldown_seconds: int = 300  # Error cooldown time
    account_max_errors: int = 3  # Consecutive errors to trigger revoked status
    account_encryption_key: str = ""  # Fernet key for session_token encryption

    # Wave 3 — Proxy pool
    proxy_check_timeout: int = 10  # Health check timeout in seconds
    proxy_check_interval: int = 60  # Health check interval in seconds

    # Wave 3 — Device quota
    default_max_devices: int = 3  # Default device limit for users

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_dev(self) -> bool:
        return self.app_env.lower() == "dev"

    @model_validator(mode="after")
    def check_production_secrets(self) -> "Settings":
        """Reject weak default secrets in non-dev environments."""
        if self.app_env.lower() != "dev":
            if self.jwt_secret == "change-me-in-production":
                raise ValueError("JWT_SECRET must be set in production")
            if self.internal_token == "internal-shared-secret-change-me":
                raise ValueError("INTERNAL_TOKEN must be set in production")
            if not self.account_encryption_key:
                raise ValueError("ACCOUNT_ENCRYPTION_KEY must be set in production")
            # Reject the committed dev seed — it is publicly known.
            _DEV_SEED_BYTES = b"reclaude-dev-only-not-for-production"
            import base64, hashlib
            _dev_key = base64.urlsafe_b64encode(hashlib.sha256(_DEV_SEED_BYTES).digest()).decode()
            if self.account_encryption_key == _dev_key:
                raise ValueError(
                    "ACCOUNT_ENCRYPTION_KEY must not use the dev seed in production. "
                    "Generate a fresh key with: "
                    "python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'"
                )
        return self


settings = Settings()
