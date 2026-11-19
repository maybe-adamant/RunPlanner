import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  acquisitionSiteFromStorageKey,
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createShopOfferAddress,
  encodeProjectDocument,
  parseArtificerReplacementEntryKey,
  parseEchoLastRewardPickupEntryKey,
  parseProjectDocument,
  type AcquisitionRoleAddress,
  type ProjectDocument,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import { loadDreamHeraArtificerEchoCheckpoint } from '@run-planner/test-fixtures/checkpoints/dream';
import { loadSurfaceNBuriedTreasureCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { createEchoGoldHPrebossProject, goldenHBiome } from '@run-planner/test-fixtures/underworld';
import { nBiome } from '@run-planner/test-fixtures/surface';
import { artificerReplacementOffers } from '../../src/authored-project/acquisition/artificer';
import {
  PICKUP_CARRY,
  authoredPickupProperties,
  derivedPickupProperties,
  pickupRoleStatic,
  placedPickupProperties,
  type PickupProperties,
  type PickupTransformation,
} from '../../src/authored-project/acquisition/pickup-properties';
import { resolveAcquisitionRole } from '../../src/reward-kernel/history';
import {
  shipBones,
  shipBonesCopy,
  shipNectarDelivery,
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
    // The same object used again keeps its own Goldify and payment.
    ['seaStarSameObject', anyParent, true, record(false, false, false, true), 'parent'],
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
    ['hermesDelivery', anyParent, true, record(false, false, true, false), 'site'],
    ['boxUnwrap', anyParent, true, record(true, false, false, false), 'site'],
  ])(
    'carries %s from its parent',
    (transformation, parent, parentCanDuplicate, expected, carry) => {
      expect(derivedPickupProperties(transformation, parent, parentCanDuplicate)).toEqual(expected);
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
      derivedPickupProperties('artificer', placedPickupProperties({ kind: 'drop' }), true),
    ).toMatchObject({ artificer: false });
  });

  it("reads a role's acquisition and producer declarations through the pickup's properties", () => {
    const drop = placedPickupProperties({ kind: 'drop' });
    const nectar = { offer: { rewardType: 'GiftDrop' }, producerLifecycleKey: 'RoomReward' };
    expect(
      pickupRoleStatic(catalog, drop, nectar, 'self', 'roomRewardPickup', 'GiftDrop'),
    ).toMatchObject({ seaStar: true, artificer: true, goldify: true });
    expect(
      pickupRoleStatic(
        catalog,
        placedPickupProperties({ kind: 'purchase' }),
        nectar,
        'self',
        'roomRewardPickup',
        'GiftDrop',
      ),
    ).toMatchObject({ seaStar: false, artificer: false, goldify: false });
    // Echo's replay binding refuses the Artificer; Eris's gift never duplicates.
    expect(
      pickupRoleStatic(
        catalog,
        drop,
        { ...nectar, producerLifecycleKey: 'EchoLastReward' },
        'self',
        'echoReplay',
        'GiftDrop',
      ),
    ).toMatchObject({ blocksArtificerConversion: true, artificer: false });
    expect(
      pickupRoleStatic(
        catalog,
        drop,
        { offer: { rewardType: 'MetaCurrencyDrop' }, producerLifecycleKey: 'ErisCursePickup' },
        'self',
        'roomRewardPickup',
        'MetaCurrencyDrop',
      ),
    ).toMatchObject({ duplicationExempt: true, seaStar: false });
    // A Mystery Boon's hidden boon carries the box unwrap's properties.
    expect(
      pickupRoleStatic(
        catalog,
        placedPickupProperties({ kind: 'purchase' }),
        {
          offer: {
            rewardType: 'BlindBoxLoot',
            payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
          },
          producerLifecycleKey: 'WorldShop',
        },
        'hiddenSource',
        'afterUnwrap',
        'ApolloUpgrade',
      ).properties,
    ).toEqual(derivedPickupProperties('boxUnwrap', placedPickupProperties({ kind: 'purchase' })));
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

describe('a pickup offers only what acceptance takes', () => {
  const dream = loadDreamHeraArtificerEchoCheckpoint();
  const dreamH = createBiomeAddress('Dream', 'H');
  const dreamRoom = (id: string) => createOccurrenceAddress(dreamH, createOccurrenceId(id));
  const dreamFields = dreamRoom('a6b19a5f-d499-48d1-ae59-30aed524f968');
  const fieldsSites = roomOf(
    dream,
    createAcquisitionRoleAddress(
      createLocalRewardAddress(dreamH, dreamFields.occurrenceId, 'optionalRewards', 'optional1'),
      'self',
    ),
  ).acquisitionSites!;
  const dreamReplacement = Object.entries(fieldsSites).flatMap(([storageKey, site]) =>
    Object.entries(site.pickupEntries ?? {}).flatMap(([entryKey, entry]) =>
      parseArtificerReplacementEntryKey(entryKey) === undefined || entry === null
        ? []
        : [
            createAcquisitionRoleAddress(
              createAcquisitionEntryAddress(
                acquisitionSiteFromStorageKey(dreamFields, storageKey)!,
                entryKey,
              ),
              Object.keys(entry.dispositionByAcquisitionRole)[0]!,
            ),
          ],
    ),
  )[0]!;
  const bridge = dreamRoom('78369aea-a352-409f-9ab6-0694e96e0339');
  const echoEntryKey = Object.keys(
    dream.route.biomes[0]!.topology!.occurrences.find(
      (room) => room.occurrenceId === bridge.occurrenceId,
    )!.acquisitionSites!.roomExit!.pickupEntries!,
  ).find((key) => parseEchoLastRewardPickupEntryKey(key) !== undefined)!;

  const ship = shipRoomSeaStarShrineProject();
  const buried = loadSurfaceNBuriedTreasureCheckpoint();
  const buriedRoom = buried.route.biomes
    .find((biome) => biome.biomeKey === 'N')!
    .topology!.occurrences.find((room) => room.occurrenceId === 'surface-n-prehub')!;
  const buriedSite = Object.keys(buriedRoom.acquisitionSites!).find((key) =>
    key.startsWith('traitGenerated:'),
  )!;
  const echoGoldShop = createOccurrenceAddress(
    goldenHBiome,
    createOccurrenceId('golden-h-preboss-shop'),
  );
  const echoGoldEntry = createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(echoGoldShop, 'roomExit'),
    'echoDoubleShopReward',
  );
  const echoGold = applyProjectCommand(
    applyProjectCommand(createEchoGoldHPrebossProject(), catalog, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer: createShopOfferAddress(goldenHBiome, echoGoldShop.occurrenceId, 'Minor'),
      purchased: true,
    }),
    catalog,
    {
      kind: 'PlaceEchoGoldPickup',
      entry: echoGoldEntry,
      sourceOfferKey: 'Minor',
    },
  );

  it.each<[string, ProjectDocument, AcquisitionRoleAddress, boolean]>([
    ['a ship wheel reward', ship, shipBones, true],
    ["Sea Star's copy of a consumable", ship, shipBonesCopy, false],
    ['a Hermes Shrine delivery', ship, shipNectarDelivery, false],
    [
      'a Fields optional reward',
      dream,
      createAcquisitionRoleAddress(
        createLocalRewardAddress(dreamH, dreamFields.occurrenceId, 'optionalRewards', 'optional2'),
        'self',
      ),
      true,
    ],
    ["the Artificer's replacement", dream, dreamReplacement, false],
    [
      "Echo's replay of the last reward",
      dream,
      createAcquisitionRoleAddress(
        createAcquisitionEntryAddress(
          createAcquisitionSiteAddress(bridge, 'roomExit'),
          echoEntryKey,
        ),
        'self',
      ),
      false,
    ],
    [
      'a World Shop purchase',
      dream,
      createAcquisitionRoleAddress(
        createShopOfferAddress(dreamH, createOccurrenceId('dream-user-h-preboss'), 'Minor'),
        'self',
      ),
      true,
    ],
    [
      "Gold Gold Gold's copy of a purchase",
      echoGold,
      createAcquisitionRoleAddress(echoGoldEntry, 'self'),
      true,
    ],
    [
      "a trait's generated pickup",
      buried,
      createAcquisitionRoleAddress(
        createAcquisitionEntryAddress(
          createAcquisitionSiteAddress(
            createOccurrenceAddress(nBiome, buriedRoom.occurrenceId),
            buriedSite,
          ),
          Object.keys(buriedRoom.acquisitionSites![buriedSite]!.pickupEntries!)[0]!,
        ),
        'self',
      ),
      true,
    ],
  ])('%s takes Artificer exactly where its properties allow', (_, project, acquisition, takes) => {
    const room = roomOf(project, acquisition);
    expect(
      authoredPickupProperties(
        catalog,
        createBiomeAddress(acquisition.routeKey, acquisition.biomeKey),
        room,
        acquisition.owner,
      ).artificer,
    ).toBe(takes);
    let converted: ProjectDocument | undefined;
    expect(
      accepts(() => {
        converted = applyProjectCommand(project, catalog, {
          kind: 'ReplaceAcquisitionDisposition',
          acquisition,
          value: { kind: 'artificer' },
        });
      }),
    ).toBe(takes);
    // The save codec loads the converted plan, and refuses an entry stored converted.
    if (converted !== undefined)
      expect(accepts(() => parseProjectDocument(encodeProjectDocument(converted!), catalog))).toBe(
        true,
      );
    else if (acquisition.owner.kind === 'acquisitionEntry')
      expect(() => decodeWithArtificer(project, acquisition)).toThrow(
        /its pickup cannot take Artificer/,
      );
    // The offer never shows what its properties refuse.
    const permitted = acquisitionConversionCandidateForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, project),
      acquisition,
    )?.artificerAssessment?.permitted;
    if (!takes) expect(permitted ?? false).toBe(false);
  });
});
