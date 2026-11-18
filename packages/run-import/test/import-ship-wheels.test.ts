import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../src/import';
import { fixture, describeEntry } from './support/run-import';

describe('run import of unpicked ship-wheel offers the saved stores cannot settle', () => {
  const wheelLines = (imported: RunImport) =>
    imported.report.entries.filter((entry) => entry.area === 'wheel').map(describeEntry);

  it('stops at the first ship of a record without entry saves, whose unpicked offers no save judges', () => {
    const record = fixture('surface');
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room) => {
        const { entry: _entry, ...rest } = room;
        void _entry;
        return rest;
      }),
    });
    // No save judges an unpicked offer, so none is authored: the plan stops at its question.
    expect(imported).toMatchObject({
      kind: 'stopped',
      stop: { area: 'wheel', code: 'rewardMissing', record: { roomIndex: 21 } },
    });
    expect(wheelLines(imported)).toEqual(['stopped wheel r21 rewardWheelOffer@O-r21']);
  });

  it('authors no unpicked offer of a ship that is the last room, where the plan ends', () => {
    const record = fixture('surface');
    const rooms = record.rooms.slice(0, 26);
    const { exit: _exit, ...last } = rooms[25]!;
    void _exit;
    const imported = projectFromRunRecord(catalog, {
      ...record,
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [...rooms.slice(0, 25), last],
    });
    // Its picked Spell asks a screen no save judges; the run was abandoned there, so the plan
    // ends before the ship, which authors no unpicked offer no save judges.
    expect(imported).toMatchObject({
      kind: 'complete',
      report: { end: { cause: 'abandoned', record: { roomIndex: 24 } } },
    });
    expect(wheelLines(imported)).toEqual([]);
  });
});
