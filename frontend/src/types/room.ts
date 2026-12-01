export type WallOrientation = 'west' | 'south' | 'east' | 'north';

export type OpeningKind = 'door' | 'window';

export type ViewMode = 'dollhouse' | 'top-down' | 'room';

export type QualityProfile = 'performance' | 'balanced' | 'high';

export type EditMode = 'select' | 'move' | 'rotate';

export type PlacementType = 'floor' | 'surface' | 'wall' | 'ceiling' | 'fixed';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'restored' | 'error';

export type FurnitureCategory =
  | 'bed'
  | 'storage'
  | 'table'
  | 'seating'
  | 'lighting'
  | 'decor';

export interface RoomDimensions {
  width: number; // X axis (m)
  length: number; // Z axis (m)
  height: number; // Y axis (m)
  wallThickness: number; // (m)
  floorThickness: number; // (m)
}

export interface RoomOpening {
  id: string;
  kind: OpeningKind;
  wall: WallOrientation;
  normalizedPosition: number; // 0..1 along wall span
  width: number; // (m)
  height: number; // (m)
  sillHeight: number; // (m), 0 for doors
  label: string;
}

export interface FurnitureInstance {
  id: string;
  catalogId: string;
  label: string;
  position: [number, number, number];
  rotationY: number; // radians
  scale: [number, number, number];
  supportId?: string;
  attachedWall?: WallOrientation;
  ceilingMounted?: boolean;
}

export interface ProjectDocument {
  schemaVersion: '1.0.0';
  id: string;
  name: string;
  roomType: 'bedroom';
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  furniture: FurnitureInstance[];
}

export interface AllowedTransformations {
  translateXZ: boolean;
  rotateY: boolean;
  duplicate: boolean;
  remove: boolean;
}

export interface FootprintMetadata {
  shape: 'rectangle';
  halfWidth: number;
  halfDepth: number;
  centerOffset: [number, number];
}

export interface CatalogItem {
  id: string;
  name: string;
  category: FurnitureCategory;
  description: string;
  tags: string[];
  modelPath: string;
  thumbnailPath: string;
  dimensions: {
    width: number;
    depth: number;
    height: number;
  };
  pivotOffset: [number, number, number];
  orientationOffsetY: number;
  placementType: PlacementType;
  allowedTransformations: AllowedTransformations;
  footprint: FootprintMetadata;
  materialSummary: string;
  author: string;
  license: string;
  sourceUrl: string;
  emissiveShade?: boolean;
  castShadow?: boolean;
}

export interface WebXRCapabilityStatus {
  checked: boolean;
  apiAvailable: boolean;
  isSecureContext: boolean;
  immersiveVrSupported: boolean | null;
  summary: string;
  detail: string;
}

export interface SceneMetrics {
  drawCalls: number;
  triangles: number;
  rendererName: string;
  dpr: number;
  fps: number;
}
