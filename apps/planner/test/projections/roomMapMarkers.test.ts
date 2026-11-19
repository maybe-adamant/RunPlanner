import { describe, expect, it } from 'vitest';

import type { WorkspaceRoomMap } from '@planner/projections/structured-workspace';
import { roomMapExitMarkers, roomMapMarkers } from '@planner/projections/roomMapMarkers';

const calibration = { width: 1000, height: 1000, targetX: 0, targetY: 0, scale: 0.1 };

const map: WorkspaceRoomMap = {
  doors: [
    { id: 1, x: 100, y: 200, doorIndex: 1 },
    { id: 2, x: -100, y: 200, doorIndex: 2 },
  ],
  sideDoors: [{ id: 3, x: 300, y: 0, slotKey: 'sideDoor1' }],
  entries: [{ id: 4, x: 0, y: -300 }],
  anchors: [{ id: 5, x: 50, y: 50 }],
  chaosPoints: [{ id: 6, x: 20, y: 20 }],
  chaosGate: { id: 6, x: 20, y: 20 },
  contractExit: { id: 7, x: 200, y: -200 },
  fieldsCagePoints: [],
  fieldsOptionalPoints: [],
  shopItems: [],
  wheel: {
    id: 8,
    x: 0,
    y: 0,
    leftOffer: { x: -10, y: 0 },
    rightOffer: { x: 10, y: 0 },
  },
};

describe('room map markers', () => {
  it("places the room's own points with no exit, door or wheel offer among them", () => {
    const markers = roomMapMarkers(map, calibration);
    expect(Object.keys(markers).sort()).toEqual([
      'anchors',
      'chaosGate',
      'chaosPoints',
      'entries',
      'fieldsCagePoints',
      'fieldsOptionalPoints',
      'shopItems',
      'sideDoors',
    ]);
  });

  it('places the exits apart: each door by its number, the Contract door and the wheel', () => {
    const exits = roomMapExitMarkers(map, calibration);
    expect(exits.doors.map((door) => door.doorIndex)).toEqual([1, 2]);
    expect(exits.contractExit?.id).toBe(7);
    expect(exits.wheel?.id).toBe(8);
  });
});
