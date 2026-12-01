import { z } from 'zod';
import type { ProjectDocument } from '../types/room';

export const WallOrientationSchema = z.enum(['west', 'south', 'east', 'north']);
export const OpeningKindSchema = z.enum(['door', 'window']);

export const RoomDimensionsSchema = z.object({
  width: z.number().min(2).max(20),
  length: z.number().min(2).max(20),
  height: z.number().min(2).max(6),
  wallThickness: z.number().min(0.05).max(0.6),
  floorThickness: z.number().min(0.05).max(0.5),
});

export const RoomOpeningSchema = z.object({
  id: z.string().min(1),
  kind: OpeningKindSchema,
  wall: WallOrientationSchema,
  normalizedPosition: z.number().min(0.05).max(0.95),
  width: z.number().positive(),
  height: z.number().positive(),
  sillHeight: z.number().min(0),
  label: z.string().min(1),
});

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

export const FurnitureInstanceSchema = z.object({
  id: z.string().min(1),
  catalogId: z.string().min(1),
  label: z.string().min(1),
  position: Vec3Schema,
  rotationY: z.number(),
  scale: Vec3Schema,
  attachedWall: WallOrientationSchema.optional(),
  ceilingMounted: z.boolean().optional(),
});

export const ProjectDocumentSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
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
