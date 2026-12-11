"""Stable, client-safe error contract. Internal details (SQL text, driver messages,
credentials) are logged server-side and never returned."""

from __future__ import annotations

from typing import Any


class ApiError(Exception):
    status_code = 500
    code = "INTERNAL_ERROR"

    def __init__(self, message: str, *, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}


class NotFound(ApiError):
    status_code = 404
    code = "NOT_FOUND"


class BadRequest(ApiError):
    status_code = 400
    code = "BAD_REQUEST"


class DataSourceNotConfigured(ApiError):
    status_code = 503
    code = "DATA_SOURCE_NOT_CONFIGURED"


class DataSourceUnavailable(ApiError):
    status_code = 503
    code = "DATA_SOURCE_UNAVAILABLE"


class DataSourcePermission(ApiError):
    status_code = 503
    code = "DATA_SOURCE_PERMISSION_DENIED"


class DataContractMismatch(ApiError):
    status_code = 502
    code = "DATA_CONTRACT_MISMATCH"
