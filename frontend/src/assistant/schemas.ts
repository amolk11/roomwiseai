import { z } from 'zod';
import { ASSISTANT_CONTRACT_VERSION } from './types';

const FiniteNumber = z.number().finite();
const WallOrientationZ = z.enum(['west', 'south', 'east', 'north']);
const OpeningKindZ = z.enum(['door', 'window']);
const PlacementTypeZ = z.enum([
  'floor',
  'surface',
  'wall',
  'opening',
  'ceiling',
  'fixed',
]);
const OptimizationPresetIdZ = z.enum([
  'balanced',
  'open-space',
  'circulation',
  'daylight-study',
  'gentle-refinement',
]);

export const AssistantHistoryEntrySchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(2000),
    baseRevisionKey: z.string().min(1).max(4096).optional(),
  })
  .strict();

export const RoomContextDimensionsSchema = z
  .object({
    width: FiniteNumber.positive().max(25),
    length: FiniteNumber.positive().max(25),
    height: FiniteNumber.positive().max(10),
    wallThickness: FiniteNumber.positive().max(1),
    floorThickness: FiniteNumber.positive().max(1),
    floorAreaM2: FiniteNumber.positive().max(625),
  })
  .strict();

export const RoomContextOpeningSchema = z
  .object({
    id: z.string().min(1).max(120),
    kind: OpeningKindZ,
    wall: WallOrientationZ,
    normalizedPosition: FiniteNumber.gt(0).lt(1),
    width: FiniteNumber.positive().max(12),
    height: FiniteNumber.positive().max(8),
    sillHeight: FiniteNumber.min(0).max(8),
    label: z.string().min(1).max(160),
  })
  .strict();

export const RoomContextFurnitureSchema = z
  .object({
    id: z.string().min(1).max(120),
    catalogId: z.string().min(1).max(120),
    label: z.string().min(1).max(160),
    placementType: PlacementTypeZ,
    position: z.tuple([FiniteNumber, FiniteNumber, FiniteNumber]),
    rotationYDeg: FiniteNumber.min(-360).max(360),
    dimensions: z
      .object({
        width: FiniteNumber.positive(),
        depth: FiniteNumber.positive(),
        height: FiniteNumber.positive(),
      })
      .strict(),
    supportId: z.string().min(1).max(120).nullable(),
    attachedWall: WallOrientationZ.nullable(),
    openingId: z.string().min(1).max(120).nullable(),
    ceilingMounted: z.boolean(),
    locked: z.boolean(),
    effectiveLocked: z.boolean(),
  })
  .strict();

export const RoomContextCatalogItemSchema = z
  .object({
    catalogId: z.string().min(1).max(120),
    name: z.string().min(1).max(160),
    category: z.string().min(1).max(80),
    placementType: PlacementTypeZ,
  })
  .strict();

export const RoomContextViolationSchema = z
  .object({
    id: z.string().min(1).max(160),
    category: z.enum([
      'boundary',
      'collision',
      'doorway',
      'window',
      'clearance',
      'circulation',
      'attachment',
    ]),
    severity: z.enum(['error', 'warning', 'info']),
    message: z.string().min(1).max(500),
    objectIds: z.array(z.string().min(1).max(120)).max(20),
    metricValue: FiniteNumber.nullable(),
    unit: z.string().max(32).nullable(),
  })
  .strict();

export const RoomContextSpatialSummarySchema = z
  .object({
    physicallyFeasible: z.boolean(),
    overallScore: FiniteNumber.min(0).max(100),
    subScores: z
      .object({
        ergonomics: FiniteNumber.min(0).max(100),
        circulation: FiniteNumber.min(0).max(100).nullable(),
        daylight: FiniteNumber.min(0).max(100).nullable(),
        spaceUtilization: FiniteNumber.min(0).max(100),
      })
      .strict(),
    blockingCollisionCount: z.number().int().min(0),
    blockedDoorCount: z.number().int().min(0),
    violations: z.array(RoomContextViolationSchema).max(60),
    circulationSummary: z
      .object({
        accessibleWalkableRatio: FiniteNumber.min(0).max(1).nullable(),
        connectedDoorCount: z.number().int().min(0),
        totalDoorCount: z.number().int().min(0),
      })
      .strict(),
    doorways: z
      .array(
        z
          .object({
            openingId: z.string().min(1),
            label: z.string().min(1),
            status: z.enum(['clear', 'partial-obstruction', 'blocked']),
            approachClearDepth: FiniteNumber.min(0),
          })
          .strict()
      )
      .max(20),
    windows: z
      .array(
        z
          .object({
            openingId: z.string().min(1),
            label: z.string().min(1),
            physicalObstructionRatio: FiniteNumber.min(0).max(1),
            physicallyObstructed: z.boolean(),
          })
          .strict()
      )
      .max(20),
  })
  .strict();

export const OptimizationWeightsSchema = z
  .object({
    ergonomics: FiniteNumber.min(0).max(1),
    spaceUtilization: FiniteNumber.min(0).max(1),
    circulation: FiniteNumber.min(0).max(1),
    daylightProximity: FiniteNumber.min(0).max(1),
    userPreferences: FiniteNumber.min(0).max(1),
  })
  .strict();

export const RoomContextCandidateSummarySchema = z
  .object({
    candidateId: z.string().min(1).max(120),
    rank: z.number().int().min(1).max(20),
    compositeUtility: FiniteNumber.min(0).max(1),
    ergonomicScore: FiniteNumber.min(0).max(100).nullable(),
    accessibleWalkableRatio: FiniteNumber.min(0).max(1).nullable(),
    physicallyFeasible: z.boolean(),
    moveSummaries: z.array(z.string().min(1).max(300)).max(24),
  })
  .strict();

export const RoomContextSnapshotSchema = z
  .object({
    contractVersion: z.literal(ASSISTANT_CONTRACT_VERSION),
    baseRevisionKey: z.string().min(1).max(4096),
    lockSignature: z.string().max(2048),
    spatialConfigSignature: z.string().min(1).max(256),
    optimizationConfigSignature: z.string().min(1).max(2048),
    dimensions: RoomContextDimensionsSchema,
    openings: z.array(RoomContextOpeningSchema).max(30),
    furniture: z.array(RoomContextFurnitureSchema).max(100),
    catalogSummary: z.array(RoomContextCatalogItemSchema).max(60),
    spatialReportSummary: RoomContextSpatialSummarySchema,
    optimizationState: z
      .object({
        presetId: OptimizationPresetIdZ,
        weights: OptimizationWeightsSchema,
        prioritizeWindowWorkspace: z.boolean(),
        requireAllDoorsAccessible: z.boolean(),
        lockedFurnitureIds: z.array(z.string().min(1).max(120)).max(100),
        recentCandidates: z.array(RoomContextCandidateSummarySchema).max(10),
      })
      .strict(),
  })
  .strict();

export const SemanticMoveTargetSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('near_opening'),
      openingId: z.string().min(1).max(120),
      preferredDistanceM: FiniteNumber.min(0).max(4).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('against_wall'),
      wall: WallOrientationZ,
      normalizedPosition: FiniteNumber.gt(0).lt(1).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('near_furniture'),
      targetFurnitureId: z.string().min(1).max(120),
      preferredSide: z.enum(['left', 'right', 'front', 'back', 'any']).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('relative_translation'),
      deltaX: FiniteNumber.min(-15).max(15),
      deltaZ: FiniteNumber.min(-15).max(15),
    })
    .strict(),
  z
    .object({
      kind: z.literal('explicit_position'),
      x: FiniteNumber.min(0).max(25),
      z: FiniteNumber.min(0).max(25),
    })
    .strict(),
]);

export const SemanticRotationTargetSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('relative_rotation'),
      deltaDeg: FiniteNumber.min(-360).max(360),
    })
    .strict(),
  z
    .object({
      kind: z.literal('explicit_rotation'),
      rotationYDeg: FiniteNumber.min(-360).max(360),
    })
    .strict(),
]);

export const ProposedActionSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('move_furniture'),
      furnitureId: z.string().min(1).max(120),
      target: SemanticMoveTargetSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('rotate_furniture'),
      furnitureId: z.string().min(1).max(120),
      target: SemanticRotationTargetSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('add_furniture'),
      catalogId: z.string().min(1).max(120),
      label: z.string().min(1).max(160).optional(),
      target: SemanticMoveTargetSchema.optional(),
      rotationYDeg: FiniteNumber.min(-360).max(360).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('remove_furniture'),
      furnitureId: z.string().min(1).max(120),
      confirmCascade: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('resize_room'),
      width: FiniteNumber.positive().max(25).optional(),
      length: FiniteNumber.positive().max(25).optional(),
      height: FiniteNumber.positive().max(10).optional(),
      wallThickness: FiniteNumber.positive().max(1).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('add_opening'),
      kind: OpeningKindZ,
      wall: WallOrientationZ,
      normalizedPosition: FiniteNumber.gt(0).lt(1),
      width: FiniteNumber.positive().max(12),
      height: FiniteNumber.positive().max(8),
      sillHeight: FiniteNumber.min(0).max(8),
      label: z.string().min(1).max(160).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('update_opening'),
      openingId: z.string().min(1).max(120),
      wall: WallOrientationZ.optional(),
      normalizedPosition: FiniteNumber.gt(0).lt(1).optional(),
      width: FiniteNumber.positive().max(12).optional(),
      height: FiniteNumber.positive().max(8).optional(),
      sillHeight: FiniteNumber.min(0).max(8).optional(),
      label: z.string().min(1).max(160).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('set_optimization_preferences'),
      presetId: OptimizationPresetIdZ.optional(),
      weights: OptimizationWeightsSchema.partial().optional(),
      prioritizeWindowWorkspace: z.boolean().optional(),
      requireAllDoorsAccessible: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('set_furniture_locks'),
      lockIds: z.array(z.string().min(1).max(120)).max(50).optional(),
      unlockIds: z.array(z.string().min(1).max(120)).max(50).optional(),
      scope: z.enum(['request', 'session']),
    })
    .strict(),
  z
    .object({
      type: z.literal('run_optimization'),
      presetId: OptimizationPresetIdZ.optional(),
      requestLockIds: z.array(z.string().min(1).max(120)).max(50).optional(),
      requireAllDoorsAccessible: z.boolean().optional(),
      prioritizeWindowWorkspace: z.boolean().optional(),
      mode: z.enum(['deterministic-budget', 'interactive-time-budget']).optional(),
    })
    .strict(),
]);

export const AssistantProposalSchema = z
  .object({
    proposalId: z.string().min(1).max(120),
    requestId: z.string().min(1).max(120),
    contractVersion: z.literal(ASSISTANT_CONTRACT_VERSION),
    baseRevisionKey: z.string().min(1).max(4096),
    lockSignature: z.string().max(2048),
    spatialConfigSignature: z.string().min(1).max(256),
    optimizationConfigSignature: z.string().min(1).max(2048).optional(),
    title: z.string().min(1).max(200),
    summary: z.string().min(1).max(800),
    actions: z.array(ProposedActionSchema).min(1).max(12),
  })
  .strict();

export const MetricReferenceSchema = z
  .object({
    metricId: z.string().min(1).max(120),
    label: z.string().min(1).max(160),
    objectIds: z.array(z.string().min(1).max(120)).max(20),
    baseRevisionKey: z.string().min(1).max(4096),
    unit: z.enum(['%', 'm', 'deg', 'score', 'count', 'pp', 'ratio']),
    value: FiniteNumber.nullable(),
    availability: z.enum(['available', 'unavailable']),
  })
  .strict();

export const AssistantWarningSchema = z
  .object({
    code: z.string().min(1).max(80),
    message: z.string().min(1).max(500),
    severity: z.enum(['info', 'warning']),
  })
  .strict();

export const AssistantUsageSchema = z
  .object({
    promptTokens: z.number().int().min(0).nullable(),
    completionTokens: z.number().int().min(0).nullable(),
    totalTokens: z.number().int().min(0).nullable(),
    cost: FiniteNumber.min(0).nullable(),
    costCurrency: z.string().max(16).nullable(),
    costSource: z.enum(['provider_reported', 'unavailable']),
    model: z.string().max(160).nullable(),
  })
  .strict();

export const AssistantRequestSchema = z
  .object({
    requestId: z.string().min(1).max(120),
    contractVersion: z.literal(ASSISTANT_CONTRACT_VERSION),
    message: z.string().min(1).max(2000),
    mode: z.enum(['online', 'offline-demo']),
    history: z.array(AssistantHistoryEntrySchema).max(8),
    roomContext: RoomContextSnapshotSchema,
  })
  .strict();

export const AssistantResponseSchema = z
  .object({
    requestId: z.string().min(1).max(120),
    contractVersion: z.literal(ASSISTANT_CONTRACT_VERSION),
    baseRevisionKey: z.string().min(1).max(4096),
    modeUsed: z.enum(['online', 'offline-demo']),
    assistantMessage: z.string().min(1).max(4000),
    citedMetrics: z.array(MetricReferenceSchema).max(30),
    proposals: z.array(AssistantProposalSchema).max(5),
    warnings: z.array(AssistantWarningSchema).max(10),
    usage: AssistantUsageSchema.nullable(),
  })
  .strict();

export const BackendHealthResponseSchema = z
  .object({
    status: z.literal('ok'),
    providerConfigured: z.boolean(),
    model: z.string(),
    offlineDemoAvailable: z.boolean(),
    contractVersion: z.literal(ASSISTANT_CONTRACT_VERSION),
  })
  .strict();

export const StructuredErrorSchema = z
  .object({
    code: z.string().min(1).max(80),
    message: z.string().min(1).max(500),
    retryable: z.boolean(),
    suggestOfflineDemo: z.boolean(),
    details: z
      .record(z.string(), z.union([z.string(), FiniteNumber, z.boolean(), z.null()]))
      .optional(),
  })
  .strict();
