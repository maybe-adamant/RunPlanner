import type { Catalog } from '../../catalog-schema';
import { countedStoreProfile, type CountedStoreProfile } from '../../reward-kernel';
import type { RunStateSnapshot } from './run-state';

/** One counted store at a Run State snapshot. */
export interface RunStateStore {
  readonly profile: CountedStoreProfile;
  /** Entries left by reward type; a spent type is absent and an off-route type left out. */
  readonly remaining: Readonly<Record<string, number>>;
}

/** Every counted store's contents at a snapshot, by store key in catalog order. */
export function runStateStores(
  catalog: Catalog,
  snapshot: Pick<RunStateSnapshot, 'owner' | 'rewardStores'>,
): ReadonlyMap<string, RunStateStore> {
  const stores = new Map<string, RunStateStore>();
  for (const { storeKey, remainingEntryCounts } of snapshot.rewardStores) {
    const declaration = catalog.rewards.stores.byKey[storeKey];
    if (declaration === undefined) continue;
    const profile = countedStoreProfile(declaration, snapshot.owner.routeKey);
    const remaining: Record<string, number> = {};
    declaration.entries.forEach((entry, index) => {
      const count = remainingEntryCounts[index] ?? 0;
      if (count > 0 && !profile.offRoute.includes(entry.rewardType))
        remaining[entry.rewardType] = (remaining[entry.rewardType] ?? 0) + count;
    });
    stores.set(storeKey, Object.freeze({ profile, remaining: Object.freeze(remaining) }));
  }
  return stores;
}
