import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';

import type { LuaTable, LuaValue } from '@planner/workspace/run-recording/luabins';
import { buildRunRecord } from '@planner/workspace/run-recording/runRecordBuilder';
import { extractSaveCheckpoint } from '@planner/workspace/run-recording/saveCheckpoint';
import type { DecodedSave } from '@planner/workspace/run-recording/saveFile';

const NO_SAVED_VALUES = new Map<string, readonly string[]>();
const NO_WEAPONS = new Set<string>();
const WEAPONS = new Set(catalog.weapons.values.map((weapon) => weapon.key));

interface Sample {
  readonly header: {
    timestamp: number;
    location: string;
    runs: number;
    shrine: number;
    mapName: string;
    nextMap: string;
  };
  readonly globals: LuaTable;
}

/** Trimmed decoded `_Temp` saves of two unmodded captures. */
function sample(name: string): DecodedSave {
  const raw = JSON.parse(
    readFileSync(new URL(`./samples/${name}.json`, import.meta.url), 'utf8'),
  ) as Sample;
  return {
    header: {
      version: 0x00010012,
      flags: 0,
      timestamp: raw.header.timestamp,
      location: raw.header.location,
      runCount: raw.header.runs,
      fear: raw.header.shrine,
      displayNames: [],
      mapName: raw.header.mapName,
      nextMap: raw.header.nextMap,
    },
    globals: raw.globals,
  };
}

describe('save checkpoint extraction', () => {
  it('reduces an entry save to its departure record, counters and build', () => {
    const checkpoint = extractSaveCheckpoint(
      sample('underworld-062'),
      true,
      NO_SAVED_VALUES,
      NO_WEAPONS,
    );
    expect(checkpoint).toMatchObject({
      kind: 'entry',
      runCount: 1003,
      mapName: 'F_PostBoss01',
      nextMap: 'G_Intro',
      worldTime: 363.1030826038914,
      currentRoom: { name: 'G_Intro', wellShop: true, encounter: { name: 'Empty' } },
      run: {
        metaConversionUses: 3,
        traitsSold: 1,
        wellShopPurchases: {
          TemporaryForcedSecretDoorTrait: 1,
          TemporaryMoveSpeedTrait: 2,
          TemporaryEmptySlotDamageTrait: 1,
        },
      },
    });
    expect(checkpoint.history).toHaveLength(14);
    expect(checkpoint.departure).toMatchObject({
      name: 'F_PostBoss01',
      timesVisited: 1,
      useRecord: { WellShop: 2, GiftRack: 1, SellTraitShop: 1 },
      // The sold first slot leaves a gap in the saved sell options.
      sellOptions: [
        { slot: 2, name: 'AphroditeManaBoon', rarity: 'Common', value: 100 },
        { slot: 3, name: 'AresCastBoon', rarity: 'Epic', value: 230 },
      ],
      store: [
        { slot: 1, name: 'TemporaryDoorHealTrait', type: 'Trait' },
        { slot: 2, name: 'TemporaryEmptySlotDamageTrait', type: 'Trait' },
      ],
    });
    expect(checkpoint.run.lootChoices[1]).toEqual({
      giver: 'TrialUpgrade',
      depth: 1,
      options: [
        { name: 'ChaosExSpeedBlessing', rarity: 'Epic', chosen: true },
        { name: 'ChaosHarvestBlessing', rarity: 'Rare', chosen: false },
        { name: 'ChaosDoorHealBlessing', rarity: 'Common', chosen: false },
      ],
    });
    expect(checkpoint.hero?.slotted.Keepsake).toBe('RandomBlessingKeepsake');
  });

  it("reads a spawned Well or Shrine from the room's obstacle, not its stock", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const history = run.RoomHistory as readonly LuaTable[];
    const spawned = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          RoomHistory: [...history.slice(0, -1), { ...history.at(-1)!, WellShop: {} }],
        },
      },
    };
    // The entered room's entry save is written before its secrets spawn.
    expect(
      extractSaveCheckpoint(save, true, NO_SAVED_VALUES, NO_WEAPONS).currentRoom.spawnedStore,
    ).toEqual({
      well: false,
      shrine: false,
      items: false,
      pool: false,
    });
    expect(
      extractSaveCheckpoint(spawned, true, NO_SAVED_VALUES, NO_WEAPONS).departure?.spawnedStore,
    ).toEqual({
      well: true,
      shrine: false,
      items: false,
      pool: false,
    });
  });

  it('reads a spawned Shrine or Pool of Purging from its obstacle when its chance did not roll', () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const history = run.RoomHistory as readonly LuaTable[];
    // A forced store spawns its obstacle without its chance roll (RoomLogic.lua:4908-4926).
    const forced = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          RoomHistory: [
            ...history.slice(0, -1),
            {
              ...history.at(-1)!,
              SurfaceShopChanceSuccess: false,
              SellShopChanceSuccess: false,
              SurfaceShop: {},
              SellTraitShop: {},
            },
          ],
        },
      },
    };
    const departure = extractSaveCheckpoint(forced, true, NO_SAVED_VALUES, NO_WEAPONS).departure;
    expect(departure).toMatchObject({ surfaceShop: false, sellShop: false });
    expect(departure?.spawnedStore).toEqual({
      well: false,
      shrine: true,
      items: false,
      pool: true,
    });
  });

  it("reads a Shop's spawned items whether or not a purchase left a hole in them", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const history = run.RoomHistory as readonly LuaTable[];
    const withItems = (items: LuaValue) => ({
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          RoomHistory: [
            ...history.slice(0, -1),
            { ...history.at(-1)!, Store: { StoreOptions: [], SpawnedStoreItems: items } },
          ],
        },
      },
    });
    const untouched = withItems([{ ObjectId: 1 }, { ObjectId: 2 }]);
    const bought = withItems({ '2': { ObjectId: 2 } });
    expect(
      extractSaveCheckpoint(untouched, true, NO_SAVED_VALUES, NO_WEAPONS).departure?.spawnedStore
        ?.items,
    ).toBe(true);
    expect(
      extractSaveCheckpoint(bought, true, NO_SAVED_VALUES, NO_WEAPONS).departure?.spawnedStore
        ?.items,
    ).toBe(true);
  });

  it('marks a save without a next map as the PostReward checkpoint', () => {
    const checkpoint = extractSaveCheckpoint(
      sample('surface-004'),
      true,
      NO_SAVED_VALUES,
      NO_WEAPONS,
    );
    expect(checkpoint.kind).toBe('postReward');
    expect(checkpoint.currentRoom.encounter?.waves[0]?.spawns).toEqual([
      {
        name: 'ZombieSpawner',
        totalCount: 2,
        generated: true,
        requiredMiniBossShrine: false,
        infiniteSpawns: false,
      },
      {
        name: 'Carrion',
        totalCount: 2,
        generated: true,
        requiredMiniBossShrine: false,
        infiniteSpawns: false,
      },
    ]);
    expect(
      extractSaveCheckpoint(sample('surface-004'), false, NO_SAVED_VALUES, NO_WEAPONS).kind,
    ).toBe('hub');
  });

  it("reads a Fig Leaf skip from the started encounter's SpawnsSkipped", () => {
    const save = sample('surface-004');
    expect(
      extractSaveCheckpoint(save, true, NO_SAVED_VALUES, NO_WEAPONS).currentRoom.encounter
        ?.spawnsSkipped,
    ).toBe(false);
    const run = save.globals.CurrentRun as LuaTable;
    const room = run.CurrentRoom as LuaTable;
    const skipped: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          CurrentRoom: {
            ...room,
            Encounter: { ...(room.Encounter as LuaTable), SpawnsSkipped: true },
          },
        },
      },
    };
    expect(
      extractSaveCheckpoint(skipped, true, NO_SAVED_VALUES, NO_WEAPONS).currentRoom.encounter
        ?.spawnsSkipped,
    ).toBe(true);
  });

  it("reads a Dream run's erased room and encounter names and its clear", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    // A Dream death keeps each erased name as OriginalName and the clear as DreamCleared.
    const erase = (room: LuaTable): LuaTable => ({
      ...room,
      Name: 'NameErasedForDreamRun',
      OriginalName: room.Name!,
      RoomSetName: 'RoomSetNameErasedForDreamRun',
      OriginalRoomSetName: room.RoomSetName ?? 'F',
      Encounter: {
        ...(room.Encounter as LuaTable),
        Name: 'NameErasedForDreamRun',
        OriginalName: (room.Encounter as LuaTable).Name!,
      },
    });
    const history = run.RoomHistory as LuaTable;
    const last = String(Math.max(...Object.keys(history).map(Number)));
    const dream: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          Cleared: null,
          DreamCleared: true,
          CurrentRoom: erase(run.CurrentRoom as LuaTable),
          RoomHistory: { ...history, [last]: erase(history[last] as LuaTable) },
        },
      },
    };
    const checkpoint = extractSaveCheckpoint(dream, true, NO_SAVED_VALUES, NO_WEAPONS);
    expect(checkpoint.currentRoom).toMatchObject({ name: 'G_Intro', encounter: { name: 'Empty' } });
    expect(checkpoint.departure?.name).toBe('F_PostBoss01');
    expect(checkpoint.history.at(-1)).toBe('F_PostBoss01');
    expect(checkpoint.run.cleared).toBe(true);
  });

  it("keeps the numbers at each trait name's given paths, Lua array keys included", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const hero = run.Hero as LuaTable;
    const curse: LuaTable = {
      Name: 'ChaosDashCurse',
      Id: '4016382.919750304080.80000641569495',
      RemainingUses: 5,
      OnWeaponFiredFunctions: {
        FunctionArgs: { Cost: 19, ReportValues: { ReportedDrain: 'Cost' } },
      },
      OnExpire: {
        TraitData: {
          Name: 'ChaosExSpeedBlessing',
          PropertyChanges: [{ ChangeValue: 0.77 }, { ChangeValue: 0.7 }],
          WeaponSpeedMultiplier: { Value: 0.72 },
        },
      },
    };
    const withCurse: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: { ...run, Hero: { ...hero, Traits: [...(hero.Traits as LuaTable[]), curse] } },
      },
    };
    const paths = new Map([
      [
        'ChaosDashCurse',
        [
          'OnWeaponFiredFunctions.FunctionArgs.Cost',
          'OnExpire.TraitData.PropertyChanges.1.ChangeValue',
          'OnExpire.TraitData.WeaponSpeedMultiplier.Value',
          'OnExpire.TraitData.MoneyMultiplier',
          'OnWeaponFiredFunctions.FunctionArgs.ReportValues.ReportedDrain',
        ],
      ],
      ['ChaosManaCostBlessing', ['ManaCostModifiers.ManaCostMultiplier']],
    ]);
    const traits = extractSaveCheckpoint(withCurse, true, paths, NO_WEAPONS).hero!.traits;
    expect(traits.find((trait) => trait.name === 'ChaosDashCurse')?.savedValues).toEqual({
      'OnWeaponFiredFunctions.FunctionArgs.Cost': 19,
      'OnExpire.TraitData.PropertyChanges.1.ChangeValue': 0.77,
      'OnExpire.TraitData.WeaponSpeedMultiplier.Value': 0.72,
    });
    // The trimmed sample keeps no values; an unnamed trait keeps nothing.
    expect(traits.some((trait) => 'savedValues' in trait && trait.name !== 'ChaosDashCurse')).toBe(
      false,
    );
  });

  it("reads a Chaos curse's pending blessing from OnExpire.TraitData", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const hero = run.Hero as LuaTable;
    const curse: LuaTable = {
      Name: 'ChaosPrimaryAttackCurse',
      Id: '4016382.919750304080.80000641569495',
      RemainingUses: 4,
      OnExpire: { TraitData: { Name: 'ChaosSpecialBlessing', Rarity: 'Common' } },
    };
    const withCurse: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: { ...run, Hero: { ...hero, Traits: [...(hero.Traits as LuaTable[]), curse] } },
      },
    };
    const traits = extractSaveCheckpoint(withCurse, true, NO_SAVED_VALUES, NO_WEAPONS).hero!.traits;
    expect(
      traits.find((trait) => trait.name === 'ChaosPrimaryAttackCurse')?.pendingBlessing,
    ).toEqual({ name: 'ChaosSpecialBlessing', rarity: 'Common' });
    expect(traits.filter((trait) => 'pendingBlessing' in trait)).toHaveLength(1);
  });

  it('marks a Chaos blessing the Transcendent Embryo granted', () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const hero = run.Hero as LuaTable;
    const blessing: LuaTable = {
      Name: 'ChaosSpecialBlessing',
      Id: '4016382.919750304080.80000641569495',
      Rarity: 'Rare',
      FromChaosKeepsake: true,
    };
    const withBlessing: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          Hero: { ...hero, Traits: [...(hero.Traits as LuaTable[]), blessing] },
        },
      },
    };
    const traits = extractSaveCheckpoint(withBlessing, true, NO_SAVED_VALUES, NO_WEAPONS).hero!
      .traits;
    expect(traits.filter((trait) => trait.fromChaosKeepsake === true).map((t) => t.name)).toEqual([
      'ChaosSpecialBlessing',
    ]);
  });

  it('reads the Path of Stars points left and invested, invested zero when unsaved', () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const withPoints = (values: LuaTable): DecodedSave => ({
      ...save,
      globals: { ...save.globals, CurrentRun: { ...run, ...values } },
    });
    const read = (values: LuaTable) =>
      extractSaveCheckpoint(withPoints(values), true, NO_SAVED_VALUES, NO_WEAPONS).run;
    expect(read({ NumTalentPoints: 2 })).toMatchObject({
      numTalentPoints: 2,
      investedTalentPoints: 0,
    });
    expect(read({ NumTalentPoints: 0, InvestedTalentPoints: 3 })).toMatchObject({
      numTalentPoints: 0,
      investedTalentPoints: 3,
    });
  });

  it('reads the trait a promoting pick upgraded from its UpgradedTraitName', () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const hero = run.Hero as LuaTable;
    const bridalGlow: LuaTable = {
      Name: 'BoonDecayBoon',
      Id: '4016382.919750304080.80000641569495',
      UpgradedTraitName: 'HeraWeaponBoon',
    };
    const withBridalGlow: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          Hero: { ...hero, Traits: [...(hero.Traits as LuaTable[]), bridalGlow] },
        },
      },
    };
    const traits = extractSaveCheckpoint(withBridalGlow, true, NO_SAVED_VALUES, NO_WEAPONS).hero!
      .traits;
    expect(traits.find((trait) => trait.name === 'BoonDecayBoon')?.upgradedTrait).toBe(
      'HeraWeaponBoon',
    );
    expect(traits.filter((trait) => trait.upgradedTrait !== undefined)).toHaveLength(1);
  });

  it("reads the hero's element counts, leaving out zeros", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const withElements: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          Hero: { ...(run.Hero as LuaTable), Elements: { Earth: 6, Fire: 3, Aether: 0 } },
        },
      },
    };
    expect(
      extractSaveCheckpoint(withElements, true, NO_SAVED_VALUES, NO_WEAPONS).hero?.elements,
    ).toEqual({
      Earth: 6,
      Fire: 3,
    });
  });

  it("names the hero's primary weapon from Hero.Weapons, not the profile's Hub weapon", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    // The game module equips its planned weapon on the hero and leaves PrimaryWeaponName.
    const installed = (weapons: LuaTable): DecodedSave => ({
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: { ...run, Hero: { ...(run.Hero as LuaTable), Weapons: weapons } },
      },
    });
    const suit = { WeaponSuit: true, WeaponSuitRanged: true, WeaponCast: true, WeaponBlink: true };
    const checkpoint = extractSaveCheckpoint(installed(suit), true, NO_SAVED_VALUES, WEAPONS);
    expect(checkpoint.hero?.primaryWeapon).toBe('WeaponSuit');
    expect(checkpoint.profile.primaryWeapon).toBe('WeaponStaffSwing');
    expect(() =>
      extractSaveCheckpoint(
        installed({ ...suit, WeaponTorch: true }),
        true,
        NO_SAVED_VALUES,
        WEAPONS,
      ),
    ).toThrow('several primary weapons');
  });

  it("reads the hero's max health", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const withMaxHealth: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: { ...run, Hero: { ...(run.Hero as LuaTable), MaxHealth: 135 } },
      },
    };
    expect(
      extractSaveCheckpoint(withMaxHealth, true, NO_SAVED_VALUES, NO_WEAPONS).hero?.maxHealth,
    ).toBe(135);
  });

  it('reads completed objectives, trade screens opened, gold spent and bet winnings, zero when unsaved', () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const withCounters: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          ObjectivesCompleted: { PlayerKills: 2, NemesisBet: 1 },
          ScreenViewRecord: { TradeScreen: 1, BoonMenu: 6 },
          ResourcesSpent: { Money: 250, MetaCurrency: 5 },
        },
        GameState: { ...(save.globals.GameState as LuaTable), NemesisBetWinnings: 700 },
      },
    };
    expect(
      extractSaveCheckpoint(withCounters, true, NO_SAVED_VALUES, NO_WEAPONS).run,
    ).toMatchObject({
      objectivesCompleted: { PlayerKills: 2, NemesisBet: 1 },
      tradeScreenViews: 1,
      moneySpent: 250,
      nemesisBetWinnings: 700,
    });
    expect(extractSaveCheckpoint(save, true, NO_SAVED_VALUES, NO_WEAPONS).run).toMatchObject({
      objectivesCompleted: {},
      tradeScreenViews: 0,
      moneySpent: 0,
    });
  });

  it("reads a Rarify source's charges from its nested data, not the keepsake's own uses", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const hero = run.Hero as LuaTable;
    const conch = {
      Name: 'ForcePoseidonBoonKeepsake',
      Rarity: 'Epic',
      Uses: -1,
      RarityUpgradeData: { Uses: 1, LootName: 'PoseidonUpgrade', MaxRarity: 3 },
    };
    const withConch: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: { ...run, Hero: { ...hero, Traits: [conch] } },
      },
    };
    expect(
      extractSaveCheckpoint(withConch, true, NO_SAVED_VALUES, NO_WEAPONS).hero?.traits,
    ).toEqual([{ name: 'ForcePoseidonBoonKeepsake', rarity: 'Epic', rarityUpgradeUses: 1 }]);
  });

  it('marks a Time Piece the game hid from the HUD as expired', () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const hero = run.Hero as LuaTable;
    const timePiece = { Name: 'GoldifyKeepsake', Rarity: 'Epic', BoonConversionUses: 0 };
    const withTraits = (traits: LuaTable[]): DecodedSave => ({
      ...save,
      globals: { ...save.globals, CurrentRun: { ...run, Hero: { ...hero, Traits: traits } } },
    });
    const traits = (traits: LuaTable[]) =>
      extractSaveCheckpoint(withTraits(traits), true, NO_SAVED_VALUES, NO_WEAPONS).hero?.traits;
    expect(traits([timePiece])).toEqual([
      { name: 'GoldifyKeepsake', rarity: 'Epic', boonConversionUses: 0, expired: true },
    ]);
    expect(traits([{ ...timePiece, ShowInHUD: true }])).toEqual([
      { name: 'GoldifyKeepsake', rarity: 'Epic', boonConversionUses: 0 },
    ]);
  });

  it("keeps a Hex tree's slot 0, which Nacelle's third row holds", () => {
    const save = sample('underworld-062');
    const run = save.globals.CurrentRun as LuaTable;
    const talent = (name: string) => ({ Name: name, Invested: true });
    const withTree: DecodedSave = {
      ...save,
      globals: {
        ...save.globals,
        CurrentRun: {
          ...run,
          Hero: {
            ...(run.Hero as LuaTable),
            SlottedSpell: {
              Name: 'MoonBeam',
              Talents: {
                Name: 'Nacelle',
                1: { 2: talent('MoonBeamDamageTalent') },
                3: { 0: talent('MoonBeamDamageTalent'), 1: talent('MoonBeamVulnerabilityTalent') },
              },
            },
          },
        },
      },
    };
    expect(
      Object.keys(
        extractSaveCheckpoint(withTree, true, NO_SAVED_VALUES, NO_WEAPONS).hero?.spell?.talents ??
          {},
      ),
    ).toEqual(['1:2', '3:0', '3:1']);
  });

  it('folds the first checkpoints of a run into an abandoned record', () => {
    const checkpoints = ['002', '004', '006', '009', '011'].map((id) =>
      extractSaveCheckpoint(sample(`surface-${id}`), true, NO_SAVED_VALUES, NO_WEAPONS),
    );
    const record = buildRunRecord(checkpoints);
    expect(record.run).toEqual({ runCount: 1002, startedAt: 1_793_057_328 });
    expect(record.outcome).toEqual({ kind: 'abandoned', endingRoom: 'N_Hub' });
    expect(record.route).toEqual({ biomes: ['N'], dream: false });
    expect(record.loadout).toMatchObject({
      weapon: 'WeaponStaffSwing',
      aspect: { name: 'StaffClearCastAspect', rarity: 'Legendary' },
      familiar: { name: 'PolecatFamiliar', trait: 'DodgeFamiliar', level: 4 },
      keepsake: { name: 'HadesAndPersephoneKeepsake', rarity: 'Epic' },
      startingGold: 300,
    });
    expect(record.loadout.vows.ShopPricesShrineUpgrade).toBe(2);
    expect(record.rooms.map((room) => [room.name, room.exit])).toEqual([
      ['N_Opening01', 'N_PreHub01'],
      ['N_PreHub01', 'N_Hub'],
      ['N_Hub', undefined],
    ]);
    const [opening, preHub] = record.rooms;
    expect(opening).toMatchObject({
      forfeitSkips: 1,
      uses: { RoomRewardConsolationPrize: 1 },
      doors: [{ room: 'N_PreHub01', reward: { type: 'Boon', lootName: 'AphroditeUpgrade' } }],
    });
    expect(preHub).toMatchObject({
      encounters: [
        {
          name: 'PreHubGeneratedN',
          waves: [
            {
              spawns: [
                { enemy: 'Carrion', count: 10, generated: true },
                { enemy: 'Mudman', count: 2, generated: true },
              ],
            },
          ],
        },
      ],
      // Menace converted part of the rolled roster into next-biome enemies.
      kills: { Carrion: 6, Mudman: 1, Scimiterror: 4, Stickler: 1 },
      traitScreens: [
        {
          giver: 'AphroditeUpgrade',
          options: [
            { name: 'AphroditeSpecialBoon', rarity: 'Rare', chosen: true },
            { name: 'AphroditeSprintBoon', rarity: 'Common', chosen: false },
            { name: 'AphroditeManaBoon', rarity: 'Common', chosen: false },
          ],
        },
      ],
      traits: {
        acquired: [
          { name: 'AphroditeSpecialBoon', rarity: 'Rare', level: 4, worldTime: 66.139543229016 },
        ],
        removed: [],
      },
    });
  });
});
