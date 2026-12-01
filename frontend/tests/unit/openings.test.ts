import { describe, expect, it } from 'vitest';
import {
  findAvailableOpeningPosition,
  validateAllOpenings,
  validateOpeningAgainstRoom,
  validateRoomDimensions,
} from '../../src/geometry/openings';
import type { RoomDimensions, RoomOpening } from '../../src/types/room';

const ROOM: RoomDimensions = {
  width: 5.0,
  length: 4.5,
  height: 2.8,
  wallThickness: 0.15,
  floorThickness: 0.12,
};

describe('Room & Opening validation policy', () => {
  it('enforces dimension boundaries (width, length, height, wallThickness)', () => {
    expect(validateRoomDimensions(ROOM).valid).toBe(true);
    expect(validateRoomDimensions({ ...ROOM, width: 2.3 }).valid).toBe(false);
    expect(validateRoomDimensions({ ...ROOM, width: 12.1 }).valid).toBe(false);
    expect(validateRoomDimensions({ ...ROOM, height: 2.1 }).valid).toBe(false);
    expect(validateRoomDimensions({ ...ROOM, wallThickness: 0.05 }).valid).toBe(false);
    expect(validateRoomDimensions({ ...ROOM, length: Number.NaN }).valid).toBe(false);
  });

  it('rejects duplicate opening IDs, invalid door/window sills, header margins, and corner margins', () => {
    const validWin: RoomOpening = {
      id: 'win-1',
      kind: 'window',
      wall: 'east',
      normalizedPosition: 0.5,
      width: 1.2,
      height: 1.2,
      sillHeight: 0.85,
      label: 'East Window',
    };
    expect(validateOpeningAgainstRoom(validWin, ROOM, []).valid).toBe(true);

    // Door sill above 0 rejected
    const badDoor: RoomOpening = {
      id: 'door-1',
      kind: 'door',
      wall: 'west',
      normalizedPosition: 0.5,
      width: 0.9,
      height: 2.1,
      sillHeight: 0.2,
      label: 'Bad Door',
    };
    expect(validateOpeningAgainstRoom(badDoor, ROOM, []).valid).toBe(false);

    // Window sill < 0.25m rejected
    expect(
      validateOpeningAgainstRoom({ ...validWin, sillHeight: 0.15 }, ROOM, []).valid,
    ).toBe(false);

    // Violates 0.15m header margin (0.85 + 1.85 = 2.70 > 2.80 - 0.15)
    expect(
      validateOpeningAgainstRoom({ ...validWin, height: 1.85 }, ROOM, []).valid,
    ).toBe(false);

    // Violates 0.15m corner margin (center = 0.05 * 4.5 = 0.225, start = -0.375)
    expect(
      validateOpeningAgainstRoom({ ...validWin, normalizedPosition: 0.05 }, ROOM, []).valid,
    ).toBe(false);

    // Duplicate IDs rejected in validateAllOpenings
    expect(validateAllOpenings([validWin, { ...validWin }], ROOM).valid).toBe(false);
  });

  it('prohibits overlapping horizontal opening intervals and separation < 0.12m on the same wall', () => {
    const first: RoomOpening = {
      id: 'w1',
      kind: 'window',
      wall: 'north',
      normalizedPosition: 0.3, // span 5.0 -> 1.50 +/- 0.60 => [0.90, 2.10]
      width: 1.2,
      height: 1.2,
      sillHeight: 0.85,
      label: 'North Window 1',
    };
    const tooClose: RoomOpening = {
      id: 'w2',
      kind: 'window',
      wall: 'north',
      normalizedPosition: 2.75 / 5.0, // [2.15, 3.35] -> gap = 0.05 < 0.12
      width: 1.2,
      height: 1.0,
      sillHeight: 0.9,
      label: 'North Window 2',
    };
    expect(validateOpeningAgainstRoom(tooClose, ROOM, [first]).valid).toBe(false);

    const separated: RoomOpening = { ...tooClose, normalizedPosition: 2.9 / 5.0 }; // [2.30, 3.50] -> gap = 0.20 >= 0.12
    expect(validateOpeningAgainstRoom(separated, ROOM, [first]).valid).toBe(true);
  });

  it('scans open intervals on populated walls and reports failure when full', () => {
    const narrow: RoomDimensions = { ...ROOM, width: 2.5 };
    const centerDoor: RoomOpening = {
      id: 'd-center',
      kind: 'door',
      wall: 'south',
      normalizedPosition: 0.5,
      width: 1.6,
      height: 2.1,
      sillHeight: 0,
      label: 'Center Door',
    };
    const saturated = findAvailableOpeningPosition('south', 0.9, narrow, [centerDoor]);
    expect(saturated.ok).toBe(false);

    const wideRoomSlot = findAvailableOpeningPosition('north', 1.2, ROOM, [
      {
        id: 'n1',
        kind: 'window',
        wall: 'north',
        normalizedPosition: 0.25,
        width: 1.2,
        height: 1.2,
        sillHeight: 0.85,
        label: 'Existing',
      },
    ]);
    expect(wideRoomSlot.ok).toBe(true);
    expect(wideRoomSlot.normalizedPosition).toBeGreaterThan(0.5);
  });

  it('permits rooms with zero openings cleanly as geometrically valid', () => {
    expect(validateAllOpenings([], ROOM).valid).toBe(true);
  });
});
