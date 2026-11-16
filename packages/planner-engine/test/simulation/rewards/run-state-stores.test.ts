import { catalog } from '@run-planner/hades2-catalog';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomRunStateCheckpointAddress,
} from '@run-planner/engine/authored-project';
import {
  createRewardBagState,
  insertExactPriorityIntoBag,
  type RewardBagState,
} from '@run-planner/engine/reward-kernel';
import { runStateStores } from '@run-planner/engine/simulation';
import { describe, expect, it } from 'vitest';

const owner = createRoomRunStateCheckpointAddress(
  createOccurrenceAddress(
    createBiomeAddress('Underworld', 'F'),
    createOccurrenceId('run-state-stores'),
  ),
  { kind: 'roomEntered' },
);
const typhon = catalog.rewards.stores.byKey.TyphonBossRewards!;
const meta = catalog.rewards.stores.byKey.MetaProgress!;

/** The bag less one entry of each listed reward type, its last entry of that type. */
function drawn(bag: RewardBagState, ...rewardTypes: readonly string[]): RewardBagState {
  const counts = [...bag.remainingEntryCounts];
  for (const rewardType of rewardTypes) {
    const index = typhon.entries.findLastIndex(
      (entry, at) => entry.rewardType === rewardType && (counts[at] ?? 0) > 0,
    );
    counts[index] = counts[index]! - 1;
  }
  return { remainingEntryCounts: counts };
}

const stores = (bag: RewardBagState) =>
  runStateStores(catalog, {
    owner,
    rewardStores: [
      { storeKey: typhon.key, remainingEntryCounts: bag.remainingEntryCounts },
      {
        storeKey: meta.key,
        remainingEntryCounts: createRewardBagState(meta, 'Underworld').remainingEntryCounts,
      },
    ],
  });

describe('Run State store contents', () => {
  const fresh = createRewardBagState(typhon, 'Underworld');

  it('counts what a draw leaves, with the store profile', () => {
    const store = stores(drawn(fresh, 'Boon')).get(typhon.key)!;
    expect(store.remaining).toEqual({
      Boon: 1,
      TalentBigDrop: 1,
      StackUpgradeTriple: 1,
      WeaponUpgrade: 2,
    });
    expect(store.profile.storeKey).toBe(typhon.key);
  });

  it('counts a refill on top of what the bag still held', () => {
    const spent = drawn(fresh, 'Boon', 'TalentBigDrop');
    const refilled = insertExactPriorityIntoBag(typhon, spent, 'TalentBigDrop', 'Underworld');
    expect(stores(refilled).get(typhon.key)!.remaining).toEqual({
      Boon: 3,
      TalentBigDrop: 1,
      StackUpgradeTriple: 2,
      WeaponUpgrade: 4,
    });
  });

  it("leaves out a type another route's entries share", () => {
    const remaining = stores(fresh).get(meta.key)!.remaining;
    expect(Object.keys(remaining)).not.toContain('MetaCurrencyDrop');
    expect(Object.keys(remaining)).not.toContain('MetaCardPointsCommonDrop');
    expect(remaining.GiftDrop).toBe(1);
  });
});
