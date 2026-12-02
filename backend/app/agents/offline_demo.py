from __future__ import annotations

from app.schemas.assistant import (
    ASSISTANT_CONTRACT_VERSION,
    AssistantProposal,
    AssistantRequest,
    AssistantResponse,
    AssistantWarning,
    MoveFurnitureAction,
    NearOpeningTarget,
    ProposedAction,
    ResizeRoomAction,
    RunOptimizationAction,
)
from app.tools.registry import build_proposal_from_actions, build_verified_metric_references


def run_offline_demo_turn(request: AssistantRequest) -> AssistantResponse:
    """Deterministic rule-based offline router for contract & fallback testing."""
    ctx = request.roomContext
    msg = request.message.lower()
    actions: list[ProposedAction] = []
    reasons: list[str] = []
    warnings: list[AssistantWarning] = [
        AssistantWarning(
            code="OFFLINE_DEMO_MODE",
            message="Offline Demo Mode — deterministic predefined actions.",
            severity="info",
        )
    ]

    if "explain" in msg or "problem" in msg or "issue" in msg or "spatial" in msg:
        spatial = ctx.spatialReportSummary
        viol_summary = (
            "; ".join(v.message for v in spatial.violations[:3]) or "No active spatial errors."
        )
        text = (
            f"Observed room score {spatial.overallScore}/100 "
            f"({spatial.blockingCollisionCount} blocking collision(s), "
            f"{spatial.blockedDoorCount} blocked doorway(s)). {viol_summary}"
        )
    elif "optim" in msg or "circulat" in msg:
        bed = next(
            (f for f in ctx.furniture if "bed" in f.catalogId or "bed" in f.label.lower()), None
        )
        lock_ids = [bed.id] if bed and ("bed" in msg or "keep" in msg or "fix" in msg) else []
        actions.append(
            RunOptimizationAction(
                type="run_optimization",
                presetId="circulation",
                requestLockIds=lock_ids,
                requireAllDoorsAccessible=True,
                prioritizeWindowWorkspace=False,
                mode="interactive-time-budget",
            )
        )
        reasons.append("Run Clear Circulation Priority optimization with request-scoped locks.")
        text = "Prepared a Clear Circulation Priority optimization proposal for your confirmation."
    elif "desk" in msg and "window" in msg:
        desk = next(
            (f for f in ctx.furniture if "desk" in f.catalogId or "desk" in f.label.lower()), None
        )
        window = next((o for o in ctx.openings if o.kind == "window"), None)
        if desk and window:
            actions.append(
                MoveFurnitureAction(
                    type="move_furniture",
                    furnitureId=desk.id,
                    target=NearOpeningTarget(kind="near_opening", openingId=window.id),
                )
            )
            reasons.append(f"Move {desk.label} near {window.label}.")
            text = f"Proposed moving {desk.label} near {window.label} for preview and confirmation."
        else:
            text = "Could not locate both a desk and a window in the current room snapshot."
    elif "resize" in msg or "width" in msg or "six" in msg or "6" in msg:
        actions.append(ResizeRoomAction(type="resize_room", width=6.0))
        reasons.append("Resize room width to 6.0 m.")
        text = "Proposed resizing room width to 6.0 m for preview and confirmation."
    else:
        text = (
            "Offline Demo Mode — deterministic predefined actions only supports spatial explanations, "
            "circulation optimization, moving the desk near a window, and room resizing."
        )

    proposals: list[AssistantProposal] = []
    if actions:
        proposals.append(
            build_proposal_from_actions(
                request_id=request.requestId,
                ctx=ctx,
                actions=actions,
                reasons=reasons,
            )
        )

    return AssistantResponse(
        requestId=request.requestId,
        contractVersion=ASSISTANT_CONTRACT_VERSION,
        baseRevisionKey=ctx.baseRevisionKey,
        modeUsed="offline-demo",
        assistantMessage=text,
        citedMetrics=build_verified_metric_references(ctx),
        proposals=proposals,
        warnings=warnings,
        usage=None,
    )
