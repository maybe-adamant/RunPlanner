import { isDeepStrictEqual } from 'node:util';
import { expect } from 'vitest';

import {
  simulateProjectAssembly,
  type HistoryEvent,
  type HistoryStateView,
} from '@run-planner/engine/simulation';

import { createHistoryFold, foldHistoryEvents } from '../../src/simulation/history/fold';
import type { EquivalenceEntry } from '../equivalence/corpus';
import { foldBiomeHistoryPrefixEvents } from './history-fold';

/** A fold's outcome: its product, or the contract error it stops with. */
function outcome<Product>(fold: () => Product): Product | string {
  try {
    return fold();
  } catch (error) {
    return `throws ${(error as Error).message}`;
  }
}

/** A fold of `events` in one pass. */
function refold(events: readonly HistoryEvent[], seed: HistoryStateView | undefined) {
  const fold = createHistoryFold(seed);
  for (const event of events) fold.append(event);
  return fold;
}

/**
 * `toEqual`, reached only when the values differ strictly: strict equality implies it, and
 * a deep `toEqual` of every product point costs most of the witness.
 */
function expectEqual(actual: unknown, expected: unknown, label: string): void {
  if (!isDeepStrictEqual(actual, expected)) expect(actual, label).toEqual(expected);
}

/** Where the whole prefix product is compared: room entries and encounter closes. */
const productPoints: ReadonlySet<HistoryEvent['kind']> = new Set([
  'roomEntered',
  'encounterCompleted',
  'encounterEndEffectsApplied',
]);

/**
 * A fold queried as it grows publishes what a single pass over the same
 * events publishes, at every event and product point: querying never perturbs
 * its state. The per-event rules themselves are witnessed by equivalence and
 * the history fold tests.
 */
export function expectIncrementalFoldMatchesSinglePass(entry: EquivalenceEntry): void {
  const biomes = simulateProjectAssembly(entry.catalog, entry.project()).evaluation.route.biomes;
  let seed: HistoryStateView | undefined;
  for (const biome of biomes) {
    if (!('history' in biome)) break;
    const { events } = biome.history;
    const fold = createHistoryFold(seed);
    // One pass over the whole stream: its view at each sequence is what a
    // single pass up to that point leaves.
    const whole = refold(events, seed);
    const { viewsBySequence } =
      'afterTransition' in biome.history ? whole.complete() : whole.prefix();
    for (const [index, event] of events.entries()) {
      fold.append(event);
      const label = `${biome.biomeKey} @${event.sequence}`;
      const current = outcome(() => fold.current());
      // Inside an open encounter no prefix product exists; the view still stands.
      if (typeof current !== 'string') expectEqual(current, viewsBySequence[event.sequence], label);
      if (productPoints.has(event.kind) || index === events.length - 1) {
        const through = events.slice(0, index + 1);
        const refolded = outcome(() => foldBiomeHistoryPrefixEvents(through, seed));
        expectEqual(
          outcome(() => fold.prefix()),
          refolded,
          label,
        );
        expectEqual(current, typeof refolded === 'string' ? refolded : refolded.current, label);
        expectEqual(
          outcome(() => fold.enteredRooms()),
          typeof refolded === 'string' ? refolded : refolded.rooms,
          label,
        );
      }
    }
    if (!('afterTransition' in biome.history)) break;
    expectEqual(fold.complete(), foldHistoryEvents(events, seed), biome.biomeKey);
    seed = biome.history.afterTransition;
  }
}
