import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../../src/import';
import { fixture } from '../support/run-import';

/**
 * Run 1069 was played under a plan with every previous-run flag off, though its
 * history forces both Underworld Story rooms; the caller's flags import its doors.
 */
describe('run import of a steered run under its plan flags', () => {
  let imported: RunImport;
  beforeAll(() => {
    imported = projectFromRunRecord(catalog, fixture('underworld-1069'), { previousRuns: {} });
  });

  it("passes the doors the history's flags refuse and settles every room it reaches", () => {
    expect(imported.project.route).not.toHaveProperty('previousRuns');
    // The known next gap is H_Bridge01 (room 28): Fields twin doors to one H_Combat07,
    // outside the flags.
    const reached = imported.kind === 'stopped' ? imported.stop.record!.roomIndex : Infinity;
    expect(reached).toBeGreaterThanOrEqual(28);
    // F_Combat04 (room 4) and G_Combat05 (room 16) take the doors the history forbids.
    expect(
      (imported.report.rooms ?? [])
        .filter((room) => room.roomIndex < reached)
        .filter((room) => room.verdict !== 'accepted'),
    ).toEqual([]);
  });
});
