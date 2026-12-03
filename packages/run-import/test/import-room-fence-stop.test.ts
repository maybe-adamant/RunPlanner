import { describe, expect, it, vi } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunImportContext } from '../src/import';
import { projectFromRunRecord } from '../src/import';
import { fixture, throughRoom } from './support/run-import';

/** The turn whose sweep reads the first record room, past its fence; none by default. */
let fencedTurn: number | undefined;
vi.mock('../src/overview', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/overview')>();
  return {
    ...actual,
    readOverview: (context: RunImportContext) => {
      if (context.turn() === fencedTurn) context.roomOf(0);
      actual.readOverview(context);
    },
  };
});

describe('a turn step that reads past the room fence', () => {
  it('stops the plan at the turn, reported, instead of failing the import', () => {
    const record = throughRoom(fixture('surface-1067'), 6);
    const walked = projectFromRunRecord(catalog, record);
    fencedTurn = 4;
    try {
      const fenced = projectFromRunRecord(catalog, record);
      expect(fenced.kind).toBe('stopped');
      if (fenced.kind !== 'stopped') return;
      expect(fenced.stop.record).toEqual({ roomIndex: 4, visit: 0 });
      const atTurn = fenced.report.entries.filter((entry) => entry.record?.roomIndex === 4);
      expect(atTurn.map((entry) => entry.reason)).toEqual(['unsupportedArea', 'stopped']);
      // Without the fenced read the walk passes the turn.
      expect(walked.report.entries.filter((entry) => entry.reason === 'unsupportedArea')).toEqual(
        [],
      );
    } finally {
      fencedTurn = undefined;
    }
  });
});
