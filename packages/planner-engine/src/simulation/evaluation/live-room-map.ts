import {
  createAdditionalExitAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type RoomAnchorObjectKind,
  type SemanticAddress,
} from '../../authored-project/addresses';
import type { RoomActionReference } from '../../authored-project/model';
import { roomActionKey } from '../../authored-project/room-actions/key';
import { TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../../authored-project/shop';
import {
  worldShopItemPoints,
  type Catalog,
  type RoomDeclaration,
  type RoomMapPoint,
  type RoomMapPoints,
} from '../../catalog-schema';
import { fieldsSpatialPositions } from '../fields/spatial';
import { roomObjectAnchorPositions } from '../room-layout/object-anchor-positions';
import { chaosGatePositionForProjectEvaluationAssembly } from './chaos-gate-authoring';
import { authoredRoom } from './evaluated-room';
import type { ProjectEvaluationAssembly } from './evaluation-products';
import {
  authoredOccurrence,
  type LiveObject,
  type LiveObjectKind,
  type LivePickup,
  type LiveRoom,
} from './live-room';
import {
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  roomObjectInteractionsForProjectEvaluationAssembly,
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
  /** Beside a fixed point another thing already holds. */
  | { readonly kind: 'point'; readonly point: Point };

type Placement =
  /**
   * `share`: the room-owned spot it holds with every thing of the same key,
   * such as a Fields cage and its caged reward, a Shop slot and the Travel
   * Deal item restocked on it, or every Ship wheel of the room.
   */
  | { readonly kind: 'fixed'; readonly point: Point; readonly share?: string }
  | { readonly kind: 'arranged'; readonly anchor: Anchor };

interface Thing {
  readonly key: string;
  readonly item: LiveMapItem;
  readonly part?: LiveMapPart;
  /** The row keys this thing acts on, so a pickup it spawns stands beside it. */
  readonly actionKeys: Set<string>;
  readonly placement: Placement;
}

type ThingDraft = Omit<Thing, 'actionKeys' | 'item'>;

const REWARD: Anchor = Object.freeze({ kind: 'reward' });
const arranged = (anchor: Anchor = REWARD): Placement => ({ kind: 'arranged', anchor });
/** Fixed on its point, shared under `share` when given; arranged where the point is unknown. */
const fixedAt = (point: Point | undefined, share?: string): Placement =>
  point === undefined
    ? arranged()
    : { kind: 'fixed', point, ...(share === undefined ? {} : { share }) };

const distance = (left: Point, right: Point) => Math.hypot(left.x - right.x, left.y - right.y);

const byId = (points: readonly RoomMapPoint[] | undefined, id: number | undefined) =>
  id === undefined ? undefined : points?.find((point) => point.id === id);

/**
 * A story room's interactable NPC: its one point of the giver's unit,
 * `NPC_<giver>_<n>` or the in-run `NPC_<giver>_Field_<n>`. Undefined unless
 * exactly one point names it.
 */
export function storyNpcPoint(room: RoomDeclaration, giverKey: string): RoomMapPoint | undefined {
  const unit = new RegExp(`^NPC_${giverKey}(?:_Field)?_\\d+$`);
  const matches = (room.mapPoints?.npcPoints ?? []).filter((point) => unit.test(point.unitName));
  return matches.length === 1 ? matches[0] : undefined;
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

/**
 * The spot of every live pickup and object at each gap of one entered room:
 * exact where the game fixes it (a declared reward point, a Fields slot, a
 * Shop item's slot, an anchor object, a story NPC, Eris), arranged elsewhere.
 * Room-static objects (anchors, a Chaos gate, the Contract door) claim first;
 * then each thing keeps the one spot it claims in spawn order for its whole
 * life in the room, never freed, as the game's used reward points never are,
 * so a later action never moves an earlier thing. Undefined for a room
 * without map points.
 */
export function liveRoomMapForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  live: LiveRoom,
): LiveRoomMap | undefined {
  const occurrence = live.owner;
  const authored = authoredOccurrence(assembly.project, occurrence);
  const declaration = authored === undefined ? undefined : catalog.rooms.byKey[authored.gameName];
  const points = declaration?.mapPoints;
  const room = authoredRoom(assembly, occurrence);
  if (authored === undefined || declaration === undefined || points === undefined) return undefined;
  const ownerKey = semanticAddressKey(occurrence);
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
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
  const cage = (slotKey: string) => fixedAt(fieldsPoint('cage', slotKey), `fieldsCage:${slotKey}`);
  const shopSlots = new Map(
    worldShopItemPoints(
      points,
      room?.entryState?.kind === 'shop'
        ? room.entryState.offers.map((offer) => offer.offerKey)
        : [],
    ).map(({ item, point }) => [item, point]),
  );
  const shopSlot = (offerKey: string | undefined): Placement => {
    const point = offerKey === undefined ? undefined : shopSlots.get(offerKey);
    return fixedAt(point, point === undefined ? undefined : `shopSlot:${point.id}`);
  };
  const restockedOfferKey = roomObjectInteractionsForProjectEvaluationAssembly(assembly, occurrence)
    ?.worldShop?.travelDealRestockedOfferKey;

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
        return source.cagePhaseKey === undefined
          ? fixedAt(fieldsPoint('optional', source.slotKey))
          : cage(source.slotKey);
      case 'generated':
        if (source.family.kind === 'hermesShrineDelivery')
          return arranged(pickup.spawn.moment === 'deliveryFlush' ? { kind: 'entry' } : REWARD);
        return pickup.spawn.sourceAction === undefined
          ? arranged()
          : arranged({ kind: 'source', actionKey: pickup.spawn.sourceAction.actionKey });
    }
  };

  /** The things an object shows: a World Shop's items, a wheel and its offers, or itself. */
  const objectThings = (object: LiveObject): readonly ThingDraft[] => {
    const objectKey = `object|${object.object}|${semanticAddressKey(object.owner)}`;
    const anchored = (kind: RoomAnchorObjectKind) =>
      fixedAt(byId(points.challengeSwitchAnchors, anchors.get(kind)?.anchorId), `anchor:${kind}`);
    switch (object.object) {
      case 'lockedDoors':
      case 'doorRerolls':
        return [];
      case 'worldShop':
        return object.verbs.flatMap((verb): ThingDraft[] => {
          const reference = verb.reference;
          if (reference?.kind === 'interactShopOffer')
            return [
              {
                key: `${objectKey}|${reference.offerKey}`,
                part: { kind: 'shopOffer', offerKey: reference.offerKey },
                placement: shopSlot(reference.offerKey),
              },
            ];
          if (
            reference?.kind === 'interactAcquisitionEntry' &&
            reference.entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY
          )
            // It respawns on the slot its triggering purchase emptied.
            return [
              {
                key: `${objectKey}|travelDealRefill`,
                part: { kind: 'travelDealRefill' },
                placement: shopSlot(restockedOfferKey),
              },
            ];
          return [];
        });
      case 'rewardWheel': {
        // Every wheel of the room stands on the one wheel spot, its two offers beside it.
        const wheel = points.shipWheel;
        const state =
          object.owner.kind === 'rewardWheel' && authored.state.kind === 'shipCombat'
            ? authored.state.wheels[object.owner.wheelKey]
            : undefined;
        const offers = Object.keys(state?.offers ?? {}).slice(0, state?.offerCount ?? 0);
        return [
          { key: objectKey, placement: fixedAt(wheel, 'shipWheel') },
          ...(wheel === undefined || offers.length !== 2
            ? []
            : offers.map((offerKey, index): ThingDraft => ({
                key: `${objectKey}|${offerKey}`,
                part: { kind: 'wheelOffer', offerKey },
                placement:
                  index === 0
                    ? fixedAt(wheel.leftOffer, 'shipWheel:left')
                    : fixedAt(wheel.rightOffer, 'shipWheel:right'),
              }))),
        ];
      }
      case 'contractPedestal':
        return [{ key: objectKey, placement: fixedAt(points.contractPedestalPoint) }];
      case 'stygianWell':
      case 'purgingPool':
      case 'hermesShrine':
      case 'challengeSwitch':
        return [{ key: objectKey, placement: anchored(object.object) }];
      case 'fountain':
        return [{ key: objectKey, placement: fixedAt(points.healthFountainPoint) }];
      case 'eris':
        return [{ key: objectKey, placement: fixedAt(points.erisPoint) }];
      case 'encounterContact':
        return [{ key: objectKey, placement: contactPlacement(object.owner) }];
      case 'fieldsCage': {
        // The cage stands on its caged reward's point.
        const phaseKey = object.owner.kind === 'encounterPhase' ? object.owner.phaseKey : undefined;
        const slotKey = room?.localRewards?.find(
          (candidate) => candidate.encounterPhaseKey === phaseKey,
        )?.slotKey;
        return [{ key: objectKey, placement: slotKey === undefined ? arranged() : cage(slotKey) }];
      }
      case 'gorgon':
      case 'keepsakeRack':
        return [{ key: objectKey, placement: arranged() }];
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
        const actsOn =
          draft.part?.kind === 'shopOffer'
            ? [roomActionKey({ kind: 'interactShopOffer', offerKey: draft.part.offerKey })]
            : draft.part === undefined
              ? references
              : [];
        const known = things.get(draft.key);
        if (known !== undefined) {
          for (const key of actsOn) known.actionKeys.add(key);
          return known;
        }
        const thing: Thing = { ...draft, item: objectItem, actionKeys: new Set(actsOn) };
        things.set(draft.key, thing);
        return thing;
      });
    }),
  );

  // Room-static objects claim first: the anchored objects, the Chaos gate and the Contract door.
  const taken: Point[] = [];
  const spots = new Map<string, RoomMapSpot>();
  const shared = new Map<string, RoomMapSpot>();
  for (const [kind, position] of anchors) {
    const anchor = byId(points.challengeSwitchAnchors, position.anchorId);
    if (anchor === undefined) continue;
    taken.push(anchor);
    shared.set(`anchor:${kind}`, Object.freeze({ x: anchor.x, y: anchor.y, precision: 'exact' }));
  }
  const gate = chaosGatePositionForProjectEvaluationAssembly(
    catalog,
    assembly,
    createAdditionalExitAddress(biome, occurrence.occurrenceId, 'chaos'),
  )?.spawnPointIndex;
  const gatePoint = gate === undefined ? undefined : points.secretPoints[gate - 1];
  if (gatePoint !== undefined) taken.push(gatePoint);
  if (
    authored.additionalExits.some((exit) => exit.kind === 'zagreusContract') &&
    points.contractExitPoint !== undefined
  )
    taken.push(points.contractExitPoint);

  const clear = (point: Point) => taken.every((spot) => distance(spot, point) >= SPACING);
  /**
   * The anchor itself when asked and clear, else the clear pool point nearest
   * it; once the pool is spent, the first clear point on rings of the spacing
   * around it, and the anchor itself if none is.
   */
  const claimNear = (anchor: Point, includeAnchor: boolean): Point => {
    if (includeAnchor && clear(anchor)) return anchor;
    const free = [...points.freeSpotPool]
      .sort((left, right) => distance(left, anchor) - distance(right, anchor) || left.id - right.id)
      .find(clear);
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

  // Then every thing in spawn order, fixed and arranged alike.
  const order = [...things.values()];
  const sourceSpot = (actionKey: string): RoomMapSpot | undefined => {
    const source = order.find((thing) => thing.actionKeys.has(actionKey) && spots.has(thing.key));
    return source === undefined ? undefined : spots.get(source.key);
  };
  const fallback = reward ?? entry ?? points.heroStarts[0] ?? { x: 0, y: 0 };
  const arrangedNear = (anchor: Anchor): Point => {
    switch (anchor.kind) {
      case 'reward':
        return claimNear(fallback, true);
      case 'entry':
        return claimNear(entry ?? fallback, false);
      case 'source': {
        const source = sourceSpot(anchor.actionKey);
        return claimNear(source ?? fallback, source === undefined);
      }
      case 'point':
        return claimNear(anchor.point, false);
    }
  };
  for (const thing of order) {
    const placement = thing.placement;
    const share = placement.kind === 'fixed' ? placement.share : undefined;
    const held = share === undefined ? undefined : shared.get(share);
    if (held !== undefined) {
      spots.set(thing.key, held);
      continue;
    }
    // A fixed thing on a point already taken is arranged beside it.
    const exact =
      placement.kind === 'fixed' && !taken.some((spot) => distance(spot, placement.point) < 1);
    const point = exact
      ? placement.point
      : arrangedNear(
          placement.kind === 'fixed' ? { kind: 'point', point: placement.point } : placement.anchor,
        );
    taken.push(point);
    const spot: RoomMapSpot = Object.freeze({
      x: point.x,
      y: point.y,
      precision: exact ? 'exact' : 'arranged',
    });
    spots.set(thing.key, spot);
    if (share !== undefined) shared.set(share, spot);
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
