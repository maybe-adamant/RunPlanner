import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';
import type { AuthoredTraitOffer } from '../../../../src/authored-project/traits/state';
import { traitOfferStartingOutcome } from '../../../../src/simulation/traits/authoring/drafts';
import type { ResolvedTraitOfferSource } from '../../../../src/simulation/traits/offer-domain';
import {
  createTraitHistoryState,
  foldTraitHistoryEvents,
} from '../../../../src/simulation/traits/history/fold';
import type { TraitOfferEvent } from '../../../../src/simulation/traits/history/model';
import { evaluateReachedTraitOffer } from '../../../../src/simulation/traits/offers';
import { traitFrontierState } from '../../../support/simulation-state';

const owner = { kind: 'project' } as const;
const state = traitFrontierState(createTraitHistoryState());
const seeds = Array.from({ length: 40 }, (_, index) => `offer-draw-${index}`);

function start(giverKey: string, seed?: string, source: ResolvedTraitOfferSource = {}) {
  return traitOfferStartingOutcome(catalog, giverKey, state, source, seed);
}

function screen(offer: AuthoredTraitOffer | undefined): string {
  if (offer?.kind !== 'traits') return String(offer?.kind);
  return offer.options.map((option) => `${option.traitKey}:${option.rarity ?? '-'}`).join(',');
}

/** The reached offer raises no row, composition, generation or selection finding. */
function supported(offer: AuthoredTraitOffer, source: ResolvedTraitOfferSource) {
  const evaluation = evaluateReachedTraitOffer(catalog, owner, 'source', offer, state, source, 1);
  return (
    evaluation.assessments.every((assessment) => assessment.legal) &&
    evaluation.composition.legal &&
    (evaluation.generation?.legal ?? true) &&
    evaluation.targetedAcquisition.legal
  );
}

const givers: readonly (readonly [string, string, ResolvedTraitOfferSource])[] = [
  ['an Olympian', 'Zeus', {}],
  ['Hermes', 'Hermes', {}],
  ['a Hammer', 'WeaponUpgrade', {}],
  ['Selene', 'SpellDrop', {}],
  ['an NPC', 'Arachne', {}],
  ['a fixed NPC giver', 'Icarus', {}],
  ['a Devotion offer', 'Aphrodite', { devotionNoDuo: true, blockRarities: ['Duo'] }],
  ['a forced-Common offer', 'Apollo', { freshRarityOverride: 'Common' }],
];

describe('seeded starting outcomes', () => {
  it('keeps the unseeded start on the first supported terminal', () => {
    expect(
      Object.fromEntries(
        givers.map(([, key, source]) => [key, screen(start(key, undefined, source))]),
      ),
    ).toEqual({
      Zeus: 'ZeusWeaponBoon:Common,ZeusSpecialBoon:Common,ZeusCastBoon:Common',
      Hermes: 'HermesWeaponBoon:Common,HermesSpecialBoon:Common,HermesCastDiscountBoon:Common',
      WeaponUpgrade: 'StaffDoubleAttackTrait:-,StaffLongAttackTrait:-,StaffDashAttackTrait:-',
      SpellDrop: 'SpellPolymorphTrait:-,SpellMeteorTrait:-,SpellTransformTrait:-',
      Arachne: 'AgilityCostume:-,ManaCostume:-,VitalityCostume:-',
      Icarus: 'OmegaExplodeBoon:-,CastHazardBoon:-,BreakInvincibleArmorBoon:-',
      Aphrodite: 'AphroditeWeaponBoon:Common,AphroditeSpecialBoon:Common,AphroditeCastBoon:Common',
      Apollo: 'ApolloWeaponBoon:Common,ApolloSpecialBoon:Common,ApolloCastBoon:Common',
    });
  });

  it('draws the same screen for the same seed and different screens across seeds', () => {
    expect(start('Zeus', 'offer-draw-1')).toEqual(start('Zeus', 'offer-draw-1'));
    const screens = new Set(seeds.map((seed) => screen(start('Zeus', seed))));
    expect(screens.size).toBeGreaterThan(10);
  });

  it.each(givers)('draws only supported screens for %s', (_, giverKey, source) => {
    const draws = seeds.map((seed) => start(giverKey, seed, source));
    for (const draw of draws) {
      expect(draw).toBeDefined();
      expect(supported(draw!, source)).toBe(true);
    }
    expect(new Set(draws.map(screen)).size).toBeGreaterThan(1);
  });

  it('rolls rarities at the game odds: Common dominates and rarer tiers appear', () => {
    const counts = new Map<string, number>();
    for (let index = 0; index < 200; index += 1) {
      const draw = start('Apollo', `rarity-${index}`);
      if (draw?.kind !== 'traits') continue;
      for (const option of draw.options)
        counts.set(option.rarity ?? '-', (counts.get(option.rarity ?? '-') ?? 0) + 1);
    }
    const common = counts.get('Common') ?? 0;
    const rarer = [...counts].filter(([rarity]) => rarity !== 'Common');
    expect(rarer.length).toBeGreaterThan(0);
    expect(rarer.every(([, count]) => count < common)).toBe(true);
  });

  it('inserts a linked-priority seed at its declared chance', () => {
    // The source-probed guaranteed-Duo state: ordinary fill draws only Duos, so
    // Nova Flourish (BlindChanceBoon) shows only through its linked insertion.
    const owned = [
      ['Apollo', 'ApolloWeaponBoon'],
      ['Apollo', 'ApolloCastBoon'],
      ['Poseidon', 'PoseidonSprintBoon'],
      ['Hera', 'HeraManaBoon'],
    ] as const;
    const pressured = traitFrontierState(
      foldTraitHistoryEvents(
        catalog,
        owned.map(([giverKey, traitKey], sequence) => ({
          kind: 'traitOffer',
          owner,
          acquisitionRole: 'source',
          sequence,
          giverKey,
          options: [{ traitKey, rarity: 'Common' }] as TraitOfferEvent['options'],
          selectedOptionKey: 'option1',
          acquisitionPoint: 'roomRewardPickup',
        })),
      ),
    );
    const source: ResolvedTraitOfferSource = {
      boonRarityFacts: {
        providerBase: catalog.boonRarityBases.olympian,
        rollOrder: catalog.boonRarityRollOrder,
        contributions: [
          { additive: { Duo: 0.12 } },
          ...Array.from({ length: 8 }, () => ({
            additive: { Rare: 1, Epic: 0.25, Duo: 0.1, Legendary: 0.1 },
          })),
        ],
      },
    };
    expect(catalog.traits.byKey.BlindChanceBoon!.linkedPriorityChance).toBe(0.25);
    const draws = 400;
    let inserted = 0;
    for (let index = 0; index < draws; index += 1) {
      const draw = traitOfferStartingOutcome(
        catalog,
        'Apollo',
        pressured,
        source,
        `linked-${index}`,
      );
      if (draw?.kind === 'traits' && draw.options.some((o) => o.traitKey === 'BlindChanceBoon'))
        inserted += 1;
    }
    expect(inserted / draws).toBeGreaterThan(0.15);
    expect(inserted / draws).toBeLessThan(0.35);
  });

  it('keeps forced Common and Devotion odds in every draw', () => {
    for (const seed of seeds) {
      const common = start('Apollo', seed, { freshRarityOverride: 'Common' });
      if (common?.kind === 'traits')
        expect(common.options.every((option) => option.rarity === 'Common')).toBe(true);
      const devotion = start('Aphrodite', seed, { devotionNoDuo: true, blockRarities: ['Duo'] });
      if (devotion?.kind === 'traits')
        expect(devotion.options.some((option) => option.rarity === 'Duo')).toBe(false);
    }
  });
});
