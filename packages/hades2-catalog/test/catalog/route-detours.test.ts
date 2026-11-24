import { CatalogContractError, createCatalog } from '@run-planner/hades2-catalog';
import { declarations, type RawCatalogInput } from '../../src/declarations';
import { cloneCatalogInput } from './support/catalog-input';
import { describe, expect, it } from 'vitest';

const anomalyRoomGameNames = [
  'B_Combat01',
  'B_Combat05',
  'B_Combat06',
  'B_Combat07',
  'B_Combat08',
  'B_Combat10',
  'B_Combat21',
] as const;

const anomalyTargets = Array.from(
  { length: 20 },
  (_, index) => `G_Combat${String(index + 1).padStart(2, '0')}`,
);

const zagreusSources = [
  ['F_Shop01', ['ErebusExitDoor', 'ErebusExitDoor']],
  ['G_Shop01', ['OceanusExitDoor', 'OceanusExitDoor']],
  ['O_Shop01', ['ShipsExitDoor']],
  ['P_Shop01', ['OlympusIndoorExitDoor', 'OlympusOutdoorExitDoor']],
] as const;

const chaosSpawnSources = [
  'N_Opening01',
  'F_Opening01',
  'F_Opening02',
  'F_Opening03',
  'F_Combat01',
  'F_Combat02',
  'F_Combat03',
  'F_Combat04',
  'F_Combat05',
  'F_Combat06',
  'F_Combat07',
  'F_Combat08',
  'F_Combat09',
  'F_Combat10',
  'F_Combat11',
  'F_Combat12',
  'F_Combat13',
  'F_Combat14',
  'F_Combat15',
  'F_Combat16',
  'F_Combat17',
  'F_Combat18',
  'F_Combat19',
  'F_Combat20',
  'F_Combat21',
  'F_Combat22',
  'F_Story01',
  'F_Reprieve01',
  'F_Shop01',
  'G_Intro',
  'G_Combat01',
  'G_Combat02',
  'G_Combat03',
  'G_Combat04',
  'G_Combat05',
  'G_Combat06',
  'G_Combat07',
  'G_Combat08',
  'G_Combat09',
  'G_Combat10',
  'G_Combat11',
  'G_Combat12',
  'G_Combat13',
  'G_Combat14',
  'G_Combat15',
  'G_Combat16',
  'G_Combat17',
  'G_Combat18',
  'G_Combat19',
  'G_Combat20',
  'G_MiniBoss01',
  'G_MiniBoss02',
  'G_MiniBoss03',
  'G_Story01',
  'G_Reprieve01',
  'G_Shop01',
  'P_Intro',
  'P_Combat01',
  'P_Combat02',
  'P_Combat03',
  'P_Combat04',
  'P_Combat05',
  'P_Combat06',
  'P_Combat07',
  'P_Combat08',
  'P_Combat09',
  'P_Combat10',
  'P_Combat11',
  'P_Combat12',
  'P_Combat13',
  'P_Combat14',
  'P_Combat15',
  'P_Combat16',
  'P_Combat17',
  'P_Combat18',
  'P_Combat19',
  'P_Reprieve01',
  'P_Shop01',
] as const;

const chaosHostOnlySources = [
  ...[
    ['F_MiniBoss01', 1],
    ['F_MiniBoss02', 1],
    ['F_MiniBoss03', 1],
  ],
  ...[
    ['H_Intro', 2],
    ...Array.from(
      { length: 15 },
      (_, index) =>
        [
          `H_Combat${String(index + 1).padStart(2, '0')}`,
          [3, 3, 3, 4, 4, 3, 3, 3, 2, 4, 4, 3, 2, 3, 2][index],
        ] as const,
    ),
    ['H_MiniBoss01', 1],
    ['H_MiniBoss02', 2],
    ['H_Bridge01', 3],
  ],
  ...[
    ...Array.from(
      { length: 23 },
      (_, index) =>
        [
          `I_Combat${String(index + 1).padStart(2, '0')}`,
          [1, 3, 1, 1, 1, 4, 3, 2, 1, 1, 2, 1, 2, 1, 2, 2, 4, 2, 4, 3, 3, 2, 3][index],
        ] as const,
    ),
    ['I_MiniBoss01', 1],
    ['I_MiniBoss02', 1],
  ],
] as const;

const input = cloneCatalogInput;

function roomIndex(raw: RawCatalogInput, gameName: string): number {
  const index = raw.rooms.findIndex((room) => room.gameName === gameName);
  if (index < 0) throw new Error(`missing ${gameName} declaration`);
  return index;
}

function layoutIndex(raw: RawCatalogInput, biomeKey: string): number {
  const index = raw.biomeLayouts.findIndex((layout) => layout.biomeKey === biomeKey);
  if (index < 0) throw new Error(`missing ${biomeKey} layout declaration`);
  return index;
}

function gAnomalyDeclaration(raw: RawCatalogInput) {
  const index = layoutIndex(raw, 'G');
  const layout = raw.biomeLayouts[index];
  if (
    layout?.progression.kind !== 'generated' ||
    layout.progression.anomalyReplacement === undefined
  ) {
    throw new Error('G Anomaly replacement declaration is missing');
  }
  return layout.progression.anomalyReplacement;
}

describe('route detour catalog declarations', () => {
  it('keeps detour room-set identity separate from the supported route layouts', () => {
    const catalog = createCatalog(declarations);

    expect(catalog.version).toBe('0.55.0-anvil-of-fates');
    expect(catalog.biomes.values.map((biome) => biome.key)).not.toContain('Anomaly');
    expect(catalog.biomes.values.map((biome) => biome.key)).not.toContain('C');
    expect(catalog.biomeLayouts.values.map((layout) => layout.biomeKey)).not.toContain('Anomaly');
    expect(catalog.biomeLayouts.values.map((layout) => layout.biomeKey)).not.toContain('C');
    expect(
      catalog.rooms.values
        .filter((room) => room.roomSetKey === 'Anomaly')
        .map((room) => room.gameName),
    ).toEqual(anomalyRoomGameNames);

    for (const gameName of anomalyRoomGameNames) {
      expect(catalog.rooms.byKey[gameName]).toMatchObject({
        roomSetKey: 'Anomaly',
        kind: 'Combat',
        mode: { kind: 'authored', templateKey: 'Anomaly' },
        blockGiftBoons: true,
        incomingReward: {
          kind: 'countedChoice',
          ineligibleRewardTypes: ['Devotion', 'SpellDrop'],
        },
        exits: [
          {
            type: 'AnomalyAutoExitDoor',
            behavior: { kind: 'automaticHostContinuation', rewardPreview: 'hidden' },
          },
        ],
        additionalExits: [],
        encounterSlotBindings: [
          {
            slotKey: 'Encounter',
            kind: 'fixed',
            encounterDefinitionKey: 'GeneratedAnomalyB',
          },
        ],
      });
    }

    expect(catalog.rooms.byKey.C_Boss01).toMatchObject({
      roomSetKey: 'C',
      kind: 'Combat',
      mode: { kind: 'authored', templateKey: 'ContractBoss' },
      blockGiftBoons: true,
      incomingReward: {
        kind: 'fixed',
        rewardType: 'InfernalContractBoon',
      },
      // Fixed at spawn by RunLogic.lua:604-606, not inherited from the host
      // biome: the ledger records RunProgress for this room's entry.
      enteredRewardStoreHistory: { kind: 'fixed', storeKey: 'RunProgress' },
      exits: [
        {
          type: 'AnomalyAutoExitDoor',
          behavior: { kind: 'automaticHostContinuation', rewardPreview: 'hidden' },
        },
      ],
      additionalExits: [],
      encounterSlotBindings: [
        {
          slotKey: 'Encounter',
          kind: 'fixed',
          encounterDefinitionKey: 'BossZagreus01',
        },
      ],
    });
    expect(catalog.encounterDefinitions.byKey.GeneratedAnomalyB).toMatchObject({
      countsEncounterDepth: true,
    });
    expect(catalog.encounterDefinitions.byKey.BossZagreus01).toMatchObject({
      countsEncounterDepth: false,
    });
    expect(catalog.rewards.rewardTypes.byKey.InfernalContractBoon).toMatchObject({
      label: 'Champion of Elysium',
    });
    expect(catalog.rewards.acquisitions.byKey.InfernalContractBoon).toMatchObject({
      kind: 'loot',
      historyProjection: 'lootAndUse',
      grantedTraitKey: 'InfernalContractBoon',
    });
    expect(catalog.rewards.rewardTypes.byKey).not.toHaveProperty('GemPointsBigDrop');
  });

  it("declares that the Anomaly encounter's room reward can never duplicate", () => {
    const soleFixed =
      'only a fixed slot binds its reward that can never duplicate, as its sole encounter';
    const catalog = createCatalog(declarations);
    expect(
      catalog.encounterDefinitions.values
        .filter((definition) => definition.incomingRewardCannotDuplicate === true)
        .map((definition) => definition.key),
    ).toEqual(['GeneratedAnomalyB']);
    for (const gameName of anomalyRoomGameNames)
      expect(catalog.rooms.byKey[gameName]?.encounterSlotBindings).toEqual([
        { slotKey: 'Encounter', kind: 'fixed', encounterDefinitionKey: 'GeneratedAnomalyB' },
      ]);

    // Only a room's own fixed binding may name such an encounter.
    const inSet = input();
    const setIndex = inSet.encounterSets.findIndex((set) => set.key === 'GEncountersDefault');
    const set = inSet.encounterSets[setIndex] as unknown as {
      encounterDefinitionKeys: string[];
      authoringProfiles?: { key: string; encounterDefinitionKeys: string[] }[];
    };
    set.encounterDefinitionKeys = [...set.encounterDefinitionKeys, 'GeneratedAnomalyB'];
    set.authoringProfiles = [
      ...(set.authoringProfiles ?? []),
      { key: 'GeneratedAnomalyB', encounterDefinitionKeys: ['GeneratedAnomalyB'] },
    ];
    expect(() => createCatalog(inSet)).toThrow(
      new CatalogContractError(
        `encounterSets[${setIndex}].encounterDefinitionKeys[${set.encounterDefinitionKeys.length - 1}]`,
        `GeneratedAnomalyB: ${soleFixed}`,
      ),
    );
    // Nor may its fixed slot resolve another encounter, in either direction.
    for (const [encounterDefinitionKey, rivalsEncounterDefinitionKey] of [
      ['GeneratedAnomalyB', 'BossZagreus01'],
      ['BossZagreus01', 'GeneratedAnomalyB'],
    ]) {
      const withRival = input();
      const index = roomIndex(withRival, 'G_Combat01');
      const room = withRival.rooms[index] as unknown as {
        encounterSlotBindings: Record<string, unknown>[];
      };
      room.encounterSlotBindings = [
        {
          slotKey: 'Encounter',
          kind: 'fixed',
          encounterDefinitionKey,
          rivalsEncounterDefinitionKey,
        },
      ];
      expect(() => createCatalog(withRival)).toThrow(
        new CatalogContractError(
          `rooms[${index}].encounterSlotBindings[0].rivalsEncounterDefinitionKey`,
          soleFixed,
        ),
      );
    }
  });

  it('normalizes the complete closed Oceanus Anomaly replacement matrix', () => {
    const catalog = createCatalog(declarations);
    const g = catalog.biomeLayouts.byKey.G;
    if (g?.progression.kind !== 'generated') throw new Error('G generated progression is missing');

    expect(g.progression.anomalyReplacement).toEqual({
      kind: 'oceanusAnomaly',
      source: {
        minimumBiomeDepthCache: 3,
        excludedRoomGameNames: ['G_Shop01', 'G_Story01', 'G_PreBoss01', 'C_Boss01'],
        excludedSourceEncounterGameNames: ['ArtemisCombatG', 'NemesisRandomEvent'],
        maxEnteredReplacementsThisRoute: 0,
        excludedRouteKeys: ['Dream', 'FreshFile'],
      },
      replaceableTargetRoomGameNames: anomalyTargets,
      replacementRoomGameNames: anomalyRoomGameNames,
      defaultReplacementRoomGameName: 'B_Combat01',
    });

    for (const layout of catalog.biomeLayouts.values) {
      if (layout.biomeKey === 'G' || layout.progression.kind !== 'generated') continue;
      expect(layout.progression.anomalyReplacement).toBeUndefined();
    }
  });

  it('normalizes the closed Zagreus contracts on the four Midshops', () => {
    const catalog = createCatalog(declarations);
    const sources = catalog.rooms.values.filter((room) =>
      room.additionalExits.some((exit) => exit.kind === 'zagreusContract'),
    );

    expect(sources.map((room) => room.gameName).sort()).toEqual(
      zagreusSources.map(([gameName]) => gameName).sort(),
    );
    for (const [gameName, normalExitTypes] of zagreusSources) {
      const source = catalog.rooms.byKey[gameName];
      expect(source?.exits.map((exit) => exit.type)).toEqual(normalExitTypes);
      expect(source?.exits.map((exit) => exit.behavior)).toEqual(
        normalExitTypes.map(() => ({ kind: 'playerSelected', rewardPreview: 'visible' })),
      );
      expect(source?.additionalExits.find((exit) => exit.kind === 'zagreusContract')).toEqual({
        kind: 'zagreusContract',
        key: 'zagreusContract',
        physicalExit: {
          type: 'ZagContract',
          compatibilityPolicyKey: 'Unconstrained',
          behavior: { kind: 'playerSelected', rewardPreview: 'hidden' },
          allowReroll: false,
          preview: { hiddenInGame: true },
        },
        targetRoomGameName: 'C_Boss01',
        maxEnteredThisRoute: 0,
        ...(source?.roomSetKey === 'F' || source?.roomSetKey === 'G'
          ? {
              requirement: {
                kind: 'not',
                requirement: { kind: 'routeKeyEquals', routeKey: 'FreshFile' },
              },
            }
          : {}),
      });
    }
  });

  it('rejects malformed room-set identity and automatic continuation declarations', () => {
    const unknownRoomSet = input();
    const cBossIndex = roomIndex(unknownRoomSet, 'C_Boss01');
    (unknownRoomSet.rooms[cBossIndex] as { roomSetKey: string }).roomSetKey = 'B';
    expect(() => createCatalog(unknownRoomSet)).toThrow(
      new CatalogContractError(`rooms[${cBossIndex}].roomSetKey`, 'unknown room set B'),
    );

    const misplacedAnomaly = input();
    const anomalyRoomIndex = roomIndex(misplacedAnomaly, 'B_Combat01');
    (misplacedAnomaly.rooms[anomalyRoomIndex] as { roomSetKey: string }).roomSetKey = 'G';
    expect(() => createCatalog(misplacedAnomaly)).toThrow(
      new CatalogContractError(
        `rooms[${anomalyRoomIndex}].roomSetKey`,
        'Anomaly template requires the Anomaly room set',
      ),
    );

    const misplacedContractBoss = input();
    const contractBossIndex = roomIndex(misplacedContractBoss, 'C_Boss01');
    (misplacedContractBoss.rooms[contractBossIndex] as { roomSetKey: string }).roomSetKey = 'F';
    expect(() => createCatalog(misplacedContractBoss)).toThrow(
      new CatalogContractError(
        `rooms[${contractBossIndex}].roomSetKey`,
        'ContractBoss template requires the C room set',
      ),
    );

    const nonAutomaticAnomaly = input();
    const anomalyIndex = roomIndex(nonAutomaticAnomaly, 'B_Combat01');
    (
      nonAutomaticAnomaly.rooms[anomalyIndex] as unknown as {
        exits: { index: number; type: string }[];
      }
    ).exits = [{ index: 1, type: 'OceanusExitDoor' }];
    expect(() => createCatalog(nonAutomaticAnomaly)).toThrow(
      new CatalogContractError(
        `rooms[${anomalyIndex}].exits`,
        'B_Combat01 must declare exactly one automatic host continuation',
      ),
    );

    const visibleAutomaticDoor = input();
    const autoExitIndex = visibleAutomaticDoor.exitTypes.findIndex(
      (exit) => exit.key === 'AnomalyAutoExitDoor',
    );
    if (autoExitIndex < 0) throw new Error('Anomaly automatic exit type is missing');
    (
      visibleAutomaticDoor.exitTypes[autoExitIndex] as {
        behavior: { kind: string; rewardPreview: string };
      }
    ).behavior = { kind: 'automaticHostContinuation', rewardPreview: 'visible' };
    expect(() => createCatalog(visibleAutomaticDoor)).toThrow(
      new CatalogContractError(
        `exitTypes[${autoExitIndex}].behavior.rewardPreview`,
        'automatic host continuations must hide reward preview',
      ),
    );
  });

  it.each([
    ['missing', ['left', 'middle']],
    ['reordered', ['left', 'right', 'middle']],
    ['duplicate', ['left', 'middle', 'middle']],
    ['extra', ['left', 'middle', 'right', 'extra']],
  ] as const)('rejects %s Purging Pool slot keys', (_case, slotKeys) => {
    const raw = input();
    const index = roomIndex(raw, 'F_PostBoss01');
    (
      raw.rooms[index] as unknown as {
        purgingPool: { slotKeys: readonly string[] };
      }
    ).purgingPool.slotKeys = slotKeys;

    expect(() => createCatalog(raw)).toThrow(
      new CatalogContractError(
        `rooms[${index}].purgingPool.slotKeys`,
        'must be left, middle, right',
      ),
    );
  });

  it('normalizes the exact ordinary Chaos source and host-map matrices', () => {
    const catalog = createCatalog(declarations);
    const sources = catalog.rooms.values
      .filter((room) => room.additionalExits.some((exit) => exit.kind === 'chaos' && exit.canSpawn))
      .map((room) => room.gameName)
      .sort();

    expect(sources).toEqual([...chaosSpawnSources].sort());
    for (const gameName of chaosSpawnSources) {
      expect(
        catalog.rooms.byKey[gameName]?.additionalExits.find((exit) => exit.kind === 'chaos'),
      ).toMatchObject({
        kind: 'chaos',
        key: 'chaos',
        canHost: true,
        canSpawn: true,
        physicalExit: {
          type: 'ChaosExitDoor',
          compatibilityPolicyKey: 'Unconstrained',
          behavior: { kind: 'playerSelected', rewardPreview: 'hidden' },
          allowReroll: false,
          preview: { hiddenInGame: true },
        },
      });
    }
    expect(catalog.biomeLayouts.byKey.F?.chaos).toEqual({
      roomGameNames: ['Chaos_01', 'Chaos_02', 'Chaos_03', 'Chaos_04', 'Chaos_05', 'Chaos_06'],
      defaultRoomGameName: 'Chaos_01',
      offerSpacingWindow: 10,
    });
    expect(catalog.biomeLayouts.byKey.G?.chaos).toEqual(catalog.biomeLayouts.byKey.F?.chaos);
    expect(catalog.biomeLayouts.byKey.N?.chaos).toEqual({
      roomGameNames: ['Chaos_03', 'Chaos_06'],
      defaultRoomGameName: 'Chaos_03',
      offerSpacingWindow: 10,
    });
    expect(catalog.biomeLayouts.byKey.P?.chaos).toEqual(catalog.biomeLayouts.byKey.F?.chaos);
    const returnExitCountByMap = {
      Chaos_01: 2,
      Chaos_02: 2,
      Chaos_03: 1,
      Chaos_04: 2,
      Chaos_05: 3,
      Chaos_06: 1,
    } as const;
    for (const [gameName, exitCount] of Object.entries(returnExitCountByMap)) {
      expect(catalog.rooms.byKey[gameName]).toMatchObject({
        roomSetKey: 'Chaos',
        skipTimedDropResources: true,
        mode: { kind: 'authored', templateKey: 'Chaos' },
        exits: Array.from({ length: exitCount }, (_, index) => ({
          index: index + 1,
          type: 'ChaosReturnExitDoor',
          behavior: { kind: 'playerSelected', rewardPreview: 'visible' },
        })),
        incomingReward: { kind: 'fixed', rewardType: 'TrialUpgrade' },
      });
    }
    expect(
      catalog.rooms.byKey.P_Intro?.additionalExits.find((exit) => exit.kind === 'chaos'),
    ).toMatchObject({
      requirement: {
        kind: 'counterRange',
        axis: 'biomeDepthCache',
        range: { max: 5 },
      },
    });
  });

  it('normalizes host-only Chaos declarations separately from ordinary spawn declarations', () => {
    const catalog = createCatalog(declarations);
    const actual = catalog.rooms.values
      .filter((room) =>
        room.additionalExits.some((exit) => exit.kind === 'chaos' && !exit.canSpawn),
      )
      .map((room) => [room.gameName, room.secretPointAnchorCount] as const);
    expect(actual).toEqual(chaosHostOnlySources);
    for (const [gameName] of chaosHostOnlySources) {
      expect(catalog.rooms.byKey[gameName]?.additionalExits).toContainEqual({
        kind: 'chaos',
        key: 'chaos',
        canHost: true,
        canSpawn: false,
        physicalExit: {
          type: 'ChaosExitDoor',
          compatibilityPolicyKey: 'Unconstrained',
          behavior: { kind: 'playerSelected', rewardPreview: 'hidden' },
          allowReroll: false,
          preview: { hiddenInGame: true },
        },
      });
    }
    for (const biomeKey of ['F', 'G', 'H', 'I'] as const) {
      expect(catalog.biomeLayouts.byKey[biomeKey]?.chaos).toEqual({
        roomGameNames: ['Chaos_01', 'Chaos_02', 'Chaos_03', 'Chaos_04', 'Chaos_05', 'Chaos_06'],
        defaultRoomGameName: 'Chaos_01',
        offerSpacingWindow: 10,
      });
    }
    expect(catalog.rooms.byKey.I_Combat24?.secretPointAnchorCount).toBeUndefined();
    expect(catalog.rooms.byKey.H_PreBoss01?.secretPointAnchorCount).toBeUndefined();
    expect(catalog.rooms.byKey.I_Intro?.additionalExits).not.toContainEqual(
      expect.objectContaining({ kind: 'chaos' }),
    );
  });

  it('rejects invalid physical SecretPoint counts at the compiler boundary', () => {
    const raw = input();
    const index = roomIndex(raw, 'H_Combat01');
    (raw.rooms[index] as { secretPointAnchorCount?: number }).secretPointAnchorCount = -1;
    expect(() => createCatalog(raw)).toThrow(
      new CatalogContractError(
        `rooms[${index}].secretPointAnchorCount`,
        'must be a non-negative integer',
      ),
    );
  });

  it('declares all supported physical point domains, including the audited Surface counts', () => {
    const catalog = createCatalog(declarations);
    const hosts = catalog.rooms.values.filter((room) =>
      room.additionalExits.some((exit) => exit.kind === 'chaos' && exit.canHost),
    );
    expect(hosts).toHaveLength(125);
    expect(hosts.filter((room) => room.secretPointAnchorCount === 1)).toHaveLength(62);
    expect(hosts.filter((room) => (room.secretPointAnchorCount ?? 0) > 1)).toHaveLength(63);
    expect(catalog.rooms.byKey.N_Opening01?.secretPointAnchorCount).toBe(2);
    expect(
      Array.from(
        { length: 19 },
        (_, index) =>
          catalog.rooms.byKey[`P_Combat${String(index + 1).padStart(2, '0')}`]
            ?.secretPointAnchorCount,
      ),
    ).toEqual([1, 2, 2, 2, 1, 1, 3, 2, 2, 1, 2, 1, 2, 1, 2, 2, 3, 1, 1]);
    for (const gameName of ['P_Intro', 'P_Reprieve01', 'P_Shop01'])
      expect(catalog.rooms.byKey[gameName]?.secretPointAnchorCount).toBe(1);
  });

  it('requires the terminal route position to have no Postboss continuation', () => {
    const raw = input();
    const routeIndex = raw.routes.findIndex((route) => route.key === 'Underworld');
    if (routeIndex < 0) throw new Error('missing Underworld route');
    (
      raw.routes[routeIndex] as unknown as {
        completion: { postbossRoomGameNamesByOrdinal: string[] };
      }
    ).completion.postbossRoomGameNamesByOrdinal = [
      'F_PostBoss01',
      'G_PostBoss01',
      'H_PostBoss01',
      'F_PostBoss01',
    ];

    expect(() => createCatalog(raw)).toThrow(
      new CatalogContractError(
        `routes[${routeIndex}].completion.postbossRoomGameNamesByOrdinal[3]`,
        'the terminal route position must be null',
      ),
    );
  });

  it('requires Dream completion Preboss identities for every supported biome', () => {
    const raw = input();
    const routeIndex = raw.routes.findIndex((route) => route.key === 'Dream');
    if (routeIndex < 0) throw new Error('missing Dream route');
    delete (
      raw.routes[routeIndex] as unknown as {
        completion: { prebossRoomGameNameByBiomeKey: Record<string, string> };
      }
    ).completion.prebossRoomGameNameByBiomeKey.I;

    expect(() => createCatalog(raw)).toThrow(
      new CatalogContractError(
        `routes[${routeIndex}].completion.prebossRoomGameNameByBiomeKey`,
        'must contain exactly one entry for every route biome',
      ),
    );
  });

  it('rejects malformed Anomaly declaration structure and references', () => {
    const duplicateSourceEncounter = input();
    (
      gAnomalyDeclaration(duplicateSourceEncounter).source as unknown as {
        excludedSourceEncounterGameNames: string[];
      }
    ).excludedSourceEncounterGameNames = ['ArtemisCombatG', 'ArtemisCombatG'];
    expect(() => createCatalog(duplicateSourceEncounter)).toThrow(
      new CatalogContractError(
        `biomeLayouts[${layoutIndex(duplicateSourceEncounter, 'G')}].progression.anomalyReplacement.source.excludedSourceEncounterGameNames[1]`,
        'duplicates ArtemisCombatG',
      ),
    );

    const defaultOutsideReplacementDomain = input();
    (
      gAnomalyDeclaration(defaultOutsideReplacementDomain) as unknown as {
        defaultReplacementRoomGameName: string;
      }
    ).defaultReplacementRoomGameName = 'NotAReplacement';
    expect(() => createCatalog(defaultOutsideReplacementDomain)).toThrow(
      new CatalogContractError(
        `biomeLayouts[${layoutIndex(defaultOutsideReplacementDomain, 'G')}].progression.anomalyReplacement.defaultReplacementRoomGameName`,
        'must belong to the replacement room domain',
      ),
    );

    const alteredReplacementDomain = input();
    (
      gAnomalyDeclaration(alteredReplacementDomain) as unknown as {
        replacementRoomGameNames: string[];
      }
    ).replacementRoomGameNames = [...anomalyRoomGameNames.slice(0, -1), 'G_Combat20'];
    expect(() => createCatalog(alteredReplacementDomain)).toThrow(
      new CatalogContractError(
        `biomeLayouts[${layoutIndex(alteredReplacementDomain, 'G')}].progression.anomalyReplacement.replacementRoomGameNames[6]`,
        'G_Combat20 must be an authored Anomaly combat room with automatic host return',
      ),
    );
  });

  it('rejects misplaced and retargeted Zagreus contracts', () => {
    const misplaced = input();
    const combatIndex = roomIndex(misplaced, 'F_Combat01');
    (misplaced.rooms[combatIndex] as { additionalExits: unknown }).additionalExits = [
      {
        kind: 'zagreusContract',
        key: 'zagreusContract',
        exitType: 'ZagContract',
        targetRoomGameName: 'C_Boss01',
        maxEnteredThisRoute: 0,
      },
    ];
    expect(() => createCatalog(misplaced)).toThrow(
      new CatalogContractError(
        `rooms[${combatIndex}].additionalExits`,
        'additional Zagreus exits require a Shop room',
      ),
    );

    const retargeted = input();
    const fShopIndex = roomIndex(retargeted, 'F_Shop01');
    (
      retargeted.rooms[fShopIndex] as unknown as {
        additionalExits: { kind: string; targetRoomGameName?: string }[];
      }
    ).additionalExits.find((exit) => exit.kind === 'zagreusContract')!.targetRoomGameName =
      'B_Combat01';
    const zagreusIndex = (
      retargeted.rooms[fShopIndex] as unknown as {
        additionalExits: { kind: string; targetRoomGameName?: string }[];
      }
    ).additionalExits.findIndex((exit) => exit.kind === 'zagreusContract');
    expect(() => createCatalog(retargeted)).toThrow(
      new CatalogContractError(
        `rooms[${fShopIndex}].additionalExits[${zagreusIndex}].targetRoomGameName`,
        'Zagreus contract target must be an authored C ContractBoss with automatic host return',
      ),
    );
  });
});
