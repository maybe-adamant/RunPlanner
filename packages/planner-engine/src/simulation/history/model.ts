import type { BiomeTransitionCounterAxis, EncounterPhaseKind } from '../../catalog-schema';
import type {
  AdditionalExitAddress,
  BiomeAddress,
  ExitDecisionAddress,
  HubDecisionAddress,
  HubFountainAddress,
  HubRoomAddress,
  HubSlotAddress,
  HubVisitAddress,
  LocalVisitSlotAddress,
  PhantomExitAddress,
  TargetAddress,
} from '../../authored-project/addresses';
import type { RoomHistoryOrigin, RoomLifecycleEvent } from '../lifecycle';

interface HistoryEventBase {
  readonly sequence: number;
}

export type RoomCreationSource =
  | 'additionalExit'
  | 'biomeEntry'
  | 'generatedTarget'
  | 'hubTarget'
  | 'hubDecision'
  | 'layoutCompletion'
  | 'localVisit';

export interface BiomeStartedHistoryEvent extends HistoryEventBase {
  readonly kind: 'biomeStarted';
  readonly origin: BiomeAddress;
  readonly counters: HistoryCounters;
}

interface RoomCreatedHistoryEventBase extends HistoryEventBase {
  readonly kind: 'roomCreated';
  readonly origin: RoomHistoryOrigin;
  readonly gameName: string;
  readonly encounterEnvelopeKey: string;
}

export interface FieldsBatchOutcomeHistoryEvent extends HistoryEventBase {
  readonly kind: 'fieldsBatchOutcomeRecorded';
  readonly origin: ExitDecisionAddress;
  readonly cageOutcome: 'min' | 'max';
  readonly batchCapacity: number;
  readonly cageTargetCount: number;
  readonly doorCageRewardCount: number;
}

export interface ClockworkBatchStateHistoryEvent extends HistoryEventBase {
  readonly kind: 'clockworkBatchStateRecorded';
  readonly origin: ExitDecisionAddress;
  readonly goalsRemaining: number;
  readonly nonGoalRewardsAcquired: number;
  readonly maxNonGoalRewards: number;
}

export interface ClockworkGoalAcquiredHistoryEvent extends HistoryEventBase {
  readonly kind: 'clockworkGoalAcquired';
  readonly origin: RoomHistoryOrigin;
}

export interface ClockworkNonGoalRewardSpawnedHistoryEvent extends HistoryEventBase {
  readonly kind: 'clockworkNonGoalRewardSpawned';
  readonly origin: RoomHistoryOrigin;
}

export type RoomCreatedHistoryEvent =
  | (RoomCreatedHistoryEventBase & {
      readonly source: 'biomeEntry' | 'layoutCompletion';
      readonly picked: true;
    })
  | (RoomCreatedHistoryEventBase & {
      readonly source: 'generatedTarget';
      readonly picked: boolean;
      readonly parentOrigin: RoomHistoryOrigin;
      readonly targetOrigin: TargetAddress;
      readonly generationIndex: number;
      readonly generationCount: number;
    })
  | (RoomCreatedHistoryEventBase & {
      /** A Midshop contract is created at the entered source's room-start checkpoint. */
      readonly source: 'additionalExit';
      readonly picked: boolean;
      readonly parentOrigin: RoomHistoryOrigin;
      readonly additionalOrigin: AdditionalExitAddress;
    })
  | (RoomCreatedHistoryEventBase & {
      /** A Hub board room, created on the Hub's first entry; visits only realize it. */
      readonly source: 'hubTarget';
      readonly parentOrigin: RoomHistoryOrigin;
      readonly targetOrigin: HubSlotAddress;
      readonly generationIndex: number;
      readonly generationCount: number;
    })
  | (RoomCreatedHistoryEventBase & {
      /** A side room, created on its main room's first entry; visits only realize it. */
      readonly source: 'localVisit';
      readonly parentOrigin: RoomHistoryOrigin;
      readonly targetOrigin: LocalVisitSlotAddress;
      readonly generationIndex: number;
      readonly generationCount: number;
    })
  | (RoomCreatedHistoryEventBase & {
      readonly source: 'hubDecision';
      readonly picked: true;
      readonly parentOrigin: RoomHistoryOrigin;
      readonly targetOrigin: HubDecisionAddress;
      readonly generationIndex: 1;
      readonly generationCount: 1;
    });

export interface BiomeCompletedHistoryEvent extends HistoryEventBase {
  readonly kind: 'biomeCompleted';
  readonly origin: BiomeAddress;
}

export interface BiomeCounterResetHistoryEvent extends HistoryEventBase {
  readonly kind: 'biomeCounterReset';
  readonly origin: BiomeAddress;
  readonly axis: BiomeTransitionCounterAxis;
  readonly value: 0;
}

export interface TargetGenerationCompletedHistoryEvent extends HistoryEventBase {
  readonly kind: 'targetGenerationCompleted';
  readonly origin: HubDecisionAddress | HubSlotAddress | LocalVisitSlotAddress | TargetAddress;
  readonly roomOrigin: RoomHistoryOrigin;
  readonly parentOrigin: RoomHistoryOrigin;
  readonly generationIndex: number;
  readonly generationCount: number;
}

export interface EmptyOutgoingGenerationHistoryEvent extends HistoryEventBase {
  readonly kind: 'emptyOutgoingGenerationCompleted';
  readonly origin: RoomHistoryOrigin;
}

export interface RoomRestoredHistoryEvent extends HistoryEventBase {
  readonly kind: 'roomRestored';
  readonly origin: RoomHistoryOrigin;
  readonly after: HubVisitAddress | LocalVisitSlotAddress;
  readonly restoreKind: 'hub' | 'parent';
  readonly surfaceShopPresent?: boolean;
  readonly roomShopPresent?: boolean;
}

/**
 * Where a departure leads: a room not visited before, a restored parent or
 * Hub, the next biome's first room, or nowhere because the run ends without a
 * native LeaveRoom.
 */
export type RoomDepartureDestination = 'newRoom' | 'restore' | 'biomeExit' | 'runEnd';

/**
 * One native LeaveRoom: a room's first exit and every later departure from a
 * restored parent or Hub. Room-departure clocks advance here; `roomExited`
 * remains the once-per-room closure.
 */
export interface RoomDepartedHistoryEvent extends HistoryEventBase {
  readonly kind: 'roomDeparted';
  readonly origin: RoomHistoryOrigin;
  readonly destination: RoomDepartureDestination;
  /** Leaving a restored room adds its room-history record; a first exit's commit already did. */
  readonly leavesRestoredRoom?: true;
}

/**
 * A room's hidden return door at its first doors unlock, before its side
 * doors: `CreateRoom` makes a placeholder that is never entered.
 */
export interface PhantomExitCreatedHistoryEvent extends HistoryEventBase {
  readonly kind: 'phantomExitCreated';
  readonly origin: RoomHistoryOrigin;
  readonly owner: PhantomExitAddress;
  /** The pinned room, else the first eligible one; it always counts as created. */
  readonly placeholderRoomGameName: string;
  readonly pinned: boolean;
}

/** The Hub-owned fountain use, settled in the restored Hub between room visits. */
export interface HubFountainUsedHistoryEvent extends HistoryEventBase {
  readonly kind: 'fountainUsed';
  readonly origin: HubRoomAddress;
  readonly owner: HubFountainAddress;
}

/** One Hub board reroll, pressed in the Hub's first entry or a restored stay. */
export interface HubRewardRerolledHistoryEvent extends HistoryEventBase {
  readonly kind: 'hubRewardRerolled';
  readonly origin: HubRoomAddress;
  readonly owner: import('../../authored-project/addresses').HubRerollAddress;
}

export type HistoryEvent =
  | BiomeCompletedHistoryEvent
  | HubRewardRerolledHistoryEvent
  | BiomeCounterResetHistoryEvent
  | BiomeStartedHistoryEvent
  | ClockworkBatchStateHistoryEvent
  | ClockworkGoalAcquiredHistoryEvent
  | ClockworkNonGoalRewardSpawnedHistoryEvent
  | EmptyOutgoingGenerationHistoryEvent
  | FieldsBatchOutcomeHistoryEvent
  | HubFountainUsedHistoryEvent
  | PhantomExitCreatedHistoryEvent
  | RoomCreatedHistoryEvent
  | RoomDepartedHistoryEvent
  | RoomRestoredHistoryEvent
  | TargetGenerationCompletedHistoryEvent
  | RoomLifecycleEvent;

export interface RoomAppearanceHistoryEntry {
  readonly sequence: number;
  readonly origin: RoomHistoryOrigin;
  readonly gameName: string;
  readonly surfaceShopPresent?: boolean;
  readonly roomShopPresent?: boolean;
  readonly challengeSwitchPresent?: true;
}

export interface EncounterHistoryEntry {
  /** A valid reached planned appearance, not an observed native spawn. */
  readonly aetosWave?: number;
  readonly sequence: number;
  readonly origin: RoomHistoryOrigin;
  readonly gameName: string;
  readonly encounterEnvelopeKey: string;
  readonly slotKey: string;
  readonly encounterKey: string;
  readonly phaseKind: EncounterPhaseKind;
  readonly knownEnemyBlacklistAdditions?: readonly string[];
}

export interface EnteredRewardStoreHistoryEntry {
  readonly sequence: number;
  readonly origin: RoomHistoryOrigin;
  readonly gameName: string;
  readonly storeKey: string;
}

export interface RequiredObjectHistoryEntry {
  readonly sequence: number;
  readonly origin: RoomHistoryOrigin;
  readonly gameName: string;
  readonly objectKey: 'SoulPylon';
}

export interface RoomRestoreHistoryEntry {
  readonly sequence: number;
  readonly origin: RoomHistoryOrigin;
  readonly gameName: string;
  readonly after: HubVisitAddress | LocalVisitSlotAddress;
  readonly restoreKind: 'hub' | 'parent';
}

export interface HistoryCounters {
  readonly biomeDepthCache: number;
  /** Absent while native BiomeEncounterDepth is unset, from run start to the first counting encounter. */
  readonly biomeEncounterDepth?: number;
  readonly routeEncounterDepth: number;
  readonly roomHistoryOrdinal: number;
  readonly fieldsMaxDoorsRolled?: number;
  readonly clockworkGoalsRemaining?: number;
  readonly clockworkNonGoalRewardsAcquired?: number;
  readonly clockworkMaxNonGoalRewards?: number;
  readonly numSubRoomsSpawned?: number;
  readonly soulPylonsSpawned?: number;
  readonly soulPylonsCompleted?: number;
}

export interface HistoryLedgers {
  readonly roomCreations: readonly RoomCreatedHistoryEvent[];
  /** Placeholder rooms, never entered, that native `RoomCreations` still counts. */
  readonly phantomExitCreations: readonly PhantomExitCreatedHistoryEvent[];
  readonly roomAppearances: readonly RoomAppearanceHistoryEntry[];
  readonly encounterRecords: readonly EncounterHistoryEntry[];
  readonly encounterStarts: readonly EncounterHistoryEntry[];
  readonly encounterCompletions: readonly EncounterHistoryEntry[];
  readonly enteredRewardStores: readonly EnteredRewardStoreHistoryEntry[];
  readonly requiredObjectSpawns: readonly RequiredObjectHistoryEntry[];
  readonly requiredObjectCompletions: readonly RequiredObjectHistoryEntry[];
  readonly roomRestores: readonly RoomRestoreHistoryEntry[];
  readonly counters: HistoryCounters;
}

export interface HistoryStateView {
  readonly sequence: number;
  readonly ledgers: HistoryLedgers;
}

export interface TargetGenerationView {
  readonly targetOrigin:
    HubDecisionAddress | HubSlotAddress | LocalVisitSlotAddress | TargetAddress;
  readonly roomOrigin: RoomHistoryOrigin;
  /** Sequence occupied by the target's room-created event. */
  readonly roomCreationSequence: number;
  readonly before: HistoryStateView;
  readonly after: HistoryStateView;
}

export interface OfferPointView {
  readonly offerPoint: string;
  readonly before: HistoryStateView;
  readonly after: HistoryStateView;
  readonly acquisitionBefore?: HistoryStateView;
  readonly acquisitionAfter?: HistoryStateView;
}

export interface AcquisitionPointView {
  readonly point: string;
  readonly before: HistoryStateView;
  readonly after: HistoryStateView;
}

export interface EncounterStartView {
  readonly phaseKey: string;
  readonly before: HistoryStateView;
}

export interface ProgressiveRoomHistoryViews {
  readonly origin: RoomHistoryOrigin;
  readonly preparation: HistoryStateView;
  readonly entry: HistoryStateView;
  readonly encounterStarts: readonly EncounterStartView[];
  readonly offerPoints?: readonly OfferPointView[];
  readonly acquisitionPoints?: readonly AcquisitionPointView[];
  readonly preOutgoing?: HistoryStateView;
  readonly targetGenerations: readonly TargetGenerationView[];
  readonly outgoingGeneration?: HistoryStateView;
  readonly postCommit?: HistoryStateView;
  readonly exit?: HistoryStateView;
}

/** The views a room's Overview may read: its preparation and entry, never its Timeline. */
export type RoomOverviewHistoryViews = Pick<
  ProgressiveRoomHistoryViews,
  'origin' | 'preparation' | 'entry'
>;

export interface RoomHistoryViews extends ProgressiveRoomHistoryViews {
  readonly postCommit: HistoryStateView;
  readonly exit: HistoryStateView;
}

export interface CanonicalBiomeHistory {
  readonly routeKey: string;
  readonly biomeKey: string;
  readonly events: readonly HistoryEvent[];
  readonly ledgers: HistoryLedgers;
  /** Exact immutable lifecycle views indexed by completed history sequence. */
  readonly viewsBySequence: Readonly<Record<number, HistoryStateView>>;
  /** State immediately after the biome-start event, before any room operation. */
  readonly biomeStart: HistoryStateView;
  readonly rooms: readonly RoomHistoryViews[];
  readonly biomeCompletion: HistoryStateView;
  readonly afterTransition: HistoryStateView;
}

/**
 * A ranked room action the lifecycle walk reached, settled or stopped at,
 * placed in biome history: from its own first event at `sequence` through its
 * last at `through`, or, when it has none, after the event it settles with (the
 * room's next one, or its last when nothing followed).
 */
export interface ReachedHistoryRoomAction {
  readonly room: import('../lifecycle/model').RoomHistoryOrigin;
  readonly actionKey: string;
  readonly sequence: number;
  readonly boundary: 'before' | 'after';
  readonly through?: number;
}

export interface BiomeHistoryPrefix {
  readonly routeKey: string;
  readonly biomeKey: string;
  readonly events: readonly HistoryEvent[];
  readonly ledgers: HistoryLedgers;
  /** Exact immutable lifecycle views indexed by completed history sequence. */
  readonly viewsBySequence: Readonly<Record<number, HistoryStateView>>;
  /** State immediately after the biome-start event, before any room operation. */
  readonly biomeStart: HistoryStateView;
  readonly rooms: readonly ProgressiveRoomHistoryViews[];
  readonly current: HistoryStateView;
}
