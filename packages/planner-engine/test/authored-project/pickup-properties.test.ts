import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  acquisitionSiteFromStorageKey,
  acquisitionSiteStorageKey,
  applyProjectCommand,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createShopOfferAddress,
  encodeProjectDocument,
  parseArtificerReplacementEntryKey,
  parseEchoLastRewardPickupEntryKey,
  parseProjectDocument,
  roomActionKey,
  semanticAddressKey,
  type AcquisitionRoleAddress,
  type ProjectDocument,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import { loadDreamHeraArtificerEchoCheckpoint } from '@run-planner/test-fixtures/checkpoints/dream';
import { loadSurfaceNCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadUnderworldFGHICheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  checkpointRegistry,
  loadCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/registry';
import { createFreshFileRouteProject } from '@run-planner/test-fixtures/fresh-file';
import {
  authorTestTraitsAndRequiredItems,
  placeTestLivePickupsAtSite,
} from '@run-planner/test-fixtures/shared';
import { createEchoGoldHPrebossProject, goldenHBiome } from '@run-planner/test-fixtures/underworld';
import { nBiome, nOccurrenceId, oBiome } from '@run-planner/test-fixtures/surface';
import {
  authoredAcquisitionSources,
  type AuthoredAcquisitionSource,
} from '../../src/authored-project/acquisition/acquisition-sources';
import { artificerReplacementOffers } from '../../src/authored-project/acquisition/artificer';
import {
  PICKUP_CARRY,
  artificerReplacementProperties,
  authoredPickupProperties,
  derivedPickupProperties,
  pickupRoleStatic,
  placedPickupProperties,
  producerDropProperties,
  UNPLACED,
  type PickupProperties,
  type PickupTransformation,
} from '../../src/authored-project/acquisition/pickup-properties';
import { resolveAcquisitionRole } from '../../src/reward-kernel/history';
import { CHALLENGE_SWITCH_SITE_KEY } from '../../src/authored-project/acquisition/challenge-switch';
import { ERIS_GIFT_SITE_KEY } from '../../src/authored-project/acquisition/eris-gift';
import { TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../../src/authored-project/shop';
import {
  shipBones,
  shipBonesCopy,
  shipNectarDelivery,
  shipRoom,
  shipRoomArtificerProject,
  shipRoomReplacement,
  shipRoomSeaStarShrineProject,
} from '../support/live-verbs';

const record = (seaStar: boolean, artificer: boolean, goldify: boolean, paid: boolean) =>
  ({ seaStar, artificer, goldify, paid }) satisfies PickupProperties;

describe('pickup properties', () => {
  it('places each producer pickup by how it is placed', () => {
    expect(placedPickupProperties({ kind: 'drop' })).toEqual(record(true, true, true, false));
    expect(placedPickupProperties({ kind: 'drop', encounterUnduplicable: true })).toEqual(
      record(false, true, true, false),
    );
    expect(placedPickupProperties({ kind: 'purchase' })).toEqual(record(false, true, true, true));
    expect(placedPickupProperties({ kind: 'echoReplay' })).toEqual(
      record(true, false, true, false),
    );
  });

  const anyParent = record(true, true, false, true);
  it.each<
    [
      PickupTransformation,
      PickupProperties,
      boolean,
      PickupProperties,
      'required' | 'parent' | 'site',
    ]
  >([
    ['seaStarFresh', anyParent, true, record(false, false, true, false), 'required'],
    // The same object used again keeps its own Artificer, Goldify and payment.
    ['seaStarSameObject', anyParent, true, record(false, true, false, true), 'parent'],
    [
      'artificer',
      record(true, true, true, false),
      true,
      record(true, false, true, false),
      'required',
    ],
    // The replacement keeps its source's CanDuplicate.
    [
      'artificer',
      record(true, true, true, false),
      false,
      record(false, false, true, false),
      'required',
    ],
    [
      'artificer',
      record(false, true, true, false),
      true,
      record(false, false, true, false),
      'required',
    ],
    ['storeSpawn', anyParent, true, record(false, true, true, false), 'site'],
    // A delivery is free, so the Artificer converts it (SurfaceShopLogic.lua:481-484).
    ['hermesDelivery', anyParent, true, record(false, true, true, false), 'site'],
    ['boxUnwrap', anyParent, true, record(true, false, false, false), 'site'],
  ])(
    'carries %s from its parent',
    (transformation, parent, parentCanDuplicate, expected, carry) => {
      expect(PICKUP_CARRY[transformation].properties(parent, parentCanDuplicate)).toEqual(expected);
      expect(PICKUP_CARRY[transformation].participation).toBe(carry);
    },
  );

  it('gives an Artificer replacement no Artificer, as its redraw store holds no type it converts', () => {
    const converted = artificerReplacementOffers(catalog).flatMap((offer) =>
      (catalog.rewards.rewardTypes.byKey[offer.rewardType]?.acquisitionRoles.values ?? []).flatMap(
        (role) => {
          const acquisition = resolveAcquisitionRole(
            catalog.rewards,
            offer,
            role.key,
            'roomRewardPickup',
          ).acquisition.gameName;
          return catalog.rewards.acquisitions.byKey[acquisition]?.artificerConversionEligible ===
            true
            ? [acquisition]
            : [];
        },
      ),
    );
    expect(converted).toEqual([]);
    expect(
      artificerReplacementProperties(
        catalog,
        placedPickupProperties({ kind: 'drop' }),
        { rewardType: 'GiftDrop' },
        'self',
      ),
    ).toMatchObject({ artificer: false });
  });

  it("reads a role's acquisition declarations over the pickup's properties", () => {
    const drop = placedPickupProperties({ kind: 'drop' });
    const nectar = { rewardType: 'GiftDrop' };
    expect(pickupRoleStatic(catalog, drop, nectar, 'self', 'GiftDrop')).toMatchObject({
      seaStar: true,
      artificer: true,
      goldify: true,
    });
    expect(
      pickupRoleStatic(
        catalog,
        placedPickupProperties({ kind: 'purchase' }),
        nectar,
        'self',
        'GiftDrop',
      ),
    ).toMatchObject({ seaStar: false, artificer: false, goldify: false });
    // A Mystery Boon's hidden boon carries the box unwrap's properties.
    expect(
      pickupRoleStatic(
        catalog,
        placedPickupProperties({ kind: 'purchase' }),
        { rewardType: 'BlindBoxLoot', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
        'hiddenSource',
        'ApolloUpgrade',
      ).properties,
    ).toEqual(derivedPickupProperties('boxUnwrap', placedPickupProperties({ kind: 'purchase' })));
  });

  it("places a producer's drop with what its spawn clears", () => {
    // Eris's gift never duplicates and is never converted; Nemesis's and Buried
    // Treasure's meta drops are never converted.
    expect(producerDropProperties(catalog, 'ErisCursePickup', 'MetaCurrencyDrop')).toEqual(
      record(false, false, true, false),
    );
    expect(producerDropProperties(catalog, 'NemesisEventPickup', 'MaxHealthDrop')).toEqual(
      record(true, false, true, false),
    );
    expect(producerDropProperties(catalog, 'GeneratedTraitPickup', 'MetaCurrencyDrop')).toEqual(
      record(true, false, true, false),
    );
    expect(producerDropProperties(catalog, 'GeneratedTraitPickup', 'RoomMoneyDrop')).toEqual(
      placedPickupProperties({ kind: 'drop' }),
    );
  });
});

/** The room an owner's pickup lives in, as its plan holds it. */
function roomOf(project: ProjectDocument, acquisition: AcquisitionRoleAddress): RoomOccurrence {
  const owner = acquisition.owner;
  const occurrenceId =
    owner.kind === 'acquisitionEntry' && owner.site.owner.kind === 'occurrence'
      ? owner.site.owner.occurrenceId
      : 'occurrenceId' in owner
        ? owner.occurrenceId
        : undefined;
  const room = project.route.biomes
    .find((biome) => biome.biomeKey === acquisition.biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
  if (room === undefined) throw new Error('no room holds the owner');
  return room;
}

/** The plan with this entry role's disposition stored as Artificer, decoded by the save codec. */
function decodeWithArtificer(project: ProjectDocument, acquisition: AcquisitionRoleAddress) {
  const owner = acquisition.owner;
  if (owner.kind !== 'acquisitionEntry') throw new Error('only an entry is stored by site');
  const raw = JSON.parse(encodeProjectDocument(project)) as {
    route: { biomes: { biomeKey: string; topology: { occurrences: Record<string, unknown>[] } }[] };
  };
  const room = raw.route.biomes
    .find((biome) => biome.biomeKey === acquisition.biomeKey)!
    .topology.occurrences.find(
      (candidate) => candidate.occurrenceId === roomOf(project, acquisition).occurrenceId,
    )! as { acquisitionSites: Record<string, { pickupEntries: Record<string, unknown> }> };
  const storageKey = Object.keys(room.acquisitionSites).find(
    (key) =>
      acquisitionSiteFromStorageKey(owner.site.owner as never, key)?.pointKey ===
      owner.site.pointKey,
  )!;
  const entry = room.acquisitionSites[storageKey]!.pickupEntries[owner.entryKey] as {
    dispositionByAcquisitionRole: Record<string, unknown>;
  };
  entry.dispositionByAcquisitionRole[acquisition.acquisitionRole] = { kind: 'artificer' };
  return parseProjectDocument(JSON.stringify(raw), catalog);
}

function accepts(run: () => unknown): boolean {
  try {
    run();
    return true;
  } catch {
    return false;
  }
}

/** Builds a project once, for every row that reads it. */
function once<T>(build: () => T): () => T {
  let value: T | undefined;
  return () => (value ??= build());
}

/** The first authored acquisition role of a project matching the predicate. */
function firstSource(
  project: ProjectDocument,
  match: (source: AuthoredAcquisitionSource, room: RoomOccurrence) => boolean,
): AcquisitionRoleAddress {
  for (const biome of project.route.biomes)
    for (const room of biome.topology?.occurrences ?? [])
      for (const source of authoredAcquisitionSources(
        createBiomeAddress(project.route.routeKey, biome.biomeKey),
        room,
      ))
        if (match(source, room)) return source.acquisition;
  throw new Error('no authored source matches');
}

const atSite = (prefix: string) => (source: AuthoredAcquisitionSource) =>
  source.acquisition.owner.kind === 'acquisitionEntry' &&
  source.acquisition.owner.site.pointKey.startsWith(prefix);

interface Answers {
  readonly seaStar: boolean;
  readonly artificer: boolean;
  readonly goldify: boolean;
}
const answers = (seaStar: boolean, artificer: boolean, goldify: boolean): Answers => ({
  seaStar,
  artificer,
  goldify,
});

/** Whether the role's own acquisition declares it convertible, whatever the pickup. */
function declaredConversions(project: ProjectDocument, acquisition: AcquisitionRoleAddress) {
  const source = authoredAcquisitionSources(
    createBiomeAddress(acquisition.routeKey, acquisition.biomeKey),
    roomOf(project, acquisition),
  ).find(
    (candidate) => semanticAddressKey(candidate.acquisition) === semanticAddressKey(acquisition),
  )!;
  const declaration =
    catalog.rewards.acquisitions.byKey[
      resolveAcquisitionRole(
        catalog.rewards,
        source.reward.offer,
        acquisition.acquisitionRole,
        'roomRewardPickup',
      ).acquisition.gameName
    ];
  return {
    artificer: declaration?.artificerConversionEligible === true,
    goldify:
      declaration?.goldConversionEligible === true &&
      catalog.rewards.rewardTypes.byKey[source.reward.offer.rewardType]?.acquisitionRoles.byKey[
        acquisition.acquisitionRole
      ]?.blocksGoldConversion !== true,
  };
}

describe('a pickup offers exactly what acceptance takes', () => {
  const dream = once(loadDreamHeraArtificerEchoCheckpoint);
  const dreamH = createBiomeAddress('Dream', 'H');
  const dreamRoom = (id: string) => createOccurrenceAddress(dreamH, createOccurrenceId(id));
  const dreamFields = dreamRoom('a6b19a5f-d499-48d1-ae59-30aed524f968');
  const bridge = dreamRoom('78369aea-a352-409f-9ab6-0694e96e0339');

  const ship = once(shipRoomSeaStarShrineProject);
  const shipCopyConverted = once(() => shipRoomArtificerProject(shipBonesCopy));
  const shipDeliveryConverted = once(() => shipRoomArtificerProject(shipNectarDelivery));
  const echoGoldShop = createOccurrenceAddress(
    goldenHBiome,
    createOccurrenceId('golden-h-preboss-shop'),
  );
  const echoGoldEntry = createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(echoGoldShop, 'roomExit'),
    'echoDoubleShopReward',
  );
  const echoGold = once(() =>
    applyProjectCommand(
      applyProjectCommand(createEchoGoldHPrebossProject(), catalog, {
        kind: 'ReplaceShopPurchaseParticipation',
        offer: createShopOfferAddress(goldenHBiome, echoGoldShop.occurrenceId, 'Minor'),
        purchased: true,
      }),
      catalog,
      { kind: 'PlaceEchoGoldPickup', entry: echoGoldEntry, sourceOfferKey: 'Minor' },
    ),
  );
  const heracles = once(() =>
    authorTestTraitsAndRequiredItems(
      applyProjectCommand(loadSurfaceNCheckpoint(), catalog, {
        kind: 'SelectEncounter',
        phase: createEncounterPhaseAddress(
          nBiome,
          { kind: 'occurrence', occurrenceId: nOccurrenceId('combat05') },
          'Encounter',
        ),
        encounterKey: 'HeraclesCombatN',
      }),
    ),
  );
  const switchRoom = createOccurrenceAddress(
    createBiomeAddress('Underworld', 'F'),
    createOccurrenceId('golden-f-b5-e1'),
  );
  const challengeSwitch = once(() => {
    let project = applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
      kind: 'ReplaceChallengeSwitch',
      occurrence: switchRoom,
      variantKey: 'PerfectClearChallengeSwitch_MaxHealth',
    });
    const interaction = { kind: 'interactChallengeSwitch' } as const;
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(
        createBiomeAddress(switchRoom.routeKey, switchRoom.biomeKey),
        switchRoom.occurrenceId,
        roomActionKey(interaction),
      ),
      reference: interaction,
      index: roomOf(
        project,
        createAcquisitionRoleAddress(
          createIncomingRewardAddress(
            createBiomeAddress(switchRoom.routeKey, switchRoom.biomeKey),
            switchRoom.occurrenceId,
          ),
          'self',
        ),
      ).roomActions.order.length,
    });
    return placeTestLivePickupsAtSite(project, switchRoom, 'challengeSwitch');
  });

  // Each row: the plan, its source, and the static answers the game gives it.
  const rows: readonly (readonly [
    string,
    () => ProjectDocument,
    (project: ProjectDocument) => AcquisitionRoleAddress,
    Answers,
  ])[] = [
    ['a ship wheel reward', ship, () => shipBones, answers(true, true, true)],
    // The same object used again keeps MetaConversionEligible (InteractLogic.lua:1118-1122).
    ["Sea Star's copy of a consumable", ship, () => shipBonesCopy, answers(false, true, true)],
    ['a Hermes Shrine delivery', ship, () => shipNectarDelivery, answers(false, true, true)],
    [
      "the Artificer's replacement of a Sea Star copy",
      shipCopyConverted,
      () => shipRoomReplacement(shipBonesCopy),
      answers(false, false, true),
    ],
    [
      "the Artificer's replacement of a Hermes Shrine delivery",
      shipDeliveryConverted,
      () => shipRoomReplacement(shipNectarDelivery),
      answers(false, false, true),
    ],
    [
      'a Fields optional reward',
      dream,
      () =>
        createAcquisitionRoleAddress(
          createLocalRewardAddress(
            dreamH,
            dreamFields.occurrenceId,
            'optionalRewards',
            'optional2',
          ),
          'self',
        ),
      answers(true, true, true),
    ],
    [
      "the Artificer's replacement",
      dream,
      (project) =>
        firstSource(
          project,
          (source) =>
            source.acquisition.owner.kind === 'acquisitionEntry' &&
            parseArtificerReplacementEntryKey(source.acquisition.owner.entryKey) !== undefined,
        ),
      answers(false, false, true),
    ],
    [
      "Echo's replay of the last reward",
      dream,
      (project) =>
        firstSource(
          project,
          (source, room) =>
            room.occurrenceId === bridge.occurrenceId &&
            source.acquisition.owner.kind === 'acquisitionEntry' &&
            parseEchoLastRewardPickupEntryKey(source.acquisition.owner.entryKey) !== undefined,
        ),
      answers(true, false, true),
    ],
    [
      'a World Shop purchase',
      echoGold,
      () =>
        createAcquisitionRoleAddress(
          createShopOfferAddress(goldenHBiome, echoGoldShop.occurrenceId, 'Minor'),
          'self',
        ),
      answers(false, false, false),
    ],
    [
      "Gold Gold Gold's copy of a purchase",
      echoGold,
      () => createAcquisitionRoleAddress(echoGoldEntry, 'self'),
      answers(false, false, true),
    ],
    [
      'a Travel Deal refill',
      () => loadCheckpoint('underworld-f-trait-order-checks'),
      (project) =>
        firstSource(
          project,
          (source) =>
            source.acquisition.owner.kind === 'acquisitionEntry' &&
            source.acquisition.owner.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY &&
            source.acquisition.acquisitionRole === 'box',
        ),
      answers(false, false, false),
    ],
    [
      "a Mystery Boon's hidden boon",
      () => loadCheckpoint('underworld-f-trait-order-checks'),
      (project) =>
        firstSource(
          project,
          (source) =>
            source.acquisition.owner.kind === 'acquisitionEntry' &&
            source.acquisition.owner.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY &&
            source.acquisition.acquisitionRole === 'hiddenSource',
        ),
      answers(false, false, false),
    ],
    [
      "the Contract pedestal's item",
      () => loadCheckpoint('underworld-zagreus-contract'),
      (project) =>
        firstSource(
          project,
          (source) => source.acquisition.owner.kind === 'infernalContractPedestal',
        ),
      answers(false, false, true),
    ],
    [
      "Quick Buck's generated gold",
      () => loadCheckpoint('surface-n-quick-buck'),
      (project) => firstSource(project, atSite('traitGenerated:')),
      answers(true, false, false),
    ],
    [
      "a Nemesis event's pickup",
      () => loadCheckpoint('nemesis-f-trait-trade'),
      (project) => firstSource(project, atSite('nemesisGenerated:')),
      answers(true, false, false),
    ],
    [
      "Eris's gift",
      once(createFreshFileRouteProject),
      (project) => firstSource(project, atSite(ERIS_GIFT_SITE_KEY)),
      answers(false, false, true),
    ],
    [
      "Heracles's bounty",
      heracles,
      (project) => firstSource(project, atSite('heraclesBounty:')),
      answers(true, false, false),
    ],
    [
      "a challenge switch's claim",
      challengeSwitch,
      (project) => firstSource(project, atSite(CHALLENGE_SWITCH_SITE_KEY)),
      answers(true, false, true),
    ],
    [
      "an Anomaly's reward, spawned unduplicable",
      () => loadCheckpoint('underworld-g-anomaly-roster'),
      (project) =>
        firstSource(
          project,
          (source, room) =>
            source.acquisition.owner.kind === 'incomingReward' && room.state.kind === 'anomaly',
        ),
      answers(false, true, true),
    ],
  ];

  it.each(rows)('%s offers what its commands take', (_, load, pick, expected) => {
    const project = load();
    const acquisition = pick(project);
    const candidate = acquisitionConversionCandidateForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, project),
      acquisition,
    );
    // Every verb is judged at a reached row: no answer passes for want of an assessment.
    const offered = {
      seaStar: candidate?.seaStarAssessment?.permitted,
      artificer: candidate?.artificerAssessment?.permitted,
      goldify: candidate?.timePieceAssessment?.permitted,
    };
    expect(offered).toEqual(expected);
    let converted: ProjectDocument | undefined;
    const taken = {
      seaStar: accepts(() =>
        applyProjectCommand(project, catalog, {
          kind: 'ReplaceSeaStarResult',
          acquisition,
          procced: true,
        }),
      ),
      artificer: accepts(() => {
        converted = applyProjectCommand(project, catalog, {
          kind: 'ReplaceAcquisitionDisposition',
          acquisition,
          value: { kind: 'artificer' },
        });
      }),
      goldify: accepts(() =>
        applyProjectCommand(project, catalog, {
          kind: 'ReplaceAcquisitionDisposition',
          acquisition,
          value: { kind: 'timePiece' },
        }),
      ),
    };
    // Sea Star's command reads the same static answer the offer does.
    expect(taken.seaStar).toBe(expected.seaStar);
    // A conversion is taken wherever it is offered. Beyond that, the commands
    // refuse only what the pickup's properties refuse: what its acquisition
    // declares ineligible stays a repairable finding of the walk.
    const declared = declaredConversions(project, acquisition);
    for (const verb of ['artificer', 'goldify'] as const) {
      if (expected[verb]) expect(taken[verb]).toBe(true);
      else if (taken[verb]) expect(declared[verb]).toBe(false);
    }
    // The save codec loads the converted plan, and refuses an entry its properties refuse.
    if (converted !== undefined)
      expect(() => parseProjectDocument(encodeProjectDocument(converted!), catalog)).not.toThrow();
    else if (
      acquisition.owner.kind === 'acquisitionEntry' &&
      !authoredPickupProperties(
        catalog,
        createBiomeAddress(acquisition.routeKey, acquisition.biomeKey),
        roomOf(project, acquisition),
        [],
        acquisition.owner,
      ).artificer
    )
      expect(() => decodeWithArtificer(project, acquisition)).toThrow(
        /its pickup cannot take Artificer/,
      );
  });
});

describe('pickup producers', () => {
  it('recognizes every pickup entry the checkpoint plans hold', () => {
    const unplaced = checkpointRegistry.flatMap(({ entry, load }) => {
      const project = load();
      return project.route.biomes.flatMap((biome) => {
        const address = createBiomeAddress(project.route.routeKey, biome.biomeKey);
        return (biome.topology?.occurrences ?? []).flatMap((room) =>
          authoredAcquisitionSources(address, room).flatMap((source) =>
            authoredPickupProperties(catalog, address, room, [], source.acquisition.owner) ===
            UNPLACED
              ? [`${entry.id} ${semanticAddressKey(source.acquisition.owner)}`]
              : [],
          ),
        );
      });
    });
    expect(unplaced).toEqual([]);
  });

  it('places nothing for an entry no producer places', () => {
    const project = shipRoomSeaStarShrineProject();
    const room = roomOf(project, shipBones);
    const stray = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(shipRoom, 'roomExit'),
      'stray',
    );
    expect(authoredPickupProperties(catalog, oBiome, room, [], stray)).toBe(UNPLACED);
  });
});

describe('the persisted Artificer of a Sea Star copy or a Hermes delivery', () => {
  it.each([
    ['a Sea Star copy', shipBonesCopy],
    ['a Hermes delivery', shipNectarDelivery],
  ] as const)('round-trips the replacement of %s', (_, source) => {
    const project = shipRoomArtificerProject(source);
    const room = roomOf(project, source);
    const site = acquisitionSiteStorageKey(artificerAcquisitionSite(shipRoom, source.owner));
    expect(
      room.acquisitionSites?.[site]?.pickupEntries?.[
        artificerReplacementEntryKey(source.owner, 'self')
      ]?.offer,
    ).toEqual({ rewardType: 'MaxHealthDrop' });
    expect(parseProjectDocument(encodeProjectDocument(project), catalog)).toEqual(project);
  });

  it('still loads a plan saved at the revision before', () => {
    const project = shipRoomSeaStarShrineProject();
    const saved = { ...JSON.parse(encodeProjectDocument(project)), schemaRevision: 1 };
    expect(parseProjectDocument(JSON.stringify(saved), catalog)).toEqual(project);
  });
});
