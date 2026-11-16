import {
  createAdditionalExitAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type RoomAnchorObjectKind,
  type SemanticAddress,
} from '../../authored-project/addresses';
import { chaosGateSpawnPoint } from '../../authored-project/chaos-gate-position';
import type { RoomActionReference, RoomOccurrence } from '../../authored-project/model';
import { roomActionKey } from '../../authored-project/room-actions/key';
import { TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../../authored-project/shop';
import type { Catalog, RoomDeclaration, RoomMapPoint, RoomMapPoints } from '../../catalog-schema';
import { fieldsSpatialPositions } from '../fields/spatial';
import { roomObjectAnchorPositions } from '../room-layout/object-anchor-positions';
import { authoredRoom } from './evaluated-room';
import type { ProjectEvaluationAssembly } from './evaluation-products';
import type { LiveObject, LiveObjectKind, LivePickup, LiveRoom } from './live-room';
import {
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  ProjectSimulationContractError,
} from './project-evaluation-assembly';
import { roomLayoutAuthoringForProjectEvaluationAssembly } from './room-layout-authoring';

/**
 * A world position on the unflipped map. `exact` where the game fixes the
 * spot; `arranged` where the game places by the hero's live position or at
 * random, so the spot is a stable, plausible stand-in.
 */
export interface RoomMapSpot {
  readonly x: number;
  readonly y: number;
  readonly precision: 'exact' | 'arranged';
}

/** The live item a spot draws: a pickup by its collect row, an object by its kind and owner. */
export type LiveMapItem =
  | { readonly kind: 'pickup'; readonly reference: RoomActionReference }
  | { readonly kind: 'object'; readonly object: LiveObjectKind; readonly owner: SemanticAddress };

/** One of an object's several things: a World Shop item, or a Ship wheel's offer. */
export type LiveMapPart =
  | { readonly kind: 'shopOffer'; readonly offerKey: string }
  | { readonly kind: 'travelDealRefill' }
  | { readonly kind: 'wheelOffer'; readonly offerKey: string };

export interface LiveMapThing {
  readonly item: LiveMapItem;
  readonly part?: LiveMapPart;
  readonly spot: RoomMapSpot;
}

/**
 * Where each live thing of a room stands, gap by gap, parallel to the live
 * room's gaps. Doors and their presses are the map's doors, not things here.
 */
export interface LiveRoomMap {
  readonly owner: OccurrenceAddress;
  readonly gaps: readonly { readonly index: number; readonly things: readonly LiveMapThing[] }[];
}

/** The least distance between two arranged spots, and between one and a spot already taken. */
const SPACING = 100;

interface Point {
  readonly x: number;
  readonly y: number;
}

type Anchor =
  | { readonly kind: 'reward' }
  | { readonly kind: 'entry' }
  /** Beside the thing a source action acts on. */
  | { readonly kind: 'source'; readonly actionKey: string }
  /** Beside a fixed spot another thing already holds. */
  | { readonly kind: 'point'; readonly point: Point };

type Placement =
  /** `shared`: the spot of another thing it belongs with, such as a Fields cage's caged reward. */
  | { readonly kind: 'fixed'; readonly point: Point; readonly shared?: true }
  | { readonly kind: 'arranged'; readonly anchor: Anchor };

interface Thing {
  readonly key: string;
  readonly item: LiveMapItem;
  readonly part?: LiveMapPart;
  /** The row keys this thing acts on, so a pickup it spawns stands beside it. */
  readonly actionKeys: Set<string>;
  readonly placement: Placement;
}

const REWARD: Anchor = Object.freeze({ kind: 'reward' });
const arranged = (anchor: Anchor = REWARD): Placement => ({ kind: 'arranged', anchor });
const fixedAt = (point: Point | undefined, otherwise: Anchor = REWARD): Placement =>
  point === undefined ? arranged(otherwise) : { kind: 'fixed', point };

const sharedAt = (point: Point | undefined): Placement =>
  point === undefined ? arranged() : { kind: 'fixed', point, shared: true };

const distance = (left: Point, right: Point) => Math.hypot(left.x - right.x, left.y - right.y);

const byId = (points: readonly RoomMapPoint[] | undefined, id: number | undefined) =>
  id === undefined ? undefined : points?.find((point) => point.id === id);

/**
 * A story room's interactable NPC: the room's one `NPC_<giver>_` point.
 * Throws when the room declares none or several, a broken catalog contract.
 */
export function storyNpcPoint(room: RoomDeclaration, giverKey: string): RoomMapPoint {
  const matches = (room.mapPoints?.npcPoints ?? []).filter((point) =>
    point.unitName.startsWith(`NPC_${giverKey}_`),
  );
  if (matches.length !== 1)
    throw new ProjectSimulationContractError(
      `${room.gameName} declares ${matches.length} NPC points for ${giverKey}`,
    );
  return matches[0]!;
}

/** The HeroEnd the room is entered at: the settled entry, else the declared or first pair. */
function entryHeroEnd(
  assembly: ProjectEvaluationAssembly,
  declaration: RoomDeclaration,
  points: RoomMapPoints,
  occurrence: OccurrenceAddress,
): Point | undefined {
  const settled = roomLayoutAuthoringForProjectEvaluationAssembly(assembly, occurrence)?.settlement
    .entry;
  const endPointId =
    settled !== undefined && settled.kind !== 'unknown'
      ? settled.point.endPointId
      : (declaration.orientation?.entry?.endPointId ?? points.entryPairs[0]?.endPointId);
  return byId(points.heroEnds, endPointId) ?? points.heroEnds[0];
}

/**
 * Where the room reward stands: its declared point, else its sole loot
 * point, else the loot point nearest the entry, else the entry itself.
 */
function rewardSpot(points: RoomMapPoints, entry: Point | undefined): Point | undefined {
  if (points.rewardPoint !== undefined) return points.rewardPoint;
  if (points.lootPoints.length === 1) return points.lootPoints[0];
  if (entry === undefined) return points.lootPoints[0];
  const [nearest] = [...points.lootPoints].sort(
    (left, right) => distance(left, entry) - distance(right, entry) || left.id - right.id,
  );
  return nearest ?? entry;
}

function authoredOccurrence(
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
): RoomOccurrence | undefined {
  return assembly.project.route.biomes
    .find((biome) => biome.biomeKey === occurrence.biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrence.occurrenceId);
}

/**
 * The spot of every live pickup and object at each gap of one entered room:
 * exact where the game fixes it (a declared reward point, a Fields slot, a
 * Shop item's slot, an anchor object, a story NPC, Eris), arranged elsewhere.
 * Each thing keeps one spot for its whole life in the room, claimed in spawn
 * order and never freed, as the game's used reward points never are.
 * Undefined for a room without map points.
 */
export function liveRoomMapForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  live: LiveRoom,
): LiveRoomMap | undefined {
  const occurrence = live.owner;
  const authored = authoredOccurrence(assembly, occurrence);
  const declaration = authored === undefined ? undefined : catalog.rooms.byKey[authored.gameName];
  const points = declaration?.mapPoints;
  const room = authoredRoom(assembly, occurrence);
  if (authored === undefined || declaration === undefined || points === undefined) return undefined;
  const ownerKey = semanticAddressKey(occurrence);
  const entry = entryHeroEnd(assembly, declaration, points, occurrence);
  const reward = rewardSpot(points, entry);

  // Fixed facts of the room, read from their owners.
  const anchors = roomObjectAnchorPositions(catalog, authored, occurrence.routeKey, ownerKey);
  const fields = room === undefined ? [] : fieldsSpatialPositions(catalog, room);
  const fieldsPoint = (target: 'cage' | 'optional' | 'nemesis', slotKey?: string) => {
    const position = fields.find(
      (candidate) =>
        candidate.target.kind === target &&
        (slotKey === undefined ||
          ('slotKey' in candidate.target && candidate.target.slotKey === slotKey)),
    );
    return byId(
      target === 'cage' ? points.fieldsCagePoints : points.fieldsOptionalPoints,
      position?.pointId,
    );
  };
  const stocked = room?.entryState?.kind === 'shop' ? room.entryState.offers : [];
  const shopPoint = (offerKey: string | undefined) => {
    const index = stocked.findIndex((offer) => offer.offerKey === offerKey);
    return index < 0 ? undefined : points.lootPoints[index];
  };
  // Travel Deal restocks the slot of the room's first purchase.
  const restockedOfferKey = authored.roomActions.order.find(
    (reference) => reference.kind === 'interactShopOffer',
  );
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  const definitionOf = (phaseKey: string) => {
    const status = encounterPhaseSequenceStatusForProjectEvaluationAssembly(
      assembly,
      createEncounterPhaseAddress(
        biome,
        { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
        phaseKey,
      ),
    );
    return status?.kind === 'active' && status.encounterDefinitionKey !== undefined
      ? catalog.encounterDefinitions.byKey[status.encounterDefinitionKey]
      : undefined;
  };
  // An Arachne fight hides the room reward in the cocoon its active phase chose.
  const cocoon = Object.entries(authored.encounters.customizationByPhase ?? {}).flatMap(
    ([phaseKey, decisions]) =>
      (definitionOf(phaseKey)?.customization ?? []).flatMap((decision) => {
        const value = decisions[decision.key];
        return decision.selection.kind === 'cocoonRewardPoint' &&
          value?.kind === 'cocoonRewardPoint'
          ? [byId(points.cocoonRewardPoints, value.spawnPointId)]
          : [];
      }),
  )[0];

  const contactPlacement = (owner: SemanticAddress): Placement => {
    if (owner.kind !== 'encounterPhase') return arranged();
    const definition = definitionOf(owner.phaseKey);
    if (definition?.kind === 'story' && definition.traitOfferProducer !== undefined)
      return fixedAt(storyNpcPoint(declaration, definition.traitOfferProducer.giverKey));
    if (definition?.nemesisRandomEvent !== undefined) return fixedAt(fieldsPoint('nemesis'));
    return arranged();
  };

  const pickupPlacement = (pickup: LivePickup): Placement => {
    const source = pickup.source;
    switch (source.kind) {
      case 'roomReward':
      case 'requiredDrop':
      case 'rewardWheel':
        return fixedAt(cocoon ?? points.rewardPoint);
      case 'fieldsReward':
        return fixedAt(
          source.cagePhaseKey === undefined
            ? fieldsPoint('optional', source.slotKey)
            : fieldsPoint('cage', source.slotKey),
        );
      case 'generated':
        if (source.family.kind === 'hermesShrineDelivery')
          return arranged(pickup.spawn.moment === 'deliveryFlush' ? { kind: 'entry' } : REWARD);
        return pickup.spawn.sourceAction === undefined
          ? arranged()
          : arranged({ kind: 'source', actionKey: pickup.spawn.sourceAction.actionKey });
    }
  };

  /** The things an object shows: a World Shop's items, a wheel and its offers, or itself. */
  const objectThings = (object: LiveObject): readonly Omit<Thing, 'actionKeys' | 'item'>[] => {
    const own = `object|${object.object}|${semanticAddressKey(object.owner)}`;
    const anchored = (kind: RoomAnchorObjectKind) =>
      fixedAt(byId(points.challengeSwitchAnchors, anchors.get(kind)?.anchorId));
    switch (object.object) {
      case 'lockedDoors':
      case 'doorRerolls':
        return [];
      case 'worldShop':
        return object.verbs.flatMap((verb): Omit<Thing, 'actionKeys' | 'item'>[] => {
          const reference = verb.reference;
          if (reference?.kind === 'interactShopOffer')
            return [
              {
                key: `${own}|${reference.offerKey}`,
                part: { kind: 'shopOffer' as const, offerKey: reference.offerKey },
                placement: fixedAt(shopPoint(reference.offerKey)),
              },
            ];
          if (
            reference?.kind === 'interactAcquisitionEntry' &&
            reference.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY
          )
            return [
              {
                key: `${own}|travelDealRefill`,
                part: { kind: 'travelDealRefill' as const },
                // It respawns on the pad its triggering purchase emptied.
                placement: sharedAt(
                  shopPoint(
                    restockedOfferKey?.kind === 'interactShopOffer'
                      ? restockedOfferKey.offerKey
                      : undefined,
                  ),
                ),
              },
            ];
          return [];
        });
      case 'rewardWheel': {
        const wheel = points.shipWheel;
        const state =
          object.owner.kind === 'rewardWheel' && authored.state.kind === 'shipCombat'
            ? authored.state.wheels[object.owner.wheelKey]
            : undefined;
        const offers = Object.keys(state?.offers ?? {}).slice(0, state?.offerCount ?? 0);
        return [
          { key: own, placement: fixedAt(wheel) },
          ...(wheel === undefined || offers.length !== 2
            ? []
            : offers.map((offerKey, index) => ({
                key: `${own}|${offerKey}`,
                part: { kind: 'wheelOffer' as const, offerKey },
                placement: fixedAt(index === 0 ? wheel.leftOffer : wheel.rightOffer),
              }))),
        ];
      }
      case 'contractPedestal':
        return [{ key: own, placement: fixedAt(points.contractPedestalPoint) }];
      case 'stygianWell':
      case 'purgingPool':
      case 'hermesShrine':
      case 'challengeSwitch':
        return [{ key: own, placement: anchored(object.object) }];
      case 'fountain':
        return [{ key: own, placement: fixedAt(points.healthFountainPoint) }];
      case 'eris':
        return [{ key: own, placement: fixedAt(points.erisPoint) }];
      case 'encounterContact':
        return [{ key: own, placement: contactPlacement(object.owner) }];
      case 'fieldsCage': {
        const phaseKey = object.owner.kind === 'encounterPhase' ? object.owner.phaseKey : undefined;
        const slotKey = room?.localRewards?.find(
          (candidate) => candidate.encounterPhaseKey === phaseKey,
        )?.slotKey;
        const point = slotKey === undefined ? undefined : fieldsPoint('cage', slotKey);
        // The cage stands on its caged reward's point.
        return [
          {
            key: own,
            placement: sharedAt(point),
          },
        ];
      }
      case 'gorgon':
      case 'keepsakeRack':
        return [{ key: own, placement: arranged() }];
    }
  };

  // Every thing, once, in spawn order: by the gap it first shows, then its order there.
  const things = new Map<string, Thing>();
  const thingsAt = live.gaps.map((gap) =>
    gap.items.flatMap((item) => {
      if (item.kind === 'pickup') {
        const key = `pickup|${roomActionKey(item.reference)}`;
        const known = things.get(key);
        if (known !== undefined) return [known];
        const thing: Thing = {
          key,
          item: Object.freeze({ kind: 'pickup' as const, reference: item.reference }),
          actionKeys: new Set([roomActionKey(item.reference)]),
          placement: pickupPlacement(item),
        };
        things.set(key, thing);
        return [thing];
      }
      const objectItem: LiveMapItem = Object.freeze({
        kind: 'object' as const,
        object: item.object,
        owner: item.owner,
      });
      const references = item.verbs.flatMap((verb) =>
        verb.reference === undefined ? [] : [roomActionKey(verb.reference)],
      );
      return objectThings(item).map((draft) => {
        const known = things.get(draft.key);
        const own =
          draft.part?.kind === 'shopOffer'
            ? [roomActionKey({ kind: 'interactShopOffer', offerKey: draft.part.offerKey })]
            : draft.part === undefined
              ? references
              : [];
        if (known !== undefined) {
          for (const key of own) known.actionKeys.add(key);
          return known;
        }
        const thing: Thing = { ...draft, item: objectItem, actionKeys: new Set(own) };
        things.set(draft.key, thing);
        return thing;
      });
    }),
  );

  // Claims: spawned doors first, then fixed spots in spawn order, then arranged ones.
  const taken: Point[] = [];
  const spots = new Map<string, RoomMapSpot>();
  const chaosGate = authored.additionalExits.find((exit) => exit.kind === 'chaos');
  if (chaosGate?.kind === 'chaos') {
    const index = chaosGateSpawnPoint(
      declaration,
      semanticAddressKey(
        createAdditionalExitAddress(biome, occurrence.occurrenceId, chaosGate.key),
      ),
      chaosGate.spawnPointIndex,
    );
    const gate = index === undefined ? undefined : points.secretPoints[index - 1];
    if (gate !== undefined) taken.push(gate);
  }
  if (
    authored.additionalExits.some((exit) => exit.kind === 'zagreusContract') === true &&
    points.contractExitPoint !== undefined
  )
    taken.push(points.contractExitPoint);
  const order = [...things.values()];
  const coincided = new Map<string, Point>();
  for (const thing of order) {
    if (thing.placement.kind !== 'fixed') continue;
    const point = thing.placement.point;
    // Two fixed things on one point: the later one is arranged beside it.
    if (thing.placement.shared !== true && taken.some((spot) => distance(spot, point) < 1)) {
      coincided.set(thing.key, point);
      continue;
    }
    taken.push(point);
    spots.set(thing.key, Object.freeze({ x: point.x, y: point.y, precision: 'exact' as const }));
  }
  const clear = (point: Point) => taken.every((spot) => distance(spot, point) >= SPACING);
  /** Pool points nearest the anchor, then rings around it; the anchor itself takes its own spot first when asked. */
  const claimNear = (anchor: Point, includeAnchor: boolean): Point => {
    if (includeAnchor && clear(anchor)) return anchor;
    const pool = [...points.freeSpotPool].sort(
      (left, right) => distance(left, anchor) - distance(right, anchor) || left.id - right.id,
    );
    const free = pool.find(clear);
    if (free !== undefined) return free;
    for (let ring = 1; ring <= 6; ring += 1)
      for (let step = 0; step < 8; step += 1) {
        const angle = (step * Math.PI) / 4;
        const candidate = {
          x: anchor.x + Math.cos(angle) * SPACING * ring,
          y: anchor.y + Math.sin(angle) * SPACING * ring,
        };
        if (clear(candidate)) return candidate;
      }
    return anchor;
  };
  const sourceSpot = (actionKey: string): RoomMapSpot | undefined => {
    for (const thing of order)
      if (thing.actionKeys.has(actionKey) && spots.has(thing.key)) return spots.get(thing.key);
    return undefined;
  };
  const fallback = reward ?? entry ?? points.heroStarts[0] ?? { x: 0, y: 0 };
  for (const thing of order) {
    if (spots.has(thing.key)) continue;
    const coincidence = coincided.get(thing.key);
    const anchor: Anchor =
      coincidence !== undefined
        ? { kind: 'point', point: coincidence }
        : thing.placement.kind === 'arranged'
          ? thing.placement.anchor
          : REWARD;
    let point: Point;
    switch (anchor.kind) {
      case 'reward':
        point = claimNear(fallback, true);
        break;
      case 'entry':
        point = claimNear(entry ?? fallback, false);
        break;
      case 'source': {
        const source = sourceSpot(anchor.actionKey);
        point = claimNear(source ?? fallback, source === undefined);
        break;
      }
      case 'point':
        point = claimNear(anchor.point, false);
        break;
    }
    taken.push(point);
    spots.set(thing.key, Object.freeze({ x: point.x, y: point.y, precision: 'arranged' as const }));
  }

  return Object.freeze({
    owner: occurrence,
    gaps: Object.freeze(
      live.gaps.map((gap, index) =>
        Object.freeze({
          index: gap.index,
          things: Object.freeze(
            (thingsAt[index] ?? []).map((thing) =>
              Object.freeze({
                item: thing.item,
                ...(thing.part === undefined ? {} : { part: Object.freeze(thing.part) }),
                spot: spots.get(thing.key)!,
              }),
            ),
          ),
        }),
      ),
    ),
  });
}
