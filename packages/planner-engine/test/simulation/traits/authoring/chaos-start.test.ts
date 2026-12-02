import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';
import {
  normalizeAuthoredChaosTraitOffer,
  type AuthoredChaosTraitOffer,
  type TraitOptionKey,
} from '../../../../src/authored-project/traits/state';
import { chaosStartingOutcome } from '../../../../src/simulation/traits/authoring/chaos-start';
import { traitOfferStartingOutcome } from '../../../../src/simulation/traits/authoring/drafts';
import { createTraitHistoryState } from '../../../../src/simulation/traits/history/fold';
import {
  assessChaosOfferComposition,
  assessChaosPairRarity,
} from '../../../../src/simulation/traits/offers';
import { traitFrontierState } from '../../../support/simulation-state';

const state = traitFrontierState(createTraitHistoryState());
const optionKeys: readonly TraitOptionKey[] = ['option1', 'option2', 'option3'];
const seeds = Array.from({ length: 300 }, (_, index) => `chaos-draw-${index}`);

function start(optionKey: TraitOptionKey, seed?: string) {
  return chaosStartingOutcome(catalog, state, {}, optionKey, seed);
}

function legal(offer: AuthoredChaosTraitOffer): boolean {
  expect(normalizeAuthoredChaosTraitOffer(catalog, offer)).toEqual(offer);
  return (
    assessChaosOfferComposition(catalog, state, offer).legal &&
    assessChaosPairRarity(catalog, state, offer, {}).legal
  );
}

describe('Chaos starting outcomes', () => {
  it('starts unseeded on the first available curse and blessing at their defaults', () => {
    const curse = catalog.chaos.curses.values[0]!;
    const blessing = catalog.chaos.blessings.values[0]!;
    const first = start('option1');
    expect(first).toMatchObject({
      kind: 'chaos',
      curseOptions: Array.from({ length: 3 }, () => ({
        curseKey: curse.key,
        requirementCount: curse.duration.authoringDefault,
      })),
      selectedOptionKey: 'option1',
      blessingKey: blessing.key,
      rarity: 'Common',
    });
    expect(legal(first!)).toBe(true);
    expect(traitOfferStartingOutcome(catalog, 'Chaos', state, {})).toEqual(first);
    expect(start('option1')).toEqual(first);
  });

  it('draws one stable screen per seed, each option with its own pair', () => {
    expect(start('option2', 'chaos-draw-1')).toEqual(start('option2', 'chaos-draw-1'));
    expect(traitOfferStartingOutcome(catalog, 'Chaos', state, {}, 'chaos-draw-1')).toEqual(
      start('option1', 'chaos-draw-1'),
    );
    const screens = new Set<string>();
    for (const seed of seeds.slice(0, 40)) {
      const options = optionKeys.map((optionKey) => start(optionKey, seed)!);
      for (const [index, offer] of options.entries()) {
        expect(offer.selectedOptionKey).toBe(optionKeys[index]);
        expect(offer.curseOptions).toEqual(options[0]!.curseOptions);
        expect(legal(offer)).toBe(true);
      }
      // The native screen removes each option's blessing from the pool.
      expect(new Set(options.map((offer) => offer.blessingKey)).size).toBe(3);
      screens.add(JSON.stringify(options));
    }
    expect(screens.size).toBe(40);
  });

  it('repeats a curse across options only when it stayed in the pool', () => {
    let repeated = 0;
    for (const seed of seeds) {
      const curses = start('option1', seed)!.curseOptions.map((option) => option.curseKey);
      if (new Set(curses).size < 3) repeated += 1;
    }
    // Each later option repeats an earlier curse only after a 30% keep.
    expect(repeated).toBeGreaterThan(0);
    expect(repeated).toBeLessThan(seeds.length / 4);
  });

  it('rolls rarities and values at the game odds', () => {
    const counts = new Map<string, number>();
    const durations = new Set<number>();
    for (const seed of seeds)
      for (const optionKey of optionKeys) {
        const offer = start(optionKey, seed)!;
        const selected = offer.curseOptions[optionKeys.indexOf(optionKey)]!;
        const curse = catalog.chaos.curses.byKey[selected.curseKey]!;
        const blessing = catalog.chaos.blessings.byKey[offer.blessingKey]!;
        durations.add(selected.requirementCount);
        // A fixed blessing and Barren's paired Heroic take no roll.
        if (blessing.fixedRarity !== undefined || curse.semanticTag === 'Barren') continue;
        counts.set(offer.rarity, (counts.get(offer.rarity) ?? 0) + 1);
      }
    // Epic 10%, then Rare 40% of the rest, else Common.
    const common = counts.get('Common') ?? 0;
    const rare = counts.get('Rare') ?? 0;
    const epic = counts.get('Epic') ?? 0;
    expect(common).toBeGreaterThan(rare);
    expect(rare).toBeGreaterThan(epic);
    expect(epic).toBeGreaterThan(0);
    expect(durations.size).toBeGreaterThan(1);
  });
});
