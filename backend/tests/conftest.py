from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.core.config import Settings

REPO_ROOT = Path(__file__).resolve().parents[2]
GOLDEN_FIXTURES_PATH = REPO_ROOT / "contracts" / "assistant" / "golden-fixtures.json"


@pytest.fixture(scope="session")
def golden_fixtures() -> dict:
    return json.loads(GOLDEN_FIXTURES_PATH.read_text(encoding="utf-8"))


@pytest.fixture()
def test_settings() -> Settings:
    return Settings(
        openrouter_api_key=None,
        openrouter_model="openai/gpt-4o-mini",
        openrouter_max_retries=1,
        assistant_max_tool_calls=6,
        assistant_max_repair_retries=2,
        assistant_rate_limit_requests=20,
        assistant_rate_limit_window_seconds=60,
    )
