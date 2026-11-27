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

  it('names every Ephyra side door by its place in its room', () => {
    const labels = Object.fromEntries(
      catalog.rooms.values.flatMap((room) =>
        room.localChildren.flatMap((child) =>
          child.kind === 'fixedRoomSlots'
            ? [[room.gameName, child.slots.map((slot) => `${slot.slotKey} ${slot.guideLabel}`)]]
            : [],
        ),
      ),
    );
    expect(Object.keys(labels).every((gameName) => gameName.startsWith('N_Combat'))).toBe(true);
    expect(labels.N_Combat05).toEqual([
      'sideDoor1 Top Left',
      'sideDoor2 Top Right',
      'sideDoor3 Right',
    ]);
    expect(labels.N_Combat12).toEqual(['sideDoor1 Bottom', 'sideDoor2 Middle', 'sideDoor3 Top']);
    expect(Object.keys(labels)).toHaveLength(16);
  });

  it('refuses a side door label repeated in its room or too long', () => {
    const relabel = (label: string) =>
      createCatalog({
        ...declarations,
        rooms: declarations.rooms.map((room) =>
          room.gameName === 'N_Combat05'
            ? {
                ...room,
                localChildren: room.localChildren!.map((child) =>
                  child.kind === 'fixedRoomSlots'
                    ? {
                        ...child,
                        slots: child.slots.map((slot) =>
                          slot.slotKey === 'sideDoor2' ? { ...slot, guideLabel: label } : slot,
                        ),
                      }
                    : child,
                ),
              }
            : room,
        ),
      });
    expect(() => relabel('Top Left')).toThrow(/guideLabel: duplicates Top Left/);
    expect(() => relabel('Upper Right Corner')).toThrow(/guideLabel: must be short ASCII words/);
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
