import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  anvilResultLauncherPresentation,
  levelResolutionLauncherPresentation,
  traitOfferLauncherPresentation,
} from '@planner/projections/structured-workspace/interactions/launcher-presentation';

function giver(key: string) {
  const declaration = catalog.traitGivers.byKey[key];
  if (declaration === undefined) throw new Error(`${key} giver is missing`);
  return declaration;
}

describe('launcher presentation', () => {
  // The label names the launcher with its value; the chip shows the value alone.
  it('values trait, Hex and Chaos launchers by their chosen outcome', () => {
    expect(traitOfferLauncherPresentation(catalog, giver('Apollo'), null)).toEqual({
      label: 'Edit Trait · Pick trait',
      value: 'Pick',
    });
    expect(
      traitOfferLauncherPresentation(catalog, giver('Apollo'), {
        kind: 'traits',
        giverKey: 'Apollo',
        selectedOptionKey: 'option2',
        options: [
          { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
          { traitKey: 'ApolloWeaponBoon', rarity: 'Rare' },
        ],
      }),
    ).toEqual({
      label: 'Edit Trait · Nova Strike',
      value: 'Nova Strike',
      traitKey: 'ApolloWeaponBoon',
    });
    expect(
      traitOfferLauncherPresentation(catalog, giver('Apollo'), {
        kind: 'fallbackGold',
        giverKey: 'Apollo',
      }),
    ).toMatchObject({ label: 'Edit Trait · Fallback Gold' });
    expect(traitOfferLauncherPresentation(catalog, giver('SpellDrop'), null).label).toBe(
      'Edit Hex · Pick Hex',
    );
    expect(traitOfferLauncherPresentation(catalog, giver('Chaos'), null).label).toBe(
      'Edit Chaos · Pick outcome',
    );
    const chaos = traitOfferLauncherPresentation(catalog, giver('Chaos'), {
      kind: 'chaos',
      giverKey: 'Chaos',
      curseOptions: [
        { curseKey: 'ChaosHealthCurse', requirementCount: 3 },
        { curseKey: 'ChaosNoMoneyCurse', requirementCount: 3 },
        { curseKey: 'ChaosDamageCurse', requirementCount: 3 },
      ],
      selectedOptionKey: 'option2',
      selectedCurseValues: {},
      blessingKey: 'ChaosWeaponBlessing',
      rarity: 'Common',
      blessingValues: { damageBonus: 0.2 },
    });
    const curse = catalog.chaos.curses.byKey.ChaosNoMoneyCurse!.label;
    const blessing = catalog.chaos.blessings.byKey.ChaosWeaponBlessing!.label;
    expect(chaos).toEqual({
      label: `Edit Chaos · ${curse} → ${blessing}`,
      value: `${curse} → ${blessing}`,
      traitKey: 'ChaosNoMoneyCurse',
    });
  });

  it('values a Pom launcher by its target and levels', () => {
    const random = (targetTraitKey: string | null) => ({ kind: 'random', targetTraitKey }) as const;
    expect(levelResolutionLauncherPresentation(catalog, random(null), 1, undefined)).toEqual({
      label: 'Edit Pom · Pick target +1',
      value: 'Pick +1',
      chips: [],
      slotBadge: '+1',
    });
    expect(
      levelResolutionLauncherPresentation(catalog, random('ApolloWeaponBoon'), 2, undefined),
    ).toEqual({
      label: 'Edit Pom · Nova Strike +2',
      value: 'Nova Strike +2',
      traitKey: 'ApolloWeaponBoon',
      chips: [
        {
          key: 'ApolloWeaponBoon',
          label: 'Nova Strike',
          icon: 'ApolloWeaponBoon',
          state: 'picked',
          badge: '+2',
        },
      ],
    });
    expect(
      levelResolutionLauncherPresentation(catalog, random(null), 1, 'noEligibleTraits').label,
    ).toBe('Edit Pom · No eligible traits');
    // A chosen Pom the engine settled as Fallback Gold invites no target pick.
    expect(
      levelResolutionLauncherPresentation(
        catalog,
        { kind: 'choice', offeredTraitKeys: [], selectedTraitKey: null },
        1,
        'fallbackGold',
      ),
    ).toEqual({ label: 'Edit Pom · Fallback Gold', value: 'Fallback Gold' });
  });

  it('values the Anvil launcher by its result', () => {
    expect(anvilResultLauncherPresentation(catalog, null)).toEqual({
      label: 'Edit Anvil · Pick result',
      value: 'Pick',
      chips: [],
    });
    expect(
      anvilResultLauncherPresentation(catalog, {
        kind: 'anvilOfFates',
        removedTraitKey: null,
        addedTraitKeys: ['ApolloWeaponBoon'],
      } as never),
    ).toEqual({
      label: 'Edit Anvil · No removal · adds Nova Strike',
      value: 'No removal · adds Nova Strike',
      chips: [
        { key: 'ApolloWeaponBoon', label: 'Nova Strike', icon: 'ApolloWeaponBoon', state: 'shown' },
      ],
    });
  });
});
