from __future__ import annotations

import math
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ASSISTANT_CONTRACT_VERSION = "1.0.0"

WallOrientation = Literal["west", "south", "east", "north"]
OpeningKind = Literal["door", "window"]
PlacementType = Literal["floor", "surface", "wall", "opening", "ceiling", "fixed"]
OptimizationPresetId = Literal[
    "balanced",
    "open-space",
    "circulation",
    "daylight-study",
    "gentle-refinement",
]
ExecutionMode = Literal["online", "offline-demo"]


class StrictBaseModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class CoercedStrictBaseModel(BaseModel):
    """Strict field forbid + no NaN/Inf, allowing standard JSON float->int or string->number checks where typed."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


def _ensure_finite(value: float) -> float:
    if not math.isfinite(value):
        raise ValueError("Numeric value must be finite")
    return value


class AssistantHistoryEntry(CoercedStrictBaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)
    baseRevisionKey: str | None = Field(default=None, min_length=1, max_length=4096)


class RoomContextDimensions(CoercedStrictBaseModel):
    width: float = Field(gt=0.0, le=25.0)
    length: float = Field(gt=0.0, le=25.0)
    height: float = Field(gt=0.0, le=10.0)
    wallThickness: float = Field(gt=0.0, le=1.0)
    floorThickness: float = Field(gt=0.0, le=1.0)
    floorAreaM2: float = Field(gt=0.0, le=625.0)


class RoomContextOpening(CoercedStrictBaseModel):
    id: str = Field(min_length=1, max_length=120)
    kind: OpeningKind
    wall: WallOrientation
    normalizedPosition: float = Field(gt=0.0, lt=1.0)
    width: float = Field(gt=0.0, le=12.0)
    height: float = Field(gt=0.0, le=8.0)
    sillHeight: float = Field(ge=0.0, le=8.0)
    label: str = Field(min_length=1, max_length=160)


class FurnitureDimensions(CoercedStrictBaseModel):
    width: float = Field(gt=0.0)
    depth: float = Field(gt=0.0)
    height: float = Field(gt=0.0)


class RoomContextFurniture(CoercedStrictBaseModel):
    id: str = Field(min_length=1, max_length=120)
    catalogId: str = Field(min_length=1, max_length=120)
    label: str = Field(min_length=1, max_length=160)
    placementType: PlacementType
    position: tuple[float, float, float]
    rotationYDeg: float = Field(ge=-360.0, le=360.0)
    dimensions: FurnitureDimensions
    supportId: str | None = Field(default=None, min_length=1, max_length=120)
    attachedWall: WallOrientation | None = None
    openingId: str | None = Field(default=None, min_length=1, max_length=120)
    ceilingMounted: bool
    locked: bool
    effectiveLocked: bool

    @field_validator("position")
    @classmethod
    def _validate_position(cls, value: tuple[float, float, float]) -> tuple[float, float, float]:
        return (_ensure_finite(value[0]), _ensure_finite(value[1]), _ensure_finite(value[2]))


class RoomContextCatalogItem(CoercedStrictBaseModel):
    catalogId: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=160)
    category: str = Field(min_length=1, max_length=80)
    placementType: PlacementType


class RoomContextViolation(CoercedStrictBaseModel):
    id: str = Field(min_length=1, max_length=160)
    category: Literal[
        "boundary",
        "collision",
        "doorway",
        "window",
        "clearance",
        "circulation",
        "attachment",
    ]
    severity: Literal["error", "warning", "info"]
    message: str = Field(min_length=1, max_length=500)
    objectIds: list[str] = Field(max_length=20)
    metricValue: float | None = None
    unit: str | None = Field(default=None, max_length=32)


class RoomContextSubScores(CoercedStrictBaseModel):
    ergonomics: float = Field(ge=0.0, le=100.0)
    circulation: float | None = Field(default=None, ge=0.0, le=100.0)
    daylight: float | None = Field(default=None, ge=0.0, le=100.0)
    spaceUtilization: float = Field(ge=0.0, le=100.0)


class RoomContextCirculationSummary(CoercedStrictBaseModel):
    accessibleWalkableRatio: float | None = Field(default=None, ge=0.0, le=1.0)
    connectedDoorCount: int = Field(ge=0)
    totalDoorCount: int = Field(ge=0)


class RoomContextDoorway(CoercedStrictBaseModel):
    openingId: str = Field(min_length=1)
    label: str = Field(min_length=1)
    status: Literal["clear", "partial-obstruction", "blocked"]
    approachClearDepth: float = Field(ge=0.0)


class RoomContextWindow(CoercedStrictBaseModel):
    openingId: str = Field(min_length=1)
    label: str = Field(min_length=1)
    physicalObstructionRatio: float = Field(ge=0.0, le=1.0)
    physicallyObstructed: bool


class RoomContextSpatialSummary(CoercedStrictBaseModel):
    physicallyFeasible: bool
    overallScore: float = Field(ge=0.0, le=100.0)
    subScores: RoomContextSubScores
    blockingCollisionCount: int = Field(ge=0)
    blockedDoorCount: int = Field(ge=0)
    violations: list[RoomContextViolation] = Field(max_length=60)
    circulationSummary: RoomContextCirculationSummary
    doorways: list[RoomContextDoorway] = Field(max_length=20)
    windows: list[RoomContextWindow] = Field(max_length=20)


class OptimizationWeights(CoercedStrictBaseModel):
    ergonomics: float = Field(ge=0.0, le=1.0)
    spaceUtilization: float = Field(ge=0.0, le=1.0)
    circulation: float = Field(ge=0.0, le=1.0)
    daylightProximity: float = Field(ge=0.0, le=1.0)
    userPreferences: float = Field(ge=0.0, le=1.0)


class PartialOptimizationWeights(CoercedStrictBaseModel):
    ergonomics: float | None = Field(default=None, ge=0.0, le=1.0)
    spaceUtilization: float | None = Field(default=None, ge=0.0, le=1.0)
    circulation: float | None = Field(default=None, ge=0.0, le=1.0)
    daylightProximity: float | None = Field(default=None, ge=0.0, le=1.0)
    userPreferences: float | None = Field(default=None, ge=0.0, le=1.0)


class RoomContextCandidateSummary(CoercedStrictBaseModel):
    candidateId: str = Field(min_length=1, max_length=120)
    rank: int = Field(ge=1, le=20)
    compositeUtility: float = Field(ge=0.0, le=1.0)
    ergonomicScore: float | None = Field(default=None, ge=0.0, le=100.0)
    accessibleWalkableRatio: float | None = Field(default=None, ge=0.0, le=1.0)
    physicallyFeasible: bool
    moveSummaries: list[str] = Field(max_length=24)


class RoomContextOptimizationState(CoercedStrictBaseModel):
    presetId: OptimizationPresetId
    weights: OptimizationWeights
    prioritizeWindowWorkspace: bool
    requireAllDoorsAccessible: bool
    lockedFurnitureIds: list[str] = Field(max_length=100)
    recentCandidates: list[RoomContextCandidateSummary] = Field(max_length=10)


class RoomContextSnapshot(CoercedStrictBaseModel):
    contractVersion: Literal["1.0.0"]
    baseRevisionKey: str = Field(min_length=1, max_length=4096)
    lockSignature: str = Field(max_length=2048)
    spatialConfigSignature: str = Field(min_length=1, max_length=256)
    optimizationConfigSignature: str = Field(min_length=1, max_length=2048)
    dimensions: RoomContextDimensions
    openings: list[RoomContextOpening] = Field(max_length=30)
    furniture: list[RoomContextFurniture] = Field(max_length=100)
    catalogSummary: list[RoomContextCatalogItem] = Field(max_length=60)
    spatialReportSummary: RoomContextSpatialSummary
    optimizationState: RoomContextOptimizationState


class NearOpeningTarget(CoercedStrictBaseModel):
    kind: Literal["near_opening"]
    openingId: str = Field(min_length=1, max_length=120)
    preferredDistanceM: float | None = Field(default=None, ge=0.0, le=4.0)


class AgainstWallTarget(CoercedStrictBaseModel):
    kind: Literal["against_wall"]
    wall: WallOrientation
    normalizedPosition: float | None = Field(default=None, gt=0.0, lt=1.0)


class NearFurnitureTarget(CoercedStrictBaseModel):
    kind: Literal["near_furniture"]
    targetFurnitureId: str = Field(min_length=1, max_length=120)
    preferredSide: Literal["left", "right", "front", "back", "any"] | None = None


class RelativeTranslationTarget(CoercedStrictBaseModel):
    kind: Literal["relative_translation"]
    deltaX: float = Field(ge=-15.0, le=15.0)
    deltaZ: float = Field(ge=-15.0, le=15.0)


class ExplicitPositionTarget(CoercedStrictBaseModel):
    kind: Literal["explicit_position"]
    x: float = Field(ge=0.0, le=25.0)
    z: float = Field(ge=0.0, le=25.0)


SemanticMoveTarget = Annotated[
    NearOpeningTarget
    | AgainstWallTarget
    | NearFurnitureTarget
    | RelativeTranslationTarget
    | ExplicitPositionTarget,
    Field(discriminator="kind"),
]


class RelativeRotationTarget(CoercedStrictBaseModel):
    kind: Literal["relative_rotation"]
    deltaDeg: float = Field(ge=-360.0, le=360.0)


class ExplicitRotationTarget(CoercedStrictBaseModel):
    kind: Literal["explicit_rotation"]
    rotationYDeg: float = Field(ge=-360.0, le=360.0)


SemanticRotationTarget = Annotated[
    RelativeRotationTarget | ExplicitRotationTarget,
    Field(discriminator="kind"),
]


class MoveFurnitureAction(CoercedStrictBaseModel):
    type: Literal["move_furniture"]
    furnitureId: str = Field(min_length=1, max_length=120)
    target: SemanticMoveTarget


class RotateFurnitureAction(CoercedStrictBaseModel):
    type: Literal["rotate_furniture"]
    furnitureId: str = Field(min_length=1, max_length=120)
    target: SemanticRotationTarget


class AddFurnitureAction(CoercedStrictBaseModel):
    type: Literal["add_furniture"]
    catalogId: str = Field(min_length=1, max_length=120)
    label: str | None = Field(default=None, min_length=1, max_length=160)
    target: SemanticMoveTarget | None = None
    rotationYDeg: float | None = Field(default=None, ge=-360.0, le=360.0)


class RemoveFurnitureAction(CoercedStrictBaseModel):
    type: Literal["remove_furniture"]
    furnitureId: str = Field(min_length=1, max_length=120)
    confirmCascade: bool | None = None


class ResizeRoomAction(CoercedStrictBaseModel):
    type: Literal["resize_room"]
    width: float | None = Field(default=None, gt=0.0, le=25.0)
    length: float | None = Field(default=None, gt=0.0, le=25.0)
    height: float | None = Field(default=None, gt=0.0, le=10.0)
    wallThickness: float | None = Field(default=None, gt=0.0, le=1.0)


class AddOpeningAction(CoercedStrictBaseModel):
    type: Literal["add_opening"]
    kind: OpeningKind
    wall: WallOrientation
    normalizedPosition: float = Field(gt=0.0, lt=1.0)
    width: float = Field(gt=0.0, le=12.0)
    height: float = Field(gt=0.0, le=8.0)
    sillHeight: float = Field(ge=0.0, le=8.0)
    label: str | None = Field(default=None, min_length=1, max_length=160)


class UpdateOpeningAction(CoercedStrictBaseModel):
    type: Literal["update_opening"]
    openingId: str = Field(min_length=1, max_length=120)
    wall: WallOrientation | None = None
    normalizedPosition: float | None = Field(default=None, gt=0.0, lt=1.0)
    width: float | None = Field(default=None, gt=0.0, le=12.0)
    height: float | None = Field(default=None, gt=0.0, le=8.0)
    sillHeight: float | None = Field(default=None, ge=0.0, le=8.0)
    label: str | None = Field(default=None, min_length=1, max_length=160)


class SetOptimizationPreferencesAction(CoercedStrictBaseModel):
    type: Literal["set_optimization_preferences"]
    presetId: OptimizationPresetId | None = None
    weights: PartialOptimizationWeights | None = None
    prioritizeWindowWorkspace: bool | None = None
    requireAllDoorsAccessible: bool | None = None


class SetFurnitureLocksAction(CoercedStrictBaseModel):
    type: Literal["set_furniture_locks"]
    lockIds: list[str] | None = Field(default=None, max_length=50)
    unlockIds: list[str] | None = Field(default=None, max_length=50)
    scope: Literal["request", "session"]


class RunOptimizationAction(CoercedStrictBaseModel):
    type: Literal["run_optimization"]
    presetId: OptimizationPresetId | None = None
    requestLockIds: list[str] | None = Field(default=None, max_length=50)
    requireAllDoorsAccessible: bool | None = None
    prioritizeWindowWorkspace: bool | None = None
    mode: Literal["deterministic-budget", "interactive-time-budget"] | None = None


ProposedAction = Annotated[
    MoveFurnitureAction
    | RotateFurnitureAction
    | AddFurnitureAction
    | RemoveFurnitureAction
    | ResizeRoomAction
    | AddOpeningAction
    | UpdateOpeningAction
    | SetOptimizationPreferencesAction
    | SetFurnitureLocksAction
    | RunOptimizationAction,
    Field(discriminator="type"),
]


class AssistantProposal(CoercedStrictBaseModel):
    proposalId: str = Field(min_length=1, max_length=120)
    requestId: str = Field(min_length=1, max_length=120)
    contractVersion: Literal["1.0.0"]
    baseRevisionKey: str = Field(min_length=1, max_length=4096)
    lockSignature: str = Field(max_length=2048)
    spatialConfigSignature: str = Field(min_length=1, max_length=256)
    optimizationConfigSignature: str | None = Field(default=None, min_length=1, max_length=2048)
    title: str = Field(min_length=1, max_length=200)
    summary: str = Field(min_length=1, max_length=800)
    actions: list[ProposedAction] = Field(min_length=1, max_length=12)


class MetricReference(CoercedStrictBaseModel):
    metricId: str = Field(min_length=1, max_length=120)
    label: str = Field(min_length=1, max_length=160)
    objectIds: list[str] = Field(max_length=20)
    baseRevisionKey: str = Field(min_length=1, max_length=4096)
    unit: Literal["%", "m", "deg", "score", "count", "pp", "ratio"]
    value: float | None = None
    availability: Literal["available", "unavailable"]


class AssistantWarning(CoercedStrictBaseModel):
    code: str = Field(min_length=1, max_length=80)
    message: str = Field(min_length=1, max_length=500)
    severity: Literal["info", "warning"]


class AssistantUsage(CoercedStrictBaseModel):
    promptTokens: int | None = Field(default=None, ge=0)
    completionTokens: int | None = Field(default=None, ge=0)
    totalTokens: int | None = Field(default=None, ge=0)
    cost: float | None = Field(default=None, ge=0.0)
    costCurrency: str | None = Field(default=None, max_length=16)
    costSource: Literal["provider_reported", "unavailable"]
    model: str | None = Field(default=None, max_length=160)


class StructuredError(CoercedStrictBaseModel):
    code: str = Field(min_length=1, max_length=80)
    message: str = Field(min_length=1, max_length=500)
    retryable: bool
    suggestOfflineDemo: bool
    details: dict[str, str | int | float | bool | None] | None = None


class AssistantRequest(CoercedStrictBaseModel):
    requestId: str = Field(min_length=1, max_length=120)
    contractVersion: Literal["1.0.0"]
    message: str = Field(min_length=1, max_length=2000)
    mode: ExecutionMode
    history: list[AssistantHistoryEntry] = Field(max_length=8)
    roomContext: RoomContextSnapshot


class AssistantResponse(CoercedStrictBaseModel):
    requestId: str = Field(min_length=1, max_length=120)
    contractVersion: Literal["1.0.0"]
    baseRevisionKey: str = Field(min_length=1, max_length=4096)
    modeUsed: ExecutionMode
    assistantMessage: str = Field(min_length=1, max_length=4000)
    citedMetrics: list[MetricReference] = Field(max_length=30)
    proposals: list[AssistantProposal] = Field(max_length=5)
    warnings: list[AssistantWarning] = Field(max_length=10)
    usage: AssistantUsage | None = None


class BackendHealthResponse(CoercedStrictBaseModel):
    status: Literal["ok"]
    providerConfigured: bool
    model: str
    offlineDemoAvailable: bool
    contractVersion: Literal["1.0.0"]
