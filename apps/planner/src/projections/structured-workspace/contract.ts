export type {
  WorkspaceShopOfferDescriptor,
  WorkspaceShopPurchaseDescriptor,
  WorkspaceShopSupplementalDescriptor,
  WorkspaceShopSupplementalPurchaseDescriptor,
} from './contracts/commerce';
export type {
  WorkspaceChallengeSwitch,
  WorkspaceChallengeSwitchElite,
  WorkspaceChallengeSwitchEncounter,
  WorkspaceChallengeSwitchInteraction,
  WorkspaceChallengeSwitchKindRow,
  WorkspaceChallengeSwitchLock,
  WorkspaceChallengeSwitchOutcome,
  WorkspaceChallengeSwitchVariant,
  WorkspaceChaosExitControl,
  WorkspaceChaosSpawnControl,
  WorkspaceFeatureRollSlot,
  WorkspaceFeatureRollSlotInteraction,
  WorkspaceLockedDoors,
  WorkspaceUnlockExitEncounter,
  WorkspaceRoomFeature,
  WorkspaceRoomObjectEntryInteraction,
  WorkspaceRoomObjectSlots,
  WorkspaceRoomMap,
  WorkspaceRoomMapPoint,
  WorkspaceRoomChoicesInteraction,
  WorkspaceRoomLayout,
  WorkspaceRoomEntryPair,
  WorkspaceRoomEntryState,
  WorkspaceAnchorObject,
  WorkspaceRoomAnchorObject,
  WorkspaceRoomObjectAnchor,
  WorkspaceZagreusContractControl,
  WorkspaceZagreusSpawnControl,
} from './contracts/features';
export type {
  WorkspaceEncounterInteraction,
  WorkspaceEncounterCustomizationInteraction,
  WorkspaceEncounterCustomizationDraft,
  WorkspaceEncounterPhase,
  WorkspaceGeneratedEncounterAssessment,
  WorkspaceEncounterComposition,
  WorkspaceGeneratedWaveDraftChoice,
  WorkspaceGeneratedFangsDraftChoice,
  WorkspaceInfiniteRosterDraftChoice,
  WorkspaceFieldsCageDescriptor,
  WorkspaceFieldsCageOutcomeInteraction,
  WorkspaceFieldsOptionalRewardDescriptor,
  WorkspaceFieldsSpatialControl,
  WorkspaceFieldsSpatialPointInteraction,
  WorkspaceErisObservationInteraction,
  WorkspaceFigLeafInteraction,
  WorkspaceGorgonConditionInteraction,
  WorkspaceLocalVisitDecision,
  WorkspaceLocalVisitGenerationInteraction,
  WorkspaceLocalVisitLeave,
  WorkspaceLocalVisitOrderInteraction,
  WorkspaceLocalVisitLeaveOption,
  WorkspaceLocalVisitSlot,
  WorkspaceNemesisEventDomain,
  WorkspaceNemesisEventInteraction,
  WorkspaceRewardWheelDescriptor,
  WorkspaceRewardWheelOfferDescriptor,
  WorkspaceRoomLocal,
} from './contracts/locals';
export type {
  WorkspaceCountedRewardControl,
  WorkspaceExplicitRewardControl,
  WorkspaceRewardControl,
  WorkspaceRewardOfferResolver,
} from './contracts/rewards';
export type {
  WorkspaceBatchRewardStoreInteraction,
  WorkspaceExitSelectionInteraction,
  WorkspaceHubBoardResetInteraction,
  WorkspaceHubSlotCloseInteraction,
  WorkspaceHubSlotInteraction,
  WorkspaceHubSlotOpeningAttempt,
  WorkspaceHubActionOrderInteraction,
  WorkspaceHubActionOrderProposal,
  WorkspaceStartInteraction,
  WorkspaceTopologyRemovalInteraction,
} from './contracts/structure';
export type {
  WorkspaceFieldsCageLabel,
  WorkspaceFigurineArcanaInteraction,
  WorkspaceFountainRarityControl,
  WorkspaceFountainRarityDomain,
  WorkspaceFountainRarityInteraction,
  WorkspaceJudgmentArcanaInteraction,
  WorkspaceRoomActionInteraction,
  WorkspaceFightGold,
  WorkspaceGoldAmount,
  WorkspacePurchaseAffordability,
  WorkspaceRoomActionProposal,
  WorkspaceRoomActionRow,
  WorkspaceRoomActions,
  WorkspaceRoomLifecycleBoundary,
  WorkspaceRoomLifecycleTimeline,
  WorkspaceRoomLifecycleTimelineEntry,
  WorkspaceSettledRarity,
  WorkspaceActionSpawn,
  WorkspaceSpawnCopy,
  WorkspaceSpawnGroup,
  WorkspaceSpawnSource,
  WorkspaceSpawnedItem,
  WorkspaceLiveChoice,
  WorkspaceLiveGap,
  WorkspaceLiveMap,
  WorkspaceLiveMapMoment,
  WorkspaceLiveMapThing,
  WorkspaceLiveObjectKind,
  WorkspaceLiveItem,
  WorkspaceLiveVerb,
  WorkspaceVerbMenuEntry,
  WorkspaceVerbMenuTake,
  WorkspaceVerbMenus,
  WorkspaceRoomLive,
  WorkspaceRowChoice,
  WorkspaceSteadyGrowthControl,
  WorkspaceSteadyGrowthDomain,
  WorkspaceSteadyGrowthInteraction,
  WorkspaceTranscendentEmbryoControl,
  WorkspaceTranscendentEmbryoDomain,
  WorkspaceTranscendentEmbryoInteraction,
} from './contracts/timeline';
import {
  semanticAddressKey,
  type BatchRewardStoreAddress,
  type ExitDecisionAddress,
  type FigurineArcanaAddress,
  type JudgmentArcanaAddress,
  type KeepsakeEquipResultAddress,
  type KeepsakeSelectionAddress,
  type LocalVisitOrderAddress,
  type OccurrenceAddress,
  type OccurrenceId,
  type ProjectCommand,
  type RoomFeatureAddress,
  type SemanticAddress,
  type TargetAddress,
} from '@run-planner/engine/authored-project';
import type {
  WorkspaceDoorNote,
  WorkspaceEffectiveRewardPool,
  WorkspaceRoomIcon,
} from './contracts/structure';
import type { RoomDeclaration, TraitRarity } from '@run-planner/engine/catalog-schema';
import type {
  CandidateOptionProjection,
  CandidateProjectionEvaluation,
  CandidateSessionFactory,
} from '../candidates/candidateProjection';
import type {
  ContextualPickerModel,
  ContextualPickerProjectionService,
} from '../contextual/contextualPicker';
import type { RewardPickerProjectionService } from '../rewards/rewardPicker';
import type { TraitDomainProjectionService } from '../rewards/traitDomainProjection';
import type {
  WorkspaceHermesShrineOfferInteraction,
  WorkspacePurgingPoolSlotInteraction,
  WorkspaceShopOfferInteraction,
  WorkspaceStygianWellOfferInteraction,
  WorkspaceStygianWellTwistResultInteraction,
} from './contracts/commerce';
import type {
  WorkspaceChaosExitInteraction,
  WorkspaceChaosSpawnControl,
  WorkspaceChaosSpawnInteraction,
  WorkspaceResourcePlacementInteraction,
  WorkspaceRoomFeature,
  WorkspaceZagreusContractInteraction,
  WorkspaceZagreusSpawnControl,
  WorkspaceZagreusSpawnInteraction,
} from './contracts/features';
import type {
  WorkspaceEncounterCustomizationInteraction,
  WorkspaceEncounterInteraction,
  WorkspaceEncounterPhase,
  WorkspaceFieldsCageOutcomeInteraction,
  WorkspaceFieldsSpatialPointInteraction,
  WorkspaceErisObservationInteraction,
  WorkspaceFigLeafInteraction,
  WorkspaceGorgonConditionInteraction,
  WorkspaceLocalVisitGenerationInteraction,
  WorkspaceLocalVisitOrderInteraction,
  WorkspaceNemesisEventInteraction,
  WorkspaceRewardWheelDescriptor,
  WorkspaceRoomLocal,
} from './contracts/locals';
import type { WorkspaceMarker, WorkspaceRoomTab } from './contracts/navigation';
import type { WorkspaceRewardControl, WorkspaceRewardInteraction } from './contracts/rewards';
import type { WorkspaceRunStateLauncher } from './contracts/run-state';
import type {
  WorkspaceBatchRewardStoreInteraction,
  WorkspaceExitSelectionInteraction,
  WorkspaceHubBoardResetInteraction,
  WorkspaceHubSlotInteraction,
  WorkspaceHubActionOrderInteraction,
  WorkspaceStartInteraction,
  WorkspaceTopologyRemovalInteraction,
} from './contracts/structure';
import type {
  WorkspaceFigurineArcanaInteraction,
  WorkspaceFountainRarityInteraction,
  WorkspaceJudgmentArcanaInteraction,
  WorkspaceRoomActionInteraction,
  WorkspaceRoomActionRow,
  WorkspaceRoomActions,
  WorkspaceRoomLifecycleTimelineEntry,
  WorkspaceSteadyGrowthInteraction,
  WorkspaceTranscendentEmbryoInteraction,
} from './contracts/timeline';
import type {
  WorkspaceAcquisitionConversionInteraction,
  WorkspaceLevelResolutionInteraction,
  WorkspaceTraitOfferInteraction,
} from './contracts/traits';

import type {
  WorkspaceKeepsakeEquipResultInteraction,
  WorkspaceKeepsakeSelectionInteraction,
} from './contracts/keepsake';
import type {
  WorkspaceAnomalyControl,
  WorkspaceDoorReward,
  WorkspaceMissingTargetAuthoring,
  WorkspacePhantomExitControl,
  WorkspacePhantomExitInteraction,
  WorkspaceRoomRerollsInteraction,
} from './contracts/structure';

export type {
  WorkspaceHermesShrineOfferInteraction,
  WorkspacePurgingPoolSlotInteraction,
  WorkspaceShopOfferInteraction,
  WorkspaceStygianWellOfferInteraction,
  WorkspaceStygianWellTwistResultInteraction,
} from './contracts/commerce';
export type {
  WorkspaceChaosExitInteraction,
  WorkspaceChaosSpawnInteraction,
  WorkspaceResourcePlacementInteraction,
  WorkspaceZagreusContractInteraction,
  WorkspaceZagreusSpawnInteraction,
} from './contracts/features';
export type {
  WorkspaceExperimentalHammerEquipResultInteraction,
  WorkspaceJeweledPomEquipResultInteraction,
  WorkspaceKeepsakeEquipResultDomain,
  WorkspaceKeepsakeEquipResultInteraction,
  WorkspaceKeepsakeSelectionInteraction,
  WorkspaceTranscendentEmbryoEquipResultInteraction,
} from './contracts/keepsake';
export type { WorkspaceRewardInteraction } from './contracts/rewards';
export type { WorkspaceAcquisitionConversionInteraction } from './contracts/traits';

/**
 * Public structured-workspace vocabulary. The projector constructs these
 * immutable products; application and React consumers import them only from
 * the `structured-workspace` entry point.
 */
export type WorkspaceAssessment = 'assessed' | 'blocked' | 'unassessed';
/** Whether an occurrence room-feature domain has reached engine assessment. */
export type WorkspaceFeatureAssessment = 'assessed' | 'unassessed';

/** Closed application state for a structurally supported room feature. */
/** Why an absent room feature cannot be switched on now. */
export type WorkspaceFeatureLock =
  /** The room's entry is not assessed yet. */
  | { readonly reason: 'unreached' }
  /** The rules refusing it here, each as one sentence. */
  | { readonly reason: 'refused'; readonly sentences: readonly string[] };

/** A condition a placed resource success relies on; guidance, not a finding. */
export interface WorkspaceResourceNote {
  readonly title: string;
  readonly description: string;
}

export type WorkspaceFeaturePresence =
  | {
      readonly kind: 'optionalAbsent';
      readonly enabled: boolean;
      /** Why it cannot be switched on, while not enabled. */
      readonly lock?: WorkspaceFeatureLock;
    }
  | { readonly kind: 'optionalPresent' }
  | { readonly kind: 'forcedPresent' };
export type WorkspaceProjectionSource = 'authored' | 'canonical' | 'progressive';
export type WorkspaceStatus = 'blocked' | 'empty' | 'incomplete' | 'invalid' | 'valid';

export type WorkspacePayloadEditIntent<Command extends ProjectCommand> = WorkspaceCommandIntent<
  Command | Extract<ProjectCommand, { readonly kind: 'ReplaceAcquisitionDisposition' }>
>;

export interface WorkspaceInteractionChoice<T> {
  readonly label: string;
  readonly value: T;
}

/** A room offered by game name, with the icon the rail shows for it. */
export interface WorkspaceRoomChoice extends WorkspaceInteractionChoice<string> {
  readonly roomIcon: WorkspaceRoomIcon;
  /** The room's number where many rooms share its icon. */
  readonly roomNumber?: string;
}

export interface WorkspaceCandidateInteraction<T> {
  readonly choices: readonly WorkspaceInteractionChoice<T>[];
  readonly key: string;
  readonly load: () => readonly CandidateOptionProjection<T, CandidateProjectionEvaluation>[];
  readonly owner: SemanticAddress;
  readonly selected?: T;
}

/** A native setting that knows, before loading candidates, whether its context is reached. */
export interface WorkspaceNativeCandidateInteraction<T> extends WorkspaceCandidateInteraction<T> {
  /** Read from retained products; the setting waits on an earlier choice when false. */
  readonly contextReached: boolean;
}

/**
 * A scalar setting whose support rests on route-wide math. Beside the raw
 * candidate domain it publishes the contextual-picker model, so its control
 * can state per-option support and the evidence behind it. The picker loads
 * separately and just as lazily as the domain it projects.
 */
export interface WorkspacePickerCandidateInteraction<T> extends WorkspaceCandidateInteraction<T> {
  /** A setting can wait on an earlier choice before its picker loads. */
  readonly contextReached?: boolean;
  readonly picker: { readonly load: () => ContextualPickerModel<T> };
}

/** One exact route-start or Postboss rack selection, with engine-backed option support. */

interface WorkspaceRoomInteractionBase {
  readonly choices: readonly {
    readonly category: string;
    readonly gameName: string;
    readonly label: string;
  }[];
  readonly key: string;
  readonly owner: TargetAddress | OccurrenceAddress;
  readonly load: () => ContextualPickerModel<RoomDeclaration>;
  /** The icon of a room this picker offers or holds, as the rail shows it. */
  readonly roomIcon: (room: RoomDeclaration) => WorkspaceRoomIcon;
  /** That room's number where many rooms share its icon. */
  readonly roomNumber: (room: RoomDeclaration) => string | undefined;
  readonly selected?: RoomDeclaration;
}

export type WorkspaceRoomInteraction =
  | (WorkspaceRoomInteractionBase & {
      readonly kind: 'startRoom';
      readonly owner: OccurrenceAddress;
    })
  | (WorkspaceRoomInteractionBase & {
      /**
       * Door 1 of an authored empty generated decision can author either its
       * ordinary target or the decision-owned atomic takeover batch. The
       * visible control remains target-addressed; the takeover evidence and
       * bound mutation retain the exact decision owner.
       */
      readonly decisionOwner: ExitDecisionAddress;
      /** A terminal Hub choice authors the Hub, while feedback retains the visible target owner. */
      readonly readinessOwner: SemanticAddress;
      readonly intentFor: (gameName: string) => WorkspaceDecisionEntryRoomCommandIntent;
      readonly kind: 'decisionEntryRoom';
      readonly owner: TargetAddress;
    })
  | (WorkspaceRoomInteractionBase & {
      readonly intentFor: (gameName: string) => WorkspaceTargetRoomCommandIntent;
      readonly kind: 'targetRoom';
      readonly owner: TargetAddress;
    });

/** One complete authored command plus navigation behavior owned by its interaction. */
export interface WorkspaceCommandIntent<Command extends ProjectCommand = ProjectCommand> {
  readonly command: Command;
  readonly focus?: {
    readonly owner: SemanticAddress;
    readonly timing: 'after' | 'before';
  };
}

/** Several commands applied in order as one edit and one Undo step. */
export interface WorkspaceCommandsIntent<Command extends ProjectCommand = ProjectCommand> {
  readonly commands: readonly Command[];
}

type WorkspaceTargetRoomCommandIntent = WorkspaceCommandIntent<
  Extract<ProjectCommand, { readonly kind: 'CreateTarget' | 'ReplaceOccurrenceRoom' }>
>;

type WorkspaceDecisionEntryRoomCommandIntent = WorkspaceCommandIntent<
  Extract<
    ProjectCommand,
    {
      readonly kind:
        | 'CreateTarget'
        | 'ReplaceWithTakeoverBatch'
        | 'InitializeExitDecision'
        | 'CreateTakeoverBatch'
        | 'ReplaceWithHubDecision';
    }
  >
>;

export interface WorkspaceInteractionCatalog {
  readonly chaosExits: ReadonlyMap<string, WorkspaceChaosExitInteraction>;
  readonly chaosSpawns: ReadonlyMap<string, WorkspaceChaosSpawnInteraction>;
  readonly zagreusContracts: ReadonlyMap<string, WorkspaceZagreusContractInteraction>;
  readonly zagreusSpawns: ReadonlyMap<string, WorkspaceZagreusSpawnInteraction>;
  readonly batchRewardStores: ReadonlyMap<string, WorkspaceBatchRewardStoreInteraction>;
  readonly encounterPhases: ReadonlyMap<string, WorkspaceEncounterInteraction>;
  readonly encounterCustomizations: ReadonlyMap<string, WorkspaceEncounterCustomizationInteraction>;
  readonly nemesisEvents: ReadonlyMap<string, WorkspaceNemesisEventInteraction>;
  readonly figLeafSkips: ReadonlyMap<string, WorkspaceFigLeafInteraction>;
  readonly aetosAppearances: ReadonlyMap<
    string,
    import('./contracts/locals').WorkspaceAetosInteraction
  >;
  readonly nemesisBets: ReadonlyMap<
    string,
    import('./contracts/locals').WorkspaceNemesisBetInteraction
  >;
  readonly gorgonConditions: ReadonlyMap<string, WorkspaceGorgonConditionInteraction>;
  readonly erisObservations: ReadonlyMap<string, WorkspaceErisObservationInteraction>;
  readonly challengeSwitches: ReadonlyMap<
    string,
    import('./contracts/features').WorkspaceChallengeSwitchInteraction
  >;
  /** Each pressed locked door's fight customization, by its press's interaction key. */
  readonly unlockExitEncounters: ReadonlyMap<
    string,
    import('./contracts/locals').WorkspaceEncounterCustomizationInteraction
  >;
  readonly exitSelections: ReadonlyMap<string, WorkspaceExitSelectionInteraction>;
  readonly fieldsCageOutcomes: ReadonlyMap<string, WorkspaceFieldsCageOutcomeInteraction>;
  readonly fieldsSpatialPoints: ReadonlyMap<string, WorkspaceFieldsSpatialPointInteraction>;
  readonly roomActions: ReadonlyMap<string, WorkspaceRoomActionInteraction>;
  readonly hubSlots: ReadonlyMap<string, WorkspaceHubSlotInteraction>;
  readonly hubBoardResets: ReadonlyMap<string, WorkspaceHubBoardResetInteraction>;
  readonly hubActionOrders: ReadonlyMap<string, WorkspaceHubActionOrderInteraction>;
  readonly rewards: ReadonlyMap<string, WorkspaceRewardInteraction>;
  readonly acquisitionConversions: ReadonlyMap<string, WorkspaceAcquisitionConversionInteraction>;
  readonly traitOffers: ReadonlyMap<string, WorkspaceTraitOfferInteraction>;
  readonly levelResolutions: ReadonlyMap<string, WorkspaceLevelResolutionInteraction>;
  readonly steadyGrowth: ReadonlyMap<string, WorkspaceSteadyGrowthInteraction>;
  readonly transcendentEmbryo: ReadonlyMap<string, WorkspaceTranscendentEmbryoInteraction>;
  readonly fountainRarity: ReadonlyMap<string, WorkspaceFountainRarityInteraction>;
  readonly judgmentArcana: ReadonlyMap<string, WorkspaceJudgmentArcanaInteraction>;
  readonly figurineArcana: ReadonlyMap<string, WorkspaceFigurineArcanaInteraction>;
  readonly keepsakeSelections: ReadonlyMap<string, WorkspaceKeepsakeSelectionInteraction>;
  readonly keepsakeEquipResults: ReadonlyMap<string, WorkspaceKeepsakeEquipResultInteraction>;
  readonly rewardWheelOfferCounts: ReadonlyMap<string, WorkspacePickerCandidateInteraction<number>>;
  readonly rewardWheelPicks: ReadonlyMap<string, WorkspaceNativeCandidateInteraction<number>>;
  readonly rewardWheelStores: ReadonlyMap<string, WorkspacePickerCandidateInteraction<string>>;
  readonly rooms: ReadonlyMap<string, WorkspaceRoomInteraction>;
  /** O-specific authored structure: whether the optional third Ship phase is active. */
  readonly shipCombatPhaseCounts: ReadonlyMap<string, WorkspacePickerCandidateInteraction<2 | 3>>;
  readonly shopOffers: ReadonlyMap<string, WorkspaceShopOfferInteraction>;
  readonly phantomExits: ReadonlyMap<string, WorkspacePhantomExitInteraction>;
  readonly roomRerolls: ReadonlyMap<string, WorkspaceRoomRerollsInteraction>;
  /** Each Well and Pool's Interact picker. */
  /** Each World Shop, Hermes Shrine and Pedestal entry. */
  readonly roomObjectEntries: ReadonlyMap<
    string,
    import('./contracts/features').WorkspaceRoomObjectEntryInteraction
  >;
  /** Each room's keyed placement choices: object anchors, layout and Fields points. */
  readonly roomChoices: ReadonlyMap<
    string,
    import('./contracts/features').WorkspaceRoomChoicesInteraction
  >;
  /** Each Well or Pool reroll's slot pins. */
  readonly featureRollSlots: ReadonlyMap<
    string,
    import('./contracts/features').WorkspaceFeatureRollSlotInteraction
  >;
  /** One declaration-keyed Pool slot, with engine-derived contextual candidates. */
  readonly purgingPoolSlots: ReadonlyMap<string, WorkspacePurgingPoolSlotInteraction>;
  readonly hermesShrineOffers: ReadonlyMap<string, WorkspaceHermesShrineOfferInteraction>;
  readonly stygianWellOffers: ReadonlyMap<string, WorkspaceStygianWellOfferInteraction>;
  readonly stygianWellTwistResults: ReadonlyMap<string, WorkspaceStygianWellTwistResultInteraction>;
  readonly resourcePlacements: ReadonlyMap<string, WorkspaceResourcePlacementInteraction>;
  readonly localVisitOrders: ReadonlyMap<string, WorkspaceLocalVisitOrderInteraction>;
  readonly localVisitGenerations: ReadonlyMap<string, WorkspaceLocalVisitGenerationInteraction>;
  readonly starts: ReadonlyMap<string, WorkspaceStartInteraction>;
  readonly topologyRemovals: ReadonlyMap<string, WorkspaceTopologyRemovalInteraction>;
}

export class StructuredWorkspaceProjectionContractError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'StructuredWorkspaceProjectionContractError';
  }
}

export function workspaceInteractionKey(owner: SemanticAddress): string {
  return semanticAddressKey(owner);
}

/** The main room's exit at one place of its side-visit sequence. */
export function workspaceLocalVisitLeaveKey(
  order: LocalVisitOrderAddress,
  position: number,
): string {
  return `${semanticAddressKey(order)}:leave:${position}`;
}

export function requireWorkspaceInteraction<T>(
  interactions: ReadonlyMap<string, T>,
  key: string,
): T {
  const interaction = interactions.get(key);
  if (interaction === undefined) {
    throw new StructuredWorkspaceProjectionContractError(`interaction ${key} is missing`);
  }
  return interaction;
}

export type WorkspaceRoomPickerControl =
  | {
      readonly address: TargetAddress;
      readonly kind: 'targetRoomPicker';
      readonly target:
        | {
            readonly kind: 'existing';
            readonly occurrence: OccurrenceAddress;
            readonly selectedGameName: string;
          }
        | { readonly kind: 'missing' };
    }
  | {
      /**
       * The first physical target remains the visible, marker-owning control,
       * while takeover candidates and commands retain their decision owner.
       */
      readonly address: TargetAddress;
      readonly decisionOwner: ExitDecisionAddress;
      readonly kind: 'decisionEntryRoomPicker';
      /**
       * The decision assembly, rather than candidate availability, owns whether
       * an ordinary first target is locally ready to mutate.
       */
      readonly ordinaryTargetAuthoring: WorkspaceMissingTargetAuthoring;
      readonly persistence: 'authored' | 'uncommitted';
      /**
       * The engine-owned static `CreateTarget` domain for this exact target.
       * It remains independent of evaluated candidate reachability, so an
       * incomplete retained prefix can be editable without allowing a room
       * beyond a terminal or bounded Hub-entry progression.
       */
      readonly ordinaryTargetGameNames: readonly string[];
      /** The declaration-owned terminal Hub candidate, when this is the bounded N frontier. */
      readonly hub?: {
        readonly decision: import('@run-planner/engine/authored-project').HubDecisionAddress;
        readonly gameName: string;
      };
      readonly takeoverGameNames: readonly string[];
    }
  | {
      readonly address: OccurrenceAddress;
      readonly candidateGameNames: readonly string[];
      readonly kind: 'startRoomPicker';
      readonly selectedGameName: string;
    };

export interface WorkspaceShipStructurePhase {
  readonly key: string;
  readonly label: string;
  readonly rewardWheelKey?: string;
}

export interface WorkspaceShipPhasePresentation {
  readonly tab: Extract<
    WorkspaceRoomTab,
    'shipIntroActions' | 'shipCombat1Actions' | 'shipCombat2Actions'
  >;
  readonly actionRows: readonly WorkspaceRoomActionRow[];
  readonly encounter?: WorkspaceEncounterPhase;
  readonly key: string;
  readonly label: string;
  /**
   * Engine-ordered lifecycle entries on this phase's tab, including automatic effects: from
   * its Combat (the Intro from room entry) through the gate row of the next phase's Combat.
   */
  readonly timeline: readonly WorkspaceRoomLifecycleTimelineEntry[];
  /** This phase's authored rows past the room's stop, waiting until the walk reaches them. */
  readonly notReached?: WorkspaceRoomActions['timeline']['notReached'];
  /** Where the walk stops before this phase: its room's Overview, or an earlier phase. */
  readonly waitsOn?: import('./contracts/timeline').WorkspaceTimelineWait;
  /** The phase the walk's frontier stands in, which shows the room's live row. */
  readonly holdsLive?: true;
  /** The active wheel the next phase's combat is chosen at, opened and taken on this tab. */
  readonly wheel?: WorkspaceRewardWheelDescriptor;
  /** The wheel's offer rerolls, where it can or did reroll. */
  readonly wheelRerolls?: import('./contracts/structure').WorkspaceRoomRerolls;
}

/** Closed, render-ready composition for one direct occurrence workbench. */
export type WorkspaceRoomWorkbenchPresentation =
  | {
      readonly kind: 'standard';
      readonly encounterPhases: readonly WorkspaceEncounterPhase[];
      readonly features: readonly WorkspaceRoomFeature[];
      readonly roomActions?: WorkspaceRoomActions;
    }
  | {
      readonly kind: 'fields';
      readonly encounterPhases: readonly WorkspaceEncounterPhase[];
      readonly features: readonly WorkspaceRoomFeature[];
      readonly fields: Extract<WorkspaceRoomLocal, { readonly kind: 'fields' }>;
      readonly roomActions?: WorkspaceRoomActions;
    }
  | {
      readonly kind: 'ship';
      readonly combatPhaseCount: 2 | 3;
      readonly features: readonly WorkspaceRoomFeature[];
      readonly phases: readonly WorkspaceShipPhasePresentation[];
      /** Retained inactive/obsolete rows remain visible once, outside active phases. */
      readonly repairRows: readonly WorkspaceRoomActionRow[];
      readonly roomActions?: WorkspaceRoomActions;
    }
  | {
      readonly kind: 'shop';
      readonly features: readonly WorkspaceRoomFeature[];
      readonly roomActions?: WorkspaceRoomActions;
      readonly shop: Extract<WorkspaceRoomLocal, { readonly kind: 'shop' }>;
    };

/**
 * This room's boss-door pool, selected by the target boss's own declaration —
 * no biome or room-name test participates. A boss that resolves its entered
 * store from the chosen offer needs one authored, so it gets the editor; a
 * pinned boss reports its fixed pool; a boss excluded from the store count
 * reports that the pool is ignored. Absent entirely on a room with no boss door.
 *
 * The editor is addressed by an ordinary `BatchRewardStoreAddress` and bound
 * into the ordinary batch reward-store interaction catalog, so its presentation
 * is the batch selector unchanged. The read-only variants carry no address,
 * interaction or marker: they raise no findings and nothing navigates to them.
 */
export type WorkspaceBossDoorRewardStoreControl =
  | {
      readonly kind: 'editor';
      readonly address: BatchRewardStoreAddress;
      readonly label: string;
      readonly marker: WorkspaceMarker;
      readonly selected?: string;
      readonly storeChoices: readonly WorkspaceInteractionChoice<string>[];
    }
  /** The boss pins its entered store: the pool is fixed, for the reason told. */
  | {
      readonly kind: 'fixed';
      readonly label: string;
      readonly notes: readonly WorkspaceDoorNote[];
    }
  /** The boss records no entered store: whatever the door carries counts as none. */
  | {
      readonly kind: 'ignored';
      /** The pool the door carries, where one is authored. */
      readonly label?: string;
      readonly effective: WorkspaceEffectiveRewardPool;
      readonly notes: readonly WorkspaceDoorNote[];
    };

export interface WorkspaceRoomSummary {
  readonly address: OccurrenceAddress;
  /** The room's challenge switch anchors and the objects on them. */
  readonly objectSlots?: import('./contracts/features').WorkspaceRoomObjectSlots;
  /** The room's flip and entry; absent for a room without map points. */
  readonly layout?: import('./contracts/features').WorkspaceRoomLayout;
  /** The room's map points, where the catalog declares them. */
  readonly map?: import('./contracts/features').WorkspaceRoomMap;
  readonly bossDoorRewardStore?: WorkspaceBossDoorRewardStoreControl;
  /** Present exactly where the room declares a hidden door back to the Hub. */
  readonly phantomExit?: WorkspacePhantomExitControl;
  /** Authored detail activation is deliberately separate from evaluated entry. */
  readonly detailsActive: boolean;
  /** Complete reward surface exposed by this room's selected-offer binding. */
  readonly offerRewardRewards: readonly WorkspaceDoorReward[];
  /** Active pool-backed encounter phases in declaration/lifecycle order. */
  readonly encounterPhases: readonly WorkspaceEncounterPhase[];
  readonly entered: boolean;
  /** The walk stops before entering the room: its content waits until the walk enters it. */
  readonly notReached?: true;
  readonly gameName: string;
  readonly kind: RoomDeclaration['kind'];
  readonly label: string;
  /** All room-local owners used for inspector and rail containment routing. */
  readonly localDetailMarkers: readonly WorkspaceMarker[];
  readonly marker: WorkspaceMarker;
  readonly occurrenceId: OccurrenceId;
  readonly roomLocal: WorkspaceRoomLocal;
  /** The room's kind icon, as the rail and room pickers show it. */
  readonly roomIcon: WorkspaceRoomIcon;
  /** The room's number where many rooms share its icon, such as 13 for Combat 13. */
  readonly roomNumber?: string;
  /**
   * The run's room depth on entering this room, from the engine's room-entered
   * run state; absent while the room is not reached.
   */
  readonly runDepth?: number;
  readonly workbench: WorkspaceRoomWorkbenchPresentation;
  /** Closed tab placement for engine-owned lifecycle snapshots. */
  readonly runStateByTab: Readonly<Partial<Record<WorkspaceRoomTab, WorkspaceRunStateLauncher>>>;
  /** The Timeline tab holding the room's Doors open and exit rows. */
  readonly doorsTab: WorkspaceRoomTab;
  /** One shared entered-room chronology across every semantic participant. */
  readonly placementRepairs?: readonly import('./contracts/timeline').WorkspaceGeneratedPickupPlacementRepair[];
  readonly roomActions?: WorkspaceRoomActions;
  /**
   * Closed Anomaly takeover controls. The semantic assembly derives this from
   * the containing generated-host declaration; React never evaluates the source
   * gate, replacement cap, or reward legality.
   */
  readonly anomaly?: WorkspaceAnomalyControl;
  /** Declared Midshop spawn capability; the authored door remains occurrence-owned. */
  readonly zagreusSpawn?: WorkspaceZagreusSpawnControl;
  /** Declared Chaos spawn capability; the authored door remains occurrence-owned. */
  readonly chaosSpawn?: WorkspaceChaosSpawnControl;
  readonly rewardControls: readonly WorkspaceRewardControl[];
  /** Route-owned selected successful tool interactions, presented at their exact room. */
  readonly resources?: readonly {
    readonly address: RoomFeatureAddress;
    readonly family: import('@run-planner/engine/catalog-schema').ResourceFamily;
    /** The element a success grants here, from the room's declared rule. */
    readonly element?: 'Fire' | 'Air' | 'Earth' | 'Water';
    readonly label: string;
    readonly marker: WorkspaceMarker;
    readonly action: 'add' | 'move' | 'remove';
    readonly interactionKey: string;
    readonly legal: boolean;
    /** Why the success cannot be placed here, while it is not legal. */
    readonly lock?: WorkspaceFeatureLock;
    /** A condition the success placed here relies on. */
    readonly note?: WorkspaceResourceNote;
    /** Only present when selecting this room would replace another placement. */
    readonly currentPlacement?: {
      readonly address: import('@run-planner/engine/authored-project').OccurrenceAddress;
      readonly biomeKey: string;
      /** The placement room as references name it. */
      readonly place: import('@planner/projections/placeName').PlaceName;
      /** The placement room's run depth on entry, where it is reached. */
      readonly runDepth?: number;
    };
  }[];
  readonly roomPicker?: WorkspaceRoomPickerControl;
  /** A Boss-only fixed effect at its ordinary Boss-defeated lifecycle seam. */
  readonly judgment?: {
    readonly address: JudgmentArcanaAddress;
    readonly inactiveArcanaKeys: readonly string[];
    readonly marker: WorkspaceMarker;
    readonly requiredCount: number;
    readonly value: readonly string[];
  };
  /** A second, independent Boss-only draw immediately after Judgment. */
  readonly figurine?: {
    readonly address: FigurineArcanaAddress;
    readonly inactiveArcanaKeys: readonly string[];
    readonly marker: WorkspaceMarker;
    readonly requiredCount: number;
    readonly rarity: TraitRarity;
    readonly value: readonly string[];
  };
  /** A Postboss-only ordinary room-local rack selection. */
  readonly keepsakeSelection?: {
    readonly address: KeepsakeSelectionAddress;
    readonly equipResult?: {
      readonly address: KeepsakeEquipResultAddress;
      readonly marker: WorkspaceMarker;
    };
    readonly marker: WorkspaceMarker;
    /** The keepsake held arriving at the rack, when the room's Run State is known. */
    readonly heldKeepsake?: { readonly key: string; readonly label: string };
    /** Absent while the rack leaves the held keepsake unchanged. */
    readonly selectedKeepsakeKey?: string;
  };
  /** A declared Eris host on this route; spawning is the author's observation, fixed on entry. */
  readonly erisObservation?: {
    readonly address: RoomFeatureAddress;
    readonly interactionKey: string;
    readonly marker: WorkspaceMarker;
    readonly spawned: boolean;
  }; /** A challenge switch host; the switch is the author's observation, rolled on entry. */
  readonly challengeSwitch?: import('./contracts/features').WorkspaceChallengeSwitch;
  /** A lock host's doors: their locks on the Overview, their presses on the Timeline. */
  readonly lockedDoors?: import('./contracts/features').WorkspaceLockedDoors;
}

export interface StructuredWorkspaceContextualServices {
  readonly candidateSessions: CandidateSessionFactory;
  readonly contextualPicker: ContextualPickerProjectionService;
  readonly rewardPicker: RewardPickerProjectionService;
  readonly traitDomain: TraitDomainProjectionService;
}

/** Whether a Ship room has repairs to show on its own tab: retained rows or unlanded outcomes. */
export function hasShipRepairs(
  workbench: Extract<WorkspaceRoomWorkbenchPresentation, { readonly kind: 'ship' }>,
): boolean {
  return (
    workbench.repairRows.length > 0 ||
    (workbench.roomActions?.unlandedSteadyGrowth?.length ?? 0) > 0 ||
    (workbench.roomActions?.unlandedTranscendentEmbryo?.length ?? 0) > 0
  );
}
