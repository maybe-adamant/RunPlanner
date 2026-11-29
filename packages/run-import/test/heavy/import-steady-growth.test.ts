import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../../src/import';
import { fixture, timedOutcomesBySource } from '../support/run-import';

describe('run import of Steady Growth cycles', () => {
  let imported: RunImport;
  beforeAll(() => {
    imported = projectFromRunRecord(catalog, fixture('surface-1067'));
  });

  it('answers each cycle from the rise its own room records and reaches the victory', () => {
    expect(imported.kind).toBe('complete');
    expect(imported.report.end).toBeUndefined();
    // O_Combat02 takes Apollo's sprint from a Hermes delivery and promotes it
    // at its next encounter end, so its save records the boon acquired at Rare.
    expect(timedOutcomesBySource(imported.project, 'steadyGrowthOutcomes', () => true)).toEqual({
      'O-r23': 'PoseidonWeaponBoon',
      'O-r24': 'ApolloManaBoon',
      'O-r28': 'ApolloSprintBoon',
      'P-r33': 'ApolloSprintBoon',
      'P-r37': 'ApolloManaBoon',
      'P-r41:boss': 'TimedKillBuffBoon',
      'Q-r48': 'DoubleBoltBoon',
    });
    expect(
      imported.report.entries.filter((entry) => entry.address?.kind === 'steadyGrowthOutcome'),
    ).toEqual([]);
  });
});
