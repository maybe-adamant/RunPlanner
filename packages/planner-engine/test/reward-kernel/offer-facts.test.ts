import { offerGod, opensLevelChoiceScreen, pickupUseName } from '@run-planner/engine/reward-kernel';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';

const rewards = catalog.rewards;

describe('offer facts read from declarations', () => {
  it('names the god only a boon-source payload carries', () => {
    expect(
      offerGod({ rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } }),
    ).toBe('ZeusUpgrade');
    expect(
      offerGod({
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'HeraUpgrade' },
      }),
    ).toBe('HeraUpgrade');
    expect(
      offerGod({
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          gods: ['ZeusUpgrade', 'HeraUpgrade'] as const,
        },
      }),
    ).toBeUndefined();
    expect(offerGod({ rewardType: 'MaxHealthDrop' })).toBeUndefined();
  });

  it('counts a pickup under the acquisition its role resolves to', () => {
    const devotion = {
      rewardType: 'Devotion',
      payload: {
        kind: 'DevotionPair' as const,
        gods: ['ZeusUpgrade', 'HeraUpgrade'] as const,
      },
    };
    const box = {
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
    };
    expect(pickupUseName(rewards, { rewardType: 'MaxHealthDrop' })).toBe('MaxHealthDrop');
    expect(pickupUseName(rewards, { rewardType: 'WeaponUpgradeDrop' })).toBe('WeaponUpgrade');
    expect(
      pickupUseName(rewards, {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
      }),
    ).toBe('ZeusUpgrade');
    // The first declared role is the object picked up.
    expect(pickupUseName(rewards, devotion)).toBe('ZeusUpgrade');
    expect(pickupUseName(rewards, devotion, 'lootB')).toBe('HeraUpgrade');
    // The god a Trial leaves is known only once its room takes the other.
    expect(pickupUseName(rewards, devotion, 'remainingGod')).toBeUndefined();
    expect(pickupUseName(rewards, box)).toBe('BlindBoxLoot');
    expect(pickupUseName(rewards, box, 'hiddenSource')).toBe('ApolloUpgrade');
    // A boon without its god, an unknown role or a type without roles names no object.
    expect(pickupUseName(rewards, { rewardType: 'Boon' })).toBeUndefined();
    expect(pickupUseName(rewards, { rewardType: 'MaxHealthDrop' }, 'source')).toBeUndefined();
    expect(pickupUseName(rewards, { rewardType: 'Shop' })).toBeUndefined();
  });

  it('opens a level-up choice screen for the Poms only', () => {
    expect(
      [
        'StackUpgrade',
        'StackUpgradeBig',
        'StackUpgradeTriple',
        'StoreRewardRandomStack',
        'ZeusUpgrade',
      ].map((name) => opensLevelChoiceScreen(rewards, name)),
    ).toEqual([true, true, true, false, false]);
  });
});
