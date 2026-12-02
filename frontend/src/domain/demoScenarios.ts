import type { ProjectDocument } from '../types/room';
import { DEFAULT_ROOM_APPEARANCE } from './appearancePresets';
import {
  DEFAULT_BEDROOM_PROJECT,
  LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE,
} from './defaultBedroom';
import {
  CURRENT_PROJECT_SCHEMA_VERSION,
  cloneProjectDocument,
  validateProjectDocument,
} from './projectSchema';

export interface DemoScenarioSpec {
  id: 'modern-oak' | 'spatial-problem' | 'customized-interior';
  title: string;
  subtitle: string;
  highlights: string;
  createProject: () => ProjectDocument;
}

export function createNewEmptyProject(name = 'Untitled Studio Room'): ProjectDocument {
  return validateProjectDocument({
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    id: `custom-room-${Date.now().toString(36)}`,
    name,
    roomType: 'bedroom',
    dimensions: {
      width: 4.6,
      length: 4.0,
      height: 2.8,
      wallThickness: 0.15,
      floorThickness: 0.12,
    },
    openings: [
      {
        id: 'door-south-entry',
        kind: 'door',
        wall: 'south',
        normalizedPosition: 0.22,
        width: 0.96,
        height: 2.1,
        sillHeight: 0.0,
        label: 'Bedroom Entry Door',
      },
      {
        id: 'window-north-main',
        kind: 'window',
        wall: 'north',
        normalizedPosition: 0.5,
        width: 1.6,
        height: 1.35,
        sillHeight: 0.85,
        label: 'North Daylight Window',
      },
    ],
    furniture: [],
    appearance: { ...DEFAULT_ROOM_APPEARANCE },
  });
}

export const DEMO_SCENARIOS: readonly DemoScenarioSpec[] = [
  {
    id: 'modern-oak',
    title: 'Scenario A — Modern Oak Bedroom',
    subtitle: '4.80 × 4.20 m repaired baseline studio',
    highlights: 'Realistic oak bedroom, camera modes, appearance, and walkthrough.',
    createProject: () => cloneProjectDocument(DEFAULT_BEDROOM_PROJECT),
  },
  {
    id: 'spatial-problem',
    title: 'Scenario B — Spatial Problem Bedroom',
    subtitle: 'Controlled layout with real overlap & doorway conflict',
    highlights: 'Demonstrates SAT collision, blocked circulation, AI explanation, and optimizer repair.',
    createProject: () => {
      const base = cloneProjectDocument(LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE);
      base.id = 'demo-spatial-problem-v1';
      base.name = 'Spatial Problem Bedroom (Demo)';
      base.furniture = base.furniture.map((f) =>
        f.id === 'armchair-lounge-01'
          ? { ...f, position: [1.05, 0, 0.55], rotationY: Math.PI / 2 }
          : f,
      );
      return validateProjectDocument(base);
    },
  },
  {
    id: 'customized-interior',
    title: 'Scenario C — Customized Evening Suite',
    subtitle: '6.20 × 4.80 m dual-window terracotta suite',
    highlights: 'Multi-wall windows, dark wood floor, terracotta walls, and warm evening lighting.',
    createProject: () => {
      const base = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
      base.id = 'demo-customized-suite-v1';
      base.name = 'Terracotta Evening Suite (Demo)';
      base.dimensions = {
        ...base.dimensions,
        width: 6.2,
        length: 4.8,
        height: 2.9,
      };
      base.openings = [
        ...base.openings,
        {
          id: 'window-east-accent',
          kind: 'window',
          wall: 'east',
          normalizedPosition: 0.52,
          width: 1.4,
          height: 1.35,
          sillHeight: 0.85,
          label: 'East Courtyard Window',
        },
      ];
      base.furniture = base.furniture.map((f) => {
        if (f.id === 'bed-queen-01') return { ...f, position: [3.2, 0, 3.65] };
        if (f.id === 'rug-bedroom-01') return { ...f, position: [3.2, 0, 3.35] };
        if (f.id === 'nightstand-south-01') return { ...f, position: [1.9, 0, 4.4] };
        if (f.id === 'lamp-bedside-01') return { ...f, position: [1.9, 0.55, 4.4] };
        if (f.id === 'nightstand-north-02') return { ...f, position: [4.5, 0, 4.4] };
        if (f.id === 'lamp-bedside-02') return { ...f, position: [4.5, 0.55, 4.4] };
        if (f.id === 'wardrobe-north-01') return { ...f, position: [1.05, 0, 4.48] };
        if (f.id === 'armchair-lounge-01') return { ...f, position: [4.85, 0, 1.55] };
        if (f.id === 'pendant-ceiling-01') {
          return {
            ...f,
            ceilingAnchor: { normalizedX: 0.5, normalizedZ: 0.5, dropFromCeiling: 0.52 },
          };
        }
        return f;
      });
      base.appearance = {
        floorFinish: 'dark-wood',
        wallColor: '#d4947a',
        ceilingColor: '#eee5d5',
        lightingPreset: 'warm-evening',
        lightIntensity: 1.05,
        practicalLampsOn: true,
      };
      return validateProjectDocument(base);
    },
  },
];
