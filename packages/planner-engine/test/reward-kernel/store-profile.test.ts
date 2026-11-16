import {
  countedStoreProfile,
  type RewardStoreDeclaration,
} from '@run-planner/engine/reward-kernel';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';

const store: RewardStoreDeclaration = {
  key: 'Test',
  entries: [
    { index: 0, rewardType: 'Boon', allowDuplicates: true },
    { index: 1, rewardType: 'Gold', allowDuplicates: false, routeKeys: ['Surface'] },
    { index: 2, rewardType: 'Boon', allowDuplicates: true },
    { index: 3, rewardType: 'Gold', allowDuplicates: false },
    { index: 4, rewardType: 'Bones', allowDuplicates: false, routeKeys: ['Surface'] },
    { index: 5, rewardType: 'Health', allowDuplicates: false },
  ],
};

describe('counted store profile', () => {
  it("refills only the route's types, leaving out each type another route shares", () => {
    expect(countedStoreProfile(store, 'Underworld')).toEqual({
      storeKey: 'Test',
      rewardTypes: ['Boon', 'Gold', 'Bones', 'Health'],
      refill: { Boon: 2, Health: 1 },
      offRoute: ['Gold', 'Bones'],
      countsUntracked: false,
    });
  });

  it('refills every entry on a route whose bag holds them all', () => {
    expect(countedStoreProfile(store, 'Surface')).toMatchObject({
      refill: { Boon: 2, Gold: 2, Bones: 1, Health: 1 },
      offRoute: [],
    });
  });

  it('marks a store whose counts follow no plan', () => {
    expect(countedStoreProfile(catalog.rewards.stores.byKey.Secrets!, 'Underworld')).toEqual({
      storeKey: 'Secrets',
      rewardTypes: ['TrialUpgrade'],
      refill: { TrialUpgrade: 1 },
      offRoute: [],
      countsUntracked: true,
    });
  });
});
