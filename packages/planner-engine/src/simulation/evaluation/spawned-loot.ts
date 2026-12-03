import { nextWheelsOpen } from '../../authored-project/room-actions/event-graph';
import {
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createOccurrenceAddress,
  createRoomActionAddress,
  semanticAddressKey,
  type AcquisitionEntryAddress,
  type OccurrenceAddress,
  type TraitOfferOwnerAddress,
  type RoomActionAddress,
  type SemanticAddress,
} from '../../authored-project/addresses';
import type { AcquisitionEntrySourceFamily } from '../../authored-project/acquisition/entry-source-family';
import {
  parseClockedTraitGeneratedPickupEntryKey,
  parseHeraclesBountySiteKey,
} from '../../authored-project/acquisition/pickup-producers';
import type { ProjectCommand } from '../../authored-project/commands/types';
import {
  HERMES_SHRINE_DELIVERY_SITE_KEY,
  parseHermesShrineDeliveryEntryKey,
} from '../../authored-project/hermes-shrine-delivery';
import type { AuthoredRewardState, RoomActionReference } from '../../authored-project/model';
import { createUnresolvedLevelResolutions } from '../../authored-project/traits/state';
import { roomActionKey } from '../../authored-project/room-actions/key';
import {
  ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY,
  TRAVEL_DEAL_REFILL_ENTRY_KEY,
} from '../../authored-project/shop';
import type { Catalog } from '../../catalog-schema';
import { resolveAcquisitionRole, roleStaticAcquisition } from '../../reward-kernel';
import { takenPairRole } from '../../authored-project/room-actions/pair-pick';
import type { ResolvedRewardOffer } from '../../reward-kernel/model';
import type { CanonicalAuthoredRoom } from '../materialization';
import {
  asUnplacedWhenReplaced,
  type RoomActionParticipation,
  type RoomActionRow,
  type RoomLifecycleBoundary,
  type RoomLifecycleTimelineEntry,
} from '../room-actions';
import type { ProjectEvaluationAssembly } from './evaluation-products';
import { activeRoomActionRoster, authoredRoom, roomWalk, type RoomWalk } from './evaluated-room';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  clockedTraitPickupPlacementForProjectEvaluationAssembly,
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
} from './project-evaluation-assembly';
import { timedPickupReference } from '../rewards/acquisition/artifacts';
import { isAspectSpellDropDormant } from '../traits/offers';

/**
 * When the game spawns loot on its own: on entry (an Opening or Devotion
 * reward, Fields cages and optionals), the fourth-biome Preboss delivery
 * flush, an encounter's begin (H minibosses cage their reward first), its
 * fight's end (Arachne's cocoon fight ends as the reward cocoon breaks; an O
 * phase's wheel reward at its Combat ended), its end effects at its end, or,
 * before a later wheel, as that wheel opens. Nothing spawns at Combat: a
 * Nemesis trade's or contest's result spawns as her talk row settles.
 */
export type SpawnMomentKind =
  | 'roomEntered'
  | 'deliveryFlush'
  | 'encounterBegun'
  | 'combatEnded'
  | 'encounterEnd'
  | 'wheelsOpen';

/** What spawned one item. */
export type SpawnedLootSource =
  /** One acquisition role of the room's incoming reward. */
  | { readonly kind: 'roomReward' }
  /** The drop the room's declaration forces (a Boss reward). */
  | { readonly kind: 'requiredDrop' }
  | { readonly kind: 'rewardWheel'; readonly wheelKey: string }
  /** A Fields cage or optional reward; a cage names the phase that frees it. */
  | {
      readonly kind: 'fieldsReward';
      readonly groupKey: string;
      readonly slotKey: string;
      readonly cagePhaseKey?: string;
    }
  | { readonly kind: 'generated'; readonly family: AcquisitionEntrySourceFamily };

export type SpawnedLootPlacement =
  | {
      readonly kind: 'placed';
      readonly action: RoomActionAddress;
      /** One-based position in the room's action order. */
      readonly rank: number;
    }
  /** `command` places it; absent when no placement is authorable now. */
  | { readonly kind: 'unplaced'; readonly command?: ProjectCommand };

/**
 * What an item spawns as: its reward offer; the concrete pickup where that
 * differs from the offer (one role of a reward that spawns per role, such as
 * a Trial's chosen or spurned boon, or a forfeited reward's Red Onion); or a
 * Boss's forced drop.
 */
export type SpawnedLootReward =
  | { readonly kind: 'offer'; readonly offer: ResolvedRewardOffer }
  | { readonly kind: 'pickup'; readonly gameName: string }
  | { readonly kind: 'requiredDrop'; readonly consumableKey: string };

export interface SpawnedLootItem {
  /** The reward owner the collect action acquires: a role, local reward, wheel offer or entry. */
  readonly owner: SemanticAddress;
  /** What it spawns as; absent while its reward is not chosen. */
  readonly reward?: SpawnedLootReward;
  /** The action that collects it. */
  readonly reference: RoomActionReference;
  readonly source: SpawnedLootSource;
  readonly participation: RoomActionParticipation;
  readonly placement: SpawnedLootPlacement;
  /** The key of the unlock that frees it, for loot that spawns before it can be taken. */
  readonly lockedUntil?: string;
  /**
   * The ranked row whose use destroys it: a Trial's god not taken, gone as the
   * god its room takes starts the fight (EncounterLogic.lua:1698-1716).
   */
  readonly destroyedBy?: RoomActionReference;
  /**
   * An unplaced pickup whose collection settles an outcome on its own picker
   * once placed: the Pom level its reward resolves (a Supply Chain Pom
   * Slice's target), the boon its offer gives, an Anvil of Fates result or a
   * Path of Stars screen.
   */
  readonly needsChoice?: PickupOutcomeChoice;
}

/** The outcome a pickup's collection settles on its own picker. */
export type PickupOutcomeChoice =
  'levelResolution' | 'traitOffer' | 'anvilResult' | 'hexActivation';

/**
 * The Timeline entry a moment or unlock follows: the boundary it happens at,
 * or, where the Timeline shows no boundary for it, the end of the Timeline.
 */
export type SpawnCause =
  | { readonly kind: 'event'; readonly event: RoomLifecycleBoundary }
  | { readonly kind: 'timelineEnd' };

export interface SpawnMoment {
  /** Stable within the room: the kind, plus the phase where it has one. */
  readonly key: string;
  readonly kind: SpawnMomentKind;
  /** The phase it belongs to; for `wheelsOpen`, the phase whose end effects spawn it. */
  readonly phaseKey?: string;
  /** The wheel a `wheelsOpen` moment opens with. */
  readonly wheelKey?: string;
  readonly cause: SpawnCause;
  /** In the game's spawn order. */
  readonly items: readonly SpawnedLootItem[];
}

/** The moment locked loot becomes takeable: a Fields cage's or an H miniboss's encounter end. */
export interface SpawnUnlock {
  /** The `lockedUntil` its items carry. */
  readonly key: string;
  readonly kind: 'encounterEnd';
  readonly phaseKey: string;
  readonly cause: SpawnCause;
  /** The same items as their spawn moments list, in spawn order. */
  readonly items: readonly SpawnedLootItem[];
}

/** Loot one source action spawns when it settles. */
export interface ActionSpawn {
  readonly source: RoomActionReference;
  readonly sourceAction: RoomActionAddress;
  readonly items: readonly SpawnedLootItem[];
}

export interface RoomSpawnedLoot {
  readonly owner: OccurrenceAddress;
  /** Moments that spawn something, in room chronology. */
  readonly moments: readonly SpawnMoment[];
  /** Unlocks of loot spawned before it can be taken, in room chronology. */
  readonly unlocks: readonly SpawnUnlock[];
  /** Source actions that spawn something, in roster order. */
  readonly actionSpawns: readonly ActionSpawn[];
}

function frozen<T>(value: T): T {
  return Object.freeze(value);
}

/**
 * Where a delivery's purchase sits in the run: its Shrine room's entry, then
 * the purchase's place in that room's actions. Delivery traits are equipped,
 * and so expire, in purchase order.
 */
function deliveryPurchaseOrder(
  assembly: ProjectEvaluationAssembly,
): (entryKey: string) => readonly number[] {
  const roomOrder = new Map<string, number>();
  for (const biome of assembly.evaluation.route.biomes) {
    if (!('history' in biome)) continue;
    for (const room of biome.history.rooms) {
      const key = semanticAddressKey(room.origin);
      if (!roomOrder.has(key)) roomOrder.set(key, roomOrder.size);
    }
  }
  return (entryKey) => {
    const parsed = parseHermesShrineDeliveryEntryKey(entryKey);
    if (parsed === undefined) return [Number.MAX_SAFE_INTEGER];
    const source = createOccurrenceAddress(
      createBiomeAddress(parsed.routeKey, parsed.biomeKey),
      parsed.sourceOccurrenceId,
    );
    const order =
      assembly.project.route.biomes
        .find((biome) => biome.biomeKey === parsed.biomeKey)
        ?.topology?.occurrences.find(
          (occurrence) => occurrence.occurrenceId === parsed.sourceOccurrenceId,
        )?.roomActions.order ?? [];
    const purchase = order.findIndex(
      (reference) =>
        reference.kind === 'purchaseHermesShrineOffer' &&
        reference.generationKey === parsed.generationKey,
    );
    return [
      roomOrder.get(semanticAddressKey(source)) ?? Number.MAX_SAFE_INTEGER,
      purchase < 0 ? Number.MAX_SAFE_INTEGER : purchase,
    ];
  };
}

function compareOrder(left: readonly number[], right: readonly number[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

type LevelResolutions = AuthoredRewardState['levelResolutionsByAcquisitionRole'];

/** The reward a collect row acquires, with the outcomes its authored state holds per role. */
export type CollectedReward = {
  readonly offer: ResolvedRewardOffer;
  readonly levelResolutionsByAcquisitionRole?: LevelResolutions;
  readonly traitOffersByAcquisitionRole?: AuthoredRewardState['traitOffersByAcquisitionRole'];
};

/** The reward resolves a Pom level for the role, or for any role when none is named. */
function resolvesLevel(levels: LevelResolutions, role?: string): boolean {
  return (
    levels !== undefined &&
    (role === undefined ? Object.keys(levels).length > 0 : levels[role] !== undefined)
  );
}

/** The reward a collect row acquires, as the room's settled products hold it. */
function rowReward(
  room: CanonicalAuthoredRoom,
  reference: RoomActionReference,
): CollectedReward | undefined {
  switch (reference.kind) {
    case 'interactIncomingReward':
      return room.incomingReward;
    case 'interactLocalReward':
      return [...(room.localRewards ?? []), ...(room.fieldsOptionalRewards ?? [])].find(
        (reward) => reward.groupKey === reference.groupKey && reward.slotKey === reference.slotKey,
      );
    case 'interactWheelReward':
      return room.rewardWheels
        ?.find((wheel) => wheel.wheelKey === reference.wheelKey)
        ?.offers.find((offer) => offer.picked);
    case 'interactAcquisitionEntry':
      return room.acquisitionSites[reference.siteKey]?.entries[reference.entryKey] ?? undefined;
    default:
      return undefined;
  }
}

/**
 * The outcome collecting a reward settles on its own picker, for the role or
 * for any role when none is named: its Pom level, its trait offer, or what
 * its concrete pickup opens (an Anvil of Fates result, a Path of Stars screen).
 */
export function rewardOutcome(
  catalog: Catalog,
  reward: CollectedReward | undefined,
  role?: string,
  /** The equipped aspect starts with its Hex, so Selene's Gift grants Path of Stars points. */
  spellDropDormant = false,
): PickupOutcomeChoice | undefined {
  if (reward === undefined) return undefined;
  if (resolvesLevel(reward.levelResolutionsByAcquisitionRole, role)) return 'levelResolution';
  const declaration = catalog.rewards.rewardTypes.byKey[reward.offer.rewardType];
  // A dormant Selene's Gift opens its Path screen; any authored Hex offer stays retained.
  if (
    spellDropDormant &&
    (declaration?.acquisitionRoles.values ?? []).some(
      (each) =>
        (role === undefined || each.key === role) &&
        (each.resolution.kind === 'self' || each.resolution.kind === 'fixed') &&
        resolveAcquisitionRole(catalog.rewards, reward.offer, each.key, 'roomRewardPickup')
          .acquisition.gameName === 'SpellDrop',
    )
  )
    return 'hexActivation';
  const offers = reward.traitOffersByAcquisitionRole;
  if (
    offers !== undefined &&
    (role === undefined ? Object.keys(offers).length > 0 : role in offers)
  )
    return 'traitOffer';
  for (const each of declaration?.acquisitionRoles.values ?? []) {
    if (role !== undefined && each.key !== role) continue;
    // A hidden source (Blind Box) has no identity until it is unwrapped.
    if (
      each.resolution.kind === 'payloadSource' &&
      (reward.offer.payload === undefined || !(each.resolution.field in reward.offer.payload))
    )
      continue;
    const { gameName } = roleStaticAcquisition(catalog.rewards, reward.offer, each.key);
    const acquisition = catalog.rewards.acquisitions.byKey[gameName];
    if (acquisition?.pickupEffect?.kind === 'anvilOfFates') return 'anvilResult';
    if (acquisition?.pathPointGrant !== undefined) return 'hexActivation';
  }
  return undefined;
}

/** The outcome collecting the row's authored reward settles on its own picker. */
function rowOutcome(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  reference: RoomActionReference,
  spellDropDormant: boolean,
): PickupOutcomeChoice | undefined {
  return rewardOutcome(
    catalog,
    rowReward(room, reference),
    reference.kind === 'interactIncomingReward' ? reference.acquisitionRole : undefined,
    spellDropDormant,
  );
}

/** The offer a collect row acquires; a producer pickup's fixed type before its entry is authored. */
function rowOffer(
  room: CanonicalAuthoredRoom,
  reference: RoomActionReference,
): ResolvedRewardOffer | undefined {
  return (
    rowReward(room, reference)?.offer ??
    (reference.kind === 'interactAcquisitionEntry'
      ? fixedPickupOffer(room, reference.siteKey, reference.entryKey)
      : undefined)
  );
}

/** A producer pickup whose reward type its source fixes, before its entry is authored. */
function fixedPickupOffer(
  room: CanonicalAuthoredRoom,
  siteKey: string,
  entryKey: string,
): ResolvedRewardOffer | undefined {
  const rewardType = room.pickupProducers
    ?.find((producer) => producer.siteKey === siteKey)
    ?.pickups.find((pickup) => pickup.key === entryKey)?.rewardType;
  return rewardType === undefined ? undefined : Object.freeze({ rewardType });
}

/**
 * The offer a generated pickup holds before its own is authored: the reward
 * its source copies, else the one reward type it can hold.
 */
function derivedOffer(capability: {
  readonly rewardTypes?: readonly string[];
  readonly fixedReward?: AuthoredRewardState;
}): ResolvedRewardOffer | undefined {
  if (capability.fixedReward !== undefined) return capability.fixedReward.offer;
  const rewardType = capability.rewardTypes?.length === 1 ? capability.rewardTypes[0] : undefined;
  return rewardType === undefined ? undefined : Object.freeze({ rewardType });
}

/** The authored Timeline of the room an incoming reward belongs to. */
function occurrenceOrder(
  assembly: ProjectEvaluationAssembly,
  owner: Extract<SemanticAddress, { readonly kind: 'incomingReward' }>,
): readonly RoomActionReference[] {
  const route = assembly.project.route;
  if (route.routeKey !== owner.routeKey) return [];
  return (
    route.biomes
      .find((plan) => plan.biomeKey === owner.biomeKey)
      ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === owner.occurrenceId)
      ?.roomActions.order ?? []
  );
}

const REWARD_OWNER_KINDS: ReadonlySet<string> = new Set([
  'incomingReward',
  'localReward',
  'rewardWheelOffer',
  'shopOffer',
  'infernalContractPedestal',
  'acquisitionEntry',
]);

/**
 * What an item spawns as: a forfeited reward's realized pickup, one role's
 * pickup of a reward that spawns per role, else the offer itself.
 */
function spawnedReward(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  owner: SemanticAddress,
  reference: RoomActionReference,
  offer: ResolvedRewardOffer | undefined,
): SpawnedLootReward | undefined {
  if (offer === undefined) return undefined;
  const declaration = catalog.rewards.rewardTypes.byKey[offer.rewardType];
  const roleKeys =
    owner.kind === 'acquisitionRole'
      ? [owner.acquisitionRole]
      : 'acquisitionRole' in reference && typeof reference.acquisitionRole === 'string'
        ? [reference.acquisitionRole]
        : (declaration?.acquisitionRoles.values.map((role) => role.key) ?? []);
  const rewardOwner = owner.kind === 'acquisitionRole' ? owner.owner : owner;
  if (REWARD_OWNER_KINDS.has(rewardOwner.kind))
    for (const roleKey of roleKeys) {
      const realized = acquisitionConversionCandidateForProjectEvaluationAssembly(
        assembly,
        createAcquisitionRoleAddress(rewardOwner as TraitOfferOwnerAddress, roleKey),
      )?.realizedAcquisition;
      if (realized !== undefined)
        return Object.freeze({ kind: 'pickup' as const, gameName: realized.acquisition.gameName });
    }
  const role =
    declaration !== undefined && declaration.acquisitionRoles.values.length > 1
      ? declaration.acquisitionRoles.byKey[roleKeys[0] ?? '']
      : undefined;
  if (role?.resolution.kind === 'payloadSource') {
    const gameName = (offer.payload as Readonly<Record<string, unknown>> | undefined)?.[
      role.resolution.field
    ];
    if (typeof gameName === 'string') return Object.freeze({ kind: 'pickup' as const, gameName });
  }
  // A Trial's god: its own, or for the god that remains, the one its room does not take.
  if (role?.resolution.kind === 'pairMember' || role?.resolution.kind === 'pairRemainder') {
    const taken =
      rewardOwner.kind === 'incomingReward'
        ? takenPairRole(catalog, offer, occurrenceOrder(assembly, rewardOwner))
        : undefined;
    if (role.resolution.kind === 'pairMember' || taken !== undefined)
      return Object.freeze({
        kind: 'pickup' as const,
        gameName: resolveAcquisitionRole(
          catalog.rewards,
          offer,
          role.key,
          'roomRewardPickup',
          taken,
        ).acquisition.gameName,
      });
  }
  return Object.freeze({ kind: 'offer' as const, offer });
}

/**
 * The collect action for an unranked active row: a required row's canonical
 * insertion, otherwise its latest legal one.
 */
function insertion(
  room: CanonicalAuthoredRoom,
  row: RoomActionRow,
  action: RoomActionAddress,
): ProjectCommand | undefined {
  const inserts = room.roomActionRoster.proposals.filter(
    (candidate) =>
      candidate.kind === 'insert' &&
      candidate.structurallyAuthorable &&
      roomActionKey(candidate.reference) === row.key,
  );
  // A required row without a canonical insertion keeps its latest legal one.
  const proposal =
    (row.participation === 'required'
      ? inserts.find((candidate) => candidate.canonical === true)
      : undefined) ?? inserts.at(-1);
  return proposal?.toIndex === undefined
    ? undefined
    : frozen({
        kind: 'InsertRoomAction',
        action,
        reference: proposal.reference,
        index: proposal.toIndex,
      });
}

/**
 * The boundary at which a moment's loot spawns: its own, an encounter's end
 * standing at Boss defeated where the Timeline shows no end, a Wheels open
 * moment at the opening of the wheel it carries; undefined where the
 * Timeline shows none of them.
 */
function spawnMomentBoundaryIndex(
  entries: readonly RoomLifecycleTimelineEntry[],
  kind: SpawnMomentKind,
  phaseKey: string | undefined,
  wheelKey?: string,
): number | undefined {
  const boundary = (matches: (boundary: RoomLifecycleBoundary) => boolean): number | undefined => {
    const index = entries.findIndex(
      (entry) => entry.kind === 'boundary' && matches(entry.boundary),
    );
    return index >= 0 ? index : undefined;
  };
  const ofPhase = (boundaryKind: RoomLifecycleBoundary['kind']) =>
    boundary(
      (point) => point.kind === boundaryKind && 'phaseKey' in point && point.phaseKey === phaseKey,
    );
  switch (kind) {
    case 'roomEntered':
    case 'deliveryFlush':
      return boundary((point) => point.kind === 'roomEntered');
    case 'encounterBegun':
      return phaseKey === undefined
        ? boundary((point) => point.kind === 'roomEntered')
        : ofPhase('encounterBegun');
    case 'combatEnded':
      return phaseKey === undefined
        ? undefined
        : (ofPhase('combatEnded') ?? ofPhase('encounterEnd') ?? ofPhase('bossDefeated'));
    case 'encounterEnd':
      return phaseKey === undefined
        ? undefined
        : (ofPhase('encounterEnd') ?? ofPhase('bossDefeated'));
    case 'wheelsOpen':
      return boundary((point) => point.kind === 'wheelsOpen' && point.wheelKey === wheelKey);
  }
}

/**
 * The Timeline entry at which a moment's loot spawns: its boundary, or the
 * room's last entry where the Timeline shows none.
 */
export function spawnMomentEntryIndex(
  entries: readonly RoomLifecycleTimelineEntry[],
  kind: SpawnMomentKind,
  phaseKey: string | undefined,
  wheelKey?: string,
): number {
  return spawnMomentBoundaryIndex(entries, kind, phaseKey, wheelKey) ?? entries.length - 1;
}

/**
 * A moment's cause where its boundary spawns it: that boundary's event, or
 * the Timeline's end where the Timeline shows no such boundary.
 */
export function spawnMomentBoundaryCause(
  entries: readonly RoomLifecycleTimelineEntry[],
  kind: SpawnMomentKind,
  phaseKey: string | undefined,
  wheelKey?: string,
): SpawnCause {
  const index = spawnMomentBoundaryIndex(entries, kind, phaseKey, wheelKey);
  const entry = index === undefined ? undefined : entries[index];
  return entry?.kind === 'boundary'
    ? frozen({ kind: 'event', event: entry.boundary })
    : frozen({ kind: 'timelineEnd' });
}

/**
 * The loot the game spawns in one entered room, grouped by the
 * moment it appears or the action whose settlement spawns it. Items are what
 * spawned, from the active action domain and the reached due contacts, placed
 * or not; undefined for a room the evaluated biome does not enter. Only what
 * the walk produced is published: a moment's items once the walk reaches its
 * Timeline boundary, all together even while it blocks there (how each item
 * resolves is its own row's question), an outcome's once that outcome has
 * settled, since it decides what spawns, and an action's spawn once the walk
 * settled that action. Nothing past the room's stop and nothing from a source
 * action still unresolved at it is listed.
 */
export function spawnedLootForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  occurrence: OccurrenceAddress,
): RoomSpawnedLoot | undefined {
  const room = authoredRoom(assembly, occurrence);
  if (room === undefined || !room.entered) return undefined;
  const biome = createBiomeAddress(occurrence.routeKey, occurrence.biomeKey);
  const spellDropDormant = isAspectSpellDropDormant(
    catalog,
    assembly.project.route.loadout.aspectKey,
  );
  const roster = activeRoomActionRoster(assembly, occurrence, room);
  const structure = roster.eventGraph;
  const actionAddress = (reference: RoomActionReference) =>
    createRoomActionAddress(biome, occurrence.occurrenceId, roomActionKey(reference));
  const liveRows = roster.rows.filter((row) => !row.stale).map(asUnplacedWhenReplaced);
  const rowByKey = new Map(liveRows.map((row) => [row.key, row]));

  /** A generated pickup row's derived offer, as the walk reached its entry. */
  const rowDerivedOffer = (reference: RoomActionReference): ResolvedRewardOffer | undefined => {
    if (reference.kind !== 'interactAcquisitionEntry') return undefined;
    const capability = derivedAcquisitionEntriesForProjectEvaluationAssembly(
      assembly,
      createAcquisitionSiteAddress(room.origin, reference.siteKey),
    ).find((entry) => entry.address.entryKey === reference.entryKey);
    return capability === undefined ? undefined : derivedOffer(capability);
  };
  /** The ranked pickup of a row's choice placed first, when it is another row: the one taken. */
  const takenSibling = (row: RoomActionRow): RoomActionReference | undefined => {
    if (row.choiceGroup === undefined) return undefined;
    const taken = liveRows
      .filter((candidate) => candidate.choiceGroup === row.choiceGroup && candidate.rank !== null)
      .reduce<RoomActionRow | undefined>(
        (first, candidate) =>
          first === undefined || candidate.rank! < first.rank! ? candidate : first,
        undefined,
      );
    return taken === undefined || taken.key === row.key ? undefined : taken.reference;
  };
  const fromRow = (
    row: RoomActionRow,
    source: SpawnedLootSource,
    lockedUntil?: string,
  ): SpawnedLootItem => {
    const action = actionAddress(row.reference);
    const command = row.rank === null ? insertion(room, row, action) : undefined;
    const needsChoice =
      row.rank === null ? rowOutcome(catalog, room, row.reference, spellDropDormant) : undefined;
    const reward =
      row.reference.kind === 'collectRequiredReward'
        ? room.requiredReward === undefined
          ? undefined
          : frozen({
              kind: 'requiredDrop' as const,
              consumableKey: room.requiredReward.consumableKey,
            })
        : spawnedReward(
            catalog,
            assembly,
            row.owner,
            row.reference,
            rowOffer(room, row.reference) ?? rowDerivedOffer(row.reference),
          );
    const destroyedBy = takenSibling(row);
    return frozen({
      owner: row.owner,
      ...(reward === undefined ? {} : { reward }),
      reference: row.reference,
      source: frozen(source),
      participation: row.participation,
      ...(destroyedBy === undefined ? {} : { destroyedBy }),
      placement:
        row.rank !== null
          ? frozen({ kind: 'placed' as const, action, rank: row.rank })
          : frozen({
              kind: 'unplaced' as const,
              ...(command === undefined ? {} : { command }),
            }),
      ...(lockedUntil === undefined ? {} : { lockedUntil }),
      ...(needsChoice === undefined ? {} : { needsChoice }),
    });
  };
  /**
   * The outcome placing a derived pickup settles: its authored reward's, a
   * fixed one's, else the Pom level a reward of its single type resolves.
   */
  const derivedOutcome = (
    entry: AcquisitionEntryAddress,
    capability: {
      readonly rewardTypes?: readonly string[];
      readonly fixedReward?: AuthoredRewardState;
      readonly producerLifecycleKey?: string;
    },
  ): PickupOutcomeChoice | undefined => {
    const authored = room.acquisitionSites[entry.site.pointKey]?.entries[entry.entryKey];
    if (authored !== undefined && authored !== null)
      return rewardOutcome(catalog, authored, undefined, spellDropDormant);
    if (capability.fixedReward !== undefined)
      return rewardOutcome(catalog, capability.fixedReward, undefined, spellDropDormant);
    const rewardType = capability.rewardTypes?.length === 1 ? capability.rewardTypes[0] : undefined;
    return rewardType !== undefined &&
      capability.producerLifecycleKey !== undefined &&
      createUnresolvedLevelResolutions(
        catalog,
        { rewardType },
        { kind: 'producerLifecycle', key: capability.producerLifecycleKey },
        occurrence.routeKey,
      ) !== undefined
      ? 'levelResolution'
      : undefined;
  };
  /** A derived pickup joins its ranked row only for placement. */
  const fromDerived = (
    entry: AcquisitionEntryAddress,
    reference: RoomActionReference,
    family: AcquisitionEntrySourceFamily,
    participation: RoomActionParticipation,
    command: ProjectCommand | undefined,
    capability: Parameters<typeof derivedOutcome>[1],
  ): SpawnedLootItem => {
    const placed = liveRows.find(
      (row) =>
        row.rank !== null &&
        row.reference.kind === 'interactAcquisitionEntry' &&
        row.reference.siteKey === entry.site.pointKey &&
        row.reference.entryKey === entry.entryKey,
    );
    const authored = room.acquisitionSites[entry.site.pointKey]?.entries[entry.entryKey];
    const reward = spawnedReward(
      catalog,
      assembly,
      entry,
      reference,
      authored?.offer ?? derivedOffer(capability),
    );
    return frozen({
      owner: entry,
      ...(reward === undefined ? {} : { reward }),
      reference: placed?.reference ?? reference,
      source: frozen({ kind: 'generated' as const, family }),
      participation: placed?.participation ?? participation,
      placement:
        placed?.rank !== undefined && placed.rank !== null
          ? frozen({
              kind: 'placed' as const,
              action: actionAddress(placed.reference),
              rank: placed.rank,
            })
          : frozen({
              kind: 'unplaced' as const,
              ...(command === undefined ? {} : { command }),
            }),
      ...(() => {
        if (placed?.rank !== undefined && placed.rank !== null) return {};
        const needsChoice = derivedOutcome(entry, capability);
        return needsChoice === undefined ? {} : { needsChoice };
      })(),
    });
  };

  const phaseKeys = structure.phases.map((phase) => phase.phaseKey);
  const lastPhaseKey = phaseKeys.at(-1);
  const phaseDefinition = (phaseKey: string) => {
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
  const startSpawnPhase = phaseKeys.find(
    (phaseKey) => phaseDefinition(phaseKey)?.createsIncomingRewardAtStart === true,
  );

  const walk = roomWalk(assembly, occurrence);
  const entries = room.roomLifecycleTimeline.entries;
  type EntryState = ReturnType<RoomWalk['entry']>;
  /** An action the walk never ranks never runs, so it settles nothing. */
  const actionSettled = (reference: RoomActionReference): boolean => {
    const key = roomActionKey(reference);
    const index = entries.findIndex((entry) => entry.kind === 'action' && entry.action.key === key);
    return index >= 0 && walk.entry(index) === 'settled';
  };
  const encounterEndState = (phaseKey: string): EntryState =>
    walk.entry(spawnMomentEntryIndex(entries, 'encounterEnd', phaseKey));
  /** The wheel that opens right after this phase's end, when one does. */
  const nextWheelKey = (phaseKey: string): string | undefined =>
    nextWheelsOpen(structure, phaseKey)?.wheelKey;
  const momentState = (kind: SpawnMomentKind, phaseKey: string | undefined): EntryState => {
    switch (kind) {
      case 'roomEntered':
      case 'deliveryFlush':
      case 'encounterBegun':
      case 'combatEnded':
      case 'encounterEnd':
        return walk.entry(spawnMomentEntryIndex(entries, kind, phaseKey));
      // What a phase's end effects spawn appears with the next wheel's roll.
      case 'wheelsOpen': {
        const wheelKey = phaseKey === undefined ? undefined : nextWheelKey(phaseKey);
        return wheelKey === undefined
          ? 'unreached'
          : walk.entry(spawnMomentEntryIndex(entries, kind, phaseKey, wheelKey));
      }
    }
  };
  const momentCause = (
    kind: SpawnMomentKind,
    phaseKey: string | undefined,
    wheelKey: string | undefined,
  ): SpawnCause => spawnMomentBoundaryCause(entries, kind, phaseKey, wheelKey);
  /** Everything a moment spawns spawns together once the walk reaches it. */
  const reached = (state: EntryState): boolean => state !== 'unreached';

  const moments = new Map<
    string,
    { kind: SpawnMomentKind; phaseKey?: string; wheelKey?: string }
  >();
  const momentItems = new Map<string, SpawnedLootItem[]>();
  const momentKey = (kind: SpawnMomentKind, phaseKey?: string) =>
    phaseKey === undefined ? kind : `${kind}:${phaseKey}`;
  const add = (kind: SpawnMomentKind, phaseKey: string | undefined, item: SpawnedLootItem) => {
    if (!reached(momentState(kind, phaseKey))) return;
    const key = momentKey(kind, phaseKey);
    const wheelKey =
      kind === 'wheelsOpen' && phaseKey !== undefined ? nextWheelKey(phaseKey) : undefined;
    if (!moments.has(key))
      moments.set(
        key,
        phaseKey === undefined
          ? { kind }
          : wheelKey === undefined
            ? { kind, phaseKey }
            : { kind, phaseKey, wheelKey },
      );
    const items = momentItems.get(key) ?? [];
    items.push(item);
    momentItems.set(key, items);
  };
  /**
   * What a phase's end effects spawn appears at its end, or with a later
   * wheel's roll, which the native setup opens right after them.
   */
  const endEffectsMoment = (phaseKey: string): SpawnMomentKind =>
    nextWheelKey(phaseKey) !== undefined ? 'wheelsOpen' : 'encounterEnd';
  /** What a fight spawns as it is over appears at its Combat ended, or its end. */
  const combatMoment = (phaseKey: string): SpawnMomentKind =>
    structure.events.some((event) => event.kind === 'combatEnded' && event.phaseKey === phaseKey)
      ? 'combatEnded'
      : 'encounterEnd';

  const unlockKey = (phaseKey: string) => momentKey('encounterEnd', phaseKey);

  // Fields cage and optional rewards spawn together on entry, in the game's order
  // (`SpawnRewardCages`): each cage by slot, then each optional reward by slot.
  // Optional slot `optionalN` holds the Nth optional reward the room rolled.
  const declaration = catalog.rooms.byKey[room.gameName];
  const fieldsSlots = [
    ...(declaration?.localChildren ?? []).flatMap((child) =>
      child.kind === 'boundedRewardSlots' && child.offerRewardCapability === 'fieldsCages'
        ? child.slotKeys.map((slotKey) => `${child.key} ${slotKey}`)
        : [],
    ),
    ...(declaration?.fieldsOptionalRewards?.slotKeys ?? []).map(
      (slotKey) => `${declaration!.fieldsOptionalRewards!.key} ${slotKey}`,
    ),
  ];
  const fieldsRewards: { readonly slot: number; readonly item: SpawnedLootItem }[] = [];

  // Rewards, which each moment spawns before its other loot.
  for (const row of liveRows) {
    const reference = row.reference;
    switch (reference.kind) {
      case 'interactIncomingReward': {
        const roomReward = { kind: 'roomReward' } as const;
        // Roles before combat (an Opening reward, Devotion's choice) are there on entry.
        if (row.contact.kind === 'beforeCombat')
          add('roomEntered', undefined, fromRow(row, roomReward));
        else if (startSpawnPhase !== undefined)
          // An H miniboss cages its reward until the encounter ends.
          add(
            'encounterBegun',
            startSpawnPhase,
            fromRow(row, roomReward, unlockKey(startSpawnPhase)),
          );
        else if (lastPhaseKey !== undefined)
          add(combatMoment(lastPhaseKey), lastPhaseKey, fromRow(row, roomReward));
        else add('roomEntered', undefined, fromRow(row, roomReward));
        break;
      }
      case 'collectRequiredReward':
        add(
          lastPhaseKey === undefined ? 'roomEntered' : combatMoment(lastPhaseKey),
          lastPhaseKey,
          fromRow(row, { kind: 'requiredDrop' }),
        );
        break;
      case 'interactWheelReward': {
        const phaseKey = structure.phases.find(
          (phase) => phase.rewardWheelKey === reference.wheelKey,
        )?.phaseKey;
        if (phaseKey !== undefined)
          add(
            combatMoment(phaseKey),
            phaseKey,
            fromRow(row, { kind: 'rewardWheel', wheelKey: reference.wheelKey }),
          );
        break;
      }
      case 'interactLocalReward': {
        const cagePhaseKey =
          row.contact.kind === 'fields' && row.bounds.spawn.kind === 'encounterEnd'
            ? row.bounds.spawn.phaseKey
            : undefined;
        fieldsRewards.push({
          slot: fieldsSlots.indexOf(`${reference.groupKey} ${reference.slotKey}`),
          item: fromRow(
            row,
            {
              kind: 'fieldsReward',
              groupKey: reference.groupKey,
              slotKey: reference.slotKey,
              ...(cagePhaseKey === undefined ? {} : { cagePhaseKey }),
            },
            // A cage holds its reward until its encounter ends.
            cagePhaseKey === undefined ? undefined : unlockKey(cagePhaseKey),
          ),
        });
        break;
      }
      default:
        break;
    }
  }
  for (const { item } of fieldsRewards.sort((left, right) => left.slot - right.slot))
    add('roomEntered', undefined, item);

  // Due deliveries spawn as their delivery traits expire, in trait (purchase) order.
  const owner = room.origin;
  const deliverySite = createAcquisitionSiteAddress(owner, HERMES_SHRINE_DELIVERY_SITE_KEY);
  const purchaseOrder = deliveryPurchaseOrder(assembly);
  const deliveries = derivedAcquisitionEntriesForProjectEvaluationAssembly(assembly, deliverySite)
    .filter((entry) => entry.kind === 'hermesShrineDelivery')
    .map((entry) => ({ entry, order: purchaseOrder(entry.address.entryKey) }))
    .sort((left, right) => compareOrder(left.order, right.order))
    .map(({ entry }) => entry);
  for (const entry of deliveries) {
    const reference = timedPickupReference(entry.address);
    const item = fromDerived(
      entry.address,
      reference,
      entry.sourceFamily ?? frozen({ kind: 'hermesShrineDelivery' as const }),
      // A due delivery is the required obligation edit settlement places.
      'required',
      frozen({ kind: 'PlaceHermesShrineDelivery', entry: entry.address }),
      entry,
    );
    if (entry.encounterPhaseKey === undefined) add('deliveryFlush', undefined, item);
    else add(endEffectsMoment(entry.encounterPhaseKey), entry.encounterPhaseKey, item);
  }

  // Matured clock drops follow the deliveries (`CheckChamberTraits`).
  const exitSite = createAcquisitionSiteAddress(owner, 'roomExit');
  const exitEntries = derivedAcquisitionEntriesForProjectEvaluationAssembly(assembly, exitSite);
  for (const entry of exitEntries) {
    if (
      entry.kind !== 'clockedTraitPickup' ||
      entry.encounterPhaseKey === undefined ||
      entry.sourceFamily === undefined
    )
      continue;
    const reference = timedPickupReference(entry.address);
    add(
      endEffectsMoment(entry.encounterPhaseKey),
      entry.encounterPhaseKey,
      fromDerived(
        entry.address,
        reference,
        entry.sourceFamily,
        entry.participation ?? 'optional',
        clockedTraitPickupPlacementForProjectEvaluationAssembly(assembly, entry.address),
        entry,
      ),
    );
  }

  // Generated pickups an encounter's end or a source action spawns.
  const actionSpawns = new Map<string, { source: RoomActionReference; items: SpawnedLootItem[] }>();
  const addActionSpawn = (source: RoomActionReference, item: SpawnedLootItem) => {
    if (!actionSettled(source)) return;
    const key = roomActionKey(source);
    const spawn = actionSpawns.get(key) ?? { source, items: [] };
    spawn.items.push(item);
    actionSpawns.set(key, spawn);
  };
  for (const row of liveRows) {
    const reference = row.reference;
    const family = row.sourceFamily;
    if (reference.kind !== 'interactAcquisitionEntry' || family === undefined) continue;
    if (parseClockedTraitGeneratedPickupEntryKey(reference.entryKey) !== undefined) continue;
    switch (family.kind) {
      case 'heraclesBounty': {
        // His post-combat walk drops it after what his fight's end spawns.
        const phaseKey = parseHeraclesBountySiteKey(reference.siteKey);
        if (phaseKey !== undefined)
          add(combatMoment(phaseKey), phaseKey, fromRow(row, { kind: 'generated', family }));
        break;
      }
      // The Artificer's replacement spawns as its source converts; Sea Star's copy as its source is collected.
      case 'trait':
      case 'nemesisEvent':
      case 'erisGift':
      case 'challengeSwitch':
      case 'echo':
      case 'artificer':
      case 'seaStar': {
        if (family.kind === 'echo' && family.effect !== 'lastReward') break;
        const source = row.dependencies.find((dependency) => dependency.authoringOnly !== true);
        if (source === undefined || !rowByKey.has(roomActionKey(source.action))) break;
        // A Nemesis trade's or contest's result is decided as her talk row settles.
        addActionSpawn(source.action, fromRow(row, { kind: 'generated', family }));
        break;
      }
      case 'hermesShrineDelivery': {
        // A rushed item spawns in its Shrine's own room as the rush settles.
        const delivery = parseHermesShrineDeliveryEntryKey(reference.entryKey);
        if (
          delivery === undefined ||
          delivery.routeKey !== occurrence.routeKey ||
          delivery.biomeKey !== occurrence.biomeKey ||
          delivery.sourceOccurrenceId !== occurrence.occurrenceId
        )
          break;
        const rush = row.dependencies.find(
          (dependency) => dependency.action.kind === 'rushHermesShrineOffer',
        );
        if (rush !== undefined && rowByKey.has(roomActionKey(rush.action)))
          addActionSpawn(rush.action, fromRow(row, { kind: 'generated', family }));
        break;
      }
      // A Travel Deal refill is a purchase, not spawned loot.
      case 'shopTravelDealRefill':
        break;
    }
  }
  // Gold Gold Gold's duplicate spawns with its World Shop purchase.
  for (const entry of exitEntries) {
    if (
      entry.kind !== 'echoDoubleShopReward' ||
      entry.address.entryKey !== ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY ||
      entry.sourceOfferKey === undefined
    )
      continue;
    const source: RoomActionReference =
      entry.sourceOfferKey === TRAVEL_DEAL_REFILL_ENTRY_KEY
        ? frozen({
            kind: 'interactAcquisitionEntry',
            siteKey: 'roomExit',
            entryKey: TRAVEL_DEAL_REFILL_ENTRY_KEY,
          })
        : frozen({ kind: 'interactShopOffer', offerKey: entry.sourceOfferKey });
    addActionSpawn(
      source,
      fromDerived(
        entry.address,
        frozen({
          kind: 'interactAcquisitionEntry' as const,
          siteKey: 'roomExit',
          entryKey: ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY,
        }),
        entry.sourceFamily ?? frozen({ kind: 'echo' as const, effect: 'doubleShop' as const }),
        entry.participation ?? 'optional',
        frozen({
          kind: 'PlaceEchoGoldPickup',
          entry: entry.address,
          sourceOfferKey: entry.sourceOfferKey,
        }),
        entry,
      ),
    );
  }

  const chronology: string[] = [momentKey('roomEntered'), momentKey('deliveryFlush')];
  for (const phaseKey of phaseKeys)
    chronology.push(
      momentKey('encounterBegun', phaseKey),
      momentKey('combatEnded', phaseKey),
      momentKey('encounterEnd', phaseKey),
      momentKey('wheelsOpen', phaseKey),
    );
  const unknown = [...moments.keys()].filter((key) => !chronology.includes(key));
  const spawnOrder = [...chronology, ...unknown].flatMap((key) => momentItems.get(key) ?? []);
  const unlocks = phaseKeys.flatMap((phaseKey) => {
    if (!reached(encounterEndState(phaseKey))) return [];
    const key = unlockKey(phaseKey);
    const items = spawnOrder.filter((item) => item.lockedUntil === key);
    return items.length === 0
      ? []
      : [
          frozen({
            key,
            kind: 'encounterEnd' as const,
            phaseKey,
            cause: momentCause('encounterEnd', phaseKey, undefined),
            items: frozen(items),
          }),
        ];
  });
  const rosterOrder = new Map(roster.rows.map((row, index) => [row.key, index]));
  return frozen({
    owner,
    moments: frozen(
      [...chronology, ...unknown].flatMap((key) => {
        const moment = moments.get(key);
        if (moment === undefined) return [];
        return [
          frozen({
            key,
            ...moment,
            cause: momentCause(moment.kind, moment.phaseKey, moment.wheelKey),
            items: frozen(momentItems.get(key) ?? []),
          }),
        ];
      }),
    ),
    unlocks: frozen(unlocks),
    actionSpawns: frozen(
      [...actionSpawns.values()]
        .sort(
          (left, right) =>
            (rosterOrder.get(roomActionKey(left.source)) ?? Number.MAX_SAFE_INTEGER) -
            (rosterOrder.get(roomActionKey(right.source)) ?? Number.MAX_SAFE_INTEGER),
        )
        .map((spawn) =>
          frozen({
            source: spawn.source,
            sourceAction: actionAddress(spawn.source),
            items: frozen(spawn.items),
          }),
        ),
    ),
  });
}
