from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application settings loaded from backend/.env and environment."""

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[2] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    openrouter_api_key: SecretStr | None = Field(default=None)
    openrouter_model: str = Field(default="openai/gpt-4o-mini", min_length=1, max_length=160)
    openrouter_base_url: str = Field(default="https://openrouter.ai/api/v1")
    openrouter_timeout_seconds: float = Field(default=25.0, ge=1.0, le=120.0)
    openrouter_max_tokens: int = Field(default=1200, ge=64, le=4096)
    openrouter_max_retries: int = Field(default=2, ge=0, le=5)
    openrouter_require_parameters: bool = Field(default=True)
    openrouter_app_url: str = Field(default="http://localhost:5173")
    openrouter_app_title: str = Field(default="RoomWise AI")

    assistant_max_tool_calls: int = Field(default=6, ge=1, le=12)
    assistant_max_repair_retries: int = Field(default=2, ge=0, le=4)
    assistant_max_model_invocations: int = Field(default=6, ge=1, le=12)
    assistant_max_cumulative_tokens: int = Field(default=8000, ge=500, le=50000)
    assistant_max_context_bytes: int = Field(default=65536, ge=4096, le=262144)
    assistant_max_tool_result_bytes: int = Field(default=16384, ge=1024, le=65536)
    assistant_max_proposals: int = Field(default=5, ge=1, le=10)
    assistant_max_concurrent_requests: int = Field(default=4, ge=1, le=32)
    assistant_turn_timeout_seconds: float = Field(default=30.0, ge=2.0, le=120.0)
    assistant_rate_limit_requests: int = Field(default=30, ge=1, le=300)
    assistant_rate_limit_window_seconds: int = Field(default=60, ge=1, le=3600)

    backend_host: str = Field(default="127.0.0.1")
    backend_port: int = Field(default=8000, ge=1, le=65535)
    backend_cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
        ]
    )

    @field_validator("backend_cors_origins", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: object) -> list[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                import json

                parsed = json.loads(stripped)
                if isinstance(parsed, list):
                    return [str(item).strip() for item in parsed if str(item).strip()]
            return [part.strip() for part in stripped.split(",") if part.strip()]
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        return ["http://localhost:5173", "http://127.0.0.1:5173"]

    @property
    def provider_configured(self) -> bool:
        return bool(
            self.openrouter_api_key is not None
            and self.openrouter_api_key.get_secret_value().strip()
        )

    def get_openrouter_api_key(self) -> str | None:
        if self.openrouter_api_key is None:
            return None
        secret = self.openrouter_api_key.get_secret_value().strip()
        return secret or None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
