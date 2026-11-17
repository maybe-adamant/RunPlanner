import { describe, expect, it } from 'vitest';

import {
  composeBiomeHistory,
  composeBiomeHistoryPrefix,
  simulateProjectAssembly,
  type HistoryEvent,
  type HistoryStateView,
} from '@run-planner/engine/simulation';

import { resolveRoutePosition } from '../../src/authored-project/route-context';
import { canonicalBiomePrefix } from '../../src/simulation/materialization';
import { equivalenceCorpus } from '../equivalence/corpus';

/** The events that close a complete biome, which a prefix never holds. */
const closing: ReadonlySet<HistoryEvent['kind']> = new Set(['biomeCompleted', 'biomeCounterReset']);

/**
 * A complete biome composed as a prefix (the path a blocked walk takes) holds
 * the same events, in the same order, as its complete composition up to the
 * biome's close: no room depends on which path composed it.
 */
describe('history composition paths', () => {
  it.each(equivalenceCorpus().map((entry) => [entry.name, entry] as const))(
    '%s: a complete biome composes the same events as a prefix',
    (_, entry) => {
      const project = entry.project();
      const { biomes } = simulateProjectAssembly(entry.catalog, project).evaluation.route;
      let seed: HistoryStateView | undefined;
      for (const biome of biomes) {
        if (!('snapshot' in biome) || !('afterTransition' in biome.history)) break;
        const position = resolveRoutePosition(entry.catalog, project.route, biome.biomeKey);
        const complete = composeBiomeHistory(entry.catalog, biome.snapshot, position, seed);
        const prefix = composeBiomeHistoryPrefix(
          entry.catalog,
          canonicalBiomePrefix(biome.snapshot),
          position,
          seed,
        );
        expect(prefix?.events, biome.biomeKey).toEqual(
          complete.events.filter((event) => !closing.has(event.kind)),
        );
        seed = biome.history.afterTransition;
      }
    },
  );
});
