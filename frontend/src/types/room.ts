export type WallOrientation = 'west' | 'south' | 'east' | 'north';
export type WallSide = WallOrientation;

export type OpeningKind = 'door' | 'window';

export type ViewMode = 'dollhouse' | 'top-down' | 'room' | 'walkthrough';

export type FloorFinishId = 'natural-oak' | 'light-wood' | 'dark-wood' | 'neutral-tile';
export type LightingPresetId = 'daylight' | 'warm-evening' | 'neutral-studio';

export interface RoomAppearance {
  floorFinish: FloorFinishId;
  wallColor: string;
  ceilingColor: string;
  lightingPreset: LightingPresetId;
  lightIntensity: number;
  practicalLampsOn: boolean;
}

export type QualityProfile = 'performance' | 'balanced' | 'high';

export type EditMode = 'select' | 'move' | 'rotate';

export type PlacementType = 'floor' | 'surface' | 'wall' | 'opening' | 'ceiling' | 'fixed';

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

export interface WallAnchor {
  wall: WallSide;
  normalizedPosition: number; // 0..1 along interior wall span
  elevationY: number; // vertical bottom/center anchor in meters above floor
  wallOffset: number; // inward offset from interior wall face (m)
}

export interface OpeningAttachment {
  openingId: string;
  sideOffset: number; // signed horizontal offset from opening center along host WallFrame +tangent (m)
  sillRelativeY: number; // elevation offset relative to host opening sillHeight (m)
  wallOffset: number; // inward offset from interior wall face (m)
}

export interface CeilingAnchor {
  /** Normalized or bounded interior position along X (width) & Z (length); uses normalized 0..1 center ratios */
  normalizedX: number;
  normalizedZ: number;
  dropFromCeiling: number; // meters below ceiling (item base Y = dimensions.height - dropFromCeiling)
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
  wallAnchor?: WallAnchor;
  openingAttachment?: OpeningAttachment;
  ceilingMounted?: boolean;
  ceilingAnchor?: CeilingAnchor;
}

export interface ProjectDocument {
  schemaVersion: '1.1.0';
  id: string;
  name: string;
  roomType: 'bedroom';
  dimensions: RoomDimensions;
  openings: RoomOpening[];
  furniture: FurnitureInstance[];
  appearance?: RoomAppearance;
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

export type AccessProfileType = 'bed' | 'wardrobe' | 'desk' | 'chair' | 'armchair' | 'none';

export interface SolidSubVolumeLocal {
  label: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface DeskClearanceMetadata {
  /** Local XZ unit direction of desk front / working edge */
  frontDirection: [number, number];
  /** Vertical clear underside height above floor (m) */
  undersideHeight: number;
  /** Usable horizontal open kneehole interval along local X (m) */
  kneeOpeningSpanX: [number, number];
  /** Max seat/tuck insertion depth measured inward from front edge (m) */
  kneeOpeningDepth: number;
  /** Solid support pedestals / legs / panels that chairs cannot penetrate */
  solidSubVolumes: SolidSubVolumeLocal[];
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
  /** Verified local XZ unit front direction from GLB mesh geometry ([0, 1] = +Z, [0, -1] = -Z) */
  localFront?: [number, number];
  /** True only for dedicated flat floor coverings (rugs), never inferred solely from low height */
  isFloorCover?: boolean;
  /** Semantic functional clearance profile */
  accessProfile?: AccessProfileType;
  /** Verified seat height (m) for seating models */
  seatHeight?: number;
  /** Verified desk kneehole / underside nesting geometry */
  deskClearance?: DeskClearanceMetadata;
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
