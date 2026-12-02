import { z } from 'zod';
import { getCatalogItem } from '../catalog/furnitureCatalog';
import {
  ROOM_LIMITS,
  validateAllOpenings,
  validateRoomDimensions,
} from '../geometry/openings';
import { validateAndProjectAttachments } from '../geometry/roomResize';
import { getWallFrame, worldToWallLocal } from '../geometry/wallFrame';
import type { FurnitureInstance, ProjectDocument } from '../types/room';

export const CURRENT_PROJECT_SCHEMA_VERSION = '1.1.0' as const;

export const WallOrientationSchema = z.enum(['west', 'south', 'east', 'north']);
export const OpeningKindSchema = z.enum(['door', 'window']);

export const RoomDimensionsSchema = z.object({
  width: z.number().finite().min(ROOM_LIMITS.width.min).max(ROOM_LIMITS.width.max),
  length: z.number().finite().min(ROOM_LIMITS.length.min).max(ROOM_LIMITS.length.max),
  height: z.number().finite().min(ROOM_LIMITS.height.min).max(ROOM_LIMITS.height.max),
  wallThickness: z
    .number()
    .finite()
    .min(ROOM_LIMITS.wallThickness.min)
    .max(ROOM_LIMITS.wallThickness.max),
  floorThickness: z
    .number()
    .finite()
    .min(ROOM_LIMITS.floorThickness.min)
    .max(ROOM_LIMITS.floorThickness.max),
});

export const RoomOpeningSchema = z.object({
  id: z.string().min(1),
  kind: OpeningKindSchema,
  wall: WallOrientationSchema,
  normalizedPosition: z.number().finite().gt(0).lt(1),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  sillHeight: z.number().finite().min(0),
  label: z.string().min(1),
});

export const Vec3Schema = z.tuple([
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
]);

export const WallAnchorSchema = z.object({
  wall: WallOrientationSchema,
  normalizedPosition: z.number().finite().gt(0).lt(1),
  elevationY: z.number().finite().min(0),
  wallOffset: z.number().finite().min(0).max(0.5),
});

export const OpeningAttachmentSchema = z.object({
  openingId: z.string().min(1),
  sideOffset: z.number().finite(),
  sillRelativeY: z.number().finite(),
  wallOffset: z.number().finite().min(0).max(0.5),
});

export const CeilingAnchorSchema = z.object({
  normalizedX: z.number().finite().gt(0).lt(1),
  normalizedZ: z.number().finite().gt(0).lt(1),
  dropFromCeiling: z.number().finite().positive().max(3.5),
});

export const FurnitureInstanceSchema = z.object({
  id: z.string().min(1),
  catalogId: z.string().min(1),
  label: z.string().min(1),
  position: Vec3Schema,
  rotationY: z.number().finite(),
  scale: Vec3Schema,
  supportId: z.string().min(1).optional(),
  attachedWall: WallOrientationSchema.optional(),
  wallAnchor: WallAnchorSchema.optional(),
  openingAttachment: OpeningAttachmentSchema.optional(),
  ceilingMounted: z.boolean().optional(),
  ceilingAnchor: CeilingAnchorSchema.optional(),
});

export const RoomAppearanceSchema = z.object({
  floorFinish: z.enum(['natural-oak', 'light-wood', 'dark-wood', 'neutral-tile']),
  wallColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  ceilingColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  lightingPreset: z.enum(['daylight', 'warm-evening', 'neutral-studio']),
  lightIntensity: z.number().finite().min(0.3).max(2.0),
  practicalLampsOn: z.boolean(),
});

export const ProjectDocumentSchema = z
  .object({
    schemaVersion: z.literal(CURRENT_PROJECT_SCHEMA_VERSION),
    id: z.string().min(1),
    name: z.string().min(1),
    roomType: z.literal('bedroom'),
    dimensions: RoomDimensionsSchema,
    openings: z.array(RoomOpeningSchema),
    furniture: z.array(FurnitureInstanceSchema),
    appearance: RoomAppearanceSchema.optional(),
  })
  .superRefine((doc, ctx) => {
    const dimRes = validateRoomDimensions(doc.dimensions);
    if (!dimRes.valid) {
      for (const err of dimRes.errors) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err, path: ['dimensions'] });
      }
    }

    const opRes = validateAllOpenings(doc.openings, doc.dimensions);
    if (!opRes.valid) {
      for (const err of opRes.errors) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err, path: ['openings'] });
      }
    }

    const openingIds = new Set(doc.openings.map((o) => o.id));
    const furnitureIds = new Set<string>();
    for (const item of doc.furniture) {
      if (furnitureIds.has(item.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate furniture ID "${item.id}".`,
          path: ['furniture'],
        });
      }
      furnitureIds.add(item.id);
    }

    for (const item of doc.furniture) {
      if (item.supportId && !furnitureIds.has(item.supportId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${item.label} references missing supportId "${item.supportId}".`,
          path: ['furniture'],
        });
      }
      if (item.openingAttachment && !openingIds.has(item.openingAttachment.openingId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${item.label} references missing opening "${item.openingAttachment.openingId}".`,
          path: ['furniture'],
        });
      }
    }
  });

const LegacyRoomDimensionsSchemaV1_0 = z.object({
  width: z.number().finite().min(2).max(20),
  length: z.number().finite().min(2).max(20),
  height: z.number().finite().min(2).max(6),
  wallThickness: z.number().finite().min(0.05).max(0.6),
  floorThickness: z.number().finite().min(0.05).max(0.5),
});

const LegacyOpeningSchemaV1_0 = z.object({
  id: z.string().min(1),
  kind: OpeningKindSchema,
  wall: WallOrientationSchema,
  normalizedPosition: z.number().finite().min(0.05).max(0.95),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  sillHeight: z.number().finite().min(0),
  label: z.string().min(1),
});

export const ProjectDocumentSchemaV1_0 = z.object({
  schemaVersion: z.literal('1.0.0'),
  id: z.string().min(1),
  name: z.string().min(1),
  roomType: z.literal('bedroom'),
  dimensions: LegacyRoomDimensionsSchemaV1_0,
  openings: z.array(LegacyOpeningSchemaV1_0),
  furniture: z.array(FurnitureInstanceSchema),
});

export type MigrationResult =
  | { status: 'ok'; project: ProjectDocument; migrated: boolean; message?: string }
  | { status: 'corrupt'; message: string }
  | { status: 'incompatible-legacy'; message: string }
  | { status: 'unsupported-version'; foundVersion: string; message: string };

export function migrateProjectDocument(raw: unknown): MigrationResult {
  if (typeof raw !== 'object' || raw === null || !('schemaVersion' in raw)) {
    return {
      status: 'corrupt',
      message: 'Saved local project is missing schemaVersion.',
    };
  }

  const version = String((raw as { schemaVersion?: unknown }).schemaVersion ?? '');

  if (version === CURRENT_PROJECT_SCHEMA_VERSION) {
    const parsed = ProjectDocumentSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        status: 'corrupt',
        message: 'Saved local project failed schema 1.1.0 validation.',
      };
    }
    return { status: 'ok', project: parsed.data, migrated: false };
  }

  if (version === '1.0.0') {
    const legacyParsed = ProjectDocumentSchemaV1_0.safeParse(raw);
    if (!legacyParsed.success) {
      return {
        status: 'corrupt',
        message: 'Saved schema 1.0.0 project is malformed or missing required fields.',
      };
    }

    const legacy = legacyParsed.data;
    const dimCheck = validateRoomDimensions(legacy.dimensions);
    if (!dimCheck.valid) {
      return {
        status: 'incompatible-legacy',
        message: `Legacy schema 1.0.0 project exceeds v0.3.0 room dimension limits (${dimCheck.errors[0]}). Original stored project preserved.`,
      };
    }

    const opCheck = validateAllOpenings(legacy.openings, legacy.dimensions);
    if (!opCheck.valid) {
      return {
        status: 'incompatible-legacy',
        message: `Legacy schema 1.0.0 openings violate v0.3.0 separation or margin policy (${opCheck.errors[0]}). Original stored project preserved.`,
      };
    }

    const migratedFurniture: FurnitureInstance[] = [];
    for (const item of legacy.furniture) {
      const cat = getCatalogItem(item.catalogId);
      const nextItem: FurnitureInstance = {
        ...item,
        position: [...item.position],
        scale: [...item.scale],
      };

      // Infer explicit openingAttachment for legacy curtains cleanly
      if (item.catalogId === 'curtains' && !nextItem.openingAttachment) {
        if (!item.attachedWall) {
          return {
            status: 'incompatible-legacy',
            message: `Cannot unambiguously migrate "${item.label}": missing attachedWall metadata. Original stored project preserved.`,
          };
        }
        const hostWindows = legacy.openings.filter(
          (o) => o.wall === item.attachedWall && o.kind === 'window',
        );
        if (hostWindows.length === 0) {
          return {
            status: 'incompatible-legacy',
            message: `Cannot migrate "${item.label}": no window opening exists on ${item.attachedWall} wall. Original stored project preserved.`,
          };
        }
        const frame = getWallFrame(item.attachedWall, legacy.dimensions);
        const local = worldToWallLocal(frame, item.position);
        const scored = hostWindows
          .map((w) => ({
            window: w,
            dist: Math.abs(local.u - w.normalizedPosition * frame.span),
          }))
          .sort((a, b) => a.dist - b.dist);
        if (
          scored.length > 1 &&
          Math.abs(scored[0]!.dist - scored[1]!.dist) < 0.05
        ) {
          return {
            status: 'incompatible-legacy',
            message: `Cannot unambiguously match "${item.label}" to multiple windows on ${item.attachedWall} wall. Original stored project preserved.`,
          };
        }
        const host = scored[0]!.window;
        nextItem.openingAttachment = {
          openingId: host.id,
          sideOffset: Math.round((local.u - host.normalizedPosition * frame.span) * 1e6) / 1e6,
          sillRelativeY: Math.round((local.v - host.sillHeight) * 1e6) / 1e6,
          wallOffset: Math.max(0.01, Math.round(local.w * 1e6) / 1e6),
        };
      } else if (
        (item.catalogId === 'wall_frame' || cat?.placementType === 'wall') &&
        item.attachedWall &&
        !nextItem.wallAnchor
      ) {
        const frame = getWallFrame(item.attachedWall, legacy.dimensions);
        const local = worldToWallLocal(frame, item.position);
        nextItem.wallAnchor = {
          wall: item.attachedWall,
          normalizedPosition: Math.min(0.99, Math.max(0.01, local.u / frame.span)),
          elevationY: Math.max(0.1, local.v),
          wallOffset: Math.max(0.005, Math.round(local.w * 1e6) / 1e6),
        };
      } else if ((item.ceilingMounted || cat?.placementType === 'ceiling') && !nextItem.ceilingAnchor) {
        nextItem.ceilingMounted = true;
        nextItem.ceilingAnchor = {
          normalizedX: Math.min(0.99, Math.max(0.01, item.position[0] / legacy.dimensions.width)),
          normalizedZ: Math.min(0.99, Math.max(0.01, item.position[2] / legacy.dimensions.length)),
          dropFromCeiling: Math.max(0.05, Math.round((legacy.dimensions.height - item.position[1]) * 1e6) / 1e6),
        };
      }

      migratedFurniture.push(nextItem);
    }

    const attCheck = validateAndProjectAttachments(
      migratedFurniture,
      legacy.openings,
      legacy.dimensions,
    );
    if (!attCheck.valid) {
      return {
        status: 'incompatible-legacy',
        message: `Migrated attachments failed validation (${attCheck.errors[0]}). Original stored project preserved.`,
      };
    }

    const candidate: ProjectDocument = {
      schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
      id: legacy.id,
      name: legacy.name,
      roomType: 'bedroom',
      dimensions: { ...legacy.dimensions },
      openings: legacy.openings.map((o) => ({ ...o })),
      furniture: migratedFurniture,
    };

    const finalParsed = ProjectDocumentSchema.safeParse(candidate);
    if (!finalParsed.success) {
      return {
        status: 'incompatible-legacy',
        message: `Migrated schema 1.0.0 document failed schema 1.1.0 validation (${finalParsed.error.issues[0]?.message ?? 'invalid structure'}). Original stored project preserved.`,
      };
    }

    return {
      status: 'ok',
      project: finalParsed.data,
      migrated: true,
      message: 'Migrated saved schema 1.0.0 bedroom layout cleanly to schema 1.1.0.',
    };
  }

  return {
    status: 'unsupported-version',
    foundVersion: version,
    message: `Saved project uses schema version "${version}" (expected "${CURRENT_PROJECT_SCHEMA_VERSION}"). Preserved stored payload and loaded default bedroom.`,
  };
}

export function validateProjectDocument(input: unknown): ProjectDocument {
  return ProjectDocumentSchema.parse(input);
}

export function cloneProjectDocument(doc: ProjectDocument): ProjectDocument {
  return {
    ...doc,
    dimensions: { ...doc.dimensions },
    openings: doc.openings.map((o) => ({ ...o })),
    furniture: doc.furniture.map((f) => ({
      ...f,
      position: [...f.position],
      scale: [...f.scale],
      wallAnchor: f.wallAnchor ? { ...f.wallAnchor } : undefined,
      openingAttachment: f.openingAttachment ? { ...f.openingAttachment } : undefined,
      ceilingAnchor: f.ceilingAnchor ? { ...f.ceilingAnchor } : undefined,
    })),
    appearance: doc.appearance ? { ...doc.appearance } : undefined,
  };
}
