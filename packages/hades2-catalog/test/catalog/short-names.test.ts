import { describe, expect, it } from 'vitest';

import { encounterNpcKey } from '@run-planner/engine/catalog-schema';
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
