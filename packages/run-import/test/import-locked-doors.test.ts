import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../src/import';
import { importObservingLateEdits } from './support/late-edits';
import { fixture, throughRoom } from './support/run-import';

const lockEntries = (imported: RunImport) =>
  imported.report.entries.filter((entry) => entry.area === 'lockedDoors');

describe('run import of locked doors', () => {
  it('reports once that a record made before the count was kept leaves it unread', () => {
    // Oceanus as if recorded before the count: its lock hosts carry none.
    const record = throughRoom(fixture('underworld-933'), 23);
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map(({ lockedDoorFights: _fights, ...room }) => {
        void _fights;
        return room;
      }),
    });
    expect(lockEntries(imported)).toEqual([{ area: 'lockedDoors', reason: 'notInRecord' }]);
  });

  it('edits no room the walk passed while importing the probe that forced the locks', () => {
    expect(importObservingLateEdits(catalog, fixture('oceanus-locks')).late).toEqual([]);
  });
});
