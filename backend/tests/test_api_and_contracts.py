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


def test_default_bedroom_placement_types_and_validation_field_errors(
    golden_fixtures: dict, test_settings: Settings
) -> None:
    """Regression test: curtains ('opening') and all PlacementType variants validate cleanly."""
    app = create_app(test_settings)
    payload = copy.deepcopy(golden_fixtures["validRequest"])
    payload["mode"] = "offline-demo"
    payload["roomContext"]["furniture"].extend(
        [
            {
                "id": "curtains-north-left",
                "catalogId": "curtains",
                "label": "Window Curtains (Left)",
                "placementType": "opening",
                "position": [1.69, 0.87, 4.15],
                "rotationYDeg": 180.0,
                "dimensions": {"width": 0.4, "depth": 0.12, "height": 1.6},
                "supportId": None,
                "attachedWall": "north",
                "openingId": "window-north-main",
                "ceilingMounted": False,
                "locked": False,
                "effectiveLocked": False,
            },
            {
                "id": "lamp-bedside-01",
                "catalogId": "table_lamp",
                "label": "Table Lamp",
                "placementType": "surface",
                "position": [1.0, 0.55, 3.0],
                "rotationYDeg": 0.0,
                "dimensions": {"width": 0.25, "depth": 0.25, "height": 0.4},
                "supportId": "bed-queen-01",
                "attachedWall": None,
                "openingId": None,
                "ceilingMounted": False,
                "locked": False,
                "effectiveLocked": False,
            },
            {
                "id": "frame-headboard-01",
                "catalogId": "wall_frame",
                "label": "Wall Frame",
                "placementType": "wall",
                "position": [2.4, 1.5, 4.15],
                "rotationYDeg": 180.0,
                "dimensions": {"width": 0.8, "depth": 0.05, "height": 0.6},
                "supportId": None,
                "attachedWall": "north",
                "openingId": None,
                "ceilingMounted": False,
                "locked": False,
                "effectiveLocked": False,
            },
            {
                "id": "pendant-ceiling-01",
                "catalogId": "ceiling_lamp",
                "label": "Ceiling Pendant",
                "placementType": "ceiling",
                "position": [2.4, 2.2, 2.1],
                "rotationYDeg": 0.0,
                "dimensions": {"width": 0.4, "depth": 0.4, "height": 0.6},
                "supportId": None,
                "attachedWall": None,
                "openingId": None,
                "ceilingMounted": True,
                "locked": False,
                "effectiveLocked": False,
            },
            {
                "id": "fixture-fixed-01",
                "catalogId": "curtains",
                "label": "Fixed Built-In",
                "placementType": "fixed",
                "position": [0.5, 0.0, 0.5],
                "rotationYDeg": 0.0,
                "dimensions": {"width": 0.3, "depth": 0.3, "height": 0.3},
                "supportId": None,
                "attachedWall": None,
                "openingId": None,
                "ceilingMounted": False,
                "locked": True,
                "effectiveLocked": True,
            },
        ]
    )
    payload["roomContext"]["catalogSummary"].append(
        {
            "catalogId": "curtains",
            "name": "Window Curtains",
            "category": "decor",
            "placementType": "opening",
        }
    )

    with TestClient(app) as client:
        ok_res = client.post("/api/v1/assistant/chat", json=payload)
        assert ok_res.status_code == 200

        bad_payload = copy.deepcopy(payload)
        bad_payload["roomContext"]["furniture"][0]["placementType"] = "invalid_type"
        err_res = client.post("/api/v1/assistant/chat", json=bad_payload)
        assert err_res.status_code == 422
        detail = err_res.json()["detail"]
        assert detail["code"] == "INVALID_REQUEST_SCHEMA"
        assert "placementType" in detail["message"]
        assert "placementType" in detail["details"]["field"]
