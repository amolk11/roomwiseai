import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BEDROOM_PROJECT,
  LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE,
} from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { WALL_SIDES } from '../../src/geometry/wallFrame';
import {
  evaluateDoorwayZones,
  evaluateFurnitureClearanceZones,
  evaluateWindowZones,
} from '../../src/spatial/clearances';
import { detectAllFurnitureCollisions } from '../../src/spatial/collisionPolicy';

describe('Functional Clearances & Multi-Wall Opening Access', () => {
  it('evaluates bed, wardrobe, desk, chair, and armchair orientation access zones accurately', () => {
    const { obbMap } = detectAllFurnitureCollisions(DEFAULT_BEDROOM_PROJECT.furniture);
    const zones = evaluateFurnitureClearanceZones(DEFAULT_BEDROOM_PROJECT, obbMap);

    const bedFoot = zones.find((z) => z.zoneType === 'bed-foot')!;
    expect(bedFoot.outwardDirection[0]).toBeCloseTo(1, 4); // East (+X) from rotated Queen Bed
    expect(bedFoot.requiredDepth).toBe(0.6);
    expect(bedFoot.satisfied).toBe(true);

    const wardrobeFront = zones.find((z) => z.zoneType === 'wardrobe-front')!;
    expect(wardrobeFront.outwardDirection[1]).toBeCloseTo(-1, 4); // South (-Z) into room from North wall
    expect(wardrobeFront.requiredDepth).toBe(0.75);
    // At repaired X=1.36m, the far-west corner sits 0.125m behind Bedside Table (North) while main span faces Queen Bed (0.715m)
    expect(wardrobeFront.actualClearance).toBeCloseTo(0.125, 2);
    expect(wardrobeFront.satisfied).toBe(false);

    // At legacy X=1.48m east of nightstand, Queen Bed is the sole front obstruction at ~0.715m
    const { obbMap: legacyObbMap } = detectAllFurnitureCollisions(
      LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE.furniture,
    );
    const legacyZones = evaluateFurnitureClearanceZones(
      LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE,
      legacyObbMap,
    );
    const legacyWardrobeFront = legacyZones.find((z) => z.zoneType === 'wardrobe-front')!;
    expect(legacyWardrobeFront.actualClearance).toBeCloseTo(0.715, 2);

    const deskSeat = zones.find((z) => z.zoneType === 'desk-seat')!;
    expect(deskSeat.outwardDirection[1]).toBeCloseTo(-1, 4); // Working edge toward -Z
    expect(deskSeat.satisfied).toBe(true); // Study Chair partners without failing desk seat access
  });

  it('detects doorway approach obstructions across all four wall orientations', () => {
    for (const wall of WALL_SIDES) {
      const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
      doc.furniture = [
        {
          id: 'blocker-wardrobe',
          catalogId: 'wardrobe',
          label: 'Blocking Wardrobe',
          position: [2.4, 0, 2.1],
          rotationY: 0,
          scale: [1, 1, 1],
        },
      ];
      doc.openings = [
        {
          id: `door-${wall}`,
          kind: 'door',
          wall,
          normalizedPosition: 0.5,
          width: 0.96,
          height: 2.1,
          sillHeight: 0,
          label: `${wall} Door`,
        },
      ];
      // Place blocker directly across the middle doorway inward approach strip
      const blockerPos: [number, number, number] =
        wall === 'south'
          ? [2.4, 0, 0.35]
          : wall === 'north'
            ? [2.4, 0, 3.85]
            : wall === 'west'
              ? [0.35, 0, 2.1]
              : [4.45, 0, 2.1];
      doc.furniture[0]!.position = blockerPos;
      doc.furniture[0]!.rotationY = wall === 'west' || wall === 'east' ? Math.PI / 2 : 0;

      const { obbMap } = detectAllFurnitureCollisions(doc.furniture);
      const { details } = evaluateDoorwayZones(doc, obbMap);
      expect(details[0]?.status).toBe('blocked');
      expect(details[0]?.approachObstructionIds).toContain('blocker-wardrobe');
    }
  });

  it('separates sill-clearing desks from tall obstacles covering window glazing', () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    // Default North window has Study Desk (height 0.72 < sill 0.85) below it
    const { obbMap } = detectAllFurnitureCollisions(doc.furniture);
    const winRes = evaluateWindowZones(doc, obbMap);
    const northWin = winRes.details.find((w) => w.openingId === 'window-north-main')!;
    expect(northWin.physicallyObstructed).toBe(false);
    expect(northWin.physicalObstructionRatio).toBeLessThan(0.1);
    expect(northWin.floorAccessObstructed).toBe(true); // floor access limited by low desk

    // Move tall Wardrobe (2.08m > 0.85m sill) directly in front of North window
    const wardrobe = doc.furniture.find((f) => f.id === 'wardrobe-north-01')!;
    wardrobe.position = [3.26, 0, 3.86];
    const { obbMap: obb2 } = detectAllFurnitureCollisions(doc.furniture);
    const winRes2 = evaluateWindowZones(doc, obb2);
    const blockedWin = winRes2.details.find((w) => w.openingId === 'window-north-main')!;
    expect(blockedWin.physicallyObstructed).toBe(true);
    expect(blockedWin.physicalObstructionRatio).toBeGreaterThan(0.8);
    expect(blockedWin.obstructingFurnitureIds).toContain('wardrobe-north-01');
  });
});
