import {
  createAdditionalExitAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type RoomAnchorObjectKind,
  type SemanticAddress,
} from '../../authored-project/addresses';
import { parseClockedTraitGeneratedPickupEntryKey } from '../../authored-project/acquisition/pickup-producers';
import type { RoomActionReference } from '../../authored-project/model';
import type { RoomEventPoint } from '../../authored-project/room-actions/event-graph';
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
import { roomLifecycleEntryOfPoint, type RoomLifecycleBoundary } from '../room-actions';
import { roomObjectAnchorPositions } from '../room-layout/object-anchor-positions';
import { chaosGatePositionForProjectEvaluationAssembly } from './chaos-gate-authoring';
import { activeRoomActionRoster, authoredRoom, roomWalk } from './evaluated-room';
import type { ProjectEvaluationAssembly } from './evaluation-products';
import {
  authoredOccurrence,
  type LiveObject,
  type LiveObjectKind,
  type LiveRoom,
} from './live-room';
import {
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  roomObjectInteractionsForProjectEvaluationAssembly,
} from './project-evaluation-assembly';
import { roomLayoutAuthoringForProjectEvaluationAssembly } from './room-layout-authoring';
import {
  spawnedLootForProjectEvaluationAssembly,
  type SpawnCause,
  type SpawnMomentKind,
  type SpawnedLootItem,
} from './spawned-loot';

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
  /** The one spot it keeps for its whole life in the room. */
  readonly spot: RoomMapSpot;
  /** Caged at this moment: spawned before the unlock that frees it. */
  readonly locked?: true;
}

/** The Timeline entry a moment is: a room event by its boundary key, or an action row. */
export type LiveMapEntry =
  | { readonly kind: 'event'; readonly key: string }
  | { readonly kind: 'action'; readonly actionKey: string };

/**
 * The room's own fight in progress, from its start until its end or its
 * boss's defeat. A boss or miniboss stands where the game starts its lead
 * unit, exact; a combat's foes come from no fixed spot, so its mark is
 * arranged at the room reward's spot, or beside what already stands for the
 * fight (its Fields cage, its Ship wheel, the Arachne cocoon, a reward
 * spawned at its start).
 */
export interface LiveMapFoe {
  readonly kind: 'boss' | 'miniboss' | 'combat';
  readonly phaseKey: string;
  readonly definitionKey: string;
  readonly spot: RoomMapSpot;
}

/**
 * What stands in the room right after one Timeline entry, and where Melinoë
 * is. Every moment follows the room's entry, and from it on she always
 * stands somewhere.
 */
export interface LiveMapMoment {
  readonly entry: LiveMapEntry;
  /** Arranged wherever the game moves her freely; in a fight, her last spot. */
  readonly hero: RoomMapSpot;
  readonly things: readonly LiveMapThing[];
  /** Absent outside a fight, and in a locked door's or a challenge switch's fight. */
  readonly foe?: LiveMapFoe;
}

/**
 * Where each live thing of a room stands at each Timeline entry the walk
 * reached, in Timeline order. Doors and their presses are the map's doors,
 * not things here.
 */
export interface LiveRoomMap {
  readonly owner: OccurrenceAddress;
  /** The HeroEnd the room is entered at: exact once its entry is settled. */
  readonly entry?: RoomMapSpot;
  /** The least distance, in world units, kept between arranged spots and from the hero. */
  readonly spacing: number;
  readonly moments: readonly LiveMapMoment[];
  /**
   * After the whole Timeline, once the walk passed the room: what the
   * Timeline's end spawns joins what is still standing. She has left, so
   * she stands nowhere in it.
   */
  readonly end?: Pick<LiveMapMoment, 'things'>;
}

/** The least spacing in any room, in world units. */
const MIN_SPACING = 100;
/** A large room spaces its things by this fraction of its extent, so they stay apart when it is shown whole. */
const SPACING_SHARE = 1 / 30;
/** How far from its source a thing standing beside it may stand, in spacings. */
const BESIDE_SPACINGS = 3;

/**
 * The least distance between two arranged spots, and between one and a spot
 * already taken: a share of the room's extent (the larger side of the box
 * around its map points), never below the floor, so small rooms keep the
 * floor and large ones spread out.
 */
export function roomMapSpacing(points: RoomMapPoints): number {
  const all: Point[] = [
    ...points.exitDoors,
    ...points.heroStarts,
    ...points.heroEnds,
    ...points.heroExits,
    ...points.secretPoints,
    ...points.challengeSwitchAnchors,
    ...(points.fieldsCagePoints ?? []),
    ...(points.fieldsOptionalPoints ?? []),
    ...(points.cocoonRewardPoints ?? []),
    ...points.lootPoints,
    ...points.freeSpotPool,
    ...(points.npcPoints ?? []),
    ...[
      points.shipWheel,
      points.rewardPoint,
      points.erisPoint,
      points.contractPedestalPoint,
      points.contractExitPoint,
      points.healthFountainPoint,
      points.keepsakeRackPoint,
    ].flatMap((point) => (point === undefined ? [] : [point])),
  ];
  if (all.length === 0) return MIN_SPACING;
  const xs = all.map((point) => point.x);
  const ys = all.map((point) => point.y);
  const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return Math.max(MIN_SPACING, extent * SPACING_SHARE);
}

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
  | { readonly kind: 'point'; readonly point: Point }
  /**
   * The free spot nearest the hero where she stands at its spawn
   * (`SelectSurfaceItemSpawnPoint`); `otherwise` where her spot is unknown.
   */
  | { readonly kind: 'hero'; readonly otherwise: Anchor };

type Placement =
  /**
   * `share`: the room-owned spot it holds with every thing of the same key,
   * such as a Fields cage and its caged reward, a Shop slot and the Travel
   * Deal item restocked on it, or every Ship wheel of the room. `standIn`: a
   * point the game fixes relative to a spot the map only arranges.
   */
  | {
      readonly kind: 'fixed';
      readonly point: Point;
      readonly share?: string;
      readonly standIn?: true;
    }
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

/** The spot as a stand-in: the hero stands near what she uses, never on it. */
const asArranged = (spot: RoomMapSpot | undefined): RoomMapSpot | undefined =>
  spot === undefined || spot.precision === 'arranged'
    ? spot
    : Object.freeze({ x: spot.x, y: spot.y, precision: 'arranged' as const });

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

/**
 * The HeroEnd the room is entered at: the settled entry's, exact, else the
 * declared or first pair's, arranged.
 */
function entryHeroEnd(
  assembly: ProjectEvaluationAssembly,
  declaration: RoomDeclaration,
  points: RoomMapPoints,
  occurrence: OccurrenceAddress,
): RoomMapSpot | undefined {
  const settled = roomLayoutAuthoringForProjectEvaluationAssembly(assembly, occurrence)?.settlement
    .entry;
  const known = settled !== undefined && settled.kind !== 'unknown';
  const endPointId = known
    ? settled.point.endPointId
    : (declaration.orientation?.entry?.endPointId ?? points.entryPairs[0]?.endPointId);
  const settledEnd = known ? byId(points.heroEnds, endPointId) : undefined;
  const point = settledEnd ?? byId(points.heroEnds, endPointId) ?? points.heroEnds[0];
  return point === undefined
    ? undefined
    : Object.freeze({
        x: point.x,
        y: point.y,
        precision: settledEnd === undefined ? ('arranged' as const) : ('exact' as const),
      });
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

/** One spawned pickup's life on the Timeline, by entry index (the Timeline's end is its length). */
interface PickupLife {
  readonly item: SpawnedLootItem;
  readonly from: number;
  /** The entry of the settled row that takes it; Infinity while nothing does. */
  readonly until: number;
  /** The entry that frees it, for loot spawned caged; Infinity where none frees it. */
  readonly unlockAt?: number;
  readonly moment?: SpawnMomentKind;
  readonly sourceActionKey?: string;
}

/**
 * The spot of every live pickup and object at each Timeline entry of one
 * entered room the walk reached, and of Melinoë: exact where the game fixes
 * it (a declared reward point, a Fields slot, a Shop item's slot, an anchor
 * object, a story NPC, Eris), arranged elsewhere. Room-static objects
 * (anchors, a Chaos gate, the Contract door) claim first; then, entry by
 * entry, each thing claims one spot as it first appears and keeps it for its
 * whole life in the room, never freed, as the game's used reward points
 * never are, so a later action never moves an earlier thing. Undefined for a
 * room without map points.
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
  if (
    authored === undefined ||
    declaration === undefined ||
    points === undefined ||
    room === undefined
  )
    return undefined;
  const loot = spawnedLootForProjectEvaluationAssembly(catalog, assembly, occurrence);
  if (loot === undefined) return undefined;
  const ownerKey = semanticAddressKey(occurrence);
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  const entrySpot = entryHeroEnd(assembly, declaration, points, occurrence);
  const entry: Point | undefined = entrySpot;
  const reward = rewardSpot(points, entry);
  const spacing = roomMapSpacing(points);
  const beside = BESIDE_SPACINGS * spacing;

  // Fixed facts of the room, read from their owners.
  const anchors = roomObjectAnchorPositions(catalog, authored, occurrence.routeKey, ownerKey);
  const fields = fieldsSpatialPositions(catalog, room);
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
      room.entryState?.kind === 'shop' ? room.entryState.offers.map((offer) => offer.offerKey) : [],
    ).map(({ item, point }) => [item, point]),
  );
  const shopSlot = (offerKey: string | undefined): Placement => {
    const point = offerKey === undefined ? undefined : shopSlots.get(offerKey);
    return fixedAt(point, point === undefined ? undefined : `shopSlot:${point.id}`);
  };
  const restockedOfferKey = roomObjectInteractionsForProjectEvaluationAssembly(assembly, occurrence)
    ?.worldShop?.travelDealRestockedOfferKey;

  const statusOf = (phaseKey: string) =>
    encounterPhaseSequenceStatusForProjectEvaluationAssembly(
      assembly,
      createEncounterPhaseAddress(
        biome,
        { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
        phaseKey,
      ),
    );
  const skippedByFigLeaf = (phaseKey: string) => {
    const status = statusOf(phaseKey);
    return status?.kind === 'active' && status.execution === 'skippedByFigLeaf';
  };
  const definitionOf = (phaseKey: string) => {
    const status = statusOf(phaseKey);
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

  // A gate pickup the encounter gives at an offset from the reward point (a Trial's two gods).
  const flipped =
    roomLayoutAuthoringForProjectEvaluationAssembly(assembly, occurrence)?.settlement.flip.value ===
    true;
  const gateOffsets = new Map(
    room.roomLifecycleTimeline.graph.phases.flatMap((phase) => {
      const gate = definitionOf(phase.phaseKey)?.script.gate;
      return gate?.kind === 'useItemRole' ? Object.entries(gate.spawnOffsets ?? {}) : [];
    }),
  );
  /** The room reward's spot, or its gate pickup's offset from it. */
  const roomRewardPlacement = (reference: RoomActionReference): Placement => {
    const offset =
      reference.kind === 'interactIncomingReward'
        ? gateOffsets.get(reference.acquisitionRole)
        : undefined;
    const base = cocoon ?? points.rewardPoint;
    if (offset === undefined) return fixedAt(base);
    const from = base ?? reward;
    if (from === undefined) return arranged();
    // The offset is in world space, which a flipped room mirrors on the unflipped map.
    return {
      kind: 'fixed',
      point: { x: from.x + (flipped ? -offset.x : offset.x), y: from.y + offset.y },
      ...(base === undefined ? { standIn: true as const } : {}),
    };
  };

  /** A Fields cage phase's own cage point; undefined outside a cage's phase. */
  const cagePointOf = (phaseKey: string): Point | undefined => {
    const slotKey = room.localRewards?.find(
      (candidate) => candidate.encounterPhaseKey === phaseKey,
    )?.slotKey;
    return slotKey === undefined ? undefined : fieldsPoint('cage', slotKey);
  };
  /** A Fields cage fight's NPC stands beside its own cage; undefined outside a cage's phase. */
  const besideCage = (phaseKey: string): Placement | undefined => {
    const point = cagePointOf(phaseKey);
    return point === undefined ? undefined : arranged({ kind: 'point', point });
  };
  const contactPlacement = (owner: SemanticAddress): Placement => {
    if (owner.kind !== 'encounterPhase') return arranged();
    const definition = definitionOf(owner.phaseKey);
    if (definition?.kind === 'story' && definition.traitOfferProducer !== undefined)
      return fixedAt(storyNpcPoint(declaration, definition.traitOfferProducer.giverKey));
    if (definition?.nemesisRandomEvent !== undefined) return fixedAt(fieldsPoint('nemesis'));
    return besideCage(owner.phaseKey) ?? arranged();
  };

  const pickupPlacement = (life: PickupLife): Placement => {
    const { item } = life;
    const source = item.source;
    switch (source.kind) {
      case 'roomReward':
        return roomRewardPlacement(item.reference);
      case 'requiredDrop':
      case 'rewardWheel':
        return fixedAt(cocoon ?? points.rewardPoint);
      case 'fieldsReward':
        return source.cagePhaseKey === undefined
          ? fixedAt(fieldsPoint('optional', source.slotKey))
          : cage(source.slotKey);
      case 'generated': {
        // A delivery, the Preboss flush and a matured clock drop take the free spot nearest her.
        if (source.family.kind === 'hermesShrineDelivery')
          return arranged({
            kind: 'hero',
            otherwise: life.moment === 'deliveryFlush' ? { kind: 'entry' } : REWARD,
          });
        if (
          life.sourceActionKey === undefined &&
          item.reference.kind === 'interactAcquisitionEntry' &&
          parseClockedTraitGeneratedPickupEntryKey(item.reference.entryKey) !== undefined
        )
          return arranged({ kind: 'hero', otherwise: REWARD });
        return life.sourceActionKey === undefined
          ? arranged()
          : arranged({ kind: 'source', actionKey: life.sourceActionKey });
      }
    }
  };

  /** The things an object shows: a World Shop's items, a wheel and its offers, or itself. */
  const objectThings = (object: LiveObject): readonly ThingDraft[] => {
    const objectKey = `object|${object.object}|${semanticAddressKey(object.owner)}`;
    const anchored = (kind: RoomAnchorObjectKind) => {
      const anchorId = anchors.get(kind)?.anchorId;
      return fixedAt(
        byId(points.challengeSwitchAnchors, anchorId === 'none' ? undefined : anchorId),
        `anchor:${kind}`,
      );
    };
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
        const slotKey = room.localRewards?.find(
          (candidate) => candidate.encounterPhaseKey === phaseKey,
        )?.slotKey;
        return [{ key: objectKey, placement: slotKey === undefined ? arranged() : cage(slotKey) }];
      }
      case 'gorgon':
        return [
          {
            key: objectKey,
            placement:
              (object.owner.kind === 'gorgonPhase'
                ? besideCage(object.owner.encounter.phaseKey)
                : undefined) ?? arranged(),
          },
        ];
      case 'keepsakeRack':
        return [{ key: objectKey, placement: fixedAt(points.keepsakeRackPoint) }];
    }
  };

  // The Timeline, as far as the walk reached it.
  const entries = room.roomLifecycleTimeline.entries;
  const END = entries.length;
  const walk = roomWalk(assembly, occurrence);
  const stop = walk.stop;
  const passed = stop === undefined || stop.kind === 'exit';
  const reachedCount = passed ? END : walk.stopIndex! + (stop.at === 'entry' ? 1 : 0);
  const boundaryIndex = (matches: (boundary: RoomLifecycleBoundary) => boolean) =>
    entries.findIndex((candidate) => candidate.kind === 'boundary' && matches(candidate.boundary));
  const actionIndex = new Map(
    entries.flatMap((candidate, index) =>
      candidate.kind === 'action' ? [[candidate.action.key, index] as const] : [],
    ),
  );
  const rankIndex = new Map(
    entries.flatMap((candidate, index) =>
      candidate.kind === 'action' ? [[candidate.rank, index] as const] : [],
    ),
  );
  /** The entry a spawn's cause names; a cause the Timeline does not show is a broken contract. */
  const causeIndex = (cause: SpawnCause): number => {
    switch (cause.kind) {
      case 'event': {
        const index = boundaryIndex((boundary) => boundary.key === cause.event.key);
        if (index < 0)
          throw new Error(`${ownerKey}: spawn cause ${cause.event.key} names no Timeline entry`);
        return index;
      }
      case 'timelineEnd':
        return END;
    }
  };

  const roster = activeRoomActionRoster(assembly, occurrence, room);
  const rowByKey = new Map(roster.rows.map((row) => [row.key, row]));

  // Pickups: each from its cause's entry until the settled row that takes it.
  const unlockAt = new Map(loot.unlocks.map((unlock) => [unlock.key, causeIndex(unlock.cause)]));
  const lives: PickupLife[] = [];
  const seen = new Set<string>();
  const addLife = (
    item: SpawnedLootItem,
    from: number,
    origin: Pick<PickupLife, 'moment' | 'sourceActionKey'>,
  ) => {
    const key = roomActionKey(item.reference);
    if (seen.has(key)) return;
    seen.add(key);
    const takenAt = (rank: number | undefined) => {
      const index = rank === undefined ? undefined : rankIndex.get(rank);
      return index !== undefined && index >= from && walk.entry(index) === 'settled'
        ? index
        : Infinity;
    };
    const destroyedRank =
      item.destroyedBy === undefined
        ? undefined
        : (rowByKey.get(roomActionKey(item.destroyedBy))?.rank ?? undefined);
    lives.push({
      item,
      from,
      // Taken at its row, or gone as the row whose use destroys it settles.
      until: Math.min(
        takenAt(item.placement.kind === 'placed' ? item.placement.rank : undefined),
        takenAt(destroyedRank),
      ),
      ...(item.lockedUntil === undefined
        ? {}
        : { unlockAt: unlockAt.get(item.lockedUntil) ?? Infinity }),
      ...origin,
    });
  };
  for (const moment of loot.moments) {
    const from = causeIndex(moment.cause);
    for (const item of moment.items) addLife(item, from, { moment: moment.kind });
  }
  for (const spawn of loot.actionSpawns) {
    const sourceActionKey = roomActionKey(spawn.source);
    const from = actionIndex.get(sourceActionKey);
    // A source action still unplaced has spawned nothing yet.
    if (from === undefined) continue;
    for (const item of spawn.items) addLife(item, from, { sourceActionKey });
  }

  // The room's own fights, each from its start until it is over: Combat ended, its end or its
  // boss's defeat, whichever comes first. A press's fight (a locked door, a challenge switch)
  // is the press's row, not a fight of the room, and a Fig Leaf skip short-circuits its fight, so no foes stand. The game never runs two of a
  // room's fights at once: a Fields cage waits for the running one (`StartFieldsEncounter`).
  const graph = room.roomLifecycleTimeline.graph;
  const pressPhaseKeys = new Set(graph.pressFights.map((fight) => fight.phaseKey));
  const wheelPhaseKeys = new Set(
    graph.phases.flatMap((phase) => (phase.rewardWheelKey === undefined ? [] : [phase.phaseKey])),
  );
  const fights = entries.flatMap((candidate, index) => {
    if (
      candidate.kind !== 'boundary' ||
      candidate.boundary.kind !== 'encounterStarted' ||
      candidate.boundary.markers === 'none' ||
      pressPhaseKeys.has(candidate.boundary.phaseKey) ||
      skippedByFigLeaf(candidate.boundary.phaseKey)
    )
      return [];
    const phaseKey = candidate.boundary.phaseKey;
    const definition = definitionOf(phaseKey);
    const kind = definition?.kind;
    if (kind !== 'boss' && kind !== 'miniboss' && kind !== 'combat') return [];
    const over = entries.findIndex(
      (later, laterIndex) =>
        laterIndex > index &&
        later.kind === 'boundary' &&
        (later.boundary.kind === 'bossDefeated' ||
          later.boundary.kind === 'combatEnded' ||
          later.boundary.kind === 'encounterEnd') &&
        later.boundary.phaseKey === phaseKey,
    );
    return [
      {
        kind,
        phaseKey,
        definition: definition!,
        from: index,
        until: over < 0 ? END : over,
      },
    ];
  });

  // Objects: those live in the gap an entry stands in, once the earliest of their rows spawns.
  const pointIndex = (point: RoomEventPoint): number =>
    roomLifecycleEntryOfPoint(room.roomLifecycleTimeline, point);
  const objectAppears = (object: LiveObject): number =>
    Math.min(
      ...object.verbs.map((verb) => {
        const row =
          verb.reference === undefined ? undefined : rowByKey.get(roomActionKey(verb.reference));
        return row === undefined ? 0 : pointIndex(row.bounds.spawn);
      }),
      // An object with no verb is never live; one that has any appears no later than its first.
      object.verbs.length === 0 ? 0 : Infinity,
    );
  /** The live gap an entry stands in: after the last row at or before it. */
  const gapAt = (index: number): number => {
    let gap = 0;
    entries.slice(0, Math.min(index + 1, END)).forEach((candidate) => {
      if (candidate.kind === 'action') gap = candidate.rank;
    });
    return index >= END ? live.frontier : Math.min(gap, live.frontier);
  };

  const things = new Map<string, Thing>();
  const pickupThing = (life: PickupLife): Thing => {
    const key = `pickup|${roomActionKey(life.item.reference)}`;
    const known = things.get(key);
    if (known !== undefined) return known;
    const thing: Thing = {
      key,
      item: Object.freeze({ kind: 'pickup' as const, reference: life.item.reference }),
      actionKeys: new Set([roomActionKey(life.item.reference)]),
      placement: pickupPlacement(life),
    };
    things.set(key, thing);
    return thing;
  };
  const objectThingsAt = (object: LiveObject): Thing[] => {
    const objectItem: LiveMapItem = Object.freeze({
      kind: 'object' as const,
      object: object.object,
      owner: object.owner,
    });
    const references = object.verbs.flatMap((verb) =>
      verb.reference === undefined ? [] : [roomActionKey(verb.reference)],
    );
    return objectThings(object).map((draft) => {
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
  };

  const restockIndex =
    restockedOfferKey === undefined
      ? undefined
      : actionIndex.get(roomActionKey({ kind: 'interactShopOffer', offerKey: restockedOfferKey }));
  /**
   * Where one of an object's things appears: a Shop item where its own row
   * may stand, a Travel Deal item as the purchase restocking it settles (else
   * the first gap it is live in), a wheel's offer as its wheel opens, and the
   * object itself where the earliest of its rows may stand.
   */
  const thingAppears = (object: LiveObject, thing: Thing, gap: number): number => {
    const part = thing.part;
    switch (part?.kind) {
      case 'travelDealRefill':
        return restockIndex ?? rankIndex.get(gap) ?? 0;
      case 'wheelOffer':
        return object.owner.kind === 'rewardWheel'
          ? pointIndex({ kind: 'wheelsOpen', wheelKey: object.owner.wheelKey })
          : 0;
      case 'shopOffer': {
        const row = rowByKey.get(
          roomActionKey({ kind: 'interactShopOffer', offerKey: part.offerKey }),
        );
        return row === undefined ? 0 : pointIndex(row.bounds.spawn);
      }
      case undefined:
        return objectAppears(object);
    }
  };
  /**
   * Each object thing stands from its own appearance while it still has a
   * legal action at this gap or a later one.
   */
  const objectLives = new Map<string, { thing: Thing; appears: number; lastGap: number }>();
  for (const gap of live.gaps)
    for (const item of gap.items) {
      if (item.kind !== 'object') continue;
      for (const thing of objectThingsAt(item)) {
        const appears = thingAppears(item, thing, gap.index);
        const known = objectLives.get(thing.key);
        if (known === undefined) objectLives.set(thing.key, { thing, appears, lastGap: gap.index });
        else {
          known.appears = Math.min(known.appears, appears);
          known.lastGap = Math.max(known.lastGap, gap.index);
        }
      }
    }

  // Room-static objects claim first: the anchored objects, the Chaos gate and the Contract door.
  const taken: Point[] = [];
  const spots = new Map<string, RoomMapSpot>();
  const shared = new Map<string, RoomMapSpot>();
  for (const [kind, position] of anchors) {
    if (position.anchorId === 'none') continue;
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

  /**
   * The anchor itself when asked and clear of `blockers`, else the clear pool
   * point nearest it (within `reach`, for a thing that stands beside its
   * anchor); otherwise the first clear point on rings of the spacing around
   * it, and the anchor itself if none is.
   */
  const nearClear = (
    anchor: Point,
    blockers: readonly Point[],
    includeAnchor: boolean,
    reach = Infinity,
  ): Point => {
    const clear = (point: Point) => blockers.every((spot) => distance(spot, point) >= spacing);
    if (includeAnchor && clear(anchor)) return anchor;
    const free = [...points.freeSpotPool]
      .sort((left, right) => distance(left, anchor) - distance(right, anchor) || left.id - right.id)
      .find(clear);
    if (free !== undefined && distance(free, anchor) <= reach) return free;
    for (let ring = 1; ring <= 6; ring += 1)
      for (let step = 0; step < 8; step += 1) {
        const angle = (step * Math.PI) / 4;
        const candidate = {
          x: anchor.x + Math.cos(angle) * spacing * ring,
          y: anchor.y + Math.sin(angle) * spacing * ring,
        };
        if (clear(candidate)) return candidate;
      }
    return anchor;
  };
  // A fight's mark holds its spot through its window; what is placed during the fight stands clear.
  let fightHolds: Point | undefined;
  const claimed = (): readonly Point[] =>
    fightHolds === undefined ? taken : [...taken, fightHolds];
  const claimNear = (anchor: Point, includeAnchor: boolean, reach = Infinity): Point =>
    nearClear(anchor, claimed(), includeAnchor, reach);

  const sourceSpot = (actionKey: string): RoomMapSpot | undefined => {
    for (const thing of things.values())
      if (thing.actionKeys.has(actionKey) && spots.has(thing.key)) return spots.get(thing.key);
    return undefined;
  };
  const fallback = reward ?? entry ?? points.heroStarts[0] ?? { x: 0, y: 0 };
  // Where she is known to stand, for what spawns beside her; unknown in a fight.
  let hero: RoomMapSpot | undefined;
  // Where she was last known to stand, which she is drawn at while her spot is unknown.
  // Every mapped room has a HeroEnd; the fallback only keeps her spot total.
  let lastHero: RoomMapSpot =
    entrySpot ?? Object.freeze({ x: fallback.x, y: fallback.y, precision: 'arranged' as const });
  const arrangedNear = (anchor: Anchor): Point => {
    switch (anchor.kind) {
      case 'reward':
        return claimNear(fallback, true);
      case 'entry':
        return claimNear(entry ?? fallback, false);
      case 'source': {
        // Beside its source, even where the pool has no point near it (Nemesis's Fields spot).
        const source = sourceSpot(anchor.actionKey);
        return source === undefined ? claimNear(fallback, true) : claimNear(source, false, beside);
      }
      case 'point':
        return claimNear(anchor.point, false, beside);
      case 'hero':
        return hero === undefined ? arrangedNear(anchor.otherwise) : claimNear(hero, false);
    }
  };
  const claim = (thing: Thing) => {
    if (spots.has(thing.key)) return;
    const placement = thing.placement;
    const share = placement.kind === 'fixed' ? placement.share : undefined;
    const held = share === undefined ? undefined : shared.get(share);
    if (held !== undefined) {
      spots.set(thing.key, held);
      return;
    }
    // A fixed thing on a point already taken is arranged beside it.
    const exact =
      placement.kind === 'fixed' && !claimed().some((spot) => distance(spot, placement.point) < 1);
    const point = exact
      ? placement.point
      : arrangedNear(
          placement.kind === 'fixed' ? { kind: 'point', point: placement.point } : placement.anchor,
        );
    taken.push(point);
    const spot: RoomMapSpot = Object.freeze({
      x: point.x,
      y: point.y,
      precision:
        exact && placement.kind === 'fixed' && placement.standIn !== true ? 'exact' : 'arranged',
    });
    spots.set(thing.key, spot);
    if (share !== undefined) shared.set(share, spot);
  };
  const foeSpots = new Map<string, RoomMapSpot>();
  /**
   * A fight's mark, fixed at its first moment: a boss's or miniboss's lead
   * on its point (the first, for Q's two Stalkers); otherwise beside what
   * stands for the fight, or at the reward spot, clear of what stands then.
   */
  const fightAt = (index: number) =>
    fights.find((candidate) => candidate.from <= index && index < candidate.until);
  const foeAt = (index: number, standing: readonly Point[]): LiveMapFoe | undefined => {
    const fight = fightAt(index);
    if (fight === undefined) return undefined;
    let spot = foeSpots.get(fight.phaseKey);
    if (spot === undefined) {
      const lead = fight.kind === 'combat' ? undefined : points.foePoints?.[0];
      const source =
        cagePointOf(fight.phaseKey) ??
        (wheelPhaseKeys.has(fight.phaseKey) ? points.shipWheel : undefined) ??
        cocoon;
      const near =
        lead ??
        (source === undefined
          ? nearClear(fallback, standing, true, beside)
          : nearClear(source, standing, false, beside));
      spot = Object.freeze({
        x: near.x,
        y: near.y,
        precision: lead === undefined ? ('arranged' as const) : ('exact' as const),
      });
      foeSpots.set(fight.phaseKey, spot);
    }
    return Object.freeze({
      kind: fight.kind,
      phaseKey: fight.phaseKey,
      definitionKey: fight.definition.key,
      spot,
    });
  };
  const heroAnchored = (thing: Thing) =>
    thing.placement.kind === 'arranged' && thing.placement.anchor.kind === 'hero';

  /**
   * Where she is known to stand after an entry: at the HeroEnd on entry,
   * beside what an action uses, unknown while she fights, at what a fight's end spawns
   * first (the game drops it beside her), and where she was otherwise, as at an
   * encounter's end after its ready wait.
   */
  const heroAfter = (index: number, spawned: readonly Thing[]): RoomMapSpot | undefined => {
    const at = entries[index];
    if (at === undefined) return undefined;
    if (at.kind === 'action') return asArranged(sourceSpot(at.action.key) ?? hero);
    if (at.kind !== 'boundary') return asArranged(hero);
    switch (at.boundary.kind) {
      case 'roomEntered':
        return entrySpot;
      case 'encounterStarted':
      case 'bossDefeated':
        return undefined;
      case 'combatEnded':
      case 'encounterEnd': {
        // After a ready wait she ends the encounter where its last row left her.
        const phaseKey = at.boundary.phaseKey;
        if (
          at.boundary.kind === 'encounterEnd' &&
          graph.events.some((event) => event.kind === 'combatEnded' && event.phaseKey === phaseKey)
        )
          return asArranged(hero);
        const first = spawned.find((thing) => spots.has(thing.key));
        return asArranged(
          first !== undefined
            ? spots.get(first.key)
            : reward !== undefined
              ? { x: reward.x, y: reward.y, precision: 'arranged' }
              : hero,
        );
      }
      default:
        return asArranged(hero);
    }
  };

  /** The things standing right after an entry, claiming the new ones' spots in spawn order. */
  const momentAt = (index: number): Omit<LiveMapMoment, 'entry'> => {
    const present: { readonly thing: Thing; readonly locked: boolean }[] = [];
    for (const life of lives)
      if (life.from <= index && index < life.until)
        present.push({
          thing: pickupThing(life),
          locked: life.unlockAt !== undefined && index < life.unlockAt,
        });
    const gap = gapAt(index);
    for (const life of objectLives.values())
      if (life.appears <= index && life.lastGap >= gap)
        present.push({ thing: life.thing, locked: false });
    // What spawns or is freed here, for her spot at an encounter's end.
    const fresh = lives
      .filter((life) => life.from === index || life.unlockAt === index)
      .map(pickupThing);
    // Fixed at the fight's first moment, after what stands for it there.
    const fight = fightAt(index);
    fightHolds = fight === undefined ? undefined : foeSpots.get(fight.phaseKey);
    const deferred: Thing[] = [];
    for (const { thing } of present)
      if (spots.has(thing.key)) continue;
      else if (heroAnchored(thing)) deferred.push(thing);
      else claim(thing);
    // Past the Timeline she is where she was until she leaves.
    if (index < END) hero = heroAfter(index, fresh);
    for (const thing of deferred) claim(thing);
    fightHolds = undefined;
    // A fight or a boss's defeat never removes her: she stays at her last spot, assumed.
    const anchor = hero ?? asArranged(lastHero)!;
    lastHero = anchor;
    // She is drawn beside her anchor, clear of what stands now and of the fight; she claims no spot.
    const standing = present.map(({ thing }) => spots.get(thing.key)!);
    const foe = index < END ? foeAt(index, standing) : undefined;
    const near = nearClear(
      anchor,
      foe === undefined ? standing : [...standing, foe.spot],
      true,
      beside,
    );
    const heroHere: RoomMapSpot =
      near === anchor
        ? anchor
        : Object.freeze({ x: near.x, y: near.y, precision: 'arranged' as const });
    const unique = new Map<string, LiveMapThing>();
    for (const { thing, locked } of present)
      if (!unique.has(thing.key))
        unique.set(
          thing.key,
          Object.freeze({
            item: thing.item,
            ...(thing.part === undefined ? {} : { part: Object.freeze(thing.part) }),
            spot: spots.get(thing.key)!,
            ...(locked ? { locked: true as const } : {}),
          }),
        );
    return Object.freeze({
      hero: heroHere,
      things: Object.freeze([...unique.values()]),
      ...(foe === undefined ? {} : { foe }),
    });
  };

  const moments: LiveMapMoment[] = [];
  for (let index = 0; index < reachedCount; index += 1) {
    const at = entries[index]!;
    if (at.kind === 'automaticEffect') continue;
    const key: LiveMapEntry =
      at.kind === 'boundary'
        ? { kind: 'event', key: at.boundary.key }
        : { kind: 'action', actionKey: at.action.key };
    moments.push(Object.freeze({ entry: Object.freeze(key), ...momentAt(index) }));
  }
  // She has left as the room is left: the end draws what stands, never her.
  const end = passed ? Object.freeze({ things: momentAt(END).things }) : undefined;

  return Object.freeze({
    owner: occurrence,
    ...(entrySpot === undefined ? {} : { entry: entrySpot }),
    spacing,
    moments: Object.freeze(moments),
    ...(end === undefined ? {} : { end }),
  });
}
