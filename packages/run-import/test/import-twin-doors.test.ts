import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../src/import';
import type { RunRecord, RunRecordRoom } from '../src/run-record';
import { fixture } from './support/run-import';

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
  it('leaves tied twins open when the next entry save accepts neither', () => {
    // The underworld capture's Bridge offers two reward-less doors to H_Combat07, whose cages
    // differ; a next entry save no draw order explains judges neither taken.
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
      area: 'doors',
      record: { roomIndex: 28 },
    });
  });
});
