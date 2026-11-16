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

/** The first occurrence of the game room the walk enters. */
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

/** Each thing once, with the spot it holds at every gap it shows. */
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

const at = (point: { readonly x: number; readonly y: number }) => ({ x: point.x, y: point.y });
const spotOf = (thing: LiveMapThing | undefined) =>
  thing === undefined ? undefined : at(thing.spot);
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
      expect(() => storyNpcPoint(catalog.rooms.byKey[gameName]!, giver)).not.toThrow();
  });

  it('stands a story NPC on its point and its gift beside it', () => {
    const loaded = golden('underworld-fg');
    const things = thingsOf(mapOf(loaded, roomNamed(loaded, 'G_Story01')));
    const narcissus = things.find(
      (thing) => thing.item.kind === 'object' && thing.item.object === 'encounterContact',
    );
    expect(narcissus?.spot).toEqual({
      ...at(mapPoints('G_Story01').npcPoints![0]!),
      precision: 'exact',
    });
    const gift = things.find((thing) => thing.item.kind === 'pickup');
    expect(gift?.spot.precision).toBe('arranged');
    expect(distance(gift!, narcissus!)).toBeGreaterThanOrEqual(100);
  });

  it('puts a reward on its declared reward point exactly', () => {
    const loaded = golden('underworld-ixion-chaos');
    const [reward] = thingsOf(mapOf(loaded, roomNamed(loaded, 'Chaos_01')));
    expect(reward?.spot).toEqual({
      ...at(mapPoints('Chaos_01').rewardPoint!),
      precision: 'exact',
    });
  });

  it('keeps each World Shop item on its original slot, a bought slot empty and the restock on it', () => {
    const loaded = golden('underworld-world-shop-travel-deal');
    const shop = roomNamed(loaded, 'F_PreBoss01');
    const map = mapOf(loaded, shop);
    const room = canonicalRoom(loaded.assembly, shop)!;
    const stocked = room.entryState?.kind === 'shop' ? room.entryState.offers : [];
    const loot = mapPoints('F_PreBoss01').lootPoints;
    const slot = (offerKey: string) =>
      at(loot[stocked.findIndex((offer) => offer.offerKey === offerKey)]!);
    const parts = (gap: number) =>
      new Map(
        map.gaps[gap]!.things.map((thing) => [
          thing.part?.kind === 'shopOffer' ? thing.part.offerKey : thing.part?.kind,
          thing.spot,
        ]),
      );
    // Before the first purchase every item stands on its own slot.
    for (const [offerKey, spot] of parts(0))
      expect(spot).toEqual({ ...slot(offerKey!), precision: 'exact' });
    // Buying MajorNonBoon empties its slot; Travel Deal restocks that same pad, the rest stay.
    const after = parts(1);
    expect(after.has('MajorNonBoon')).toBe(false);
    expect(after.get('travelDealRefill')).toEqual({ ...slot('MajorNonBoon'), precision: 'exact' });
    expect(after.get('Boon')).toEqual({ ...slot('Boon'), precision: 'exact' });
    expect(after.get('Minor')).toEqual({ ...slot('Minor'), precision: 'exact' });
  });

  it('arranges a combat reward and its field NPC apart, from the sole loot point', () => {
    const loaded = golden('underworld-f-trait-order-checks');
    const things = thingsOf(mapOf(loaded, roomNamed(loaded, 'F_Combat16')));
    const reward = things.find((thing) => thing.item.kind === 'pickup');
    const artemis = things.find(
      (thing) => thing.item.kind === 'object' && thing.item.object === 'encounterContact',
    );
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
    expect(things.length).toBeGreaterThanOrEqual(3);
    expect(things.every((thing) => thing.spot.precision === 'arranged')).toBe(true);
    const delivery = things.find(
      (thing) =>
        thing.item.kind === 'pickup' &&
        thing.item.reference.kind === 'interactAcquisitionEntry' &&
        thing.item.reference.siteKey === 'hermesShrineDelivery',
    );
    expect(delivery).toBeDefined();
    const pool = mapPoints('P_Combat03').freeSpotPool.map(at);
    for (const [index, thing] of things.entries()) {
      if (index > 0) expect(pool).toContainEqual(spotOf(thing));
      for (const other of things.slice(index + 1))
        expect(distance(thing, other)).toBeGreaterThanOrEqual(100);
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
    const [drop] = thingsOf(mapOf(loaded, boss));
    expect(drop?.spot).toEqual({ ...at(end), precision: 'arranged' });
  });

  it('stands Fields cages and their rewards together on their slots, and Nemesis on hers', () => {
    const loaded = golden('nemesis-h-fields');
    const fields = roomNamed(loaded, 'H_Combat05');
    const things = thingsOf(mapOf(loaded, fields));
    const spatial = canonicalRoom(loaded.assembly, fields)!.fieldsSpatial!;
    const points = mapPoints('H_Combat05');
    const cagePoint = (slotKey: string) =>
      at(
        points.fieldsCagePoints!.find((point) => point.id === spatial.cagePointIdBySlot[slotKey])!,
      );
    for (const thing of things) {
      // Every Fields thing is exact; only what spawns from the Nemesis event is arranged.
      if (thing.item.kind === 'object' || thing.item.reference.kind === 'interactLocalReward')
        expect(thing.spot.precision, keyOf(thing)).toBe('exact');
      else expect(thing.spot.precision, keyOf(thing)).toBe('arranged');
      if (thing.item.kind === 'object' && thing.item.object === 'fieldsCage') {
        const phaseKey =
          thing.item.owner.kind === 'encounterPhase' ? thing.item.owner.phaseKey : '';
        const slotKey = `cage${phaseKey.slice(-1)}`;
        expect(spotOf(thing)).toEqual(cagePoint(slotKey));
        // Its caged reward stands on the same point.
        expect(
          things.some(
            (reward) =>
              reward.item.kind === 'pickup' &&
              reward.item.reference.kind === 'interactLocalReward' &&
              reward.item.reference.slotKey === slotKey &&
              spotOf(reward)?.x === thing.spot.x &&
              spotOf(reward)?.y === thing.spot.y,
          ),
        ).toBe(true);
      }
      if (thing.item.kind === 'object' && thing.item.object === 'encounterContact')
        expect(spotOf(thing)).toEqual(
          at(points.fieldsOptionalPoints!.find((point) => point.id === spatial.nemesisPointId)!),
        );
    }
  });

  it('moves Eris off the Chaos gate she would share, and keeps her on her point otherwise', () => {
    const intro = createOccurrenceAddress(freshFileGBiome, freshFileGIntroId);
    const withEris = applyProjectCommand(createFreshFileRouteProject(), catalog, {
      kind: 'SetErisSpawned',
      occurrence: intro,
      spawned: true,
    });
    const eris = (project: ProjectDocument) => {
      const map = mapOf({ project, assembly: simulateProjectAssembly(catalog, project) }, intro);
      return map.gaps[0]!.things.find(
        (thing) => thing.item.kind === 'object' && thing.item.object === 'eris',
      )!.spot;
    };
    const erisPoint = mapPoints('G_Intro').erisPoint!;
    expect(eris(withEris)).toEqual({ ...at(erisPoint), precision: 'exact' });
    // The intro's one SecretPoint is Eris's point, so a Chaos gate there takes it first.
    const withGate = applyProjectCommand(withEris, catalog, {
      kind: 'AddChaos',
      additional: createAdditionalExitAddress(freshFileGBiome, freshFileGIntroId, 'chaos'),
      occurrenceId: createOccurrenceId('live-map-chaos'),
    });
    expect(mapPoints('G_Intro').secretPoints.map((point) => point.id)).toEqual([erisPoint.id]);
    const moved = eris(withGate);
    expect(moved.precision).toBe('arranged');
    expect(Math.hypot(moved.x - erisPoint.x, moved.y - erisPoint.y)).toBeGreaterThanOrEqual(100);
  });
});
