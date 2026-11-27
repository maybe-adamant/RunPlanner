import { describe, expect, it } from 'vitest';

import { STYGIAN_WELL_SHOP_PROFILE_KEY, encounterNpcKey } from '@run-planner/engine/catalog-schema';
import { catalog, createCatalog } from '@run-planner/hades2-catalog';

import { declarations } from '../../src/declarations';

describe('short names', () => {
  it('shortens the names a compact line cannot hold and keeps the rest', () => {
    const rewardTypes = catalog.rewards.rewardTypes.byKey;
    expect(rewardTypes.StackUpgrade).toMatchObject({ label: 'Pom of Power', shortLabel: 'Pom' });
    expect(rewardTypes.SpellDrop).toMatchObject({ label: "Selene's Gift", shortLabel: 'Hex' });
    expect(rewardTypes.ZeusUpgrade?.shortLabel).toBeUndefined();
    expect(catalog.traits.byKey.HealthRewardBonusBoon?.shortLabel).toBe('Affirmation');
    expect(catalog.keepsakes.byKey.RandomBlessingKeepsake?.shortLabel).toBe('Embryo');
    expect(catalog.roomObjects.byKey.stygianWell).toMatchObject({
      label: 'Stygian Well',
      shortLabel: 'Well',
    });
    expect(catalog.challengeSwitches.kinds.byKey.perfectClear?.label).toBe('Unseen Sigil');
  });

  it('fits every name the room guide can show in its 24-character line', () => {
    const shown = (named: { readonly label: string; readonly shortLabel?: string }) =>
      named.shortLabel ?? named.label;
    const wellItems = catalog.rewards.shops.byKey[
      STYGIAN_WELL_SHOP_PROFILE_KEY
    ]!.groups.values.flatMap((group) => group.options.values);
    const names = [
      ...catalog.rewards.rewardTypes.values,
      ...catalog.requiredRewardDrops.values,
      ...catalog.traits.values,
      ...catalog.keepsakes.values,
      ...catalog.npcs.values,
      ...catalog.roomObjects.values,
      ...catalog.challengeSwitches.kinds.values,
      ...wellItems,
    ].map(shown);
    expect(names.filter((name) => name.length > 24)).toEqual([]);
  });

  it('refuses a short name that repeats its label', () => {
    const rewardTypes = declarations.rewardKernel.rewardTypes.map((rewardType) =>
      rewardType.gameName === 'ZeusUpgrade' ? { ...rewardType, shortLabel: 'Zeus' } : rewardType,
    );
    expect(() =>
      createCatalog({
        ...declarations,
        rewardKernel: { ...declarations.rewardKernel, rewardTypes },
      }),
    ).toThrow(/shortLabel: must differ from the label/);
  });

  it('names the NPC of every encounter the player talks to', () => {
    const talkedTo = catalog.encounterDefinitions.values.filter(
      (definition) =>
        definition.traitOfferProducer !== undefined || definition.requiresInteraction === true,
    );
    expect(talkedTo.length).toBeGreaterThan(0);
    for (const definition of talkedTo)
      expect(catalog.npcs.byKey[encounterNpcKey(definition) ?? '']).toBeDefined();
    expect(() =>
      createCatalog({
        ...declarations,
        npcs: declarations.npcs.filter((npc) => npc.key !== 'Artemis'),
      }),
    ).toThrow(/presents undeclared NPC Artemis/);
  });
});
