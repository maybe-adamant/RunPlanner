import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunRecord } from '../src/run-record';
import { projectFromRunRecord, type RunImport } from '../src/import';
import {
  fixture,
  occurrence,
  reward,
  expectReachesLastRoom,
  throughRoom,
} from './support/run-import';

describe('run import route support', () => {
  it('stops a Dream run whose visited biomes are no legal Dream itinerary', () => {
    // A Dream run never starts in N.
    const record = fixture('surface');
    const result = projectFromRunRecord(catalog, {
      ...record,
      route: { ...record.route, dream: true },
    });
    expect(result.kind === 'stopped' && result.stop).toEqual({
      area: 'dream',
      code: 'unsupportedRoute',
    });
    expect(result.report.entries).toEqual([{ area: 'dream', reason: 'stopped' }]);
  });

  it('stops before the first room when the recorded weapon and aspect are refused', () => {
    // The Hub weapon beside an installed aspect of another weapon: no default kit stands in.
    const record = fixture('underworld-933');
    const result = projectFromRunRecord(catalog, {
      ...record,
      loadout: { ...record.loadout, weapon: 'WeaponTorch' },
    });
    const route = { kind: 'route', routeKey: result.project.route.routeKey };
    expect(result.kind === 'stopped' && result.stop).toEqual({
      area: 'loadout',
      code: 'refused',
      address: route,
      record: { roomIndex: 0, visit: 0 },
    });
    expect(result.report.entries.filter((entry) => entry.area === 'loadout')).toEqual([
      {
        area: 'loadout',
        reason: 'refused',
        address: route,
        applied: {
          kind: 'ReplaceRouteLoadout',
          route,
          weaponKey: 'WeaponTorch',
          aspectKey: 'AxePerfectCriticalAspect',
        },
      },
      { area: 'loadout', reason: 'stopped', address: route, record: { roomIndex: 0, visit: 0 } },
    ]);
    expect(new Set(result.report.rooms?.map((room) => room.verdict))).toEqual(
      new Set(['unchecked']),
    );
  });

  it("imports a recorded loadout equal to the route's default as satisfied", () => {
    // Each loadout command changes nothing: the plan already holds the recorded kit.
    const record = fixture('underworld-933');
    const result = projectFromRunRecord(catalog, {
      ...throughRoom(record, 1),
      loadout: {
        ...record.loadout,
        weapon: 'WeaponStaffSwing',
        aspect: { ...record.loadout.aspect!, name: 'BaseStaffAspect' },
        familiar: { ...record.loadout.familiar!, name: 'FrogFamiliar' },
        keepsake: { ...record.loadout.keepsake!, name: 'ManaOverTimeRefundKeepsake' },
      },
    });
    expect(result.project.route.loadout).toMatchObject({
      weaponKey: 'WeaponStaffSwing',
      aspectKey: 'BaseStaffAspect',
      familiarKey: 'FrogFamiliar',
      startingKeepsakeKey: 'ManaOverTimeRefundKeepsake',
    });
    expect(result.kind === 'stopped' && result.stop.area).not.toBe('loadout');
    expect(
      result.report.entries.filter(
        (entry) => entry.area === 'loadout' && entry.reason === 'refused',
      ),
    ).toEqual([]);
    expect(result.report.rooms?.[0]?.verdict).not.toBe('unchecked');
  });

  it("routes a profile's first attempt, whose run count is zero, to the Fresh File route", () => {
    const record = fixture('underworld-933');
    const result = projectFromRunRecord(catalog, {
      ...record,
      run: { ...record.run, runCount: 0 },
      route: { ...record.route, biomes: ['F'] },
      rooms: record.rooms.slice(0, 3),
    });
    expect(result.project.route.routeKey).toBe('FreshFile');
    // The route fixes the whole loadout, so the record's weapon, keepsake and Arcana author nothing.
    expect(record.loadout.keepsake).toBeDefined();
    expect(result.report.entries.filter((entry) => entry.area === 'loadout')).toEqual([]);
    expect(result.project.route.loadout).toMatchObject({
      weaponKey: null,
      startingKeepsakeKey: null,
      manualArcanaKeys: [],
    });
  });

  describe('of the recorded fresh first attempt', () => {
    let imported: RunImport;
    beforeAll(() => {
      imported = projectFromRunRecord(catalog, fixture('fresh'));
    });

    it('routes it to Fresh File, authoring no loadout', () => {
      expect(imported.project.route.routeKey).toBe('FreshFile');
      expect(imported.report.entries.filter((entry) => entry.area === 'loadout')).toEqual([]);
    });

    // The opening's unspawned Boon roll leaves RunProgress one Boon short and
    // counts a RunProgress room, so F_Combat07's MetaProgress doors are accepted.
    it('imports it as the saves show it', () => {
      expect(imported.report.rooms?.slice(0, 2).map((room) => room.verdict)).toEqual([
        'accepted',
        'accepted',
      ]);
      expectReachesLastRoom(imported);
    });
  });

  it("buys nothing at the fresh attempt's untouched Shops and reaches Oceanus as the saves show it", () => {
    // Each Shop's boon is a god already picked up on this new file (Apollo at r7, Aphrodite at r17).
    const imported = projectFromRunRecord(catalog, fixture('fresh-oceanus'));
    expect(imported.report.rooms?.slice(0, 21).map((room) => room.verdict)).not.toContain(
      'mismatch',
    );
    expect(imported.report.rooms?.slice(0, 21).map((room) => room.verdict)).not.toContain(
      'unchecked',
    );
    // The run died in G_Combat17 before its Apollo boon was taken: the plan ends before it.
    expect(imported).toMatchObject({
      kind: 'complete',
      report: { end: { cause: 'death', record: { roomIndex: 20 } } },
    });
    // F_PostBoss01's Well stock never spawned on this new file; an unspawned Well blocks nothing.
    expect(fixture('fresh-oceanus').rooms[13]).toMatchObject({
      name: 'F_PostBoss01',
      store: { kind: 'well', spawned: false },
    });
    const postboss = imported.project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((entry) => entry.gameName === 'F_PostBoss01');
    expect(postboss).toBeDefined();
    expect(postboss!.stygianWell).toBeUndefined();
  });

  it('refuses a record an older recorder wrote without entry saves, importing nothing', () => {
    const record = fixture('underworld-933');
    const result = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map(({ entry: _entry, ...room }) => {
        void _entry;
        return room;
      }),
    });
    expect(result.kind === 'stopped' && result.stop).toEqual({
      area: 'route',
      code: 'recordPredatesEntrySaves',
    });
    expect(result.report.entries).toEqual([{ area: 'route', reason: 'recordPredatesEntrySaves' }]);
    expect(result.project.route.biomes.every((biome) => biome.topology == null)).toBe(true);
  });

  it('stops a run on a route the catalog does not declare', () => {
    const record = fixture('surface');
    const result = projectFromRunRecord(catalog, {
      ...record,
      route: { biomes: ['Z'], dream: false },
    });
    expect(result.kind).toBe('stopped');
    expect(result.report.entries).toEqual([{ area: 'route', reason: 'stopped' }]);
  });
});

describe('run import door assignment', () => {
  /** Erebus through its PostBoss, the Preboss's recorded Shop door renumbered above its other door. */
  function erebusWithHighShopDoor(): RunRecord {
    const record = fixture('underworld-933');
    return {
      ...record,
      route: { biomes: ['F'], dream: false },
      rooms: record.rooms.slice(0, 14).map((room, index) =>
        index === 10
          ? {
              ...room,
              doors: room.doors.map((door) =>
                door.reward?.type === 'Shop' ? { ...door, door: 593390 } : door,
              ),
            }
          : room,
      ),
    };
  }

  it("takes the twin door whose god the next room's reward names", () => {
    // F_Combat06's two doors both lead to F_Combat04; here both are god doors, and the
    // Poseidon door, listed second, was taken.
    const record = fixture('underworld-930');
    const rooms = record.rooms.slice(0, 14).map((room, index) =>
      index === 1
        ? {
            ...room,
            doors: [
              {
                door: 560571,
                room: 'F_Combat04',
                reward: { type: 'Boon', lootName: 'AresUpgrade' },
              },
              {
                door: 560573,
                room: 'F_Combat04',
                reward: { type: 'Boon', lootName: 'PoseidonUpgrade' },
              },
            ],
          }
        : room,
    );
    const { exit: _exit, ...last } = rooms[13]!;
    void _exit;
    const imported = projectFromRunRecord(catalog, {
      ...record,
      route: { biomes: ['F'], dream: false },
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [...rooms.slice(0, 13), last],
    });
    expect(reward(imported.project, 'F-r2').offer).toMatchObject({
      payload: { source: 'PoseidonUpgrade' },
    });
    expect(reward(imported.project, 'F-r1-d560571').offer).toMatchObject({
      payload: { source: 'AresUpgrade' },
    });
  });

  it('maps the recorded Shop door to the takeover Shop target whatever its id', () => {
    const imported = projectFromRunRecord(catalog, erebusWithHighShopDoor());
    expect(imported.kind).toBe('complete');
    expect(occurrence(imported.project, 'F-r11').state.kind).toBe('shop');
    expect(reward(imported.project, 'F-r10-d593382').offer).toEqual({
      rewardType: 'MaxManaDrop',
    });
  });

  /**
   * The Circe capture's Oceanus through its Preboss: G_Combat03's doors offered two Anomaly
   * maps to B_Combat05 and one to B_Combat06, and its Gift door's map was entered and left
   * without its reward. `collected` picks the reward up there.
   */
  function oceanusWithAnomalyDoors(collected = false): RunRecord {
    const record = throughRoom(fixture('underworld-circe'), ANOMALY);
    return {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === ANOMALY && collected ? { ...room, uses: { GiftDrop: 1 } } : room,
      ),
    };
  }
  const ANOMALY = 21;

  it('authors Anomaly doors as displaced G targets switched to their recorded maps', () => {
    const imported = projectFromRunRecord(catalog, oceanusWithAnomalyDoors());
    expect(imported.kind).toBe('complete');
    expect(imported.report.rooms?.slice(20, 22).map((room) => room.verdict)).toEqual([
      'accepted',
      'accepted',
    ]);
    // Its reward was left behind, so the entered map's challenge failed.
    const entered = occurrence(imported.project, 'G-r21');
    expect(entered.gameName).toBe('B_Combat05');
    expect(entered.state).toMatchObject({ kind: 'anomaly', success: false });
    // An Anomaly only offered was never fought: its outcome stays unanswered.
    for (const [door, map] of [
      ['G-r20-d558528', 'B_Combat05'],
      ['G-r20-d568708', 'B_Combat06'],
    ] as const) {
      expect(occurrence(imported.project, door).gameName).toBe(map);
      expect(occurrence(imported.project, door).state).toMatchObject({
        kind: 'anomaly',
        success: null,
      });
    }
    expect(occurrence(imported.project, 'G-r22').gameName).toBe('G_PreBoss01');
    // The displaced G rooms are never created and leave no trace, so they go unreported.
    expect(
      imported.report.entries.filter(
        (entry) => entry.area === 'doors' && entry.record?.roomIndex === 20,
      ),
    ).toEqual([]);
  });

  it('refuses an Anomaly door recorded before the depth the game allows one', () => {
    // G_Combat19 is only the second Oceanus room; its untaken door is recorded as an Anomaly map.
    const record = throughRoom(fixture('underworld-circe'), 16);
    const early: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 15
          ? {
              ...room,
              doors: room.doors?.map((door) =>
                door.door === 777356 ? { ...door, room: 'B_Combat01' } : door,
              ),
            }
          : room,
      ),
    };
    const imported = projectFromRunRecord(catalog, early);
    const door = occurrence(imported.project, 'G-r15-d777356');
    expect(door.anomalyReplacement).toBeUndefined();
    expect(door.gameName).toMatch(/^G_Combat/);
    expect(
      imported.report.entries.filter(
        (entry) => entry.area === 'doors' && entry.record?.roomIndex === 15,
      ),
    ).toEqual([
      expect.objectContaining({
        reason: 'refused',
        record: { roomIndex: 15, visit: 0, door: 777356 },
      }),
    ]);
  });

  it("succeeds the entered Anomaly's challenge whose reward the Artificer transformed", () => {
    // Run 1069's G_Combat07, whose reward the Artificer turned into a RoomMoneyDrop, as if its
    // door had been a B_Combat05 Anomaly map: one exit, so its second door's draw never left
    // the store. No use names the room's own reward, so only the solve tells success.
    const map = fixture('underworld-circe').rooms[ANOMALY]!;
    const record = throughRoom(fixture('underworld-1069'), 21);
    const transformed: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === 20)
          return {
            ...room,
            doors: room.doors?.map((door) =>
              door.door === 568792 ? { ...door, room: map.name } : door,
            ),
            exit: map.name,
          };
        if (index === 21)
          return {
            ...room,
            name: map.name,
            encounters: map.encounters,
            ...(map.kills === undefined ? {} : { kills: map.kills }),
            doors: [{ door: 554466, room: 'G_PreBoss01', reward: { type: 'Shop' } }],
          };
        if (index !== 22 || room.entry?.rewardStores?.RunProgress === undefined) return room;
        const stores = room.entry.rewardStores;
        return {
          ...room,
          entry: {
            ...room.entry,
            rewardStores: { ...stores, RunProgress: { ...stores.RunProgress, MaxManaDrop: 5 } },
          },
        };
      }),
    };
    expect(transformed.rooms[21]?.uses).not.toHaveProperty('MetaCardPointsCommonBigDrop');
    const imported = projectFromRunRecord(catalog, transformed, { previousRuns: {} });
    expect(imported.kind).toBe('complete');
    expect(imported.report.rooms?.[21]?.verdict).toBe('accepted');
    expect(occurrence(imported.project, 'G-r21').state).toMatchObject({
      kind: 'anomaly',
      success: true,
      reward: { dispositionByAcquisitionRole: { self: { kind: 'artificer' } } },
    });
  });
});
