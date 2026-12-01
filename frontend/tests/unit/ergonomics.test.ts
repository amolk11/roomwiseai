import { describe, expect, it } from 'vitest';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { analyzeRoomSpatial } from '../../src/spatial/analyzeRoom';

describe('Deterministic Ergonomic Scorecard & Explanations', () => {
  it('produces identical deterministic reports and handles missing doors/windows/zones without fabrication', () => {
    const a = analyzeRoomSpatial(DEFAULT_BEDROOM_PROJECT);
    const b = analyzeRoomSpatial(cloneProjectDocument(DEFAULT_BEDROOM_PROJECT));
    expect(a.ergonomics.overallScore).toBe(b.ergonomics.overallScore);
    expect(a.ergonomics.isPartialScore).toBe(false);
    expect(a.ergonomics.availableCoverageWeight).toBeCloseTo(1, 5);
    expect(a.violations.map((v) => v.id)).toEqual(b.violations.map((v) => v.id));

    // Room with zero openings & zero furniture zones
    const emptyNoOpenings = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    emptyNoOpenings.openings = [];
    emptyNoOpenings.furniture = [];
    const partial = analyzeRoomSpatial(emptyNoOpenings);
    expect(partial.ergonomics.isPartialScore).toBe(true);
    expect(partial.ergonomics.subScores.circulation).toBeNull();
    expect(partial.ergonomics.subScores.functionalAccess).toBeNull();
    expect(partial.ergonomics.subScores.daylightProximityHeuristic).toBeNull();
    expect(partial.ergonomics.availableCoverageWeight).toBeCloseTo(0.35, 3);

    // Room with blocked doors & no windows preserves non-zero denominator and returns null daylight cleanly
    const blockedNoWin = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    blockedNoWin.openings = blockedNoWin.openings.filter((o) => o.kind === 'door');
    blockedNoWin.furniture = [
      {
        id: 'blocker',
        catalogId: 'wardrobe',
        label: 'Door Blocker',
        position: [0.82, 0, 0.31],
        rotationY: 0,
        scale: [1, 1, 1],
      },
    ];
    const blockedRes = analyzeRoomSpatial(blockedNoWin);
    expect(blockedRes.ergonomics.subScores.daylightProximityHeuristic).toBeNull();
    expect(blockedRes.ergonomics.subScores.circulation).toBe(0);
    expect(blockedRes.ergonomics.physicallyFeasible).toBe(false);
  });

  it('keeps physical feasibility separate from heuristic scores and improves deterministically when repaired', () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const chair = doc.furniture.find((f) => f.id === 'chair-study-01')!;
    const desk = doc.furniture.find((f) => f.id === 'desk-study-01')!;
    // Create physical pedestal overlap
    chair.position = [desk.position[0] + 0.4, 0, desk.position[2] - 0.1];
    const invalidReport = analyzeRoomSpatial(doc);
    expect(invalidReport.physicallyFeasible).toBe(false);
    expect(invalidReport.ergonomics.physicallyFeasible).toBe(false);
    expect(invalidReport.summary.hardErrorCount).toBeGreaterThanOrEqual(1);

    // Fix by pulling chair back cleanly
    chair.position = [3.05, 0, 3.24];
    const fixedReport = analyzeRoomSpatial(doc);
    expect(fixedReport.physicallyFeasible).toBe(true);
    expect(fixedReport.ergonomics.subScores.physicalClearance).toBeGreaterThan(
      invalidReport.ergonomics.subScores.physicalClearance,
    );
    expect(fixedReport.ergonomics.overallScore!).toBeGreaterThan(
      invalidReport.ergonomics.overallScore!,
    );
  });
});
