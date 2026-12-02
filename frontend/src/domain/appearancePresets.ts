import type { FloorFinishId, LightingPresetId, RoomAppearance } from '../types/room';

export const DEFAULT_ROOM_APPEARANCE: RoomAppearance = {
  floorFinish: 'natural-oak',
  wallColor: '#f5f2eb',
  ceilingColor: '#f6f3ee',
  lightingPreset: 'daylight',
  lightIntensity: 1.0,
  practicalLampsOn: true,
};

export interface FloorFinishOption {
  id: FloorFinishId;
  label: string;
  tintColor: string;
  roughness: number;
  swatchHex: string;
  usePlankTexture: boolean;
}

export const FLOOR_FINISH_OPTIONS: readonly FloorFinishOption[] = [
  {
    id: 'natural-oak',
    label: 'Natural Oak',
    tintColor: '#e6d7c3',
    roughness: 0.84,
    swatchHex: '#b98a57',
    usePlankTexture: true,
  },
  {
    id: 'light-wood',
    label: 'Light Wood',
    tintColor: '#f6ead5',
    roughness: 0.78,
    swatchHex: '#dec8a4',
    usePlankTexture: true,
  },
  {
    id: 'dark-wood',
    label: 'Dark Wood',
    tintColor: '#7a5943',
    roughness: 0.86,
    swatchHex: '#593d2b',
    usePlankTexture: true,
  },
  {
    id: 'neutral-tile',
    label: 'Neutral Tile',
    tintColor: '#dcd9d2',
    roughness: 0.72,
    swatchHex: '#cfc9bf',
    usePlankTexture: false,
  },
];

export interface WallColorOption {
  id: string;
  label: string;
  hex: string;
}

export const WALL_COLOR_PALETTE: readonly WallColorOption[] = [
  { id: 'warm-white', label: 'Warm White', hex: '#f5f2eb' },
  { id: 'neutral-beige', label: 'Neutral Beige', hex: '#e7dccb' },
  { id: 'light-gray', label: 'Light Gray', hex: '#dcdfe2' },
  { id: 'sage-green', label: 'Sage Green', hex: '#c8d6c7' },
  { id: 'muted-blue', label: 'Muted Blue', hex: '#c4d2de' },
  { id: 'warm-terracotta', label: 'Warm Terracotta', hex: '#d4947a' },
];

export const CEILING_COLOR_PALETTE: readonly WallColorOption[] = [
  { id: 'soft-white', label: 'Soft White', hex: '#f6f3ee' },
  { id: 'crisp-white', label: 'Crisp White', hex: '#f8fafc' },
  { id: 'warm-cream', label: 'Warm Cream', hex: '#eee5d5' },
  { id: 'pale-gray', label: 'Pale Gray', hex: '#e5e7eb' },
];

export interface LightingPresetConfig {
  id: LightingPresetId;
  label: string;
  description: string;
  sunColor: string;
  sunIntensity: number;
  fillColor: string;
  fillIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  envIntensity: number;
  lampIntensity: number;
}

export const LIGHTING_PRESET_CONFIGS: Record<LightingPresetId, LightingPresetConfig> = {
  daylight: {
    id: 'daylight',
    label: 'Daylight',
    description: 'Bright artistic daytime fill',
    sunColor: '#fff4e3',
    sunIntensity: 1.68,
    fillColor: '#edf2fc',
    fillIntensity: 0.48,
    hemiSky: '#f6f8fc',
    hemiGround: '#d8c7b2',
    hemiIntensity: 0.68,
    envIntensity: 0.46,
    lampIntensity: 0.42,
  },
  'warm-evening': {
    id: 'warm-evening',
    label: 'Warm Evening',
    description: 'Amber evening ambiance with prominent lamps',
    sunColor: '#ffcf99',
    sunIntensity: 0.62,
    fillColor: '#d9cbb8',
    fillIntensity: 0.25,
    hemiSky: '#524b69',
    hemiGround: '#4d3a2c',
    hemiIntensity: 0.36,
    envIntensity: 0.22,
    lampIntensity: 1.25,
  },
  'neutral-studio': {
    id: 'neutral-studio',
    label: 'Neutral Studio',
    description: 'Balanced color-neutral inspection lighting',
    sunColor: '#ffffff',
    sunIntensity: 1.4,
    fillColor: '#f3f4f6',
    fillIntensity: 0.65,
    hemiSky: '#ffffff',
    hemiGround: '#d4d4d4',
    hemiIntensity: 0.72,
    envIntensity: 0.48,
    lampIntensity: 0.35,
  },
};

export function resolveRoomAppearance(appearance?: RoomAppearance): RoomAppearance {
  return {
    floorFinish: appearance?.floorFinish ?? DEFAULT_ROOM_APPEARANCE.floorFinish,
    wallColor: appearance?.wallColor ?? DEFAULT_ROOM_APPEARANCE.wallColor,
    ceilingColor: appearance?.ceilingColor ?? DEFAULT_ROOM_APPEARANCE.ceilingColor,
    lightingPreset: appearance?.lightingPreset ?? DEFAULT_ROOM_APPEARANCE.lightingPreset,
    lightIntensity: appearance?.lightIntensity ?? DEFAULT_ROOM_APPEARANCE.lightIntensity,
    practicalLampsOn: appearance?.practicalLampsOn ?? DEFAULT_ROOM_APPEARANCE.practicalLampsOn,
  };
}
