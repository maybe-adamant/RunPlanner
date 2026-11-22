import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAdditionalExitAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createEncounterPhaseAddress,
  createRoomActionAddress,
  createGorgonPhaseAddress,
  createRouteStartKeepsakeSelectionAddress,
  createTraitOfferAddress,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createShopOfferAddress,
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
import { collectTestRequiredItems } from '@run-planner/test-fixtures/shared';
import {
  loadUnderworldFGHICheckpoint,
  loadUnderworldFigLeafCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { createGoldenFGHProject, goldenHBiome } from '@run-planner/test-fixtures/underworld';
import { liveRoomForProjectEvaluationAssembly } from '../../src/simulation/evaluation/live-room';
import {
  liveRoomMapForProjectEvaluationAssembly,
  storyNpcPoint,
  type LiveMapThing,
  type LiveRoomMap,
} from '../../src/simulation/evaluation/live-room-map';
import { roomLayoutAuthoringForProjectEvaluationAssembly } from '../../src/simulation/evaluation/room-layout-authoring';
import { roomObjectAnchorSlotsForProjectEvaluationAssembly } from '../../src/simulation/evaluation/room-object-anchors';
import { spawnedLootForProjectEvaluationAssembly } from '../../src/simulation/evaluation/spawned-loot';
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

/** Every moment, then the room as it is left. */
const momentsOf = (map: LiveRoomMap) => [
  ...map.moments,
  ...(map.end === undefined ? [] : [map.end]),
];

/** Each thing once, checking it holds the same spot at every moment it shows. */
function thingsOf(map: LiveRoomMap): readonly LiveMapThing[] {
  const things = new Map<string, LiveMapThing>();
  for (const moment of momentsOf(map))
    for (const thing of moment.things) {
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

type Moment = LiveRoomMap['moments'][number];
const momentKey = (moment: Moment) =>
  moment.entry.kind === 'event' ? moment.entry.key : moment.entry.actionKey;
const momentNamed = (map: LiveRoomMap, key: string) => {
  const moment = map.moments.find((candidate) => momentKey(candidate) === key);
  if (moment === undefined) throw new Error(`no moment ${key}`);
  return moment;
};
const has = (moment: Pick<Moment, 'things'>, key: string) =>
  moment.things.find(
    (thing) => thing.item.kind === 'pickup' && roomActionKey(thing.item.reference) === key,
  );
const hasObject = (moment: Pick<Moment, 'things'>, object: string) =>
  moment.things.some((thing) => thing.item.kind === 'object' && thing.item.object === object);
/** The key of the first moment showing a pickup. */
const firstShown = (map: LiveRoomMap, key: string) => {
  const moment = map.moments.find((candidate) => has(candidate, key) !== undefined);
  return moment === undefined ? undefined : momentKey(moment);
};
/** The free-pool point nearest an anchor, at least the spacing from every other spot drawn. */
const nearestClearPoolPoint = (
  gameName: string,
  anchor: { readonly x: number; readonly y: number },
  others: readonly { readonly x: number; readonly y: number }[],
  spacing: number,
) =>
  [...mapPoints(gameName).freeSpotPool]
    .sort(
      (left, right) =>
        Math.hypot(left.x - anchor.x, left.y - anchor.y) -
        Math.hypot(right.x - anchor.x, right.y - anchor.y),
    )
    .find((point) =>
      others.every((spot) => Math.hypot(spot.x - point.x, spot.y - point.y) >= spacing),
    );
const deliveryKey = (map: LiveRoomMap) =>
  momentsOf(map)
    .flatMap((moment) => moment.things)
    .flatMap((thing) =>
      thing.item.kind === 'pickup' &&
      thing.item.reference.kind === 'interactAcquisitionEntry' &&
      thing.item.reference.siteKey === 'hermesShrineDelivery'
        ? [roomActionKey(thing.item.reference)]
        : [],
    )[0]!;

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
    // A free-spot pool point within reach of its source is taken before any ring point.
    expect(mapPoints('G_Story01').freeSpotPool.map(at)).toContainEqual(at(gift!.spot));
    expect(distance(gift!, narcissus!)).toBeLessThanOrEqual(300);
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
    const momentKey = (moment: LiveRoomMap['moments'][number]) =>
      moment.entry.kind === 'event' ? moment.entry.key : moment.entry.actionKey;
    const parts = (key: string) =>
      new Map(
        map.moments
          .find((moment) => momentKey(moment) === key)!
          .things.map((thing) => [
            thing.part?.kind === 'shopOffer' ? thing.part.offerKey : thing.part?.kind,
            thing.spot,
          ]),
      );
    // Before the first purchase every item stands on its own slot.
    for (const [offerKey, spot] of parts('roomEntered')) expect(spot).toEqual(slots.get(offerKey!));
    // Buying MajorNonBoon empties its slot; Travel Deal restocks that same slot, the rest stay.
    const after = parts(roomActionKey({ kind: 'interactShopOffer', offerKey: 'MajorNonBoon' }));
    expect(after.has('MajorNonBoon')).toBe(false);
    expect(after.get('travelDealRefill')).toEqual(slots.get('MajorNonBoon'));
    expect(after.get('Boon')).toEqual(slots.get('Boon'));
    expect(after.get('Minor')).toEqual(slots.get('Minor'));
  });

  it('shows a Travel Deal item from the purchase restocking it, even with another purchase before it is bought', () => {
    const loaded = golden('underworld-f-trait-order-checks');
    const shop = roomNamed(loaded, 'F_PreBoss01');
    // Boon restocks; MajorNonBoon is bought before the Travel Deal item.
    const project = applyProjectCommand(loaded.project, catalog, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer: createShopOfferAddress(
        createBiomeAddress(shop.routeKey, shop.biomeKey),
        shop.occurrenceId,
        'MajorNonBoon',
      ),
      purchased: true,
      index: 2,
    });
    const map = mapOf({ project, assembly: simulateProjectAssembly(catalog, project) }, shop);
    const refillAt = map.moments.map((moment) =>
      moment.things.some((thing) => thing.part?.kind === 'travelDealRefill'),
    );
    const keys = map.moments.map(momentKey);
    const restock = keys.indexOf(roomActionKey({ kind: 'interactShopOffer', offerKey: 'Boon' }));
    const bought = keys.indexOf(
      roomActionKey({
        kind: 'interactAcquisitionEntry',
        siteKey: 'roomExit',
        entryKey: 'travelDealRefill',
      }),
    );
    expect(
      keys.indexOf(roomActionKey({ kind: 'interactShopOffer', offerKey: 'MajorNonBoon' })),
    ).toBe(restock + 1);
    expect(bought).toBe(restock + 2);
    expect(refillAt).toEqual(keys.map((_, index) => index >= restock && index < bought));
  });

  it('shows a two-offer wheel’s offers from its opening until it is chosen', () => {
    const loaded = golden('surface-p-steady-growth-shrine-frontier');
    const ship = roomNamed(loaded, 'O_Combat10');
    const biome = createBiomeAddress(ship.routeKey, ship.biomeKey);
    const project = applyProjectCommand(
      applyProjectCommand(loaded.project, catalog, {
        kind: 'ReplaceRewardWheelOfferCount',
        wheel: createRewardWheelAddress(biome, ship.occurrenceId, 'wheel1'),
        offerCount: 2,
      }),
      catalog,
      {
        kind: 'ReplaceRewardWheelOffer',
        offer: createRewardWheelOfferAddress(biome, ship.occurrenceId, 'wheel1', 'offer2'),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
      },
    );
    const map = mapOf({ project, assembly: simulateProjectAssembly(catalog, project) }, ship);
    const wheel = mapPoints('O_Combat10').shipWheel!;
    const offersAt = (key: string) =>
      momentNamed(map, key).things.filter((thing) => thing.part?.kind === 'wheelOffer');
    expect(offersAt('encounterEnd:Intro')).toEqual([]);
    expect(offersAt('wheelsOpen:wheel1').map((thing) => thing.spot)).toEqual([
      exactly(wheel.leftOffer),
      exactly(wheel.rightOffer),
    ]);
    expect(offersAt(roomActionKey({ kind: 'chooseRewardWheel', wheelKey: 'wheel1' }))).toEqual([]);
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

  it('stands a Well, a Pool and a Shrine on the anchors they occupy, and the fountain and rack on their points', () => {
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
      expect(objectsOf(things, 'keepsakeRack')[0]?.spot).toEqual(
        exactly(points.keepsakeRackPoint!),
      );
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

  it('publishes one moment per Timeline entry, keyed as the Timeline keys it, then the room as it is left', () => {
    const loaded = golden('underworld-f-trait-order-checks');
    const room = roomNamed(loaded, 'F_Combat16');
    const map = mapOf(loaded, room);
    const entries = canonicalRoom(loaded.assembly, room)!.roomLifecycleTimeline.entries;
    expect(map.moments.map((moment) => moment.entry)).toEqual(
      entries.flatMap((entry): Moment['entry'][] =>
        entry.kind === 'boundary'
          ? [{ kind: 'event', key: entry.boundary.key }]
          : entry.kind === 'action'
            ? [{ kind: 'action', actionKey: entry.action.key }]
            : [],
      ),
    );
    expect(map.end).toBeDefined();
    // She has left: the room as it is left holds no spot of hers.
    expect('hero' in map.end!).toBe(false);
  });

  it('publishes no moment past a room’s stop, and no room as it is left', () => {
    for (const [checkpoint, gameName] of [
      ['underworld-f-midshop-pom-frontier', 'F_Shop01'],
      ['surface-n-entry-frontier', 'N_Opening01'],
      ['nemesis-f-pom-sea-star', 'F_Combat06'],
    ] as const) {
      const loaded = golden(checkpoint);
      const room = roomNamed(loaded, gameName);
      const map = mapOf(loaded, room);
      const biome = loaded.assembly.evaluation.route.biomes.find(
        (candidate) => candidate.biomeKey === room.biomeKey,
      )!;
      const stop = biome.coverage.kind === 'prefix' ? biome.coverage.roomStop : undefined;
      expect(stop, gameName).toBeDefined();
      const entries = canonicalRoom(loaded.assembly, room)!.roomLifecycleTimeline.entries;
      // Entries before the stop are reached, and the stop's own entry when the walk reached it.
      const reached = entries
        .slice(0, biome.roomStopEntryIndex! + (stop!.at === 'entry' ? 1 : 0))
        .filter((entry) => entry.kind !== 'automaticEffect');
      expect(map.moments.length, gameName).toBe(reached.length);
      expect(map.end, gameName).toBeUndefined();
    }
  });

  it('shows no pickup from the row that takes it onward', () => {
    for (const [checkpoint, gameName] of [
      ['underworld-f-trait-order-checks', 'F_Combat16'],
      ['surface-scheduled-lifecycle', 'O_Combat04'],
      ['nemesis-h-fields', 'H_Combat05'],
      ['surface-shrine-travel-deal', 'N_PostBoss01'],
      ['surface-scheduled-lifecycle', 'P_Combat03'],
    ] as const) {
      const loaded = golden(checkpoint);
      const room = roomNamed(loaded, gameName);
      const map = mapOf(loaded, room);
      const loot = spawnedLootForProjectEvaluationAssembly(catalog, loaded.assembly, room)!;
      const items = [
        ...loot.moments.flatMap((moment) => moment.items),
        ...loot.actionSpawns.flatMap((spawn) => spawn.items),
      ];
      let checked = 0;
      for (const item of items) {
        const key = roomActionKey(item.reference);
        const taken = map.moments.findIndex((moment) => momentKey(moment) === key);
        if (item.placement.kind !== 'placed' || taken < 0) continue;
        for (const moment of momentsOf(map).slice(taken))
          expect(has(moment, key), `${gameName} ${key}`).toBeUndefined();
        checked += 1;
      }
      expect(checked, gameName).toBeGreaterThan(0);
    }
  });

  it('shows a combat reward from its encounter’s end until it is collected, and the hero apart from the fight', () => {
    const loaded = golden('underworld-f-trait-order-checks');
    const room = roomNamed(loaded, 'F_Combat16');
    const map = mapOf(loaded, room);
    const reward = roomActionKey({
      kind: 'interactIncomingReward',
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'self',
    });
    expect(has(momentNamed(map, 'roomEntered'), reward)).toBeUndefined();
    expect(has(momentNamed(map, 'encounterStarted:Encounter'), reward)).toBeUndefined();
    const ended = momentNamed(map, 'encounterEnd:Encounter');
    const shown = has(ended, reward)!;
    expect(shown).toBeDefined();
    expect(has(momentNamed(map, reward), reward)).toBeUndefined();
    // Artemis can be talked to only once the fight is over, and not after.
    expect(hasObject(momentNamed(map, 'roomEntered'), 'encounterContact')).toBe(false);
    expect(hasObject(ended, 'encounterContact')).toBe(true);
    expect(
      hasObject(
        momentNamed(map, roomActionKey({ kind: 'interactEncounter', phaseKey: 'Encounter' })),
        'encounterContact',
      ),
    ).toBe(false);
    // She enters at the settled HeroEnd, stays there assumed in the fight, and stands at the reward after it.
    const entry = roomLayoutAuthoringForProjectEvaluationAssembly(loaded.assembly, room)!.settlement
      .entry;
    const heroEnd = mapPoints('F_Combat16').heroEnds.find(
      (point) => entry.kind !== 'unknown' && point.id === entry.point.endPointId,
    )!;
    expect(map.entry).toEqual(exactly(heroEnd));
    expect(momentNamed(map, 'roomEntered').hero).toEqual(exactly(heroEnd));
    expect(momentNamed(map, 'encounterStarted:Encounter').hero).toEqual({
      ...at(heroEnd),
      precision: 'arranged',
    });
    expect(ended.hero?.precision).toBe('arranged');
    expect(
      Math.hypot(ended.hero!.x - shown.spot.x, ended.hero!.y - shown.spot.y),
    ).toBeLessThanOrEqual(3 * map.spacing);
  });

  it('spawns a Ship phase’s delivery at its Encounter ended, beside the hero who took its wheel reward', () => {
    const loaded = golden('surface-scheduled-lifecycle');
    const map = mapOf(loaded, roomNamed(loaded, 'O_Combat04'));
    const wheelReward = roomActionKey({ kind: 'interactWheelReward', wheelKey: 'wheel1' });
    expect(has(momentNamed(map, 'encounterStarted:Combat1'), wheelReward)).toBeUndefined();
    // The fight is over at Combat ended, where the wheel reward lands.
    const over = momentNamed(map, 'combatEnded:Combat1');
    expect(over.foe).toBeUndefined();
    const taken = has(over, wheelReward)!;
    expect(taken).toBeDefined();
    // The wheel stands from its opening until it is chosen.
    expect(hasObject(momentNamed(map, 'encounterEnd:Intro'), 'rewardWheel')).toBe(false);
    expect(hasObject(momentNamed(map, 'wheelsOpen:wheel1'), 'rewardWheel')).toBe(true);
    expect(
      hasObject(
        momentNamed(map, roomActionKey({ kind: 'chooseRewardWheel', wheelKey: 'wheel1' })),
        'rewardWheel',
      ),
    ).toBe(false);
    const delivery = deliveryKey(map);
    expect(has(over, delivery)).toBeUndefined();
    expect(firstShown(map, delivery)).toBe('encounterEnd:Combat1');
    const after = momentNamed(map, 'encounterEnd:Combat1');
    expect(after.hero).toEqual({ ...at(taken.spot), precision: 'arranged' });
    expect(at(has(after, delivery)!.spot)).toEqual(
      at(nearestClearPoolPoint('O_Combat04', after.hero!, [taken.spot], map.spacing)!),
    );
  });

  it('stands a rushed Shrine item at the free spot nearest the hero at the Shrine, not the reward spot', () => {
    const loaded = golden('surface-shrine-travel-deal');
    const map = mapOf(loaded, roomNamed(loaded, 'N_PostBoss01'));
    const rush = roomActionKey({ kind: 'rushHermesShrineOffer', generationKey: 'initial:first' });
    const delivery = deliveryKey(map);
    expect(firstShown(map, delivery)).toBe(rush);
    const rushed = momentNamed(map, rush);
    const shrine = rushed.things.find(
      (thing) => thing.item.kind === 'object' && thing.item.object === 'hermesShrine',
    )!;
    // She stands beside the Shrine she used; the item takes the free spot nearest the Shrine.
    expect(
      Math.hypot(rushed.hero!.x - shrine.spot.x, rushed.hero!.y - shrine.spot.y),
    ).toBeLessThanOrEqual(3 * map.spacing);
    const others = thingsOf(map)
      .filter(
        (thing) =>
          !(thing.item.kind === 'pickup' && roomActionKey(thing.item.reference) === delivery),
      )
      .map((thing) => thing.spot);
    const nearHero = nearestClearPoolPoint('N_PostBoss01', shrine.spot, others, map.spacing)!;
    const nearReward = nearestClearPoolPoint(
      'N_PostBoss01',
      mapPoints('N_PostBoss01').lootPoints[0]!,
      others,
      map.spacing,
    )!;
    expect(at(nearHero)).not.toEqual(at(nearReward));
    expect(at(has(rushed, delivery)!.spot)).toEqual(at(nearHero));
  });

  it('keeps a Fields cage’s reward locked until its cage fight ends, the cage gone once unlocked', () => {
    const loaded = golden('nemesis-h-fields');
    const map = mapOf(loaded, roomNamed(loaded, 'H_Combat05'));
    const reward = roomActionKey({
      kind: 'interactLocalReward',
      groupKey: 'cages',
      slotKey: 'cage3',
    });
    const cageAt = (key: string) =>
      momentNamed(map, key).things.some(
        (thing) =>
          thing.item.kind === 'object' &&
          thing.item.object === 'fieldsCage' &&
          'phaseKey' in thing.item.owner &&
          thing.item.owner.phaseKey === 'Cage03',
      );
    expect(has(momentNamed(map, 'roomEntered'), reward)?.locked).toBe(true);
    expect(has(momentNamed(map, 'encounterStarted:Cage03'), reward)?.locked).toBe(true);
    expect(has(momentNamed(map, 'encounterEnd:Cage03'), reward)?.locked).toBeUndefined();
    expect(cageAt('roomEntered')).toBe(true);
    expect(cageAt(roomActionKey({ kind: 'completeFieldsCage', phaseKey: 'Cage03' }))).toBe(false);
    expect(has(momentNamed(map, reward), reward)).toBeUndefined();
    // Nemesis's result stands beside her, nearer her point than any cage, and apart from each.
    const room = canonicalRoom(loaded.assembly, roomNamed(loaded, 'H_Combat05'))!;
    const points = mapPoints('H_Combat05');
    const nemesis = points.fieldsOptionalPoints!.find(
      (point) => point.id === room.fieldsSpatial!.nemesisPointId,
    )!;
    const result = thingsOf(map).find(
      (thing) =>
        thing.item.kind === 'pickup' &&
        thing.item.reference.kind === 'interactAcquisitionEntry' &&
        thing.item.reference.siteKey.startsWith('nemesisGenerated'),
    )!;
    const away = (point: { readonly x: number; readonly y: number }) =>
      Math.hypot(point.x - result.spot.x, point.y - result.spot.y);
    for (const cagePoint of points.fieldsCagePoints!) {
      expect(away(nemesis)).toBeLessThan(away(cagePoint));
      expect(away(cagePoint)).toBeGreaterThanOrEqual(map.spacing);
    }
  });

  it('shows each spawned item first at the entry its spawn cause names, as the Timeline lists it', () => {
    for (const [checkpoint, gameName] of [
      ['underworld-f-trait-order-checks', 'F_Combat16'],
      ['surface-scheduled-lifecycle', 'O_Combat04'],
      ['nemesis-h-fields', 'H_Combat05'],
      ['surface-shrine-travel-deal', 'N_PostBoss01'],
    ] as const) {
      const loaded = golden(checkpoint);
      const room = roomNamed(loaded, gameName);
      const map = mapOf(loaded, room);
      const loot = spawnedLootForProjectEvaluationAssembly(catalog, loaded.assembly, room)!;
      for (const moment of loot.moments)
        for (const item of moment.items)
          expect(firstShown(map, roomActionKey(item.reference)), `${gameName} ${moment.key}`).toBe(
            moment.cause.kind === 'event' ? moment.cause.event.key : undefined,
          );
      for (const spawn of loot.actionSpawns)
        for (const item of spawn.items)
          expect(firstShown(map, roomActionKey(item.reference))).toBe(roomActionKey(spawn.source));
    }
  });

  it('stands the hero somewhere at every moment from the room’s entry on, a fight or a boss’s defeat included', () => {
    let kept = 0;
    let marked = 0;
    for (const checkpoint of goldenCheckpoints) {
      const loaded = golden(checkpoint.entry.id);
      for (const biome of loaded.project.route.biomes)
        for (const occurrence of biome.topology?.occurrences ?? []) {
          const address = createOccurrenceAddress(
            createBiomeAddress(loaded.project.route.routeKey, biome.biomeKey),
            occurrence.occurrenceId,
          );
          const live = liveRoomForProjectEvaluationAssembly(catalog, loaded.assembly, address);
          const map =
            live === undefined
              ? undefined
              : liveRoomMapForProjectEvaluationAssembly(catalog, loaded.assembly, live);
          if (map === undefined) continue;
          const label = `${checkpoint.entry.id} ${occurrence.gameName}`;
          if (map.moments.length > 0) expect(momentKey(map.moments[0]!), label).toBe('roomEntered');
          for (const moment of map.moments)
            expect(
              Number.isFinite(moment.hero.x) && Number.isFinite(moment.hero.y),
              `${label} ${momentKey(moment)}`,
            ).toBe(true);
          // Her spot in a fight is never the game's: it is her last spot, assumed.
          for (const moment of map.moments)
            if (
              moment.entry.kind === 'event' &&
              /^(encounterStarted|bossDefeated)/.test(moment.entry.key)
            ) {
              expect(moment.hero.precision, `${label} ${moment.entry.key}`).toBe('arranged');
              kept += 1;
            }
          // A fight is marked from its start until it is over (Combat ended, its end or its
          // boss's defeat), apart from her.
          const keys = map.moments.map(momentKey);
          for (const [index, moment] of map.moments.entries()) {
            const foe = moment.foe;
            if (foe === undefined) continue;
            const start = keys.indexOf(`encounterStarted:${foe.phaseKey}`);
            const over = keys.findIndex((key) =>
              [
                `bossDefeated:${foe.phaseKey}`,
                `combatEnded:${foe.phaseKey}`,
                `encounterEnd:${foe.phaseKey}`,
              ].includes(key),
            );
            expect(start, `${label} ${keys[index]}`).toBeGreaterThanOrEqual(0);
            expect(start <= index && (over < 0 || index < over), `${label} ${keys[index]}`).toBe(
              true,
            );
            expect(
              Math.hypot(moment.hero.x - foe.spot.x, moment.hero.y - foe.spot.y),
              `${label} ${keys[index]}`,
            ).toBeGreaterThanOrEqual(map.spacing);
            marked += 1;
            // What appears mid-fight stands clear of the mark, which holds its spot.
            const standing = new Set(map.moments[start]!.things.map(keyOf));
            for (const thing of moment.things)
              if (!standing.has(keyOf(thing))) {
                expect(
                  Math.hypot(thing.spot.x - foe.spot.x, thing.spot.y - foe.spot.y),
                  `${label} ${keys[index]} ${keyOf(thing)}`,
                ).toBeGreaterThanOrEqual(1);
              }
          }
          if (map.end !== undefined) expect('foe' in map.end, label).toBe(false);
        }
    }
    expect(kept).toBeGreaterThan(10);
    expect(marked).toBeGreaterThan(100);
  });

  it('draws the hero beside what she used, clear of everything standing at that moment', () => {
    let beside = 0;
    for (const [checkpoint, gameName] of [
      ['underworld-f-trait-order-checks', 'F_Combat16'],
      ['surface-scheduled-lifecycle', 'O_Combat04'],
      ['nemesis-h-fields', 'H_Combat05'],
      ['surface-shrine-travel-deal', 'N_PostBoss01'],
      ['surface-scheduled-lifecycle', 'P_Combat03'],
      ['underworld-world-shop-travel-deal', 'F_PreBoss01'],
    ] as const) {
      const loaded = golden(checkpoint);
      const map = mapOf(loaded, roomNamed(loaded, gameName));
      const spotsSeen = new Map(thingsOf(map).map((thing) => [keyOf(thing), thing.spot]));
      for (const moment of map.moments) {
        const hero = moment.hero;
        for (const thing of moment.things)
          expect(
            Math.hypot(hero.x - thing.spot.x, hero.y - thing.spot.y),
            `${gameName} ${momentKey(moment)} ${keyOf(thing)}`,
          ).toBeGreaterThanOrEqual(map.spacing);
        // After taking a pickup she stands beside where it stood.
        const taken = [...spotsSeen].find(([key]) => key.startsWith(`${momentKey(moment)} `));
        if (moment.entry.kind === 'action' && taken !== undefined) {
          expect(Math.hypot(hero.x - taken[1].x, hero.y - taken[1].y)).toBeLessThanOrEqual(
            3 * map.spacing,
          );
          beside += 1;
        }
      }
    }
    expect(beside).toBeGreaterThan(5);
  });

  it('stands a Fields cage fight’s Athena beside her own cage, clear of every cage', () => {
    const occurrenceId = createOccurrenceId('golden-h-combat02');
    const cage1 = createEncounterPhaseAddress(
      goldenHBiome,
      { kind: 'occurrence', occurrenceId },
      'Cage01',
    );
    let project = applyProjectCommand(createGoldenFGHProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'AthenaEncounterKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase: cage1,
      value: true,
    });
    project = collectTestRequiredItems(
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceGorgonAthenaOffer',
        trait: createTraitOfferAddress(createGorgonPhaseAddress(cage1), 'gorgonAthena'),
        value: {
          traitKeys: [
            'InvulnerabilityDashBoon',
            'RetaliateInvulnerabilityBoon',
            'FocusLastStandBoon',
          ],
          selectedOptionKey: 'option1',
        },
      }),
    );
    const room = createOccurrenceAddress(goldenHBiome, occurrenceId);
    const assembly = simulateProjectAssembly(catalog, project);
    const map = mapOf({ project, assembly }, room);
    // A large Fields room spreads its things beyond the small-room floor.
    expect(map.spacing).toBeGreaterThan(100);
    const [athena] = objectsOf(thingsOf(map), 'gorgon');
    expect(athena).toBeDefined();
    const canonical = canonicalRoom(assembly, room)!;
    const cagePoints = mapPoints('H_Combat02').fieldsCagePoints!;
    const own = cagePoints.find(
      (point) =>
        point.id ===
        canonical.fieldsSpatial!.cagePointIdBySlot[
          canonical.localRewards!.find((reward) => reward.encounterPhaseKey === 'Cage01')!.slotKey
        ],
    )!;
    const away = (point: { readonly x: number; readonly y: number }) =>
      Math.hypot(point.x - athena!.spot.x, point.y - athena!.spot.y);
    for (const point of cagePoints) {
      expect(away(point)).toBeGreaterThanOrEqual(map.spacing);
      if (point !== own) expect(away(own)).toBeLessThan(away(point));
    }
    expect(away(own)).toBeLessThanOrEqual(3 * map.spacing);
    // At the cage fight's end, Athena, the freed reward and the hero stand pairwise apart.
    const ended = momentNamed(map, 'encounterEnd:Cage01');
    const freed = ended.things.find(
      (thing) =>
        thing.item.kind === 'pickup' &&
        thing.item.reference.kind === 'interactLocalReward' &&
        thing.spot.x === own.x &&
        thing.spot.y === own.y,
    )!;
    const athenaThere = ended.things.find(
      (thing) => thing.item.kind === 'object' && thing.item.object === 'gorgon',
    )!;
    expect(freed).toBeDefined();
    expect(athenaThere).toBeDefined();
    const spots = [freed.spot, athenaThere.spot, ended.hero!];
    for (const [index, left] of spots.entries())
      for (const right of spots.slice(index + 1))
        expect(Math.hypot(left.x - right.x, left.y - right.y)).toBeGreaterThanOrEqual(map.spacing);
    for (const spot of spots)
      for (const point of cagePoints)
        if (point !== own)
          expect(Math.hypot(spot.x - own.x, spot.y - own.y)).toBeLessThan(
            Math.hypot(spot.x - point.x, spot.y - point.y),
          );
  });

  it('marks a boss or miniboss fight on its lead’s point, from its start until its end or its boss’s defeat', () => {
    for (const [checkpoint, gameName, kind, definitionKey] of [
      ['underworld-fg', 'F_Boss01', 'boss', 'BossHecate01'],
      ['underworld-fg', 'F_MiniBoss01', 'miniboss', 'MiniBossTreant'],
      ['surface-encounter-showcase', 'Q_MiniBoss03', 'miniboss', 'BossTyphonTail01'],
    ] as const) {
      const loaded = golden(checkpoint);
      const map = mapOf(loaded, roomNamed(loaded, gameName));
      const keys = map.moments.map(momentKey);
      const start = keys.indexOf('encounterStarted:Encounter');
      const over = keys.findIndex((key) =>
        ['bossDefeated:Encounter', 'encounterEnd:Encounter'].includes(key),
      );
      expect([gameName, start > 0, over > start]).toEqual([gameName, true, true]);
      expect(
        map.moments.map((moment) => moment.foe !== undefined),
        gameName,
      ).toEqual(keys.map((_key, index) => start <= index && index < over));
      expect(map.moments[start]!.foe).toEqual({
        kind,
        phaseKey: 'Encounter',
        definitionKey,
        spot: exactly(mapPoints(gameName).foePoints![0]!),
      });
    }
    // The boss is gone once defeated, before the encounter's end.
    const hecate = mapOf(golden('underworld-fg'), roomNamed(golden('underworld-fg'), 'F_Boss01'));
    expect(momentNamed(hecate, 'bossDefeated:Encounter').foe).toBeUndefined();
  });

  it('marks a combat at the room reward’s spot, arranged, where the reward then spawns', () => {
    const loaded = golden('underworld-f-trait-order-checks');
    const map = mapOf(loaded, roomNamed(loaded, 'F_Combat16'));
    const reward = has(
      momentNamed(map, 'encounterEnd:Encounter'),
      roomActionKey({
        kind: 'interactIncomingReward',
        producerPoint: 'roomRewardPickup',
        acquisitionRole: 'self',
      }),
    )!;
    const foe = momentNamed(map, 'encounterStarted:Encounter').foe;
    expect(foe).toEqual({
      kind: 'combat',
      phaseKey: 'Encounter',
      definitionKey: expect.any(String),
      spot: { ...at(reward.spot), precision: 'arranged' },
    });
    expect(catalog.encounterDefinitions.byKey[foe!.definitionKey]?.kind).toBe('combat');
    expect(momentNamed(map, 'roomEntered').foe).toBeUndefined();
    expect(momentNamed(map, 'encounterEnd:Encounter').foe).toBeUndefined();
  });

  it('marks each Fields cage fight beside its own cage, clear of what stands', () => {
    const loaded = golden('nemesis-h-fields');
    const fields = roomNamed(loaded, 'H_Combat05');
    const map = mapOf(loaded, fields);
    const room = canonicalRoom(loaded.assembly, fields)!;
    const cagePoints = mapPoints('H_Combat05').fieldsCagePoints!;
    const cagePhases = room.localRewards!.flatMap((reward) =>
      reward.encounterPhaseKey === undefined ? [] : [reward],
    );
    expect(cagePhases.length).toBeGreaterThan(1);
    for (const { encounterPhaseKey, slotKey } of cagePhases) {
      const own = cagePoints.find(
        (point) => point.id === room.fieldsSpatial!.cagePointIdBySlot[slotKey],
      )!;
      const started = momentNamed(map, `encounterStarted:${encounterPhaseKey}`);
      const foe = started.foe!;
      expect([foe.kind, foe.phaseKey, foe.spot.precision]).toEqual([
        'combat',
        encounterPhaseKey,
        'arranged',
      ]);
      const away = (point: { readonly x: number; readonly y: number }) =>
        Math.hypot(point.x - foe.spot.x, point.y - foe.spot.y);
      expect(away(own)).toBeLessThanOrEqual(3 * map.spacing);
      for (const point of cagePoints)
        if (point !== own) expect(away(own)).toBeLessThan(away(point));
      for (const thing of started.things)
        expect(away(thing.spot), keyOf(thing)).toBeGreaterThanOrEqual(map.spacing);
      expect(momentNamed(map, `encounterEnd:${encounterPhaseKey}`).foe).toBeUndefined();
    }
  });

  it('marks a fight beside the Ship wheel or the cocoon that stands for its reward', () => {
    for (const [checkpoint, gameName, phaseKey, source] of [
      ['surface-scheduled-lifecycle', 'O_Combat04', 'Combat1', mapPoints('O_Combat04').shipWheel!],
      ['underworld-arachne-cocoons', 'F_Combat06', 'Encounter', undefined],
    ] as const) {
      const loaded = golden(checkpoint);
      const map = mapOf(loaded, roomNamed(loaded, gameName));
      const stands = source ?? pickupOf(thingsOf(map), 'interactIncomingReward')!.spot; // the chosen cocoon
      const foe = momentNamed(map, `encounterStarted:${phaseKey}`).foe!;
      expect([gameName, foe.kind, foe.spot.precision]).toEqual([gameName, 'combat', 'arranged']);
      const away = Math.hypot(stands.x - foe.spot.x, stands.y - foe.spot.y);
      expect(away, gameName).toBeGreaterThanOrEqual(map.spacing);
      expect(away, gameName).toBeLessThanOrEqual(3 * map.spacing);
    }
  });

  it('marks no locked door’s fight: its press is a row, not a fight of the room', () => {
    // G_Combat01's exit2 can lock; its press fights GeneratedG_ExtraDoor after the doors open.
    const golden = loadUnderworldFGHICheckpoint();
    const biome = createBiomeAddress(golden.route.routeKey, 'G');
    const occurrenceId = createOccurrenceId('golden-g-b1-e1');
    const host = createOccurrenceAddress(biome, occurrenceId);
    const reference = { kind: 'unlockExit' as const, exitKey: 'exit2' };
    const locked = applyProjectCommand(golden, catalog, {
      kind: 'ReplaceLockedExit',
      occurrence: host,
      exitKey: 'exit2',
      locked: true,
    });
    const order = locked.route.biomes
      .find((plan) => plan.biomeKey === 'G')!
      .topology!.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)!
      .roomActions.order;
    const project = applyProjectCommand(locked, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(biome, occurrenceId, roomActionKey(reference)),
      reference,
      index: order.length,
    });
    const map = mapOf({ project, assembly: simulateProjectAssembly(catalog, project) }, host);
    const keys = map.moments.map(momentKey);
    const pressed = keys.indexOf(roomActionKey(reference));
    expect(pressed).toBeGreaterThan(0);
    // The press's fight starts after the doors open, as an event of its own.
    expect(
      keys.slice(keys.indexOf('doorsOpened')).some((key) => key.startsWith('encounterStarted:')),
    ).toBe(true);
    // Only the room's own Encounter is marked; nothing from the doors' opening on.
    expect(
      map.moments.flatMap((moment) => (moment.foe === undefined ? [] : [moment.foe.phaseKey])),
    ).toEqual(['Encounter']);
    expect(map.moments.slice(keys.indexOf('doorsOpened')).some((moment) => moment.foe)).toBe(false);
  });

  it('marks no fight a Fig Leaf skip short-circuits: no foes stand', () => {
    const golden = loadUnderworldFigLeafCheckpoint();
    const biome = createBiomeAddress(golden.route.routeKey, 'F');
    const occurrenceId = createOccurrenceId('golden-f-b2-e1');
    const room = createOccurrenceAddress(biome, occurrenceId);
    expect(
      golden.route.biomes
        .find((plan) => plan.biomeKey === 'F')!
        .topology!.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)!
        .encounters.figLeafSkipByPhase,
    ).toEqual({ Encounter: true });
    const marks = (project: ProjectDocument) => {
      const map = mapOf({ project, assembly: simulateProjectAssembly(catalog, project) }, room);
      return map.moments.flatMap((moment) => (moment.foe === undefined ? [] : [momentKey(moment)]));
    };
    expect(marks(golden)).toEqual([]);
    const fought = applyProjectCommand(golden, catalog, {
      kind: 'ReplaceFigLeafSkip',
      phase: createEncounterPhaseAddress(biome, { kind: 'occurrence', occurrenceId }, 'Encounter'),
      value: false,
    });
    expect(marks(fought)).toEqual(['encounterStarted:Encounter']);
  });

  it('keeps a fight’s mark only within its window when the walk stops in the fight', () => {
    // A second skip in one biome is refused, so the walk stops where that fight starts.
    const golden = loadUnderworldFigLeafCheckpoint();
    const biome = createBiomeAddress(golden.route.routeKey, 'F');
    const occurrenceId = createOccurrenceId('golden-f-b3-e1');
    const project = applyProjectCommand(golden, catalog, {
      kind: 'ReplaceFigLeafSkip',
      phase: createEncounterPhaseAddress(biome, { kind: 'occurrence', occurrenceId }, 'Encounter'),
      value: true,
    });
    const map = mapOf(
      { project, assembly: simulateProjectAssembly(catalog, project) },
      createOccurrenceAddress(biome, occurrenceId),
    );
    expect(map.end).toBeUndefined();
    expect(map.moments.map((moment) => [momentKey(moment), moment.foe !== undefined])).toEqual([
      ['roomEntered', false],
      ['encounterBegun:Encounter', false],
      ['encounterStarted:Encounter', true],
    ]);
  });

  it('marks a boss or miniboss fight at the reward spot, arranged, where its room names no lead', () => {
    const loaded = golden('underworld-fg');
    const occurrence = roomNamed(loaded, 'F_MiniBoss01');
    const declared = catalog.rooms.byKey.F_MiniBoss01!;
    const { foePoints: lead, ...points } = declared.mapPoints!;
    expect(lead).toBeDefined();
    const room = Object.freeze({ ...declared, mapPoints: Object.freeze(points) });
    const unled = Object.freeze({
      ...catalog,
      rooms: Object.freeze({
        values: Object.freeze(
          catalog.rooms.values.map((candidate) => (candidate === declared ? room : candidate)),
        ),
        byKey: Object.freeze({ ...catalog.rooms.byKey, F_MiniBoss01: room }),
      }),
    });
    const assembly = simulateProjectAssembly(unled, loaded.project);
    const live = liveRoomForProjectEvaluationAssembly(unled, assembly, occurrence)!;
    const map = liveRoomMapForProjectEvaluationAssembly(unled, assembly, live)!;
    const reward = pickupOf(thingsOf(map), 'interactIncomingReward')!;
    expect(momentNamed(map, 'encounterStarted:Encounter').foe).toEqual({
      kind: 'miniboss',
      phaseKey: 'Encounter',
      definitionKey: 'MiniBossTreant',
      spot: { ...at(reward.spot), precision: 'arranged' },
    });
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
