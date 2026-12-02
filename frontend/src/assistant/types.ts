import type {
  OptimizationExecutionMode,
  OptimizationPresetId,
  OptimizationWeights,
} from '../optimization/types';
import type { SpatialSeverity, ViolationCategory } from '../spatial/types';
import type { OpeningKind, PlacementType, WallOrientation } from '../types/room';

export const ASSISTANT_CONTRACT_VERSION = '1.0.0' as const;

export type AssistantExecutionMode = 'online' | 'offline-demo';

export type AssistantHistoryRole = 'user' | 'assistant';

export interface AssistantHistoryEntry {
  role: AssistantHistoryRole;
  content: string;
  baseRevisionKey?: string;
}

export interface RoomContextDimensions {
  width: number;
  length: number;
  height: number;
  wallThickness: number;
  floorThickness: number;
  floorAreaM2: number;
}

export interface RoomContextOpening {
  id: string;
  kind: OpeningKind;
  wall: WallOrientation;
  normalizedPosition: number;
  width: number;
  height: number;
  sillHeight: number;
  label: string;
}

export interface RoomContextFurniture {
  id: string;
  catalogId: string;
  label: string;
  placementType: PlacementType;
  position: [number, number, number];
  rotationYDeg: number;
  dimensions: {
    width: number;
    depth: number;
    height: number;
  };
  supportId: string | null;
  attachedWall: WallOrientation | null;
  openingId: string | null;
  ceilingMounted: boolean;
  locked: boolean;
  effectiveLocked: boolean;
}

export interface RoomContextCatalogItem {
  catalogId: string;
  name: string;
  category: string;
  placementType: PlacementType;
}

export interface RoomContextViolation {
  id: string;
  category: ViolationCategory;
  severity: SpatialSeverity;
  message: string;
  objectIds: string[];
  metricValue: number | null;
  unit: string | null;
}

export interface RoomContextSpatialSummary {
  physicallyFeasible: boolean;
  overallScore: number;
  subScores: {
    ergonomics: number;
    circulation: number | null;
    daylight: number | null;
    spaceUtilization: number;
  };
  blockingCollisionCount: number;
  blockedDoorCount: number;
  violations: RoomContextViolation[];
  circulationSummary: {
    accessibleWalkableRatio: number | null;
    connectedDoorCount: number;
    totalDoorCount: number;
  };
  doorways: Array<{
    openingId: string;
    label: string;
    status: 'clear' | 'partial-obstruction' | 'blocked';
    approachClearDepth: number;
  }>;
  windows: Array<{
    openingId: string;
    label: string;
    physicalObstructionRatio: number;
    physicallyObstructed: boolean;
  }>;
}

export interface RoomContextCandidateSummary {
  candidateId: string;
  rank: number;
  compositeUtility: number;
  ergonomicScore: number | null;
  accessibleWalkableRatio: number | null;
  physicallyFeasible: boolean;
  moveSummaries: string[];
}

export interface RoomContextOptimizationState {
  presetId: OptimizationPresetId;
  weights: OptimizationWeights;
  prioritizeWindowWorkspace: boolean;
  requireAllDoorsAccessible: boolean;
  lockedFurnitureIds: string[];
  recentCandidates: RoomContextCandidateSummary[];
}

export interface RoomContextSnapshot {
  contractVersion: typeof ASSISTANT_CONTRACT_VERSION;
  baseRevisionKey: string;
  lockSignature: string;
  spatialConfigSignature: string;
  optimizationConfigSignature: string;
  dimensions: RoomContextDimensions;
  openings: RoomContextOpening[];
  furniture: RoomContextFurniture[];
  catalogSummary: RoomContextCatalogItem[];
  spatialReportSummary: RoomContextSpatialSummary;
  optimizationState: RoomContextOptimizationState;
}

export type SemanticMoveTarget =
  | {
      kind: 'near_opening';
      openingId: string;
      preferredDistanceM?: number;
    }
  | {
      kind: 'against_wall';
      wall: WallOrientation;
      normalizedPosition?: number;
    }
  | {
      kind: 'near_furniture';
      targetFurnitureId: string;
      preferredSide?: 'left' | 'right' | 'front' | 'back' | 'any';
    }
  | {
      kind: 'relative_translation';
      deltaX: number;
      deltaZ: number;
    }
  | {
      kind: 'explicit_position';
      x: number;
      z: number;
    };

export type SemanticRotationTarget =
  | {
      kind: 'relative_rotation';
      deltaDeg: number;
    }
  | {
      kind: 'explicit_rotation';
      rotationYDeg: number;
    };

export type ProposedAction =
  | {
      type: 'move_furniture';
      furnitureId: string;
      target: SemanticMoveTarget;
    }
  | {
      type: 'rotate_furniture';
      furnitureId: string;
      target: SemanticRotationTarget;
    }
  | {
      type: 'add_furniture';
      catalogId: string;
      label?: string;
      target?: SemanticMoveTarget;
      rotationYDeg?: number;
    }
  | {
      type: 'remove_furniture';
      furnitureId: string;
      confirmCascade?: boolean;
    }
  | {
      type: 'resize_room';
      width?: number;
      length?: number;
      height?: number;
      wallThickness?: number;
    }
  | {
      type: 'add_opening';
      kind: OpeningKind;
      wall: WallOrientation;
      normalizedPosition: number;
      width: number;
      height: number;
      sillHeight: number;
      label?: string;
    }
  | {
      type: 'update_opening';
      openingId: string;
      wall?: WallOrientation;
      normalizedPosition?: number;
      width?: number;
      height?: number;
      sillHeight?: number;
      label?: string;
    }
  | {
      type: 'set_optimization_preferences';
      presetId?: OptimizationPresetId;
      weights?: Partial<OptimizationWeights>;
      prioritizeWindowWorkspace?: boolean;
      requireAllDoorsAccessible?: boolean;
    }
  | {
      type: 'set_furniture_locks';
      lockIds?: string[];
      unlockIds?: string[];
      scope: 'request' | 'session';
    }
  | {
      type: 'run_optimization';
      presetId?: OptimizationPresetId;
      requestLockIds?: string[];
      requireAllDoorsAccessible?: boolean;
      prioritizeWindowWorkspace?: boolean;
      mode?: OptimizationExecutionMode;
    };

export interface AssistantProposal {
  proposalId: string;
  requestId: string;
  contractVersion: typeof ASSISTANT_CONTRACT_VERSION;
  baseRevisionKey: string;
  lockSignature: string;
  spatialConfigSignature: string;
  optimizationConfigSignature?: string;
  title: string;
  summary: string;
  actions: ProposedAction[];
}

export interface MetricReference {
  metricId: string;
  label: string;
  objectIds: string[];
  baseRevisionKey: string;
  unit: '%' | 'm' | 'deg' | 'score' | 'count' | 'pp' | 'ratio';
  value: number | null;
  availability: 'available' | 'unavailable';
}

export interface AssistantWarning {
  code: string;
  message: string;
  severity: 'info' | 'warning';
}

export interface AssistantUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  cost: number | null;
  costCurrency: string | null;
  costSource: 'provider_reported' | 'unavailable';
  model: string | null;
}

export interface StructuredError {
  code: string;
  message: string;
  retryable: boolean;
  suggestOfflineDemo: boolean;
  details?: Record<string, string | number | boolean | null>;
}

export interface AssistantRequest {
  requestId: string;
  contractVersion: typeof ASSISTANT_CONTRACT_VERSION;
  message: string;
  mode: AssistantExecutionMode;
  history: AssistantHistoryEntry[];
  roomContext: RoomContextSnapshot;
}

export interface AssistantResponse {
  requestId: string;
  contractVersion: typeof ASSISTANT_CONTRACT_VERSION;
  baseRevisionKey: string;
  modeUsed: AssistantExecutionMode;
  assistantMessage: string;
  citedMetrics: MetricReference[];
  proposals: AssistantProposal[];
  warnings: AssistantWarning[];
  usage: AssistantUsage | null;
}

export interface BackendHealthResponse {
  status: 'ok';
  providerConfigured: boolean;
  model: string;
  offlineDemoAvailable: boolean;
  contractVersion: typeof ASSISTANT_CONTRACT_VERSION;
}

export type ProposalLifecycleStatus =
  | 'proposed'
  | 'validation_failed'
  | 'validated'
  | 'previewing'
  | 'confirmed'
  | 'applying'
  | 'applied'
  | 'rejected'
  | 'cancelled'
  | 'stale';

export type AssistantOptimizationStatus =
  | 'requested'
  | 'running'
  | 'completed'
  | 'no_improvement_found'
  | 'no_feasible_candidate_found'
  | 'constraint_conflict'
  | 'cancelled'
  | 'error';
