from __future__ import annotations

import copy
import json

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.providers.base import (
    MockLLMProvider,
    ProviderCompletionResult,
    ProviderToolCall,
    ProviderUsageData,
)
from app.schemas.assistant import AssistantResponse


def test_orchestrator_executes_read_and_proposal_tools(
    golden_fixtures: dict, test_settings: Settings
) -> None:
    mock_provider = MockLLMProvider(
        responses=[
            ProviderCompletionResult(
                tool_calls=[
                    ProviderToolCall(id="tc-1", name="get_spatial_report", arguments_json="{}"),
                    ProviderToolCall(
                        id="tc-2",
                        name="propose_furniture_move",
                        arguments_json=json.dumps(
                            {
                                "furnitureId": "desk-study-01",
                                "target": {
                                    "kind": "near_opening",
                                    "openingId": "window-north-main",
                                },
                                "reason": "Move desk closer to North Window.",
                            }
                        ),
                    ),
                ],
                usage=ProviderUsageData(prompt_tokens=100, completion_tokens=30, total_tokens=130),
            ),
            ProviderCompletionResult(
                content=json.dumps(
                    {
                        "assistantMessage": "Proposed moving Minimalist Study Desk near North Window for preview."
                    }
                ),
                usage=ProviderUsageData(prompt_tokens=140, completion_tokens=20, total_tokens=160),
            ),
        ]
    )

    app = create_app(test_settings)
    app.state.provider_override = mock_provider

    with TestClient(app) as client:
        res = client.post("/api/v1/assistant/chat", json=golden_fixtures["validRequest"])

    assert res.status_code == 200
    body = AssistantResponse.model_validate(res.json())
    assert body.modeUsed == "online"
    assert len(body.proposals) == 1
    assert body.proposals[0].actions[0].type == "move_furniture"
    assert body.usage is not None
    assert body.usage.totalTokens == 290
    # Verify prompt injection delimiter is present in system/user context
    assert "<UNTRUSTED_ROOM_CONTEXT_JSON>" in mock_provider.calls[0]["messages"][1]["content"]


def test_orchestrator_rejects_unknown_tool_and_recovers(
    golden_fixtures: dict, test_settings: Settings
) -> None:
    mock_provider = MockLLMProvider(
        responses=[
            ProviderCompletionResult(
                tool_calls=[
                    ProviderToolCall(
                        id="tc-bad", name="run_shell_command", arguments_json='{"cmd":"ls"}'
                    ),
                ]
            ),
            ProviderCompletionResult(
                content="Only allowlisted design tools are permitted. Score is 52/100."
            ),
        ]
    )

    app = create_app(test_settings)
    app.state.provider_override = mock_provider
    with TestClient(app) as client:
        res = client.post("/api/v1/assistant/chat", json=golden_fixtures["validRequest"])

    assert res.status_code == 200
    body = AssistantResponse.model_validate(res.json())
    assert body.proposals == []
    assert "52/100" in body.assistantMessage


def test_rate_limiter_enforces_429(golden_fixtures: dict) -> None:
    tight_settings = Settings(
        assistant_rate_limit_requests=2, assistant_rate_limit_window_seconds=60
    )
    app = create_app(tight_settings)
    payload = copy.deepcopy(golden_fixtures["validRequest"])
    payload["mode"] = "offline-demo"

    with TestClient(app) as client:
        assert client.post("/api/v1/assistant/chat", json=payload).status_code == 200
        assert client.post("/api/v1/assistant/chat", json=payload).status_code == 200
        third = client.post("/api/v1/assistant/chat", json=payload)
        assert third.status_code == 429
        assert third.json()["detail"]["code"] == "RATE_LIMIT_EXCEEDED"
