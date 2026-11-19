import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../../src/import';
import type { RunRecord, RunRecordRoom } from '../../src/run-record';
import { describeEntry, fixture, occurrence } from '../support/run-import';

/** The record with one room rewritten. */
function withRoom(
  record: RunRecord,
  index: number,
  edit: (room: RunRecordRoom) => RunRecordRoom,
): RunRecord {
  return {
    ...record,
    rooms: record.rooms.map((room, at) => (at === index ? edit(room) : room)),
  };
}

describe('run import of twin doors to one room', () => {
  it("stands in a tied twin's play and stops at the next entry save that accepts neither", () => {
    // The underworld capture's Bridge offers two reward-less doors to H_Combat07, whose cages
    // differ, and the record goes on past it. Its room search branches on each twin; a next
    // entry save no draw order explains accepts neither, so one twin's play stands in,
    // reported as an assumption, and that save's store verdict stops the plan before the Bridge.
    const record = withRoom(fixture('underworld'), 29, (room) => ({
      ...room,
      entry: {
        ...room.entry!,
        rewardStores: {
          ...room.entry!.rewardStores,
          RunProgress: { ...room.entry!.rewardStores!['RunProgress'], Boon: 0 },
        },
      },
    }));
    const imported = projectFromRunRecord(catalog, record);
    expect(imported.kind === 'stopped' && imported.stop).toMatchObject({
      area: 'stores',
      code: 'entryMismatch',
      record: { roomIndex: 28 },
    });
    expect(imported.report.end).toEqual({
      cause: 'entryMismatch',
      record: { roomIndex: 27, visit: 0 },
    });
    expect(imported.report.rooms?.[28]).toMatchObject({
      verdict: 'mismatch',
      introduced: [{ family: 'stores', field: 'RunProgress' }],
    });
    expect(
      imported.report.entries.filter((entry) => entry.record?.roomIndex === 28).map(describeEntry),
    ).toEqual(['assumption roomActionOrder r28 occurrence@H-r28', 'stopped stores r28 -']);
    // The stand-in takes the twin an unedited import takes, leaving H-r28-d565616 untaken.
    expect(occurrence(imported.project, 'H-r28-d565616').state.kind).toBe('fieldsCombat');
  });
});
