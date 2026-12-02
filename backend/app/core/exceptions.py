from __future__ import annotations

from fastapi import HTTPException


class AssistantServiceError(Exception):
    """Domain error mapped deterministically to StructuredError HTTP responses."""

    def __init__(
        self,
        *,
        status_code: int,
        code: str,
        message: str,
        retryable: bool = False,
        suggest_offline_demo: bool = True,
        details: dict[str, str | int | float | bool | None] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.retryable = retryable
        self.suggest_offline_demo = suggest_offline_demo
        self.details = details

    def to_http_exception(self) -> HTTPException:
        return HTTPException(
            status_code=self.status_code,
            detail={
                "code": self.code,
                "message": self.message,
                "retryable": self.retryable,
                "suggestOfflineDemo": self.suggest_offline_demo,
                "details": self.details,
            },
        )
