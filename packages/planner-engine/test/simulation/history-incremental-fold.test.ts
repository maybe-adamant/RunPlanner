import { describe, expect, it } from 'vitest';

import {
  simulateProjectAssembly,
  type HistoryEvent,
  type HistoryStateView,
} from '@run-planner/engine/simulation';

import {
  createHistoryFold,
  foldBiomeHistoryPrefixEvents,
  foldHistoryEvents,
} from '../../src/simulation/history/fold';
import { equivalenceCorpus } from '../equivalence/corpus';

/** A fold's outcome: its product, or the contract error it stops with. */
function outcome<Product>(fold: () => Product): Product | string {
  try {
    return fold();
  } catch (error) {
    return `throws ${(error as Error).message}`;
  }
}

/** A fold of `events` from scratch. */
function refold(events: readonly HistoryEvent[], seed: HistoryStateView | undefined) {
  const fold = createHistoryFold(seed);
  for (const event of events) fold.append(event);
  return fold;
}

describe('incremental history fold', () => {
  it('equals a full refold at every point of every corpus biome history', () => {
    let points = 0;
    for (const entry of equivalenceCorpus()) {
      const biomes = simulateProjectAssembly(entry.catalog, entry.project()).evaluation.route
        .biomes;
      let seed: HistoryStateView | undefined;
      for (const biome of biomes) {
        if (!('history' in biome)) break;
        const { events } = biome.history;
        const fold = createHistoryFold(seed);
        // One fold of the whole stream: its view at each sequence is what folding
        // the stream up to that point from scratch leaves.
        const whole = refold(events, seed);
        const { viewsBySequence } =
          'afterTransition' in biome.history ? whole.complete() : whole.prefix();
        for (const [index, event] of events.entries()) {
          fold.append(event);
          const label = `${entry.name} ${biome.biomeKey} @${event.sequence}`;
          const current = outcome(() => fold.current());
          // A point inside an encounter has no prefix product; the view still stands.
          if (typeof current !== 'string') {
            expect(current, label).toEqual(viewsBySequence[event.sequence]);
            points += 1;
          }
          // At each room entry and at the stream's end, the whole products of a full refold.
          if (event.kind === 'roomEntered' || index === events.length - 1) {
            const through = events.slice(0, index + 1);
            const refolded = outcome(() => foldBiomeHistoryPrefixEvents(through, seed));
            expect(
              outcome(() => fold.prefix()),
              label,
            ).toEqual(refolded);
            expect(current, label).toEqual(
              typeof refolded === 'string' ? refolded : refolded.current,
            );
            expect(
              outcome(() => fold.enteredRooms()),
              label,
            ).toEqual(typeof refolded === 'string' ? refolded : refolded.rooms);
          }
        }
        if (!('afterTransition' in biome.history)) break;
        expect(fold.complete(), `${entry.name} ${biome.biomeKey}`).toEqual(
          foldHistoryEvents(events, seed),
        );
        seed = biome.history.afterTransition;
      }
    }
    expect(points).toBeGreaterThan(10_000);
  });
});
