import type { DoorPreview } from '@run-planner/engine/simulation';
import type { WorkspaceAspectHexTreeControl } from './traits';
import type {
  WorkspaceChaosExitControl,
  WorkspaceRoomMapPoint,
  WorkspaceZagreusContractControl,
} from './features';
import type { WorkspaceLocalVisitDecision } from './locals';
import type { WorkspaceRewardControl, WorkspaceRewardOfferResolver } from './rewards';
import type {
  AuthoredBatchState,
  BiomeAddress,
  BiomeFieldAddress,
  ExitDecisionAddress,
  ExitDecisionSourceAddress,
  HubAction,
  HubActionOrderRefusal,
  HubDecisionAddress,
  HubFountainAddress,
  HubOpenSetAddress,
  HubRerollAddress,
  HubVisitAddress,
  HubSlotAddress,
  KeepsakeEquipResultAddress,
  OccurrenceId,
  OccurrenceAddress,
  PhantomExitAddress,
  ProjectCommand,
  RoomActionAddress,
  SemanticAddress,
} from '@run-planner/engine/authored-project';
import type { RoomDeclaration } from '@run-planner/engine/catalog-schema';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import type { CanonicalBatch, ProjectEvaluationAssembly } from '@run-planner/engine/simulation';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';

import type {
  WorkspaceCandidateInteraction,
  WorkspaceCommandIntent,
  WorkspacePickerCandidateInteraction,
  WorkspaceInteractionCatalog,
  WorkspaceInteractionChoice,
  WorkspaceRoomChoice,
  WorkspaceProjectionSource,
  WorkspaceRoomSummary,
  WorkspaceStatus,
} from '../contract';
import type {
  WorkspaceDefaultInspectorDestination,
  WorkspaceInspectorDestination,
  WorkspaceMarker,
} from './navigation';
import type { WorkspaceRunStateLauncher } from './run-state';
import type { WorkspaceFountainRarityControl } from './timeline';

export interface WorkspaceAnomalyControl {
  readonly mapChoices: readonly WorkspaceRoomChoice[];
  /** The door's own room, which the Anomaly replaced. */
  readonly replacedRoom: WorkspaceRoomChoice;
  /** Null while whether its capture was cleared is unanswered. */
  readonly success: boolean | null;
}

export interface WorkspaceDoorReward {
  /** Goals remaining shown on a Clockwork Goal door's countdown. */
  readonly clockworkGoalsRemaining?: number;
  /** A held card enables rerolls here: the final-draw line keeps its place while empty. */
  readonly rerollLineReserved?: true;
  /** The reward the door offers after its rerolls, where it differs from the first draw. */
  readonly rerolledOffer?: ResolvedRewardOffer;
  readonly rerolledSummary?: string;
  /** The reward's short mark among several on one door, such as C1. */
  readonly badge?: string;
  /** Forfeit would take its current reward at its latest preview: the game's Onion. */
  readonly onion?: true;
  readonly control?: WorkspaceRewardControl;
  readonly key: string;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly offer: ResolvedRewardOffer | null;
  /** The reward type a fixed door shows without a drawn offer, such as its Shop. */
  readonly rewardType?: string;
  readonly summary: string;
}

/** One immutable predecessor-owned physical-door handoff product. */
export interface WorkspaceDoorContract {
  /** Complete room-owned offer surface; visibility is a lossy door/rail concern. */
  readonly offerRewardSurface: {
    readonly visibility: 'hidden' | 'visible';
    readonly rewards: readonly WorkspaceDoorReward[];
  };
  /** The physical door's catalog type, such as `OceanusExitDoor`; absent where the catalog models no door. */
  readonly exitType?: string;
  /** The engine's door preview; absent for a door its source room does not declare. */
  readonly preview?: DoorPreview;
  readonly room: WorkspaceRoomSummary;
}

export interface WorkspacePhysicalTarget {
  readonly clockworkReward?: 'goal' | 'nonGoal';
  readonly door: WorkspaceDoorContract;
  readonly exitKey: string;
  readonly exitTypeLabel?: string;
  readonly index: number;
  readonly marker: WorkspaceMarker;
  readonly physicalState: 'available' | 'unavailable';
  readonly selected: boolean;
  readonly retained: boolean;
  readonly nextPath: 'continuesSpine' | 'deadLeaf';
  /** Occurrence workbench identity; door UI and decision rails consume `door`. */
  readonly room: WorkspaceRoomSummary;
  /**
   * Where the door's room may become an Anomaly: the maps it may become, and
   * the engine's reason when this door cannot hold one now.
   */
  readonly anomalyTakeover?: {
    readonly label: string;
    readonly mapChoices: readonly WorkspaceRoomChoice[];
    readonly blockedReason?: string;
  };
}

/** One selected door continuation, shared by rail and decision navigation. */
export interface WorkspaceSelectedContinuationNavigation {
  readonly door: WorkspaceDoorContract;
  readonly marker: WorkspaceMarker;
}

export type WorkspaceMissingTargetAuthoring =
  | { readonly kind: 'ready' }
  | {
      readonly kind: 'awaitingPriorExit';
      readonly prerequisiteExitKey: string;
    }
  | { readonly kind: 'awaitingBatchRewardStore' }
  | { readonly kind: 'awaitingFieldsCageOutcome' };

export interface WorkspaceMissingPhysicalTarget {
  readonly authoring: WorkspaceMissingTargetAuthoring;
  readonly exitKey: string;
  /** The physical door's catalog type; absent where the catalog models no door. */
  readonly exitType?: string;
  readonly exitTypeLabel?: string;
  readonly index: number;
  readonly marker: WorkspaceMarker;
}

export interface WorkspaceFieldsBatchContext {
  readonly cageOutcome: 'min' | 'max';
  readonly cageTargetCount: number;
  readonly priorMaxOutcomes?: {
    readonly fieldsMaxDoorsRolled: number;
    readonly maxDoorCageCeiling: number;
  };
}

/**
 * A pool decided outside the doors' picker: by a ShipCombat source's last active
 * reward wheel, or by the Boss a linked door leads to. Read-only.
 */
export interface WorkspaceInheritedRewardStore {
  readonly label: string;
  readonly storeKey: string;
}

/** What the selected exit counts for the store ratio; why it differs is a door note. */
export interface WorkspaceEffectiveRewardPool {
  /** A store's name, or None where the entered room records no store. */
  readonly label: string;
}

/**
 * A fact beside the doors, with the word or value it explains: the carried pool, the pool
 * the selected exit counts, the hidden return door's name, the door table's Reward column,
 * or a Fields batch's door roll.
 */
export interface WorkspaceDoorNote {
  readonly target: 'pool' | 'effective' | 'hiddenDoor' | 'rewardColumn' | 'doorRoll';
  readonly text: string;
}

/** The pool row of a batch that has a pool. */
export interface WorkspaceBatchRewardPool {
  /** What the selected exit counts, only where it differs from the carried pool. */
  readonly effective?: WorkspaceEffectiveRewardPool;
  /**
   * Present where the pool is decided elsewhere instead of by a picker: the source's
   * wheel, or the Boss a linked door leads to, which pins or ignores its store.
   */
  readonly inherited?: WorkspaceInheritedRewardStore;
}

interface WorkspaceBatchNodeBase {
  readonly batchState: CanonicalBatch['batchState'] | AuthoredBatchState;
  readonly fields?: WorkspaceFieldsBatchContext;
  /** An authored additional exit is a sibling of normal targets, never a target row. */
  readonly chaos?: WorkspaceChaosExitControl;
  readonly zagreusContract?: WorkspaceZagreusContractControl;
  readonly fieldsCageOutcome?: WorkspaceMarker;
  readonly key: string;
  readonly marker: WorkspaceMarker;
  readonly missingTargets: readonly WorkspaceMissingPhysicalTarget[];
  /** Batch facts in reading order: the pool's notes, then the Fields notes. */
  readonly notes: readonly WorkspaceDoorNote[];
  readonly owner: ExitDecisionAddress;
  readonly persistence: 'authored' | 'uncommitted';
  /** Present wherever the batch carries a pool: an editable picker or a ship-decided value. */
  readonly rewardPool?: WorkspaceBatchRewardPool;
  readonly rewardStore?: WorkspaceMarker;
  /** Projection-supplied label for the one editable batch store control. */
  readonly rewardStoreLabel?: string;
  readonly selection: WorkspaceMarker;
  /** Present only when exactly one normal or additional occurrence is selected. */
  readonly selectedContinuation?: WorkspaceSelectedContinuationNavigation;
  readonly source: ExitDecisionSourceAddress;
  readonly targets: readonly WorkspacePhysicalTarget[];
  readonly topologyState: 'complete' | 'partial' | 'retained';
  readonly runState?: WorkspaceRunStateLauncher;
  /** The source room's ordered door and cage rerolls, where it can or did reroll. */
  readonly rerolls?: WorkspaceRoomRerolls;
  /** The doors after each of the source room's unlocks and door rerolls, in action order. */
  readonly doorSteps?: readonly WorkspaceDoorStep[];
}

/** One authored press in its room's or Hub's action order. */
export interface WorkspaceRerollRow {
  readonly address: RoomActionAddress | HubRerollAddress;
  readonly key: string;
  readonly marker: WorkspaceMarker;
  readonly targetLabel: string;
  /** A Hub board press's door, by its room's icon and shared-icon number. */
  readonly targetRoom?: { readonly roomIcon: WorkspaceRoomIcon; readonly roomNumber?: string };
  /** Absent while the owner has not set the press's result. */
  readonly reward?: ResolvedRewardOffer;
  /** A press's view of its doors or wheel offers: present on door, cage and wheel presses. */
  readonly doors?: {
    /** The pressed door or offer, without its cage: a cage is known by its reward. */
    readonly doorLabel: string;
    /** The pressed door's exit key; absent on a wheel offer's press. */
    readonly exitKey?: string;
    /** The pressed reward as the earlier presses left it. */
    readonly before: ResolvedRewardOffer | null;
    /** Every door's or offer's rewards once this press lands, keyed by exit or offer. */
    readonly after: WorkspaceDoorsState;
  };
}

/** Every door's or offer's rewards at one point of its room, keyed by exit or offer. */
export type WorkspaceDoorsState = readonly {
  readonly exitKey: string;
  /** The door is still locked here: its locked-door press comes later or not at all. */
  readonly locked?: true;
  readonly rewards: readonly (ResolvedRewardOffer | null)[];
}[];

/** The room's doors once one of its door presses (an unlock or a reroll) lands. */
export interface WorkspaceDoorStep {
  /** The press's room action key. */
  readonly actionKey: string;
  readonly doors: WorkspaceDoorsState;
}

/** One surface's presses in action order, with a press appended at the end. */
export interface WorkspaceRoomRerolls {
  readonly owner: OccurrenceAddress | HubDecisionAddress;
  readonly interactionKey: string;
  /** What a press names: a door (or its cage) or a wheel offer. */
  readonly targetNoun: 'door' | 'offer';
  /** The run's pool at the append point; absent while unreached. */
  readonly poolRemaining?: number;
  /** What one more press spends from the pool; absent while unreached. */
  readonly pressCost?: number;
  readonly rows: readonly WorkspaceRerollRow[];
  /**
   * Why a press cannot be appended: unreached, no held card, no pool left, or
   * the pool left is spent by later presses.
   */
  readonly appendLocked?: 'unreached' | 'notEnabled' | 'poolEmpty';
}

/** Engine-backed pickers and edits of one room's or Hub stay's rerolls. */
export interface WorkspaceRoomRerollsInteraction {
  readonly key: string;
  readonly owner: OccurrenceAddress | HubDecisionAddress;
  /** Whether a press row of this surface has this key. */
  readonly holds: (rowKey: string) => boolean;
  /**
   * The targets a new press may name, by key; a refused one, or one `locked` at the press's
   * gap, is listed with its reason.
   */
  readonly targets: (
    selectedKey: string | undefined,
    locked?: readonly string[],
  ) => ContextualPickerModel<string>;
  /** The reward picker of one authored press. */
  readonly rowReward: (rowKey: string) => WorkspaceRewardOfferResolver;
  readonly replaceRewardIntent: (
    rowKey: string,
    reward: ResolvedRewardOffer,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceRerollReward' | 'ReplaceHubRerollReward' }>
  >;
  readonly removeIntent: (
    rowKey: string,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'RemoveRoomAction' | 'RemoveHubReroll' }>
  >;
  /**
   * Places a press of one target at action `index`, or appends it, its result
   * unset for its row to choose; undefined where the game refuses that press.
   */
  readonly pressIntent: (
    targetKey: string,
    index?: number,
  ) =>
    | WorkspaceCommandIntent<
        Extract<ProjectCommand, { readonly kind: 'InsertReroll' | 'InsertHubReroll' }>
      >
    | undefined;
}

export type WorkspaceAuthoringFrontier =
  | {
      readonly kind: 'start';
      readonly interactionKey: string;
      readonly marker: WorkspaceMarker;
      readonly owner: BiomeAddress;
    }
  | {
      readonly kind: 'exitDecision';
      readonly interactionKey: string;
      readonly marker: WorkspaceMarker;
      readonly owner: ExitDecisionAddress;
      readonly predecessorNodeKey?: string;
      readonly provisionalBatch?:
        WorkspaceOrdinaryBatchNode | WorkspaceTakeoverBatchNode | WorkspaceMixedBatchNode;
    }
  | {
      readonly kind: 'hubVisit';
      readonly interactionKey: string;
      readonly marker: WorkspaceMarker;
      readonly owner: HubVisitAddress;
    }
  | {
      readonly kind: 'hubOpenSet';
      readonly marker: WorkspaceMarker;
      readonly owner: HubOpenSetAddress;
    };

export interface WorkspaceOrdinaryBatchNode extends WorkspaceBatchNodeBase {
  readonly kind: 'ordinaryBatch';
  readonly targetInteraction: 'replaceable';
}

export interface WorkspaceTakeoverBatchNode extends WorkspaceBatchNodeBase {
  readonly kind: 'takeoverBatch';
  readonly targetInteraction: 'readOnly';
}

export interface WorkspaceMixedBatchNode extends WorkspaceBatchNodeBase {
  readonly kind: 'mixedBatch';
  readonly targetInteraction: 'replaceable';
}

export interface WorkspaceHubSlot {
  readonly canClose: boolean;
  readonly canOpen: boolean;
  /** Fixed declaration identity, retained even while the slot is closed. */
  readonly gameName: string;
  readonly hubSlotKey: string;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly localVisit?: WorkspaceLocalVisitDecision;
  readonly open: boolean;
  readonly physicalDoorId: number;
  /** The slot's door on the Hub's map. */
  readonly mapDoor?: WorkspaceRoomMapPoint;
  /** 1-based position at which the game draws this open door's reward. */
  readonly drawPosition?: number;
  /** Exact immutable main-door handoff owned by the Hub slot. */
  readonly door?: WorkspaceDoorContract;
  /** The same door as the board generates it: its first draw, without later rerolls. */
  readonly boardDoor?: WorkspaceDoorContract;
  readonly room?: WorkspaceRoomSummary;
  /** The slot's fixed room as its icon and number show it, also while the slot is closed. */
  readonly roomIcon: WorkspaceRoomIcon;
  readonly roomNumber?: string;
  readonly roomKind: RoomDeclaration['kind'];
  readonly visited: boolean;
}

export type WorkspaceHubVisitState = 'authored' | 'next' | 'locked';

export interface WorkspaceHubVisit {
  readonly authoring: WorkspaceHubVisitState;
  readonly marker: WorkspaceMarker;
  /** The authored visit carries its slot-owned door without reconstructing reward identity. */
  readonly door?: WorkspaceDoorContract;
  readonly room?: WorkspaceRoomSummary;
  readonly hubSlotKey?: string;
  readonly visitIndex: number;
  /** One-based position among the Hub's visits and fountain use. */
  readonly actionPosition?: number;
  /** `end`: the plan ends with this visit; `pastEnd`: the visit follows that end. */
  readonly planEnd?: WorkspacePlanEndRelation;
}

/**
 * The Hub-owned fountain use. Ordering stays in Hub Timeline; its Phial target
 * displays after the preceding room, including the Hub source for an entry use.
 */
export interface WorkspaceHubFountain {
  readonly address: HubFountainAddress;
  readonly hub: HubDecisionAddress;
  readonly marker: WorkspaceMarker;
  /** One-based position among the Hub's visits and fountain use, absent while unused. */
  readonly actionPosition?: number;
  /** Each stay it can be used in, at the stay's end, offered only while it is unused. */
  readonly useIn?: readonly WorkspaceHubRowMove[];
  /** The Phial outcome owner; its target control is present whenever the fountain is used. */
  readonly outcomeMarker: WorkspaceMarker;
  readonly rarity?: WorkspaceFountainRarityControl;
  readonly controlsHost?: {
    readonly kind: 'room';
    readonly label: string;
    readonly occurrenceId: OccurrenceId;
  };
}

/** What each Hub tab still requires, from the authored board and its declaration. */
export interface WorkspaceHubRequirements {
  readonly openRooms: {
    readonly current: number;
    readonly min: number;
    readonly max: number;
    readonly met: boolean;
  };
  readonly visits: {
    readonly planned: number;
    readonly required: number;
    readonly met: boolean;
    readonly fountainUsed: boolean;
  };
}

/** One open Hub board door as a settled stay leaves it. */
export interface WorkspaceHubStayDoor {
  readonly hubSlotKey: string;
  readonly label: string;
  /** A summary of the door's first draw. */
  readonly firstSummary: string;
  /** Its reward after every press so far. */
  readonly current: ResolvedRewardOffer;
  readonly currentSummary: string;
  /** The presses so far left it a different reward. */
  readonly changed: boolean;
  /** A visit up to this stay entered its room, closing it for the run. */
  readonly cleared: boolean;
  /** Each settled press of it so far, in action order; the last drew `current`. */
  readonly presses: readonly {
    readonly key: string;
    readonly precedingVisitCount: number;
    readonly summary: string;
  }[];
}

/** A row of a Hub stay a move names: one of its presses, by its 1-based place, or the fountain. */
export type WorkspaceHubStayRowReference =
  { readonly kind: 'reroll'; readonly position: number } | { readonly kind: 'fountain' };

/** One place a Hub stay row can move to, as the complete Hub action order it proposes. */
export interface WorkspaceHubRowMove {
  readonly key: string;
  readonly destination:
    | { readonly kind: 'before'; readonly row: WorkspaceHubStayRowReference }
    | { readonly kind: 'after'; readonly row: WorkspaceHubStayRowReference }
    /** The end of another stay. */
    | { readonly kind: 'stay'; readonly precedingVisitCount: number };
  readonly actions: readonly HubAction[];
}

/** One press or the fountain use in a stay, with every place it can move to. */
export type WorkspaceHubStayRow =
  | {
      readonly kind: 'reroll';
      /** The press's row key in the stay's Rerolls list. */
      readonly key: string;
      /** The engine's verb for the press; absent while the Hub is not evaluated. */
      readonly verb?: string;
      readonly moves: readonly WorkspaceHubRowMove[];
    }
  | { readonly kind: 'fountain'; readonly moves: readonly WorkspaceHubRowMove[] };

/** The Hub between two required visits; 0 precedes the first visit. */
export interface WorkspaceHubStay {
  readonly precedingVisitCount: number;
  /** The stay's presses and fountain use in authored order. */
  readonly rows: readonly WorkspaceHubStayRow[];
  readonly rerolls?: WorkspaceRoomRerolls;
  /** Every open board door as the stay leaves it; absent while unreached. */
  readonly doors?: readonly WorkspaceHubStayDoor[];
}

export interface WorkspaceHubDecisionNode {
  readonly authoring: 'authored';
  readonly kind: 'hubDecision';
  /** The walk stops before entering the Hub: its board waits until the walk enters it. */
  readonly notReached?: true;
  /** The run's room depth on first entering the Hub; absent while it is not reached. */
  readonly runDepth?: number;
  readonly key: string;
  readonly hubKey: string;
  /** The static Hub terminal declaration used by the optional board reference. */
  readonly gameName: string;
  readonly marker: WorkspaceMarker;
  readonly openSet: WorkspaceMarker;
  readonly openSlotCount: { readonly current: number; readonly min: number; readonly max: number };
  readonly owner: HubDecisionAddress;
  readonly requiredVisitCount: number;
  readonly requirements: WorkspaceHubRequirements;
  /** The completed-Hub exit and the Preboss it always owns. */
  readonly completedExit: {
    readonly marker: WorkspaceMarker;
    readonly target: {
      readonly gameName: string;
      readonly label: string;
      readonly marker: WorkspaceMarker;
      readonly roomIcon: WorkspaceRoomIcon;
    };
  };
  readonly slots: readonly WorkspaceHubSlot[];
  readonly visits: readonly WorkspaceHubVisit[];
  /** Each stay before and between the required visits, in order. */
  readonly stays: readonly WorkspaceHubStay[];
  /** The run's rerolls left after the Hub's last reached stay, where any stay lists rerolls. */
  readonly rerollsRemaining?: number;
  readonly fountain: WorkspaceHubFountain;
  readonly runState?: WorkspaceRunStateLauncher;
  /** `end`: the plan ends during this Hub's stay, so its visit order is settled. */
  readonly planEnd?: WorkspacePlanEndRelation;
}

/** `end`: the plan ends after this room; `pastEnd`: the room lies past that end. */
export type WorkspacePlanEndRelation = 'end' | 'pastEnd';

/**
 * Whether the plan can end after a room. `notOnRoute`: the room is off its
 * biome's selected path; `notSettled`: it or something before it is incomplete
 * or invalid; `unknown`: no engine answer is bound.
 */
export type WorkspacePlanEndAvailability =
  | { readonly available: true }
  | { readonly available: false; readonly reason: 'notOnRoute' | 'notSettled' | 'unknown' };

type WorkspacePlanEndIntent = WorkspaceCommandIntent<
  Extract<ProjectCommand, { readonly kind: 'ReplacePlanEnd' }>
>;

/** One room's place against the route's single plan end, with its two edits. */
export interface WorkspaceRoomPlanEnd {
  readonly relation?: WorkspacePlanEndRelation;
  /** Read when the action renders; one engine evaluation per room. */
  readonly availability: () => WorkspacePlanEndAvailability;
  /** Moves the plan's end to this room. */
  readonly endIntent: WorkspacePlanEndIntent;
  readonly removeIntent: WorkspacePlanEndIntent;
}

/** Where the route's plan ends, for the Route panel's summary and its repair. */
export interface WorkspaceRoutePlanEnd {
  readonly biomeKey: string;
  /** The end room as references name it. */
  readonly place: import('@planner/projections/placeName').PlaceName;
  /** The end room, opened from the summary. */
  readonly room: OccurrenceAddress;
  /** The end names a room off its biome's selected path. */
  readonly unreached?: true;
  readonly removeIntent: WorkspacePlanEndIntent;
}

export interface WorkspaceOccurrenceWorkbenchNode {
  readonly kind: 'occurrenceWorkbench';
  /** The room's plan-end action and relation; absent outside a configured biome. */
  readonly planEnd?: WorkspaceRoomPlanEnd;
  /** True only for the biome's authored Opening/Intro occurrence. */
  readonly isEntry?: boolean;
  readonly key: string;
  readonly localDetailMarkers: readonly WorkspaceMarker[];
  /** Parent-owned local topology; local payloads remain ordinary occurrence workbenches. */
  readonly localVisit?: WorkspaceLocalVisitDecision;
  readonly marker: WorkspaceMarker;
  /** A completed-Hub outer decision rendered through its visible Preboss room. */
  readonly runState?: WorkspaceRunStateLauncher;
  readonly inspectorPresentation: 'doorTarget' | 'full' | 'hubRoomLocal';
  /** Predecessor-owned door context. The occurrence may only render this read-only. */
  readonly incomingDoor?: WorkspaceDoorContract;
  /** The Preboss of a Hub's completed exit, shown as its own stage. */
  readonly completedHubExitStage?: true;
  /** The marker the rail shows for this room, counting its room-local findings where set. */
  readonly railMarker?: WorkspaceMarker;
  readonly railVisibility?: 'inspectorOnly';
  readonly room: WorkspaceRoomSummary;
  /**
   * Where leaving this room returns: a Hub visit's main room to its Hub, after
   * that visit; a side room to the main room it opened from.
   */
  readonly hubReturn?:
    | ({ readonly kind: 'hub'; readonly visitIndex: number } & WorkspaceHubDoor)
    | { readonly kind: 'room'; readonly room: OccurrenceAddress; readonly label: string };
}

/** A room's Door 1 into its Hub: a Pre-Hub's way in, or a Hub visit's main room's way back. */
export interface WorkspaceHubDoor {
  readonly hub: HubDecisionAddress;
  /** The door's catalog type; absent only where the catalog does not model it. */
  readonly exitType?: string;
  /** The engine's preview of the door; absent only where the catalog does not model it. */
  readonly preview?: DoorPreview;
}

export type WorkspaceBiomeField =
  | {
      readonly address: BiomeFieldAddress;
      readonly key: string;
      readonly kind: 'boolean';
      readonly label: string;
      readonly marker: WorkspaceMarker;
      readonly value: boolean | null;
      readonly values: readonly boolean[];
    }
  | {
      readonly address: BiomeFieldAddress;
      readonly key: string;
      readonly kind: 'boundedInteger';
      readonly label: string;
      readonly marker: WorkspaceMarker;
      readonly value: number | null;
      readonly values: readonly number[];
    }
  | {
      readonly address: BiomeFieldAddress;
      readonly key: string;
      readonly kind: 'enum';
      readonly label: string;
      readonly marker: WorkspaceMarker;
      readonly value: string | null;
      readonly values: readonly string[];
    };

export type WorkspaceNode =
  | WorkspaceOrdinaryBatchNode
  | WorkspaceTakeoverBatchNode
  | WorkspaceMixedBatchNode
  | WorkspaceHubDecisionNode
  | WorkspaceOccurrenceWorkbenchNode;

/**
 * The hidden door back to the Hub that a room fills when its doors first
 * unlock: a placeholder room and the reward drawn for it. Each field shows its
 * effective value, pinned or settled by the simulation; `locked` names why it
 * cannot be chosen now.
 */
export interface WorkspacePhantomExitControl {
  readonly address: PhantomExitAddress;
  readonly interactionKey: string;
  readonly marker: WorkspaceMarker;
  /** Whether either field is authored rather than left to the simulation. */
  readonly pinned: boolean;
  readonly room: {
    readonly summary: string;
    /** The effective room's icon; absent while the room is automatic and unsettled. */
    readonly icon?: WorkspaceRoomIcon;
    /** The effective room's number where many rooms share its icon. */
    readonly number?: string;
    /** `pastEnd`: the hidden door belongs to doors past the plan's end. */
    readonly locked?: 'unreached' | 'pastEnd';
  };
  /** The hidden door's catalog type. */
  readonly exitType?: string;
  /** The engine's preview of the hidden door; absent while its room is automatic and unsettled. */
  readonly preview?: DoorPreview;
  readonly reward: {
    readonly summary: string;
    /** The effective reward's type; absent while no reward is settled or chosen. */
    readonly rewardType?: string;
    /** `autoRoom`: the room is unpinned; `noDraw`: the room draws no reward. */
    readonly locked?: 'unreached' | 'pastEnd' | 'autoRoom' | 'noDraw';
  };
}

/** Engine-backed pickers for one hidden door; reset returns both fields to the simulation. */
export interface WorkspacePhantomExitInteraction {
  readonly key: string;
  readonly owner: PhantomExitAddress;
  readonly rooms: {
    readonly load: () => ContextualPickerModel<string>;
    /** The icon of an offered placeholder room, by game name. */
    readonly roomIcon: (gameName: string) => WorkspaceRoomIcon;
    /** That room's number where many rooms share its icon. */
    readonly roomNumber: (gameName: string) => string | undefined;
  };
  readonly rewards: { readonly load: () => Promise<ContextualPickerModel<string>> };
  readonly roomIntent: (
    placeholderRoomGameName: string,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplacePhantomExit' }>>;
  readonly rewardIntent: (
    rewardType: string,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplacePhantomExit' }>>;
  readonly resetIntent: () => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplacePhantomExit' }>
  >;
}

export type WorkspaceOccurrenceStageOutgoing =
  | {
      readonly kind: 'authoredDecision';
      readonly decisionNodeKey: string;
    }
  | {
      readonly kind: 'frontier';
      readonly frontier: Extract<WorkspaceAuthoringFrontier, { readonly kind: 'exitDecision' }>;
    }
  | {
      readonly kind: 'blockedOrUnentered';
      readonly marker: WorkspaceMarker;
      readonly message: string;
      /** The plan does not reach the room yet. */
      readonly unentered: boolean;
    }
  | {
      /** The Hub or a side-room visit decides where the room leads; its notes say so. */
      readonly kind: 'topologyOwned';
      /** The Hub a Pre-Hub is left into. */
      readonly hubEntry?: WorkspaceHubDoor;
      readonly marker: WorkspaceMarker;
      readonly notes: readonly WorkspaceDoorNote[];
    }
  | {
      readonly kind: 'terminal';
      readonly label: string;
      readonly marker: WorkspaceMarker;
    }
  | {
      /** The plan ends after this room before it authored any doors. */
      readonly kind: 'planEnd';
      readonly marker: WorkspaceMarker;
    }
  | {
      /**
       * The one door a fixed link opens, read as a one-door batch: its pool line
       * where the door carries a pool, then its door into the linked room.
       */
      readonly kind: 'linkedDoor';
      /** The source's doors, addressed as a batch's; its marker opens them. */
      readonly owner: ExitDecisionAddress;
      readonly marker: WorkspaceMarker;
      /** The door into the linked room: its room, rewards, catalog type and preview. */
      readonly door: WorkspaceDoorContract;
      /** The pool's notes. */
      readonly notes: readonly WorkspaceDoorNote[];
      /** Present wherever the door carries a pool: an editable picker or a decided value. */
      readonly rewardPool?: WorkspaceBatchRewardPool;
      readonly rewardStore?: WorkspaceMarker;
      readonly rewardStoreLabel?: string;
    }
  | {
      /** The biome's completion room leaving the biome, rendered as a fixed exit. */
      readonly kind: 'fixedRoom';
      readonly destination:
        | {
            readonly kind: 'biome';
            readonly biomeKey: string;
            readonly label: string;
            /** The source room's door into the biome: its catalog type. */
            readonly exitType?: string;
            /** The engine's preview of the door into the biome's start room; absent where the catalog models no such door. */
            readonly preview?: DoorPreview;
          }
        | { readonly kind: 'complete'; readonly message: string };
      readonly marker: WorkspaceMarker;
    };

/** Projection-owned occurrence/decision composition consumed by React as a keyed stage. */
export interface WorkspaceOccurrenceStage {
  readonly outgoing: WorkspaceOccurrenceStageOutgoing;
  readonly sourceOccurrenceNodeKey: string;
}

export interface WorkspaceHubVisitRailEntry {
  readonly key: string;
  /** The walk stops before this stop's room: the rail dims it and opening it shows only that. */
  readonly notReached?: true;
  /** The run's room depth on entering the visited room; absent while it is not reached. */
  readonly runDepth?: number;
  readonly planEnd?: WorkspacePlanEndRelation;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly node: WorkspaceOccurrenceWorkbenchNode;
  /** The visited room and the rewards its door offers, presented as a decision's selected room. */
  readonly room: WorkspaceRailSelectedTarget;
  /** Entered local occurrences owned by this main Hub visit. */
  readonly sideVisits: readonly WorkspaceHubSideVisitRailEntry[];
  readonly visitMarker: WorkspaceMarker;
  readonly visitIndex: number;
}

export interface WorkspaceHubSideVisitRailEntry {
  readonly key: string;
  /** The walk stops before this stop's room: the rail dims it and opening it shows only that. */
  readonly notReached?: true;
  /** The run's room depth on entering the side room; absent while it is not reached. */
  readonly runDepth?: number;
  readonly planEnd?: WorkspacePlanEndRelation;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly node: WorkspaceOccurrenceWorkbenchNode;
  /** The side room and the rewards its door offers, presented like a Hub visit's room. */
  readonly room: WorkspaceRailSelectedTarget;
  /** Parent-local slot marker retained for assessment and finding display. */
  readonly visitMarker: WorkspaceMarker;
}

export interface WorkspaceHubRailEntry {
  readonly kind: 'hubGroup';
  readonly key: string;
  /** The walk stops before this stop's room: the rail dims it and opening it shows only that. */
  readonly notReached?: true;
  /** The run's room depth on first entering the Hub; absent while it is not reached. */
  readonly runDepth?: number;
  readonly marker: WorkspaceMarker;
  readonly node: WorkspaceHubDecisionNode;
  readonly roomIcon: WorkspaceRoomIcon;
  readonly visits: readonly WorkspaceHubVisitRailEntry[];
}

/**
 * One resolved primary room reward retained as a presentation-ready token.
 * The current rail renders `label`; a later compact token can render `offer`
 * without changing workspace policy. It never represents an aggregate of
 * room-local rewards.
 */
export interface WorkspaceRailReward {
  readonly label: string;
  readonly offer: ResolvedRewardOffer;
  /** The Vow of Forfeit takes this reward as it spawns. */
  readonly onion?: true;
}

/**
 * Progressive authored context for one numbered decision. A selected room is
 * useful independently of whether its reward surface can be represented as
 * one unambiguous compact reward.
 */
/** What a room's icon depicts, on the rail and in room pickers, from its catalog declaration. */
export type WorkspaceRoomIcon =
  | {
      /** `hub`: the biome's Hub room, shown by its own icon where it has one. */
      readonly kind: 'combat' | 'empty' | 'fountain' | 'boss' | 'hub';
      readonly biomeKey: string;
    }
  /** `shop`: a room hosting the World Shop, shown by Charon; `keepsakeRack`: a Postboss room, shown by its Keepsake Rack. */
  | { readonly kind: 'shop' | 'chaos' | 'contract' | 'keepsakeRack' }
  /** The next biome, entered from a Postboss, shown by the biome's own icon. */
  | { readonly kind: 'nextBiome'; readonly biomeKey: string }
  | { readonly kind: 'miniboss'; readonly encounterDefinitionKey?: string }
  | { readonly kind: 'story'; readonly npcKey?: string };

export interface WorkspaceRailSelectedTarget {
  readonly roomIcon: WorkspaceRoomIcon;
  /** The room's number where many rooms share its icon. */
  readonly roomNumber?: string;
  /** The engine's preview of the door into the selected room. */
  readonly preview?: DoorPreview;
  readonly reward?: WorkspaceRailReward;
  /** Every resolved reward the selected room offers, in offer order, shown on its door or not. */
  readonly roomRewards: readonly ResolvedRewardOffer[];
  /** The reward, by its place among `roomRewards`, that the Vow of Forfeit would take. */
  readonly onionReward?: number;
  readonly roomLabel: string;
  /** The selected room is a shop, such as a Preboss shop entered instead of its reward door. */
  readonly shop?: true;
}

export interface WorkspaceDecisionRailEntry {
  readonly kind: 'node';
  /**
   * A selected decision continues into its target occurrence stage. The rail
   * keeps the decision marker for assessment while navigation uses this exact
   * occurrence marker.
   */
  readonly focusMarker: WorkspaceMarker;
  readonly key: string;
  readonly label: string;
  /** Only direct room stages and Hub visits expose primary-reward context. */
  readonly mainReward?: never;
  readonly railStyle?: never;
  readonly roomIcon?: never;
  readonly roomLabel?: never;
  readonly roomNumber?: never;
  readonly marker: WorkspaceMarker;
  readonly node: WorkspaceOrdinaryBatchNode | WorkspaceMixedBatchNode;
  /** The walk stops before this stop's room: the rail dims it and opening it shows only that. */
  readonly notReached?: true;
  /** The selected room's place against the plan end. */
  readonly planEnd?: WorkspacePlanEndRelation;
  readonly selectedTarget?: WorkspaceRailSelectedTarget;
  /** The run's room depth on entering the room the stop shows; absent while it is not reached. */
  readonly runDepth?: number;
}

/** The look of a rail stop whose room kind reads apart from the rooms before it. */
export type WorkspaceRailStopStyle = 'boss' | 'postboss';

export interface WorkspaceStageRailEntry {
  readonly kind: 'node';
  /** Exact occurrence or stage owner opened by this presentation stop. */
  readonly focusMarker: WorkspaceMarker;
  readonly key: string;
  readonly label: string;
  /** Optional primary reward context for a directly rendered room stage. */
  readonly mainReward?: WorkspaceRailReward;
  /** The look of a stop whose room kind reads apart, such as a Boss. */
  readonly railStyle?: WorkspaceRailStopStyle;
  /** A room stage's own icon, shown before its main reward or its name. */
  readonly roomIcon?: WorkspaceRoomIcon;
  /** The room's name on the stage's line, absent where the title already gives it. */
  readonly roomLabel?: string;
  /** The room's number where many rooms share its icon. */
  readonly roomNumber?: string;
  /** The run's room depth on entering this stage's room; absent while it is not reached. */
  readonly runDepth?: number;
  readonly marker: WorkspaceMarker;
  readonly node: Exclude<WorkspaceNode, WorkspaceOrdinaryBatchNode | WorkspaceMixedBatchNode>;
  /** The walk stops before this stop's room: the rail dims it and opening it shows only that. */
  readonly notReached?: true;
  /** The stage room's place against the plan end. */
  readonly planEnd?: WorkspacePlanEndRelation;
  /** A Preboss takeover exposes the door it continues through; a shop stage, its shop. */
  readonly selectedTarget?: WorkspaceRailSelectedTarget;
}

export type WorkspaceRailEntry =
  | WorkspaceDecisionRailEntry
  | WorkspaceStageRailEntry
  | WorkspaceHubRailEntry
  | {
      readonly kind: 'frontier';
      readonly frontier: Extract<
        WorkspaceAuthoringFrontier,
        { readonly kind: 'start' | 'exitDecision' }
      >;
      readonly key: string;
      readonly marker: WorkspaceMarker;
      /** The walk stops before the room this step continues from, or before the biome. */
      readonly notReached?: true;
    };

export interface WorkspaceBiome {
  readonly biomeKey: string;
  /** Explicitly null only when this workspace has no renderable subject. */
  readonly defaultInspectorDestination: WorkspaceDefaultInspectorDestination | null;
  readonly entry?: WorkspaceOccurrenceWorkbenchNode;
  readonly echoKeepsakeReplay?: {
    readonly address: KeepsakeEquipResultAddress & {
      readonly resultKind: 'experimentalHammer' | 'transcendentEmbryo';
    };
    readonly marker: WorkspaceMarker;
  };
  readonly fields: readonly WorkspaceBiomeField[];
  readonly frontier: WorkspaceAuthoringFrontier | null;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly nodes: readonly WorkspaceNode[];
  /** The walk stops in an earlier biome, before this one starts. */
  readonly notReached?: true;
  readonly occurrenceStages: readonly WorkspaceOccurrenceStage[];
  readonly owner: BiomeAddress;
  /** `end`: the plan ends in this biome; `pastEnd`: the biome follows that end. */
  readonly planEnd?: WorkspacePlanEndRelation;
  readonly rail: readonly WorkspaceRailEntry[];
  readonly source: WorkspaceProjectionSource;
  readonly status: WorkspaceStatus;
}

export interface WorkspaceRouteRailBiome {
  readonly biomeKey: string;
  readonly planEnd?: WorkspacePlanEndRelation;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly source: WorkspaceProjectionSource;
  readonly status: WorkspaceStatus;
}

export type WorkspaceRunModifierDraftResult =
  | { readonly kind: 'valid'; readonly intent: WorkspaceCommandIntent }
  | { readonly kind: 'invalid'; readonly message: string };

export interface WorkspaceStartPointOption {
  readonly biomeKey: string;
  readonly point: import('@run-planner/engine/authored-project').RunStartPoint['point'];
  readonly label: string;
  readonly selected: boolean;
  readonly available: boolean;
}

export interface WorkspaceStartPointRow {
  readonly biomeKey: string;
  readonly label: string;
  readonly options: readonly WorkspaceStartPointOption[];
}

export interface WorkspaceStartPointControl {
  readonly label: string;
  readonly value: import('@run-planner/engine/authored-project').RunStartPoint | undefined;
  /** The authored start point; empty when none is set. */
  readonly valueLabel: string;
  /** The authored start point cannot start the run; the publish block states why. */
  readonly unavailable?: true;
  /** The route's start-point domain, evaluated when the picker opens. */
  readonly loadDomain: () => readonly WorkspaceStartPointRow[];
  /** Complete replacement choosing a start point (keeping its gold) or none. */
  readonly selectIntent: (
    next:
      | Pick<import('@run-planner/engine/authored-project').RunStartPoint, 'biomeKey' | 'point'>
      | undefined,
  ) => WorkspaceCommandIntent;
  /** Complete replacement of the start point's added base gold; empty adds none. */
  readonly goldDraftIntent: (draft: string) => WorkspaceRunModifierDraftResult;
}

export interface WorkspaceRunModifiersControl {
  /** The route's Practice mode start point. */
  readonly startPoint: WorkspaceStartPointControl;
  /** Why the authored start point blocks publication; only where it is authored. */
  readonly startPointBlock?: import('@run-planner/engine/execution-plan').StartPointPublicationBlock;
  readonly value: import('@run-planner/engine/authored-project').RunModifiers;
  /** Declarations authored in this build, in declaration order. */
  readonly declarations: readonly import('@run-planner/engine/authored-project').RunModifierDeclaration[];
  /** Complete replacement for a boolean modifier. */
  readonly setValue: (
    declaration: import('@run-planner/engine/authored-project').BooleanRunModifierDeclaration,
    value: boolean,
  ) => WorkspaceCommandIntent;
  /** Complete replacement turning an optional modifier off. */
  readonly clearValue: (
    declaration: import('@run-planner/engine/authored-project').OptionalPercentageRunModifierDeclaration,
  ) => WorkspaceCommandIntent;
  /** Complete replacement enabling an optional modifier once its draft text is within the percentage domain. */
  readonly draftIntent: (
    declaration: import('@run-planner/engine/authored-project').OptionalPercentageRunModifierDeclaration,
    draft: string,
  ) => WorkspaceRunModifierDraftResult;
}

/** The route's previous-run flags, one checkbox each; every toggle is a complete replacement. */
export interface WorkspacePreviousRunsControl {
  readonly storyRooms: readonly {
    readonly gameName: string;
    /** The Story room's NPC. */
    readonly label: string;
    /** The NPC's catalog key, for its portrait. */
    readonly npcKey?: string;
    readonly runs: number;
    readonly on: boolean;
    readonly toggle: WorkspaceCommandIntent;
  }[];
  readonly toolPoints: readonly {
    readonly biomeKey: string;
    readonly label: string;
    readonly families: readonly {
      readonly family: 'Shovel' | 'Pickaxe';
      /** What the last run missed: the biome's seed (Shovel) or ore (Pickaxe). */
      readonly missed: 'seed' | 'ore';
      readonly on: boolean;
      readonly toggle: WorkspaceCommandIntent;
    }[];
  }[];
}

export interface WorkspaceRoute {
  readonly runModifiers: WorkspaceRunModifiersControl;
  /** Absent when the route can hold no previous-run flag. */
  readonly previousRuns?: WorkspacePreviousRunsControl;
  /**
   * The route-owned offer; any acquisition payload remains on the first entry Timeline.
   * Absent when the route's save profile starts without a reward.
   */
  readonly startingReward?: WorkspaceRewardControl;
  readonly startingArcana: readonly { readonly key: string; readonly rarity: string }[];
  readonly aspectHexTree?: WorkspaceAspectHexTreeControl;
  /** Engine-assessed Arcana toggles and Vow ranks from the authored loadout. */
  readonly loadoutEditDomain: import('@run-planner/engine/authored-project').RouteLoadoutEditDomain;
  readonly biomes: readonly WorkspaceBiome[];
  readonly label: string;
  readonly marker: WorkspaceMarker;
  /** Where the plan ends; absent while it runs through its configured biomes. */
  readonly planEnd?: WorkspaceRoutePlanEnd;
  readonly rail: readonly WorkspaceRouteRailBiome[];
  /** Assessed route-owned selected successful resource outcomes. */
  readonly resources: readonly {
    readonly family: import('@run-planner/engine/catalog-schema').ResourceFamily;
    /** The element a success grants, from the placement room's rule or any declaring room. */
    readonly element?: 'Fire' | 'Air' | 'Earth' | 'Water';
    readonly placement?: {
      readonly biomeKey: string;
      /** The placement room as references name it. */
      readonly place: import('@planner/projections/placeName').PlaceName;
      readonly occurrenceId: OccurrenceId;
      /** The placement room lies past the plan end, so the placement is inactive. */
      readonly pastPlanEnd?: true;
      /** The placement room is behind a door the route does not take, so the placement is inactive. */
      readonly offRoute?: true;
      /** The placement room's run depth on entry, where it is reached. */
      readonly runDepth?: number;
    };
  }[];
  readonly routeKey: string;
  readonly status: WorkspaceStatus;
}

export interface StructuredWorkspaceProjection {
  /** Exact engine-owned readiness query for every semantic control root. */
  readonly authoringReadiness: (
    owner: SemanticAddress,
  ) => import('@run-planner/engine/simulation').AuthoringReadiness;
  readonly findingsByRepairTarget: ReadonlyMap<
    string,
    readonly import('@run-planner/engine/simulation').SemanticFinding[]
  >;
  readonly focusByOwner: ReadonlyMap<string, WorkspaceInspectorDestination>;
  /** Marks inside an open trait dialog: each finding on its own owner's control. */
  readonly traitDialogFindings: (
    trait: import('@run-planner/engine/authored-project').TraitOfferAddress,
  ) => ReadonlyMap<string, readonly import('@run-planner/engine/simulation').SemanticFinding[]>;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly marker: WorkspaceMarker;
  readonly runStateLaunchers: ReadonlyMap<string, WorkspaceRunStateLauncher>;
  /** The projected room holding an owner, such as a row's address. */
  readonly roomOf: (owner: SemanticAddress) => WorkspaceRoomSummary | undefined;
  /** A Timeline row's label, in the projected room holding the owner. */
  readonly roomActionLabel: (owner: SemanticAddress, actionKey: string) => string | undefined;
  /** An event point named with its phase, in the projected room holding the owner. */
  readonly roomEventPointName: (
    owner: SemanticAddress,
    point: import('@run-planner/engine/authored-project').RoomEventPoint,
  ) => string | undefined;
  readonly route: WorkspaceRoute;
  /** An edit settled and projected without being published; undefined when refused. */
  readonly stage: (
    commands: readonly ProjectCommand[],
  ) => WorkspaceLoadable<WorkspaceStagedEdit | undefined>;
  readonly status: WorkspaceStatus;
  /** Where the walk stops, with the way there; absent when nothing stops it. */
  readonly walkStop?: import('@planner/projections/evaluationProjection').WalkStop;
}

/** A capability whose product is computed when the UI first asks for it. */
export interface WorkspaceLoadable<Result> {
  readonly load: () => Result;
}

/**
 * An edit settled but not published: its picker reads options on `workspace` through the
 * same binders a published row uses, and the edit is taken by dispatching `commands` followed
 * by the picker's own command as one edit.
 */
export interface WorkspaceStagedEdit {
  readonly commands: readonly ProjectCommand[];
  readonly workspace: StructuredWorkspaceProjection;
  /** The findings the staged edit adds to the published plan; they never block Save. */
  readonly added: readonly import('@run-planner/engine/simulation').SemanticFinding[];
  readonly traitDialogFindings: StructuredWorkspaceProjection['traitDialogFindings'];
}

export interface StructuredWorkspaceProjectionService {
  project(assembly: ProjectEvaluationAssembly): StructuredWorkspaceProjection;
}

export interface WorkspaceBatchRewardStoreInteraction extends WorkspacePickerCandidateInteraction<string> {
  readonly intentFor: (storeKey: string) => WorkspaceCommandIntent<
    Extract<
      ProjectCommand,
      {
        readonly kind: 'ReplaceBatchRewardStore' | 'InitializeExitDecision';
      }
    >
  >;
}

type WorkspaceCreateStartIntent = WorkspaceCommandIntent<
  Extract<ProjectCommand, { readonly kind: 'CreateStart' }>
>;

/** Generic topology creation; the resulting occurrence owns all room authoring. */
export interface WorkspaceStartInteraction {
  readonly picker: ContextualPickerModel<string>;
  readonly intent: (gameName: string) => WorkspaceCreateStartIntent;
  readonly key: string;
  readonly owner: BiomeAddress;
}

export interface WorkspaceTopologyRemovalInteraction {
  readonly intent: WorkspaceCommandIntent<
    Extract<
      ProjectCommand,
      { readonly kind: 'ClearTopology' | 'RemoveExitDecision' | 'RemoveHubDecision' }
    >
  >;
  readonly key: string;
  readonly owner: BiomeAddress | ExitDecisionAddress | HubDecisionAddress;
}

export interface WorkspaceExitSelectionInteraction {
  readonly key: string;
  readonly owner: ExitDecisionAddress;
  readonly selectedExitKey?: string;
  readonly targets: readonly WorkspaceInteractionChoice<string>[];
}

/** Clears Hub-owned contents while retaining the decision and its source. */
export interface WorkspaceHubBoardResetInteraction {
  readonly intent: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ResetHubBoard' }>
  >;
  /** Clears the visits and every press after Entry, keeping the board and Entry. */
  readonly visitsIntent: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ResetHubVisits' }>
  >;
  readonly key: string;
  readonly owner: HubDecisionAddress;
}

/** One explicitly activated opening attempt owns its provisional occurrence identity. */
export interface WorkspaceHubSlotOpeningAttempt extends WorkspaceCandidateInteraction<boolean> {
  readonly intentFor: (
    open: true,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'OpenHubSlot' }>>;
}

export interface WorkspaceHubSlotCloseInteraction extends WorkspaceCandidateInteraction<boolean> {
  readonly intentFor: (
    open: false,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'CloseHubSlot' }>>;
}

export type WorkspaceHubSlotInteraction =
  | {
      readonly beginOpeningAttempt: () => WorkspaceHubSlotOpeningAttempt;
      readonly contextReached: boolean;
      readonly key: string;
      readonly owner: HubSlotAddress;
      readonly selected: false;
    }
  | {
      readonly close?: WorkspaceHubSlotCloseInteraction;
      readonly contextReached: boolean;
      readonly key: string;
      readonly owner: HubSlotAddress;
      readonly selected: true;
    };

/** One lazily-evaluated complete Hub action-order proposal. */
export interface WorkspaceHubActionOrderProposal extends WorkspaceCandidateInteraction<
  readonly HubAction[]
> {
  /** Why the order cannot replace the current one, such as dropping its rerolls. */
  readonly refusal?: HubActionOrderRefusal;
  readonly intent: () => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceHubActionOrder' }>
  >;
}

/**
 * The Hub decision owns one aggregate action-order interaction. Room cards may
 * request a complete proposed prefix, but individual rendered positions never
 * become command owners. Room visits are a derived view of the same order.
 */
export interface WorkspaceHubActionOrderInteraction {
  /** Read from retained products; appends and resets wait on an earlier choice when false. */
  readonly contextReached: boolean;
  readonly key: string;
  readonly owner: HubDecisionAddress;
  readonly proposalFor: (actions: readonly HubAction[]) => WorkspaceHubActionOrderProposal;
  readonly selectedActions: readonly HubAction[];
  readonly selectedHubSlotKeys: readonly string[];
}
