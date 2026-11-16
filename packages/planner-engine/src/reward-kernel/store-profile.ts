import { storeEntryOnRoute } from './bag';
import type { RewardStoreDeclaration } from './model';

/** What one counted store holds on a route, needing no reached state. */
export interface CountedStoreProfile {
  readonly storeKey: string;
  /** Its reward types in declaration order, each once. */
  readonly rewardTypes: readonly string[];
  /**
   * The base set one refill appends, by reward type. An `offRoute` type is
   * left out, as it is from every count the planner compares.
   */
  readonly refill: Readonly<Record<string, number>>;
  /**
   * Types with an entry only another route's bag holds: the game's own store
   * keeps such entries, so their counts are no planner fact.
   */
  readonly offRoute: readonly string[];
  /** Native draws it where the planner's reward is fixed, so its counts follow no plan. */
  readonly countsUntracked: boolean;
}

export function countedStoreProfile(
  store: RewardStoreDeclaration,
  routeKey: string,
): CountedStoreProfile {
  const offRoute = [
    ...new Set(
      store.entries
        .filter((entry) => !storeEntryOnRoute(entry, routeKey))
        .map((entry) => entry.rewardType),
    ),
  ];
  const refill: Record<string, number> = {};
  for (const entry of store.entries)
    if (!offRoute.includes(entry.rewardType))
      refill[entry.rewardType] = (refill[entry.rewardType] ?? 0) + 1;
  return Object.freeze({
    storeKey: store.key,
    rewardTypes: Object.freeze([...new Set(store.entries.map((entry) => entry.rewardType))]),
    refill: Object.freeze(refill),
    offRoute: Object.freeze(offRoute),
    countsUntracked: store.countsUntracked === true,
  });
}
