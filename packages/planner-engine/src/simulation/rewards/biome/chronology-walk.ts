import type { RoomDeparture } from '../../room-layout/derivation';
import type { Catalog } from '../../../catalog-schema';
import type { EncounterEntryVowRanks } from '../../arcana-fear';
import type { OccurrenceAddress, TargetAddress } from '../../../authored-project/addresses';
import type { ResourcePlacements, RouteLoadout } from '../../../authored-project/model';
import type { ResolvedRoutePosition } from '../../../authored-project/route-context';
import type {
  HermesShrineCandidateContext,
  RealizedHermesShrineTravelDealRefill,
} from '../../commerce/hermes-shrine';
import type { PurgingPoolAssessment } from '../../commerce/purging-pool';
import type {
  StygianWellActionCandidateContext,
  StygianWellEntryCandidateContext,
} from '../../commerce/stygian-well';
import type { PurchasePriceContextPublication } from '../../commerce/gold/price-context';
import type {
  GoldEventPublication,
  GoldMultipliers,
  GoldSpawnReading,
} from '../../commerce/gold/gain-context';
import type { KnownRoster } from '../../commerce/gold/known-roster';
import type { FeatureRollWalk } from '../../commerce/feature-rolls';
import type { HistoryEvent, HistoryStateView, ProgressiveRoomHistoryViews } from '../../history';
import type { ReachedHistoryRoomAction } from '../../history/model';
import type { CanonicalAuthoredRoom, CanonicalHubRoom } from '../../materialization';
import type { SemanticFinding } from '../../model';
import type { RewardBranchState } from '../branch-primitives';
import { BiomeRewardSimulationContractError } from './biome-contract';
import type { ShipLifecycleCandidateContext } from '../lifecycle-artifacts';
import type { WellRefillRealization } from '../model';
import type { OfferProcessingPeer } from '../offer-generation';
import type { createRunStateDerivationCache, RunStateSnapshot } from '../run-state';
import type { ChronologyAccumulator, ChronologyEmission } from './chronology-accumulator';
import type { BiomeRewardHistory, BiomeRewardSnapshot } from './evaluation-contract';
import type { PendingHubBoardGeneration } from './generation/emissions';
import type { TargetGenerationFrontier } from './generation/target-generation-completed';
import type { PreparedRewardEvaluationInputs } from './prepared-inputs';

/** The fixed inputs every seam handler of one biome walk reads. */
export interface ChronologyWalkContext {
  readonly catalog: Catalog;
  readonly snapshot: BiomeRewardSnapshot;
  readonly rooms: ReadonlyMap<string, CanonicalAuthoredRoom | CanonicalHubRoom>;
  readonly views: ReadonlyMap<string, ProgressiveRoomHistoryViews>;
  readonly routeLoadout: RouteLoadout;
  readonly enteredBiomeCount: number;
  readonly fullRunBiomeCount: number;
  readonly routePosition: ResolvedRoutePosition;
  readonly resourcePlacements: ResourcePlacements;
  readonly resourceFindings: readonly SemanticFinding[];
  readonly authoredSeaStarDuplicateSiteKeys: ReadonlySet<string>;
  readonly history: BiomeRewardHistory;
  /** The room actions the lifecycle walk reached, placed in that history. */
  readonly reachedActions: readonly ReachedHistoryRoomAction[];
  /** The reached room actions by the history sequence their contact is read at. */
  readonly reachedActionsBySequence: ReadonlyMap<number, readonly ReachedHistoryRoomAction[]>;
  readonly prepared: PreparedRewardEvaluationInputs;
  /** Sources whose outgoing checkpoint creates a Hub instead of a reward batch. */
  readonly hubTakeoverSources: ReadonlySet<string>;
  /** Hub visit targets and entered local rooms that restore to an existing parent. */
  readonly hubRestoringSources: ReadonlySet<string>;
  /** The source of a prefix's blank exit-decision frontier. */
  readonly frontierSource: string | undefined;
  readonly chaosGateSourceOccurrenceIds: ReadonlySet<string>;
  readonly ixionGeneratedChaosSourceOccurrenceIds: ReadonlySet<string>;
  /** Shared by every Run State capture of this walk. */
  readonly runStateDerivationCache: ReturnType<typeof createRunStateDerivationCache>;
  /** Ordered reads of what earlier seams accumulated. */
  readonly accumulated: Pick<
    ChronologyAccumulator,
    | 'derivedAcquisitionEntryFrontier'
    | 'acquisitionRoleFrontier'
    | 'gorgonPhaseCandidate'
    | 'findingEntries'
  >;
}

export interface HermesShrineRoomAssessment {
  readonly origin: OccurrenceAddress;
  readonly assessment: HermesShrineCandidateContext;
}

export interface PurgingPoolRoomAssessment {
  readonly origin: OccurrenceAddress;
  /** The entry list, assessed against the traits held on entry. */
  readonly assessment: PurgingPoolAssessment;
  /** Each listed trait's rarity on entry: a fountain use that changes one makes the list stale. */
  readonly entryRarities: Readonly<Record<string, string | undefined>>;
  /** The list the Pool regenerates when the fountain use made the entry list stale. */
  readonly refresh?: PurgingPoolAssessment;
  /** The fountain use judged the entry list, stale or not. */
  readonly fountainJudged?: boolean;
  /** Each reached reroll's list, assessed at the reroll, by its id. */
  readonly rolls?: Readonly<
    Record<
      string,
      {
        readonly offeredSlotKeys: readonly import('../../../authored-project/model').PurgingPoolSlotKey[];
        readonly assessment: PurgingPoolAssessment;
        /** The traits on show just before the reroll when the game bans one of them. */
        readonly shownTraitKeys?: readonly string[];
      }
    >
  >;
}

export interface StygianWellRoomAssessment {
  readonly origin: OccurrenceAddress;
  readonly entry: StygianWellEntryCandidateContext;
  /** Each reached purchase's and reroll's assessment, in chronological order. */
  readonly actions: readonly StygianWellActionCandidateContext[];
}

/** A recorded phase's known roster, or why deriving it broke a contract. */
export type GoldRecordedRoster =
  | { readonly encounterKey: string; readonly roster: KnownRoster }
  | { readonly encounterKey: string; readonly fault: string };

/** Where a new action of an entered room would settle: the state there and the history it follows. */
export interface RoomActionPoint {
  /** The last history event settled at the point. */
  readonly historySequence: number;
  readonly branch: RewardBranchState;
  /** Whether a paid purchase of the room already settled there. */
  readonly paidPurchase: boolean;
  /** The room's Stygian Well roll state there. */
  readonly stygianWell?: FeatureRollWalk;
  /** The room's Pool of Purging roll state there. */
  readonly purgingPool?: FeatureRollWalk;
}

/** The walk state carried between seams; replaced, never mutated. */
export interface ChronologyWalkState {
  /** The one reached state, or none once a block stopped the walk. */
  readonly branch: RewardBranchState | undefined;
  /** A required item left unplaced stops the walk before this sequence, its deadline. */
  readonly haltBefore?: number;
  readonly stygianWellAssessments: ReadonlyMap<string, StygianWellRoomAssessment>;
  /** Each entered room's departure facts, its settled flip, by room. */
  readonly roomDepartures: ReadonlyMap<string, RoomDeparture>;
  /** Each reached switch host's entry assessment, by room. */
  readonly challengeSwitchAssessments: ReadonlyMap<
    string,
    import('../../commerce/challenge-switch').ChallengeSwitchEntryAssessment
  >;
  /** Each reached observed switch's encounter, prepared at its room's entry, by room. */
  readonly challengeSwitchEncounters: ReadonlyMap<
    string,
    import('../../encounters/challenge-switch').PreparedChallengeSwitchEncounter
  >;
  /** Each entered room whose doors can lock, by room. */
  readonly enteredLockHosts: ReadonlySet<string>;
  /** Each reached locked door's press and its fight, prepared at the press, by action. */
  readonly unlockExitEncounters: ReadonlyMap<
    string,
    import('../../encounters/unlock-exit').PreparedUnlockExitEncounter
  >;
  readonly wellRefillRealizations: ReadonlyMap<string, WellRefillRealization>;
  /** Each reached purchase's price context in settlement order, by owner. */
  readonly purchasePriceContexts: ReadonlyMap<string, PurchasePriceContextPublication>;
  /** Rooms where a paid purchase already settled (native `CurrentRoom.FirstPurchase`). */
  readonly paidPurchaseRooms: ReadonlySet<string>;
  /** Each Steady Growth and Embryo landing reached so far, by its outcome address. */
  readonly landedTimedOutcomes: ReadonlySet<string>;
  /** Each reached gold contact and door opening, in walk order. */
  readonly goldEvents: readonly GoldEventPublication[];
  /** The encounter each started phase resolved to, by `room::phase`, for its end-of-encounter gold. */
  readonly goldEncounterKeys: ReadonlyMap<string, string>;
  /**
   * The gold multipliers held at the door into each entered room, which native
   * reads when it draws the room's encounter stores; by room. A state holding
   * an unauthored multiplier keeps that reason instead.
   */
  readonly goldRoomEntryMultipliers: ReadonlyMap<string, GoldMultipliers | 'unresolved'>;
  /**
   * What a coin object spawning now would read, at each spawn contact: a
   * room's entry, latest encounter end and each phase's end (`room::entry`,
   * `room::encounterEnd`, `room::encounterEnd::<phase>`), a finished switch
   * challenge's end (`room::challengeEnd`) and a trait screen's close
   * (`trait::<offer>`). A state holding an unauthored multiplier keeps that
   * reason instead.
   */
  readonly goldSpawnReadings: ReadonlyMap<string, GoldSpawnReading | 'unresolved'>;
  /** Shared stores already paid by a phase that drains them; by `room::slot`. */
  readonly goldPaidSharedStores: ReadonlySet<string>;
  /** The fully determined roster each recorded phase fields, with its identity; by `room::phase`. */
  readonly goldEncounterRosters: ReadonlyMap<string, GoldRecordedRoster>;
  /**
   * Each room's normally completed encounters in order, with a known roster,
   * for its Medea and urn gold; by room.
   */
  readonly goldCompletedEncounters: ReadonlyMap<
    string,
    readonly (GoldRecordedRoster | { readonly encounterKey: string })[]
  >;
  readonly purgingPoolAssessments: ReadonlyMap<string, PurgingPoolRoomAssessment>;
  /** Each Well's and Pool's roll state as its room's actions settle, by room and feature. */
  readonly featureRolls: ReadonlyMap<string, FeatureRollWalk>;
  /**
   * The last reached point of each entered room's actions, where a new action
   * is appended; by room.
   */
  readonly roomActionEnds: ReadonlyMap<string, RoomActionPoint>;
  /**
   * The point each reached row of an entered room meets before it settles,
   * where a new action placed just before it would settle; by room, then row key.
   */
  readonly roomActionContacts: ReadonlyMap<string, ReadonlyMap<string, RoomActionPoint>>;
  /** Shrine-keyed Travel Deal refill domain, captured at the first rush made with the trait. */
  readonly hermesShrineTravelDealRefills: ReadonlyMap<string, RealizedHermesShrineTravelDealRefill>;
  /** Gorgon phases keyed `occurrence::phase`, shared by the outcome and settlement. */
  readonly eligibleGorgonPhases: ReadonlySet<string>;
  readonly blockedGorgonPhases: ReadonlySet<string>;
  readonly gorgonEvaluationBlocked: boolean;
  /** Offers the current batch generated, until the next batch replaces them. */
  readonly peers: readonly OfferProcessingPeer[];
  /** Each rerolled door's, cage's or wheel offer's current reward, by its generation peer origin. */
  readonly rerolledOffers: ReadonlyMap<
    string,
    import('../../../reward-kernel').ResolvedRewardOffer
  >;
  /**
   * Whether a held card enabled door rerolls when each room's doors, a ship
   * wheel's offers or the Hub board were assigned; the game flags them then.
   */
  readonly rerollsFlagged: ReadonlyMap<string, boolean>;
  /**
   * The Hub stay in progress, from the board's assignment or a restore until
   * the next departure: the visits returned before it and each board door's
   * settled current reward when it began, which the stay assigned.
   */
  readonly hubStay:
    | {
        readonly precedingVisitCount: number;
        readonly assigned: ReadonlyMap<
          string,
          import('../../../reward-kernel').ResolvedRewardOffer
        >;
      }
    | undefined;
  /**
   * One persistent Ephyra board-generation region. It starts from the
   * post-Hub-entry reward state and contains every open physical door,
   * independently from the later six-room visit chronology.
   */
  readonly pendingHubBoard: PendingHubBoardGeneration | undefined;
  /**
   * The latest outgoing checkpoint's target generation and per-target stores.
   * A batch's targets are all generated before the next outgoing checkpoint,
   * so each checkpoint replaces them.
   */
  readonly batchTargetGeneration:
    { readonly parentKey: string; readonly frontier: TargetGenerationFrontier } | undefined;
  readonly expectedStores: ReadonlyMap<string, string | undefined>;
  readonly hermesShrineAssessments: ReadonlyMap<string, HermesShrineRoomAssessment>;
  readonly shipLifecycleContexts: ReadonlyMap<string, ShipLifecycleCandidateContext>;
  /** The prepared state entering the current room's Overview. */
  readonly overviewEntry:
    { readonly roomKey: string; readonly branch: RewardBranchState | undefined } | undefined;
  /** Each entered room's vow ranks, which every phase's encounter composition reads. */
  readonly encounterEntryVowRanks: ReadonlyMap<string, EncounterEntryVowRanks>;
}

export function createChronologyWalkState(
  branch: RewardBranchState | undefined,
): ChronologyWalkState {
  return Object.freeze({
    branch,
    stygianWellAssessments: new Map(),
    roomDepartures: new Map(),
    challengeSwitchAssessments: new Map(),
    challengeSwitchEncounters: new Map(),
    enteredLockHosts: new Set<string>(),
    unlockExitEncounters: new Map(),
    wellRefillRealizations: new Map(),
    purchasePriceContexts: new Map(),
    paidPurchaseRooms: new Set<string>(),
    landedTimedOutcomes: new Set<string>(),
    goldEvents: Object.freeze([]),
    goldEncounterKeys: new Map(),
    goldRoomEntryMultipliers: new Map(),
    goldSpawnReadings: new Map(),
    goldPaidSharedStores: new Set<string>(),
    goldEncounterRosters: new Map(),
    goldCompletedEncounters: new Map(),
    purgingPoolAssessments: new Map(),
    featureRolls: new Map(),
    roomActionEnds: new Map(),
    roomActionContacts: new Map(),
    hermesShrineTravelDealRefills: new Map(),
    eligibleGorgonPhases: new Set<string>(),
    blockedGorgonPhases: new Set<string>(),
    gorgonEvaluationBlocked: false,
    peers: Object.freeze([]),
    rerolledOffers: new Map(),
    rerollsFlagged: new Map(),
    hubStay: undefined,
    pendingHubBoard: undefined,
    batchTargetGeneration: undefined,
    expectedStores: new Map(),
    hermesShrineAssessments: new Map(),
    shipLifecycleContexts: new Map(),
    overviewEntry: undefined,
    encounterEntryVowRanks: new Map(),
  });
}

/** Copies a keyed scratch map only when the key's value changes; undefined removes it. */
export function withKeyed<V>(
  map: ReadonlyMap<string, V>,
  key: string,
  value: V | undefined,
): ReadonlyMap<string, V> {
  if (value === undefined) {
    if (!map.has(key)) return map;
    const next = new Map(map);
    next.delete(key);
    return next;
  }
  if (map.has(key) && map.get(key) === value) return map;
  return new Map(map).set(key, value);
}

export function withMember(
  set: ReadonlySet<string>,
  key: string,
  member: boolean,
): ReadonlySet<string> {
  if (set.has(key) === member) return set;
  const next = new Set(set);
  if (member) next.add(key);
  else next.delete(key);
  return next;
}

/** The state a seam reaches; the walk stops before any event once none is reached. */
export function reachedBranch(state: ChronologyWalkState): RewardBranchState {
  if (state.branch === undefined)
    throw new BiomeRewardSimulationContractError(
      'a history event was walked with no reached state',
    );
  return state.branch;
}

export function withBranch(
  state: ChronologyWalkState,
  branch: RewardBranchState | undefined,
): ChronologyWalkState {
  return branch === state.branch ? state : Object.freeze({ ...state, branch });
}

export interface RunStateCheckpointRequest {
  readonly owner: RunStateSnapshot['owner'];
  readonly room: CanonicalAuthoredRoom | CanonicalHubRoom;
  readonly view: HistoryStateView;
  /** Defaults to the state the capture runs against. */
  readonly branch?: RewardBranchState;
}

/**
 * One seam's result, applied in order: leading emissions, a Run State capture
 * against the state the seam received, the target-slot history, the next
 * state, a capture against that next state, then the remaining emissions.
 */
export interface ChronologySeamStep {
  readonly leadingEmissions?: readonly ChronologyEmission[];
  readonly runStateCheckpoint?: RunStateCheckpointRequest & {
    readonly against: 'received' | 'next';
  };
  readonly targetHistoryCheckpoint?: {
    readonly origin: TargetAddress;
    readonly historySequence: number;
    readonly branch: RewardBranchState | undefined;
  };
  readonly state: ChronologyWalkState;
  readonly emissions: readonly ChronologyEmission[];
}

export type SeamEvent<K extends HistoryEvent['kind']> = Extract<HistoryEvent, { readonly kind: K }>;

export type ChronologySeamHandler<K extends HistoryEvent['kind']> = (
  context: ChronologyWalkContext,
  state: ChronologyWalkState,
  event: SeamEvent<K>,
) => ChronologySeamStep;

/** The key a reroll's flagging is recorded under: the doors' room, a wheel, or the Hub. */
export function rerollFlagKey(ownerKey: string, wheelKey?: string): string {
  return wheelKey === undefined ? ownerKey : `${ownerKey}::${wheelKey}`;
}
