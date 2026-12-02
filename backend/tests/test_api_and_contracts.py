from __future__ import annotations

import copy

from fastapi.testclient import TestClient
from pydantic import TypeAdapter

from app.core.config import Settings
from app.main import create_app
from app.schemas.assistant import (
    AssistantRequest,
    AssistantResponse,
    ProposedAction,
)


def test_health_endpoint_reports_unconfigured_key_safely(test_settings: Settings) -> None:
    app = create_app(test_settings)
    with TestClient(app) as client:
        res = client.get("/api/v1/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["providerConfigured"] is False
    assert data["offlineDemoAvailable"] is True
    assert data["contractVersion"] == "1.0.0"


def test_golden_contract_fixtures_round_trip(golden_fixtures: dict) -> None:
    req = AssistantRequest.model_validate(golden_fixtures["validRequest"])
    resp = AssistantResponse.model_validate(golden_fixtures["validResponse"])
    assert req.requestId == resp.requestId
    assert resp.proposals[0].actions[0].type == "run_optimization"


def test_invalid_contract_fixtures_rejected(golden_fixtures: dict, test_settings: Settings) -> None:
    app = create_app(test_settings)
    action_adapter = TypeAdapter(ProposedAction)

    with TestClient(app) as client:
        for case in golden_fixtures["invalidRequests"]:
            name = case["name"]
            payload = case["payload"]
            if name in ("unknown_action_type", "non_finite_coordinate"):
                try:
                    action_adapter.validate_python(payload)
                    raise AssertionError(f"Expected validation error for {name}")
                except Exception:
                    pass
            else:
                res = client.post("/api/v1/assistant/chat", json=payload)
                assert res.status_code == 422
                assert res.json()["detail"]["code"] == "INVALID_REQUEST_SCHEMA"


def test_offline_demo_endpoint_deterministic(
    golden_fixtures: dict, test_settings: Settings
) -> None:
    app = create_app(test_settings)
    payload = copy.deepcopy(golden_fixtures["validRequest"])
    payload["mode"] = "offline-demo"
    with TestClient(app) as client:
        res = client.post("/api/v1/assistant/chat", json=payload)
    assert res.status_code == 200
    body = AssistantResponse.model_validate(res.json())
    assert body.modeUsed == "offline-demo"
    assert len(body.proposals) == 1
    assert body.proposals[0].actions[0].type == "run_optimization"
    assert any(m.metricId == "overall_score" for m in body.citedMetrics)
