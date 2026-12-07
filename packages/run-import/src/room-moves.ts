import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createRewardWheelAddress,
  createRoomActionAddress,
  createRoomFeatureAddress,
  createShopOfferAddress,
  INITIAL_ROLL_KEY,
  isTraitGeneratedPickupSiteKey,
  parseStygianWellGenerationKey,
  purgingPoolRerolls,
  resolveRerollTarget,
  roomActionKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  seaStarDuplicateSiteKey,
  semanticAddressKey,
  stygianWellGenerationItemKey,
  stygianWellPurchasedGenerationKeys,
  stygianWellRerolls,
  type AcquisitionRoleAddress,
  type LocalRewardAddress,
  type OccurrenceAddress,
  type OccurrenceId,
  type ProjectCommand,
  type RerollPressTarget,
  type RerollSurface,
  type RewardWheelOfferAddress,
  type RoomActionAddress,
  type RoomActionReference,
  type RoomOccurrence,
  type SemanticAddress,
  type TargetAddress,
  TRAVEL_DEAL_REFILL_ENTRY_KEY,
} from '@run-planner/engine/authored-project';
import {
  offerGod,
  pickupUseName,
  sameRewardOffer,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import {
  liveRoomForProjectEvaluationAssembly,
  findingsAddedSince,
  liveVerbsAtPositionForProjectEvaluationAssembly,
  nextRequiredPlacement,
  purgingPoolCandidateForProjectEvaluationAssembly,
  rerollPressForProjectEvaluationAssembly,
  rerollSurfaceForProjectEvaluationAssembly,
  roomObjectInteractionsForProjectEvaluationAssembly,
  stygianWellCandidateForProjectEvaluationAssembly,
  type CountedRewardDomainQuery,
  type LivePickup,
  type LiveRoom,
  type LiveVerb,
  type SemanticFinding,
} from '@run-planner/engine/simulation';
import { introducesNothing } from './acceptance';
import {
  shrinePendingMarker,
  skeletonGaps,
  stampInversions,
  type AppendedAction,
} from './action-order';
import { areaOfFinding, isQuestionFinding } from './areas';
import {
  poolRecord,
  recordedPedestalTaken,
  recordedPurchases,
  recordedRefillSource,
  recordedWellOpening,
  travelDealRefillValues,
  unknownShopSlots,
  wellPurchaseKey,
  wellTwistResults,
} from './commerce';
import { entrySnapshot } from './conformance';
import { hostsObject, recordedObjectUses, unplacedCopyReason } from './features';
import { recordedCageOffers, recordedCageOpening } from './fields';
import { lockedDoorChoices, lockedDoorsEntry, lockedDoorsPin } from './locked-doors';
import {
  challengeSwitchChoices,
  challengeSwitchEntry,
  type SwitchCandidate,
} from './challenge-switches';
import { twinsEntry, undecidedTwins } from './topology';
import type { RunImportContext } from './import';
import { authoredOccurrence, occurrenceIdOf } from './occurrences';
import { candidateAnswers } from './open-questions';
import type { RunImportArea, RunImportReportEntry } from './report';
import type { RoomView } from './room-view';
import { stateFingerprint } from './room-search';
import { collectedSources, isChallengeSwitch, pickupUseNameOf } from './room-uses';
import { recordedFeatureRerolls, replaceOwnerReward } from './rerolls';
import {
  bracketDraws,
  poolSpends,
  savedLosses,
  withinSavedLosses,
  type Replaced,
} from './store-brackets';
import { wheelReadings } from './wheels';

/*
 * The room search: every record room is composed by searching the engine's
 * live moves from the state the walk entered it with. A move is one live verb
 * at the walk's frontier, its commands settled as one edit; the room's own
 * questions are answered by the walk's answerers, and a reward value the
 * record leaves unknown takes each value of the engine's domain. The record's
 * facts prune the moves. A sequence ends once the walk passes the room, and
 * the room's next entry save accepts it. Repeated states are dropped by state.
 */

/**
 * Nodes one room search pass expands at most, unless the caller's budget says
 * otherwise. The largest measured capture room took about 260 nodes; at the
 * measured settlement cost of 130 to 280 ms a node, a pass stopped here ends in
 * about one minute. The pass keeping repeated states, which expands orders and
 * grows with the factorial of a room's moves, takes the same budget. A room
 * that reaches it is reported, and the walk goes on.
 */
export const ROOM_MOVES_LIMIT = 300;

/** Questions one settlement answers at most before it stops; each is answered once. */
const SETTLE_LIMIT = 64;

/** Placements a frontier move performs rather than a question's answer. */
const PLACEMENT_REQUIRED: ReadonlySet<string> = new Set([
  'roomActionPlacementRequired',
  'hermesShrineDeliveryPlacementRequired',
  'echoGoldPickupPlacementRequired',
]);

/** Generated pickups another record reading takes: a selected trait's drops and a challenge switch's claims. */
const KEPT_PICKUP_FAMILIES: ReadonlySet<string> = new Set(['trait', 'challengeSwitch']);

/**
 * Objects whose optional verbs the search takes: purchases, a Ship wheel's
 * choice, a cage's unlock, a fountain's and a keepsake rack's use. A Well's
 * and a Pool's verbs are taken as the record spends them (`storeFeatureMoves`).
 */
const SEARCHED_OBJECTS: ReadonlySet<string> = new Set([
  'worldShop',
  'hermesShrine',
  'rewardWheel',
  'fieldsCage',
  'fountain',
  'keepsakeRack',
  'contractPedestal',
]);

/**
 * Verbs the search never takes as a row's own: a placed press, as a switch's
 * use is another reading's. A new door, cage or wheel press is the search's
 * through its picker.
 */
const KEPT_VERBS: ReadonlySet<string> = new Set(['reroll']);

/** The acquisition site of a challenge switch's claim pickups. */
const CHALLENGE_SWITCH_SITE = 'challengeSwitch';

/** The objects whose use the record counts, by their room action. */
const USED_OBJECTS = { fountain: 'useFountain', keepsakeRack: 'interactKeepsakeRack' } as const;

/** A record count a sequence does otherwise: its report area and by how many. */
interface Uncounted {
  readonly area: RunImportArea;
  readonly count: number;
  /** Sea Star copies the sequence did not make, which the room reports on its own. */
  readonly copies?: true;
  /** Presses the sequence made otherwise than the record counts, which the room reports on its own. */
  readonly presses?: true;
}

/** The decision a value the record does not name answers, by its report area and owner. */
interface Unread {
  readonly area: RunImportArea;
  readonly address: SemanticAddress;
}

/** What a sequence's applied step records beside its commands. */
type StepMarks = Omit<Extract<Step, { readonly op: 'apply' }>, 'op' | 'label' | 'commands'>;

/** One step of a sequence; the chosen sequence is authored by replaying its steps. */
type Step =
  | {
      readonly op: 'apply';
      readonly label: string;
      readonly commands: readonly ProjectCommand[];
      /** A value the record does not name, and the decision it answers. */
      readonly unread?: Unread;
      /** A value only the next entry save confirms. */
      readonly guess?: Unread;
      /** A value the record does not name that no engine option replaces: it keeps its draw. */
      readonly drawn?: Unread;
      /** The Travel Deal refill value a bought refill takes, which other fits may differ on. */
      readonly refill?: RefillValue;
      /** The record fact the step pins, a choice only the next entry save makes. */
      readonly pin?: Pin;
      /** An untaken door's cage reward, whose slot and draw no save shows. */
      readonly cage?: UntakenCage;
    }
  | { readonly op: 'answer' }
  | { readonly op: 'sweep' };

/**
 * A choice the record leaves to the next entry save that another record
 * reading authors once pinned: the door set a lock host's fights opened, the
 * twin door the room was left through, or how a pressed switch's room went.
 */
type Pin =
  | { readonly kind: 'lockedDoors'; readonly key: string; readonly exitKeys: readonly string[] }
  | {
      readonly kind: 'twin';
      readonly key: string;
      readonly door: number;
      readonly target: TargetAddress;
    }
  | {
      readonly kind: 'challengeSwitch';
      readonly key: string;
      readonly candidate: SwitchCandidate;
    };

/** A cage of a door the room offered and the walk never took, as one branch drew it. */
interface UntakenCage {
  readonly occurrenceId: string;
  /** The door's recorded cage rewards name the type: only its slot and a boon's god are unread. */
  readonly recorded: boolean;
  readonly command: Extract<ProjectCommand, { readonly kind: 'ReplaceLocalReward' }>;
}

/** What a sequence did that the record counts. */
interface Tally {
  readonly transforms: number;
  readonly goldifies: number;
  /** Purchases and rushes, by the record key of their stock item. */
  readonly bought: Readonly<Record<string, number>>;
  readonly rushed: Readonly<Record<string, number>>;
  /** Draws the record leaves unknown: unpicked wheel offers and Artificer replacements. */
  readonly draws: readonly Replaced[];
  /** Whether the room's Travel Deal refill was bought, decided once a purchase stocks it. */
  readonly refill?: RefillDecision;
  /**
   * Untaken doors' cage rewards the path drew, by door and value: no save shows
   * a cage's slot, so another slot order of the same draws is the same state.
   */
  readonly cages: readonly string[];
  /** Pickups Sea Star copied. */
  readonly copies: number;
  /** Door, cage and wheel presses. */
  readonly presses: number;
  /** Each bought Fateful Twist's result, decided once bought: null where the record names none. */
  readonly twists: Readonly<Record<string, string | null>>;
  /** The record's Pool list is pinned on its last reroll. */
  readonly poolPinned?: true;
}

/**
 * A stocked Travel Deal refill's decision: bought, or left in the Shop. The
 * objects its domain may be are the uses only it can explain once the room's
 * other pickups are counted.
 */
interface RefillDecision {
  readonly bought: boolean;
  readonly names: readonly string[];
}

/** The command a bought Travel Deal refill's value is authored by. */
type RefillValue = Extract<ProjectCommand, { readonly kind: 'ReplaceShopOfferOption' }>;

/** The record key of the Travel Deal refill's purchase, which no record purchase list holds. */
const REFILL_PURCHASE = `shop:${TRAVEL_DEAL_REFILL_ENTRY_KEY}`;

interface Path {
  readonly steps: readonly Step[];
  readonly tally: Tally;
  /** The states the path stood in, by node key. */
  readonly nodes: readonly string[];
  /**
   * Rows of pickups another record reading took since the path's last move,
   * which Sea Star may copy as they are taken.
   */
  readonly copyable?: readonly string[];
}

/** One sequence that passes the room, judged. */
export interface RoomLeaf {
  readonly steps: readonly Step[];
  /** The next entry save compared the room. */
  readonly checked: boolean;
  /** The room introduces no difference at its next entry save. */
  readonly accepted: boolean;
  /** The sequence does what the record counts: conversions, purchases and uses. */
  readonly counted: boolean;
  /** What the record counts that the sequence does otherwise. */
  readonly uncounted: readonly Uncounted[];
  /** The run state the room leaves for later rooms. */
  readonly exitState: string;
  /** What the player did there, in no order: the room's authored record. */
  readonly visible: string;
  /** The pickups Sea Star copied, in no order. */
  readonly copies?: string;
  /** `visible` without Sea Star's copies. */
  readonly copyFree?: string;
  /** How many offers each wheel showed and which it picked. */
  readonly picks: Readonly<Record<string, WheelPick>>;
  /** The states the sequence stood in, by node key. */
  readonly nodes: readonly string[];
  /** The engine refused a pinned lock set's locks or presses. */
  readonly lockRefused?: boolean;
  /** Door, cage and wheel presses the sequence made, where it made any. */
  readonly presses?: number;
  /**
   * The pool spends the plan has yet to make once the room is passed, beyond
   * the presses made: what a gain hid from the record's count.
   */
  readonly poolAhead?: number;
}

/** A pickup or object live at a gap. */
type LiveItem = LiveRoom['gaps'][number]['items'][number];

/** The record facts of an occurrence's visits that prune its moves. */
interface RoomFacts {
  readonly roomIndex: number;
  readonly visits: readonly RoomView[];
  readonly biomeKey: string;
  readonly occurrenceId: OccurrenceId;
  readonly address: OccurrenceAddress;
  /** Recorded uses summed over the visits, challenge switch presses excluded. */
  readonly uses: ReadonlyMap<string, number>;
  readonly artificer: number;
  readonly timePiece: number;
  /** Gods the room's uses or trait screens name. */
  readonly namedGods: ReadonlySet<string>;
  /** Pickups Sea Star copied there. */
  readonly copies: number;
  /** Door, cage and wheel presses the record counts there. */
  readonly presses: number;
  /** The Shrine stock item whose rush the record's Travel Deal refill shows came first. */
  readonly refillSource?: string;
}

/** A move at the frontier, with the record facts it spends. */
interface Move {
  readonly label: string;
  readonly commands: readonly ProjectCommand[];
  /** The object it collects, counted against the room's uses. */
  readonly use?: string;
  readonly conversion?: 'transforms' | 'goldifies';
  readonly purchase?: { readonly key: string; readonly rush: boolean };
  /** Draws the record leaves unknown that the move makes. */
  readonly draws?: readonly Replaced[];
  /** Why the record rules it out wherever it is offered. */
  readonly pruned?: string;
  /** The row the room requires, and so takes before anything optional. */
  readonly required?: boolean;
  /** The row it places, by key. */
  readonly row?: string;
  /** The row it places. */
  readonly reference?: RoomActionReference;
  /** A value the record does not name, taken as the engine's first. */
  readonly unread?: Unread;
  /** Sea Star copies the pickup, one more use of its object, taken as its own pickup. */
  readonly copy?: true;
  /** The copied pickup's row stands already, its use counted. */
  readonly standing?: true;
  /** The door, cage and wheel presses it makes. */
  readonly presses?: number;
  /** A value only the next entry save confirms. */
  readonly guess?: Unread;
  /** Values the record does not name that keep their draw, as a Well's or Pool's unread roll. */
  readonly drawn?: Unread;
}

const EMPTY_TALLY: Tally = Object.freeze({
  transforms: 0,
  goldifies: 0,
  bought: Object.freeze({}),
  rushed: Object.freeze({}),
  draws: Object.freeze([]),
  cages: Object.freeze([]),
  copies: 0,
  presses: 0,
  twists: Object.freeze({}),
});

const recordAt = (roomIndex: number) => ({ roomIndex, visit: 0 });

const addCount = (counts: Readonly<Record<string, number>>, key: string) => ({
  ...counts,
  [key]: (counts[key] ?? 0) + 1,
});

/** Solutions that prune: none explains the saves, so the plan's arithmetic cannot either. */
const nonEmpty = (solutions: readonly (readonly Replaced[])[] | undefined) =>
  solutions === undefined || solutions.length === 0 ? undefined : solutions;

/**
 * Applies a move's commands as one edit with the questions it raises in its
 * room answered from the record, as a purchase's Anvil of Fates result: kept
 * only when nothing else it raises stands.
 */
function applyMove(
  context: RunImportContext,
  commands: readonly ProjectCommand[],
  owns: (reason: SemanticFinding) => boolean,
): boolean {
  return context.transaction(() => {
    const before = context.assembly().evaluation.findings;
    if (!commands.every((command) => context.apply(command))) return false;
    for (const finding of findingsAddedSince(before, context.assembly().evaluation.findings))
      if (
        isQuestionFinding(finding) &&
        owns(finding) &&
        !PLACEMENT_REQUIRED.has(finding.code) &&
        branchValues(context, finding) === undefined
      )
        context.answer(finding);
    return true;
  });
}

/**
 * The traits a move's row grants as the record names them before it is
 * settled: a keepsake rack's recorded keepsake, a delayed Shrine purchase's
 * pending item, a fountain's (whose stamp is its rarity rise). Undefined for
 * a row whose traits only its settlement shows.
 */
function predictedTraits(
  context: RunImportContext,
  facts: RoomFacts,
  move: Move,
): AppendedAction | undefined {
  const reference = move.reference;
  switch (reference?.kind) {
    case 'useFountain':
      return { reference, gained: [] };
    case 'interactKeepsakeRack': {
      const swap = facts.visits
        .map((visit) => visit.room.keepsakeSwap)
        .find((entry) => entry !== undefined);
      return swap === undefined ? undefined : { reference, gained: [swap.to] };
    }
    case 'purchaseHermesShrineOffer': {
      // A delayed purchase's pending marker, told apart by its stocked delay.
      const recorded = recordedPurchases(context, facts.occurrenceId).get(
        `shrine:${reference.generationKey}`,
      );
      const shrine = authoredOccurrence(
        context.assembly().project,
        facts.biomeKey,
        facts.occurrenceId,
      )?.hermesShrine;
      const delay =
        reference.generationKey === 'travelDealRefill'
          ? shrine?.travelDealRefill?.offer?.delay
          : shrine?.offerBySlot[reference.generationKey.slice('initial:'.length) as 'first']?.delay;
      const pending =
        recorded === undefined || recorded.rushed > 0 || delay === undefined
          ? undefined
          : shrinePendingMarker(context.catalog, delay);
      return pending === undefined ? undefined : { reference, gained: [], pending };
    }
    default:
      return undefined;
  }
}

/** Whether a multiset of draws lies inside one of the solutions. */
export function drawsFit(
  draws: readonly Replaced[],
  solutions: readonly (readonly Replaced[])[],
): boolean {
  return solutions.some((solution) => {
    const pool = [...solution];
    return draws.every((draw) => {
      const index = pool.findIndex(
        (entry) => entry.storeKey === draw.storeKey && entry.rewardType === draw.rewardType,
      );
      if (index < 0) return false;
      pool.splice(index, 1);
      return true;
    });
  });
}

function roomFacts(context: RunImportContext, roomIndex: number): RoomFacts {
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const known = context.visitRooms(occurrenceId);
  const visits = known.length === 0 ? [context.roomOf(roomIndex)] : known;
  const uses = new Map<string, number>();
  const namedGods = new Set<string>();
  let artificer = 0;
  let timePiece = 0;
  let copies = 0;
  let presses = 0;
  for (const { room } of visits) {
    for (const [name, count] of Object.entries(room.uses)) {
      namedGods.add(name);
      if (!isChallengeSwitch(context.catalog, name)) uses.set(name, (uses.get(name) ?? 0) + count);
    }
    for (const screen of room.traitScreens) namedGods.add(screen.giver);
    artificer += room.conversions?.artificer ?? 0;
    timePiece += room.conversions?.timePiece ?? 0;
    copies += room.doubleRewards ?? 0;
    presses += room.rerolls ?? 0;
  }
  const refillSource = recordedRefillSource(context, occurrenceId);
  return {
    roomIndex,
    visits,
    biomeKey,
    occurrenceId,
    address: createOccurrenceAddress(
      createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
      occurrenceId,
    ),
    uses,
    artificer,
    timePiece,
    namedGods,
    copies,
    presses,
    ...(refillSource === undefined ? {} : { refillSource }),
  };
}

/** The room's recorded uses its plan's collected pickups leave, by object name. */
function usesLeft(context: RunImportContext, facts: RoomFacts): Map<string, number> {
  const left = new Map(facts.uses);
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  if (occurrence === undefined) return left;
  for (const source of collectedSources(context, facts.biomeKey, occurrence)) {
    // A challenge switch's claim is the switch's use, which the room's counts leave out.
    const owner = source.acquisition.owner;
    if (owner.kind === 'acquisitionEntry' && owner.site.pointKey === CHALLENGE_SWITCH_SITE)
      continue;
    const name = pickupUseNameOf(context, source.acquisition, source.reward.offer);
    if (name !== undefined) left.set(name, (left.get(name) ?? 0) - 1);
  }
  return left;
}

/** The object a pickup is used as: the pickup it spawned as, else its offer's for its role. */
function pickupName(context: RunImportContext, item: LivePickup): string | undefined {
  if (item.reward?.kind === 'pickup') return item.reward.gameName;
  const offer = item.reward?.kind === 'offer' ? item.reward.offer : undefined;
  return pickupUseNameOf(context, item.acquisition, offer);
}

/** Whether another record reading takes the pickup, or it cannot be taken yet. */
function keptPickup(item: LivePickup): boolean {
  // A Trial's pick is read from the room's first screen, not searched.
  if (item.choiceGroup !== undefined) return true;
  if (item.lockedUntil !== undefined) return true;
  if (item.participation === 'required') return false;
  return (
    (item.source.kind === 'generated' && KEPT_PICKUP_FAMILIES.has(item.source.family.kind)) ||
    (item.reference.kind === 'interactAcquisitionEntry' &&
      isTraitGeneratedPickupSiteKey(item.reference.siteKey))
  );
}

/**
 * A selected trait's drop its record reading left in the room: one the room's
 * uses do not explain, which a Time Piece the record counts may have goldified.
 */
function untakenTraitDrop(item: LivePickup): boolean {
  return (
    item.lockedUntil === undefined &&
    item.reference.kind === 'interactAcquisitionEntry' &&
    isTraitGeneratedPickupSiteKey(item.reference.siteKey) &&
    !item.verbs.some((verb) => verb.standing === true)
  );
}

/** The record key of a purchase verb's stock item, and whether it rushes it. */
function purchaseKey(
  reference: RoomActionReference | undefined,
): { readonly key: string; readonly rush: boolean } | undefined {
  switch (reference?.kind) {
    case 'interactShopOffer':
      return { key: `shop:${reference.offerKey}`, rush: false };
    case 'interactAcquisitionEntry':
      return reference.siteKey === 'roomExit' && reference.entryKey === 'travelDealRefill'
        ? { key: 'shop:travelDealRefill', rush: false }
        : undefined;
    case 'purchaseHermesShrineOffer':
      return { key: `shrine:${reference.generationKey}`, rush: false };
    case 'rushHermesShrineOffer':
      return { key: `shrine:${reference.generationKey}`, rush: true };
    default:
      return undefined;
  }
}

/** How many offers a wheel shows and which it picks. */
export interface WheelPick {
  readonly offerCount: number;
  readonly pickedOfferIndex: number;
}

/** A wheel's authored offer count. */
function authoredOfferCount(
  context: RunImportContext,
  facts: RoomFacts,
  wheelKey: string,
): number | undefined {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  return occurrence?.state.kind === 'shipCombat'
    ? occurrence.state.wheels[wheelKey]?.offerCount
    : undefined;
}

/** The side a wheel's authored choice picks. */
function authoredPick(
  context: RunImportContext,
  facts: RoomFacts,
  wheelKey: string,
): number | undefined {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  return occurrence?.state.kind === 'shipCombat'
    ? occurrence.state.wheels[wheelKey]?.pickedOfferIndex
    : undefined;
}

/** A new door or cage press, or a Well or Pool reroll, offered before the room's last row. */
function rerollBeforeEnd(context: RunImportContext, facts: RoomFacts, verb: LiveVerb): boolean {
  const command = verb.commands?.[0];
  const index =
    verb.choice?.picker === 'rerollPress'
      ? verb.choice.surface.kind === 'doors'
        ? verb.choice.index
        : undefined
      : command?.kind === 'InsertStygianWellReroll' || command?.kind === 'InsertPurgingPoolReroll'
        ? command.index
        : undefined;
  if (index === undefined) return false;
  const order = authoredOccurrence(context.assembly().project, facts.biomeKey, facts.occurrenceId)
    ?.roomActions.order;
  return order !== undefined && index !== order.length;
}

/** The moves of one item's verbs at the frontier, in the engine's order. */
function itemMoves(
  context: RunImportContext,
  facts: RoomFacts,
  item: LiveItem,
  /** Whether the record leaves a press to make, and what it is checked against. */
  pressing: PressCheck | undefined,
  tally: Tally,
): readonly Move[] {
  // Another reading's pickup is the search's only to goldify, where it is a trait's untaken drop.
  const goldifyOnly = item.kind === 'pickup' && keptPickup(item);
  if (item.kind === 'pickup' && goldifyOnly && !untakenTraitDrop(item)) return [];
  const moves: Move[] = [];
  const named = (god: string | undefined) => god === undefined || facts.namedGods.has(god);
  const artificerStore = context.catalog.rewards.artificerRedraw.storeKey;
  for (const verb of item.verbs) {
    if (goldifyOnly && verb.verb !== 'goldify') continue;
    // The search appends a new reroll where the room's actions end, never before a placed row.
    if (rerollBeforeEnd(context, facts, verb)) continue;
    if (verb.choice?.picker === 'rerollPress' && verb.standing !== true) {
      // A press the rerolls held cannot pay is shown, never taken.
      if (pressing !== undefined && verb.unaffordable !== true)
        moves.push(...pressMoves(context, facts, verb.choice.surface, pressing));
      continue;
    }
    if (
      item.kind === 'object' &&
      (item.object === 'stygianWell' || item.object === 'purgingPool')
    ) {
      if (verb.standing !== true) moves.push(...storeFeatureMoves(context, facts, verb, tally));
      continue;
    }
    if (
      verb.standing === true ||
      KEPT_VERBS.has(verb.verb) ||
      verb.reference?.kind === 'interactChallengeSwitch'
    )
      continue;
    if (
      item.kind === 'object' &&
      !SEARCHED_OBJECTS.has(item.object) &&
      verb.participation !== 'required'
    )
      continue;
    const base = `${verb.verb} ${verb.reference === undefined ? item.kind : roomActionKey(verb.reference)}`;
    const required =
      verb.participation === 'required' ||
      (item.kind === 'pickup' && item.participation === 'required');
    const use =
      item.kind === 'pickup' && verb.verb === 'collect' ? pickupName(context, item) : undefined;
    const counted: Pick<
      Move,
      'use' | 'conversion' | 'purchase' | 'pruned' | 'required' | 'row' | 'reference'
    > = {
      ...(required ? { required } : {}),
      ...(verb.reference === undefined
        ? {}
        : { row: roomActionKey(verb.reference), reference: verb.reference }),
      ...(use === undefined ? {} : { use }),
      ...(verb.verb === 'transform' ? { conversion: 'transforms' as const } : {}),
      ...(verb.verb === 'goldify' ? { conversion: 'goldifies' as const } : {}),
      ...(verb.verb === 'buy' || verb.verb === 'rush'
        ? (() => {
            const purchase = purchaseKey(verb.reference);
            return purchase === undefined ? { pruned: 'unrecordedPurchase' } : { purchase };
          })()
        : {}),
    };
    if (verb.reference?.kind === 'completeFieldsCage') {
      if (verb.commands === undefined || verb.commands.length === 0) continue;
      // The record lists cages in the order it opened them.
      const opening = recordedCageOpening(context, facts.biomeKey, facts.occurrenceId);
      const opened =
        authoredOccurrence(
          context.assembly().project,
          facts.biomeKey,
          facts.occurrenceId,
        )?.roomActions.order.filter((reference) => reference.kind === 'completeFieldsCage')
          .length ?? 0;
      moves.push({
        ...counted,
        label: base,
        commands: verb.commands,
        ...(opening === undefined || opening[opened] === verb.reference.phaseKey
          ? {}
          : { pruned: 'cageOpening' }),
      });
      continue;
    }
    const pedestal = item.kind === 'object' && item.object === 'contractPedestal';
    // A Mystery Boon pedestal is collected through its god choice below.
    if (pedestal && verb.choice === undefined) {
      if (verb.commands === undefined || verb.commands.length === 0) continue;
      moves.push({
        ...counted,
        label: base,
        commands: verb.commands,
        ...(recordedPedestalTaken(context, facts.occurrenceId)
          ? {}
          : { pruned: 'untakenPedestal' }),
      });
      continue;
    }
    if (verb.verb === 'use' && item.kind === 'object') {
      const object = item.object;
      if (object !== 'fountain' && object !== 'keepsakeRack') continue;
      if (verb.commands === undefined || verb.commands.length === 0) continue;
      moves.push({
        ...counted,
        label: base,
        commands: verb.commands,
        ...(recordedObjectUses(
          context,
          facts.visits.map((visit) => visit.room),
          object,
        ) > 0
          ? {}
          : { pruned: 'unrecordedUse' }),
      });
      continue;
    }
    const choice = verb.choice;
    if (choice !== undefined && choice.timing === 'before') {
      switch (choice.picker) {
        case 'artificerReplacement': {
          // A replacement's god is the one the room names; a type no named god offers,
          // such as a boon Forfeit turned into its Red Onion, takes its first supported god.
          const supported = choice.values.filter((value) => value.supported !== false);
          const namedTypes = new Set(
            supported
              .filter(
                (value) => offerGod(value.offer) !== undefined && named(offerGod(value.offer)),
              )
              .map((value) => value.offer.rewardType),
          );
          const represented = new Set<string>();
          for (const value of choice.values) {
            const god = offerGod(value.offer);
            const type = value.offer.rewardType;
            const unread =
              value.supported !== false &&
              god !== undefined &&
              !namedTypes.has(type) &&
              !represented.has(type);
            if (unread) represented.add(type);
            const unreadAt = { area: 'conversion' as const, address: facts.address };
            moves.push({
              ...counted,
              label: `${base} -> ${type}${god === undefined ? '' : ` ${god}`}`,
              commands: value.commands,
              draws: [{ storeKey: artificerStore, rewardType: type }],
              ...(unread ? { unread: unreadAt } : {}),
              ...(value.supported === false
                ? { pruned: 'unsupportedReplacement' }
                : !named(god) && !unread
                  ? { pruned: 'unnamedGod' }
                  : {}),
            });
          }
          break;
        }
        case 'mysterySource':
          for (const value of choice.values) {
            const god = offerGod(value.offer);
            moves.push({
              ...counted,
              label: `${base} => ${god ?? value.offer.rewardType}`,
              commands: value.commands,
              ...(pedestal && !recordedPedestalTaken(context, facts.occurrenceId)
                ? { pruned: 'untakenPedestal' }
                : value.supported === false
                  ? { pruned: 'unsupportedSource' }
                  : !named(god)
                    ? { pruned: 'unnamedGod' }
                    : {}),
            });
          }
          break;
        case 'seaStar':
          // The record counts the room's copies, never which pickup each copied.
          for (const value of choice.values)
            moves.push({
              ...counted,
              label: value.procced ? `${base} copied` : base,
              commands: value.commands,
              ...(value.procced ? { copy: true as const } : {}),
            });
          break;
        case 'rewardWheelPick':
          for (const value of choice.values)
            moves.push({
              ...counted,
              label: `${base} #${value.pickedOfferIndex}`,
              commands: value.commands,
              ...(value.pickedOfferIndex === authoredPick(context, facts, choice.wheel.wheelKey)
                ? {}
                : { pruned: 'wheelSide' }),
            });
          break;
        default:
          // A reroll press is another record reading's.
          break;
      }
      continue;
    }
    if (verb.commands === undefined || verb.commands.length === 0) continue;
    // The rush the engine restocks the Travel Deal refill on is the one the record's refilled
    // slot names.
    const restocksElsewhere =
      verb.reference?.kind === 'rushHermesShrineOffer' &&
      item.kind === 'object' &&
      item.owner.kind === 'occurrence' &&
      roomObjectInteractionsForProjectEvaluationAssembly(context.assembly(), item.owner)
        ?.hermesShrine?.travelDealRefillsNextRush === true &&
      verb.reference.generationKey !== 'travelDealRefill' &&
      facts.refillSource !== undefined &&
      verb.reference.generationKey !== facts.refillSource;
    moves.push({
      ...counted,
      label: base,
      commands: verb.commands,
      ...(restocksElsewhere ? { pruned: 'refillSource' } : {}),
    });
  }
  return moves;
}

/**
 * A Stygian Well's or Pool of Purging's verb at the frontier, as the record
 * spends it. A Well purchase is offered as each recorded item its slot may
 * show: the opening stock's item is the record's, a reroll's or Travel Deal
 * restock's is no saved fact. A Pool sale is of a slot the record shows sold
 * from the list on leaving or, from a list before the last reroll, of its
 * rightmost slot (no save shows where it stood) as each trait the room lost
 * besides the list's. A reroll is offered while the record counts one more.
 */
function storeFeatureMoves(
  context: RunImportContext,
  facts: RoomFacts,
  verb: LiveVerb,
  tally: Tally,
): readonly Move[] {
  const reference = verb.reference;
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  // A Well or Pool reroll the rerolls held cannot pay is shown, never taken.
  if (
    reference === undefined ||
    occurrence === undefined ||
    verb.unaffordable === true ||
    verb.commands === undefined ||
    verb.commands.length === 0
  )
    return [];
  const row = roomActionKey(reference);
  const order = occurrence.roomActions.order;
  // A placed row stands where it was played: the search does not move it.
  if (order.some((placed) => roomActionKey(placed) === row)) return [];
  const label = `${verb.verb} ${row}`;
  const base = { label, commands: verb.commands, row, reference };
  switch (reference.kind) {
    case 'rerollStygianWell':
    case 'rerollPurgingPool': {
      const well = reference.kind === 'rerollStygianWell';
      const made = (well ? stygianWellRerolls(order) : purgingPoolRerolls(order)).length;
      return [
        {
          ...base,
          drawn: {
            area: well ? 'well' : 'pool',
            address: createRoomFeatureAddress(facts.address, {
              kind: well ? 'stygianWellInventory' : 'purgingPoolInventory',
            }),
          },
          ...(made >= featureRerolls(context, facts, well ? 'well' : 'pool')
            ? { pruned: 'unrecordedReroll' }
            : {}),
        },
      ];
    }
    case 'purchaseStygianWellOffer':
      return wellPurchaseMoves(context, facts, occurrence, reference.generationKey, base, tally);
    case 'sellPurgingPoolTrait':
      return poolSaleMoves(context, facts, occurrence, reference.slotKey, base);
    default:
      return [];
  }
}

/** The Well or Pool rerolls the record counts across the room's visits. */
function featureRerolls(context: RunImportContext, facts: RoomFacts, screen: 'well' | 'pool') {
  return facts.visits.reduce(
    (total, visit) => total + recordedFeatureRerolls(context.catalog, visit.room, screen),
    0,
  );
}

type FeatureMove = Pick<Move, 'label' | 'commands' | 'row' | 'reference'>;

function wellPurchaseMoves(
  context: RunImportContext,
  facts: RoomFacts,
  occurrence: RoomOccurrence,
  generationKey: Parameters<typeof stygianWellGenerationItemKey>[1],
  base: FeatureMove,
  tally: Tally,
): readonly Move[] {
  const shown = stygianWellGenerationItemKey(occurrence, generationKey) ?? null;
  const parsed =
    generationKey === 'travelDealRefill' ? undefined : parseStygianWellGenerationKey(generationKey);
  const recorded = recordedPurchases(context, facts.occurrenceId);
  const left = (itemKey: string) =>
    (recorded.get(wellPurchaseKey(itemKey))?.bought ?? 0) >
    (tally.bought[wellPurchaseKey(itemKey)] ?? 0);
  const capability = stygianWellCandidateForProjectEvaluationAssembly(
    context.assembly(),
    facts.address,
  );
  const roll =
    parsed === undefined || parsed.rollKey === INITIAL_ROLL_KEY
      ? undefined
      : stygianWellRerolls(occurrence.roomActions.order).find(
          (reroll) => reroll.rerollId === parsed.rollKey,
        );
  // The opening stock's recorded item is the slot's; a roll's or restock's may be any it draws.
  const opening =
    parsed?.rollKey === INITIAL_ROLL_KEY
      ? recordedWellOpening(context, facts.occurrenceId, parsed.slotKey)
      : undefined;
  const domain =
    opening !== undefined
      ? [opening]
      : parsed === undefined
        ? (capability?.travelDealRefill?.candidateItemKeys ?? [])
        : roll === undefined
          ? (capability?.candidateItemKeysBySlot[parsed.slotKey] ?? [])
          : (capability?.rolls[roll.rerollId]?.candidateItemKeysBySlot[parsed.slotKey] ?? []);
  const items = [
    ...(shown !== null && domain.includes(shown) ? [shown] : []),
    ...domain.filter((itemKey) => itemKey !== shown),
  ].filter(left);
  if (items.length === 0) return [{ ...base, pruned: 'unrecordedPurchase' }];
  const replace = (itemKey: string): ProjectCommand =>
    parsed === undefined
      ? { kind: 'ReplaceStygianWellTravelDealRefill', occurrence: facts.address, itemKey }
      : roll === undefined
        ? {
            kind: 'ReplaceStygianWellOffer',
            occurrence: facts.address,
            slotKey: parsed.slotKey,
            itemKey,
          }
        : {
            kind: 'ReplaceStygianWellRollOffer',
            action: createRoomActionAddress(
              createBiomeAddress(facts.address.routeKey, facts.biomeKey),
              facts.occurrenceId,
              roomActionKey(roll),
            ),
            slotKey: parsed.slotKey,
            itemKey,
          };
  return items.map((itemKey): Move => ({
    ...base,
    label: `${base.label} = ${itemKey}`,
    commands: [...(itemKey === shown ? [] : [replace(itemKey)]), ...base.commands],
    purchase: { key: wellPurchaseKey(itemKey), rush: false },
  }));
}

function poolSaleMoves(
  context: RunImportContext,
  facts: RoomFacts,
  occurrence: RoomOccurrence,
  slotKey: 'left' | 'middle' | 'right',
  base: FeatureMove,
): readonly Move[] {
  const pruned = [{ ...base, pruned: 'unrecordedSale' }];
  const record = poolRecord(context, facts.biomeKey, facts.occurrenceId);
  if (record === undefined || record.unexplained !== undefined) return pruned;
  const order = occurrence.roomActions.order;
  const rolls = purgingPoolRerolls(order);
  const sales = order.flatMap((reference) =>
    reference.kind === 'sellPurgingPoolTrait' ? [reference] : [],
  );
  // The list on leaving is the last roll's: a sale from it is one of the slots the record shows sold.
  if (rolls.length >= record.rerolls)
    return record.list.some((entry) => entry.sold && entry.slotKey === slotKey) ? [base] : pruned;
  if (sales.length >= record.earlier) return pruned;
  const capability = purgingPoolCandidateForProjectEvaluationAssembly(
    context.assembly(),
    facts.address,
  );
  const shown = capability?.interaction?.stock ?? [];
  if ([...shown].reverse().find((entry) => entry.offer !== null)?.slotKey !== slotKey)
    return pruned;
  const roll = rolls.at(-1);
  const pool = occurrence.purgingPool;
  const listed: Readonly<Partial<Record<string, string | null>>> =
    roll === undefined
      ? capability?.refresh === undefined
        ? (pool?.traitKeyBySlot ?? {})
        : (pool?.refreshTraitKeyBySlot ?? {})
      : (pool?.rerollTraitKeyBySlot?.[roll.rerollId] ?? {});
  const replace = (slot: string, traitKey: string | null): ProjectCommand =>
    roll === undefined
      ? {
          kind: 'ReplacePurgingPoolSlot',
          occurrence: facts.address,
          slotKey: slot as typeof slotKey,
          traitKey,
          ...(capability?.refresh === undefined ? {} : { list: 'refresh' as const }),
        }
      : {
          kind: 'ReplacePurgingPoolRollSlot',
          action: createRoomActionAddress(
            createBiomeAddress(facts.address.routeKey, facts.biomeKey),
            facts.occurrenceId,
            roomActionKey(roll),
          ),
          slotKey: slot as typeof slotKey,
          traitKey,
        };
  const sold = new Set(sales.flatMap((sale) => sale.content ?? []));
  return record.lost
    .filter((traitKey) => !sold.has(traitKey))
    .map((traitKey): Move => ({
      ...base,
      label: `${base.label} = ${traitKey}`,
      commands: [
        // A draw repeating the sold trait elsewhere on the list is drawn again.
        ...Object.entries(listed).flatMap(([slot, listedKey]) =>
          slot !== slotKey && listedKey === traitKey ? [replace(slot, null)] : [],
        ),
        ...(listed[slotKey] === traitKey ? [] : [replace(slotKey, traitKey)]),
        // The sale names the trait it sells: the new one, as settlement names it.
        ...(listed[slotKey] === traitKey ? base.commands : base.commands.map(withoutContent)),
      ],
    }));
}

/** A row's placement without the content it names, which settlement names again. */
function withoutContent(command: ProjectCommand): ProjectCommand {
  if (command.kind !== 'InsertRoomAction' || !('content' in command.reference)) return command;
  const { content: _content, ...reference } = command.reference;
  void _content;
  return { ...command, reference };
}

/**
 * The results a bought Fateful Twist branches on once bought: each the record
 * leaves unexplained, or its draw where none is. Undefined when every Twist
 * bought on the path is decided.
 */
interface TwistBranch {
  readonly label: string;
  readonly commands: readonly ProjectCommand[];
  readonly twists: Tally['twists'];
  readonly unread?: Unread;
}

function twistBranches(
  context: RunImportContext,
  facts: RoomFacts,
  tally: Tally,
): readonly TwistBranch[] | undefined {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  if (occurrence?.stygianWell === undefined) return undefined;
  const taken = Object.values(tally.twists).flatMap((result) => (result === null ? [] : [result]));
  for (const generationKey of stygianWellPurchasedGenerationKeys(occurrence.roomActions.order)) {
    if (generationKey in tally.twists) continue;
    const itemKey = stygianWellGenerationItemKey(occurrence, generationKey);
    if (itemKey === null || itemKey === undefined) continue;
    const results = wellTwistResults(context, facts.occurrenceId, itemKey, taken);
    if (results === undefined) continue;
    const twist = (result: string | null) => ({ ...tally.twists, [generationKey]: result });
    if (results.length === 0)
      return [
        {
          label: `twist ${generationKey} unread`,
          commands: [],
          twists: twist(null),
          unread: {
            area: 'well',
            address: createRoomFeatureAddress(facts.address, {
              kind: 'stygianWellTwist',
              generationKey,
            }),
          },
        },
      ];
    return results.map((result) => {
      const command: ProjectCommand = {
        kind: 'ReplaceStygianWellTwistResult',
        occurrence: facts.address,
        generationKey,
        itemKey: result,
      };
      return {
        label: `twist ${generationKey} = ${result}`,
        commands: holdsCommand(context, command) ? [] : [command],
        twists: twist(result),
      };
    });
  }
  return undefined;
}

/**
 * The record's Pool list pinned on the last reroll once it is placed: the
 * list on leaving is that roll's, its sold slots' traits included. Undefined
 * before the last reroll, without rerolls, or once pinned.
 */
function poolPin(
  context: RunImportContext,
  facts: RoomFacts,
  tally: Tally,
): readonly ProjectCommand[] | undefined {
  if (tally.poolPinned === true) return undefined;
  const record = poolRecord(context, facts.biomeKey, facts.occurrenceId);
  if (record === undefined || record.rerolls === 0) return undefined;
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  const last = purgingPoolRerolls(occurrence?.roomActions.order ?? [])[record.rerolls - 1];
  if (last === undefined) return undefined;
  const action = createRoomActionAddress(
    createBiomeAddress(facts.address.routeKey, facts.biomeKey),
    facts.occurrenceId,
    roomActionKey(last),
  );
  // Each slot is pinned where the roll's draw differs, in slot order, against the list so far.
  return context.probe(() => {
    const pinned: ProjectCommand[] = [];
    for (const { slotKey, traitKey } of record.list) {
      const command: ProjectCommand = {
        kind: 'ReplacePurgingPoolRollSlot',
        action,
        slotKey,
        traitKey,
      };
      if (holdsCommand(context, command)) continue;
      // One the engine refuses is kept, and the pin refused with it.
      if (!context.apply(command)) return [...pinned, command];
      pinned.push(command);
    }
    return pinned;
  });
}

/** What a press move is checked against before the search takes it. */
interface PressCheck {
  /** The draws it may replace together: ones the stores lost. */
  readonly keep: (draws: readonly Replaced[]) => boolean;
  /** Whether an edit settles where the search stands, nothing kept. */
  readonly settles: (commands: readonly ProjectCommand[]) => boolean;
  /** The presses the record still counts in the room. */
  readonly owed: number;
}

/**
 * A door, cage or wheel press at the frontier, one move per target and per
 * values the draws it replaced may take. The last press draws what its target
 * shows now, the record's reward; what the target showed before it is redrawn
 * from the engine's domain of whatever drew it: the target's first draw, or
 * its last earlier press. Which target was pressed and what it replaced are
 * not saved: the stores' losses (`keep`) and the next entry save judge them.
 *
 * Presses one at a time pass through each earlier result as the target's
 * shown reward, which a chain returning to that reward cannot: there the
 * target's remaining presses are made in one move, each earlier result one
 * of the domain's draws and at least one of them the shown reward again.
 */
function pressMoves(
  context: RunImportContext,
  facts: RoomFacts,
  surface: RerollSurface,
  { keep, settles, owed }: PressCheck,
): readonly Move[] {
  const assembly = context.assembly();
  return (rerollSurfaceForProjectEvaluationAssembly(assembly, surface)?.targets ?? []).flatMap(
    ({ target, owner, current, unavailable }): Move[] => {
      if (unavailable !== undefined) return [];
      const insert = rerollPressForProjectEvaluationAssembly(assembly, surface, target);
      if (insert?.kind !== 'InsertReroll') return [];
      const last = lastPress(context, facts, target);
      const earlier = last?.address;
      const drew = earlier ?? owner;
      const places = pressPlaces(context, facts, target, insert.index, last?.index ?? -1);
      const types = countedDomain(context, drew, [], false);
      if (types === undefined) return [];
      const label = `press ${JSON.stringify(target)}`;
      const draw = (rewardType: string): Replaced => ({ storeKey: types.storeKey, rewardType });
      // The domain's values of a type, in the engine's order; a value whose only findings are
      // questions, as a redrawn boon's unread screen, is the walk's to answer.
      const values = (rewardType: string) =>
        (countedDomain(context, drew, [rewardType], false)?.candidates ?? [])
          .filter(
            (candidate) =>
              candidate.result.supported && candidate.result.findings.every(isQuestionFinding),
          )
          .map((candidate) => candidate.value);
      /**
       * The presses inserted at `index` drawing `results` then the shown reward,
       * and what the target showed before them redrawn as `replaced`, left as it
       * stands where it is the shown reward.
       */
      const commands = (
        replaced: ResolvedRewardOffer,
        results: readonly ResolvedRewardOffer[],
        index: number,
      ): ProjectCommand[] => [
        ...[...results, current].map((reward, offset): ProjectCommand => ({
          ...insert,
          index: index + offset,
          reward,
        })),
        ...(sameRewardOffer(replaced, current)
          ? []
          : [
              earlier === undefined
                ? replaceOwnerReward(owner, replaced)
                : { kind: 'ReplaceRerollReward' as const, action: earlier, reward: replaced },
            ]),
      ];
      const moves = (
        lost: readonly string[],
        replaced: ResolvedRewardOffer,
        results: readonly ResolvedRewardOffer[],
      ) =>
        places.map((index): Move => ({
          label: `${label}${index === insert.index ? '' : ` @${index}`} <- ${lost.join(',')}`,
          commands: commands(replaced, results, index),
          presses: lost.length,
          draws: lost.map(draw),
          guess: { area: 'reroll', address: drew },
        }));
      // One press: the first value of the type, in the engine's order, that settles with it.
      // Which value a press may replace hangs on what it draws, which the domain alone does not
      // judge.
      const single = types.rewardTypes.flatMap((rewardType): Move[] => {
        if (!keep([draw(rewardType)])) return [];
        const value = values(rewardType).find(
          (candidate) =>
            !sameRewardOffer(candidate, current) && settles(commands(candidate, [], insert.index)),
        );
        return value === undefined ? [] : moves([rewardType], value, []);
      });
      // A whole chain: each earlier draw of the shown reward's type is the shown reward, any
      // other the type's first value; the chain is judged whole, as its middle never stood.
      const chains: Move[] = [];
      const extend = (lost: readonly string[]): void => {
        if (lost.length >= 2 && lost.includes(current.rewardType)) {
          const chosen = lost.map((rewardType) =>
            rewardType === current.rewardType ? current : values(rewardType)[0],
          );
          if (chosen.every((value) => value !== undefined)) {
            const [replaced, ...results] = chosen as ResolvedRewardOffer[];
            if (settles(commands(replaced!, results, insert.index)))
              chains.push(...moves(lost, replaced!, results));
          }
        }
        if (lost.length >= owed) return;
        for (const rewardType of types.rewardTypes)
          if (keep([...lost, rewardType].map(draw))) extend([...lost, rewardType]);
      };
      if (owed >= 2) extend([]);
      return [...single, ...chains];
    },
  );
}

/**
 * Where a press may go: where the engine appends it, or, for a door or cage,
 * before a fight that opened another locked door of the room, past the
 * target's last press. The order of a lock fight and another door's reroll is
 * no saved fact, and a fight can change what a reroll draws.
 */
function pressPlaces(
  context: RunImportContext,
  facts: RoomFacts,
  target: RerollPressTarget,
  append: number,
  after: number,
): readonly number[] {
  if (target.kind !== 'door' && target.kind !== 'cage') return [append];
  const own = target.exitKey;
  const project = context.assembly().project;
  const order = authoredOccurrence(project, facts.biomeKey, facts.occurrenceId)?.roomActions.order;
  return [
    append,
    ...(order ?? []).flatMap((action, index) =>
      action.kind === 'unlockExit' && action.exitKey !== own && index > after && index < append
        ? [index]
        : [],
    ),
  ];
}

/** A target's last press in the room: its row's address and place. */
function lastPress(
  context: RunImportContext,
  facts: RoomFacts,
  target: RerollPressTarget,
): { readonly address: RoomActionAddress; readonly index: number } | undefined {
  const project = context.assembly().project;
  const topology = project.route.biomes.find(
    (biome) => biome.biomeKey === facts.biomeKey,
  )?.topology;
  if (topology === undefined || topology === null) return undefined;
  const key = canonicalText(target);
  const order = authoredOccurrence(project, facts.biomeKey, facts.occurrenceId)?.roomActions.order;
  const index = (order ?? []).findLastIndex(
    (action) =>
      action.kind === 'reroll' && canonicalText(resolveRerollTarget(topology, action)) === key,
  );
  return index < 0
    ? undefined
    : {
        address: createRoomActionAddress(
          createBiomeAddress(facts.address.routeKey, facts.biomeKey),
          facts.occurrenceId,
          roomActionKey(order![index]!),
        ),
        index,
      };
}

/** A value's text with its object keys sorted, which names it whatever its field order. */
const canonicalText = (value: unknown): string =>
  JSON.stringify(value, (_key, entry: unknown) =>
    entry !== null && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.entries(entry as Record<string, unknown>).sort(([left], [right]) =>
            left.localeCompare(right),
          ),
        )
      : entry,
  );

/** A row taking a trait's drop, a pickup another record reading takes. */
const keptRow = (reference: RoomActionReference) =>
  reference.kind === 'interactAcquisitionEntry' && isTraitGeneratedPickupSiteKey(reference.siteKey);

/** The room's rows taking a trait's drops, by key. */
function keptRows(context: RunImportContext, facts: RoomFacts): readonly string[] {
  return (
    authoredOccurrence(context.assembly().project, facts.biomeKey, facts.occurrenceId)
      ?.roomActions.order.filter(keptRow)
      .map(roomActionKey) ?? []
  );
}

/**
 * Sea Star's copies of pickups another record reading took, a trait's drops,
 * each made on the pickup's standing row: the duplicate it leaves is then the
 * search's to take.
 */
function standingCopyMoves(
  context: RunImportContext,
  facts: RoomFacts,
  copyable: readonly string[],
  firstOfObject = true,
): readonly Move[] {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  const biome = createBiomeAddress(facts.address.routeKey, facts.biomeKey);
  // Pickups of one object are interchangeable: a copy goes on the first of them it can.
  const offered = new Set<string>();
  return (occurrence?.roomActions.order ?? []).flatMap((reference): Move[] => {
    if (!keptRow(reference) || !copyable.includes(roomActionKey(reference))) return [];
    const row = liveVerbsAtPositionForProjectEvaluationAssembly(
      context.catalog,
      context.assembly(),
      {
        kind: 'row',
        action: createRoomActionAddress(biome, facts.occurrenceId, roomActionKey(reference)),
      },
    );
    return (row?.items ?? []).flatMap((item) => {
      if (item.kind !== 'pickup') return [];
      const use = pickupName(context, item);
      if (use === undefined || (firstOfObject && offered.has(use))) return [];
      offered.add(use);
      return item.verbs.flatMap((verb) =>
        verb.choice?.picker === 'seaStar' && verb.choice.timing === 'before'
          ? verb.choice.values.flatMap((value): Move[] =>
              value.procced && value.current !== true
                ? [
                    {
                      label: `copy ${roomActionKey(reference)}`,
                      commands: value.commands,
                      copy: true,
                      standing: true,
                      row: roomActionKey(reference),
                      ...(use === undefined ? {} : { use }),
                    },
                  ]
                : [],
            )
          : [],
      );
    });
  });
}

/** One value a question the record leaves open may take, as the commands that author it. */
interface Branch {
  readonly label: string;
  readonly commands: readonly ProjectCommand[];
  readonly draw?: Replaced;
  /** A value only the next entry save can confirm: a guess where no save judges the room. */
  readonly guess?: Unread;
  readonly cage?: UntakenCage;
}

/**
 * The values of a question the record leaves open, which the search branches
 * on: an unpicked wheel offer takes the first legal value of each type of the
 * engine's domain, and a recorded Fields cage each recorded reward its room's
 * cages have not yet taken. Undefined for any other question, which the walk's
 * answerers answer.
 */
function branchValues(
  context: RunImportContext,
  reason: SemanticFinding,
): readonly Branch[] | undefined {
  const origin = reason.origin;
  if (reason.code === 'anomalyOutcomeMissing' && origin.kind === 'anomalyClearedPhase')
    return anomalyOutcomes(origin);
  if (reason.code !== 'rewardMissing') return undefined;
  if (origin.kind === 'rewardWheelOffer') return unpickedOfferValues(context, origin);
  if (origin.kind === 'localReward' && origin.groupKey === 'cages') {
    const recorded = recordedCageOffers(context, origin.occurrenceId);
    if (recorded === undefined) return untakenCageValues(context, origin);
    const occurrence = authoredOccurrence(
      context.assembly().project,
      origin.biomeKey,
      origin.occurrenceId,
    );
    const cages = occurrence?.state.kind === 'fieldsCombat' ? occurrence.state.cages : {};
    const taken = Object.values(cages).flatMap((cage) =>
      cage === null || cage === undefined ? [] : [JSON.stringify(cage.offer)],
    );
    const seen = new Set<string>();
    return recorded.flatMap((value): Branch[] => {
      const key = JSON.stringify(value);
      if (seen.has(key)) return [];
      seen.add(key);
      const left =
        recorded.filter((other) => JSON.stringify(other) === key).length -
        taken.filter((other) => other === key).length;
      if (left <= 0) return [];
      const evaluation = context
        .candidates()
        .evaluate({ kind: 'localReward', reward: origin, value });
      if (
        evaluation.kind === 'localReward' &&
        (!evaluation.result.supported || evaluation.result.findings.length > 0)
      )
        return [];
      return [
        {
          label: `cage ${origin.slotKey} = ${value.rewardType}`,
          commands: [{ kind: 'ReplaceLocalReward', reward: origin, value }],
        },
      ];
    });
  }
  return undefined;
}

/**
 * An entered Anomaly's challenge, succeeded and failed: success leaves its reward
 * a live pickup whose verb and the record's counts settle the room, so the
 * sequence the next entry save accepts decides it.
 */
function anomalyOutcomes(
  phase: Extract<SemanticAddress, { readonly kind: 'anomalyClearedPhase' }>,
): readonly Branch[] | undefined {
  const occurrenceId = phase.encounter.owner.occurrenceId;
  if (occurrenceId === undefined) return undefined;
  const occurrence = createOccurrenceAddress(
    createBiomeAddress(phase.routeKey, phase.biomeKey),
    occurrenceId as OccurrenceId,
  );
  return [true, false].map((success) => ({
    label: `anomaly ${success ? 'succeeded' : 'failed'}`,
    commands: [{ kind: 'ReplaceAnomalySuccess', occurrence, success }],
  }));
}

/** The engine's counted-reward domain of an owner, judging `rewardTypes` only (none for an empty list). */
function countedDomain(
  context: RunImportContext,
  owner: CountedRewardDomainQuery['owner'],
  rewardTypes: readonly string[],
  firstLegal: boolean,
) {
  const evaluation = context.candidates().evaluate({
    kind: 'countedRewardDomain',
    owner,
    rewardTypes,
    ...(firstLegal ? { firstLegal } : {}),
  });
  return evaluation.kind === 'countedRewardDomain' ? evaluation.result : undefined;
}

/**
 * A cage of a door the room offered that the walk never takes: each value of
 * the engine's domain for the slot. Where the record lists the door's cage
 * rewards, each legal value of a listed type the door's other slots have not
 * taken, since neither their slots nor a boon's god are saved; else the first
 * legal value of each type, a draw the room's stores must explain. Undefined
 * for a cage of no offered door.
 */
function untakenCageValues(
  context: RunImportContext,
  cage: LocalRewardAddress,
): readonly Branch[] | undefined {
  const offered = context.occurrences.offeredDoor(cage.occurrenceId);
  const door =
    offered === undefined
      ? undefined
      : context.roomOf(offered.roomIndex).room.doors.find((entry) => entry.door === offered.door);
  if (door === undefined) return undefined;
  const branch = (value: ResolvedRewardOffer, recorded: boolean, storeKey: string): Branch => {
    const command = { kind: 'ReplaceLocalReward' as const, reward: cage, value };
    return {
      label: `cage ${cage.occurrenceId}.${cage.slotKey} = ${value.rewardType}`,
      commands: [command],
      cage: { occurrenceId: cage.occurrenceId, recorded, command },
      ...(recorded
        ? {}
        : {
            draw: { storeKey, rewardType: value.rewardType },
            guess: { area: 'fields' as const, address: cage },
          }),
    };
  };
  if (door.cageRewards === undefined) {
    // Each slot takes each type: which one a slot can draw may hang on a refill an earlier slot's
    // draw makes, so no slot order stands for the others.
    const types = countedDomain(context, cage, [], false);
    if (types === undefined) return [];
    return types.rewardTypes.flatMap((rewardType) => {
      const value = countedDomain(context, cage, [rewardType], true)?.candidates.find(
        (candidate) => candidate.legal,
      )?.value;
      return value === undefined ? [] : [branch(value, false, types.storeKey)];
    });
  }
  const left = [...door.cageRewards];
  for (const type of cageTypesHeld(context, cage)) {
    const index = left.indexOf(type);
    if (index >= 0) left.splice(index, 1);
  }
  // The record's own order first: the types it lists, each in the engine's value order.
  const domain = countedDomain(context, cage, [...new Set(left)], false);
  if (domain === undefined) return [];
  return [...new Set(left)].flatMap((rewardType) =>
    domain.candidates.flatMap((candidate) =>
      candidate.legal && candidate.value.rewardType === rewardType
        ? [branch(candidate.value, true, domain.storeKey)]
        : [],
    ),
  );
}

/** The reward types an untaken door's other cage slots hold. */
function cageTypesHeld(context: RunImportContext, cage: LocalRewardAddress): readonly string[] {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    cage.biomeKey,
    cage.occurrenceId,
  );
  return Object.entries(occurrence?.state.kind === 'fieldsCombat' ? occurrence.state.cages : {})
    .filter(([slotKey]) => slotKey !== cage.slotKey)
    .flatMap(([, slot]) => (slot === null || slot === undefined ? [] : [slot.offer.rewardType]));
}

/** An unpicked wheel offer's values: the first legal value of each type of its domain. */
function unpickedOfferValues(
  context: RunImportContext,
  offer: RewardWheelOfferAddress,
): readonly Branch[] | undefined {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    offer.biomeKey,
    offer.occurrenceId,
  );
  const wheel =
    occurrence?.state.kind === 'shipCombat' ? occurrence.state.wheels[offer.wheelKey] : undefined;
  if (wheel === undefined || offer.offerKey === `offer${wheel.pickedOfferIndex}`) return undefined;
  const domain = (rewardTypes: readonly string[], firstLegal: boolean) =>
    countedDomain(context, offer, rewardTypes, firstLegal);
  const types = domain([], false);
  if (types === undefined) return [];
  return types.rewardTypes.flatMap((rewardType): Branch[] => {
    const value = domain([rewardType], true)?.candidates.find(
      (candidate) => candidate.legal,
    )?.value;
    return value === undefined
      ? []
      : [
          {
            label: `${offer.wheelKey}.${offer.offerKey} = ${rewardType}`,
            commands: [{ kind: 'ReplaceRewardWheelOffer', offer, value }],
            draw: { storeKey: types.storeKey, rewardType },
            guess: { area: 'wheel', address: offer },
          },
        ];
  });
}

/** Whether the plan already holds what a command authors. */
function holdsCommand(context: RunImportContext, command: ProjectCommand): boolean {
  const project = context.assembly().project;
  try {
    return applyProjectCommand(project, context.catalog, command) === project;
  } catch {
    return false;
  }
}

/** One way a stocked Travel Deal refill is decided. */
interface RefillBranch {
  readonly label: string;
  readonly commands: readonly ProjectCommand[];
  readonly decision: RefillDecision;
  /** The value a bought refill takes. */
  readonly value?: RefillValue;
  /** An unbought refill keeps settlement's draw, which the record does not name. */
  readonly unread?: Unread;
}

/**
 * The decisions a stocked Travel Deal refill branches on once the purchase
 * that triggers it is made: bought as each value of the engine's domain whose
 * object the room used, or left in the Shop with settlement's draw. Undefined
 * when the room holds no stocked refill or the path already decided it.
 */
function refillBranches(
  context: RunImportContext,
  facts: RoomFacts,
  tally: Tally,
): readonly RefillBranch[] | undefined {
  if (tally.refill !== undefined) return undefined;
  const project = context.assembly().project;
  const occurrence = authoredOccurrence(project, facts.biomeKey, facts.occurrenceId);
  const shop = occurrence?.state.kind === 'shop' ? occurrence.state.shop : undefined;
  if ((shop?.travelDealRefill?.reward ?? null) === null) return undefined;
  const offer = createShopOfferAddress(
    createBiomeAddress(facts.address.routeKey, facts.biomeKey),
    facts.occurrenceId,
    TRAVEL_DEAL_REFILL_ENTRY_KEY,
  );
  const values = travelDealRefillValues(context, offer);
  if (values === undefined) return undefined;
  const nameOf = (value: (typeof values)[number]) =>
    pickupUseName(context.catalog.rewards, value.offer);
  const names = [
    ...new Set(
      values.flatMap((value) => {
        const name = nameOf(value);
        return name === undefined ? [] : [name];
      }),
    ),
  ];
  const bought = values.flatMap((value): RefillBranch[] => {
    const name = nameOf(value);
    if (name !== undefined && (facts.uses.get(name) ?? 0) <= 0) return [];
    const command: RefillValue = { kind: 'ReplaceShopOfferOption', offer, value };
    return [
      {
        label: `refill = ${value.optionKey} ${offerGod(value.offer) ?? value.offer.rewardType}`,
        commands: holdsCommand(context, command) ? [] : [command],
        decision: { bought: true, names },
        value: command,
      },
    ];
  });
  return [
    ...bought,
    {
      label: 'refill unbought',
      commands: [],
      decision: { bought: false, names },
      unread: { area: 'shop', address: offer },
    },
  ];
}

/**
 * The pins the walk's next step branches on: a lock host's door sets once its
 * exit is placed, a pressed switch's ways once its pickups have settled, else
 * the tied twins of the room's door the walk asks for.
 */
function pinBranches(
  context: RunImportContext,
  facts: RoomFacts,
  reason: SemanticFinding | undefined,
): readonly Pin[] | undefined {
  const sets = lockedDoorChoices(context, facts.roomIndex);
  if (sets !== undefined)
    return sets.map((exitKeys) => ({
      kind: 'lockedDoors',
      key: lockedDoorsPin(facts.roomIndex, exitKeys),
      exitKeys,
    }));
  const switches = challengeSwitchChoices(context, facts.roomIndex);
  if (switches !== undefined)
    return switches.map(({ key, candidate }) => ({ kind: 'challengeSwitch', key, candidate }));
  const origin = reason?.origin;
  if (
    reason?.code !== 'targetMissing' ||
    origin?.kind !== 'target' ||
    origin.source.kind !== 'occurrence' ||
    origin.source.occurrenceId !== facts.occurrenceId
  )
    return undefined;
  return undecidedTwins(context, origin)?.map((twin) => ({
    kind: 'twin',
    key: twin.key,
    door: twin.door,
    target: origin,
  }));
}

/**
 * How a room search runs: its node guard, whether the save's trait stamps order its moves, and
 * who hears of each pass.
 */
export interface RoomSearchOptions {
  readonly limit?: number;
  /** Off only to check that stamp ordering leaves every room's result unchanged. */
  readonly stampOrder?: boolean;
  /**
   * Off only to check that Sea Star's symmetry prunes leave a room's fitting
   * plays unchanged: each duplicate taken right after its pickup, a standing
   * pickup copied only right after it lands, in row order, on the first row
   * of its object.
   */
  readonly copySymmetry?: boolean;
  /** The presses to make, where the pool spent more than the record counts. */
  readonly presses?: number;
  /**
   * Off to keep a state another order already reached: the room's state holds
   * its actions in no order, so a later order the save would accept is dropped
   * once an earlier one reached that state.
   */
  readonly dedupe?: boolean;
  /** Called as each search pass over the room begins, with its `rooms` index. */
  readonly onRoomSearch?: (roomIndex: number) => void;
}

/** The search's product: every judged sequence, in search order. */
export interface RoomMoves {
  readonly leaves: readonly RoomLeaf[];
  readonly nodes: number;
  readonly capped: boolean;
  /** Nodes dropped because an earlier sequence reached their state. */
  readonly repeated: number;
  /** States sequences reached in more than one action order, leaving another outcome. */
  readonly reordered: ReadonlySet<string>;
  /** Untaken doors whose cages another sequence put in other slots, by the state it reached. */
  readonly reslotted: ReadonlyMap<string, ReadonlySet<string>>;
  /** Nodes whose action order the save's trait stamps contradict. */
  readonly stampPruned: number;
}

/**
 * Searches one record room's moves from the walk's state, on probes: nothing
 * is authored. Every sequence that passes the room is judged.
 */
export function searchRoomMoves(
  context: RunImportContext,
  roomIndex: number,
  {
    limit = ROOM_MOVES_LIMIT,
    stampOrder = true,
    dedupe = true,
    copySymmetry = true,
    presses,
    onRoomSearch,
  }: RoomSearchOptions = {},
): RoomMoves {
  onRoomSearch?.(roomIndex);
  const recorded = roomFacts(context, roomIndex);
  const facts = presses === undefined ? recorded : { ...recorded, presses };
  const leaves: RoomLeaf[] = [];
  /**
   * Each state reached, with the room's action order, the untaken doors' cage
   * slots and the outcome the first path reached it in.
   */
  const seen = new Map<
    string,
    { readonly order: string; readonly slots: CageSlots; readonly outcome: string }
  >();
  /** States another path reached in another action order with another outcome. */
  const reordered = new Set<string>();
  const reslotted = new Map<string, Set<string>>();
  let nodes = 0;
  let stampPruned = 0;
  let capped = false;
  // Uses the walk's own authorship spent before the search are not the search's to undo.
  const rootLeft = usesLeft(context, facts);
  const usesExceeded = () =>
    [...usesLeft(context, facts)].some(
      ([name, count]) => count < 0 && count < (rootLeft.get(name) ?? 0),
    );
  // Rows the walk placed before the first move (its own answers at the root included) keep
  // their order, stamped or not: read at the first node.
  let rootInversions: ReadonlySet<string> | undefined;
  let rootGaps: ReadonlySet<string> | undefined;
  const roomOrder = () =>
    authoredOccurrence(context.assembly().project, facts.biomeKey, facts.occurrenceId)?.roomActions
      .order ?? [];
  // A play follows the save's stamps: no two of its actions inverted, and none passed while a
  // stamp earlier than its own waits for an action still to come (`passed`: the rows the walk
  // has passed; an appended action is placed last).
  const stampsOrder = (passed: number, appended?: AppendedAction) =>
    stampOrder &&
    ([...stampInversions(context, facts.biomeKey, facts.occurrenceId, appended)].some(
      (pair) => !rootInversions!.has(pair),
    ) ||
      [...skeletonGaps(context, facts.biomeKey, facts.occurrenceId, passed, appended)].some(
        (gap) => !rootGaps!.has(gap),
      ));
  let repeated = 0;
  /** Passed sequences not doing what the record counts, judged only when nothing else fits. */
  const deferred: Path[] = [];
  let solutions: readonly (readonly Replaced[])[] | undefined;
  const issue = () => context.assembly().evaluation.issue?.reasons[0];
  const inRoom = (reason: SemanticFinding | undefined) =>
    reason !== undefined && owns(context, facts, reason);
  // A draw the record does not name is one its stores lost across the room's visits (the search
  // composes all of them), and, once a sequence doing what the record counts reached the next
  // save, one of the multisets that save explains.
  const losses = savedLosses(context, facts.visits);
  const drawPruned = (tally: Tally, draws: readonly Replaced[]) =>
    draws.length > 0 &&
    (!withinSavedLosses(losses, [...tally.draws, ...draws]) ||
      (solutions !== undefined && !drawsFit([...tally.draws, ...draws], solutions)));
  // A sweep that only marks a reading done (one it tried and left) is replayed too: else the
  // replay's later sweep tries that reading again, in another state.
  const sweep = (path: Path): Path => {
    const before = context.assembly();
    const marked = context.used.size;
    context.sweep();
    return context.assembly() === before && context.used.size === marked
      ? path
      : { ...path, steps: [...path.steps, { op: 'sweep' }] };
  };
  const apply = (
    path: Path,
    label: string,
    commands: readonly ProjectCommand[],
    tally: Tally,
    marks: StepMarks = {},
  ) => {
    if (marks.pin !== undefined) context.used.add(marks.pin.key);
    // Only a room Sea Star copied in tracks the rows other readings take.
    const kept = facts.copies === 0 ? undefined : new Set(keptRows(context, facts));
    if (!applyMove(context, commands, inRoom)) return undefined;
    const next = sweep({
      ...path,
      steps: [...path.steps, { op: 'apply', label, commands, ...marks }],
      tally,
    });
    if (kept === undefined) return next;
    const taken = keptRows(context, facts).filter((key) => !kept.has(key));
    return taken.length === 0 ? next : { ...next, copyable: [...(path.copyable ?? []), ...taken] };
  };

  /**
   * Takes the duplicate a Sea Star copy just left, right after the pickup it
   * copies (`after`, a standing row) or at the frontier; undefined where none is live.
   */
  const takeDuplicate = (path: Path, after?: string): Path | undefined => {
    const live = liveRoomForProjectEvaluationAssembly(
      context.catalog,
      context.assembly(),
      facts.address,
    );
    const duplicate = (live?.gaps[live.frontier]?.items ?? []).find(
      (item) =>
        item.kind === 'pickup' &&
        item.reference.kind === 'interactAcquisitionEntry' &&
        item.reference.entryKey === SEA_STAR_DUPLICATE_ENTRY_KEY,
    );
    const verb = duplicate?.verbs.find(
      (entry) => entry.verb === 'collect' && entry.commands !== undefined,
    );
    if (verb?.commands === undefined) return undefined;
    const source =
      after === undefined
        ? -1
        : (authoredOccurrence(
            context.assembly().project,
            facts.biomeKey,
            facts.occurrenceId,
          )?.roomActions.order.findIndex((reference) => roomActionKey(reference) === after) ?? -1);
    const commands =
      source < 0
        ? verb.commands
        : verb.commands.map((command) =>
            command.kind === 'InsertRoomAction' ? { ...command, index: source + 1 } : command,
          );
    return apply(path, `collect ${roomActionKey(verb.reference!)}`, commands, path.tally);
  };

  /** Authors one value of a question the record leaves open, continuing from it. */
  const takeBranch = (path: Path, branch: Branch, then: (next: Path) => void): void => {
    if (branch.draw !== undefined && drawPruned(path.tally, [branch.draw])) return;
    const tally: Tally = {
      ...path.tally,
      ...(branch.draw === undefined ? {} : { draws: [...path.tally.draws, branch.draw] }),
      ...(branch.cage === undefined
        ? {}
        : {
            cages: [
              ...path.tally.cages,
              JSON.stringify([branch.cage.occurrenceId, branch.cage.command.value]),
            ],
          }),
    };
    context.probe(() => {
      const next = apply(path, branch.label, branch.commands, tally, {
        ...(branch.guess === undefined ? {} : { guess: branch.guess }),
        ...(branch.cage === undefined ? {} : { cage: branch.cage }),
      });
      if (next !== undefined) then(next);
    });
  };

  /** Takes each pin of a choice the next entry save makes, continuing from each. */
  const branchPins = (path: Path, then: (next: Path) => void): boolean => {
    const pins = pinBranches(context, facts, issue());
    if (pins === undefined) return false;
    for (const pin of pins)
      context.probe(() => {
        const next = apply(path, `pin ${pin.key}`, [], path.tally, { pin });
        if (next !== undefined) then(next);
      });
    return true;
  };

  /** A question's engine-legal answers, each a guess the record does not make. */
  const openAnswers = (reason: SemanticFinding) =>
    [...candidateAnswers(context, reason)].map((commands) => ({
      label: `${reason.code} ${commands.map((command) => command.kind).join('+')}`,
      commands,
      unread: { area: areaOfFinding(reason), address: reason.origin },
    }));

  /** Every way the walk settles from a passed room until the next entry save, each judged. */
  const settle = (start: Path): void => {
    const asked = new Set<string>();
    let path = start;
    for (let count = 0; count < SETTLE_LIMIT; count += 1) {
      if (branchPins(path, settle)) return;
      if (nextEntered(context, facts)) break;
      const reason = issue();
      if (reason === undefined) break;
      if (!isQuestionFinding(reason) && !PLACEMENT_REQUIRED.has(reason.code)) break;
      const key = `${reason.code} ${semanticAddressKey(reason.origin)}`;
      if (asked.has(key)) break;
      asked.add(key);
      const branches = branchValues(context, reason);
      if (branches !== undefined) {
        for (const branch of branches) takeBranch(path, branch, settle);
        return;
      }
      const answered = context.answer(reason);
      // A waiting question is asked again once the walk reaches it.
      if (answered === 'another') asked.delete(key);
      if (answered === false || answered === 'waits') {
        const answers = openAnswers(reason);
        if (answers.length === 0) break;
        for (const branch of answers)
          context.probe(() => {
            const next = apply(path, branch.label, branch.commands, path.tally, {
              unread: branch.unread,
            });
            if (next !== undefined) settle(next);
          });
        return;
      }
      path = sweep({ ...path, steps: [...path.steps, { op: 'answer' }] });
    }
    leaves.push(judge(path));
  };

  const judge = (path: Path): RoomLeaf => {
    const acceptance = context.acceptance(facts.roomIndex);
    const poolAhead = poolSpends(context, facts.roomIndex);
    const checked = acceptance.verdict !== 'unchecked';
    const uncounted = uncountedFacts(context, facts, path.tally, rootLeft);
    const counted = uncounted.length === 0;
    // The saves' draws, read once a sequence reaches the next save with every unknown draw made.
    if (solutions === undefined && checked && counted && path.tally.draws.length > 0)
      solutions = nonEmpty(
        bracketDraws(context, facts.roomIndex, path.tally.draws.length, path.tally.draws)
          ?.solutions,
      );
    const occurrence = authoredOccurrence(
      context.assembly().project,
      facts.biomeKey,
      facts.occurrenceId,
    );
    // A pinned door set the engine would not lock, or whose presses it would not place.
    const lockRefused = pinsOf(path).some(
      (pin) =>
        pin.kind === 'lockedDoors' &&
        pin.exitKeys.some(
          (exitKey) =>
            !(occurrence?.lockedExits ?? []).includes(exitKey) ||
            !occurrence!.roomActions.order.some(
              (reference) => reference.kind === 'unlockExit' && reference.exitKey === exitKey,
            ),
        ),
    );
    return {
      steps: path.steps,
      nodes: path.nodes,
      ...(lockRefused ? { lockRefused } : {}),
      ...(path.tally.presses === 0 ? {} : { presses: path.tally.presses }),
      ...(poolAhead === undefined ? {} : { poolAhead }),
      checked,
      accepted: checked && introducesNothing(acceptance),
      counted,
      uncounted,
      exitState: stateFingerprint(context, facts, 'beforeRoomExit') ?? '',
      ...visibleRecord(occurrence, facts.copies > 0),
      picks:
        occurrence?.state.kind === 'shipCombat'
          ? Object.fromEntries(
              Object.entries(occurrence.state.wheels).map(([key, wheel]) => [
                key,
                { offerCount: wheel.offerCount, pickedOfferIndex: wheel.pickedOfferIndex },
              ]),
            )
          : {},
    };
  };

  const visit = (start: Path): void => {
    if (nodes >= limit) {
      capped = true;
      return;
    }
    let path = start;
    // The room's own questions are answered in place; an open value branches.
    let live: LiveRoom | undefined;
    for (let count = 0; ; count += 1) {
      if (branchPins(path, visit)) return;
      const reason = issue();
      live = liveRoomForProjectEvaluationAssembly(
        context.catalog,
        context.assembly(),
        facts.address,
      );
      // A question the walk stops on inside the room, such as a door's reward, is the room's own.
      // The walk stopping inside the room before its next entry: what stops it is the room's to settle.
      const stoppedHere = live?.blocked !== undefined && !nextEntered(context, facts);
      const own = reason !== undefined && inRoom(reason);
      if (reason === undefined || (!own && !stoppedHere)) break;
      // A required item of the room is placed by a move.
      if (own && PLACEMENT_REQUIRED.has(reason.code)) break;
      if (
        !(isQuestionFinding(reason) || PLACEMENT_REQUIRED.has(reason.code)) ||
        count >= SETTLE_LIMIT
      ) {
        return;
      }
      const branches = branchValues(context, reason);
      if (branches !== undefined) {
        for (const branch of branches) takeBranch(path, branch, visit);
        return;
      }
      const answered = context.answer(reason);
      // A question whose answer waits on the walk is asked again once a move reaches it.
      if (answered === 'waits') break;
      if (answered === false) {
        // A question the record leaves open takes each engine-legal answer.
        for (const branch of openAnswers(reason))
          context.probe(() => {
            const next = apply(path, branch.label, branch.commands, path.tally, {
              unread: branch.unread,
            });
            if (next !== undefined) visit(next);
          });
        return;
      }
      path = sweep({ ...path, steps: [...path.steps, { op: 'answer' }] });
    }
    // A purchase stocked the Travel Deal refill: whether it was bought, and as what, branches.
    const refill = refillBranches(context, facts, path.tally);
    if (refill !== undefined) {
      for (const branch of refill)
        context.probe(() => {
          const next = apply(
            path,
            branch.label,
            branch.commands,
            { ...path.tally, refill: branch.decision },
            {
              ...(branch.unread === undefined ? {} : { unread: branch.unread }),
              ...(branch.value === undefined ? {} : { refill: branch.value }),
            },
          );
          if (next !== undefined) visit(next);
        });
      return;
    }
    // A bought Fateful Twist's result, which the record names by what the room gained.
    const twists = twistBranches(context, facts, path.tally);
    if (twists !== undefined) {
      for (const branch of twists)
        context.probe(() => {
          const next = apply(
            path,
            branch.label,
            branch.commands,
            { ...path.tally, twists: branch.twists },
            branch.unread === undefined ? {} : { unread: branch.unread },
          );
          if (next !== undefined) visit(next);
        });
      return;
    }
    // The last Pool reroll shows the record's list.
    const pin = poolPin(context, facts, path.tally);
    if (pin !== undefined) {
      context.probe(() => {
        const next = apply(path, 'pin pool list', pin, { ...path.tally, poolPinned: true });
        if (next !== undefined) visit(next);
      });
      return;
    }
    // The save's trait stamps fix the order of the actions that granted them.
    rootInversions ??= stampInversions(context, facts.biomeKey, facts.occurrenceId);
    rootGaps ??= skeletonGaps(context, facts.biomeKey, facts.occurrenceId, roomOrder().length);
    if (stampsOrder(live?.frontier ?? roomOrder().length)) {
      stampPruned += 1;
      return;
    }
    const key = nodeKey(context, facts, path.tally, live?.frontier);
    const order = actionOrder(context, facts);
    const first = seen.get(key);
    const slots = cageSlots(path.steps);
    const outcome = orderOutcome(context, facts);
    if (first !== undefined) {
      // Orders reaching one outcome permute independent actions: no order is guessed.
      if (first.order !== order && first.outcome !== outcome) reordered.add(key);
      for (const [door, slotted] of slots)
        if (first.slots.get(door) !== slotted)
          reslotted.set(key, (reslotted.get(key) ?? new Set()).add(door));
      if (dedupe) {
        repeated += 1;
        return;
      }
    } else seen.set(key, { order, slots, outcome });
    path = { ...path, nodes: [...path.nodes, key] };
    nodes += 1;
    if (!inRoom(issue()) && (live?.blocked === undefined || nextEntered(context, facts))) {
      // Settling to the next entry save is the costly part of a leaf: a sequence that does
      // not do what the record counts is only judged when no sequence that does fits.
      if (uncountedFacts(context, facts, path.tally, rootLeft, live).length === 0)
        context.probe(() => settle(path));
      else deferred.push(path);
    }
    if (live === undefined) return;
    const gap =
      liveVerbsAtPositionForProjectEvaluationAssembly(context.catalog, context.assembly(), {
        kind: 'gap',
        occurrence: facts.address,
        index: live.frontier,
      }) ?? live.gaps[live.frontier];
    // A press is offered while the record counts one more, its replaced draw one the stores lost.
    const pressing: PressCheck | undefined =
      path.tally.presses < facts.presses
        ? {
            keep: (draws) => !drawPruned(path.tally, draws),
            settles: (commands) => context.probe(() => applyMove(context, commands, inRoom)),
            owed: facts.presses - path.tally.presses,
          }
        : undefined;
    const offered = [
      ...(gap?.items ?? []).flatMap((item) =>
        itemMoves(context, facts, item, pressing, path.tally),
      ),
      ...(path.tally.copies < facts.copies
        ? copySymmetry
          ? standingCopyMoves(context, facts, path.copyable ?? [])
          : standingCopyMoves(context, facts, keptRows(context, facts), false)
        : []),
    ];
    // Moves are explored as playing forward takes them: the engine's next required
    // placement, the room's other required rows, then what is optional. The engine
    // places only a required item, so a room offering none asks for no placement.
    const placement = offered.some((move) => move.required === true)
      ? nextRequiredPlacement(context.catalog, context.assembly(), facts.address, new Set())
      : undefined;
    const nextRow = placement?.reached === true ? placement.placement : undefined;
    const rank = (move: Move) =>
      nextRow !== undefined && move.row === roomActionKey(nextRow.reference)
        ? 0
        : move.required === true
          ? 1
          : 2;
    const moves = offered
      .map((move, index) => ({ move, index }))
      .sort((left, right) => rank(left.move) - rank(right.move) || left.index - right.index)
      .map(({ move }) => move);
    // A move at the frontier places its row last when no row stands past the frontier.
    const appends =
      live.frontier ===
      (authoredOccurrence(context.assembly().project, facts.biomeKey, facts.occurrenceId)
        ?.roomActions.order.length ?? -1);
    for (const move of moves) {
      {
        if (move.pruned !== undefined) continue;
        if (
          move.conversion !== undefined &&
          path.tally[move.conversion] >=
            (move.conversion === 'transforms' ? facts.artificer : facts.timePiece)
        )
          continue;
        if (move.purchase !== undefined && purchaseSpent(context, facts, path.tally, move.purchase))
          continue;
        // A copy is the room's last counted one at most, and one more use of its pickup's object.
        if (
          move.copy === true &&
          (path.tally.copies >= facts.copies ||
            move.use === undefined ||
            (usesLeft(context, facts).get(move.use) ?? 0) < (move.standing === true ? 1 : 2))
        )
          continue;
        if (move.draws !== undefined && drawPruned(path.tally, move.draws)) continue;
        // A row whose stamped trait the record already names is checked before it is settled.
        const predicted = appends ? predictedTraits(context, facts, move) : undefined;
        if (predicted !== undefined && stampsOrder(roomOrder().length, predicted)) {
          stampPruned += 1;
          continue;
        }
        if (nodes >= limit) {
          capped = true;
          return;
        }
        const tally = takeMove(path.tally, move);
        context.probe(() => {
          const applied = apply(path, move.label, move.commands, tally, {
            ...(move.unread === undefined ? {} : { unread: move.unread }),
            ...(move.guess === undefined ? {} : { guess: move.guess }),
            ...(move.drawn === undefined ? {} : { drawn: move.drawn }),
          });
          // A copy is made as its pickup is taken, and its duplicate taken right after.
          const copied =
            applied === undefined || move.copy !== true || !copySymmetry
              ? applied
              : takeDuplicate(applied, move.standing === true ? move.row : undefined);
          // A later move closes the window copies of other readings' pickups are made in.
          const next =
            copied === undefined || !copySymmetry
              ? copied
              : {
                  ...copied,
                  // Copies of one window are made in row order: another order is the same play.
                  copyable: (copied.copyable ?? []).filter((key, index, window) =>
                    move.standing === true
                      ? index > window.indexOf(move.row!)
                      : !(path.copyable ?? []).includes(key),
                  ),
                };
          // A pickup is named by what it was realized as once taken, so its use is counted after.
          // An optional pickup the record used no more of is not taken; a required one must
          // be, and a use the record lacks for it is reported with the room's counts.
          if (
            next !== undefined &&
            ((move.use === undefined && move.purchase?.key !== REFILL_PURCHASE) ||
              move.required === true ||
              !usesExceeded()) &&
            (move.purchase === undefined || placedRow(context, facts, move))
          )
            visit(next);
        });
      }
    }
  };

  const root: Path = { steps: [], tally: EMPTY_TALLY, nodes: [] };
  const readings = shipReadings(facts);
  // A Shop slot the record does not name holds each option it may, before anything is played;
  // one the engine supports no option for keeps its draw, reported unread. Each such slot
  // multiplies the root's branches by its options.
  const unknownSlots = unknownShopSlots(context, facts.biomeKey, facts.occurrenceId);
  const stocked = (path: Path, index: number, then: (path: Path) => void): void => {
    const slot = unknownSlots[index];
    if (slot === undefined) {
      then(path);
      return;
    }
    const unread: Unread = { area: 'shop', address: slot.offer };
    if (slot.commands.length === 0) {
      stocked(
        {
          ...path,
          steps: [
            ...path.steps,
            { op: 'apply', label: `stock ${slot.offer.offerKey}`, commands: [], drawn: unread },
          ],
        },
        index + 1,
        then,
      );
      return;
    }
    for (const command of slot.commands)
      context.probe(() => {
        const next = apply(
          path,
          `stock ${slot.offer.offerKey}`,
          holdsCommand(context, command) ? [] : [command],
          path.tally,
          { unread },
        );
        if (next !== undefined) stocked(next, index + 1, then);
      });
  };
  context.probe(() =>
    stocked(root, 0, (start) => {
      if (readings === undefined) {
        visit(sweep(start));
        return;
      }
      // How many offers each wheel showed and which side it took, when the record leaves it open.
      const biome = createBiomeAddress(facts.address.routeKey, facts.biomeKey);
      for (const reading of readings)
        context.probe(() => {
          const commands = reading.flatMap(({ offers, picked }, index): ProjectCommand[] => {
            const wheel = createRewardWheelAddress(biome, facts.occurrenceId, `wheel${index + 1}`);
            return [
              ...(authoredOfferCount(context, facts, wheel.wheelKey) === offers
                ? []
                : [{ kind: 'ReplaceRewardWheelOfferCount' as const, wheel, offerCount: offers }]),
              ...(offers === 1 || authoredPick(context, facts, wheel.wheelKey) === picked
                ? []
                : [{ kind: 'ReplaceRewardWheelPicked' as const, wheel, pickedOfferIndex: picked }]),
            ];
          });
          const label = reading
            .map(({ offers, picked }) => (offers === 1 ? 's' : picked))
            .join(',');
          const next =
            commands.length === 0 ? start : apply(start, `wheels ${label}`, commands, EMPTY_TALLY);
          if (next !== undefined) visit(next);
        });
    }),
  );
  if (!leaves.some((leaf) => leaf.counted && (leaf.accepted || !leaf.checked)))
    for (const path of deferred)
      context.probe(() => {
        if (replaySteps(context, facts, path.steps)) settle(path);
      });
  return { leaves, nodes, capped, repeated, reordered, reslotted, stampPruned };
}

/**
 * Authors a sequence's steps again, as the search took them; false where one
 * no longer applies. A lenient replay goes on past such a step: the walk's
 * record readings, which its sweeps run as they reach the room, may have
 * authored that part of the room another way.
 */
function replaySteps(
  context: RunImportContext,
  facts: RoomFacts,
  steps: readonly Step[],
  lenient = false,
): boolean {
  let replayed = true;
  for (const step of steps) {
    if (step.op === 'sweep') context.sweep();
    else if (step.op === 'answer') {
      const reason = context.assembly().evaluation.issue?.reasons[0];
      const answered = reason === undefined ? false : context.answer(reason);
      if (answered === false || answered === 'waits') replayed = false;
    } else {
      if (step.pin !== undefined) context.used.add(step.pin.key);
      if (!applyMove(context, step.commands, (reason) => owns(context, facts, reason)))
        replayed = false;
    }
    if (!replayed && !lenient) return false;
  }
  return replayed;
}

function takeMove(tally: Tally, move: Move): Tally {
  return {
    ...tally,
    ...(move.conversion === undefined ? {} : { [move.conversion]: tally[move.conversion] + 1 }),
    ...(move.purchase === undefined
      ? {}
      : move.purchase.rush
        ? { rushed: addCount(tally.rushed, move.purchase.key) }
        : { bought: addCount(tally.bought, move.purchase.key) }),
    ...(move.draws === undefined ? {} : { draws: [...tally.draws, ...move.draws] }),
    ...(move.copy === true ? { copies: tally.copies + 1 } : {}),
    ...(move.presses === undefined ? {} : { presses: tally.presses + move.presses }),
  };
}

/**
 * Whether settlement kept the row a purchase move placed: one it drops counts
 * no purchase, so its sequence is not the record's.
 */
function placedRow(context: RunImportContext, facts: RoomFacts, move: Move): boolean {
  if (move.row === undefined) return true;
  return (
    authoredOccurrence(
      context.assembly().project,
      facts.biomeKey,
      facts.occurrenceId,
    )?.roomActions.order.some((reference) => roomActionKey(reference) === move.row) ?? false
  );
}

/** Whether the record's purchases of the stock item are all spent on the path. */
function purchaseSpent(
  context: RunImportContext,
  facts: RoomFacts,
  tally: Tally,
  purchase: { readonly key: string; readonly rush: boolean },
): boolean {
  // The record lists no Travel Deal refill purchase: the path's decision buys it once.
  if (purchase.key === REFILL_PURCHASE)
    return tally.refill?.bought !== true || (tally.bought[purchase.key] ?? 0) >= 1;
  const recorded = recordedPurchases(context, facts.occurrenceId).get(purchase.key);
  if (recorded === undefined) return true;
  return purchase.rush
    ? (tally.rushed[purchase.key] ?? 0) >= recorded.rushed
    : (tally.bought[purchase.key] ?? 0) >= recorded.bought;
}

/** The readings of a Ship room's wheels its record leaves open, canonical first. */
function shipReadings(facts: RoomFacts): ReturnType<typeof wheelReadings> {
  const room = facts.visits.find((visit) => visit.room.wheels !== undefined)?.room;
  return room === undefined ? undefined : wheelReadings(room);
}

/** The room's own questions, its doors' rewards among them: an offered door's occurrence is its source's. */
function owns(context: RunImportContext, facts: RoomFacts, reason: SemanticFinding): boolean {
  const occurrenceId = occurrenceIdOf(reason.origin);
  if (occurrenceId === facts.occurrenceId) return true;
  const offered =
    occurrenceId === undefined ? undefined : context.occurrences.offeredDoor(occurrenceId);
  return offered !== undefined && facts.visits.some((visit) => visit.index === offered.roomIndex);
}

/** Whether the walk reached the room's next entry save, or the record has none to reach. */
function nextEntered(context: RunImportContext, facts: RoomFacts): boolean {
  const next = facts.roomIndex + 1;
  return (
    next >= context.runFacts.roomCount ||
    entrySnapshot(context.assembly(), context.occurrences, next) !== undefined
  );
}

/**
 * What the record counts that a sequence does otherwise, by report area:
 * each conversion (`count` of them), each purchase and rush, each fountain or
 * rack use, and every recorded use of a pickup the room offers. Empty when
 * the sequence does all of it.
 */
function uncountedFacts(
  context: RunImportContext,
  facts: RoomFacts,
  tally: Tally,
  rootLeft: ReadonlyMap<string, number>,
  /** The room live in the current state, where the caller holds it. */
  current?: LiveRoom,
): readonly Uncounted[] {
  const uncounted: Uncounted[] = [];
  const conversions =
    Math.abs(tally.transforms - facts.artificer) + Math.abs(tally.goldifies - facts.timePiece);
  if (conversions > 0) uncounted.push({ area: 'conversion', count: conversions });
  for (const [key, recorded] of recordedPurchases(context, facts.occurrenceId))
    if (
      (tally.bought[key] ?? 0) !== recorded.bought ||
      (tally.rushed[key] ?? 0) !== recorded.rushed
    )
      uncounted.push({ area: key.startsWith(wellPurchaseKey('')) ? 'well' : 'shop', count: 1 });
  if (tally.refill?.bought === true && (tally.bought[REFILL_PURCHASE] ?? 0) !== 1)
    uncounted.push({ area: 'shop', count: 1 });
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  for (const [object, kind] of Object.entries(USED_OBJECTS) as [
    keyof typeof USED_OBJECTS,
    string,
  ][]) {
    const used =
      occurrence?.roomActions.order.some((reference) => reference.kind === kind) ?? false;
    const recorded =
      recordedObjectUses(
        context,
        facts.visits.map((visit) => visit.room),
        object,
      ) > 0;
    if (
      used !== recorded &&
      (used || hostsObject(context, facts.biomeKey, facts.occurrenceId, object))
    )
      uncounted.push({ area: object === 'fountain' ? 'fountain' : 'rack', count: 1 });
  }
  const pedestalTaken =
    occurrence?.roomActions.order.some(
      (reference) => reference.kind === 'interactInfernalContractPedestal',
    ) ?? false;
  if (pedestalTaken !== recordedPedestalTaken(context, facts.occurrenceId))
    uncounted.push({ area: 'shop', count: 1 });
  // The Well's and Pool's rerolls and the Pool's sales.
  const order = occurrence?.roomActions.order ?? [];
  const wellRerolls = Math.abs(
    stygianWellRerolls(order).length - featureRerolls(context, facts, 'well'),
  );
  if (wellRerolls > 0) uncounted.push({ area: 'well', count: wellRerolls });
  const pool = poolRecord(context, facts.biomeKey, facts.occurrenceId);
  const poolActions =
    Math.abs(purgingPoolRerolls(order).length - featureRerolls(context, facts, 'pool')) +
    Math.abs(
      order.filter((reference) => reference.kind === 'sellPurgingPoolTrait').length -
        (pool === undefined ? 0 : pool.list.filter((entry) => entry.sold).length + pool.earlier),
    );
  if (poolActions > 0) uncounted.push({ area: 'pool', count: poolActions });
  const left = usesLeft(context, facts);
  const overused = [...left].filter(
    ([name, count]) => count < 0 && count < (rootLeft.get(name) ?? 0),
  ).length;
  // A pickup left in the room is one the record used no more of; a Sea Star duplicate left
  // there is a copy the record does not count, however many uses of its object remain.
  const live =
    current ??
    liveRoomForProjectEvaluationAssembly(context.catalog, context.assembly(), facts.address);
  const unused = (live?.leftBehind ?? []).filter((pickup) => {
    if (
      pickup.reference.kind === 'interactAcquisitionEntry' &&
      pickup.reference.entryKey === SEA_STAR_DUPLICATE_ENTRY_KEY
    )
      return true;
    if (keptPickup(pickup)) return false;
    const name = pickupName(context, pickup);
    return name !== undefined && (left.get(name) ?? 0) > 0;
  }).length;
  if (overused + unused > 0) uncounted.push({ area: 'reward', count: overused + unused });
  // A use of an object the refill may be that nothing else in the room explains is the refill's.
  if (tally.refill !== undefined && tally.refill.names.some((name) => (left.get(name) ?? 0) > 0))
    uncounted.push({ area: 'shop', count: 1 });
  if (tally.copies < facts.copies)
    uncounted.push({ area: 'reward', count: facts.copies - tally.copies, copies: true });
  if (tally.presses !== facts.presses)
    uncounted.push({
      area: 'reroll',
      count: Math.abs(facts.presses - tally.presses),
      presses: true,
    });
  return uncounted;
}

/** The acquisitions whose pickup Sea Star copied in an occurrence, by their duplicate's site. */
function copiedSources(occurrence: RoomOccurrence | undefined): readonly string[] {
  return Object.entries(occurrence?.acquisitionSites ?? {})
    .filter(([, site]) => site?.pickupEntries?.[SEA_STAR_DUPLICATE_ENTRY_KEY] != null)
    .map(([siteKey]) => siteKey)
    .sort();
}

/** An occurrence without Sea Star's copies: their sites and the rows taking them. */
function withoutCopies(occurrence: RoomOccurrence | undefined): RoomOccurrence | undefined {
  if (occurrence === undefined) return undefined;
  const copied = new Set(copiedSources(occurrence));
  return {
    ...occurrence,
    acquisitionSites: Object.fromEntries(
      Object.entries(occurrence.acquisitionSites ?? {}).filter(([siteKey]) => !copied.has(siteKey)),
    ),
    roomActions: {
      ...occurrence.roomActions,
      order: occurrence.roomActions.order.filter(
        (reference) =>
          reference.kind !== 'interactAcquisitionEntry' || !copied.has(reference.siteKey),
      ),
    },
  };
}

/** A leaf's authored room in no order, with and without Sea Star's copies where it holds any. */
function visibleRecord(
  occurrence: RoomOccurrence | undefined,
  copied: boolean,
): Pick<RoomLeaf, 'visible' | 'copies' | 'copyFree'> {
  const visible = roomRecordKey(occurrence);
  return copied
    ? {
        visible,
        copies: JSON.stringify(copiedSources(occurrence)),
        copyFree: roomRecordKey(withoutCopies(occurrence)),
      }
    : { visible, copies: '[]', copyFree: visible };
}

/**
 * An occurrence's authored record with its actions in no order and its keys
 * sorted: sites added in another order are the same record.
 */
function roomRecordKey(occurrence: object | undefined): string {
  if (occurrence === undefined) return '';
  const { roomActions, ...rest } = occurrence as {
    readonly roomActions?: { readonly order: readonly RoomActionReference[] };
  };
  return canonicalText([
    rest,
    (roomActions?.order ?? []).map((reference) => roomActionKey(reference)).sort(),
  ]);
}

/** The room's authored action order. */
function actionOrder(context: RunImportContext, facts: RoomFacts): string {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  return JSON.stringify((occurrence?.roomActions.order ?? []).map(roomActionKey));
}

/**
 * What another order of a node's actions could change: the exit state the room
 * leaves and the plan's findings.
 */
function orderOutcome(context: RunImportContext, facts: RoomFacts): string {
  return JSON.stringify([
    stateFingerprint(context, facts, 'beforeRoomExit') ?? null,
    context
      .assembly()
      .evaluation.findings.map((finding) => `${finding.code} ${semanticAddressKey(finding.origin)}`)
      .sort(),
  ]);
}

/**
 * The state a node stands in: the room's authored record with its actions in
 * no order, the walk's issue and frontier, the record facts the path spent and
 * its World Shop Travel Deal refill's decision with the domain the first
 * purchase gave it. Gold, which the first purchase's discount also sets, is not
 * in it: the search does not judge gold.
 */
function nodeKey(
  context: RunImportContext,
  facts: RoomFacts,
  tally: Tally,
  frontier: number | undefined,
): string {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  const reason = context.assembly().evaluation.issue?.reasons[0];
  return JSON.stringify([
    roomRecordKey(occurrence),
    frontier,
    reason === undefined ? null : [reason.code, semanticAddressKey(reason.origin)],
    tally.transforms,
    tally.goldifies,
    // Purchases in no order: keyed in the order they were made, two orders of one state differ.
    canonicalText(tally.bought),
    canonicalText(tally.rushed),
    tally.draws.map((draw) => `${draw.storeKey}:${draw.rewardType}`).sort(),
    tally.refill === undefined ? null : [tally.refill.bought, [...tally.refill.names].sort()],
    [...tally.cages].sort(),
    tally.copies,
    canonicalText(tally.twists),
    tally.poolPinned === true,
  ]);
}

/**
 * The sequence to author: the first the next entry save accepts that does
 * what the record counts; without a save to judge it, the first that does
 * what the record counts. `resolved` is false when no sequence fits, and the
 * one leaving the fewest of the record's counts undone stands in.
 */
export function chooseRoomSequence(leaves: readonly RoomLeaf[]):
  | {
      readonly chosen: RoomLeaf;
      readonly resolved: boolean;
      /** Other fitting sequences that leave another exit state. */
      readonly otherStates: readonly RoomLeaf[];
      /** Other fitting sequences that leave the same exit state by a different play. */
      readonly otherPlays: readonly RoomLeaf[];
    }
  | undefined {
  const anyChecked = leaves.some((leaf) => leaf.checked);
  const fitting = leaves.filter(
    (leaf) => leaf.counted && (anyChecked ? leaf.accepted : !leaf.checked),
  );
  // The save accepts no sequence doing all the record counts: one it accepts, reporting what
  // the plan could not do, before one that does the counts the save refuses; else the one
  // leaving the fewest of the record's counts undone.
  const accepted = leaves.find((leaf) => leaf.accepted);
  // The stand-in leaves the fewest of the record's counts besides presses undone; a press's
  // door and the draw it replaced are guessed, so among those, one pressing nothing comes first.
  const undoneBesidesPresses = (leaf: RoomLeaf) =>
    leaf.uncounted.reduce((total, entry) => total + (entry.presses === true ? 0 : entry.count), 0);
  const pressing = (leaf: RoomLeaf) => ((leaf.presses ?? 0) > 0 ? 1 : 0);
  const closer = (leaf: RoomLeaf, other: RoomLeaf) =>
    (undoneBesidesPresses(leaf) - undoneBesidesPresses(other) || pressing(leaf) - pressing(other)) <
    0;
  const closest = leaves.reduce<RoomLeaf | undefined>(
    (best, leaf) => (best === undefined || closer(leaf, best) ? leaf : best),
    undefined,
  );
  const chosen = fitting[0] ?? accepted ?? closest;
  if (chosen === undefined) return undefined;
  // Which of several pickups Sea Star copied is no saved fact: a sequence that differs from one
  // copying what the chosen one copies only in its copies is no other play.
  const fits = fitting.filter(
    (leaf) =>
      leaf.copies === chosen.copies ||
      !fitting.some((other) => other.copyFree === leaf.copyFree && other.copies === chosen.copies),
  );
  const firstOf = (key: (leaf: RoomLeaf) => string) => (leaf: RoomLeaf, index: number) =>
    fits.findIndex((other) => key(other) === key(leaf)) === index;
  return {
    chosen,
    resolved: fitting.length > 0 || chosen === accepted,
    otherStates: fits.filter(
      (leaf, index) =>
        leaf.exitState !== chosen.exitState && firstOf((entry) => entry.exitState)(leaf, index),
    ),
    otherPlays: fits.filter(
      (leaf, index) =>
        leaf.exitState === chosen.exitState &&
        leaf.visible !== chosen.visible &&
        firstOf((entry) => entry.visible)(leaf, index),
    ),
  };
}

/** The commands of a sequence's moves and chosen values, in order. */
const sequenceCommands = (leaf: RoomLeaf): readonly ProjectCommand[] =>
  leaf.steps.flatMap((step) => (step.op === 'apply' ? step.commands : []));

/** The choices a sequence pinned, in order. */
const pinsOf = (leaf: Pick<RoomLeaf, 'steps'>): readonly Pin[] =>
  leaf.steps.flatMap((step) => (step.op === 'apply' && step.pin !== undefined ? [step.pin] : []));

/** Commands of other sequences the chosen one does not hold. */
const otherCommands = (chosen: RoomLeaf, others: readonly RoomLeaf[]) => {
  const own = new Set(sequenceCommands(chosen).map((command) => JSON.stringify(command)));
  return others.flatMap((leaf) =>
    sequenceCommands(leaf).filter((command) => !own.has(JSON.stringify(command))),
  );
};

type RoomEntry = Omit<RunImportReportEntry, 'record'>;

/**
 * What a room's search leaves the record unable to settle: a search stopped
 * at its guard, no fitting sequence, a value the record does not name, other
 * fitting sequences leaving another exit state, and the same exit state
 * reached by another play: each wheel side it differs on, another set of
 * actions or another order of them.
 */
export function roomSearchEntries(
  room: OccurrenceAddress,
  search: Pick<RoomMoves, 'capped' | 'reordered'>,
  choice: ReturnType<typeof chooseRoomSequence>,
): readonly RoomEntry[] {
  const entries: RoomEntry[] = [];
  if (search.capped)
    entries.push({ area: 'roomActionOrder', reason: 'searchCapped', address: room });
  // A room no sequence passes is left to the walk: its next entry save's verdict, or the
  // walk's stop, reports it.
  if (choice === undefined) return entries;
  const { chosen } = choice;
  // Copies Sea Star made that no sequence places are reported with the composed room.
  const uncounted = chosen.uncounted.filter(
    (entry) => entry.copies !== true && entry.presses !== true,
  );
  // No sequence fits: the one standing in is an assumption, named by the record's counts it
  // leaves undone, whether or not a save judges the room.
  if (!choice.resolved) {
    if (uncounted.length === 0)
      entries.push({ area: 'roomActionOrder', reason: 'assumption', address: room });
    for (const { area, count } of uncounted)
      entries.push({ area, reason: 'assumption', address: room, ...(count > 1 ? { count } : {}) });
    return entries;
  }
  for (const { area, count } of uncounted)
    entries.push({ area, reason: 'refused', address: room, ...(count > 1 ? { count } : {}) });
  for (const step of chosen.steps) {
    if (step.op !== 'apply') continue;
    const unread = step.unread ?? step.drawn ?? (chosen.checked ? undefined : step.guess);
    if (unread !== undefined)
      entries.push({
        ...unread,
        reason: 'notInRecord',
        ...(step.commands[0] === undefined ? {} : { applied: step.commands[0] }),
      });
  }
  // Other fitting sequences buy the Travel Deal refill as another value; one that differs
  // from the chosen sequence in nothing else is reported with the refill alone.
  const refillOf = (leaf: RoomLeaf) =>
    leaf.steps.flatMap((step) =>
      step.op === 'apply' && step.refill !== undefined ? [step.refill] : [],
    )[0];
  const refill = refillOf(chosen);
  const refillOnly = (leaf: RoomLeaf) =>
    refill !== undefined &&
    refillOf(leaf) !== undefined &&
    otherCommands(chosen, [leaf]).every(
      (command) =>
        command.kind === 'ReplaceShopOfferOption' &&
        command.offer.offerKey === TRAVEL_DEAL_REFILL_ENTRY_KEY,
    );
  // One that differs only in a pinned choice is reported with that choice (`pinEntries`).
  const pinOnly = (leaf: RoomLeaf) =>
    otherCommands(chosen, [leaf]).length === 0 &&
    otherCommands(leaf, [chosen]).length === 0 &&
    JSON.stringify(pinsOf(leaf)) !== JSON.stringify(pinsOf(chosen));
  const otherStates = choice.otherStates.filter((leaf) => !refillOnly(leaf) && !pinOnly(leaf));
  const otherPlays = choice.otherPlays.filter((leaf) => !refillOnly(leaf) && !pinOnly(leaf));
  if (refill !== undefined) {
    const seen = new Set([JSON.stringify(refill)]);
    const alternatives = [...choice.otherStates, ...choice.otherPlays].flatMap((leaf) => {
      const other = refillOf(leaf);
      const key = JSON.stringify(other);
      if (other === undefined || seen.has(key)) return [];
      seen.add(key);
      return [other];
    });
    if (alternatives.length > 0)
      entries.push({
        area: 'shop',
        reason: 'assumption',
        address: refill.offer,
        applied: refill,
        alternatives,
      });
  }
  if (otherStates.length > 0)
    entries.push({
      area: 'roomActionOrder',
      reason: 'assumption',
      address: room,
      alternatives: otherCommands(chosen, otherStates),
    });
  const readingKey = (pick: WheelPick | undefined) =>
    pick === undefined ? '' : `${pick.offerCount}:${pick.pickedOfferIndex}`;
  const sides = new Map<string, Map<string, WheelPick>>();
  for (const leaf of otherPlays)
    for (const [wheelKey, pick] of Object.entries(leaf.picks))
      if (readingKey(pick) !== readingKey(chosen.picks[wheelKey]))
        sides.set(
          wheelKey,
          (sides.get(wheelKey) ?? new Map<string, WheelPick>()).set(readingKey(pick), pick),
        );
  const biome = createBiomeAddress(room.routeKey, room.biomeKey);
  for (const [wheelKey, others] of sides) {
    const wheel = createRewardWheelAddress(biome, room.occurrenceId, wheelKey);
    const own = chosen.picks[wheelKey]!;
    const count = (offerCount: number): ProjectCommand => ({
      kind: 'ReplaceRewardWheelOfferCount',
      wheel,
      offerCount,
    });
    const pick = (pickedOfferIndex: number): ProjectCommand => ({
      kind: 'ReplaceRewardWheelPicked',
      wheel,
      pickedOfferIndex,
    });
    // Each alternative applies to the chosen wheel: its offer count first where it differs.
    entries.push({
      area: 'wheel',
      reason: 'assumption',
      address: wheel,
      applied:
        own.offerCount === 1 && [...others.values()].some((other) => other.offerCount !== 1)
          ? count(1)
          : pick(own.pickedOfferIndex),
      alternatives: [...others.values()].flatMap((other) => [
        ...(other.offerCount === own.offerCount ? [] : [count(other.offerCount)]),
        ...(other.offerCount === 1 ? [] : [pick(other.pickedOfferIndex)]),
      ]),
    });
  }
  // Another play on the same sides, or a state the chosen sequence passed that
  // another order of the same moves also reached, leaving another outcome.
  const samePicks = otherPlays.filter((leaf) =>
    Object.entries(leaf.picks).every(
      ([wheelKey, pick]) => readingKey(pick) === readingKey(chosen.picks[wheelKey]),
    ),
  );
  if (samePicks.length > 0 || chosen.nodes.some((key) => search.reordered.has(key))) {
    const alternatives = otherCommands(chosen, samePicks);
    entries.push({
      area: 'roomActionOrder',
      reason: 'assumption',
      address: room,
      ...(alternatives.length === 0 ? {} : { alternatives }),
    });
  }
  return entries;
}

/** Each Sea Star copy the record counts in the room that the composed room does not hold. */
function unplacedCopies(context: RunImportContext, facts: RoomFacts): readonly RoomEntry[] {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  if (occurrence === undefined || facts.copies === 0) return [];
  const placed = copiedSources(occurrence).length;
  if (placed >= facts.copies) return [];
  const reason = unplacedCopyReason(context, facts.biomeKey, occurrence);
  return Array.from({ length: facts.copies - placed }, () => ({
    area: 'reward' as const,
    reason,
    address: facts.address,
  }));
}

/**
 * Each Sea Star copy whose object the room collected more pickups of than it
 * copied, counting only pickups the engine lets Sea Star copy (a bought one is
 * not): which of them was copied is no saved fact.
 */
function tiedCopies(context: RunImportContext, facts: RoomFacts): readonly RoomEntry[] {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    facts.biomeKey,
    facts.occurrenceId,
  );
  if (occurrence === undefined || facts.copies === 0) return [];
  const copied = new Map<string, number>();
  const sources = new Map<string, number>();
  const copies: {
    readonly name: string;
    readonly command: ProjectCommand;
    readonly address: SemanticAddress;
  }[] = [];
  for (const source of collectedSources(context, facts.biomeKey, occurrence)) {
    const owner = source.acquisition.owner;
    if (owner.kind === 'acquisitionEntry' && owner.entryKey === SEA_STAR_DUPLICATE_ENTRY_KEY)
      continue;
    const name = pickupUseNameOf(context, source.acquisition, source.reward.offer);
    if (name === undefined) continue;
    const copy =
      occurrence.acquisitionSites?.[seaStarDuplicateSiteKey(source.acquisition)]?.pickupEntries?.[
        SEA_STAR_DUPLICATE_ENTRY_KEY
      ] != null;
    if (!copy && !seaStarCopyable(context, source.acquisition)) continue;
    sources.set(name, (sources.get(name) ?? 0) + 1);
    if (!copy) continue;
    copied.set(name, (copied.get(name) ?? 0) + 1);
    copies.push({
      name,
      address: source.acquisition,
      command: { kind: 'ReplaceSeaStarResult', acquisition: source.acquisition, procced: true },
    });
  }
  return copies.flatMap(({ name, address, command }): RoomEntry[] =>
    (copied.get(name) ?? 0) < (sources.get(name) ?? 0)
      ? [{ area: 'reward', reason: 'assumption', address, applied: command }]
      : [],
  );
}

/** Whether the engine lets Sea Star copy a pickup, as its `seaStar` picker offers. */
function seaStarCopyable(context: RunImportContext, acquisition: AcquisitionRoleAddress): boolean {
  const evaluation = context.candidates().evaluate({ kind: 'acquisitionConversion', acquisition });
  return evaluation.kind === 'acquisitionConversion' && evaluation.result.seaStarSupported;
}

/** The untaken doors' cages a sequence drew, by door occurrence, in the order it drew them. */
function untakenCagesOf(
  leaf: Pick<RoomLeaf, 'steps'>,
): ReadonlyMap<string, readonly UntakenCage[]> {
  const cages = new Map<string, UntakenCage[]>();
  for (const step of leaf.steps)
    if (step.op === 'apply' && step.cage !== undefined)
      cages.set(step.cage.occurrenceId, [...(cages.get(step.cage.occurrenceId) ?? []), step.cage]);
  return cages;
}

/** Each untaken door's drawn cages with their slots, in no order, by door occurrence. */
type CageSlots = ReadonlyMap<string, string>;

function cageSlots(steps: readonly Step[]): CageSlots {
  return new Map(
    [...untakenCagesOf({ steps })].map(([door, cages]) => [
      door,
      JSON.stringify(cages.map((cage) => JSON.stringify(cage.command)).sort()),
    ]),
  );
}

/**
 * An untaken door's cages the record cannot settle: other fitting sequences
 * put its recorded rewards on other slots or draw others, or the chosen one
 * names a boon's god no save shows. Each door is reported at the first cage
 * the chosen sequence drew, with the other draws as alternatives; another
 * slot order of the same draws is the same saved state, searched once.
 */
function untakenCageEntries(
  search: RoomMoves,
  choice: ReturnType<typeof chooseRoomSequence>,
): readonly RoomEntry[] {
  if (choice === undefined) return [];
  const fits = search.leaves.filter(
    (leaf) => leaf.counted && (choice.chosen.checked ? leaf.accepted : !leaf.checked),
  );
  const slotted = (cages: readonly UntakenCage[] | undefined) =>
    JSON.stringify((cages ?? []).map((cage) => JSON.stringify(cage.command)).sort());
  const drawn = (cages: readonly UntakenCage[] | undefined) =>
    JSON.stringify((cages ?? []).map((cage) => JSON.stringify(cage.command.value)).sort());
  return [...untakenCagesOf(choice.chosen)].flatMap(([occurrenceId, cages]): RoomEntry[] => {
    const others = fits.map((leaf) => untakenCagesOf(leaf).get(occurrenceId));
    // A sequence dropped for reaching a state the chosen one passed in other slots is one too.
    const reslotted =
      others.some((other) => slotted(other) !== slotted(cages)) ||
      choice.chosen.nodes.some((key) => search.reslotted.get(key)?.has(occurrenceId) === true);
    const alternatives = others.filter(
      (other, index) =>
        drawn(other) !== drawn(cages) &&
        others.findIndex((first) => drawn(first) === drawn(other)) === index,
    );
    const recorded = cages.every((cage) => cage.recorded);
    const assumed =
      search.capped ||
      (recorded
        ? reslotted
        : alternatives.length > 0 ||
          cages.some((cage) => offerGod(cage.command.value) !== undefined));
    if (!assumed) return [];
    return [
      {
        area: 'fields',
        reason: 'assumption',
        address: cages[0]!.command.reward,
        applied: cages[0]!.command,
        ...(alternatives.length === 0
          ? {}
          : {
              alternatives: alternatives.flatMap((other) =>
                (other ?? []).map((cage) => cage.command),
              ),
            }),
      },
    ];
  });
}

/**
 * Composes one record room by its search: the chosen sequence is authored by
 * replaying its steps, and what the record cannot settle is reported. A room
 * the replay composed otherwise than the sequence its search judged is an
 * assumption; returns whether the composed room is the judged one.
 */
export function composeRoom(
  context: RunImportContext,
  roomIndex: number,
  options: RoomSearchOptions = {},
): boolean {
  const facts = roomFacts(context, roomIndex);
  const { search, choice, fallbacks } = fittingSearch(context, roomIndex, options);
  // A value the record does not hold is never authored where no save can judge it: the
  // sequence is authored up to it, and the walk stops at its question, as it does for any
  // answer only a save could choose.
  const steps = choice?.chosen.steps ?? [];
  const guess = choice?.chosen.checked
    ? -1
    : steps.findIndex(
        (step) => step.op === 'apply' && (step.unread !== undefined || step.guess !== undefined),
      );
  replaySteps(context, facts, guess < 0 ? steps : steps.slice(0, guess), true);
  if (guess >= 0) {
    for (const entry of pinEntries(context, roomIndex, search, choice, guess)) context.note(entry);
    return true;
  }
  // A step the replay could not apply leaves the room as the walk's readings authored it.
  const judged =
    choice === undefined ||
    visibleRecord(
      authoredOccurrence(context.assembly().project, facts.biomeKey, facts.occurrenceId),
      facts.copies > 0,
    ).copyFree === choice.chosen.copyFree;
  // The room's conversions are placed once a fitting sequence holds them, or the sequence
  // standing in for none does every conversion the record counts.
  if (
    choice !== undefined &&
    (choice.resolved || !choice.chosen.uncounted.some((entry) => entry.area === 'conversion'))
  )
    for (const { index } of facts.visits) context.used.add(`conversion:${index}`);
  for (const entry of [
    ...untakenCageEntries(search, choice),
    ...fallbacks,
    ...roomSearchEntries(facts.address, search, choice),
    ...tiedCopies(context, facts),
    ...unplacedCopies(context, facts),
    ...pressEntries(facts, search, choice),
    ...(judged
      ? []
      : [
          {
            area: 'roomActionOrder' as const,
            reason: 'assumption' as const,
            address: facts.address,
          },
        ]),
  ])
    context.note({ ...entry, record: recordAt(roomIndex) });
  for (const entry of pinEntries(context, roomIndex, search, choice)) context.note(entry);
  for (const { index } of facts.visits) context.used.add(`rerolls:${index}`);
  return judged;
}

/**
 * What the record counts of the room's door, cage and wheel presses that the
 * chosen sequence does otherwise. Once the next entry save holds the pool, its
 * spends count presses a gain hid from the record. Presses the sequence could
 * not make are unsupported, and a mismatch where no sequence made them; presses
 * it made are an assumption where another fit pressed otherwise, or wherever
 * a press redrew a door, cage or wheel offer, whose replaced value no save shows.
 */
function pressEntries(
  facts: RoomFacts,
  search: RoomMoves,
  choice: ReturnType<typeof chooseRoomSequence>,
): readonly RoomEntry[] {
  const chosen = choice?.chosen;
  const placed = chosen?.presses ?? 0;
  const pool = chosen?.poolAhead === undefined ? undefined : placed + chosen.poolAhead;
  if (facts.presses === 0 && placed === 0 && (pool ?? 0) <= 0) return [];
  const unsupported = (count: number): RoomEntry[] =>
    Array.from({ length: Math.max(count, 0) }, () => ({
      area: 'reroll' as const,
      reason: 'unsupportedArea' as const,
    }));
  const mismatch = (expected: number, actual: number): RoomEntry => ({
    area: 'reroll',
    reason: 'mismatch',
    mismatch: { field: 'rerolls', expected: String(expected), actual: String(actual) },
  });
  // The recorder saw a spend the plan's pool does not miss.
  if (pool !== undefined && pool <= 0 && facts.presses > 0)
    return [mismatch(facts.presses, pool), ...unsupported(facts.presses)];
  const expected = pool ?? facts.presses;
  if (placed < expected) {
    const reached = Math.max(0, ...search.leaves.map((leaf) => leaf.presses ?? 0));
    return [
      ...(reached < expected ? [mismatch(expected, reached)] : []),
      ...unsupported(Math.max(expected, facts.presses) - placed),
    ];
  }
  if (chosen === undefined || placed === 0) return [];
  // Pressed otherwise: another target or place; another drawn value is the stores' to judge.
  const pressSteps = (leaf: RoomLeaf) =>
    JSON.stringify(
      leaf.steps.flatMap((step) => {
        const press = step.op === 'apply' ? step.commands[0] : undefined;
        return press?.kind === 'InsertReroll' ? [[canonicalText(press.target), press.index]] : [];
      }),
    );
  const fits = search.leaves.filter(
    (leaf) => leaf.counted && (chosen.checked ? leaf.accepted : !leaf.checked),
  );
  // The stores judge a replaced draw's type, not its value within the type, as which god's Boon.
  const redrawn = chosen.steps.some(
    (step) => step.op === 'apply' && step.commands[0]?.kind === 'InsertReroll',
  );
  return search.capped || redrawn || fits.some((leaf) => pressSteps(leaf) !== pressSteps(chosen))
    ? [{ area: 'reroll', reason: 'assumption', address: facts.address }]
    : [];
}

/**
 * The pinned choices of the chosen sequence (through the steps `replayed`)
 * that another fitting sequence took otherwise, each reported by its own
 * reading. A lock host no door set fits stops the plan before the room.
 */
function pinEntries(
  context: RunImportContext,
  roomIndex: number,
  search: RoomMoves,
  choice: ReturnType<typeof chooseRoomSequence>,
  replayed?: number,
): readonly RunImportReportEntry[] {
  if (choice === undefined) return [];
  const locked = search.leaves.filter((leaf) =>
    pinsOf(leaf).some((pin) => pin.kind === 'lockedDoors'),
  );
  // Only a lock host none of whose door sets the engine locks and presses stops the plan; a
  // room failing otherwise is reported by its own mismatch, with the set it took.
  if (!choice.resolved && locked.length > 0 && locked.every((leaf) => leaf.lockRefused === true))
    context.halt({ area: 'lockedDoors', code: 'lockedDoorFight', record: recordAt(roomIndex) });
  if (!choice.resolved || !choice.chosen.checked) {
    // No save judges the way a pressed switch's room went: the press is reported without one.
    const steps = { ...choice.chosen, steps: choice.chosen.steps.slice(0, replayed) };
    return pinsOf(steps).flatMap((pin): RunImportReportEntry[] => {
      if (pin.kind === 'lockedDoors') {
        if (choice.resolved) return [];
        // No sequence fits: the door set taken stands in, an assumption.
        const others = new Map<string, readonly string[]>();
        for (const leaf of locked)
          for (const other of pinsOf(leaf))
            if (other.kind === 'lockedDoors' && other.key !== pin.key && !leaf.lockRefused)
              others.set(other.key, other.exitKeys);
        const entry = lockedDoorsEntry(context, roomIndex, pin.exitKeys, [...others.values()]);
        return entry === undefined ? [] : [{ ...entry, reason: 'assumption' }];
      }
      const entry =
        pin.kind === 'challengeSwitch'
          ? challengeSwitchEntry(context, roomIndex, pin.candidate, [])
          : undefined;
      if (entry === undefined) return [];
      const { applied: _applied, ...unapplied } = entry;
      void _applied;
      return [unapplied];
    });
  }
  const fits = search.leaves.filter(
    (leaf) => leaf.counted && (choice.chosen.checked ? leaf.accepted : !leaf.checked),
  );
  return pinsOf(choice.chosen).flatMap((pin): RunImportReportEntry[] => {
    const others = new Map<string, Pin>();
    for (const leaf of fits)
      for (const other of pinsOf(leaf))
        if (other.kind === pin.kind && other.key !== pin.key) others.set(other.key, other);
    // The record shows a press, never what it started: the way taken is always reported.
    if (pin.kind === 'challengeSwitch') {
      const entry = challengeSwitchEntry(
        context,
        roomIndex,
        pin.candidate,
        [...others.values()].flatMap((other) =>
          other.kind === 'challengeSwitch' ? [other.candidate] : [],
        ),
      );
      return entry === undefined ? [] : [entry];
    }
    if (others.size === 0) return [];
    const entry =
      pin.kind === 'lockedDoors'
        ? lockedDoorsEntry(
            context,
            roomIndex,
            pin.exitKeys,
            [...others.values()].flatMap((other) =>
              other.kind === 'lockedDoors' ? [other.exitKeys] : [],
            ),
          )
        : pin.kind === 'twin'
          ? twinsEntry(context, pin.target, pin.door)
          : undefined;
    return entry === undefined ? [] : [entry];
  });
}

/**
 * The room's search, searched again without each prune that left no sequence
 * fitting, in turn: the save's trait stamps, whose reading of an action's
 * grant may not be the game's, then the dropping of repeated states, which
 * keeps only the first order to reach a state. A search that fits only past a
 * prune is reported, one assumption for each prune it went without.
 */
function fittingSearch(
  context: RunImportContext,
  roomIndex: number,
  options: RoomSearchOptions,
): {
  readonly search: RoomMoves;
  readonly choice: ReturnType<typeof chooseRoomSequence>;
  readonly fallbacks: readonly RoomEntry[];
} {
  const search = searchRoomMoves(context, roomIndex, options);
  const choice = chooseRoomSequence(search.leaves);
  const fallback: RoomEntry = {
    area: 'roomActionOrder',
    reason: 'assumption',
    address: roomFacts(context, roomIndex).address,
  };
  let last = search;
  let without: RoomSearchOptions = options;
  const passes: RoomEntry[] = [];
  const again = (next: RoomSearchOptions) => {
    without = { ...without, ...next };
    last = searchRoomMoves(context, roomIndex, without);
    passes.push(fallback);
    const nextChoice = chooseRoomSequence(last.leaves);
    return nextChoice?.resolved === true
      ? { search: last, choice: nextChoice, fallbacks: [...passes] }
      : undefined;
  };
  if (choice?.resolved === true) return { search, choice, fallbacks: [] };
  const unstamped = search.stampPruned > 0 ? again({ stampOrder: false }) : undefined;
  if (unstamped !== undefined) return unstamped;
  // Another order of the same moves can fit only where the save refused a play passing a state
  // that a later order reached: the save judges order, the record's counts do not.
  const orderRefused = last.leaves.some(
    (leaf) => leaf.checked && !leaf.accepted && leaf.nodes.some((key) => last.reordered.has(key)),
  );
  const unrepeated = orderRefused ? again({ dedupe: false }) : undefined;
  if (unrepeated !== undefined) return unrepeated;
  // The pool spent more than the record counts, as a gain hides a spend: those presses too.
  const spent = Math.max(
    0,
    ...search.leaves.map((leaf) => (leaf.presses ?? 0) + (leaf.poolAhead ?? 0)),
  );
  if (spent > roomFacts(context, roomIndex).presses) {
    const ahead = searchRoomMoves(context, roomIndex, { ...options, presses: spent });
    const aheadChoice = chooseRoomSequence(ahead.leaves);
    if (aheadChoice?.resolved === true)
      return { search: ahead, choice: aheadChoice, fallbacks: [] };
  }
  return { search, choice, fallbacks: [] };
}
