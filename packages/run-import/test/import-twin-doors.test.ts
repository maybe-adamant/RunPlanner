import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../src/import';
import type { RunRecord, RunRecordRoom } from '../src/run-record';
import { fixture, throughRoom } from './support/run-import';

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
  it('stops at the Bridge when the next entry save accepts neither tied twin', () => {
    // The underworld capture's Bridge offers two reward-less doors to H_Combat07, whose cages
    // differ; a next entry save no draw order explains judges neither taken, so the room's
    // stand-in play stands and that save's store verdict stops the plan. The walk plays on past
    // a mismatch, so the record ends with the Bridge's next room.
    const record = withRoom(throughRoom(fixture('underworld'), 28), 29, (room) => ({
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
  });
});
