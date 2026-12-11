import { describe, expect, it } from 'vitest';

import { catalog, createCatalog } from '../../src';
import { declarations } from '../../src/declarations';
import { resolveTraitAcquisitionOrdinalEffect } from '@run-planner/engine/catalog-schema';
import type { RawTraitDeclaration } from '../../src/declarations/traits/types';
import type {
  KeepsakeDeclaration,
  TraitSelectedDisposition,
} from '@run-planner/engine/catalog-schema';

type ExecutionDisposition =
  | 'covered actuator'
  | 'native-authoritative/pass-through'
  | 'deferred route'
  | 'intentionally out of execution scope';

const traitDispositionExecution = {
  equip: 'covered actuator',
  upgradeOccupiedBoonSlot: 'native-authoritative/pass-through',
  naturalSelection: 'covered actuator',
  ransom: 'native-authoritative/pass-through',
  steadyGrowth: 'covered actuator',
  directTraitSets: 'covered actuator',
  echo: 'deferred route',
  worldShopRestock: 'intentionally out of execution scope',
  advanceCurrentKeepsake: 'native-authoritative/pass-through',
  circe: 'deferred route',
  producePickups: 'native-authoritative/pass-through',
  seaStar: 'covered actuator',
  noOp: 'covered actuator',
} as const satisfies Readonly<Record<TraitSelectedDisposition['kind'], ExecutionDisposition>>;

const keepsakeEffectExecution = {
  jeweledPom: 'covered actuator',
  experimentalHammer: 'covered actuator',
  callingCard: 'native-authoritative/pass-through',
  timePiece: 'intentionally out of execution scope',
  figLeaf: 'covered actuator',
  gorgonAmulet: 'covered actuator',
  fountainRarity: 'covered actuator',
  crystalFigurine: 'covered actuator',
  concaveStone: 'covered actuator',
  transcendentEmbryo: 'covered actuator',
  olympianRewardPressure: 'native-authoritative/pass-through',
  moonBeam: 'native-authoritative/pass-through',
  discordantBell: 'intentionally out of execution scope',
  lionFang: 'intentionally out of execution scope',
  silkenSash: 'intentionally out of execution scope',
  maxManaGrant: 'intentionally out of execution scope',
  maxHealthCap: 'intentionally out of execution scope',
} as const satisfies Readonly<
  Record<NonNullable<KeepsakeDeclaration['effect']>['kind'], ExecutionDisposition>
>;

const traits = {
  weapons: catalog.weapons,
  aspects: catalog.aspects,
  traits: catalog.traits,
  givers: catalog.traitGivers,
  echoLastRunBoon: catalog.echoLastRunBoon,
  offerContexts: catalog.traitOfferContexts,
  rarityOrder: catalog.traitRarityOrder,
  baseElements: catalog.traitBaseElements,
};

describe('trait dispositions and requirements compiler owner', () => {
  it('classifies every normalized trait disposition and keepsake effect at the execution boundary', () => {
    expect(Object.keys(traitDispositionExecution).sort()).toEqual(
      [...new Set(catalog.traits.values.map((trait) => trait.selectedDisposition.kind))].sort(),
    );
    expect(Object.keys(keepsakeEffectExecution).sort()).toEqual(
      [
        ...new Set(
          catalog.keepsakes.values.flatMap((keepsake) =>
            keepsake.effect === undefined ? [] : [keepsake.effect.kind],
          ),
        ),
      ].sort(),
    );
  });

  it('declares RoomsPerUpgrade max-Magick growth only on Traces of Spirit', () => {
    expect(
      catalog.traits.values
        .filter((trait) => trait.roomsPerUpgradeGrowth !== undefined)
        .map((trait) => [trait.key, trait.roomsPerUpgradeGrowth]),
    ).toEqual([
      ['ManaOverTimeCurse', { interval: 1, maxManaByAcquisitionOrdinal: [5, 7, 10, 20] }],
    ]);
    const growth = catalog.traits.byKey.ManaOverTimeCurse!.roomsPerUpgradeGrowth;
    expect(
      [1, 2, 3, 4].map(
        (ordinal) =>
          resolveTraitAcquisitionOrdinalEffect({ kind: 'equip' }, ordinal, growth)
            .roomsPerUpgradeMaxMana,
      ),
    ).toEqual([5, 7, 10, 20]);
    const amounts = [5, 7, 10, 20];
    const withGrowth = (key: string, growth: unknown) =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          traits: declarations.traitCatalog.traits.map((trait) =>
            trait.key === key
              ? ({ ...trait, roomsPerUpgradeGrowth: growth } as RawTraitDeclaration)
              : trait,
          ),
        },
      });
    expect(() =>
      withGrowth('ZeusWeaponBoon', { interval: 1, maxManaByAcquisitionOrdinal: amounts }),
    ).toThrow('is declared only for rarityless traits');
    expect(() =>
      withGrowth('ManaOverTimeCurse', { interval: 0, maxManaByAcquisitionOrdinal: amounts }),
    ).toThrow('roomsPerUpgradeGrowth.interval');
    expect(() =>
      withGrowth('ManaOverTimeCurse', {
        interval: 1,
        maxManaByAcquisitionOrdinal: amounts,
        maxHealthPerProc: 1,
      }),
    ).toThrow('requires only interval and maxManaByAcquisitionOrdinal');
    expect(() =>
      withGrowth('ManaOverTimeCurse', { interval: 1, maxManaByAcquisitionOrdinal: [5, 7, 10] }),
    ).toThrow('must declare four acquisition ordinals');
  });

  it("declares the reroll drop's amounts only on Fates' Trimmings' RerollDrop pickup", () => {
    expect(
      catalog.traits.values.flatMap((trait) =>
        trait.selectedDisposition?.kind !== 'producePickups'
          ? []
          : trait.selectedDisposition.pickups
              .filter((pickup) => pickup.rerollsByAcquisitionOrdinal !== undefined)
              .map((pickup) => [trait.key, pickup.key, pickup.rerollsByAcquisitionOrdinal]),
      ),
    ).toEqual([['NarcissusF', 'reroll', [2, 2, 3, 5]]]);
    expect(catalog.rewards.acquisitions.byKey.RerollDrop).toMatchObject({
      kind: 'consumable',
      rerollGrant: 1,
      canDuplicate: true,
    });
    const withPickup = (pickup: Record<string, unknown>) =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          traits: declarations.traitCatalog.traits.map((trait) =>
            trait.key === 'NarcissusF'
              ? ({
                  ...trait,
                  selectedDisposition: {
                    kind: 'producePickups',
                    producerLifecycleKey: 'NarcissusPickup',
                    pickups: [pickup],
                  },
                } as unknown as RawTraitDeclaration)
              : trait,
          ),
        },
      });
    expect(() =>
      withPickup({
        key: 'reroll',
        rewardType: 'Currency',
        rerollsByAcquisitionOrdinal: [2, 2, 3, 5],
      }),
    ).toThrow('must give a RerollDrop pickup four ordinal amounts');
    expect(() =>
      withPickup({
        key: 'reroll',
        rewardType: 'RerollDrop',
        rerollsByAcquisitionOrdinal: [2, 2, 3],
      }),
    ).toThrow('must give a RerollDrop pickup four ordinal amounts');
    expect(() =>
      withPickup({
        key: 'reroll',
        rewardType: 'RerollDrop',
        rerollsByAcquisitionOrdinal: [2, 0, 3, 5],
      }),
    ).toThrow('rerollsByAcquisitionOrdinal[1]');
  });

  it('declares lasting trait armor by rarity, Pom level and Dream acquisition ordinal', () => {
    const byOrdinal = (amounts: readonly number[]) => ({
      kind: 'byAcquisitionOrdinal',
      byAcquisitionOrdinal: amounts,
    });
    const robe = (amount: number) => ({
      source: 'Robe',
      amount: byOrdinal([amount, amount, amount, amount]),
    });
    const rarity = (base: number) => ({
      Common: base,
      Rare: base * 1.5,
      Epic: base * 2,
      Heroic: base * 2.5,
    });
    expect(
      Object.fromEntries(
        catalog.traits.values
          .filter((trait) => trait.armor !== undefined)
          .map((trait) => [trait.key, trait.armor]),
      ),
    ).toEqual({
      HeavyArmorBoon: {
        source: 'Tradeoff',
        amount: { kind: 'byRarity', byRarity: rarity(50), levelBonuses: [] },
      },
      ArmorBoon: {
        source: 'Renewable',
        amount: { kind: 'byRarity', byRarity: rarity(10), levelBonuses: [5, 3, 2, 2] },
      },
      AgilityCostume: robe(30),
      ManaCostume: robe(40),
      VitalityCostume: robe(50),
      HighArmorCostume: { source: 'Robe', amount: byOrdinal([60, 80, 100, 140]) },
      CastDamageCostume: robe(20),
      IncomeCostume: robe(10),
      SpellCostume: robe(55),
      EscalatingCostume: robe(5),
      BreakInvincibleArmorBoon: { source: 'Icarus', amount: byOrdinal([100, 100, 100, 140]) },
      BreakExplosiveArmorBoon: { source: 'Icarus', amount: byOrdinal([50, 50, 50, 50]) },
    });
    expect(
      [1, 2, 3, 4].map(
        (ordinal) =>
          resolveTraitAcquisitionOrdinalEffect(
            { kind: 'equip' },
            ordinal,
            undefined,
            catalog.traits.byKey.HighArmorCostume!.armor,
          ).armor,
      ),
    ).toEqual([60, 80, 100, 140]);
    const withArmor = (key: string, armor: unknown) =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          traits: declarations.traitCatalog.traits.map((trait) =>
            trait.key === key ? ({ ...trait, armor } as RawTraitDeclaration) : trait,
          ),
        },
      });
    expect(() => withArmor('ArmorBoon', { source: 'Renewable', amount: 10 })).toThrow(
      'a ranked trait must scale by rarity',
    );
    expect(() =>
      withArmor('ArmorBoon', {
        source: 'Renewable',
        amount: {
          baseValue: 10,
          rarityMultipliers: { Common: 1, Rare: 1.55, Epic: 2, Heroic: 2.5 },
        },
      }),
    ).toThrow('must scale to an integer');
    expect(() => withArmor('HighArmorCostume', { source: 'Robe', amount: [60, 80, 100] })).toThrow(
      'must declare four acquisition ordinals',
    );
    expect(() =>
      withArmor('HighArmorCostume', { source: 'Robe', amount: 60, levelBonuses: [1] }),
    ).toThrow('is declared only for ranked traits');
  });

  it('declares exactly the traits the game removes in combat', () => {
    // Heavy Metal and Trusty Shield are `Invincible`: their broken armor leaves them held.
    expect(
      Object.fromEntries(
        catalog.traits.values
          .filter((trait) => trait.combatRemoval !== undefined)
          .map((trait) => [trait.key, trait.combatRemoval]),
      ),
    ).toEqual({
      AgilityCostume: 'armorBreak',
      ManaCostume: 'armorBreak',
      VitalityCostume: 'armorBreak',
      HighArmorCostume: 'armorBreak',
      CastDamageCostume: 'armorBreak',
      IncomeCostume: 'armorBreak',
      SpellCostume: 'armorBreak',
      EscalatingCostume: 'armorBreak',
      BreakInvincibleArmorBoon: 'armorBreak',
      BreakExplosiveArmorBoon: 'armorBreak',
      DiminishingDodgeBoon: 'dodgeDecay',
    });
    const withRemoval = (key: string, combatRemoval: unknown) =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          traits: declarations.traitCatalog.traits.map((trait) =>
            trait.key === key ? ({ ...trait, combatRemoval } as RawTraitDeclaration) : trait,
          ),
        },
      });
    expect(() => withRemoval('ZeusWeaponBoon', 'armorBreak')).toThrow(
      'armorBreak requires declared armor',
    );
    expect(() => withRemoval('HeavyArmorBoon', 'decay')).toThrow(
      'must be armorBreak or dodgeDecay',
    );
  });

  it('declares the Worry Free acquisition max-health roll per rarity', () => {
    expect(
      catalog.traits.values
        .filter((trait) => trait.acquisitionMaxHealthRoll !== undefined)
        .map((trait) => [trait.key, trait.acquisitionMaxHealthRoll]),
    ).toEqual([
      [
        'HiddenMaxHealthBoon',
        { minimumByRarity: { Common: 50, Rare: 70, Epic: 90, Heroic: 110 }, width: 30 },
      ],
    ]);
    const multipliers = { Common: 1, Rare: 1.4, Epic: 1.8, Heroic: 2.2 };
    const withRoll = (key: string, roll: unknown) =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          traits: declarations.traitCatalog.traits.map((trait) =>
            trait.key === key
              ? ({ ...trait, acquisitionMaxHealthRoll: roll } as RawTraitDeclaration)
              : trait,
          ),
        },
      });
    const bound = (baseValue: number, rarityMultipliers: object = multipliers) => ({
      baseValue,
      rarityMultipliers,
    });
    expect(() =>
      withRoll('HiddenMaxHealthBoon', { minimum: bound(50), maximum: bound(45) }),
    ).toThrow('minimum must not exceed maximum');
    expect(() =>
      withRoll('HiddenMaxHealthBoon', {
        minimum: bound(50),
        maximum: bound(80),
      }),
    ).toThrow('every rarity must span the same roll width');
    expect(() =>
      withRoll('HiddenMaxHealthBoon', {
        minimum: bound(50, { ...multipliers, Rare: 1.33 }),
        maximum: bound(80),
      }),
    ).toThrow('must scale to an integer');
    expect(() =>
      withRoll('HiddenMaxHealthBoon', {
        minimum: bound(50, { Common: 1, Rare: 1.4, Epic: 1.8 }),
        maximum: bound(80),
      }),
    ).toThrow('must scale exactly the equipped rarities');
    expect(() =>
      withRoll('InfernalContractBoon', { minimum: bound(50), maximum: bound(80) }),
    ).toThrow('acquisitionMaxHealthRoll');
  });

  it('declares Infernal Contract as rarityless and Travel Deal as one exact ranked restock', () => {
    expect(traits.traits.byKey.InfernalContractBoon).toMatchObject({
      rarityDomain: { kind: 'none' },
      blockStacking: true,
      blockInRunRarify: true,
      excludeFromRarityCount: true,
    });
    expect(traits.traits.byKey.RestockBoon?.selectedDisposition).toEqual({
      kind: 'worldShopRestock',
      refillCount: 1,
      discountByRarity: { Common: 0.05, Rare: 0.1, Epic: 0.15, Heroic: 0.2 },
    });
  });

  it('compiler-closes Ingenious Strike and Flourish to their fixed slot upgrades', () => {
    expect(catalog.traits.byKey.FocusAttackDamageTrait?.selectedDisposition).toEqual({
      kind: 'upgradeOccupiedBoonSlot',
      slot: 'Melee',
      levelCountByAcquisitionOrdinal: [3, 3, 3, 5],
    });
    expect(catalog.traits.byKey.FocusSpecialDamageTrait?.selectedDisposition).toEqual({
      kind: 'upgradeOccupiedBoonSlot',
      slot: 'Secondary',
      levelCountByAcquisitionOrdinal: [3, 3, 3, 5],
    });
  });

  it('declares Supply Chain as a repeating two-Pom producer with acquired ordinal intervals', () => {
    expect(catalog.traits.byKey.SupplyDropBoon?.selectedDisposition).toEqual({
      kind: 'producePickups',
      producerLifecycleKey: 'GeneratedTraitPickup',
      pickups: [
        { key: 'pom1', rewardType: 'StoreRewardRandomStack' },
        { key: 'pom2', rewardType: 'StoreRewardRandomStack' },
      ],
      clock: { kind: 'qualifyingEncounterEndEffects', intervalByAcquisitionOrdinal: [7, 7, 7, 3] },
    });
  });

  it('declares Circe selection counts for every acquisition ordinal', () => {
    const counts = (traitKey: string) => {
      const disposition = catalog.traits.byKey[traitKey]?.selectedDisposition;
      if (disposition?.kind !== 'circe')
        throw new Error(`missing Circe disposition for ${traitKey}`);
      return ([1, 2, 3, 4] as const).map(
        (ordinal) => resolveTraitAcquisitionOrdinalEffect(disposition, ordinal).circeSelectionCount,
      );
    };
    expect(counts('RandomArcanaTrait')).toEqual([1, 1, 2, 3]);
    expect(counts('RemoveShrineTrait')).toEqual([1, 1, 2, 3]);
    expect(counts('ArcanaRarityTrait')).toEqual([2, 2, 3, 5]);
  });

  it('declares Latest Model ordinal counts without changing Bridal Glow targeting', () => {
    expect(catalog.traits.byKey.UpgradeHammerBoon?.targetedAcquisition).toEqual({
      kind: 'upgradeHammerToRank2',
      target: 'upgradableHammer',
      targetCountByAcquisitionOrdinal: [1, 1, 1, 2],
    });
    expect(catalog.traits.byKey.BoonDecayBoon?.targetedAcquisition).toEqual({
      kind: 'promoteGodTraitToHeroic',
      target: 'superchargeableGodTrait',
    });
  });

  it('compiler-closes All Together to the exact immutable four-pair direct-grant matrix', () => {
    const expected = {
      kind: 'directTraitSets',
      sets: [
        {
          key: 'earth',
          traitKeys: ['ElementalDamageBoon', 'ElementalOlympianDamageBoon'],
        },
        {
          key: 'fire',
          traitKeys: ['ElementalBaseDamageBoon', 'ElementalRallyBoon'],
        },
        {
          key: 'air',
          traitKeys: ['ElementalDamageFloorBoon', 'ElementalDodgeBoon'],
        },
        {
          key: 'water',
          traitKeys: ['ElementalHealthBoon', 'ElementalDamageCapBoon'],
        },
      ],
    } as const;
    const disposition = catalog.traits.byKey.AllElementalBoon?.selectedDisposition;
    expect(disposition).toEqual(expected);
    expect(Object.isFrozen(disposition)).toBe(true);
    if (disposition?.kind !== 'directTraitSets') throw new Error('missing All Together descriptor');
    expect(Object.isFrozen(disposition.sets)).toBe(true);
    expect(
      disposition.sets.every((set) => Object.isFrozen(set) && Object.isFrozen(set.traitKeys)),
    ).toBe(true);

    expect(() =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          traits: declarations.traitCatalog.traits.map((trait) =>
            trait.key === 'AllElementalBoon'
              ? ({
                  ...trait,
                  selectedDisposition: {
                    ...expected,
                    sets: [expected.sets[0], expected.sets[2], expected.sets[1], expected.sets[3]],
                  },
                } as RawTraitDeclaration)
              : trait,
          ),
        },
      }),
    ).toThrow(/must declare earth, fire, air, and water in source order/);
  });

  it('compiler-closes Gold Gold Gold to excluding exactly SpellDrop', () => {
    expect(() =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          traits: declarations.traitCatalog.traits.map((trait) =>
            trait.key === 'EchoDoubleShop'
              ? ({
                  ...trait,
                  selectedDisposition: { kind: 'echo', effect: 'doubleShop' },
                } as RawTraitDeclaration)
              : trait,
          ),
        },
      }),
    ).toThrow(/requires kind, effect, and excludedRewardTypes/);

    const mutatedExcludedTypes = [['GiftDrop'], ['SpellDrop', 'GiftDrop']] as const;
    for (const excludedRewardTypes of mutatedExcludedTypes) {
      expect(() =>
        createCatalog({
          ...declarations,
          traitCatalog: {
            ...declarations.traitCatalog,
            traits: declarations.traitCatalog.traits.map((trait) =>
              trait.key === 'EchoDoubleShop'
                ? ({
                    ...trait,
                    selectedDisposition: {
                      kind: 'echo',
                      effect: 'doubleShop',
                      excludedRewardTypes,
                    },
                  } as RawTraitDeclaration)
                : trait,
            ),
          },
        }),
      ).toThrow(/must equal \[SpellDrop\]/);
    }
  });

  it('rejects an Echo room decay without four positive acquisition-ordinal start fractions', () => {
    const malformed = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === 'DiminishingHealthAndManaBoon'
            ? ({
                ...trait,
                selectedDisposition: {
                  kind: 'echo',
                  effect: 'roomDecay',
                  startFractionByAcquisitionOrdinal: [0.6, 0.6, 0.6],
                  decay: 0.05,
                },
              } as unknown as RawTraitDeclaration)
            : trait,
        ),
      },
    };
    expect(() => createCatalog(malformed)).toThrow(/four positive acquisition-ordinal fractions/);
  });

  it('rejects an unknown Echo disposition effect at the raw declaration boundary', () => {
    const malformed = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === 'EchoDoubleLevelBoon'
            ? {
                ...trait,
                selectedDisposition: { kind: 'echo', effect: 'unexpected' } as never,
              }
            : trait,
        ),
      },
    };
    expect(() => createCatalog(malformed)).toThrow(
      /selectedDisposition.effect.*numericNoOp.*survive.*doubleLevel/,
    );
  });

  it('declares the complete equipped Narcissus disposition table', () => {
    const table = Object.fromEntries(
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((suffix) => {
        const trait = catalog.traits.byKey[`Narcissus${suffix}`];
        if (trait === undefined) throw new Error(`missing Narcissus${suffix}`);
        return [suffix, trait.selectedDisposition];
      }),
    );
    expect(table).toEqual({
      A: expect.objectContaining({
        kind: 'producePickups',
        pickups: expect.arrayContaining([{ key: 'pom', rewardType: 'StoreRewardRandomStack' }]),
      }),
      B: expect.objectContaining({
        kind: 'producePickups',
        pickups: expect.arrayContaining([{ key: 'ashes', rewardType: 'MetaCardPointsCommonDrop' }]),
      }),
      C: expect.objectContaining({
        kind: 'producePickups',
        pickups: expect.arrayContaining([
          {
            key: 'currency',
            rewardType: 'Currency',
            goldByAcquisitionOrdinal: [100, 100, 150, 250],
          },
        ]),
      }),
      D: expect.objectContaining({
        kind: 'producePickups',
        pickups: expect.arrayContaining([
          { key: 'psyche', rewardType: 'MemPointsCommonDrop' },
          { key: 'maxMana', rewardType: 'MaxManaDrop' },
        ]),
      }),
      E: expect.objectContaining({
        kind: 'producePickups',
        pickups: expect.arrayContaining([
          { key: 'bones', rewardType: 'MetaCurrencyDrop' },
          { key: 'maxHealth', rewardType: 'MaxHealthDrop' },
        ]),
      }),
      F: expect.objectContaining({
        kind: 'producePickups',
        pickups: [
          { key: 'reroll', rewardType: 'RerollDrop', rerollsByAcquisitionOrdinal: [2, 2, 3, 5] },
        ],
      }),
      G: expect.objectContaining({
        kind: 'producePickups',
        pickups: expect.arrayContaining([
          { key: 'elementalBoost1', rewardType: 'ElementalBoost' },
          { key: 'elementalBoost2', rewardType: 'ElementalBoost' },
        ]),
      }),
      H: expect.objectContaining({
        kind: 'producePickups',
        pickups: expect.arrayContaining([{ key: 'lastStand', rewardType: 'LastStandDrop' }]),
      }),
      I: expect.objectContaining({
        kind: 'producePickups',
        pickups: expect.arrayContaining([{ key: 'mysteryBoon', rewardType: 'BlindBoxLoot' }]),
      }),
    });
    const keysAt = (traitKey: string, ordinal: number) => {
      const disposition = catalog.traits.byKey[traitKey]?.selectedDisposition;
      if (disposition?.kind !== 'producePickups') throw new Error(`missing ${traitKey} pickups`);
      return resolveTraitAcquisitionOrdinalEffect(disposition, ordinal).pickups.map(
        (pickup) => pickup.key,
      );
    };
    expect(keysAt('NarcissusA', 1)).toEqual(['pom']);
    expect(keysAt('NarcissusA', 4)).toEqual(['pom', 'pom2', 'pom3', 'pom4']);
    const count = (traitKey: string, prefix: string) =>
      ([1, 2, 3, 4] as const).map(
        (ordinal) => keysAt(traitKey, ordinal).filter((key) => key.startsWith(prefix)).length,
      );
    expect(count('NarcissusA', 'pom')).toEqual([1, 1, 2, 4]);
    expect(count('NarcissusD', 'maxMana')).toEqual([1, 1, 2, 4]);
    expect(count('NarcissusE', 'maxHealth')).toEqual([1, 1, 2, 4]);
    expect(count('NarcissusG', 'elementalBoost')).toEqual([2, 2, 3, 4]);
    expect(count('NarcissusH', 'lastStand')).toEqual([1, 1, 2, 3]);
    expect(count('NarcissusI', 'mysteryBoon')).toEqual([1, 1, 1, 1]);
    expect(keysAt('NarcissusG', 3)).toEqual([
      'elementalBoost1',
      'elementalBoost2',
      'elementalBoost3',
    ]);
    expect(keysAt('NarcissusH', 4)).toEqual(['lastStand', 'lastStand2', 'lastStand3']);
  });

  it('declares Quick Buck and Buried Treasure as exact generated-pickup traits', () => {
    expect(catalog.traits.byKey.MoneyMultiplierBoon?.selectedDisposition).toEqual({
      kind: 'producePickups',
      producerLifecycleKey: 'GeneratedTraitPickup',
      dreamRewardRoomRequired: true,
      pickups: [{ key: 'quickBuckGold', rewardType: 'RoomMoneyDrop' }],
    });
    expect(catalog.traits.byKey.RoomRewardBonusBoon?.selectedDisposition).toEqual({
      kind: 'producePickups',
      producerLifecycleKey: 'GeneratedTraitPickup',
      dreamRewardRoomRequired: true,
      pickups: [
        { key: 'smallGold', rewardType: 'RoomMoneySmallDrop' },
        { key: 'tinyGold1', rewardType: 'RoomMoneyTinyDrop' },
        { key: 'tinyGold2', rewardType: 'RoomMoneyTinyDrop' },
        { key: 'minorHeal1', rewardType: 'HealDropMinor' },
        { key: 'minorHeal2', rewardType: 'HealDropMinor' },
        { key: 'bones', rewardType: 'MetaCurrencyDrop', excludeStorySource: true },
      ],
    });
  });

  it('declares Dream reward room requiredness only on unclocked object drops', () => {
    expect(
      catalog.traits.values
        .filter(
          (trait) =>
            trait.selectedDisposition.kind === 'producePickups' &&
            trait.selectedDisposition.dreamRewardRoomRequired === true,
        )
        .map((trait) => trait.key),
    ).toEqual(['RoomRewardBonusBoon', 'MoneyMultiplierBoon']);
    const withDisposition = (traitKey: string, disposition: Record<string, unknown>) =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          traits: declarations.traitCatalog.traits.map((trait) =>
            trait.key === traitKey
              ? ({ ...trait, selectedDisposition: disposition } as unknown as RawTraitDeclaration)
              : trait,
          ),
        },
      });
    const supplyChain = catalog.traits.byKey.SupplyDropBoon!.selectedDisposition;
    expect(() =>
      withDisposition('SupplyDropBoon', { ...supplyChain, dreamRewardRoomRequired: true }),
    ).toThrow('is declared only for unclocked object pickups');
    expect(() =>
      withDisposition('NarcissusC', {
        kind: 'producePickups',
        producerLifecycleKey: 'NarcissusPickup',
        dreamRewardRoomRequired: true,
        pickups: [
          { key: 'currency', rewardType: 'Currency', goldByAcquisitionOrdinal: [1, 1, 1, 1] },
        ],
      }),
    ).toThrow('is declared only for unclocked object pickups');
    expect(() =>
      withDisposition('MoneyMultiplierBoon', {
        kind: 'producePickups',
        producerLifecycleKey: 'GeneratedTraitPickup',
        dreamRewardRoomRequired: false,
        pickups: [{ key: 'quickBuckGold', rewardType: 'RoomMoneyDrop' }],
      }),
    ).toThrow('must be true when declared');
  });

  it('owns Cherished Heirloom as the sole exact rank-one keepsake advance disposition', () => {
    expect(catalog.traits.byKey.KeepsakeLevelBoon?.selectedDisposition).toEqual({
      kind: 'advanceCurrentKeepsake',
      rankBonus: 1,
    });
    expect(
      catalog.traits.values.filter(
        (trait) => trait.selectedDisposition.kind === 'advanceCurrentKeepsake',
      ),
    ).toHaveLength(1);
  });

  it.each([
    ['missing', undefined],
    ['wrong rank', { kind: 'advanceCurrentKeepsake', rankBonus: 2 }],
    ['wrong kind', { kind: 'noOp' }],
  ] as const)('rejects a %s Cherished keepsake advance declaration', (_label, disposition) => {
    const malformed = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === 'KeepsakeLevelBoon'
            ? { ...trait, selectedDisposition: disposition as never }
            : trait,
        ),
      },
    };
    expect(() => createCatalog(malformed)).toThrow(/KeepsakeLevelBoon|rankBonus 1/);
  });

  it('rejects the Cherished disposition on any other trait', () => {
    const malformed = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === 'ApolloWeaponBoon'
            ? {
                ...trait,
                selectedDisposition: { kind: 'advanceCurrentKeepsake', rankBonus: 1 } as never,
              }
            : trait,
        ),
      },
    };
    expect(() => createCatalog(malformed)).toThrow(/reserved for KeepsakeLevelBoon/);
  });

  it.each([
    [
      'unknown pickup lifecycle',
      { producerLifecycleKey: 'MissingLifecycle' },
      /unknown producer lifecycle/,
    ],
    [
      'unknown pickup reward',
      { pickups: [{ key: 'pom', rewardType: 'MissingReward' }] },
      /unknown reward type/,
    ],
    [
      'lifecycle reward mismatch',
      { producerLifecycleKey: 'RoomReward' },
      /not supported by producer lifecycle/,
    ],
  ] as const)('rejects Narcissus pickup declaration with %s', (_name, patch, message) => {
    const malformed = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === 'NarcissusA'
            ? { ...trait, selectedDisposition: { ...trait.selectedDisposition, ...patch } as never }
            : trait,
        ),
      },
    };
    expect(() => createCatalog(malformed)).toThrow(message);
  });
});
