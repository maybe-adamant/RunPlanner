import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../../src/import';
import { fixture, throughRoom } from '../support/run-import';

describe('the room search passes an import reports', () => {
  it('tells each pass of a capped room searched again, and the import goes on past it', () => {
    // At ten nodes a pass, room 29's first search fits nothing and it is searched again.
    const searched: number[] = [];
    const imported = projectFromRunRecord(catalog, throughRoom(fixture('underworld'), 30), {
      limit: 10,
      onRoomSearch: (roomIndex) => searched.push(roomIndex),
    });
    expect(searched.filter((roomIndex) => roomIndex === 29)).toHaveLength(2);
    expect(searched.slice(searched.lastIndexOf(29) + 1)).toEqual([30, 31]);
    expect(
      imported.report.entries
        .filter((entry) => entry.record?.roomIndex === 29)
        .map((entry) => entry.reason),
    ).toContain('searchCapped');
    expect(imported.kind).toBe('complete');
    expect(imported.report.rooms?.[30]).toMatchObject({ verdict: 'accepted' });
  });
});
