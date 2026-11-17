import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';

import { roomToolPoints } from './support/room-tool-points';

describe('resource point map objects', () => {
  it('places at least one tool-point object for every family a room declares', () => {
    const missing = catalog.rooms.values.flatMap((room) =>
      room.resourcePointSupport.families
        .filter((family) => (roomToolPoints[room.gameName]?.[family] ?? 0) === 0)
        .map((family) => `${room.gameName} ${family}`),
    );
    expect(missing).toEqual([]);
  });

  it('reads tool-point objects from every declared room map', () => {
    expect(Object.keys(roomToolPoints).sort()).toEqual(
      catalog.rooms.values.map((room) => room.gameName).sort(),
    );
    expect(roomToolPoints.Q_Combat14?.Fishing).toBe(0);
  });
});
