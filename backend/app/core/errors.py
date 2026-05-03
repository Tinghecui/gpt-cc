"""Application error code → HTTP status mapping (per SPEC §API 错误码集)."""

from __future__ import annotations


class AppError(Exception):
    """Domain error that maps to one of the standard error codes from SPEC."""

    def __init__(self, code: str, message: str, status_code: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


# Convenience factory helpers — each returns an AppError pre-filled with the
# code/message/status combo that SPEC.md mandates.

def validation_error(message: str = "Validation failed") -> AppError:
    return AppError("validation_error", message, 422)


def email_taken(message: str = "Email already registered") -> AppError:
    return AppError("email_taken", message, 409)


def invalid_credentials(message: str = "Invalid email or password") -> AppError:
    return AppError("invalid_credentials", message, 401)


def email_code_invalid(message: str = "Verification code is invalid") -> AppError:
    return AppError("email_code_invalid", message, 400)


def email_code_expired(message: str = "Verification code expired") -> AppError:
    return AppError("email_code_expired", message, 400)


def email_code_too_frequent(message: str = "Please wait before requesting another code") -> AppError:
    return AppError("email_code_too_frequent", message, 429)


def rate_limit_exceeded(message: str = "Too many requests, please slow down") -> AppError:
    return AppError("rate_limit_exceeded", message, 429)


def unauthorized(message: str = "Authentication required") -> AppError:
    return AppError("unauthorized", message, 401)


def forbidden(message: str = "Access denied") -> AppError:
    return AppError("forbidden", message, 403)


def not_found(message: str = "Not found") -> AppError:
    return AppError("not_found", message, 404)


def internal_error(message: str = "Internal server error") -> AppError:
    return AppError("internal_error", message, 500)


def invalid_api_key(message: str = "Invalid API key") -> AppError:
    return AppError("invalid_api_key", message, 401)


# ---------------------------------------------------------------------------
# Wave 2 — CLI device authorization flow
# ---------------------------------------------------------------------------


def authorization_pending(message: str = "User has not yet approved") -> AppError:
    return AppError("authorization_pending", message, 400)


def cli_session_not_found(message: str = "Authorization session not found") -> AppError:
    return AppError("cli_session_not_found", message, 404)


def cli_session_expired(message: str = "Authorization session has expired") -> AppError:
    return AppError("cli_session_expired", message, 400)


def cli_session_denied(message: str = "Authorization was denied by the user") -> AppError:
    return AppError("cli_session_denied", message, 403)


def cli_session_already_consumed(message: str = "Authorization session has already been used") -> AppError:
    return AppError("cli_session_already_consumed", message, 400)


# ---------------------------------------------------------------------------
# Wave 3 — Account pool / Proxy pool / Device quota
# ---------------------------------------------------------------------------


def no_available_account(message: str = "No available account in pool") -> AppError:
    return AppError("no_available_account", message, 503)


def account_token_revoked(message: str = "Account session token has been revoked") -> AppError:
    return AppError("account_token_revoked", message, 502)


def device_limit_reached(message: str = "Device limit reached") -> AppError:
    return AppError("device_limit_reached", message, 403)


def gateway_request_failed(message: str = "Upstream request failed") -> AppError:
    return AppError("gateway_request_failed", message, 502)


def proxy_unreachable(message: str = "Proxy is unreachable") -> AppError:
    return AppError("proxy_unreachable", message, 502)


def subscription_expired(message: str = "Subscription has expired") -> AppError:
    return AppError("subscription_expired", message, 403)
