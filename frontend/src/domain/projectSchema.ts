import { z } from 'zod';
import type { ProjectDocument } from '../types/room';

export const CURRENT_PROJECT_SCHEMA_VERSION = '1.0.0' as const;

export const WallOrientationSchema = z.enum(['west', 'south', 'east', 'north']);
export const OpeningKindSchema = z.enum(['door', 'window']);

export const RoomDimensionsSchema = z.object({
  width: z.number().finite().min(2).max(20),
  length: z.number().finite().min(2).max(20),
  height: z.number().finite().min(2).max(6),
  wallThickness: z.number().finite().min(0.05).max(0.6),
  floorThickness: z.number().finite().min(0.05).max(0.5),
});

export const RoomOpeningSchema = z.object({
  id: z.string().min(1),
  kind: OpeningKindSchema,
  wall: WallOrientationSchema,
  normalizedPosition: z.number().finite().min(0.05).max(0.95),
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

export const FurnitureInstanceSchema = z.object({
  id: z.string().min(1),
  catalogId: z.string().min(1),
  label: z.string().min(1),
  position: Vec3Schema,
  rotationY: z.number().finite(),
  scale: Vec3Schema,
  supportId: z.string().min(1).optional(),
  attachedWall: WallOrientationSchema.optional(),
  ceilingMounted: z.boolean().optional(),
});

export const ProjectDocumentSchema = z.object({
  schemaVersion: z.literal(CURRENT_PROJECT_SCHEMA_VERSION),
  id: z.string().min(1),
  name: z.string().min(1),
  roomType: z.literal('bedroom'),
  dimensions: RoomDimensionsSchema,
  openings: z.array(RoomOpeningSchema),
  furniture: z.array(FurnitureInstanceSchema),
});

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
      position: [...f.position] as [number, number, number],
      scale: [...f.scale] as [number, number, number],
    })),
  };
}
