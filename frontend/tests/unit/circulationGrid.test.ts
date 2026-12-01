import { describe, expect, it } from 'vitest';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { analyzeRoomCirculation } from '../../src/spatial/circulationGrid';
import { evaluateFurnitureClearanceZones } from '../../src/spatial/clearances';
import { detectAllFurnitureCollisions } from '../../src/spatial/collisionPolicy';

describe('Occupancy Grid & Multi-Door BFS Circulation Engine', () => {
  it('handles non-divisible room dimensions and empty room area invariants', () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    doc.dimensions.width = 4.73;
    doc.dimensions.length = 4.17;
    doc.furniture = [];

    const { obbMap } = detectAllFurnitureCollisions(doc.furniture);
    const circ = analyzeRoomCirculation(doc, obbMap, []);

    expect(circ.available).toBe(true);
    expect(circ.totalFloorAreaM2).toBeCloseTo(4.73 * 4.17, 4);
    expect(circ.occupiedFloorAreaEstimateM2).toBe(0);
    expect(circ.freeFloorAreaEstimateM2).toBeCloseTo(circ.totalFloorAreaM2, 3);
    expect(circ.walkableFloorAreaEstimateM2).toBeLessThanOrEqual(circ.totalFloorAreaM2);
    expect(circ.accessibleFloorAreaEstimateM2).toBeCloseTo(circ.walkableFloorAreaEstimateM2, 3);
    expect(circ.accessibleWalkableRatio).toBe(1);
  });

  it('prevents double-counting overlapping obstacles and reports zero metrics when doors blocked or too narrow', () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    // Two identical overlapping wardrobes should NOT double occupied floor area
    doc.furniture = [
      {
        id: 'w-1',
        catalogId: 'wardrobe',
        label: 'Wardrobe 1',
        position: [2.4, 0, 2.2],
        rotationY: 0,
        scale: [1, 1, 1],
      },
      {
        id: 'w-2',
        catalogId: 'wardrobe',
        label: 'Wardrobe 2',
        position: [2.4, 0, 2.2],
        rotationY: 0,
        scale: [1, 1, 1],
      },
    ];
    const { obbMap } = detectAllFurnitureCollisions(doc.furniture);
    const circ = analyzeRoomCirculation(doc, obbMap, []);
    // Wardrobe footprint is 1.74 * 0.60 = 1.044 m^2 (certainly <= 1.2 m^2, nowhere near 2.088 m^2)
    expect(circ.occupiedFloorAreaEstimateM2).toBeLessThan(1.25);

    // Block the doorway throat immediately with wardrobe -> zero false interior seeds!
    doc.furniture = [
      {
        id: 'blocker',
        catalogId: 'wardrobe',
        label: 'Door Blocker',
        position: [0.82, 0, 0.31],
        rotationY: 0,
        scale: [1, 1, 1],
      },
    ];
    const { obbMap: obbBlocked } = detectAllFurnitureCollisions(doc.furniture);
    const circBlocked = analyzeRoomCirculation(doc, obbBlocked, []);
    expect(circBlocked.available).toBe(true);
    expect(circBlocked.blockedDoorIds).toContain('door-south-entry');
    expect(circBlocked.accessibleFloorAreaEstimateM2).toBe(0);
    expect(circBlocked.accessibleWalkableRatio).toBe(0);

    // Door narrower than 0.44m body envelope diameter must NOT be traversable
    doc.furniture = [];
    doc.openings[1]!.width = 0.36;
    const { obbMap: emptyMap } = detectAllFurnitureCollisions(doc.furniture);
    const narrowCirc = analyzeRoomCirculation(doc, emptyMap, []);
    expect(narrowCirc.blockedDoorIds).toContain('door-south-entry');
    expect(narrowCirc.accessibleFloorAreaEstimateM2).toBe(0);
  });

  it('prevents diagonal corner-cutting and detects disconnected doors & unreachable zones', () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    doc.dimensions.width = 4.0;
    doc.dimensions.length = 4.0;
    doc.openings = [
      {
        id: 'door-south',
        kind: 'door',
        wall: 'south',
        normalizedPosition: 0.5,
        width: 0.96,
        height: 2.1,
        sillHeight: 0,
        label: 'South Door',
      },
      {
        id: 'door-north',
        kind: 'door',
        wall: 'north',
        normalizedPosition: 0.5,
        width: 0.96,
        height: 2.1,
        sillHeight: 0,
        label: 'North Door',
      },
    ];

    // Partition room across X=[0..4] at Z=2.0 with touching/tight wardrobes so doors disconnect
    doc.furniture = [
      {
        id: 'wall-w1',
        catalogId: 'wardrobe',
        label: 'Divider 1',
        position: [0.95, 0, 2.0],
        rotationY: 0,
        scale: [1, 1, 1],
      },
      {
        id: 'wall-w2',
        catalogId: 'wardrobe',
        label: 'Divider 2',
        position: [2.75, 0, 2.0],
        rotationY: 0,
        scale: [1.3, 1, 1],
      },
    ];
    const { obbMap } = detectAllFurnitureCollisions(doc.furniture);
    const circ = analyzeRoomCirculation(doc, obbMap, []);
    expect(circ.available).toBe(true);
    expect(circ.blockedDoorIds).toHaveLength(0);
    expect(circ.disconnectedRegionCount).toBeGreaterThanOrEqual(2);
    expect(circ.doorConnectivity[0]?.connected).toBe(false);

    // Move Divider 2 aside to open a 0.90m passage -> doors reconnect!
    doc.furniture = [doc.furniture[0]!];
    const { obbMap: openMap } = detectAllFurnitureCollisions(doc.furniture);
    const openCirc = analyzeRoomCirculation(doc, openMap, []);
    expect(openCirc.doorConnectivity[0]?.connected).toBe(true);

    // Isolated pocket inside north half when North Door is removed -> unreachable armchair zone!
    doc.openings = [doc.openings[0]!];
    doc.furniture = [
      {
        id: 'wall-w1',
        catalogId: 'wardrobe',
        label: 'Divider 1',
        position: [0.95, 0, 2.0],
        rotationY: 0,
        scale: [1, 1, 1],
      },
      {
        id: 'wall-w2',
        catalogId: 'wardrobe',
        label: 'Divider 2',
        position: [2.75, 0, 2.0],
        rotationY: 0,
        scale: [1.3, 1, 1],
      },
      {
        id: 'trapped-chair',
        catalogId: 'accent_armchair',
        label: 'Trapped Chair',
        position: [2.0, 0, 3.2],
        rotationY: 0,
        scale: [1, 1, 1],
      },
    ];
    const { obbMap: trapMap } = detectAllFurnitureCollisions(doc.furniture);
    const trapZones = evaluateFurnitureClearanceZones(doc, trapMap);
    const trapCirc = analyzeRoomCirculation(doc, trapMap, trapZones);
    expect(trapCirc.unreachableFurnitureZoneIds).toContain('cz-trapped-chair-armchair-front');
  });

  it('returns null circulation metrics honestly for rooms without doors and zero walkable floor rooms', () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    doc.openings = doc.openings.filter((o) => o.kind !== 'door');
    const { obbMap } = detectAllFurnitureCollisions(doc.furniture);
    const circ = analyzeRoomCirculation(doc, obbMap, []);
    expect(circ.available).toBe(false);
    expect(circ.accessibleWalkableRatio).toBeNull();
    expect(circ.accessibleFreeFloorRatio).toBeNull();

    // Tight zero-walkable room filled with obstacles leaves zero navigable cells cleanly
    const tight = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    tight.dimensions.width = 2.4;
    tight.dimensions.length = 2.4;
    tight.furniture = [
      {
        id: 'fill-1',
        catalogId: 'queen_bed',
        label: 'Giant Fill',
        position: [1.2, 0, 1.2],
        rotationY: 0,
        scale: [1.2, 1, 1.05],
      },
    ];
    const { obbMap: tightMap } = detectAllFurnitureCollisions(tight.furniture);
    const zeroCirc = analyzeRoomCirculation(tight, tightMap, []);
    expect(zeroCirc.available).toBe(false);
    expect(zeroCirc.walkableFloorAreaEstimateM2).toBe(0);
    expect(zeroCirc.accessibleWalkableRatio).toBeNull();
    expect(zeroCirc.accessibleFreeFloorRatio).toBeNull();
    expect(zeroCirc.occupiedFloorAreaEstimateM2).toBeLessThanOrEqual(zeroCirc.totalFloorAreaM2);
    expect(zeroCirc.walkableFloorAreaEstimateM2).toBeLessThanOrEqual(
      zeroCirc.freeFloorAreaEstimateM2,
    );

    // `computePaths: false` must compute identical occupancy, door connectivity, and zone reachability
    const zones = evaluateFurnitureClearanceZones(DEFAULT_BEDROOM_PROJECT, obbMap);
    const withPaths = analyzeRoomCirculation(DEFAULT_BEDROOM_PROJECT, obbMap, zones, undefined, {
      computePaths: true,
    });
    const withoutPaths = analyzeRoomCirculation(DEFAULT_BEDROOM_PROJECT, obbMap, zones, undefined, {
      computePaths: false,
    });
    expect(withoutPaths.accessibleWalkableRatio).toBe(withPaths.accessibleWalkableRatio);
    expect(withoutPaths.reachableFurnitureZoneIds).toEqual(withPaths.reachableFurnitureZoneIds);
    expect(withoutPaths.sampledPaths).toHaveLength(0);
    // All 4-connected path consecutive points must step orthogonally (deltaX == 0 XOR deltaZ == 0)
    for (const sp of withPaths.sampledPaths) {
      for (let i = 1; i < sp.points.length; i++) {
        const dx = Math.abs(sp.points[i]![0] - sp.points[i - 1]![0]);
        const dz = Math.abs(sp.points[i]![1] - sp.points[i - 1]![1]);
        expect((dx < 1e-4 && dz > 1e-4) || (dz < 1e-4 && dx > 1e-4)).toBe(true);
      }
    }
  });
});
