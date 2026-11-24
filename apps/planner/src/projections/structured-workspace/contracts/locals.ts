import type {
  AuthoredEncounterCustomization,
  AuthoredGeneratedEncounterCustomization,
  AuthoredNemesisBetOutcome,
  AuthoredNemesisRandomEventKind,
  AuthoredNemesisRandomEventOutcome,
  AetosPhaseAddress,
  AnomalyClearedPhaseAddress,
  NemesisBetPhaseAddress,
  EncounterPhaseAddress,
  FigLeafPhaseAddress,
  GorgonPhaseAddress,
  FieldsSpatialAddress,
  FieldsSpatialTarget,
  LocalVisitDecisionAddress,
  LocalVisitOrderAddress,
  LocalVisitSlotAddress,
  NemesisRandomEventAddress,
  OccurrenceAddress,
  OccurrenceId,
  ProjectCommand,
  RewardWheelAddress,
  RoomFeatureAddress,
  SideRoomGeneration,
} from '@run-planner/engine/authored-project';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import type { CandidateOptionProjection } from '@planner/projections/candidates/candidateProjection';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import type { WorkspaceMarker } from './navigation';
import type { WorkspaceDoorContract, WorkspacePlanEndAvailability } from './structure';
import type { WorkspaceTraitOfferControl } from './traits';
import type { WorkspaceCountedRewardControl, WorkspaceExplicitRewardControl } from './rewards';
import type { WorkspaceShopOfferDescriptor, WorkspaceShopSupplementalDescriptor } from './commerce';
import type { WorkspaceRoomMapPoint } from './features';
import type {
  WorkspaceNativeCandidateInteraction,
  WorkspaceCommandIntent,
  WorkspaceCommandsIntent,
  WorkspacePickerCandidateInteraction,
  WorkspaceInteractionChoice,
  WorkspaceRoomSummary,
  WorkspaceShipStructurePhase,
} from '../contract';

export interface WorkspaceFieldsCageOutcomeInteraction extends WorkspacePickerCandidateInteraction<
  'min' | 'max'
> {
  readonly intentFor: (
    cageOutcome: 'min' | 'max',
  ) => WorkspaceCommandIntent<
    Extract<
      ProjectCommand,
      { readonly kind: 'ReplaceFieldsCageOutcome' | 'InitializeExitDecision' }
    >
  >;
}

export interface WorkspaceLocalVisitGenerationInteraction extends WorkspaceNativeCandidateInteraction<SideRoomGeneration> {
  readonly disabledReason?: string;
  readonly intentFor: (
    generation: SideRoomGeneration,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'SetLocalVisitGeneration' }>
  >;
  readonly owner: LocalVisitSlotAddress;
}

export interface WorkspaceLocalVisitOrderInteraction extends WorkspaceNativeCandidateInteraction<
  readonly OccurrenceId[]
> {
  readonly intentFor: (
    occurrenceIds: readonly OccurrenceId[],
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplaceLocalVisitOrder' }>>;
  /** Returns to the Hub at this exit and ends the plan in the main room, as one edit. */
  readonly endPlanIntent: WorkspaceCommandsIntent;
  /** Whether that edit leaves a plan that can end there; one engine evaluation, on first read. */
  readonly endPlanAvailability: () => WorkspacePlanEndAvailability;
  readonly owner: LocalVisitOrderAddress;
}

/**
 * One exact, pool-backed encounter phase. The interaction owns the complete
 * semantic mutation because the phase address—not a rendered ordinal or room
 * name—identifies the persisted selection.
 */
export interface WorkspaceEncounterInteraction {
  readonly intentFor: (
    encounterKey: string,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'SelectEncounter' }>>;
  readonly key: string;
  /**
   * The one lazy candidate contact returns the application-owned contextual
   * picker model rather than exposing raw encounter evidence to React.
   */
  readonly load: () => ContextualPickerModel<string>;
  /** The story or field NPC an encounter choice presents, when it presents one. */
  readonly npcKeyFor: (encounterKey: string) => string | undefined;
  /** The native encounter declaration an encounter choice resolves to. */
  readonly definitionKeyFor: (encounterKey: string) => string;
  readonly owner: EncounterPhaseAddress;
  readonly selected: string;
}

/** One declared encounter decision bound to its exact phase owner. */
export interface WorkspaceEncounterCustomizationInteraction {
  readonly intentFor: (
    decisionKey: string,
    value: AuthoredEncounterCustomization | null,
  ) => WorkspaceCommandIntent<
    Extract<
      ProjectCommand,
      {
        readonly kind:
          | 'ReplaceEncounterCustomization'
          | 'ReplaceChallengeSwitchCustomization'
          | 'ReplaceLockedExitCustomization';
      }
    >
  >;
  readonly key: string;
  /** A room phase, the challenge switch whose encounter this is, or a locked door's press. */
  readonly owner:
    | EncounterPhaseAddress
    | import('@run-planner/engine/authored-project').RoomFeatureAddress
    | import('@run-planner/engine/authored-project').RoomActionAddress;
  /**
   * Current exact-assembly assessment of the saved value, published atomically with
   * the bound intent and authored choices. Absent only when context is genuinely unavailable.
   */
  readonly generatedAssessment?: WorkspaceGeneratedEncounterAssessment;
  /** The phase composition with the saved value's counts and control applicability. */
  readonly generatedComposition?: WorkspaceEncounterComposition;
  /** Lazily requests the engine-built complete Customize result for this exact reached phase. */
  readonly initializeGenerated?: () => AuthoredGeneratedEncounterCustomization | undefined;
  /** Engine-assessed staged roster draft for this exact reached infinite-spawn phase. */
  readonly infiniteRosterDraftFor?: (typeKeys: readonly string[]) => WorkspaceInfiniteRosterDraft;
  /** Every decision's products for a dialog draft holding each decision's value. */
  readonly draftFor: (
    values: Readonly<Record<string, AuthoredEncounterCustomization | undefined>>,
  ) => WorkspaceEncounterCustomizationDraft;
}

/** One phase's customization products assessed against a dialog draft. */
export interface WorkspaceEncounterCustomizationDraft {
  /** The decisions with the draft's values, support and ordered-prefix use domains. */
  readonly decisions: readonly WorkspaceEncounterCustomizationDecision[];
  readonly generatedAssessment?: WorkspaceGeneratedEncounterAssessment;
  readonly generatedComposition?: WorkspaceEncounterComposition;
  /** Complete generated values built from the draft value. */
  readonly generatedEdits?: WorkspaceGeneratedEncounterEdits;
  /** Contextual generated-highlight domain for the draft customization. */
  readonly generatedHighlightPicker?: ContextualPickerModel<string>;
  /** Assesses a local whole-wave draft against the draft value without publishing it. */
  readonly generatedWaveDraftFor?: (
    waveIndex: number,
    confirmedSeedCount: number,
    typeKeys: readonly string[],
  ) => WorkspaceGeneratedWaveDraft;
  /** Engine-backed Fangs target/perk picker products for the draft value. */
  readonly generatedFangsDraftFor?: (
    value: { readonly typeKey: string; readonly perkKeys: readonly string[] } | undefined,
  ) => WorkspaceGeneratedFangsDraft;
  /** Exact-context support for the draft roster; absent when none is drafted or reached. */
  readonly infiniteRosterSupported?: boolean;
}

type Generated = AuthoredGeneratedEncounterCustomization;

export interface WorkspaceGeneratedEncounterEdits {
  /** `sampledBudgetKeys` is the finished wave draft's engine product. */
  readonly replaceWaveEnemies: (
    waveIndex: number,
    typeKeys: readonly string[],
    sampledBudgetKeys: readonly string[],
  ) => Generated;
  readonly setSharedEnemy: (highlightKey: string) => Generated;
  readonly setWaveCount: (waveCount: number) => Generated;
  readonly setBaseRoll: (baseRoll: number) => Generated;
  readonly setAllocation: (waveIndex: number, key: string, allocation: number) => Generated;
  readonly removeLastEnemy: (waveIndex: number) => Generated;
  readonly setFangsTarget: (typeKey: string) => Generated;
  readonly setFangsPerks: (perkKeys: readonly string[]) => Generated;
  readonly setMenaceTarget: (waveIndex: number, sourceKey: string, targetKey: string) => Generated;
  readonly setMenaceCount: (waveIndex: number, sourceKey: string, count: number) => Generated;
}

export type WorkspaceInfiniteRosterDraftChoice =
  { readonly kind: 'finish' } | { readonly kind: 'enemy'; readonly key: string };

export interface WorkspaceInfiniteRosterDraft {
  readonly picker: ContextualPickerModel<WorkspaceInfiniteRosterDraftChoice>;
  readonly stepLabel: string;
}

export type WorkspaceGeneratedWaveDraftChoice =
  | { readonly kind: 'finish' }
  | { readonly kind: 'confirmSeed'; readonly key: string }
  | { readonly kind: 'enemy'; readonly key: string };

export interface WorkspaceGeneratedWaveDraft {
  readonly completesAutomatically: boolean;
  readonly picker: ContextualPickerModel<WorkspaceGeneratedWaveDraftChoice>;
  readonly stepLabel: string;
  readonly sampledBudgetKeys: readonly string[];
}

export type WorkspaceGeneratedFangsDraftChoice =
  | { readonly kind: 'type'; readonly key: string }
  | { readonly kind: 'perk'; readonly key: string }
  | { readonly kind: 'perkPrefix'; readonly perkKeys: readonly string[] }
  | { readonly kind: 'finish' };

export interface WorkspaceGeneratedFangsDraft {
  readonly picker: ContextualPickerModel<WorkspaceGeneratedFangsDraftChoice>;
  readonly stepLabel: string;
}

export interface WorkspaceGeneratedEncounterAssessment {
  readonly issues: readonly {
    /** Identity across drafts; the message wording may change with its counts. */
    readonly key: string;
    readonly message: string;
    readonly waveIndex?: number;
    readonly field?: 'baseRoll' | 'waveCount' | 'highlight' | 'fangs' | 'enemies';
  }[];
  readonly composition: 'active' | 'missingWaveCount' | 'missingHighlight';
  readonly budgetDomain?: {
    readonly baseRoll: { readonly min: number; readonly max: number };
    readonly total: { readonly min: number; readonly max: number };
  };
  readonly budget?: {
    readonly kind: 'exact' | 'range';
    readonly waveBudgets:
      readonly number[] | readonly { readonly min: number; readonly max: number }[];
  };
  readonly waves: readonly {
    readonly waveIndex: number;
    readonly menaceCells?: Readonly<
      Record<
        string,
        {
          readonly replacementLabel: string;
          /** The replacement enemy's key once one is fixed or selected. */
          readonly replacementKey?: string;
          readonly picker?: ContextualPickerModel<string>;
        }
      >
    >;
    readonly additionalTypeCount: { readonly min: number; readonly max: number };
    readonly seeds: readonly {
      readonly key: string;
      readonly kind: 'fixed' | 'template' | 'highlight';
    }[];
    readonly sampledBudgetKeys: readonly string[];
    readonly countPreview?: readonly {
      readonly key: string;
      readonly requested?: number;
      readonly remainder?: number;
      readonly effective?: number;
      readonly count?: number;
      readonly cap?: number;
      readonly capOverflow?: readonly { readonly fromKey: string; readonly count: number }[];
    }[];
  }[];
}

/** Render-ready engine composition view of one combat phase. */
export interface WorkspaceEncounterComposition {
  readonly label: string;
  /** Shown beside the start action while the game still chooses the enemies. */
  readonly statusLabel?: string;
  readonly editable: boolean;
  readonly waveCount: { readonly min: number; readonly max: number; readonly value?: number };
  readonly waves: readonly {
    readonly waveIndex: number;
    readonly editable: boolean;
    readonly source: 'fixed' | 'authored' | 'native';
    readonly spawns: readonly {
      readonly enemyKey: string;
      readonly label: string;
      readonly count?: number;
    }[];
  }[];
  readonly sharedEnemy: boolean;
  readonly fangs: boolean;
  readonly menace: boolean;
}

export interface WorkspaceNemesisEventSelection {
  /** Persisted authored choice key that selects the native Nemesis event. */
  readonly encounterKey: string;
  readonly owner: NemesisRandomEventAddress;
  readonly familyPicker: ContextualPickerModel<AuthoredNemesisRandomEventKind>;
  readonly familyIntentFor: (
    family: AuthoredNemesisRandomEventKind,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'SelectNemesisRandomEventFamily' }>
  >;
}

export interface WorkspaceNemesisEventInteraction extends WorkspaceNemesisEventSelection {
  readonly detailIntentFor: (
    value: AuthoredNemesisRandomEventOutcome & { readonly reward: ResolvedRewardOffer | null },
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceNemesisRandomEventInteraction' }>
  >;
  /** Whether the event's candidate context is reached; only then can its details be chosen. */
  readonly contextReached: boolean;
  readonly key: string;
  readonly load: () => WorkspaceNemesisEventDomain | undefined;
  readonly reward: ResolvedRewardOffer | null;
  readonly value: AuthoredNemesisRandomEventOutcome | null;
  readonly fixedResultLabel?: string;
  /** The fixed result's reward type, drawn as its chip. */
  readonly fixedResultRewardType?: string;
  /** What her event drops in place of her offer, such as a failed contest's Consolation. */
  readonly settledResult?: { readonly label: string; readonly rewardType: string };
  readonly selectedRewardLabel?: string;
  readonly selectedTraitLabel?: string;
  /** The free item's game offer condition on hero state the plan does not track. */
  readonly selectedOfferCondition?: import('@run-planner/engine/reward-kernel').ShopOptionEntry['unmodeledOfferCondition'];
  /** How the interaction ended its encounter: a trade's answer or the contest's result. */
  readonly outcome?: WorkspaceNemesisEventOutcome;
}

/** The settled end of a Nemesis event, chosen where its encounter ends. */
export interface WorkspaceNemesisEventOutcome {
  /** Null while her answer is unanswered. */
  readonly selected: string | null;
  readonly choices: readonly { readonly value: string; readonly label: string }[];
  readonly intentFor: (
    value: string,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceNemesisRandomEventInteraction' }>
  >;
}

/** One concrete family-owned editor domain at the exact Nemesis interaction. */
export interface WorkspaceNemesisEventDomain {
  readonly rewardPicker?: ContextualPickerModel<string>;
  readonly traitPicker?: ContextualPickerModel<string>;
}

/** Phase-local Fig Leaf choice; eligibility is supplied by the engine. */
export interface WorkspaceFigLeafInteraction {
  readonly intentFor: (
    value: boolean,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplaceFigLeafSkip' }>>;
  readonly key: string;
  readonly owner: EncounterPhaseAddress;
  readonly selected: boolean;
  readonly supported: boolean;
}

/** Records whether Eris stood in a declared host; the engine derives her talk and gift. */
export interface WorkspaceErisObservationInteraction {
  readonly intentFor: (
    spawned: boolean,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'SetErisSpawned' }>>;
  readonly key: string;
  readonly owner: OccurrenceAddress;
  readonly spawned: boolean;
}

export interface WorkspaceAetosInteraction {
  /** Whether the phase's Aetos context is reached; a retained wave otherwise waits. */
  readonly contextReached: boolean;
  readonly intentFor: (
    value: number | null,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplaceAetosWave' }>>;
  readonly key: string;
  readonly owner: EncounterPhaseAddress;
  readonly selectedWave?: number;
  readonly waves: readonly number[];
}

/** A Nemesis combat's kill race. */
export interface WorkspaceNemesisBetInteraction {
  readonly choices: readonly {
    readonly label: string;
    readonly value: AuthoredNemesisBetOutcome;
  }[];
  readonly intentFor: (
    value: AuthoredNemesisBetOutcome,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceNemesisBetOutcome' }>
  >;
  readonly key: string;
  /** Null while the kill race is unanswered. */
  readonly outcome: AuthoredNemesisBetOutcome | null;
  readonly owner: EncounterPhaseAddress;
}

export interface WorkspaceGorgonConditionInteraction {
  readonly intentFor: (
    value: boolean,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceGorgonDeathDefianceCondition' }>
  >;
  readonly key: string;
  readonly owner: EncounterPhaseAddress;
  readonly selected: boolean;
  readonly supported: boolean;
}

export interface WorkspaceFieldsCageDescriptor {
  readonly control: WorkspaceCountedRewardControl;
  readonly key: string;
  /** The encounter phase its Unlock row starts. */
  readonly phaseKey: string;
  readonly label: string;
  /** The slot's short mark on its reward chip ("C1", "O3"); `label` names it in full. */
  readonly badge: string;
  readonly summary: string;
}

export interface WorkspaceFieldsOptionalRewardDescriptor {
  readonly control: WorkspaceCountedRewardControl;
  readonly key: string;
  readonly label: string;
  /** The slot's short mark on its reward chip ("C1", "O3"); `label` names it in full. */
  readonly badge: string;
  readonly summary: string;
}

/** One H Fields slot's optional point: a cage, an optional reward or the Nemesis event. */
export interface WorkspaceFieldsSpatialControl {
  readonly address: FieldsSpatialAddress;
  readonly target: FieldsSpatialTarget;
  readonly interactionKey: string;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  /** The stored point; null until the walk reaches the room. */
  readonly pointId: number | null;
  /** Each point the slot can take. */
  readonly pointChoices: readonly { readonly label: string; readonly value: number }[];
}

export interface WorkspaceFieldsSpatialPointInteraction {
  /** Read from retained products; the positions wait on an earlier choice when false. */
  readonly contextReached: boolean;
  readonly key: string;
  readonly owner: FieldsSpatialAddress;
  readonly selected: number | null;
  readonly choices: readonly { readonly label: string; readonly value: number }[];
  readonly load: () => readonly CandidateOptionProjection<number>[];
  readonly intentFor: (
    pointId: number,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceFieldsSpatialPoint' }>
  >;
}

export interface WorkspaceRewardWheelOfferDescriptor {
  readonly active: boolean;
  readonly control: WorkspaceCountedRewardControl;
  readonly key: string;
  readonly label: string;
  /** A held card enables rerolls here: the final-draw line keeps its place while empty. */
  readonly rerollLineReserved?: true;
  /** The offer after its rerolls, where it differs from the first draw. */
  readonly rerolledOffer?: import('@run-planner/engine/reward-kernel').ResolvedRewardOffer;
  readonly rerolledSummary?: string;
  /** Forfeit would take its current offer at its latest preview: the game's Onion. */
  readonly onion?: true;
}

export interface WorkspaceRewardWheelDescriptor {
  readonly active: boolean;
  readonly address: RewardWheelAddress;
  /** Declaration-owned combat phase whose completion settles this wheel. */
  readonly encounterPhaseKey: string;
  readonly key: string;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly offerCount: number;
  readonly offers: readonly WorkspaceRewardWheelOfferDescriptor[];
  readonly pickedOfferIndex: number;
  readonly storeKey: string;
}

/** One way the main room can be left at one of its exits: the Hub, or an open side room. */
export interface WorkspaceLocalVisitLeaveOption {
  /** `hub`, or the side room's slot key. */
  readonly key: string;
  /** The side room entered; absent for the Hub. */
  readonly occurrenceId?: OccurrenceId;
  /** The visit order this pick authors: later visits are kept, the Hub ends the list here. */
  readonly proposedOccurrenceIds: readonly OccurrenceId[];
}

/**
 * One exit of the main room in its visit sequence: the first exit, then one
 * after each side room's return, the last leading back to the Hub.
 */
export interface WorkspaceLocalVisitLeave {
  /** One-based: the side visit this exit starts, or the Hub return after the last. */
  readonly position: number;
  readonly interactionKey: string;
  readonly options: readonly WorkspaceLocalVisitLeaveOption[];
  /** The option picked here: a visited side room's slot key, or `hub`. */
  readonly selectedKey: string;
  /** This exit comes after the side visit the plan ends in. */
  readonly pastPlanEnd: boolean;
  /** The return from the side room picked here comes after the plan's end. */
  readonly returnPastPlanEnd: boolean;
}

/**
 * Render-ready data for one active, pool-backed phase. Catalog resolution and
 * candidate support happened before this product reaches React.
 */
export interface WorkspaceEncounterPhase {
  readonly address: EncounterPhaseAddress;
  readonly candidateChoices: readonly (WorkspaceInteractionChoice<string> & {
    /** Exact native identity for a directly mapped encounter choice. */
    readonly nativeEncounterDefinitionKey?: string;
  })[];
  /**
   * Declaration-owned selector affordance. Singleton pools remain semantic
   * phase owners, but cannot create a meaningful encounter selection UI.
   */
  readonly customizable: boolean;
  /** Concrete encounter-owned behavior decisions; absent means no customization capability. */
  readonly customization?: readonly WorkspaceEncounterCustomizationDecision[];
  /** Per-wave composition of a combat identity, before any generated assessment. */
  readonly composition?: WorkspaceEncounterComposition;
  readonly label: string;
  /** The phase's encounter name, labelling its identity picker. */
  readonly identityLabel: string;
  readonly marker: WorkspaceMarker;
  /**
   * The Timeline line that hosts this phase's events: room entry for a phase settled on
   * entry, its encounter's markers for a fight, or a Nemesis random event's talk row;
   * absent when it has none. Identity and customization are always authored in the
   * room Overview.
   */
  readonly timelineAnchor?: 'roomEntered' | 'encounter' | 'interaction';
  /** The engine settled this phase as skipped with Fig Leaf. */
  readonly skippedByFigLeaf?: true;
  readonly figLeaf?: {
    readonly address: FigLeafPhaseAddress;
    readonly marker: WorkspaceMarker;
    readonly interactionKey: string;
    readonly selected: boolean;
    readonly supported: boolean;
  };
  readonly aetos?: {
    readonly address: AetosPhaseAddress;
    readonly marker: WorkspaceMarker;
    readonly interactionKey: string;
    readonly contextReached: boolean;
    readonly selectedWave?: number;
    readonly waves: readonly number[];
  };
  /** Present while the phase resolves to a Nemesis combat with a kill race. */
  readonly nemesisBet?: {
    readonly address: NemesisBetPhaseAddress;
    readonly marker: WorkspaceMarker;
    readonly interactionKey: string;
    /** Null while the kill race is unanswered. */
    readonly outcome: AuthoredNemesisBetOutcome | null;
  };
  /** Present in an Anomaly, whose capture is answered at this phase's outcome. */
  readonly anomalyCleared?: {
    readonly address: AnomalyClearedPhaseAddress;
    readonly marker: WorkspaceMarker;
  };
  /** Selected encounter-local trait offer, when this phase owns one. */
  readonly traitOffer?: WorkspaceTraitOfferControl;
  readonly gorgonCondition?: {
    readonly address: GorgonPhaseAddress;
    readonly marker: WorkspaceMarker;
    readonly interactionKey: string;
    readonly selected: boolean;
    readonly supported: boolean;
  };
  readonly gorgonAthena?: WorkspaceTraitOfferControl;
  readonly selectedEncounter: {
    readonly key: string;
    readonly label: string;
    /** Resolved declaration identity when this phase maps to a native encounter. */
    readonly nativeEncounterDefinitionKey?: string;
    /** The story or field NPC the encounter presents. */
    readonly npcKey?: string;
  };
  readonly nemesisEvent?: {
    readonly marker: WorkspaceMarker;
    readonly owner: NemesisRandomEventAddress;
    readonly reward: ResolvedRewardOffer | null;
    /** The pickup her event settles: her offer, or a failed contest's Consolation. */
    readonly result: ResolvedRewardOffer | null;
    readonly value: AuthoredNemesisRandomEventOutcome | null;
  };
}

type WorkspaceEncounterCustomizationDecisionBase = {
  readonly key: string;
  readonly label: string;
  readonly value?: AuthoredEncounterCustomization;
  readonly valueSupported: boolean;
  readonly retainedChoiceLabels?: readonly { readonly key: string; readonly label: string }[];
};

type WorkspaceOrderedPrefixValue = Extract<
  import('@run-planner/engine/authored-project').AuthoredEncounterCustomization,
  { readonly kind: 'orderedPrefix' }
>;

export type WorkspaceEncounterCustomizationDecision =
  | (WorkspaceEncounterCustomizationDecisionBase & {
      readonly selection: {
        readonly kind: 'cocoonRewardPoint';
        readonly gameName: string;
        readonly spawnPointIds: readonly number[];
        /** Each spawn point's place on the room's map, in `spawnPointIds` order. */
        readonly points: readonly WorkspaceRoomMapPoint[];
      };
    })
  | (WorkspaceEncounterCustomizationDecisionBase & {
      readonly selection: {
        readonly kind: 'single';
        readonly choices: readonly { readonly key: string; readonly label: string }[];
      };
    })
  | (WorkspaceEncounterCustomizationDecisionBase & {
      readonly selection: {
        readonly kind: 'orderedPrefix';
        readonly choices: readonly { readonly key: string; readonly label: string }[];
        readonly maximumLength: 2;
        /** One engine domain per use, in order. */
        readonly uses: readonly {
          readonly availableChoiceKeys: readonly string[];
          readonly requiresEarlierUse: boolean;
          /** The authored value after choosing each available choice at this use. */
          readonly valueByChoiceKey: Readonly<Record<string, WorkspaceOrderedPrefixValue>>;
          /** The authored value after resetting this use; null clears the decision. */
          readonly defaultValue: WorkspaceOrderedPrefixValue | null;
        }[];
      };
    })
  | (WorkspaceEncounterCustomizationDecisionBase & {
      readonly selection: {
        readonly kind: 'cocoonCount';
        readonly minimum: number;
        readonly maximum: number;
      };
    })
  | (WorkspaceEncounterCustomizationDecisionBase & {
      readonly selection: {
        readonly kind: 'infiniteRoster';
        readonly choices: readonly { readonly key: string; readonly label: string }[];
      };
    })
  | (WorkspaceEncounterCustomizationDecisionBase & {
      readonly selection: {
        readonly kind: 'generated';
        readonly choices: readonly {
          readonly key: string;
          readonly label: string;
          readonly difficultyRating: number;
          readonly unitGroupSize?: number;
          readonly fangsCaveat?: 'squad';
          readonly menace?: import('@run-planner/engine/catalog-schema').EncounterEnemyChoice['menace'];
        }[];
        readonly fixedEnemies: readonly {
          readonly key: string;
          readonly label: string;
          readonly difficultyRating: number;
          readonly unitGroupSize?: number;
          readonly fangsCaveat?: 'squad';
          readonly menace?: import('@run-planner/engine/catalog-schema').EncounterEnemyChoice['menace'];
        }[];
        readonly waveCount: { readonly min: number; readonly max: number };
        readonly fangs?: {
          readonly perks: Readonly<
            Record<string, { readonly label: string; readonly maxPerRoom?: number }>
          >;
        };
      };
    });

interface WorkspaceLocalVisitSlotBase {
  readonly address: LocalVisitSlotAddress;
  /** Declared physical availability order for the parent-local pressure rule. */
  readonly availabilityRank: number;
  readonly entered: boolean;
  readonly enteredOrdinal: number | null;
  /** Fixed side-room declaration identity, including ungenerated slots. */
  readonly gameName: string;
  readonly occurrenceId: OccurrenceId;
  readonly key: string;
  readonly label: string;
  readonly marker: WorkspaceMarker;
  readonly physicalDoorId: number;
  /** The side room's kind icon, as room pickers show it. */
  readonly roomIcon: import('./structure').WorkspaceRoomIcon;
  /** The side room's number, which tells it from rooms sharing its icon. */
  readonly roomNumber?: string;
}

/** A generated local target publishes its retained ordinary occurrence workbench. */
export type WorkspaceLocalVisitSlot =
  | (WorkspaceLocalVisitSlotBase & {
      readonly door: WorkspaceDoorContract;
      readonly generation: 'generated';
      readonly room: WorkspaceRoomSummary;
      /** Ending the plan as the hero leaves this side room back into its main room. */
      readonly planEnd?: import('./structure').WorkspaceRoomPlanEnd;
    })
  | (WorkspaceLocalVisitSlotBase & {
      readonly generation: 'notGenerated';
    });

export interface WorkspaceLocalVisitDecision {
  readonly address: LocalVisitDecisionAddress;
  readonly marker: WorkspaceMarker;
  readonly order: LocalVisitOrderAddress;
  readonly orderMarker: WorkspaceMarker;
  readonly slots: readonly WorkspaceLocalVisitSlot[];
  readonly visitOrder: readonly OccurrenceId[];
  /** The main room's exits in order: one per side visit, then the Hub return. */
  readonly leaves: readonly WorkspaceLocalVisitLeave[];
}

export type WorkspaceRoomLocal =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'fixed';
      readonly marker: WorkspaceMarker;
      readonly offer: ResolvedRewardOffer | null;
      readonly summary: string;
      readonly control?: WorkspaceExplicitRewardControl;
    }
  | {
      readonly kind: 'incomingReward';
      readonly control: WorkspaceCountedRewardControl;
      readonly clockworkReward?: 'goal' | 'nonGoal';
      readonly summary: string;
    }
  | {
      readonly kind: 'fields';
      readonly cages: readonly WorkspaceFieldsCageDescriptor[];
      readonly spatial: readonly WorkspaceFieldsSpatialControl[];
      readonly optionalRewardCount: number;
      readonly optionalRewardCapacity: number;
      readonly optionalRewardCountValues: readonly number[];
      readonly optionalRewardCountAddress: RoomFeatureAddress;
      readonly optionalRewardCountMarker: WorkspaceMarker;
      readonly optionalRewards: readonly WorkspaceFieldsOptionalRewardDescriptor[];
      readonly owner: OccurrenceAddress;
      readonly groupKey: string;
    }
  | {
      readonly kind: 'ship';
      /** Authored structural activation for Ship Combat2, distinct from encounter identity. */
      readonly combatPhaseCount: 2 | 3;
      /** Active declaration-owned encounter slots in their envelope order. */
      readonly phases: readonly WorkspaceShipStructurePhase[];
      readonly wheels: readonly WorkspaceRewardWheelDescriptor[];
    }
  | {
      readonly kind: 'shop';
      readonly materialized: boolean;
      readonly offers: readonly WorkspaceShopOfferDescriptor[];
      readonly supplementalOffers: readonly WorkspaceShopSupplementalDescriptor[];
    };
