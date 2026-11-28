import { describe, expect, it } from 'vitest';

import {
  DOOR_PREVIEW_GUIDE_ICON_KEYS,
  ROOM_OBJECT_KEYS,
  STYGIAN_WELL_SHOP_PROFILE_KEY,
  type GuideIcon,
} from '@run-planner/engine/catalog-schema';
import { catalog, createCatalog } from '@run-planner/hades2-catalog';

import { cloneCatalogInput } from './support/catalog-input';

const icons = catalog.guideIcons;

describe('room guide icons', () => {
  it('declares an icon or none for every subject the room guide names', () => {
    const sorted = (keys: readonly string[]) => [...new Set(keys)].sort();
    const wellItems = catalog.rewards.shops.byKey[
      STYGIAN_WELL_SHOP_PROFILE_KEY
    ]!.groups.values.flatMap((group) => group.options.values);
    const sellable = catalog.traitGivers.values
      .filter((giver) => giver.shopAwareGodTrait)
      .flatMap((giver) => giver.traitKeys);
    expect(sorted(Object.keys(icons.rewardTypes))).toEqual(
      sorted(catalog.rewards.rewardTypes.values.map((rewardType) => rewardType.gameName)),
    );
    expect(sorted(Object.keys(icons.requiredRewardDrops))).toEqual(
      sorted(catalog.requiredRewardDrops.values.map((drop) => drop.key)),
    );
    expect(sorted(Object.keys(icons.stygianWellItems))).toEqual(
      sorted(wellItems.map((item) => item.key)),
    );
    expect(sorted(Object.keys(icons.sellableTraits))).toEqual(sorted(sellable));
    expect(sorted(Object.keys(icons.npcs))).toEqual(
      sorted(catalog.npcs.values.map((npc) => npc.key)),
    );
    expect(sorted(Object.keys(icons.keepsakes))).toEqual(
      sorted(catalog.keepsakes.values.map((keepsake) => keepsake.key)),
    );
    expect(sorted(Object.keys(icons.roomObjects))).toEqual(sorted(ROOM_OBJECT_KEYS));
    expect(sorted(Object.keys(icons.challengeSwitchKinds))).toEqual(
      sorted(catalog.challengeSwitches.kinds.values.map((kind) => kind.key)),
    );
    expect(sorted(Object.keys(icons.doorPreviews))).toEqual(sorted(DOOR_PREVIEW_GUIDE_ICON_KEYS));
  });

  it('shows no icon only for the Trial carrier, a Clockwork Goal and a Fountain', () => {
    const none = Object.entries(icons).flatMap(([family, byKey]) =>
      Object.entries(byKey as Record<string, GuideIcon | null>)
        .filter(([, icon]) => icon === null)
        .map(([key]) => `${family}.${key}`),
    );
    expect(none.sort()).toEqual([
      'rewardTypes.ClockworkGoal',
      'rewardTypes.Devotion',
      'roomObjects.fountain',
    ]);
  });

  it('names each icon by a GUI texture path with a positive visible height and width', () => {
    for (const byKey of Object.values(icons))
      for (const icon of Object.values(byKey as Record<string, GuideIcon | null>)) {
        if (icon === null) continue;
        expect(icon.texture).toMatch(/^[A-Za-z0-9_]+(\\[A-Za-z0-9_]+)+$/);
        expect(Number.isInteger(icon.visibleHeight) && icon.visibleHeight > 0).toBe(true);
        expect(Number.isInteger(icon.visibleWidth) && icon.visibleWidth > 0).toBe(true);
      }
  });

  it('places the visible art in its frame by the padding beside it', () => {
    const frameWidth = (icon: GuideIcon | null | undefined) =>
      icon ? icon.padLeft + icon.visibleWidth + icon.padRight : null;
    expect(icons.rewardTypes.ZeusUpgrade).toMatchObject({ padLeft: 43, padRight: 39 });
    expect(frameWidth(icons.rewardTypes.ZeusUpgrade)).toBe(128);
    // A texture the atlas stores reduced is declared at the original size the game draws.
    expect(frameWidth(icons.sellableTraits.AphroditeWeaponBoon)).toBe(150);
    // A portrait's visible box is declared wider than its art, so it reaches past the frame.
    expect(icons.npcs.Artemis).toMatchObject({ visibleWidth: 115, padLeft: -8, padRight: -7 });
    expect(frameWidth(icons.npcs.Artemis)).toBe(100);
  });

  it("shows a rewardless door's preview art, the Story mark shared with the Story reward", () => {
    expect(icons.doorPreviews.story).toEqual(icons.rewardTypes.Story);
    expect(icons.doorPreviews.arrowUp?.texture).toBe('Items\\Loot\\PreviewOnly\\PostBossUp');
    expect(icons.doorPreviews.countdown6?.texture).toBe(
      'Items\\Loot\\PreviewOnly\\ClockworkCountdown6',
    );
    expect(icons.doorPreviews.chaosGate?.texture).toBe('Items\\Loot\\PreviewOnly\\ChaosGate');
    expect(icons.doorPreviews.zagreusContract?.texture).toBe('GUI\\Icons\\ZagContract');
  });

  it('numbers each Ephyra combat slot by its room and no other slot', () => {
    const progression = catalog.biomeLayouts.byKey.N!.progression;
    if (progression.kind !== 'hub') throw new Error('N has no Hub');
    const numbered = progression.slots.flatMap((slot) =>
      slot.roomNumber === undefined ? [] : [[slot.roomGameName, slot.roomNumber]],
    );
    expect(numbered).toHaveLength(23);
    expect(numbered).toContainEqual(['N_Combat07', 7]);
    expect(numbered).toContainEqual(['N_Combat23', 23]);
    expect(
      progression.slots.filter((slot) => slot.roomNumber === undefined).map((slot) => slot.slotKey),
    ).toEqual(['miniBoss01', 'miniBoss02', 'story']);
  });

  it('shows each keepsake with its own rack art', () => {
    const textures = Object.values(icons.keepsakes).map((icon) => icon?.texture);
    expect(
      textures.every((texture) => texture?.startsWith('GUI\\Screens\\AwardMenu\\Keepsake_')),
    ).toBe(true);
    expect(new Set(textures).size).toBe(textures.length);
  });

  it('shows a Big or Triple variant with its base item', () => {
    const rewardTypes = icons.rewardTypes;
    expect(rewardTypes.StackUpgradeBig).toEqual(rewardTypes.StackUpgrade);
    expect(rewardTypes.StackUpgradeTriple).toEqual(rewardTypes.StackUpgrade);
    expect(rewardTypes.MaxManaDropBig).toEqual(rewardTypes.MaxManaDrop);
    expect(rewardTypes.RoomMoneyTripleDrop).toEqual(rewardTypes.RoomMoneyDrop);
  });

  it("marks the reward variants drawn with their base item's icon", () => {
    expect(catalog.rewardTypeGuideMarks).toEqual({
      StackUpgradeBig: 'x2',
      MaxHealthDropBig: 'x2',
      MaxManaDropBig: 'x2',
      HealBigDrop: 'x2',
      ArmorBigBoost: 'x2',
      MetaCurrencyBigDrop: 'x2',
      MetaCardPointsCommonBigDrop: 'x2',
      StackUpgradeTriple: 'x3',
      RoomMoneyTripleDrop: 'x3',
      TalentBigDrop: '+',
      MinorTalentDrop: '-',
      MaxHealthDropSmall: '-',
      EmptyMaxHealthSmallDrop: '-',
      MaxManaDropSmall: '-',
      RoomMoneySmallDrop: '-',
      RoomMoneyTinyDrop: '-',
      HealDropMinor: '-',
    });
    for (const rewardType of Object.keys(catalog.rewardTypeGuideMarks))
      expect(icons.rewardTypes[rewardType]).not.toBeNull();

    const input = cloneCatalogInput();
    expect(() => createCatalog({ ...input, rewardTypeGuideMarks: { NotAReward: 'x2' } })).toThrow(
      /rewardTypeGuideMarks\.NotAReward: is not a reward type/,
    );
    expect(() =>
      createCatalog({ ...input, rewardTypeGuideMarks: { StackUpgradeBig: 'x 2' } }),
    ).toThrow(
      /rewardTypeGuideMarks\.StackUpgradeBig: must be one or two printable ASCII characters/,
    );
  });

  it('refuses a named subject without an icon entry, with a malformed texture or a shared texture name', () => {
    const missing = cloneCatalogInput();
    const npcs: Record<string, GuideIcon | null> = { ...missing.guideIcons.npcs };
    delete npcs.Artemis;
    expect(() =>
      createCatalog({ ...missing, guideIcons: { ...missing.guideIcons, npcs } }),
    ).toThrow(/guideIcons\.npcs\.Artemis: must declare its icon or null/);

    const malformed = cloneCatalogInput();
    expect(() =>
      createCatalog({
        ...malformed,
        guideIcons: {
          ...malformed.guideIcons,
          npcs: {
            ...malformed.guideIcons.npcs,
            Artemis: {
              texture: 'GUI/Screens/Artemis.png',
              visibleHeight: 60,
              visibleWidth: 60,
              padLeft: 0,
              padRight: 0,
            },
          },
        },
      }),
    ).toThrow(/guideIcons\.npcs\.Artemis\.texture: must be a GUI texture path/);

    const shared = cloneCatalogInput();
    const zeus = shared.guideIcons.rewardTypes.ZeusUpgrade!;
    expect(() =>
      createCatalog({
        ...shared,
        guideIcons: {
          ...shared.guideIcons,
          npcs: { ...shared.guideIcons.npcs, Artemis: { ...zeus, visibleHeight: 1 } },
        },
      }),
    ).toThrow(/guideIcons\.npcs\.Artemis: shares texture name ZeusIconSpin0032 with another icon/);

    const widthless = cloneCatalogInput();
    expect(() =>
      createCatalog({
        ...widthless,
        guideIcons: {
          ...widthless.guideIcons,
          npcs: {
            ...widthless.guideIcons.npcs,
            Artemis: { ...widthless.guideIcons.npcs.Artemis!, visibleWidth: 0 },
          },
        },
      }),
    ).toThrow(/guideIcons\.npcs\.Artemis\.visibleWidth/);

    const frameless = cloneCatalogInput();
    const withArtemis = (artemis: Partial<GuideIcon>) =>
      createCatalog({
        ...frameless,
        guideIcons: {
          ...frameless.guideIcons,
          npcs: {
            ...frameless.guideIcons.npcs,
            Artemis: { ...frameless.guideIcons.npcs.Artemis!, ...artemis },
          },
        },
      });
    expect(() => withArtemis({ padLeft: 0.5 })).toThrow(
      /guideIcons\.npcs\.Artemis\.padLeft: must be an integer/,
    );
    expect(() => withArtemis({ padLeft: -60, padRight: -60 })).toThrow(
      /guideIcons\.npcs\.Artemis: must have a frame at least 1 pixel wide/,
    );
  });
});
