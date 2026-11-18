import { CatalogContractError } from '@run-planner/hades2-catalog';
import { catalog } from '../../src';
import { validateRewardRouteAndAspectReferences } from '../../src/compiler/rewards/requirements';
import {
  createRewardKernelCatalog,
  rawInput,
  replaceShopOption,
  rewardKernelCatalog,
  rewardKernelDeclarations,
} from './support/reward-kernel';
import { describe, expect, it } from 'vitest';
import type { RawRewardKernelInput } from '../../src/declarations/rewards';
import type { RequirementExpression } from '@run-planner/engine/requirements';

function excludesHubOffer(
  requirement: RequirementExpression | undefined,
  rewardType: string,
): boolean {
  if (requirement === undefined) return false;
  if (requirement.kind === 'rewardLookupExcludes')
    return requirement.lookupKey === 'hubRewardLookup' && requirement.rewardType === rewardType;
  if (requirement.kind === 'all' || requirement.kind === 'any')
    return requirement.requirements.some((child) => excludesHubOffer(child, rewardType));
  return requirement.kind === 'not' && excludesHubOffer(requirement.requirement, rewardType);
}

/** Structural walk: a kind rename must break this, not silently pass. */
function excludesOfferedTransitionReward(
  requirement: RequirementExpression | undefined,
  rewardType: string,
): boolean {
  if (requirement === undefined) return false;
  if (requirement.kind === 'offeredRewardExcludes') return requirement.rewardType === rewardType;
  if (requirement.kind === 'all' || requirement.kind === 'any')
    return requirement.requirements.some((child) =>
      excludesOfferedTransitionReward(child, rewardType),
    );
  return (
    requirement.kind === 'not' &&
    excludesOfferedTransitionReward(requirement.requirement, rewardType)
  );
}

describe('reward compiler Shop normalizer', () => {
  it('applies the transition offered-reward exclusion to the ordinary World Shop Spell entry only', () => {
    const option = (profileKey: string, groupKey: string, optionKey: string) =>
      rewardKernelCatalog.shops.byKey[profileKey]?.groups.byKey[groupKey]?.options.byKey[optionKey];

    expect(
      excludesOfferedTransitionReward(
        option('WorldShop', 'Minor', 'SpellDrop')?.requirement,
        'SpellDrop',
      ),
    ).toBe(true);
    // The Shrine and the I/Q Shops carry no MapState.OfferedRewards clause.
    expect(
      excludesOfferedTransitionReward(
        option('SurfaceShop', 'Second', 'SpellDrop')?.requirement,
        'SpellDrop',
      ),
    ).toBe(false);
    expect(
      excludesOfferedTransitionReward(
        option('I_WorldShop', 'MixedProgress', 'SpellDrop')?.requirement,
        'SpellDrop',
      ),
    ).toBe(false);
    expect(
      excludesOfferedTransitionReward(
        option('Q_WorldShop', 'MixedProgress', 'SpellDrop')?.requirement,
        'SpellDrop',
      ),
    ).toBe(false);
    // No other ordinary World Shop entry gains the rule.
    const worldShop = rewardKernelCatalog.shops.byKey.WorldShop;
    expect(
      worldShop?.groups.values.flatMap((group) =>
        group.options.values.flatMap((entry) =>
          excludesOfferedTransitionReward(entry.requirement, 'SpellDrop') ? [entry.key] : [],
        ),
      ),
    ).toEqual(['SpellDrop']);
  });

  it('keeps Ephyra offer exclusions on only the source-specific inventory entries', () => {
    const option = (profileKey: string, groupKey: string, optionKey: string) =>
      rewardKernelCatalog.shops.byKey[profileKey]?.groups.byKey[groupKey]?.options.byKey[optionKey];

    expect(
      excludesHubOffer(option('SurfaceShop', 'Second', 'SpellDrop')?.requirement, 'SpellDrop'),
    ).toBe(true);
    expect(
      excludesHubOffer(option('WorldShop', 'Minor', 'SpellDrop')?.requirement, 'SpellDrop'),
    ).toBe(true);
    expect(
      excludesHubOffer(
        option('WorldShop', 'MajorNonBoon', 'WeaponUpgradeDropEarly')?.requirement,
        'WeaponUpgrade',
      ),
    ).toBe(true);
    expect(
      excludesHubOffer(
        option('I_WorldShop', 'MixedProgress', 'SpellDrop')?.requirement,
        'SpellDrop',
      ),
    ).toBe(false);
    expect(
      excludesHubOffer(
        option('Q_WorldShop', 'MixedProgress', 'SpellDrop')?.requirement,
        'SpellDrop',
      ),
    ).toBe(false);
    expect(
      excludesHubOffer(
        option('I_WorldShop', 'PremiumProgress', 'WeaponUpgradeDrop')?.requirement,
        'WeaponUpgrade',
      ),
    ).toBe(true);
    expect(
      excludesHubOffer(
        option('Q_WorldShop', 'PremiumProgress', 'WeaponUpgradeDrop')?.requirement,
        'WeaponUpgrade',
      ),
    ).toBe(true);
    expect(
      excludesHubOffer(
        option('WorldShop', 'MajorNonBoon', 'WeaponUpgradeDropLate')?.requirement,
        'WeaponUpgrade',
      ),
    ).toBe(false);
  });

  it('excludes Aspect of Selene from the Hermes shrine Spell Drop entry only', () => {
    const notSelene = {
      kind: 'not',
      requirement: { kind: 'equippedAspectEquals', aspectKey: 'SuitHexAspect' },
    };
    const option = (profileKey: string, groupKey: string, optionKey: string) =>
      rewardKernelCatalog.shops.byKey[profileKey]?.groups.byKey[groupKey]?.options.byKey[optionKey];
    const shrine = option('SurfaceShop', 'Second', 'SpellDrop')?.requirement;
    expect(shrine?.kind === 'all' ? shrine.requirements : []).toContainEqual(notSelene);
    const holders = rewardKernelCatalog.shops.values.flatMap((shop) =>
      shop.groups.values.flatMap((group) =>
        group.options.values.flatMap((entry) =>
          JSON.stringify(entry.requirement ?? null).includes('equippedAspectEquals')
            ? [`${shop.key}.${group.key}.${entry.key}`]
            : [],
        ),
      ),
    );
    expect(holders).toEqual(['SurfaceShop.Second.SpellDrop']);
  });

  it('marks exactly the Last Stand items as offered only while the hero is missing a Last Stand', () => {
    const holders = rewardKernelCatalog.shops.values.flatMap((shop) =>
      shop.groups.values.flatMap((group) =>
        group.options.values.flatMap((entry) =>
          entry.unmodeledOfferCondition === undefined
            ? []
            : [`${shop.key}.${group.key}.${entry.key}:${entry.unmodeledOfferCondition}`],
        ),
      ),
    );
    expect(holders.sort()).toEqual([
      'I_WorldShop.Survival.LastStandDrop:missingLastStand',
      'Q_WorldShop.Survival.LastStandDrop:missingLastStand',
      'RoomShop.Healing.LastStandShopItem:missingLastStand',
      'SurfaceShop.First.LastStandDrop:missingLastStand',
    ]);
    expect(() =>
      createRewardKernelCatalog(
        replaceShopOption('SurfaceShop', 'LastStandDrop', (option) => ({
          ...option,
          unmodeledOfferCondition: 'unknownCondition',
        })),
      ),
    ).toThrow(CatalogContractError);
  });

  it('normalizes World, Surface, I, and Q shop pools with their declared slot groups', () => {
    expect(rewardKernelCatalog.shops.byKey.SurfaceShop?.slotCount).toBe(3);
    expect(rewardKernelCatalog.shops.byKey.WorldShop?.slotCount).toBe(3);
    expect(rewardKernelCatalog.shops.byKey.I_WorldShop?.slotCount).toBe(5);
    expect(rewardKernelCatalog.shops.byKey.Q_WorldShop?.slotCount).toBe(6);
    expect(rewardKernelCatalog.shops.byKey.Q_WorldShop?.groups.values[0]?.offerCount).toBe(2);
    for (const profileKey of ['I_WorldShop', 'Q_WorldShop'] as const) {
      const survival = rewardKernelCatalog.shops.byKey[profileKey]?.groups.byKey.Survival;
      const option = survival?.options.byKey.LastStandDrop;
      // A fresh profile has no Death Defiance to refill; Q is never reached on one.
      expect(option?.requirement).toEqual(
        profileKey === 'I_WorldShop'
          ? { kind: 'not', requirement: { kind: 'routeKeyEquals', routeKey: 'FreshFile' } }
          : undefined,
      );
      expect(option?.purchaseRequirement).toBeUndefined();
    }
    expect(rewardKernelCatalog.shops.byKey.WorldShop?.groups.byKey.Boon?.rewardTypes).toEqual([
      'RandomLoot',
      'BlindBoxLoot',
      'ShopHermesUpgrade',
    ]);
    expect(
      Object.isFrozen(rewardKernelCatalog.shops.byKey.WorldShop?.groups.byKey.Boon?.rewardTypes),
    ).toBe(true);
    expect(
      rewardKernelCatalog.shops.byKey.WorldShop?.groups.byKey.MajorNonBoon?.options.values
        .filter((entry) => entry.rewardType === 'WeaponUpgradeDrop')
        .map((entry) => entry.key),
    ).toEqual(['WeaponUpgradeDropEarly', 'WeaponUpgradeDropLate']);
    expect(
      rewardKernelCatalog.shops.byKey.WorldShop?.groups.byKey.Boon?.options.byKey.BlindBoxLoot
        ?.acquisitionLifecycle,
    ).toEqual([
      { role: 'box', lifecyclePoint: 'purchase' },
      { role: 'hiddenSource', lifecyclePoint: 'afterUnwrap' },
    ]);
    expect(
      rewardKernelCatalog.shops.byKey.WorldShop?.groups.byKey.Boon?.options.byKey.RandomLoot
        ?.rewardType,
    ).toBe('RandomLoot');
    expect(
      Object.fromEntries(
        rewardKernelCatalog.shops.values.map((profile) => [
          profile.key,
          profile.slots.values.map((slot) => slot.groupKey),
        ]),
      ),
    ).toEqual({
      RoomShop: ['Healing', 'Other', 'Other'],
      SurfaceShop: ['First', 'Second', 'Second'],
      WorldShop: ['Boon', 'MajorNonBoon', 'Minor'],
      ZagPedestalOptions: ['Reward'],
      I_WorldShop: ['BoostedBoon', 'MixedProgress', 'Survival', 'PremiumProgress', 'MetaProgress'],
      Q_WorldShop: [
        'MixedProgress',
        'MixedProgress',
        'LargeSurvival',
        'Survival',
        'PremiumProgress',
        'MetaProgress',
      ],
    });
    expect(
      Object.fromEntries(
        rewardKernelCatalog.shops.values.map((profile) => [
          profile.key,
          profile.groups.values.map((group) => ({
            key: group.key,
            offerCount: group.offerCount,
            options: group.options.values.map((entry) => entry.key),
          })),
        ]),
      ),
    ).toEqual({
      RoomShop: [
        {
          key: 'Healing',
          offerCount: 1,
          options: [
            'ArmorBoostStore',
            'DamageSelfDrop',
            'HealDropRange',
            'EmptyMaxHealthShopItem',
            'FirstHitHealTrait',
            'TemporaryDoorHealTrait',
            'TemporaryHealExpirationTrait',
            'LastStandShopItem',
          ],
        },
        {
          key: 'Other',
          offerCount: 2,
          options: [
            'TemporaryImprovedSecondaryTrait',
            'TemporaryImprovedCastTrait',
            'TemporaryMoveSpeedTrait',
            'TemporaryBoonRarityTrait',
            'TemporaryImprovedExTrait',
            'TemporaryImprovedDefenseTrait',
            'TemporaryDiscountTrait',
            'TemporaryForcedSecretDoorTrait',
            'TemporaryEmptySlotDamageTrait',
            'ExtendedShopTrait',
            'MetaCurrencyRange',
            'MetaCardPointsCommonRange',
            'MemPointsCommonRange',
            'SeedMysteryRange',
            'RandomStoreItem',
            'LimitedManaRegenDrop',
            'LimitedSwapTraitDrop',
          ],
        },
      ],
      SurfaceShop: [
        {
          key: 'First',
          offerCount: 1,
          options: [
            'HealBigDrop',
            'RoomRewardHealDrop',
            'ArmorBigBoost',
            'ArmorBoost',
            'LastStandDrop',
            'GiftDrop',
          ],
        },
        {
          key: 'Second',
          offerCount: 2,
          options: [
            'SpellDrop',
            'ShopHermesUpgrade',
            'MaxHealthDrop',
            'MaxManaDrop',
            'BlindBoxLoot',
            'TalentDrop',
          ],
        },
      ],
      WorldShop: [
        {
          key: 'Boon',
          offerCount: 1,
          options: ['RandomLoot', 'BlindBoxLoot', 'ShopHermesUpgrade'],
        },
        {
          key: 'MajorNonBoon',
          offerCount: 1,
          options: [
            'WeaponUpgradeDropEarly',
            'WeaponUpgradeDropLate',
            'RoomRewardHealDrop',
            'MaxHealthDrop',
            'ArmorBoost',
            'MetaCardPointsCommonDrop',
            'MetaCurrencyDrop',
            'GiftDrop',
            'FireBoost',
            'AirBoost',
            'EarthBoost',
            'WaterBoost',
          ],
        },
        {
          key: 'Minor',
          offerCount: 1,
          options: [
            'MaxManaDrop',
            'StackUpgrade',
            'StoreRewardRandomStack',
            'SpellDrop',
            'TalentDrop',
          ],
        },
      ],
      ZagPedestalOptions: [
        {
          key: 'Reward',
          offerCount: 1,
          options: [
            'BlindBoxLoot',
            'StackUpgradeBig',
            'StackUpgrade',
            'TalentBigDrop',
            'TalentDrop',
          ],
        },
      ],
      I_WorldShop: [
        {
          key: 'BoostedBoon',
          offerCount: 1,
          options: ['RandomLoot', 'BoostedRandomLoot', 'StackUpgradeBig'],
        },
        {
          key: 'MixedProgress',
          offerCount: 1,
          options: [
            'RandomLoot',
            'BlindBoxLoot',
            'MaxHealthDrop',
            'MaxManaDrop',
            'StackUpgrade',
            'TalentDrop',
            'SpellDrop',
          ],
        },
        {
          key: 'Survival',
          offerCount: 1,
          options: [
            'RoomRewardHealDrop',
            'ArmorBoost',
            'HealBigDrop',
            'ArmorBigBoost',
            'LastStandDrop',
          ],
        },
        {
          key: 'PremiumProgress',
          offerCount: 1,
          options: [
            'WeaponUpgradeDrop',
            'RandomLoot',
            'BlindBoxLoot',
            'ShopHermesUpgrade',
            'ChaosWeaponUpgrade',
            'BoostedRandomLoot',
            'MaxHealthDropBig',
            'MaxManaDropBig',
          ],
        },
        {
          key: 'MetaProgress',
          offerCount: 1,
          options: [
            'WeaponPointsRareDrop',
            'CardUpgradePointsDrop',
            'CharonPointsDrop',
            'ElementalBoost',
          ],
        },
      ],
      Q_WorldShop: [
        {
          key: 'MixedProgress',
          offerCount: 2,
          options: [
            'RandomLoot',
            'BlindBoxLoot',
            'StackUpgrade',
            'BoostedRandomLoot',
            'StackUpgradeBig',
            'MaxHealthDrop',
            'MaxManaDrop',
            'TalentDrop',
            'SpellDrop',
          ],
        },
        {
          key: 'LargeSurvival',
          offerCount: 1,
          options: ['RandomLoot', 'HealBigDrop', 'ArmorBigBoost'],
        },
        {
          key: 'Survival',
          offerCount: 1,
          options: [
            'RoomRewardHealDrop',
            'ArmorBoost',
            'HealBigDrop',
            'ArmorBigBoost',
            'LastStandDrop',
          ],
        },
        {
          key: 'PremiumProgress',
          offerCount: 1,
          options: [
            'WeaponUpgradeDrop',
            'RandomLoot',
            'ShopHermesUpgrade',
            'ChaosWeaponUpgrade',
            'BoostedRandomLoot',
            'MaxHealthDropBig',
            'MaxManaDropBig',
          ],
        },
        {
          key: 'MetaProgress',
          offerCount: 1,
          options: [
            'WeaponPointsRareDrop',
            'CardUpgradePointsDrop',
            'CharonPointsDrop',
            'ElementalBoost',
          ],
        },
      ],
    });
  });

  it('attests I/Q World Shop phase guards and preserves their existing option requirements', () => {
    const phase = (profileKey: 'I_WorldShop' | 'Q_WorldShop', groupKey: string, key: string) => {
      const entry =
        rewardKernelCatalog.shops.byKey[profileKey]?.groups.byKey[groupKey]?.options.byKey[key];
      if (entry === undefined) throw new Error(`missing ${profileKey}/${groupKey}/${key}`);
      return entry.requirement;
    };
    const firstHalf = { kind: 'counterRange', axis: 'enteredBiomes', range: { max: 2 } };
    const secondHalf = { kind: 'counterRange', axis: 'enteredBiomes', range: { min: 3 } };
    const hasPhase = (
      requirement: unknown,
      expected: { readonly kind: string; readonly axis: string; readonly range: object },
    ): boolean =>
      JSON.stringify(requirement) === JSON.stringify(expected) ||
      (typeof requirement === 'object' &&
        requirement !== null &&
        (requirement as { kind?: string; requirements?: readonly unknown[] }).kind === 'all' &&
        (requirement as { requirements?: readonly unknown[] }).requirements?.some((child) =>
          hasPhase(child, expected),
        ) === true);
    const exactPhaseEntries = {
      I_WorldShop: {
        first: {
          BoostedBoon: ['RandomLoot'],
          Survival: ['RoomRewardHealDrop', 'ArmorBoost'],
          PremiumProgress: ['WeaponUpgradeDrop', 'RandomLoot', 'BlindBoxLoot'],
        },
        second: {
          BoostedBoon: ['BoostedRandomLoot', 'StackUpgradeBig'],
          Survival: ['HealBigDrop', 'ArmorBigBoost'],
          PremiumProgress: [
            'ShopHermesUpgrade',
            'ChaosWeaponUpgrade',
            'BoostedRandomLoot',
            'MaxHealthDropBig',
            'MaxManaDropBig',
          ],
        },
      },
      Q_WorldShop: {
        first: {
          MixedProgress: ['StackUpgrade'],
          LargeSurvival: ['RandomLoot'],
          Survival: ['RoomRewardHealDrop', 'ArmorBoost'],
          PremiumProgress: ['WeaponUpgradeDrop', 'RandomLoot'],
        },
        second: {
          MixedProgress: ['BoostedRandomLoot', 'StackUpgradeBig'],
          LargeSurvival: ['HealBigDrop', 'ArmorBigBoost'],
          Survival: ['HealBigDrop', 'ArmorBigBoost'],
          PremiumProgress: [
            'ShopHermesUpgrade',
            'ChaosWeaponUpgrade',
            'BoostedRandomLoot',
            'MaxHealthDropBig',
            'MaxManaDropBig',
          ],
        },
      },
    } as const;
    const guardedKeys = (
      profileKey: 'I_WorldShop' | 'Q_WorldShop',
      expected: { readonly kind: string; readonly axis: string; readonly range: object },
    ) =>
      rewardKernelCatalog.shops.byKey[profileKey]!.groups.values.flatMap((group) =>
        group.options.values
          .filter((entry) => hasPhase(entry.requirement, expected))
          .map((entry) => `${group.key}/${entry.key}`),
      );
    expect({
      I_WorldShop: {
        first: guardedKeys('I_WorldShop', firstHalf),
        second: guardedKeys('I_WorldShop', secondHalf),
      },
      Q_WorldShop: {
        first: guardedKeys('Q_WorldShop', firstHalf),
        second: guardedKeys('Q_WorldShop', secondHalf),
      },
    }).toEqual({
      I_WorldShop: {
        first: [
          'BoostedBoon/RandomLoot',
          'Survival/RoomRewardHealDrop',
          'Survival/ArmorBoost',
          'PremiumProgress/WeaponUpgradeDrop',
          'PremiumProgress/RandomLoot',
          'PremiumProgress/BlindBoxLoot',
        ],
        second: [
          'BoostedBoon/BoostedRandomLoot',
          'BoostedBoon/StackUpgradeBig',
          'Survival/HealBigDrop',
          'Survival/ArmorBigBoost',
          'PremiumProgress/ShopHermesUpgrade',
          'PremiumProgress/ChaosWeaponUpgrade',
          'PremiumProgress/BoostedRandomLoot',
          'PremiumProgress/MaxHealthDropBig',
          'PremiumProgress/MaxManaDropBig',
        ],
      },
      Q_WorldShop: {
        first: [
          'MixedProgress/StackUpgrade',
          'LargeSurvival/RandomLoot',
          'Survival/RoomRewardHealDrop',
          'Survival/ArmorBoost',
          'PremiumProgress/WeaponUpgradeDrop',
          'PremiumProgress/RandomLoot',
        ],
        second: [
          'MixedProgress/BoostedRandomLoot',
          'MixedProgress/StackUpgradeBig',
          'LargeSurvival/HealBigDrop',
          'LargeSurvival/ArmorBigBoost',
          'Survival/HealBigDrop',
          'Survival/ArmorBigBoost',
          'PremiumProgress/ShopHermesUpgrade',
          'PremiumProgress/ChaosWeaponUpgrade',
          'PremiumProgress/BoostedRandomLoot',
          'PremiumProgress/MaxHealthDropBig',
          'PremiumProgress/MaxManaDropBig',
        ],
      },
    });
    for (const [profileKey, phases] of Object.entries(exactPhaseEntries) as readonly [
      'I_WorldShop' | 'Q_WorldShop',
      (typeof exactPhaseEntries)['I_WorldShop'] | (typeof exactPhaseEntries)['Q_WorldShop'],
    ][]) {
      for (const [groupKey, keys] of Object.entries(phases.first)) {
        for (const key of keys) {
          expect(hasPhase(phase(profileKey, groupKey, key), firstHalf)).toBe(true);
        }
      }
      for (const [groupKey, keys] of Object.entries(phases.second)) {
        for (const key of keys) {
          expect(hasPhase(phase(profileKey, groupKey, key), secondHalf)).toBe(true);
        }
      }
    }
    expect(phase('I_WorldShop', 'BoostedBoon', 'StackUpgradeBig')).toEqual({
      kind: 'all',
      requirements: [
        secondHalf,
        { kind: 'counterRange', axis: 'upgradableTraitCount', range: { min: 1 } },
      ],
    });
    expect(phase('Q_WorldShop', 'PremiumProgress', 'WeaponUpgradeDrop')).toEqual({
      kind: 'all',
      requirements: [
        firstHalf,
        {
          kind: 'all',
          requirements: [
            {
              kind: 'all',
              requirements: [
                { kind: 'not', requirement: { kind: 'routeKeyEquals', routeKey: 'FreshFile' } },
                { kind: 'notInCurrentRoomShopOptions', rewardType: 'WeaponUpgradeDrop' },
                {
                  kind: 'recordCount',
                  record: 'lootTypeHistory',
                  keys: ['WeaponUpgrade'],
                  range: { max: 0 },
                },
              ],
            },
            {
              kind: 'rewardLookupExcludes',
              lookupKey: 'hubRewardLookup',
              rewardType: 'WeaponUpgrade',
            },
          ],
        },
      ],
    });
  });

  it('replaces Hermes requirements in the late I/Q World Shop entries only', () => {
    const notFreshFile = {
      kind: 'not',
      requirement: { kind: 'routeKeyEquals', routeKey: 'FreshFile' },
    };
    const hermes = (profileKey: string, groupKey: string) =>
      rewardKernelCatalog.shops.byKey[profileKey]?.groups.byKey[groupKey]?.options.byKey
        .ShopHermesUpgrade?.requirement;
    for (const profileKey of ['I_WorldShop', 'Q_WorldShop']) {
      expect(hermes(profileKey, 'PremiumProgress')).toEqual({
        kind: 'all',
        requirements: [
          { kind: 'counterRange', axis: 'enteredBiomes', range: { min: 3 } },
          notFreshFile,
        ],
      });
    }
    const ownHermesRequirement = {
      kind: 'all',
      requirements: [
        notFreshFile,
        {
          kind: 'recordCount',
          record: 'biomeUseRecord',
          keys: ['HermesUpgrade', 'ShopHermesUpgrade'],
          range: { max: 0 },
        },
        {
          kind: 'recordCount',
          record: 'lootTypeHistory',
          keys: ['HermesUpgrade'],
          range: { max: 1 },
        },
      ],
    };
    expect(hermes('WorldShop', 'Boon')).toEqual(ownHermesRequirement);
    expect(hermes('SurfaceShop', 'Second')).toEqual(ownHermesRequirement);
  });

  it('attaches boosted rarity only to the exact second-half I/Q World Shop items', () => {
    const boosted = { Rare: 0.9, Epic: 0.25, Legendary: 0.1 };
    for (const profileKey of ['I_WorldShop', 'Q_WorldShop'] as const) {
      const groups = rewardKernelCatalog.shops.byKey[profileKey]?.groups.values ?? [];
      const options = groups.flatMap((group) => group.options.values);
      expect(
        options
          .filter((option) => option.key === 'RandomLoot')
          .some((option) => option.boonRarityOverride === undefined),
      ).toBe(true);
      expect(
        options
          .filter((option) => option.key === 'BoostedRandomLoot')
          .map((option) => option.boonRarityOverride),
      ).toEqual(expect.arrayContaining([boosted]));
      expect(
        options
          .filter((option) => option.key === 'ShopHermesUpgrade')
          .map((option) => option.boonRarityOverride),
      ).toEqual(expect.arrayContaining([boosted]));
    }
    expect(
      rewardKernelCatalog.shops.byKey.WorldShop?.groups.byKey.Boon?.options.byKey.RandomLoot
        ?.boonRarityOverride,
    ).toBeUndefined();
    expect(
      rewardKernelCatalog.shops.byKey.WorldShop?.groups.byKey.Boon?.options.byKey.ShopHermesUpgrade
        ?.boonRarityOverride,
    ).toBeUndefined();
  });

  it('rejects malformed Stygian Well grants and cross-option references', () => {
    const grant = (key: string, value: unknown) =>
      replaceShopOption('RoomShop', key, (option) => ({
        ...option,
        stygianWell: { ...(option.stygianWell as object), grant: value },
      }));
    const timed = {
      kind: 'timedTrait',
      traitKey: 'TemporaryImprovedCastTrait',
      initialUses: 5,
      clock: 'encounters',
    };
    const seal = {
      kind: 'charge',
      charge: 'extended',
      eligibleItemKeys: ['TemporaryImprovedCastTrait'],
      bossExtension: 2,
    };
    const malformed: readonly RawRewardKernelInput[] = [
      replaceShopOption('WorldShop', 'RandomLoot', (option) => ({
        ...option,
        stygianWell: { grant: { kind: 'immediate' } },
      })),
      replaceShopOption('RoomShop', 'ArmorBoostStore', (option) => {
        const withoutMetadata = { ...option };
        delete withoutMetadata.stygianWell;
        return withoutMetadata;
      }),
      grant('ArmorBoostStore', { kind: 'unknownGrant' }),
      grant('TemporaryImprovedCastTrait', { ...timed, initialUses: 0 }),
      grant('TemporaryImprovedCastTrait', { ...timed, clock: 'biomes' }),
      grant('TemporaryImprovedCastTrait', { ...timed, publishedEffect: 'discount' }),
      grant('TemporaryDiscountTrait', {
        ...timed,
        traitKey: 'TemporaryDiscountTrait',
        clock: 'rooms',
        publishedEffect: 'discount',
      }),
      grant('TemporaryDiscountTrait', { ...timed, traitKey: 'TemporaryDiscountTrait' }),
      grant('TemporaryDiscountTrait', {
        ...timed,
        traitKey: 'TemporaryDiscountTrait',
        publishedEffect: 'emptySlot',
      }),
      grant('TemporaryForcedSecretDoorTrait', {
        kind: 'charge',
        charge: 'spark',
        bossExtension: 2,
      }),
      grant('LastStandShopItem', { kind: 'consumable', acquisitionGameName: 'UnknownConsumable' }),
      grant('ArmorBoostStore', { kind: 'twist', pool: ['HealDropRange'] }),
      grant('RandomStoreItem', { kind: 'twist', pool: [] }),
      grant('RandomStoreItem', { kind: 'twist', pool: ['UnknownWellItem'] }),
      grant('RandomStoreItem', { kind: 'twist', pool: ['ExtendedShopTrait'] }),
      grant('ArmorBoostStore', seal),
      grant('ExtendedShopTrait', { ...seal, bossExtension: 0 }),
      grant('ExtendedShopTrait', { ...seal, eligibleItemKeys: ['UnknownWellItem'] }),
      grant('ExtendedShopTrait', { ...seal, eligibleItemKeys: ['HealDropRange'] }),
      grant('TemporaryDiscountTrait', { kind: 'ledger' }),
      replaceShopOption('RoomShop', 'TemporaryDiscountTrait', (option) => ({
        ...option,
        stygianWell: {
          ...(option.stygianWell as object),
          offerRequirements: ['unknownRequirement'],
        },
      })),
    ];
    for (const input of malformed)
      expect(() => createRewardKernelCatalog(input)).toThrow(CatalogContractError);
  });

  it('prices every purchasable option from its item cost or its entry Cost override', () => {
    const cost = (profileKey: string, optionKey: string) =>
      rewardKernelCatalog.shops.byKey[profileKey]!.groups.values.flatMap(
        (group) => group.options.values,
      ).find((option) => option.key === optionKey)?.cost;
    const fixed = (gold: number) => ({ kind: 'fixed', gold });
    // ConsumableData Money values.
    expect(cost('WorldShop', 'RandomLoot')).toEqual(fixed(150));
    expect(cost('WorldShop', 'WeaponUpgradeDropEarly')).toEqual(fixed(200));
    expect(cost('WorldShop', 'FireBoost')).toEqual(fixed(20));
    expect(cost('I_WorldShop', 'BoostedRandomLoot')).toEqual(fixed(450));
    expect(cost('SurfaceShop', 'HealBigDrop')).toEqual(fixed(90));
    expect(cost('SurfaceShop', 'SpellDrop')).toEqual(fixed(100));
    // StoreData entry Cost overrides.
    expect(cost('WorldShop', 'StackUpgrade')).toEqual(fixed(100));
    expect(cost('WorldShop', 'StoreRewardRandomStack')).toEqual(fixed(50));
    expect(cost('I_WorldShop', 'StackUpgradeBig')).toEqual(fixed(300));
    expect(cost('Q_WorldShop', 'StackUpgradeBig')).toEqual(fixed(300));
    expect(cost('I_WorldShop', 'ChaosWeaponUpgrade')).toEqual(fixed(650));
    expect(cost('Q_WorldShop', 'WeaponPointsRareDrop')).toEqual(fixed(1300));
    expect(cost('Q_WorldShop', 'CardUpgradePointsDrop')).toEqual(fixed(1000));
    expect(cost('WorldShop', 'ShopHermesUpgrade')).toEqual(fixed(150));
    expect(cost('SurfaceShop', 'ShopHermesUpgrade')).toEqual(fixed(150));
    expect(cost('I_WorldShop', 'ShopHermesUpgrade')).toEqual(fixed(500));
    expect(cost('Q_WorldShop', 'ShopHermesUpgrade')).toEqual(fixed(500));
    // TraitData_Store and the Well's rolled amounts.
    expect(cost('RoomShop', 'TemporaryDiscountTrait')).toEqual(fixed(80));
    expect(cost('RoomShop', 'ExtendedShopTrait')).toEqual(fixed(90));
    expect(cost('RoomShop', 'DamageSelfDrop')).toEqual(fixed(0));
    expect(cost('RoomShop', 'SeedMysteryRange')).toEqual(fixed(30));
    expect(cost('RoomShop', 'HealDropRange')).toEqual({
      kind: 'uniform',
      min: 21,
      max: 39,
      step: 1,
    });
    expect(cost('RoomShop', 'MetaCurrencyRange')).toEqual({
      kind: 'uniform',
      min: 40,
      max: 80,
      step: 2,
    });
    expect(cost('RoomShop', 'MetaCardPointsCommonRange')).toEqual({
      kind: 'uniform',
      min: 30,
      max: 60,
      step: 5,
    });
    expect(cost('RoomShop', 'MemPointsCommonRange')).toEqual({
      kind: 'uniform',
      min: 20,
      max: 30,
      step: 1,
    });
    expect(rewardKernelCatalog.shops.byKey.ZagPedestalOptions!.pricing).toEqual({ kind: 'free' });
    expect(
      rewardKernelCatalog.shops.byKey.ZagPedestalOptions!.groups.values.flatMap((group) =>
        group.options.values.flatMap((option) => (option.cost === undefined ? [] : [option.key])),
      ),
    ).toEqual([]);
    expect(rewardKernelCatalog.shops.byKey.SurfaceShop!.pricing).toEqual({
      kind: 'delayedDelivery',
      delayPriceFactors: [1.3, 1.2, 1.1, 1.0, 0.9, 0.8, 0.7, 0.6],
      rushPriceMultiplier: 1.5,
      pendingTrait: { traitKey: 'StorePendingDeliveryItem', delayIn: 'remainingUses' },
    });
    for (const key of ['RoomShop', 'WorldShop', 'I_WorldShop', 'Q_WorldShop'])
      expect(rewardKernelCatalog.shops.byKey[key]!.pricing).toEqual({ kind: 'gold' });
  });

  it('rejects a missing, malformed or free-profile cost and malformed pricing', () => {
    const withPricing = (profileKey: string, pricing: unknown) =>
      rawInput({
        ...rewardKernelDeclarations,
        shops: rewardKernelDeclarations.shops.map((shop) =>
          shop.key === profileKey ? { ...shop, pricing } : shop,
        ),
      });
    const malformed: readonly RawRewardKernelInput[] = [
      replaceShopOption('WorldShop', 'RandomLoot', (option) => {
        const withoutCost = { ...option };
        delete withoutCost.cost;
        return withoutCost;
      }),
      replaceShopOption('ZagPedestalOptions', 'StackUpgrade', (option) => ({
        ...option,
        cost: { kind: 'fixed', gold: 100 },
      })),
      replaceShopOption('WorldShop', 'RandomLoot', (option) => ({
        ...option,
        cost: { kind: 'fixed', gold: -1 },
      })),
      replaceShopOption('RoomShop', 'HealDropRange', (option) => ({
        ...option,
        cost: { kind: 'uniform', min: 21, max: 40, step: 2 },
      })),
      replaceShopOption('RoomShop', 'HealDropRange', (option) => ({
        ...option,
        cost: { kind: 'uniform', min: 39, max: 21, step: 1 },
      })),
      withPricing('SurfaceShop', {
        kind: 'delayedDelivery',
        delayPriceFactors: [],
        rushPriceMultiplier: 1.5,
      }),
      withPricing('SurfaceShop', {
        kind: 'delayedDelivery',
        delayPriceFactors: [1],
        rushPriceMultiplier: 0,
      }),
      withPricing('SurfaceShop', {
        kind: 'delayedDelivery',
        delayPriceFactors: [1],
        rushPriceMultiplier: 1.5,
        pendingTrait: { traitKey: 'StorePendingDeliveryItem', delayIn: 'uses' },
      }),
      withPricing('WorldShop', { kind: 'unknownPricing' }),
      withPricing('WorldShop', { kind: 'free' }),
    ];
    for (const input of malformed)
      expect(() => createRewardKernelCatalog(input)).toThrow(CatalogContractError);
  });

  it('rejects a Shop route requirement that does not resolve to a declared route', () => {
    const rewards = createRewardKernelCatalog(
      replaceShopOption('WorldShop', 'GiftDrop', (option) => ({
        ...option,
        requirement: { kind: 'routeKeyEquals', routeKey: 'UnknownRoute' },
      })),
    );
    expect(() =>
      validateRewardRouteAndAspectReferences(rewards, catalog.routes, catalog.aspects),
    ).toThrow(CatalogContractError);
  });

  it('rejects a Shop aspect requirement that does not resolve to a declared aspect', () => {
    const rewards = createRewardKernelCatalog(
      replaceShopOption('WorldShop', 'GiftDrop', (option) => ({
        ...option,
        requirement: { kind: 'equippedAspectEquals', aspectKey: 'UnknownAspect' },
      })),
    );
    expect(() =>
      validateRewardRouteAndAspectReferences(rewards, catalog.routes, catalog.aspects),
    ).toThrow(CatalogContractError);
  });
});
