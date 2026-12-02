from __future__ import annotations

import json
import logging
import re
from contextvars import ContextVar
from datetime import UTC, datetime

request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")

_SECRET_PATTERNS = [
    re.compile(r"sk-or-v1-[A-Za-z0-9_-]{8,}"),
    re.compile(r"Bearer\s+[A-Za-z0-9._-]{8,}", re.IGNORECASE),
]


def redact_secrets(text: str, extra_secrets: list[str] | None = None) -> str:
    """Redact API keys and bearer tokens from any log or error string."""
    sanitized = text
    for pattern in _SECRET_PATTERNS:
        sanitized = pattern.sub("[REDACTED]", sanitized)
    if extra_secrets:
        for secret in extra_secrets:
            if secret and len(secret) >= 6:
                sanitized = sanitized.replace(secret, "[REDACTED]")
    return sanitized


class StructuredJsonFormatter(logging.Formatter):
    """Structured single-line JSON log formatter with request ID and secret redaction."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "requestId": request_id_ctx.get(),
            "message": redact_secrets(record.getMessage()),
        }
        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            for key, value in extra_fields.items():
                if isinstance(value, str):
                    payload[key] = redact_secrets(value)
                else:
                    payload[key] = value
        return json.dumps(payload, ensure_ascii=True)


def configure_logging(level: int = logging.INFO) -> logging.Logger:
    logger = logging.getLogger("roomwise")
    logger.setLevel(level)
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(StructuredJsonFormatter())
        logger.addHandler(handler)
    logger.propagate = False
    return logger
