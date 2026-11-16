import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAdditionalExitAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  roomActionKey,
  semanticAddressKey,
  type OccurrenceAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { worldShopItemPoints } from '@run-planner/engine/catalog-schema';
import {
  simulateProjectAssembly,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import {
  createFreshFileRouteProject,
  freshFileGBiome,
  freshFileGIntroId,
} from '@run-planner/test-fixtures/fresh-file';
import { liveRoomForProjectEvaluationAssembly } from '../../src/simulation/evaluation/live-room';
import {
  liveRoomMapForProjectEvaluationAssembly,
  storyNpcPoint,
  type LiveMapThing,
  type LiveRoomMap,
} from '../../src/simulation/evaluation/live-room-map';
import { roomLayoutAuthoringForProjectEvaluationAssembly } from '../../src/simulation/evaluation/room-layout-authoring';
import { roomObjectAnchorSlotsForProjectEvaluationAssembly } from '../../src/simulation/evaluation/room-object-anchors';
import { canonicalRoom, goldenCheckpoints } from '../support/live-room';

interface Loaded {
  readonly project: ProjectDocument;
  readonly assembly: ProjectEvaluationAssembly;
}

function golden(id: string): Loaded {
  const checkpoint = goldenCheckpoints.find(({ entry }) => entry.id === id);
  if (checkpoint === undefined) throw new Error(`no checkpoint ${id}`);
  const project = checkpoint.load();
  return { project, assembly: simulateProjectAssembly(catalog, project) };
}

/** The first occurrence of the game room in the plan. */
function roomNamed({ project }: Loaded, gameName: string): OccurrenceAddress {
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? [])
      if (occurrence.gameName === gameName)
        return createOccurrenceAddress(
          createBiomeAddress(project.route.routeKey, biome.biomeKey),
          occurrence.occurrenceId,
        );
  throw new Error(`no ${gameName}`);
}

function mapOf({ assembly }: Loaded, occurrence: OccurrenceAddress): LiveRoomMap {
  const live = liveRoomForProjectEvaluationAssembly(catalog, assembly, occurrence);
  if (live === undefined) throw new Error('room not reached');
  const map = liveRoomMapForProjectEvaluationAssembly(catalog, assembly, live);
  if (map === undefined) throw new Error('room has no map');
  return map;
}

const keyOf = (thing: LiveMapThing) =>
  `${
    thing.item.kind === 'pickup'
      ? roomActionKey(thing.item.reference)
      : `${thing.item.object} ${semanticAddressKey(thing.item.owner)}`
  } ${JSON.stringify(thing.part ?? null)}`;

/** Each thing once, checking it holds the same spot at every gap it shows. */
function thingsOf(map: LiveRoomMap): readonly LiveMapThing[] {
  const things = new Map<string, LiveMapThing>();
  for (const gap of map.gaps)
    for (const thing of gap.things) {
      const known = things.get(keyOf(thing));
      if (known !== undefined) expect(thing.spot).toEqual(known.spot);
      else things.set(keyOf(thing), thing);
    }
  return [...things.values()];
}

const objectsOf = (things: readonly LiveMapThing[], object: string) =>
  things.filter((thing) => thing.item.kind === 'object' && thing.item.object === object);
const pickupOf = (things: readonly LiveMapThing[], referenceKind: string) =>
  things.find(
    (thing) => thing.item.kind === 'pickup' && thing.item.reference.kind === referenceKind,
  );
const at = (point: { readonly x: number; readonly y: number }) => ({ x: point.x, y: point.y });
const exactly = (point: { readonly x: number; readonly y: number }) => ({
  ...at(point),
  precision: 'exact',
});
const distance = (left: LiveMapThing, right: LiveMapThing) =>
  Math.hypot(left.spot.x - right.spot.x, left.spot.y - right.spot.y);
const mapPoints = (gameName: string) => catalog.rooms.byKey[gameName]!.mapPoints!;

describe('live room map', () => {
  it('resolves each story room to exactly its one interactable NPC', () => {
    const stories = {
      F_Story01: 'Arachne',
      G_Story01: 'Narcissus',
      H_Bridge01: 'Echo',
      I_Story01: 'Hades',
      N_Story01: 'Medea',
      O_Story01: 'Circe',
      P_Story01: 'Dionysus',
    } as const;
    // Every story giver and every room declaring NPC points is one of these pairs.
    expect(
      new Set(
        catalog.encounterDefinitions.values.flatMap((definition) =>
          definition.kind === 'story' && definition.traitOfferProducer !== undefined
            ? [definition.traitOfferProducer.giverKey]
            : [],
        ),
      ),
    ).toEqual(new Set(Object.values(stories)));
    expect(
      catalog.rooms.values
        .filter((room) => (room.mapPoints?.npcPoints?.length ?? 0) > 0)
        .map((room) => room.gameName)
        .sort(),
    ).toEqual(Object.keys(stories).sort());
    for (const [gameName, giver] of Object.entries(stories))
      expect(storyNpcPoint(catalog.rooms.byKey[gameName]!, giver), gameName).toBeDefined();
  });

  it('stands a story NPC on its point and its gift beside it', () => {
    const loaded = golden('underworld-fg');
    const things = thingsOf(mapOf(loaded, roomNamed(loaded, 'G_Story01')));
    const [narcissus] = objectsOf(things, 'encounterContact');
    expect(narcissus?.spot).toEqual(exactly(mapPoints('G_Story01').npcPoints![0]!));
    const gift = pickupOf(things, 'interactAcquisitionEntry');
    expect(gift?.spot.precision).toBe('arranged');
    expect(distance(gift!, narcissus!)).toBeGreaterThanOrEqual(100);
  });

  it('puts a reward on its declared reward point exactly', () => {
    const loaded = golden('underworld-ixion-chaos');
    const things = thingsOf(mapOf(loaded, roomNamed(loaded, 'Chaos_01')));
    expect(pickupOf(things, 'interactIncomingReward')?.spot).toEqual(
      exactly(mapPoints('Chaos_01').rewardPoint!),
    );
  });

  it('hides an Arachne fight’s reward in its chosen cocoon', () => {
    const loaded = golden('underworld-arachne-cocoons');
    const fight = roomNamed(loaded, 'F_Combat06');
    const chosen = loaded.project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((occurrence) => occurrence.occurrenceId === fight.occurrenceId)!;
    const [cocoonId] = Object.values(chosen.encounters.customizationByPhase ?? {}).flatMap(
      (decisions) =>
        Object.values(decisions).flatMap((value) =>
          value.kind === 'cocoonRewardPoint' ? [value.spawnPointId] : [],
        ),
    );
    const cocoon = mapPoints('F_Combat06').cocoonRewardPoints!.find(
      (point) => point.id === cocoonId,
    )!;
    const things = thingsOf(mapOf(loaded, fight));
    expect(pickupOf(things, 'interactIncomingReward')?.spot).toEqual(exactly(cocoon));
  });

  it('keeps each World Shop item on its original slot, a bought slot empty and the restock on it', () => {
    const loaded = golden('underworld-world-shop-travel-deal');
    const shop = roomNamed(loaded, 'F_PreBoss01');
    const map = mapOf(loaded, shop);
    const room = canonicalRoom(loaded.assembly, shop)!;
    const slots = new Map(
      worldShopItemPoints(
        mapPoints('F_PreBoss01'),
        room.entryState?.kind === 'shop'
          ? room.entryState.offers.map((offer) => offer.offerKey)
          : [],
      ).map(({ item, point }) => [item, exactly(point)]),
    );
    const parts = (gap: number) =>
      new Map(
        map.gaps[gap]!.things.map((thing) => [
          thing.part?.kind === 'shopOffer' ? thing.part.offerKey : thing.part?.kind,
          thing.spot,
        ]),
      );
    // Before the first purchase every item stands on its own slot.
    for (const [offerKey, spot] of parts(0)) expect(spot).toEqual(slots.get(offerKey!));
    // Buying MajorNonBoon empties its slot; Travel Deal restocks that same slot, the rest stay.
    const after = parts(1);
    expect(after.has('MajorNonBoon')).toBe(false);
    expect(after.get('travelDealRefill')).toEqual(slots.get('MajorNonBoon'));
    expect(after.get('Boon')).toEqual(slots.get('Boon'));
    expect(after.get('Minor')).toEqual(slots.get('Minor'));
  });

  it('stands every Ship wheel of a room, and its offers, on the wheel spots', () => {
    const loaded = golden('surface-p-steady-growth-shrine-frontier');
    const things = thingsOf(mapOf(loaded, roomNamed(loaded, 'O_Combat10')));
    const wheel = mapPoints('O_Combat10').shipWheel!;
    const wheels = objectsOf(things, 'rewardWheel');
    const owners = new Set(
      wheels.map(({ item }) => keyOf({ item, spot: exactly(wheel) as LiveMapThing['spot'] })),
    );
    expect(owners.size).toBeGreaterThanOrEqual(2);
    for (const thing of wheels)
      expect(thing.spot).toEqual(
        thing.part === undefined ? exactly(wheel) : expect.objectContaining({ precision: 'exact' }),
      );
    for (const thing of wheels.filter((candidate) => candidate.part !== undefined))
      expect([exactly(wheel.leftOffer), exactly(wheel.rightOffer)]).toContainEqual(thing.spot);
  });

  it('stands a Well, a Pool and a Shrine on the anchors they occupy, and the fountain on its point', () => {
    for (const [checkpoint, gameName] of [
      ['underworld-fg', 'F_PostBoss01'],
      ['surface-n', 'N_PostBoss01'],
    ] as const) {
      const loaded = golden(checkpoint);
      const room = roomNamed(loaded, gameName);
      const things = thingsOf(mapOf(loaded, room));
      const points = mapPoints(gameName);
      const anchors = roomObjectAnchorSlotsForProjectEvaluationAssembly(
        catalog,
        loaded.assembly,
        room,
      )!.anchors;
      let anchored = 0;
      for (const object of ['stygianWell', 'purgingPool', 'hermesShrine'] as const)
        for (const thing of objectsOf(things, object)) {
          const anchorId = anchors.find((anchor) => anchor.occupant === object)!.anchorId;
          expect(thing.spot, object).toEqual(
            exactly(points.challengeSwitchAnchors.find((anchor) => anchor.id === anchorId)!),
          );
          anchored += 1;
        }
      expect(anchored).toBeGreaterThan(0);
      expect(objectsOf(things, 'fountain')[0]?.spot).toEqual(exactly(points.healthFountainPoint!));
    }
  });

  it('stands the Contract pedestal on its point', () => {
    const loaded = golden('underworld-zagreus-contract');
    const things = thingsOf(mapOf(loaded, roomNamed(loaded, 'G_PreBoss01')));
    expect(objectsOf(things, 'contractPedestal')[0]?.spot).toEqual(
      exactly(mapPoints('G_PreBoss01').contractPedestalPoint!),
    );
  });

  it('arranges a combat reward and its field NPC apart, from the sole loot point', () => {
    const loaded = golden('underworld-f-trait-order-checks');
    const things = thingsOf(mapOf(loaded, roomNamed(loaded, 'F_Combat16')));
    const reward = pickupOf(things, 'interactIncomingReward');
    const [artemis] = objectsOf(things, 'encounterContact');
    expect(reward?.spot).toEqual({
      ...at(mapPoints('F_Combat16').lootPoints[0]!),
      precision: 'arranged',
    });
    expect(artemis?.spot.precision).toBe('arranged');
    expect(distance(reward!, artemis!)).toBeGreaterThanOrEqual(100);
  });

  it('spreads a delivery and drops over the free spots nearest the reward, each kept apart', () => {
    const loaded = golden('surface-scheduled-lifecycle');
    const things = thingsOf(mapOf(loaded, roomNamed(loaded, 'P_Combat03')));
    const points = mapPoints('P_Combat03');
    const reward = pickupOf(things, 'interactIncomingReward')!;
    const delivery = things.find(
      (thing) =>
        thing.item.kind === 'pickup' &&
        thing.item.reference.kind === 'interactAcquisitionEntry' &&
        thing.item.reference.siteKey === 'hermesShrineDelivery',
    );
    expect(delivery).toBeDefined();
    expect(things.length).toBeGreaterThanOrEqual(3);
    // The reward takes the sole loot point; everything after it a free pool point.
    expect(reward.spot).toEqual({ ...at(points.lootPoints[0]!), precision: 'arranged' });
    const pool = points.freeSpotPool.map(at);
    for (const thing of things) {
      expect(thing.spot.precision).toBe('arranged');
      if (thing !== reward) expect(pool).toContainEqual(at(thing.spot));
      for (const other of things)
        if (other !== thing) expect(distance(thing, other)).toBeGreaterThanOrEqual(100);
    }
  });

  it('falls back to the entry HeroEnd in a room without loot points', () => {
    const loaded = golden('underworld-zagreus-contract');
    const boss = roomNamed(loaded, 'C_Boss01');
    const points = mapPoints('C_Boss01');
    expect(points.lootPoints).toEqual([]);
    expect(points.rewardPoint).toBeUndefined();
    const entry = roomLayoutAuthoringForProjectEvaluationAssembly(loaded.assembly, boss)!.settlement
      .entry;
    const end = points.heroEnds.find(
      (point) => entry.kind !== 'unknown' && point.id === entry.point.endPointId,
    )!;
    const drop = pickupOf(thingsOf(mapOf(loaded, boss)), 'collectRequiredReward');
    expect(drop?.spot).toEqual({ ...at(end), precision: 'arranged' });
  });

  it('stands Fields cages and their rewards together on their slots, and Nemesis on hers', () => {
    const loaded = golden('nemesis-h-fields');
    const fields = roomNamed(loaded, 'H_Combat05');
    const things = thingsOf(mapOf(loaded, fields));
    const room = canonicalRoom(loaded.assembly, fields)!;
    const spatial = room.fieldsSpatial!;
    const points = mapPoints('H_Combat05');
    const cagePoint = (slotKey: string) =>
      exactly(
        points.fieldsCagePoints!.find((point) => point.id === spatial.cagePointIdBySlot[slotKey])!,
      );
    const cages = objectsOf(things, 'fieldsCage');
    expect(cages.length).toBeGreaterThan(0);
    for (const cage of cages) {
      const phaseKey =
        cage.item.kind === 'object' && 'phaseKey' in cage.item.owner
          ? cage.item.owner.phaseKey
          : undefined;
      const slotKey = room.localRewards!.find(
        (reward) => reward.encounterPhaseKey === phaseKey,
      )!.slotKey;
      expect(cage.spot).toEqual(cagePoint(slotKey));
      // Its caged reward stands on the same point.
      const reward = things.find(
        (thing) =>
          thing.item.kind === 'pickup' &&
          thing.item.reference.kind === 'interactLocalReward' &&
          thing.item.reference.slotKey === slotKey,
      );
      expect(reward?.spot).toEqual(cage.spot);
    }
    for (const thing of things)
      if (thing.item.kind === 'pickup' && thing.item.reference.kind === 'interactLocalReward')
        expect(thing.spot.precision, keyOf(thing)).toBe('exact');
    expect(objectsOf(things, 'encounterContact')[0]?.spot).toEqual(
      exactly(points.fieldsOptionalPoints!.find((point) => point.id === spatial.nemesisPointId)!),
    );
  });

  it('moves Eris off the Chaos gate she would share, and keeps her on her point otherwise', () => {
    const intro = createOccurrenceAddress(freshFileGBiome, freshFileGIntroId);
    const withEris = applyProjectCommand(createFreshFileRouteProject(), catalog, {
      kind: 'SetErisSpawned',
      occurrence: intro,
      spawned: true,
    });
    const eris = (project: ProjectDocument) =>
      objectsOf(
        thingsOf(mapOf({ project, assembly: simulateProjectAssembly(catalog, project) }, intro)),
        'eris',
      )[0]!.spot;
    const erisPoint = mapPoints('G_Intro').erisPoint!;
    expect(eris(withEris)).toEqual(exactly(erisPoint));
    // The intro's one SecretPoint is Eris's point, so a Chaos gate there takes it first.
    // Edit settlement stores the gate's point on first reach; the test stores it directly.
    const gate = createAdditionalExitAddress(freshFileGBiome, freshFileGIntroId, 'chaos');
    const withGate = applyProjectCommand(
      applyProjectCommand(withEris, catalog, {
        kind: 'AddChaos',
        additional: gate,
        occurrenceId: createOccurrenceId('live-map-chaos'),
      }),
      catalog,
      { kind: 'SetChaosSpawnPoint', additional: gate, spawnPointIndex: 1 },
    );
    expect(mapPoints('G_Intro').secretPoints.map((point) => point.id)).toEqual([erisPoint.id]);
    const moved = eris(withGate);
    expect(moved.precision).toBe('arranged');
    expect(Math.hypot(moved.x - erisPoint.x, moved.y - erisPoint.y)).toBeGreaterThanOrEqual(100);
  });
});
