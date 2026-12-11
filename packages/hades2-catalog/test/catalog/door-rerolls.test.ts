import { describe, expect, it } from 'vitest';

import { catalog, createCatalog } from '@run-planner/hades2-catalog';

import { cloneCatalogInput, requireRoom } from './support/catalog-input';

const roomsWhere = (predicate: (room: (typeof catalog.rooms.values)[number]) => boolean) =>
  catalog.rooms.values.filter(predicate).map((room) => room.gameName);

describe('door reroll declarations', () => {
  it('declares each exit type door reroll permission', () => {
    expect(
      Object.fromEntries(
        catalog.exitTypes.values.map((exitType) => [exitType.key, exitType.allowReroll]),
      ),
    ).toEqual({
      ErebusExitDoor: true,
      ErebusExitDoor_FBoss: true,
      PostBossDoor: true,
      OceanusExitDoor: true,
      OlympusOutdoorExitDoor: true,
      OlympusIndoorExitDoor: true,
      TyphonExitDoor: false,
      FortressMainDoor: false,
      FieldsExitDoor: true,
      FieldsBossExitDoor: true,
      H_PostBossDoor: false,
      ShipsExitDoor: false,
      ShipsPostBossDoor: true,
      CWTartarusExitDoor: true,
      ChronosBossDoor: false,
      ChronosBossExitDoor: false,
      N_OpeningDoor: true,
      EphyraExitDoor: true,
      EphyraExitDoorReturn: false,
      EphyraExitDoorReturnNE: false,
      EphyraExitBossDoor: true,
      N_SubRoomDoor: false,
      N_SubRoomDoorReturn: false,
      AnomalyAutoExitDoor: true,
      ZagContract: false,
      ChaosExitDoor: false,
      SecretExitDoor: true,
    });
  });

  it('declares each room exit as the door obstacle its map places', () => {
    const mismatches = catalog.rooms.values.flatMap((room) => {
      if (room.mapPoints === undefined) return [];
      const slotDoorIds = new Set(
        room.localChildren.flatMap((child) =>
          child.kind === 'fixedRoomSlots' ? child.slots.map((slot) => slot.physicalDoorId) : [],
        ),
      );
      const placed = [
        ...new Set(
          room.mapPoints.exitDoors
            .filter((door) => !slotDoorIds.has(door.id))
            .map((door) => door.obstacleName),
        ),
      ].sort();
      const declared = [...new Set(room.exits.map((exit) => exit.type))].sort();
      return JSON.stringify(placed) === JSON.stringify(declared)
        ? []
        : [[room.gameName, declared, placed]];
    });
    // The Hub's doors are its board slots and its boss door, not room exits.
    expect(mismatches).toEqual([['N_Hub', [], ['EphyraExitBossDoor', 'EphyraExitDoor']]]);
  });

  it('declares every door to a Boss, a Postboss or the next biome unrerollable', () => {
    // Each chain door with the room it leads to; a door is rerollable only where
    // it or its destination allows a reroll and the destination does not refuse
    // one (`AssignRoomToExitDoor`, RoomLogic.lua:4119-4126).
    const chainDoors = [
      ['F_PreBoss01', 'F_Boss01'],
      ['F_PreBoss01', 'F_Boss02'],
      ['F_Boss01', 'F_PostBoss01'],
      ['F_Boss02', 'F_PostBoss01'],
      ['F_PostBoss01', 'G_Intro'],
      ['G_PreBoss01', 'G_Boss01'],
      ['G_PreBoss01', 'G_Boss02'],
      ['G_Boss01', 'G_PostBoss01'],
      ['G_Boss02', 'G_PostBoss01'],
      ['G_PostBoss01', 'H_Intro'],
      ['H_PreBoss01', 'H_Boss01'],
      ['H_PreBoss01', 'H_Boss02'],
      ['H_Boss01', 'H_PostBoss01'],
      ['H_Boss02', 'H_PostBoss01'],
      ['H_PostBoss01', 'I_Intro'],
      ['I_PreBoss01', 'I_Boss01'],
      ['I_PreBoss02', 'I_Boss01'],
      ['N_PreBoss01', 'N_Boss01'],
      ['N_PreBoss01', 'N_Boss02'],
      ['N_Boss01', 'N_PostBoss01'],
      ['N_Boss02', 'N_PostBoss01'],
      ['N_PostBoss01', 'O_Intro'],
      ['O_PreBoss01', 'O_Boss01'],
      ['O_PreBoss01', 'O_Boss02'],
      ['O_Boss01', 'O_PostBoss01'],
      ['O_Boss02', 'O_PostBoss01'],
      ['O_PostBoss01', 'P_Intro'],
      ['P_PreBoss01', 'P_Boss01'],
      ['P_Boss01', 'P_PostBoss01'],
      ['P_PostBoss01', 'Q_Intro'],
      ['Q_PreBoss01', 'Q_Boss01'],
      ['Q_PreBoss01', 'Q_Boss02'],
      ['F_Boss01', 'Dream_PostBoss01'],
      ['I_Boss01', 'Dream_PostBoss03'],
    ] as const;
    const verdicts = chainDoors.map(([source, target]) => {
      const exit = catalog.rooms.byKey[source]!.exits[0]!;
      const destination = catalog.rooms.byKey[target]!;
      const allowed = exit.allowReroll || destination.forceDoorAllowReroll;
      return [source, target, allowed && !destination.noReroll ? 'rerollable' : 'not rerollable'];
    });
    expect(verdicts).toEqual(
      chainDoors.map(([source, target]) => [source, target, 'not rerollable']),
    );
    // I_Boss01 itself allows rerolls; only its Preboss doors' own denial keeps them shut.
    expect(catalog.rooms.byKey.I_Boss01?.noReroll).toBe(false);
    expect(catalog.rooms.byKey.I_PreBoss01?.exits.map((exit) => exit.allowReroll)).toEqual([false]);
    expect(
      Object.fromEntries(
        chainDoors.map(([source]) => [source, catalog.rooms.byKey[source]!.exits[0]!.type]),
      ),
    ).toEqual({
      F_PreBoss01: 'ErebusExitDoor',
      F_Boss01: 'ErebusExitDoor_FBoss',
      F_Boss02: 'ErebusExitDoor_FBoss',
      F_PostBoss01: 'PostBossDoor',
      G_PreBoss01: 'OceanusExitDoor',
      G_Boss01: 'OceanusExitDoor',
      G_Boss02: 'OceanusExitDoor',
      G_PostBoss01: 'OceanusExitDoor',
      H_PreBoss01: 'FieldsExitDoor',
      H_Boss01: 'FieldsBossExitDoor',
      H_Boss02: 'FieldsBossExitDoor',
      H_PostBoss01: 'H_PostBossDoor',
      I_PreBoss01: 'ChronosBossDoor',
      I_PreBoss02: 'ChronosBossDoor',
      I_Boss01: 'ChronosBossExitDoor',
      N_PreBoss01: 'N_OpeningDoor',
      N_Boss01: 'N_OpeningDoor',
      N_Boss02: 'N_OpeningDoor',
      N_PostBoss01: 'N_OpeningDoor',
      O_PreBoss01: 'ShipsExitDoor',
      O_Boss01: 'ShipsPostBossDoor',
      O_Boss02: 'ShipsPostBossDoor',
      O_PostBoss01: 'N_OpeningDoor',
      P_PreBoss01: 'OlympusIndoorExitDoor',
      P_Boss01: 'OlympusIndoorExitDoor',
      P_PostBoss01: 'OlympusOutdoorExitDoor',
      Q_PreBoss01: 'FortressMainDoor',
    });
  });

  it('declares the destination rooms native NoReroll and ForceDoorAllowReroll flags', () => {
    expect(roomsWhere((room) => room.noReroll)).toEqual([
      'Dream_PostBoss01',
      'Dream_PostBoss02',
      'Dream_PostBoss03',
      'F_Story01',
      'F_Shop01',
      'F_Boss01',
      'F_Boss02',
      'F_PostBoss01',
      'G_Intro',
      'G_Story01',
      'G_Shop01',
      'G_Boss01',
      'G_Boss02',
      'G_PostBoss01',
      'P_Intro',
      'P_Story01',
      'P_Shop01',
      'P_Boss01',
      'P_PostBoss01',
      'Q_Intro',
      'Q_Boss01',
      'Q_Boss02',
      'H_Intro',
      'H_Bridge01',
      'H_Boss01',
      'H_Boss02',
      'H_PostBoss01',
      'O_Intro',
      'O_Shop01',
      'O_Story01',
      'O_Boss01',
      'O_Boss02',
      'O_PostBoss01',
      'I_Intro',
      'I_Story01',
      'N_Hub',
      'N_Story01',
      'N_Sub01',
      'N_Sub02',
      'N_Sub03',
      'N_Sub04',
      'N_Sub05',
      'N_Sub06',
      'N_Sub07',
      'N_Sub08',
      'N_Sub09',
      'N_Sub10',
      'N_Sub11',
      'N_Sub12',
      'N_Sub13',
      'N_Sub14',
      'N_Sub15',
      'N_Shop01',
      'N_Boss01',
      'N_Boss02',
      'N_PostBoss01',
    ]);
    expect(roomsWhere((room) => room.forceDoorAllowReroll)).toEqual([
      'Q_MiniBoss02',
      'Q_MiniBoss05',
      'Q_MiniBoss03',
      'Q_MiniBoss04',
      'O_MiniBoss01',
      'O_MiniBoss02',
      'O_Reprieve01',
    ]);
    const input = cloneCatalogInput();
    Object.assign(requireRoom(input, 'F_Combat01'), { noReroll: 'yes' });
    expect(() => createCatalog(input)).toThrow('noReroll');
  });

  it('declares the door rewards that are never rerollable', () => {
    expect(
      catalog.rewards.rewardTypes.values
        .filter((rewardType) => rewardType.blocksDoorReroll === true)
        .map((rewardType) => rewardType.gameName),
    ).toEqual(['Shop', 'ClockworkGoal']);
    const input = cloneCatalogInput();
    const rewardTypes = input.rewardKernel.rewardTypes.map((rewardType) =>
      rewardType.gameName === 'Story' ? { ...rewardType, blocksDoorReroll: false } : rewardType,
    );
    expect(() =>
      createCatalog({
        ...input,
        rewardKernel: { ...input.rewardKernel, rewardTypes },
      } as typeof input),
    ).toThrow('blocksDoorReroll');
  });
});
