import type {
  BiomeHistoryPrefix,
  HistoryEvent,
  HistoryStateView,
} from '../../src/simulation/history';
import { createHistoryFold } from '../../src/simulation/history/fold';

/** A prefix history folded from `events` in one pass. */
export function foldBiomeHistoryPrefixEvents(
  events: readonly HistoryEvent[],
  seed?: HistoryStateView,
): BiomeHistoryPrefix {
  const fold = createHistoryFold(seed);
  for (const event of events) fold.append(event);
  return fold.prefix();
}
