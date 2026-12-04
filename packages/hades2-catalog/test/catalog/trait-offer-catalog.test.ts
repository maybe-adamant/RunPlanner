import { describe, expect, it } from 'vitest';

import { catalog, createCatalog } from '../../src';
import { declarations } from '../../src/declarations';

describe('trait offer-catalog compiler owner', () => {
  it('declares Persephone offer-level bounds and Premium Service as the Perfect aspect upgrade', () => {
    expect(catalog.aspects.byKey.LobImpulseAspect?.traitOfferLevelBonus).toEqual({
      maximumBonus: 5,
      upgradedMaximumBonus: 8,
    });
    expect(
      catalog.traits.values
        .filter((trait) => trait.raisesAspectToPerfect === true)
        .map((trait) => trait.key),
    ).toEqual(['WeaponUpgradeBoon']);
  });

  it.each([
    ['negative maximum', { maximumBonus: -1, upgradedMaximumBonus: 8 }],
    ['widened maximum', { maximumBonus: 5, upgradedMaximumBonus: 9 }],
    ['extra field', { maximumBonus: 5, upgradedMaximumBonus: 8, extra: true }],
  ])('rejects %s Persephone declaration mutations', (_label, effect) => {
    const mutated = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        aspects: declarations.traitCatalog.aspects.map((aspect) =>
          aspect.key === 'LobImpulseAspect' ? { ...aspect, traitOfferLevelBonus: effect } : aspect,
        ),
      },
    };
    expect(() => createCatalog(mutated as never)).toThrow();
  });

  it.each([
    ['a second declarer', 'HephaestusWeaponBoon', true],
    ['a non-true value', 'WeaponUpgradeBoon', false],
  ])('rejects the Perfect aspect upgrade on %s', (_label, traitKey, value) => {
    const mutated = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === traitKey ? { ...trait, raisesAspectToPerfect: value } : trait,
        ),
      },
    };
    expect(() => createCatalog(mutated as never)).toThrow();
  });

  it('declares exactly the offers whose native requirement reads Death Defiance state', () => {
    expect(
      catalog.traits.values
        .filter((trait) => trait.offerDependsOnDeathDefiance === true)
        .map((trait) => trait.key)
        .sort(),
    ).toEqual([
      'DeathDefianceRefillBoon',
      'DeathDefianceRetaliateCurse',
      'EchoDeathDefianceRefill',
      'HadesDeathDefianceDamageBoon',
      'NarcissusH',
    ]);
    for (const traitKey of [
      'FocusLastStandBoon',
      'ChaosLastStandBlessing',
      'TimeStopLastStandBoon',
    ])
      expect(catalog.traits.byKey[traitKey]).not.toHaveProperty('offerDependsOnDeathDefiance');
  });

  it('declares exactly the native UnityTrait inheritors as Infusions', () => {
    expect(
      catalog.traits.values
        .filter((trait) => trait.unityTrait === true)
        .map((trait) => trait.key)
        .sort(),
    ).toEqual([
      'ChaosOmegaDamageBlessing',
      'ElementalBaseDamageBoon',
      'ElementalDamageBoon',
      'ElementalDamageCapBoon',
      'ElementalDamageFloorBoon',
      'ElementalDodgeBoon',
      'ElementalHealthBoon',
      'ElementalOlympianDamageBoon',
      'ElementalRallyBoon',
      'ElementalRarityUpgradeBoon',
      'ElementalUnifiedBoon',
    ]);
  });

  it('rejects a non-true UnityTrait declaration', () => {
    const mutated = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === 'ElementalHealthBoon' ? { ...trait, unityTrait: false } : trait,
        ),
      },
    };
    expect(() => createCatalog(mutated as never)).toThrow();
  });

  it.each([
    ['an empty rarity list', 'Devotion', [], 'must not be empty'],
    ['an unknown rarity', 'Devotion', ['Mythic'], 'must be one of'],
    ['an unknown reward type', 'NotAReward', ['Duo'], 'references an unknown reward type'],
  ])('rejects spawn arguments with %s', (_label, rewardType, blockRarities, message) => {
    const mutated = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        offerSpawnArguments: [{ rewardType, blockRarities }],
      },
    };
    expect(() => createCatalog(mutated as never)).toThrow(message);
  });

  it('rejects a non-true Death Defiance offer dependency', () => {
    const mutated = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        traits: declarations.traitCatalog.traits.map((trait) =>
          trait.key === 'NarcissusH' ? { ...trait, offerDependsOnDeathDefiance: false } : trait,
        ),
      },
    };
    expect(() => createCatalog(mutated as never)).toThrow();
  });

  it('normalizes one closed audited Olympian and Hermes boon-rarity base table', () => {
    expect(catalog.boonRarityBases.olympian).toEqual({
      Rare: 0.1,
      Epic: 0.05,
      Heroic: 0,
      Duo: 0.12,
      Legendary: 0.1,
    });
    expect(catalog.boonRarityBases.hermes).toEqual({
      Rare: 0.06,
      Epic: 0.03,
      Heroic: 0,
      Duo: 0,
      Legendary: 0.01,
    });
    expect(catalog.traitGivers.byKey.Apollo).not.toHaveProperty('boonRarityBase');
    expect(catalog.traitGivers.byKey.Hermes).not.toHaveProperty('boonRarityBase');
    expect(catalog.boonRarityRollOrder).toEqual(['Common', 'Rare', 'Epic', 'Duo', 'Legendary']);
    expect(catalog.traitGivers.byKey.Athena?.boonRarityRollOrder).toEqual([
      'Common',
      'Rare',
      'Epic',
      'Heroic',
    ]);
    expect(catalog.traitGivers.byKey.Artemis?.boonRarityRollOrder).toEqual([
      'Common',
      'Rare',
      'Epic',
    ]);
    expect(catalog.traitGivers.byKey.Dionysus).not.toHaveProperty('boonRarityRollOrder');
    expect(catalog.boonReplacement).toEqual({ chance: 0.1, excludedRouteKeys: ['FreshFile'] });
  });

  it('rejects malformed default and custom boon rarity roll orders', () => {
    expect(() =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          boonRarityRollOrder: ['Rare', 'Epic'],
        },
      } as never),
    ).toThrow(/must begin with Common/);
    expect(() =>
      createCatalog({
        ...declarations,
        traitCatalog: {
          ...declarations.traitCatalog,
          givers: declarations.traitCatalog.givers.map((giver) =>
            giver.key === 'Athena'
              ? { ...giver, boonRarityRollOrder: ['Common', 'Heroic', 'Heroic'] }
              : giver,
          ),
        },
      } as never),
    ).toThrow(/duplicates Heroic/);
  });

  it('rejects an invalid ordinary replacement-roll chance or excluded route', () => {
    const withReplacement = (boonReplacement: {
      readonly chance: number;
      readonly excludedRouteKeys: readonly string[];
    }) =>
      createCatalog({
        ...declarations,
        traitCatalog: { ...declarations.traitCatalog, boonReplacement },
      });
    expect(() => withReplacement({ chance: Number.NaN, excludedRouteKeys: [] })).toThrow(
      /boonReplacement\.chance/,
    );
    expect(() => withReplacement({ chance: 1.1, excludedRouteKeys: [] })).toThrow(
      /boonReplacement\.chance/,
    );
    expect(() => withReplacement({ chance: 0.1, excludedRouteKeys: ['Elsewhere'] })).toThrow(
      /unknown route Elsewhere/,
    );
  });

  it('rejects incomplete, extra, and non-finite provider base declarations', () => {
    const malformed = (boonRarityBases: object) =>
      createCatalog({
        ...declarations,
        traitCatalog: { ...declarations.traitCatalog, boonRarityBases: boonRarityBases as never },
      });
    expect(() =>
      malformed({ olympian: declarations.traitCatalog.boonRarityBases.olympian }),
    ).toThrow(/exactly olympian and hermes/);
    expect(() =>
      malformed({
        ...declarations.traitCatalog.boonRarityBases,
        npc: declarations.traitCatalog.boonRarityBases.hermes,
      }),
    ).toThrow(/exactly olympian and hermes/);
    expect(() =>
      malformed({
        ...declarations.traitCatalog.boonRarityBases,
        hermes: { ...declarations.traitCatalog.boonRarityBases.hermes, Duo: Number.NaN },
      }),
    ).toThrow(/finite number/);
  });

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

  it('declares Echo Boon as the exact source-resolved 13-provider union', () => {
    const variants = traits.echoLastRunBoon.variants.values;
    expect([...new Set(variants.map((variant) => variant.giverKey))]).toEqual([
      'Aphrodite',
      'Apollo',
      'Ares',
      'Demeter',
      'Hephaestus',
      'Hera',
      'Hestia',
      'Poseidon',
      'Zeus',
      'Hermes',
      'Artemis',
      'Athena',
      'Dionysus',
    ]);
    expect(variants).toHaveLength(236);
    expect(
      variants.every((variant) => {
        const trait = traits.traits.byKey[variant.traitKey];
        return trait?.rarityDomain.kind === 'ranked';
      }),
    ).toBe(true);
    expect(traits.echoLastRunBoon.variants.byKey['Hades:CastProjectileBoon']).toBeUndefined();
    expect(traits.echoLastRunBoon.variants.byKey['Aphrodite:SprintEchoBoon']).toEqual({
      key: 'Aphrodite:SprintEchoBoon',
      giverKey: 'Aphrodite',
      traitKey: 'SprintEchoBoon',
      lootHistorySource: 'AphroditeUpgrade',
    });
    expect(traits.echoLastRunBoon.variants.byKey['Zeus:SprintEchoBoon']).toEqual({
      key: 'Zeus:SprintEchoBoon',
      giverKey: 'Zeus',
      traitKey: 'SprintEchoBoon',
      lootHistorySource: 'ZeusUpgrade',
    });
    expect(traits.echoLastRunBoon.variants.byKey['Artemis:SupportingFireBoon']).toEqual(
      expect.not.objectContaining({ lootHistorySource: expect.anything() }),
    );
    expect(
      variants
        .filter(
          (variant) => traits.traits.byKey[variant.traitKey]?.targetedAcquisition !== undefined,
        )
        .map((variant) => variant.key),
    ).toEqual(['Hera:BoonDecayBoon']);
    expect(
      variants
        .filter(
          (variant) =>
            traits.traits.byKey[variant.traitKey]?.selectedDisposition.kind ===
            'advanceCurrentKeepsake',
        )
        .map((variant) => variant.key),
    ).toEqual(['Demeter:KeepsakeLevelBoon', 'Hera:KeepsakeLevelBoon']);
  });

  it('rejects duplicate and rarityless Echo-last-run sources at the catalog boundary', () => {
    const duplicateSource = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        echoLastRunBoon: {
          ...declarations.traitCatalog.echoLastRunBoon,
          sources: [
            ...declarations.traitCatalog.echoLastRunBoon.sources,
            { giverKey: 'Apollo', lootHistorySource: 'ApolloUpgrade' },
          ],
        },
      },
    };
    expect(() => createCatalog(duplicateSource)).toThrow(/distinct participating givers/);

    const raritylessSource = {
      ...declarations,
      traitCatalog: {
        ...declarations.traitCatalog,
        echoLastRunBoon: {
          ...declarations.traitCatalog.echoLastRunBoon,
          sources: [{ giverKey: 'Echo' }],
        },
      },
    };
    expect(() => createCatalog(raritylessSource)).toThrow(
      /Echo cannot participate in Echo's last-run domain/,
    );
  });
});
