import { describe, expect, it } from 'vitest';

import type { ExitDoorPreview } from '@run-planner/engine/catalog-schema';
import { catalog, createCatalog } from '@run-planner/hades2-catalog';

import { cloneCatalogInput, requireRoom } from './support/catalog-input';

/**
 * Each map door obstacle's preview facts, inheritance resolved: `HideRewardPreview`
 * (ObstacleData.lua:260/3502, ObstacleDataH.lua:348, ObstacleDataI.lua:22/66,
 * ObstacleDataN.lua:99/393/437, ObstacleDataQ.lua:133) and
 * `DefaultRewardPreviewOverride` (ObstacleDataO.lua:136, ObstacleDataQ.lua:32).
 * Every other door inherits ExitDoor, which sets neither.
 */
const hidden: ExitDoorPreview = { hiddenInGame: true };
const shown: ExitDoorPreview = { hiddenInGame: false };
const gameDoorPreviews: Readonly<Record<string, ExitDoorPreview>> = {
  AnomalyAutoExitDoor: hidden,
  ChronosBossDoor: hidden,
  ChronosBossExitDoor: hidden,
  CWTartarusExitDoor: shown,
  EphyraExitBossDoor: shown,
  EphyraExitDoor: shown,
  EphyraExitDoorReturn: hidden,
  EphyraExitDoorReturnNE: hidden,
  ErebusExitDoor: shown,
  ErebusExitDoor_FBoss: shown,
  FieldsBossExitDoor: shown,
  FieldsExitDoor: shown,
  FortressMainDoor: hidden,
  H_PostBossDoor: hidden,
  N_OpeningDoor: shown,
  N_SubRoomDoor: hidden,
  N_SubRoomDoorReturn: hidden,
  OceanusExitDoor: shown,
  OlympusIndoorExitDoor: shown,
  OlympusOutdoorExitDoor: shown,
  PostBossDoor: shown,
  SecretExitDoor: shown,
  ShipsExitDoor: { hiddenInGame: false, defaultArrow: 'ahead' },
  ShipsPostBossDoor: shown,
  TyphonExitDoor: { hiddenInGame: false, defaultArrow: 'up' },
};

const canonical = (preview: ExitDoorPreview) => JSON.stringify(preview);

describe('door preview declarations', () => {
  it('declares each exit type door obstacle preview', () => {
    expect(
      Object.fromEntries(
        catalog.exitTypes.values.map((exitType) => [exitType.key, exitType.preview]),
      ),
    ).toEqual({
      ErebusExitDoor: shown,
      ErebusExitDoor_FBoss: shown,
      PostBossDoor: shown,
      OceanusExitDoor: shown,
      OlympusOutdoorExitDoor: shown,
      OlympusIndoorExitDoor: shown,
      TyphonExitDoor: { hiddenInGame: false, defaultArrow: 'up' },
      FortressMainDoor: hidden,
      FieldsExitDoor: shown,
      FieldsBossExitDoor: shown,
      H_PostBossDoor: hidden,
      ShipsExitDoor: { hiddenInGame: false, defaultArrow: 'ahead' },
      ShipsPostBossDoor: shown,
      CWTartarusExitDoor: shown,
      ChronosBossDoor: hidden,
      ChronosBossExitDoor: hidden,
      N_OpeningDoor: shown,
      EphyraExitDoor: shown,
      EphyraExitDoorReturn: hidden,
      EphyraExitDoorReturnNE: hidden,
      EphyraExitBossDoor: shown,
      N_SubRoomDoor: hidden,
      N_SubRoomDoorReturn: hidden,
      AnomalyAutoExitDoor: hidden,
      // ObstacleData.lua:3468.
      ZagContract: hidden,
      // Its spawned SecretDoor (ObstacleData.lua:3502).
      ChaosExitDoor: hidden,
      SecretExitDoor: shown,
    });
    // A placed door's preview is its own obstacle's.
    for (const [key, preview] of Object.entries(gameDoorPreviews))
      if (catalog.exitTypes.byKey[key] !== undefined)
        expect(catalog.exitTypes.byKey[key]!.preview).toEqual(preview);
  });

  it('gives each room exit the preview of the door obstacle its map places', () => {
    const mismatches = catalog.rooms.values.flatMap((room) => {
      if (room.mapPoints === undefined || room.exits.length === 0) return [];
      const slotDoorIds = new Set(
        room.localChildren.flatMap((child) =>
          child.kind === 'fixedRoomSlots' ? child.slots.map((slot) => slot.physicalDoorId) : [],
        ),
      );
      const mapped = new Set(
        room.mapPoints.exitDoors
          .filter((door) => !slotDoorIds.has(door.id))
          .map((door) => {
            const preview = gameDoorPreviews[door.obstacleName];
            if (preview === undefined) throw new Error(`no game preview for ${door.obstacleName}`);
            return canonical(preview);
          }),
      );
      const declared = new Set(room.exits.map((exit) => canonical(exit.preview)));
      return [...declared].every((preview) => mapped.has(preview)) &&
        [...mapped].every((preview) => declared.has(preview))
        ? []
        : [room.gameName];
    });
    expect(mismatches).toEqual([]);
  });

  it('gives Hub board and side-room doors the preview of their map obstacle', () => {
    const hub = catalog.biomeLayouts.byKey.N?.progression;
    if (hub?.kind !== 'hub') throw new Error('expected the N Hub');
    // The board doors are EphyraExitDoor on the N_Hub map.
    expect(new Set(hub.slots.map((slot) => canonical(slot.doorPreview)))).toEqual(
      new Set([canonical(shown)]),
    );
    const sideDoorGroups = catalog.rooms.values.flatMap((room) =>
      room.localChildren.flatMap((child) => (child.kind === 'fixedRoomSlots' ? [child] : [])),
    );
    expect(sideDoorGroups.length).toBeGreaterThan(0);
    // The side doors are N_SubRoomDoor (ObstacleDataN.lua:393).
    expect(new Set(sideDoorGroups.map((group) => canonical(group.doorPreview)))).toEqual(
      new Set([canonical(hidden)]),
    );
  });

  it('declares the rooms whose preview facts differ for doors into or out of them', () => {
    expect(
      Object.fromEntries(
        catalog.rooms.values.flatMap((room) =>
          room.doorPreview === undefined ? [] : [[room.gameName, room.doorPreview]],
        ),
      ),
    ).toEqual({
      F_Opening01: { arrow: 'up' },
      F_Opening02: { arrow: 'up' },
      F_Opening03: { arrow: 'up' },
      F_PostBoss01: { arrow: 'down' },
      G_Intro: { hiddenInGame: true },
      G_PostBoss01: { arrow: 'down' },
      H_Intro: { hiddenInGame: true },
      H_PostBoss01: { arrow: 'down' },
      I_Intro: { hiddenInGame: true },
      N_Opening01: { hiddenInGame: true },
      N_Hub: { hiddenInGame: true },
      N_PostBoss01: { arrow: 'ahead' },
      O_Intro: { hiddenInGame: true },
      O_PostBoss01: { arrow: 'ahead' },
      P_Intro: { hiddenInGame: true },
      P_PostBoss01: { arrow: 'ahead' },
      Q_Intro: { hiddenInGame: true },
      Q_Combat10: { exitsDrawDefaultArrow: true },
      Q_Combat11: { exitsDrawDefaultArrow: true },
      Dream_PostBoss01: { arrow: 'up' },
      Dream_PostBoss02: { arrow: 'up' },
      Dream_PostBoss03: { arrow: 'up' },
    });
  });

  it('marks only Enshrouded as hiding door rewards', () => {
    expect(
      catalog.chaos.curses.values
        .filter((curse) => curse.hidesDoorRewards === true)
        .map((curse) => curse.key),
    ).toEqual(['ChaosHiddenRoomRewardCurse']);
  });

  it('requires a NextRoomSet room to declare its arrow unless it is hidden', () => {
    const input = cloneCatalogInput();
    const postBoss = requireRoom(input, 'F_PostBoss01') as { doorPreview?: unknown };
    delete postBoss.doorPreview;
    expect(() => createCatalog(input)).toThrow(/NextRoomSet room must declare the arrow/);
  });

  it('keeps the editor-hidden exits hidden in game', () => {
    const input = cloneCatalogInput();
    const contract = input.exitTypes.find((exitType) => exitType.key === 'ZagContract') as {
      preview?: unknown;
    };
    delete contract.preview;
    expect(() => createCatalog(input)).toThrow(/hidden reward preview must be hidden in game/);
  });
});
