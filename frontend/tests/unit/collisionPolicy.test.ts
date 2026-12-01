import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BEDROOM_PROJECT,
  LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE,
} from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { evaluateCollisionPair } from '../../src/spatial/collisionPolicy';
import { analyzeRoomSpatial } from '../../src/spatial/analyzeRoom';

describe('Collision Interaction Policy Matrix', () => {
  it('ensures repaired DEFAULT_BEDROOM_PROJECT is conflict-free while retained legacy fixture reproduces the ~0.09 m wardrobe-curtain overlap', () => {
    const cleanDefaultReport = analyzeRoomSpatial(DEFAULT_BEDROOM_PROJECT);
    expect(cleanDefaultReport.physicallyFeasible).toBe(true);
    expect(cleanDefaultReport.summary.blockingCollisionCount).toBe(0);

    const legacyReport = analyzeRoomSpatial(LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE);
    // Retained pre-v0.4.0 fixture truthfully reports the ~9 cm overlap between Double Wardrobe and Left Curtain
    expect(legacyReport.physicallyFeasible).toBe(false);
    expect(legacyReport.summary.blockingCollisionCount).toBe(1);
    expect(
      legacyReport.collisions.some(
        (c) => c.blocking && c.pairKey === 'curtains-north-left::wardrobe-north-01',
      ),
    ).toBe(true);

    // Genuine rug layering under Queen Bed & Nightstands must be allowed
    expect(
      cleanDefaultReport.collisions.some(
        (c) =>
          c.classification === 'allowed-rug-layer' &&
          (c.idA === 'rug-bedroom-01' || c.idB === 'rug-bedroom-01'),
      ),
    ).toBe(true);
    // Bedside lamps and study books rest on valid supporting furniture
    expect(
      cleanDefaultReport.collisions.some(
        (c) =>
          c.classification === 'allowed-support-pair' &&
          (c.idA === 'lamp-bedside-01' || c.idB === 'lamp-bedside-01'),
      ),
    ).toBe(true);

    // Shifting Double Wardrobe on the legacy fixture west to 1.36 m repairs the conflict cleanly
    const shifted = cloneProjectDocument(LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE);
    const wardrobe = shifted.furniture.find((f) => f.id === 'wardrobe-north-01')!;
    wardrobe.position[0] = 1.36;
    const repairedReport = analyzeRoomSpatial(shifted);
    expect(repairedReport.physicallyFeasible).toBe(true);
    expect(repairedReport.summary.blockingCollisionCount).toBe(0);
    expect(repairedReport.ergonomics.overallScore!).toBeGreaterThan(
      legacyReport.ergonomics.overallScore!,
    );
  });

  it('distinguishes desk-chair open kneehole nesting from solid drawer pedestal collisions', () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const desk = doc.furniture.find((f) => f.id === 'desk-study-01')!;
    const chair = doc.furniture.find((f) => f.id === 'chair-study-01')!;

    // Desk at [3.26, 0, 3.86], open kneehole centerOffset X is ~ -0.21 => world X = 3.05
    // Tucking chair slightly under open front edge facing desk (+Z, rot=0) must nest cleanly
    const tuckedOpenChair = { ...chair, position: [3.05, 0, 3.45] as [number, number, number], rotationY: 0 };
    const nestRes = evaluateCollisionPair(desk, tuckedOpenChair);
    expect(nestRes?.classification).toBe('allowed-desk-chair-nesting');
    expect(nestRes?.blocking).toBe(false);

    // Moving chair into Right Drawer Pedestal (X = +0.35 local => world 3.61) must hard-collide!
    const hitPedestalChair = { ...chair, position: [3.6, 0, 3.45] as [number, number, number], rotationY: 0 };
    const pedRes = evaluateCollisionPair(desk, hitPedestalChair);
    expect(pedRes?.blocking).toBe(true);
    expect(pedRes?.detail).toContain('Right Drawer Pedestal');

    // Turning chair backwards (180 deg) so tall 0.97m backrest hits 0.72m desktop must hard-collide!
    const reversedChair = {
      ...chair,
      position: [3.05, 0, 3.45] as [number, number, number],
      rotationY: Math.PI,
    };
    const backRes = evaluateCollisionPair(desk, reversedChair);
    expect(backRes?.blocking).toBe(true);
  });

  it('enforces vertical clearance between ceiling pendants, tall wardrobes, and surface siblings', () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const pendant = doc.furniture.find((f) => f.id === 'pendant-ceiling-01')!;
    const bed = doc.furniture.find((f) => f.id === 'bed-queen-01')!;
    const wardrobe = doc.furniture.find((f) => f.id === 'wardrobe-north-01')!;

    // Moving pendant over low Queen Bed (pendant Y=[2.18..2.80], bed Y=[0..0.79]) stays vertically clear
    const overBedPendant = { ...pendant, position: [1.2, 2.18, 1.92] as [number, number, number] };
    expect(evaluateCollisionPair(bed, overBedPendant)?.blocking ?? false).toBe(false);

    // Lowering pendant within < 3 cm headroom above tall Wardrobe (wardrobe height=2.08) triggers conflict
    const tightHeadroomPendant = {
      ...pendant,
      position: [wardrobe.position[0], 2.095, wardrobe.position[2]] as [number, number, number],
    };
    const tightCol = evaluateCollisionPair(wardrobe, tightHeadroomPendant);
    expect(tightCol?.blocking).toBe(true);

    // Lowering pendant deeper into tall Wardrobe overlaps strictly in Y
    const lowPendant = {
      ...pendant,
      position: [wardrobe.position[0], 1.7, wardrobe.position[2]] as [number, number, number],
    };
    const colWardrobe = evaluateCollisionPair(wardrobe, lowPendant);
    expect(colWardrobe?.blocking).toBe(true);

    // Wall-mounted art pieces overlapping along same wall must hard-collide
    const art = doc.furniture.find((f) => f.id === 'frame-headboard-01')!;
    const overlappingArt = {
      ...art,
      id: 'frame-overlap-test',
      position: [art.position[0], art.position[1], art.position[2] + 0.1] as [number, number, number],
    };
    expect(evaluateCollisionPair(art, overlappingArt)?.blocking).toBe(true);

    // Two surface objects placed on the same desk colliding at Y = 0.72 must hard-collide
    const books = doc.furniture.find((f) => f.id === 'books-desk-01')!;
    const collidingLamp = {
      id: 'lamp-on-desk-test',
      catalogId: 'table_lamp',
      label: 'Desk Lamp',
      position: [books.position[0], books.position[1], books.position[2]] as [number, number, number],
      rotationY: 0,
      scale: [1, 1, 1] as [number, number, number],
      supportId: 'desk-study-01',
    };
    const surfRes = evaluateCollisionPair(books, collidingLamp);
    expect(surfRes?.blocking).toBe(true);
  });
});
