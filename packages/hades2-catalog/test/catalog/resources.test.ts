import { describe, expect, it } from 'vitest';

import { CatalogContractError, catalog, createCatalog } from '@run-planner/hades2-catalog';
import { cloneCatalogInput } from './support/catalog-input';

const families = ['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const;
const chaosFamilies = ['Pickaxe', 'Shovel', 'Fishing'] as const;
const ordinaryFamiliesWithoutFishing = ['Pickaxe', 'Exorcism', 'Shovel'] as const;

const fFishingDisabled = [
  'F_MiniBoss01',
  'F_MiniBoss02',
  'F_Combat02',
  'F_Combat03',
  'F_Combat09',
  'F_Combat22',
  'F_Boss01',
  'F_PostBoss01',
] as const;
const hFishingDisabled = [
  'H_MiniBoss01',
  'H_Combat05',
  'H_Combat09',
  'H_Combat13',
  'H_Boss01',
  'H_Boss02',
] as const;
const iFishingDisabled = [
  'I_Combat02',
  'I_Combat03',
  'I_Combat04',
  'I_Combat05',
  'I_Combat08',
  'I_Combat09',
  'I_Combat15',
  'I_Combat16',
  'I_Combat18',
  'I_Combat20',
  'I_Combat21',
  'I_Combat22',
  'I_MiniBoss01',
  'I_Story01',
] as const;
const nFishingEnabled = [
  'N_Opening01',
  'N_Shop01',
  'N_PreBoss01',
  'N_Combat16',
  'N_Story01',
] as const;
const sourceResourceExceptionsOutsideCatalog = ['I_MiniBoss03'] as const;
const oFishingEnabled = [
  'O_Intro',
  'O_Boss01',
  'O_Devotion01',
  'O_Reprieve01',
  'O_Story01',
] as const;
const pFishingDisabled = [
  'P_Combat02',
  'P_Combat04',
  'P_Combat08',
  'P_Combat09',
  'P_Combat12',
  'P_Combat18',
  'P_Combat19',
  'P_MiniBoss01',
  'P_MiniBoss02',
  'P_Boss01',
] as const;
const chaosRooms = [
  'Chaos_01',
  'Chaos_02',
  'Chaos_03',
  'Chaos_04',
  'Chaos_05',
  'Chaos_06',
] as const;
const roomsWithNoResourceFamilies = [
  'B_Combat01',
  'B_Combat05',
  'B_Combat06',
  'B_Combat07',
  'B_Combat08',
  'B_Combat10',
  'B_Combat21',
  'C_Boss01',
  'Dream_PostBoss01',
  'Dream_PostBoss02',
  'Dream_PostBoss03',
  'G_Boss01',
  'G_Boss02',
  'H_Boss02',
  'H_PostBoss01',
  'N_Hub',
  'O_PostBoss01',
  'Q_Boss01',
  'Q_Boss02',
] as const;
const roomsIgnoringBiomeLimit = [
  'F_Reprieve01',
  'F_Story01',
  'G_Reprieve01',
  'G_Story01',
  'N_Story01',
  'O_Reprieve01',
  'O_Story01',
  ...chaosRooms,
] as const;

// The rooms whose own Shovel and Pickaxe requirements have no SumPrevRooms terms (BaseChaos aside).
const roomsWithUnspacedPickaxeAndShovel = [
  'F_Story01',
  'G_Story01',
  'H_Bridge01',
  'I_Story01',
  'N_Story01',
  'O_Story01',
  'P_Story01',
] as const;

const input = cloneCatalogInput;

describe('selected resource-success catalog facts', () => {
  it('owns the exact family-to-hidden-trait and element mapping', () => {
    const rules = catalog.rooms.byKey.F_Combat01?.resourcePointSupport.rules;
    expect(rules).toMatchObject({
      Pickaxe: { grantedTraitKey: 'FireEssence', element: 'Fire', sameFamilyLookback: 4 },
      Exorcism: { grantedTraitKey: 'AirEssence', element: 'Air', sameFamilyLookback: 6 },
      Shovel: { grantedTraitKey: 'EarthEssence', element: 'Earth', sameFamilyLookback: 4 },
      Fishing: { grantedTraitKey: 'WaterEssence', element: 'Water', sameFamilyLookback: 5 },
    });
  });

  it('names the upgraded tool each family grants its element with', () => {
    expect(catalog.resourceElementTools).toEqual({
      Pickaxe: 'ToolPickaxe2',
      Exorcism: 'ToolExorcismBook2',
      Shovel: 'ToolShovel2',
      Fishing: 'ToolFishingRod2',
    });
    const raw = input();
    const shared = {
      ...raw,
      resourceElementTools: { ...raw.resourceElementTools, Shovel: 'ToolPickaxe2' },
    };
    expect(() => createCatalog(shared)).toThrow('must not share a tool between families');
  });

  it('normalizes normal, H, N, and Chaos spacing plus source overrides', () => {
    const normal = catalog.rooms.byKey.F_Combat01?.resourcePointSupport;
    const h = catalog.rooms.byKey.H_Combat01?.resourcePointSupport;
    const n = catalog.rooms.byKey.N_Combat01?.resourcePointSupport;
    const chaos = catalog.rooms.byKey.Chaos_01?.resourcePointSupport;
    expect(normal?.families).toEqual(families);
    // The accumulation branch keeps a longer window from each family's pair.
    const paired = {
      Pickaxe: 'Shovel',
      Exorcism: 'Fishing',
      Shovel: 'Pickaxe',
      Fishing: 'Exorcism',
    };
    const window = (same: number, pair: number, other: number) => (family: string, to: string) =>
      family === to ? same : paired[family as keyof typeof paired] === to ? pair : other;
    for (const family of families) {
      for (const other of families) {
        expect(normal?.rules[family].crossFamilyLookback[other]).toBe(
          window(0, 2, 1)(family, other),
        );
        expect(h?.rules[family].crossFamilyLookback[other]).toBe(window(0, 1, 1)(family, other));
        expect(n?.rules[family].crossFamilyLookback[other]).toBe(window(0, 5, 3)(family, other));
        expect(chaos?.rules[family].crossFamilyLookback[other]).toBe(0);
      }
      expect(h?.rules[family].sameFamilyLookback).toBe(2);
      // Exorcism alone needs the room left before entry at BiomeDepthCache 2.
      for (const support of [normal, h, n])
        expect(support?.rules[family].minimumBiomeDepth).toBe(
          family === 'Exorcism' ? 2 : undefined,
        );
      expect(chaos?.rules[family].minimumBiomeDepth).toBeUndefined();
    }
    expect(n?.rules).toMatchObject({
      Pickaxe: { sameFamilyLookback: 12 },
      Exorcism: { sameFamilyLookback: 16 },
      Shovel: { sameFamilyLookback: 12 },
      Fishing: { sameFamilyLookback: 14 },
    });
    expect(chaos).toMatchObject({
      families: chaosFamilies,
      capacity: 'allTools',
      ignoresBiomeLimit: true,
      ignoredByLaterRooms: true,
    });
    expect(normal?.excludedRouteKeys).toEqual(['Dream', 'FreshFile']);
    expect(h?.excludedRouteKeys).toEqual(['Dream', 'FreshFile']);
    expect(n?.excludedRouteKeys).toEqual(['Dream']);
    expect(chaos?.excludedRouteKeys).toEqual(['Dream']);
    expect(catalog.rooms.byKey.O_Combat01?.resourcePointSupport.excludedRouteKeys).toEqual([
      'Dream',
    ]);
  });

  it('drops Pickaxe and Shovel spacing only where a room overrides them without SumPrevRooms', () => {
    const unspacedFamilies = ['Pickaxe', 'Shovel'] as const;
    // Each room's ordinary sibling of the same spacing profile.
    const siblings: Record<(typeof roomsWithUnspacedPickaxeAndShovel)[number], string> = {
      F_Story01: 'F_Combat01',
      G_Story01: 'G_Combat01',
      H_Bridge01: 'H_Combat01',
      I_Story01: 'I_Combat01',
      N_Story01: 'N_Combat01',
      O_Story01: 'O_Combat01',
      P_Story01: 'P_Combat01',
    };
    const unspaced = (gameName: string, family: (typeof families)[number]) => {
      const rule = catalog.rooms.byKey[gameName]?.resourcePointSupport.rules[family];
      return (
        rule?.sameFamilyLookback === 0 &&
        families.every((other) => rule.crossFamilyLookback[other] === 0)
      );
    };
    const chaos = new Set<string>(chaosRooms);
    expect(
      catalog.rooms.values
        .filter((room) => !chaos.has(room.gameName))
        .flatMap((room) =>
          families
            .filter((family) => unspaced(room.gameName, family))
            .map((family) => `${room.gameName}:${family}`),
        )
        .sort(),
    ).toEqual(
      roomsWithUnspacedPickaxeAndShovel
        .flatMap((gameName) => unspacedFamilies.map((family) => `${gameName}:${family}`))
        .sort(),
    );
    for (const [gameName, sibling] of Object.entries(siblings)) {
      const rules = catalog.rooms.byKey[gameName]?.resourcePointSupport.rules;
      const siblingRules = catalog.rooms.byKey[sibling]?.resourcePointSupport.rules;
      expect(rules?.Exorcism).toEqual(siblingRules?.Exorcism);
      expect(rules?.Fishing).toEqual(siblingRules?.Fishing);
    }
  });

  it('matches every source-enumerated room support and capacity exception', () => {
    const namesWithFishing = (prefix: string) =>
      catalog.rooms.values
        .filter(
          (room) =>
            room.gameName.startsWith(prefix) &&
            room.resourcePointSupport.families.includes('Fishing'),
        )
        .map((room) => room.gameName)
        .sort();
    const namesWithoutFishing = (prefix: string) =>
      catalog.rooms.values
        .filter(
          (room) =>
            room.gameName.startsWith(prefix) &&
            !room.resourcePointSupport.families.includes('Fishing'),
        )
        .map((room) => room.gameName)
        .sort();
    const sorted = (values: readonly string[]) => [...values].sort();

    expect(namesWithoutFishing('F_')).toEqual(sorted(fFishingDisabled));
    expect(namesWithoutFishing('G_')).toEqual(['G_Boss01', 'G_Boss02']);
    expect(namesWithoutFishing('H_')).toEqual(sorted([...hFishingDisabled, 'H_PostBoss01']));
    expect(namesWithoutFishing('I_')).toEqual(sorted(iFishingDisabled));
    expect(namesWithFishing('N_')).toEqual(sorted(nFishingEnabled));
    expect(namesWithFishing('O_')).toEqual(sorted([...oFishingEnabled, 'O_Boss02']));
    expect(namesWithoutFishing('P_')).toEqual(sorted(pFishingDisabled));
    // Q_Combat12-16 inherit HasFishingPoint, but their maps place no FishingPoint.
    expect(namesWithoutFishing('Q_')).toEqual(
      sorted([
        'Q_Boss01',
        'Q_Boss02',
        'Q_Combat03',
        'Q_Combat08',
        'Q_Combat12',
        'Q_Combat13',
        'Q_Combat14',
        'Q_Combat15',
        'Q_Combat16',
      ]),
    );

    for (const gameName of nFishingEnabled)
      expect(catalog.rooms.byKey[gameName]?.resourcePointSupport.families).toEqual(families);
    for (const gameName of oFishingEnabled)
      expect(catalog.rooms.byKey[gameName]?.resourcePointSupport.families).toEqual(families);
    for (const gameName of sourceResourceExceptionsOutsideCatalog)
      expect(catalog.rooms.byKey[gameName]).toBeUndefined();
    expect(catalog.rooms.byKey.N_Combat08?.resourcePointSupport.families).toEqual([
      'Pickaxe',
      'Shovel',
    ]);
    expect(catalog.rooms.byKey.P_Combat09?.resourcePointSupport.families).toEqual([
      'Pickaxe',
      'Shovel',
    ]);
    expect(catalog.rooms.byKey.I_MiniBoss02?.resourcePointSupport.families).toEqual(families);

    expect(
      catalog.rooms.values
        .filter((room) => room.resourcePointSupport.families.length === 0)
        .map((room) => room.gameName)
        .sort(),
    ).toEqual(sorted(roomsWithNoResourceFamilies));
    for (const gameName of fFishingDisabled)
      expect(catalog.rooms.byKey[gameName]?.resourcePointSupport.families).toEqual(
        ordinaryFamiliesWithoutFishing,
      );
    for (const gameName of hFishingDisabled.filter((gameName) => gameName !== 'H_Boss02'))
      expect(catalog.rooms.byKey[gameName]?.resourcePointSupport.families).toEqual(
        ordinaryFamiliesWithoutFishing,
      );
    for (const gameName of pFishingDisabled.filter((gameName) => gameName !== 'P_Combat09'))
      expect(catalog.rooms.byKey[gameName]?.resourcePointSupport.families).toEqual(
        ordinaryFamiliesWithoutFishing,
      );
    for (const gameName of chaosRooms)
      expect(catalog.rooms.byKey[gameName]?.resourcePointSupport).toMatchObject({
        families: chaosFamilies,
        capacity: 'allTools',
        ignoresBiomeLimit: true,
      });

    expect(
      catalog.rooms.values
        .filter((room) => room.resourcePointSupport.capacity === 'allTools')
        .map((room) => room.gameName)
        .sort(),
    ).toEqual(sorted(chaosRooms));
    expect(
      catalog.rooms.values
        .filter((room) => room.resourcePointSupport.ignoresBiomeLimit === true)
        .map((room) => room.gameName)
        .sort(),
    ).toEqual(sorted(roomsIgnoringBiomeLimit));
    // Only BaseChaos sets ResourcePointsIgnoredByBiomeRequirements (RoomDataChaos.lua:17).
    expect(
      catalog.rooms.values
        .filter((room) => room.resourcePointSupport.ignoredByLaterRooms === true)
        .map((room) => room.gameName)
        .sort(),
    ).toEqual(sorted(chaosRooms));
  });

  it('publishes a closed four-family rule record for every room', () => {
    for (const room of catalog.rooms.values) {
      expect(room.resourcePointSupport.excludedRouteKeys).toEqual(
        ['F', 'G', 'H', 'I'].includes(room.roomSetKey) ? ['Dream', 'FreshFile'] : ['Dream'],
      );
      expect(Object.keys(room.resourcePointSupport.rules).sort()).toEqual([...families].sort());
      for (const family of families) {
        expect(
          Object.keys(room.resourcePointSupport.rules[family].crossFamilyLookback).sort(),
        ).toEqual([...families].sort());
      }
    }
  });

  it("declares each room's Shovel and Pickaxe force branches from its force requirements", () => {
    const familiar = (familiarKey: string) => ({ kind: 'familiar', familiarKey });
    const lastRun = (realm: string, enteredRoomKey: string, resourceKey: string) => ({
      kind: 'lastRun',
      realm,
      enteredRoomKey,
      resourceKey,
    });
    const bossArea = (realm: string, entered: string, seed: string, ore: string) => ({
      Shovel: [lastRun(realm, entered, seed)],
      Pickaxe: [lastRun(realm, entered, ore)],
    });
    const familiars = { Shovel: [familiar('HoundFamiliar')], Pickaxe: [familiar('RavenFamiliar')] };
    const either = (realm: string, entered: string, seed: string, ore: string) => ({
      Shovel: [familiar('HoundFamiliar'), lastRun(realm, entered, seed)],
      Pickaxe: [familiar('RavenFamiliar'), lastRun(realm, entered, ore)],
    });
    const f = bossArea('Underworld', 'F_PreBoss01', 'PlantFNightshadeSeed', 'OreFSilver');
    const n = bossArea('Surface', 'N_PreBoss01', 'PlantNGarlicSeed', 'OreNBronze');
    const o = bossArea('Surface', 'O_PreBoss01', 'PlantOMandrakeSeed', 'OreOIron');
    // F_Opening01 and N_PreHub01 force only on lifetime totals a mature profile never has.
    expect(
      Object.fromEntries(
        catalog.rooms.values.flatMap((room) =>
          room.resourcePointSupport.forcedPoints === undefined
            ? []
            : [[room.gameName, room.resourcePointSupport.forcedPoints]],
        ),
      ),
    ).toEqual({
      F_Boss01: f,
      F_Boss02: f,
      G_PreBoss01: bossArea('Underworld', 'G_PreBoss01', 'PlantGCattailSeed', 'OreGLime'),
      H_PreBoss01: either('Underworld', 'H_PreBoss01', 'PlantHWheatSeed', 'OreHGlassrock'),
      I_PreBoss01: familiars,
      I_PreBoss02: familiars,
      I_Boss01: bossArea('Underworld', 'I_Boss01', 'PlantIPoppySeed', 'OreIMarble'),
      N_Boss01: n,
      N_Boss02: n,
      O_Boss01: o,
      O_Boss02: o,
      P_PreBoss01: familiars,
      P_Boss01: bossArea('Surface', 'P_PreBoss01', 'PlantPOliveSeed', 'OrePAdamant'),
      Q_PreBoss01: either('Surface', 'Q_PreBoss01', 'PlantQSnakereedSeed', 'OreQScales'),
    });
  });

  it('validates force branches against the room, the familiars and the rooms', () => {
    const forcing = (forcedPoints: unknown) => {
      const base = input();
      return {
        ...base,
        rooms: base.rooms.map((room) =>
          room.gameName === 'F_Boss01'
            ? ({
                ...room,
                resourcePointSupport: { ...room.resourcePointSupport, forcedPoints },
              } as never)
            : room,
        ),
      };
    };
    const valid = { kind: 'familiar', familiarKey: 'HoundFamiliar' };
    expect(() => createCatalog(forcing({ Shovel: [valid] }))).not.toThrow();
    for (const [forcedPoints, message] of [
      [{}, 'must force at least one family'],
      [{ Exorcism: [valid] }, 'only Shovel and Pickaxe points can be forced'],
      [{ Shovel: [] }, 'must declare at least one branch'],
      [
        { Shovel: [{ kind: 'familiar', familiarKey: 'NoFamiliar' }] },
        'unknown familiar NoFamiliar',
      ],
      [
        {
          Shovel: [
            {
              kind: 'lastRun',
              realm: 'Underworld',
              enteredRoomKey: 'F_Nowhere',
              resourceKey: 'Ore',
            },
          ],
        },
        'unknown room F_Nowhere',
      ],
      [
        {
          Shovel: [
            {
              kind: 'lastRun',
              realm: 'Elsewhere',
              enteredRoomKey: 'F_PreBoss01',
              resourceKey: 'Ore',
            },
          ],
        },
        'must name the realm, the entered room and the resource',
      ],
    ] as const)
      expect(() => createCatalog(forcing(forcedPoints))).toThrow(message);
    // A forced family must be one the room hosts.
    const base = input();
    const hostless = {
      ...base,
      rooms: base.rooms.map((room) =>
        room.gameName === 'F_Boss01'
          ? ({
              ...room,
              resourcePointSupport: {
                ...room.resourcePointSupport,
                families: ['Pickaxe', 'Exorcism'],
                forcedPoints: { Shovel: [valid] },
              },
            } as never)
          : room,
      ),
    };
    expect(() => createCatalog(hostless)).toThrow('must be a family the room hosts');
  });

  it('requires each raw room to declare closed resource support', () => {
    const missingBase = input();
    const missing = {
      ...missingBase,
      rooms: missingBase.rooms.map((room, index) =>
        index === 0 ? ({ ...room, resourcePointSupport: undefined } as never) : room,
      ),
    };
    expect(() => createCatalog(missing)).toThrow(CatalogContractError);

    const invalidSupport = (
      mutate: (support: Record<string, unknown>) => Record<string, unknown>,
    ) => {
      const base = input();
      return {
        ...base,
        rooms: base.rooms.map((room, index) =>
          index === 0
            ? ({
                ...room,
                resourcePointSupport: mutate(room.resourcePointSupport as never),
              } as never)
            : room,
        ),
      };
    };
    expect(() => createCatalog(invalidSupport((support) => ({ ...support, extra: true })))).toThrow(
      CatalogContractError,
    );
    expect(() =>
      createCatalog(
        invalidSupport((support) => ({
          ...support,
          families: [...(support.families as readonly string[]), 'UnknownTool'],
        })),
      ),
    ).toThrow(CatalogContractError);
    expect(() =>
      createCatalog(
        invalidSupport((support) => ({ ...support, families: ['Pickaxe', 'Pickaxe'] })),
      ),
    ).toThrow(CatalogContractError);
    expect(() =>
      createCatalog(invalidSupport((support) => ({ ...support, capacity: 'unknown-capacity' }))),
    ).toThrow(CatalogContractError);
    expect(() =>
      createCatalog(invalidSupport((support) => ({ ...support, ignoresBiomeLimit: false }))),
    ).toThrow(CatalogContractError);
    expect(() =>
      createCatalog(invalidSupport((support) => ({ ...support, ignoredByLaterRooms: false }))),
    ).toThrow(CatalogContractError);
    const exorcismDepth = (minimumBiomeDepth: number) =>
      invalidSupport((support) => {
        const rules = support.rules as Record<string, Record<string, unknown>>;
        return {
          ...support,
          rules: { ...rules, Exorcism: { ...rules.Exorcism, minimumBiomeDepth } },
        };
      });
    expect(() => createCatalog(exorcismDepth(0))).toThrow(
      'must be a positive integer when present',
    );
    expect(() => createCatalog(exorcismDepth(1.5))).toThrow(CatalogContractError);
  });
});
