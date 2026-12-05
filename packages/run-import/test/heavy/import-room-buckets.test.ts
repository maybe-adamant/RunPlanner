import { afterAll, describe, expect, it, vi } from 'vitest';

import type { RunImportOptions } from '../../src/import';
import type { ComposedRoom } from '../support/composed-rooms';
import { fixture } from '../support/run-import';
import {
  bucketCounts,
  differenceFamilies,
  measureRun,
  roomLines,
  summaryLines,
  type RunMeasurement,
} from '../support/room-buckets';

vi.mock('@run-planner/engine/authoring', async (original) => {
  const engine = await original<typeof import('@run-planner/engine/authoring')>();
  const { timedAuthoring } = await import('../support/authoring-timing');
  return { ...engine, createAuthoringSession: timedAuthoring(engine.createAuthoringSession) };
});

const composed = vi.hoisted((): ComposedRoom[] => []);
vi.mock('../../src/room-moves', async (original) =>
  (await import('../support/composed-rooms')).observeComposedRooms(await original(), composed),
);

/**
 * Each fixture's rooms and the bounds its buckets hold today: rooms the import
 * settles (exact or solved) only grow; rooms whose next entry save differs (at
 * most one, where the plan stops), and rooms no save checks, only shrink.
 * Tighten a bound when a change moves it.
 */
const BASELINE = {
  surface: { rooms: 29, settled: 17, mismatch: 0, unchecked: 2 },
  // An Underworld victory, a death, an abandoned run and a victory with Chaos and a Nemesis bet.
  'underworld-933': { rooms: 41, settled: 36, mismatch: 0, unchecked: 1 },
  'underworld-930': { rooms: 41, settled: 30, mismatch: 0, unchecked: 1 },
  'underworld-933-abandoned': { rooms: 41, settled: 34, mismatch: 0, unchecked: 1 },
  'underworld-1049': { rooms: 41, settled: 31, mismatch: 0, unchecked: 1 },
  // A cleared Dream run (Q, P, O, H).
  dream: { rooms: 40, settled: 29, mismatch: 0, unchecked: 1 },
  // A fresh profile's first attempt.
  fresh: { rooms: 13, settled: 10, mismatch: 0, unchecked: 1 },
  // A fresh profile's attempt into Oceanus, its Shops untouched.
  'fresh-oceanus': { rooms: 22, settled: 17, mismatch: 0, unchecked: 1 },
  // An Underworld victory played under a plan with every previous-run flag off.
  'underworld-1077': { rooms: 41, settled: 26, mismatch: 0, unchecked: 1 },
} as const;

/** The import options a fixture's run was played under, where not its history's. */
const OPTIONS: Partial<Record<keyof typeof BASELINE, RunImportOptions>> = {
  'underworld-1077': { previousRuns: {} },
};

describe('import room buckets over the capture fixtures', () => {
  const measurements: RunMeasurement[] = [];

  afterAll(() => {
    const mode = process.env['RUN_IMPORT_MEASURE'];
    if (mode === undefined) return;
    const families = differenceFamilies(measurements)
      .map(([family, count]) => `${family} ${count}`)
      .join(', ');
    console.info(
      [
        ...summaryLines(measurements),
        `difference families: ${families}`,
        ...(mode === 'rooms'
          ? measurements.flatMap((measurement) => [
              `=== ${measurement.name}`,
              ...roomLines(measurement),
            ])
          : []),
      ].join('\n'),
    );
  });

  it.each(Object.keys(BASELINE) as (keyof typeof BASELINE)[])(
    'buckets each room of %s at its next entry save',
    (name) => {
      composed.length = 0;
      const measurement = measureRun(name, fixture(name), OPTIONS[name]);
      measurements.push(measurement);
      const counts = bucketCounts(measurement.rows);
      const baseline = BASELINE[name];
      expect(measurement.rows.length).toBe(baseline.rooms);
      expect(counts.exact + counts.solved).toBeGreaterThanOrEqual(baseline.settled);
      expect(counts.mismatch).toBeLessThanOrEqual(baseline.mismatch);
      expect(counts.unchecked).toBeLessThanOrEqual(baseline.unchecked);
      // The walk enters a room only through its solved predecessor: nothing edits a passed room.
      expect(measurement.late).toEqual([]);
      // Each room is composed as the play its search judged.
      expect(composed.filter((room) => !room.judged)).toEqual([]);
    },
  );
});
