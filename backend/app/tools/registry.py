from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.schemas.assistant import (
    ASSISTANT_CONTRACT_VERSION,
    AddFurnitureAction,
    AddOpeningAction,
    AssistantProposal,
    MetricReference,
    MoveFurnitureAction,
    OptimizationPresetId,
    PartialOptimizationWeights,
    ProposedAction,
    RemoveFurnitureAction,
    ResizeRoomAction,
    RoomContextSnapshot,
    RotateFurnitureAction,
    RunOptimizationAction,
    SemanticMoveTarget,
    SemanticRotationTarget,
    SetFurnitureLocksAction,
    SetOptimizationPreferencesAction,
    UpdateOpeningAction,
)

SideEffectClass = Literal["read-only", "propose-edit", "propose-optimize"]
ExecutionLocation = Literal["backend", "frontend"]


class _StrictArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class EmptyArgs(_StrictArgs):
    pass


class ExplainViolationArgs(_StrictArgs):
    violationId: str | None = Field(default=None, min_length=1, max_length=160)
    objectId: str | None = Field(default=None, min_length=1, max_length=120)


class ProposeMoveArgs(_StrictArgs):
    furnitureId: str = Field(min_length=1, max_length=120)
    target: SemanticMoveTarget
    reason: str = Field(min_length=1, max_length=300)


class ProposeRotateArgs(_StrictArgs):
    furnitureId: str = Field(min_length=1, max_length=120)
    target: SemanticRotationTarget
    reason: str = Field(min_length=1, max_length=300)


class ProposeAddFurnitureArgs(_StrictArgs):
    catalogId: str = Field(min_length=1, max_length=120)
    label: str | None = Field(default=None, min_length=1, max_length=160)
    target: SemanticMoveTarget | None = None
    rotationYDeg: float | None = Field(default=None, ge=-360.0, le=360.0)
    reason: str = Field(min_length=1, max_length=300)


class ProposeRemoveFurnitureArgs(_StrictArgs):
    furnitureId: str = Field(min_length=1, max_length=120)
    confirmCascade: bool | None = None
    reason: str = Field(min_length=1, max_length=300)


class ProposeResizeRoomArgs(_StrictArgs):
    width: float | None = Field(default=None, gt=0.0, le=25.0)
    length: float | None = Field(default=None, gt=0.0, le=25.0)
    height: float | None = Field(default=None, gt=0.0, le=10.0)
    wallThickness: float | None = Field(default=None, gt=0.0, le=1.0)
    reason: str = Field(min_length=1, max_length=300)


class ProposeAddOpeningArgs(_StrictArgs):
    kind: Literal["door", "window"]
    wall: Literal["west", "south", "east", "north"]
    normalizedPosition: float = Field(gt=0.0, lt=1.0)
    width: float = Field(gt=0.0, le=12.0)
    height: float = Field(gt=0.0, le=8.0)
    sillHeight: float = Field(ge=0.0, le=8.0)
    label: str | None = Field(default=None, min_length=1, max_length=160)
    reason: str = Field(min_length=1, max_length=300)


class ProposeUpdateOpeningArgs(_StrictArgs):
    openingId: str = Field(min_length=1, max_length=120)
    wall: Literal["west", "south", "east", "north"] | None = None
    normalizedPosition: float | None = Field(default=None, gt=0.0, lt=1.0)
    width: float | None = Field(default=None, gt=0.0, le=12.0)
    height: float | None = Field(default=None, gt=0.0, le=8.0)
    sillHeight: float | None = Field(default=None, ge=0.0, le=8.0)
    label: str | None = Field(default=None, min_length=1, max_length=160)
    reason: str = Field(min_length=1, max_length=300)


class ProposeOptimizationPreferencesArgs(_StrictArgs):
    presetId: OptimizationPresetId | None = None
    weights: PartialOptimizationWeights | None = None
    prioritizeWindowWorkspace: bool | None = None
    requireAllDoorsAccessible: bool | None = None
    reason: str = Field(min_length=1, max_length=300)


class ProposeFurnitureLocksArgs(_StrictArgs):
    lockIds: list[str] | None = Field(default=None, max_length=50)
    unlockIds: list[str] | None = Field(default=None, max_length=50)
    scope: Literal["request", "session"] = "request"
    reason: str = Field(min_length=1, max_length=300)


class RequestLayoutOptimizationArgs(_StrictArgs):
    presetId: OptimizationPresetId | None = None
    requestLockIds: list[str] | None = Field(default=None, max_length=50)
    requireAllDoorsAccessible: bool | None = None
    prioritizeWindowWorkspace: bool | None = None
    mode: Literal["deterministic-budget", "interactive-time-budget"] | None = None
    reason: str = Field(min_length=1, max_length=300)


@dataclass(frozen=True, slots=True)
class ToolDefinition:
    name: str
    description: str
    side_effect_class: SideEffectClass
    execution_location: ExecutionLocation
    requires_confirmation: bool
    args_model: type[BaseModel]

    def to_openai_tool(self) -> dict[str, Any]:
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.args_model.model_json_schema(),
            },
        }


TOOL_DEFINITIONS: dict[str, ToolDefinition] = {
    "get_room_summary": ToolDefinition(
        name="get_room_summary",
        description="Read current room dimensions, openings, and locked furniture IDs from the committed project snapshot.",
        side_effect_class="read-only",
        execution_location="backend",
        requires_confirmation=False,
        args_model=EmptyArgs,
    ),
    "get_furniture_inventory": ToolDefinition(
        name="get_furniture_inventory",
        description="Read all furniture instances currently in the room plus available catalog items.",
        side_effect_class="read-only",
        execution_location="backend",
        requires_confirmation=False,
        args_model=EmptyArgs,
    ),
    "get_spatial_report": ToolDefinition(
        name="get_spatial_report",
        description="Read authoritative v0.4.0 spatial feasibility, score breakdown, doorway/window status, circulation ratio, and violations.",
        side_effect_class="read-only",
        execution_location="backend",
        requires_confirmation=False,
        args_model=EmptyArgs,
    ),
    "explain_spatial_violation": ToolDefinition(
        name="explain_spatial_violation",
        description="Inspect details of spatial violations, optionally filtered by violationId or objectId.",
        side_effect_class="read-only",
        execution_location="backend",
        requires_confirmation=False,
        args_model=ExplainViolationArgs,
    ),
    "compare_layout_candidates": ToolDefinition(
        name="compare_layout_candidates",
        description="Compare recently computed v0.5.0 Web Worker optimization candidates.",
        side_effect_class="read-only",
        execution_location="backend",
        requires_confirmation=False,
        args_model=EmptyArgs,
    ),
    "propose_furniture_move": ToolDefinition(
        name="propose_furniture_move",
        description="Propose moving a furniture item using a semantic spatial target (near_opening, against_wall, near_furniture, relative_translation, or explicit_position).",
        side_effect_class="propose-edit",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeMoveArgs,
    ),
    "propose_furniture_rotation": ToolDefinition(
        name="propose_furniture_rotation",
        description="Propose rotating a furniture item by relative_rotation or explicit_rotation in degrees.",
        side_effect_class="propose-edit",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeRotateArgs,
    ),
    "propose_add_furniture": ToolDefinition(
        name="propose_add_furniture",
        description="Propose adding a catalog furniture item with an optional semantic target.",
        side_effect_class="propose-edit",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeAddFurnitureArgs,
    ),
    "propose_remove_furniture": ToolDefinition(
        name="propose_remove_furniture",
        description="Propose removing a furniture item by furnitureId.",
        side_effect_class="propose-edit",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeRemoveFurnitureArgs,
    ),
    "propose_room_resize": ToolDefinition(
        name="propose_room_resize",
        description="Propose resizing room width, length, height, or wallThickness in meters.",
        side_effect_class="propose-edit",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeResizeRoomArgs,
    ),
    "propose_add_opening": ToolDefinition(
        name="propose_add_opening",
        description="Propose adding a door or window opening on west, south, east, or north wall.",
        side_effect_class="propose-edit",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeAddOpeningArgs,
    ),
    "propose_update_opening": ToolDefinition(
        name="propose_update_opening",
        description="Propose updating an existing door or window opening by openingId.",
        side_effect_class="propose-edit",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeUpdateOpeningArgs,
    ),
    "propose_optimization_preferences": ToolDefinition(
        name="propose_optimization_preferences",
        description="Propose updating optimization preset or objective weights.",
        side_effect_class="propose-optimize",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeOptimizationPreferencesArgs,
    ),
    "propose_furniture_locks": ToolDefinition(
        name="propose_furniture_locks",
        description="Propose locking or unlocking furniture IDs for request or session scope.",
        side_effect_class="propose-optimize",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=ProposeFurnitureLocksArgs,
    ),
    "request_layout_optimization": ToolDefinition(
        name="request_layout_optimization",
        description="Propose running the v0.5.0 Web Worker layout optimizer with optional preset and request-scoped locks.",
        side_effect_class="propose-optimize",
        execution_location="frontend",
        requires_confirmation=True,
        args_model=RequestLayoutOptimizationArgs,
    ),
}


def get_openai_tools() -> list[dict[str, Any]]:
    return [tool.to_openai_tool() for tool in TOOL_DEFINITIONS.values()]


def execute_allowlisted_tool(
    *,
    tool_name: str,
    arguments_json: str,
    ctx: RoomContextSnapshot,
) -> tuple[dict[str, Any], ProposedAction | None, str | None]:
    """Validate and execute one allowlisted tool against RoomContextSnapshot.

    Returns `(tool_result_payload, optional_proposed_action, optional_proposal_summary)`.
    """
    definition = TOOL_DEFINITIONS.get(tool_name)
    if definition is None:
        return (
            {"ok": False, "error": f"Tool '{tool_name}' is not in the allowlisted registry."},
            None,
            None,
        )

    try:
        raw_args = json.loads(arguments_json) if arguments_json.strip() else {}
    except json.JSONDecodeError as exc:
        return ({"ok": False, "error": f"Invalid JSON tool arguments: {exc.msg}"}, None, None)

    if not isinstance(raw_args, dict):
        return ({"ok": False, "error": "Tool arguments must be a JSON object."}, None, None)

    try:
        parsed = definition.args_model.model_validate(raw_args)
    except ValidationError as exc:
        return (
            {"ok": False, "error": f"Schema validation failed: {exc.errors()[0]['msg']}"},
            None,
            None,
        )

    if definition.side_effect_class == "read-only":
        return (_execute_read_only(tool_name, parsed, ctx), None, None)

    return _build_proposal_action(tool_name, parsed, ctx)


def _execute_read_only(tool_name: str, args: BaseModel, ctx: RoomContextSnapshot) -> dict[str, Any]:
    if tool_name == "get_room_summary":
        return {
            "ok": True,
            "baseRevisionKey": ctx.baseRevisionKey,
            "dimensions": ctx.dimensions.model_dump(),
            "openings": [o.model_dump() for o in ctx.openings],
            "lockedFurnitureIds": ctx.optimizationState.lockedFurnitureIds,
        }
    if tool_name == "get_furniture_inventory":
        return {
            "ok": True,
            "furniture": [f.model_dump() for f in ctx.furniture],
            "catalogSummary": [c.model_dump() for c in ctx.catalogSummary],
        }
    if tool_name == "get_spatial_report":
        return {
            "ok": True,
            "baseRevisionKey": ctx.baseRevisionKey,
            "spatialReportSummary": ctx.spatialReportSummary.model_dump(),
        }
    if tool_name == "explain_spatial_violation":
        assert isinstance(args, ExplainViolationArgs)
        matched = [
            v.model_dump()
            for v in ctx.spatialReportSummary.violations
            if (args.violationId is None or v.id == args.violationId)
            and (args.objectId is None or args.objectId in v.objectIds)
        ]
        return {"ok": True, "violations": matched}
    if tool_name == "compare_layout_candidates":
        return {
            "ok": True,
            "candidates": [c.model_dump() for c in ctx.optimizationState.recentCandidates],
        }
    return {"ok": False, "error": "Unsupported read-only tool."}


def _build_proposal_action(
    tool_name: str,
    args: BaseModel,
    ctx: RoomContextSnapshot,
) -> tuple[dict[str, Any], ProposedAction | None, str | None]:
    furniture_ids = {f.id for f in ctx.furniture}
    opening_ids = {o.id for o in ctx.openings}
    catalog_ids = {c.catalogId for c in ctx.catalogSummary}

    if isinstance(args, ProposeMoveArgs):
        if args.furnitureId not in furniture_ids:
            return (
                {"ok": False, "error": f"Unknown furnitureId '{args.furnitureId}'."},
                None,
                None,
            )
        action: ProposedAction = MoveFurnitureAction(
            type="move_furniture", furnitureId=args.furnitureId, target=args.target
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, ProposeRotateArgs):
        if args.furnitureId not in furniture_ids:
            return (
                {"ok": False, "error": f"Unknown furnitureId '{args.furnitureId}'."},
                None,
                None,
            )
        action = RotateFurnitureAction(
            type="rotate_furniture", furnitureId=args.furnitureId, target=args.target
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, ProposeAddFurnitureArgs):
        if catalog_ids and args.catalogId not in catalog_ids:
            return ({"ok": False, "error": f"Unknown catalogId '{args.catalogId}'."}, None, None)
        action = AddFurnitureAction(
            type="add_furniture",
            catalogId=args.catalogId,
            label=args.label,
            target=args.target,
            rotationYDeg=args.rotationYDeg,
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, ProposeRemoveFurnitureArgs):
        if args.furnitureId not in furniture_ids:
            return (
                {"ok": False, "error": f"Unknown furnitureId '{args.furnitureId}'."},
                None,
                None,
            )
        action = RemoveFurnitureAction(
            type="remove_furniture",
            furnitureId=args.furnitureId,
            confirmCascade=args.confirmCascade,
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, ProposeResizeRoomArgs):
        action = ResizeRoomAction(
            type="resize_room",
            width=args.width,
            length=args.length,
            height=args.height,
            wallThickness=args.wallThickness,
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, ProposeAddOpeningArgs):
        action = AddOpeningAction(
            type="add_opening",
            kind=args.kind,
            wall=args.wall,
            normalizedPosition=args.normalizedPosition,
            width=args.width,
            height=args.height,
            sillHeight=args.sillHeight,
            label=args.label,
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, ProposeUpdateOpeningArgs):
        if args.openingId not in opening_ids:
            return ({"ok": False, "error": f"Unknown openingId '{args.openingId}'."}, None, None)
        action = UpdateOpeningAction(
            type="update_opening",
            openingId=args.openingId,
            wall=args.wall,
            normalizedPosition=args.normalizedPosition,
            width=args.width,
            height=args.height,
            sillHeight=args.sillHeight,
            label=args.label,
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, ProposeOptimizationPreferencesArgs):
        action = SetOptimizationPreferencesAction(
            type="set_optimization_preferences",
            presetId=args.presetId,
            weights=args.weights,
            prioritizeWindowWorkspace=args.prioritizeWindowWorkspace,
            requireAllDoorsAccessible=args.requireAllDoorsAccessible,
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, ProposeFurnitureLocksArgs):
        for fid in (args.lockIds or []) + (args.unlockIds or []):
            if fid not in furniture_ids:
                return ({"ok": False, "error": f"Unknown furnitureId '{fid}'."}, None, None)
        action = SetFurnitureLocksAction(
            type="set_furniture_locks",
            lockIds=args.lockIds,
            unlockIds=args.unlockIds,
            scope=args.scope,
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    if isinstance(args, RequestLayoutOptimizationArgs):
        for fid in args.requestLockIds or []:
            if fid not in furniture_ids:
                return ({"ok": False, "error": f"Unknown requestLockId '{fid}'."}, None, None)
        action = RunOptimizationAction(
            type="run_optimization",
            presetId=args.presetId,
            requestLockIds=args.requestLockIds,
            requireAllDoorsAccessible=args.requireAllDoorsAccessible,
            prioritizeWindowWorkspace=args.prioritizeWindowWorkspace,
            mode=args.mode,
        )
        return (
            {"ok": True, "queuedForConfirmation": True, "action": action.model_dump()},
            action,
            args.reason,
        )

    return ({"ok": False, "error": "Unsupported proposal tool."}, None, None)


def build_proposal_from_actions(
    *,
    request_id: str,
    ctx: RoomContextSnapshot,
    actions: list[ProposedAction],
    reasons: list[str],
) -> AssistantProposal:
    title = (
        "Layout Optimization Proposal"
        if any(a.type == "run_optimization" for a in actions)
        else f"Proposed Room Update ({len(actions)} action{'s' if len(actions) > 1 else ''})"
    )
    summary = "; ".join(dict.fromkeys(reasons))[:780] or "Proposed design update ready for preview."
    return AssistantProposal(
        proposalId=f"prop-{uuid.uuid4().hex[:12]}",
        requestId=request_id,
        contractVersion=ASSISTANT_CONTRACT_VERSION,
        baseRevisionKey=ctx.baseRevisionKey,
        lockSignature=ctx.lockSignature,
        spatialConfigSignature=ctx.spatialConfigSignature,
        optimizationConfigSignature=ctx.optimizationConfigSignature,
        title=title,
        summary=summary,
        actions=actions,
    )


def build_verified_metric_references(ctx: RoomContextSnapshot) -> list[MetricReference]:
    """Build deterministic MetricReference cards directly from RoomContextSnapshot."""
    spatial = ctx.spatialReportSummary
    circ_ratio = spatial.circulationSummary.accessibleWalkableRatio
    refs = [
        MetricReference(
            metricId="overall_score",
            label="Overall Spatial Score",
            objectIds=[],
            baseRevisionKey=ctx.baseRevisionKey,
            unit="score",
            value=float(spatial.overallScore),
            availability="available",
        ),
        MetricReference(
            metricId="blocking_collision_count",
            label="Blocking Collisions",
            objectIds=[],
            baseRevisionKey=ctx.baseRevisionKey,
            unit="count",
            value=float(spatial.blockingCollisionCount),
            availability="available",
        ),
        MetricReference(
            metricId="accessible_walkable_ratio",
            label="Accessible Walkable Floor",
            objectIds=[d.openingId for d in spatial.doorways],
            baseRevisionKey=ctx.baseRevisionKey,
            unit="%",
            value=round(circ_ratio * 100.0, 1) if circ_ratio is not None else None,
            availability="available" if circ_ratio is not None else "unavailable",
        ),
    ]
    for doorway in spatial.doorways[:3]:
        refs.append(
            MetricReference(
                metricId=f"door_clear_depth_{doorway.openingId}",
                label=f"{doorway.label} Clear Depth",
                objectIds=[doorway.openingId],
                baseRevisionKey=ctx.baseRevisionKey,
                unit="m",
                value=round(doorway.approachClearDepth, 2),
                availability="available",
            )
        )
    return refs
