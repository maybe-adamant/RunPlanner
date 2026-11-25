import { describe, expect, it } from 'vitest';

import { catalog, createCatalog } from '@run-planner/hades2-catalog';
import type { RoomDeclaration, RoomMapPoints } from '@run-planner/engine/catalog-schema';

import { cloneCatalogInput, requireRoom } from './support/catalog-input';

const ids = (points: readonly { readonly id: number }[] | undefined) =>
  (points ?? []).map((point) => point.id);
const ascending = (values: readonly number[]) => [...values].sort((left, right) => left - right);

function mapPoints(room: RoomDeclaration): RoomMapPoints {
  if (room.mapPoints === undefined) throw new Error(`${room.gameName} has no map points`);
  return room.mapPoints;
}

describe('room map points', () => {
  it('gives every declared room its frozen map points', () => {
    for (const room of catalog.rooms.values) {
      const points = mapPoints(room);
      expect(Object.isFrozen(points)).toBe(true);
      expect(Object.isFrozen(points.exitDoors)).toBe(true);
    }
    expect(catalog.rooms.byKey.F_Combat02?.mapPoints?.exitDoors).toEqual([
      {
        id: 560571,
        obstacleName: 'ErebusExitDoor',
        x: 8154.65,
        y: 8532.48,
        heroExitId: 510217,
        exitDirection: 'Right',
      },
      {
        id: 560574,
        obstacleName: 'ErebusExitDoor',
        x: 8749.16,
        y: 8777.07,
        heroExitId: 560575,
        exitDirection: 'Right',
      },
    ]);
  });

  it('places exactly the declared door-setup doors', () => {
    for (const room of catalog.rooms.values) {
      if (room.exitDoorSetupOrder === undefined) continue;
      const declared = room.exitDoorSetupOrder.map((door) => `${door.doorId} ${door.obstacleName}`);
      const placed = mapPoints(room).exitDoors.map((door) => `${door.id} ${door.obstacleName}`);
      expect([room.gameName, placed.sort()]).toEqual([room.gameName, declared.sort()]);
    }
  });

  it('places one door per exit in the rooms without a declared setup order', () => {
    for (const gameName of [
      'P_Combat01',
      'P_Combat05',
      'P_Combat06',
      'P_Combat16',
      'P_Combat17',
      'P_Shop01',
    ]) {
      const room = catalog.rooms.byKey[gameName]!;
      expect([gameName, mapPoints(room).exitDoors.length]).toEqual([gameName, room.exits.length]);
    }
  });

  it('matches the declared secret point and challenge switch anchor counts', () => {
    for (const room of catalog.rooms.values) {
      const points = mapPoints(room);
      if (room.secretPointAnchorCount !== undefined)
        expect([room.gameName, points.secretPoints.length]).toEqual([
          room.gameName,
          room.secretPointAnchorCount,
        ]);
      if (room.challengeSwitchAnchorCount !== undefined)
        expect([room.gameName, points.challengeSwitchAnchors.length]).toEqual([
          room.gameName,
          room.challengeSwitchAnchorCount,
        ]);
    }
  });

  it('places the declared Fields and cocoon points, and only those', () => {
    for (const room of catalog.rooms.values) {
      const points = mapPoints(room);
      const spatial = room.fieldsSpatial;
      expect([room.gameName, ids(points.fieldsCagePoints)]).toEqual([
        room.gameName,
        ascending(spatial?.cagePointIds ?? []),
      ]);
      expect([room.gameName, ids(points.fieldsOptionalPoints)]).toEqual([
        room.gameName,
        ascending(spatial?.optionalPointIds ?? []),
      ]);
      expect((points.fieldsCagePoints === undefined) === (spatial === undefined)).toBe(true);
      for (const pair of spatial?.entryPairs ?? []) {
        expect(ids(points.heroStarts)).toContain(pair.startPointId);
        expect(ids(points.heroEnds)).toContain(pair.endPointId);
      }
      expect([room.gameName, ids(points.cocoonRewardPoints)]).toEqual([
        room.gameName,
        room.cocoonRewardPointIds ?? [],
      ]);
    }
  });

  it('pins the Well in the Postboss rooms that declare its anchor', () => {
    expect(
      Object.fromEntries(
        catalog.rooms.values
          .filter((room) => room.mapPoints?.wellAnchorId !== undefined)
          .map((room) => [room.gameName, room.mapPoints!.wellAnchorId]),
      ),
    ).toEqual({
      Dream_PostBoss01: 800777,
      Dream_PostBoss02: 800777,
      Dream_PostBoss03: 800777,
      F_PostBoss01: 480768,
      G_PostBoss01: 487438,
      H_PostBoss01: 487438,
    });
  });

  it('places the ship wheel and its two-offer spots in the wheel rooms', () => {
    const wheelRooms = catalog.rooms.values
      .filter((room) => room.mapPoints?.shipWheel !== undefined)
      .map((room) => room.gameName)
      .sort();
    expect(wheelRooms).toEqual([
      ...Array.from({ length: 15 }, (_, index) => `O_Combat${String(index + 1).padStart(2, '0')}`),
      'O_MiniBoss01',
      'O_MiniBoss02',
      'O_PreBoss01',
      'O_Shop01',
    ]);
    expect(catalog.rooms.byKey.O_Combat01?.mapPoints?.shipWheel).toEqual({
      id: 690894,
      x: 7706.47,
      y: 8663.03,
      leftOffer: { x: 7521.47, y: 8558.03 },
      rightOffer: { x: 7881.47, y: 8743.03 },
    });
    for (const gameName of wheelRooms) {
      const wheel = catalog.rooms.byKey[gameName]!.mapPoints!.shipWheel!;
      expect(Object.isFrozen(wheel)).toBe(true);
      expect(wheel.leftOffer.x - wheel.x).toBeCloseTo(-185);
      expect(wheel.leftOffer.y - wheel.y).toBeCloseTo(-105);
      expect(wheel.rightOffer.x - wheel.x).toBeCloseTo(175);
      expect(wheel.rightOffer.y - wheel.y).toBeCloseTo(80);
    }
  });

  it('keeps every LootPoint, World Shop slots sorted by ObjectId', () => {
    // Sorted by ObjectId, which is not their order across the room.
    expect(catalog.rooms.byKey.F_Shop01?.mapPoints?.lootPoints).toEqual([
      { id: 40055, x: 11798.79, y: 9442.86 },
      { id: 561082, x: 11362.26, y: 9222.55 },
      { id: 561085, x: 11563.89, y: 9351.01 },
    ]);
    expect(ids(catalog.rooms.byKey.Q_PreBoss01?.mapPoints?.lootPoints)).toEqual([
      769398, 769399, 769400, 781071, 781072, 781073,
    ]);
    expect(catalog.rooms.byKey.H_Bridge01?.mapPoints?.lootPoints).toHaveLength(3);
    expect(catalog.rooms.byKey.N_Combat08?.mapPoints?.lootPoints).toEqual([]);
  });

  it('places the declared reward point, a LootPoint or a scripting target', () => {
    const rewardRooms = catalog.rooms.values.filter(
      (room) => mapPoints(room).rewardPoint !== undefined,
    );
    expect(rewardRooms).toHaveLength(31);
    expect(catalog.rooms.byKey.H_Intro?.mapPoints?.rewardPoint?.id).toBe(621444);
    expect(catalog.rooms.byKey.F_PreBoss01?.mapPoints?.rewardPoint?.id).toBe(561331);
    expect(ids(catalog.rooms.byKey.F_PreBoss01?.mapPoints?.lootPoints)).not.toContain(561331);
    // Its declared id is on no map.
    expect(catalog.rooms.byKey.F_Shop01?.mapPoints?.rewardPoint).toBeUndefined();
  });

  it('keeps the free-spot pool near the reward and LootPoints, or whole without them', () => {
    for (const room of catalog.rooms.values) {
      const points = mapPoints(room);
      const anchors = points.lootPoints.length + (points.rewardPoint === undefined ? 0 : 1);
      if (anchors > 0) expect(points.freeSpotPool.length).toBeLessThanOrEqual(12 * anchors);
      for (const loot of points.lootPoints) expect(ids(points.freeSpotPool)).toContain(loot.id);
    }
    expect(catalog.rooms.byKey.F_Combat02?.mapPoints?.freeSpotPool).toHaveLength(12);
    expect(catalog.rooms.byKey.N_Combat08?.mapPoints?.freeSpotPool).toHaveLength(61);
    // Ship rooms add their AltRewardSpawnPoints.
    expect(ids(catalog.rooms.byKey.O_Combat03?.mapPoints?.freeSpotPool).length).toBe(12);
  });

  it('places the interactable NPC of each story room and Eris in the intro rooms', () => {
    expect(
      Object.fromEntries(
        catalog.rooms.values
          .filter((room) => room.mapPoints?.npcPoints !== undefined)
          .map((room) => [room.gameName, room.mapPoints!.npcPoints!.map((npc) => npc.unitName)]),
      ),
    ).toEqual({
      F_Story01: ['NPC_Arachne_01'],
      G_Story01: ['NPC_Narcissus_01'],
      H_Bridge01: ['NPC_Echo_01'],
      I_Story01: ['NPC_Hades_Field_01'],
      N_Story01: ['NPC_Medea_01'],
      O_Story01: ['NPC_Circe_01'],
      P_Story01: ['NPC_Dionysus_01'],
    });
    expect(catalog.rooms.byKey.F_Story01?.mapPoints?.npcPoints).toEqual([
      { id: 557839, x: 7314.61, y: 9368.42, unitName: 'NPC_Arachne_01' },
    ]);
    expect(
      Object.fromEntries(
        catalog.rooms.values
          .filter((room) => room.mapPoints?.erisPoint !== undefined)
          .map((room) => [room.gameName, room.mapPoints!.erisPoint!.id]),
      ),
    ).toEqual({ G_Intro: 410264, H_Intro: 621444, I_Intro: 699326 });
  });

  it('places the Infernal Contract pedestal in the rooms that declare its reward', () => {
    for (const room of catalog.rooms.values)
      expect([room.gameName, mapPoints(room).contractPedestalPoint !== undefined]).toEqual([
        room.gameName,
        room.infernalContractReward !== undefined,
      ]);
    expect(catalog.rooms.byKey.Q_PreBoss01?.mapPoints?.contractPedestalPoint).toEqual({
      id: 793525,
      x: 24815.79,
      y: 18255.58,
    });
  });

  it('places the health fountain in every room requiring one and in the Ephyra Hub', () => {
    for (const room of catalog.rooms.values)
      if (room.hasRequiredFountain)
        expect([room.gameName, mapPoints(room).healthFountainPoint !== undefined]).toEqual([
          room.gameName,
          true,
        ]);
    expect(catalog.rooms.byKey.N_Hub?.mapPoints?.healthFountainPoint).toEqual({
      id: 664734,
      x: 7095.45,
      y: 8998.38,
    });
  });

  it('places the keepsake rack in every room that has one', () => {
    for (const room of catalog.rooms.values)
      expect([room.gameName, mapPoints(room).keepsakeRackPoint !== undefined]).toEqual([
        room.gameName,
        room.hasKeepsakeRack,
      ]);
    expect(catalog.rooms.byKey.N_PostBoss01?.mapPoints?.keepsakeRackPoint).toEqual({
      id: 616857,
      x: 8619.76,
      y: 10844.47,
    });
  });

  it('places the Contract door in the rooms that declare a Zagreus Contract exit', () => {
    for (const room of catalog.rooms.values)
      expect([room.gameName, mapPoints(room).contractExitPoint !== undefined]).toEqual([
        room.gameName,
        room.additionalExits.some((exit) => exit.kind === 'zagreusContract'),
      ]);
    expect(catalog.rooms.byKey.F_Shop01?.mapPoints?.contractExitPoint).toEqual({
      id: 776331,
      x: 11983.86,
      y: 9577.44,
    });
  });

  it('places each boss and miniboss fight lead where the game starts it', () => {
    // EncounterData*.lua: a forced spawn's one id, else the pre-placed lead units (Scylla's
    // sirens, Cerberus's adds and other followers are not leads).
    expect(
      Object.fromEntries(
        catalog.rooms.values
          .filter((room) => room.mapPoints?.foePoints !== undefined)
          .map((room) => [room.gameName, ids(room.mapPoints!.foePoints)]),
      ),
    ).toEqual({
      C_Boss01: [543855], // Zagreus, pre-placed
      F_Boss01: [510167], // Hecate
      F_Boss02: [571032],
      F_MiniBoss01: [40191], // Treant: SpawnOnIds { 40191 }
      F_MiniBoss02: [40191], // FogEmitter_Elite
      F_MiniBoss03: [40191], // ZombieAssassin_Miniboss
      G_Boss01: [557843], // Scylla
      G_Boss02: [609649],
      G_MiniBoss01: [568842], // WaterUnitMiniboss
      G_MiniBoss02: [568815], // CrawlerMiniboss, pre-placed
      G_MiniBoss03: [737255], // Octofish_Miniboss: SpawnOnId 737255
      H_Boss01: [619155], // InfestedCerberus
      H_Boss02: [738212],
      H_MiniBoss01: [621276], // Vampire
      H_MiniBoss02: [621276], // Lamia_Miniboss
      I_Boss01: [609246], // Chronos
      I_MiniBoss01: [40191], // SatyrRatCatcher_Miniboss
      I_MiniBoss02: [40191], // GoldElemental_MiniBoss
      N_Boss01: [558039], // Polyphemus
      N_Boss02: [675068],
      N_MiniBoss01: [40191], // SatyrCrossbow
      N_MiniBoss02: [40191], // Boar
      O_Boss01: [558020], // Eris
      O_Boss02: [744503],
      O_MiniBoss01: [737128], // Charybdis, pre-placed
      O_MiniBoss02: [723378], // Captain, pre-placed
      P_Boss01: [560670], // Prometheus
      P_MiniBoss01: [774525], // Talos, pre-placed
      P_MiniBoss02: [775781], // Dragon_MiniBoss, pre-placed
      Q_Boss01: [768121], // TyphonHead
      Q_Boss02: [768121],
      Q_MiniBoss02: [768689], // Brute_Miniboss, pre-placed
      Q_MiniBoss03: [768130], // TyphonTail
      Q_MiniBoss04: [768121], // TyphonEye
      Q_MiniBoss05: [768837, 768838], // the two Stalker_Miniboss
    });
    expect(catalog.rooms.byKey.F_Boss01?.mapPoints?.foePoints).toEqual([
      { id: 510167, x: 7190.95, y: 8604.2 },
    ]);
  });

  it('stands each Ephyra hidden return door at its Hub entry HeroStart', () => {
    // N_PreHub01's return door is the real door into the Hub and N_Shop01 is only a
    // placeholder, so neither is entered from the Hub.
    const placed = Object.fromEntries(
      catalog.rooms.values.flatMap((room) =>
        (room.mapPoints?.exitDoors ?? [])
          .filter((door) => door.standsAtHeroStartId !== undefined)
          .map((door) => {
            expect(door.obstacleName).toMatch(/^EphyraExitDoorReturn(NE)?$/);
            return [room.gameName, [door.id, door.standsAtHeroStartId]];
          }),
      ),
    );
    expect(placed).toEqual({
      N_Combat01: [560754, 50065],
      N_Combat02: [560755, 558115],
      N_Combat03: [560755, 50065],
      N_Combat04: [560755, 50065],
      N_Combat05: [560755, 50065],
      N_Combat06: [560756, 558195],
      N_Combat07: [566334, 558195],
      N_Combat08: [560756, 558195],
      N_Combat09: [560766, 50065],
      N_Combat10: [560755, 558115],
      N_Combat11: [560755, 558115],
      N_Combat12: [560755, 558115],
      N_Combat13: [560755, 558115],
      N_Combat14: [560755, 558115],
      N_Combat15: [560755, 558115],
      N_Combat16: [560755, 558115],
      N_Combat17: [560755, 558115],
      N_Combat18: [560755, 558115],
      N_Combat19: [560755, 558115],
      N_Combat20: [560755, 558115],
      N_Combat21: [646557, 558115],
      N_Combat22: [560755, 558115],
      N_Combat23: [678015, 755708],
      N_MiniBoss01: [560908, 560715],
      N_MiniBoss02: [646537, 50065],
      N_Story01: [560757, 560650],
    });
  });

  it.each([
    ['a door the map lacks', { doorId: 1, heroStartId: 50065 }, /has no door 1/],
    ['a HeroStart the map lacks', { doorId: 560754, heroStartId: 1 }, /has no HeroStart 1/],
  ])('rejects a return door standing at %s', (_label, standsAtHeroStart, message) => {
    const input = cloneCatalogInput();
    const room = requireRoom(input, 'N_Combat01');
    (room as { exits: unknown }).exits = [{ ...room.exits[0]!, standsAtHeroStart }];
    expect(() => createCatalog(input)).toThrow(message);
  });

  it.each([
    [
      'an undeclared room',
      (input: Record<string, RoomMapPoints>) => {
        input.X_Missing01 = input.F_Combat02!;
      },
      /roomMapPoints\.X_Missing01: is not a declared room/,
    ],
    [
      'a descending family',
      (input: Record<string, RoomMapPoints>) => {
        (input.F_Combat02 as { exitDoors: unknown }).exitDoors = [
          ...input.F_Combat02!.exitDoors,
        ].reverse();
      },
      /roomMapPoints\.F_Combat02\.exitDoors\[1\]\.id: must ascend/,
    ],
    [
      'an ObjectId at two positions',
      (input: Record<string, RoomMapPoints>) => {
        (input.F_Combat02 as { secretPoints: unknown }).secretPoints = [
          { ...input.F_Combat02!.heroStarts[0]!, x: 0 },
        ];
      },
      /roomMapPoints\.F_Combat02\.\w+\[0\]\.id: stands \d+ apart/,
    ],
    [
      'a Well pin off the anchors',
      (input: Record<string, RoomMapPoints>) => {
        (input.F_PostBoss01 as { wellAnchorId: unknown }).wellAnchorId = 1;
      },
      /roomMapPoints\.F_PostBoss01\.wellAnchorId/,
    ],
    [
      'a non-finite position',
      (input: Record<string, RoomMapPoints>) => {
        (input.F_Combat02!.heroStarts[0] as { x: unknown }).x = null;
      },
      /roomMapPoints\.F_Combat02\.heroStarts\[0\]\.x: must be a finite number/,
    ],
    [
      'a ship wheel reusing another ObjectId',
      (input: Record<string, RoomMapPoints>) => {
        const wheel = input.O_Combat01!.shipWheel!;
        (input.O_Combat01 as { shipWheel: unknown }).shipWheel = {
          ...wheel,
          id: input.O_Combat01!.heroStarts[0]!.id,
        };
      },
      /roomMapPoints\.O_Combat01\.shipWheel\.id: stands \d+ apart/,
    ],
    [
      'a non-finite ship wheel offer spot',
      (input: Record<string, RoomMapPoints>) => {
        (input.O_Combat01!.shipWheel!.rightOffer as { y: unknown }).y = null;
      },
      /roomMapPoints\.O_Combat01\.shipWheel\.rightOffer\.y: must be a finite number/,
    ],
    [
      'unsorted LootPoints',
      (input: Record<string, RoomMapPoints>) => {
        (input.F_Shop01 as { lootPoints: unknown }).lootPoints = [
          ...input.F_Shop01!.lootPoints,
        ].reverse();
      },
      /roomMapPoints\.F_Shop01\.lootPoints\[1\]\.id: must ascend/,
    ],
    [
      'an Eris point moved off its LootPoint',
      (input: Record<string, RoomMapPoints>) => {
        (input.H_Intro as { erisPoint: unknown }).erisPoint = {
          ...input.H_Intro!.erisPoint!,
          y: 0,
        };
      },
      /roomMapPoints\.H_Intro\.erisPoint\.id: stands 621444 apart/,
    ],
    [
      'an NPC without a unit name',
      (input: Record<string, RoomMapPoints>) => {
        (input.F_Story01!.npcPoints![0] as { unitName: unknown }).unitName = '';
      },
      /roomMapPoints\.F_Story01\.npcPoints\[0\]\.unitName/,
    ],
    [
      'an empty foe point family',
      (input: Record<string, RoomMapPoints>) => {
        (input.F_Boss01 as { foePoints: unknown }).foePoints = [];
      },
      /roomMapPoints\.F_Boss01\.foePoints: must name a point when present/,
    ],
  ])('rejects %s', (_label, change, message) => {
    const input = cloneCatalogInput();
    change(input.roomMapPoints as Record<string, RoomMapPoints>);
    expect(() => createCatalog(input)).toThrow(message);
  });
});
