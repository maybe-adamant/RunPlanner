import type { SemanticAddress } from '@run-planner/engine/authored-project';
import type { CandidateOptionProjection } from '@planner/projections/candidates/candidateProjection';
import type { WorkspaceInteractionChoice } from '../contract';
import type {
  AcquisitionRoleAddress,
  AuthoredAllTogetherResult,
  AuthoredChaosTraitOffer,
  AuthoredCirceResolution,
  AuthoredConcaveStoneResult,
  AuthoredEchoLastRunBoonDraftRow,
  AuthoredEchoLastRunBoonOffer,
  AuthoredEchoLastRunBoonOption,
  AuthoredHexTreeConfiguration,
  AuthoredHexTreeEdit,
  AuthoredLevelResolution,
  AuthoredTraitCarrierChild,
  AuthoredTraitOffer,
  AuthoredTraitOfferTraits,
  AuthoredTraitOption,
  LevelResolutionAddress,
  HexTreeAddress,
  ProjectCommand,
  TraitOfferAddress,
  TraitOptionKey,
} from '@run-planner/engine/authored-project';
import type {
  ChaosNumericOperand,
  HexLayoutKey,
  HexNodeKind,
  TraitGiverDeclaration,
  TraitRarity,
} from '@run-planner/engine/catalog-schema';
import type { LevelResolutionCandidateProjection } from '@planner/projections/candidates/candidateProjection';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import type {
  AnvilResultDraft,
  AnvilResultPickers,
} from '@planner/projections/contextual/anvilResultPickers';
import type { TraitOptionDomainProjection } from '@planner/projections/rewards/traitDomainProjection';
import type { WorkspaceMarker } from './navigation';
import type { WorkspaceCommandIntent, WorkspacePayloadEditIntent } from '../contract';

export interface WorkspaceAcquisitionConversionInteraction {
  readonly visible: boolean;
  /** Gold is enabled only when every reached engine branch supports it. */
  readonly timePieceSupported: boolean;
  readonly artificerSupported: boolean;
  readonly seaStarSupported: boolean;
  readonly seaStarProcced: boolean;
  /** Exact reward-owned Anvil editor, present whenever the role carries an Anvil result. */
  readonly anvil?: {
    /** Whether the engine reached this role's Anvil frontier; only then can its editor open. */
    readonly contextReached: boolean;
    readonly launcher: WorkspaceLauncherPresentation;
    readonly value: import('@run-planner/engine/authored-project').AuthoredAnvilResult | null;
    /** Exact removal domain; null removes nothing. */
    readonly removedTraitKeys: readonly (string | null)[];
    readonly addedTraitKeysFor: (
      removedTraitKey: string | null,
      priorAddedTraitKeys: readonly string[],
    ) => readonly string[];
    readonly pickersFor: (draft: AnvilResultDraft) => AnvilResultPickers;
    /** Settlement's assessment of a complete result at this frontier. */
    readonly assess: NonNullable<
      import('@run-planner/engine/simulation').AcquisitionConversionCandidateCapability['anvil']
    >['assess'];
    readonly traitLabel: (traitKey: string) => string;
    readonly intentFor: (
      value: import('@run-planner/engine/authored-project').AuthoredAnvilResult,
    ) => WorkspaceCommandIntent<
      Extract<ProjectCommand, { readonly kind: 'ReplaceAnvilResult' | 'EditEchoReplay' }>
    >;
  };
  /** Exact reward-owned Path screen editor, present for a Path screen role reached or authored. */
  readonly hexActivation?: WorkspaceHexActivationInteraction;
  readonly intentFor: (
    value: import('@run-planner/engine/authored-project').AcquisitionDisposition,
  ) => WorkspacePayloadEditIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceAcquisitionDisposition' | 'EditEchoReplay' }>
  >;
  readonly seaStarIntentFor: (
    procced: boolean,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceSeaStarResult' | 'EditEchoReplay' }>
  >;
  readonly key: string;
  readonly owner: AcquisitionRoleAddress;
  readonly value: import('@run-planner/engine/authored-project').AcquisitionDisposition;
}

/** A launcher's one-line label and the full summary behind its hover and description. */
export interface WorkspaceLauncherPresentation {
  readonly label: string;
  /** The chosen value the chip shows on its own; the label stays its accessible name. */
  readonly value?: string;
  readonly detail?: string;
  /** The trait the label names, for its icon. */
  readonly traitKey?: string;
  /**
   * The chosen value as Timeline chips; empty while nothing is chosen. Absent
   * where the value is no object, such as a Pom with no eligible traits.
   */
  readonly chips?: readonly WorkspaceTimelineChip[];
  /** What an empty slot's value will add, such as a Pom's levels, on the slot's corner. */
  readonly slotBadge?: string;
}

/**
 * How one object chip stands: picked or shown lit; offered but not picked dim;
 * rejected or removed struck through; unset an empty dashed slot around its icon.
 */
export type WorkspaceTimelineChipState =
  'picked' | 'shown' | 'offered' | 'rejected' | 'removed' | 'unset';

/** One object on a Timeline row, drawn as its icon with its name on hover. */
export interface WorkspaceTimelineChip {
  readonly key: string;
  readonly label: string;
  /** The trait key whose icon the chip draws. */
  readonly icon: string;
  readonly rarity?: TraitRarity;
  readonly state: WorkspaceTimelineChipState;
  /** A short count beside the icon, such as Pom's `+2`. */
  readonly badge?: string;
}

/** One offered row of a final trait screen, shown on its Timeline row as a chip. */
export interface WorkspaceTraitOfferInlineOption extends WorkspaceTimelineChip {
  readonly optionKey: TraitOptionKey;
  /** Whether `pickIntent` picks this row; otherwise clicking it opens the offer. */
  readonly pickable: boolean;
}

/** Why one more native reroll of a screen cannot be authored. */
export type WorkspaceScreenRerollLock = 'unreached' | 'notEnabled' | 'poolEmpty' | 'poolShort';

/** The native rerolls of one single-pick screen before its final rows. */
export interface WorkspaceScreenRerolls {
  /** The plan's count. */
  readonly count: number;
  /** The most rerolls the pool allows here; a draft stops there. */
  readonly maxCount: number;
  /** Why the count stops at `maxCount`. */
  readonly lockAtMax: WorkspaceScreenRerollLock;
  /** What the next reroll costs from a draft's count of earlier screens. */
  readonly nextCost: (fromCount: number) => number;
  /** The rerolls held before the next reroll from a draft's count; absent while unreached. */
  readonly held?: (fromCount: number) => number;
}

export interface WorkspaceTraitOfferControl {
  /** Player-facing acquisition role (for example, Boon or Mystery Boon). */
  readonly acquisitionRoleLabel: string;
  readonly address: TraitOfferAddress;
  readonly giver: TraitGiverDeclaration;
  readonly marker: WorkspaceMarker;
  readonly offer: AuthoredTraitOffer | null;
  /** Whether the engine reached this offer's exact candidate context. */
  readonly contextReached: boolean;
  /** False for a declaration/chronology-resolved rarity such as Gorgon Athena. */
  readonly rarityEditable?: boolean;
  readonly rewardOwner: SemanticAddress;
  /** Structurally discovered selected-outcome children. */
  readonly children: readonly WorkspaceTraitCarrierChildControl[];
  /** Present where the screen can be or was rerolled. */
  readonly screenRerolls?: WorkspaceScreenRerolls;
}

/** One exact Time Piece choice, independent of whether this role has a trait child. */
export interface WorkspaceAcquisitionConversionControl {
  readonly acquisitionRoleLabel: string;
  readonly address: AcquisitionRoleAddress;
  readonly marker: WorkspaceMarker;
  readonly rewardOwner: SemanticAddress;
  readonly value: import('@run-planner/engine/authored-project').AcquisitionDisposition;
  /** The reward's Anvil result, present exactly when this role carries the Anvil pickup effect. */
  readonly anvilResult?: import('@run-planner/engine/authored-project').AuthoredAnvilResult | null;
  /** Whether the engine applies that Anvil result at this reached role (a normal pickup). */
  readonly anvilApplies?: boolean;
  /** The reward's Path screen selection, present once authored. */
  readonly hexActivation?: import('@run-planner/engine/authored-project').AuthoredHexActivation;
}

export type WorkspaceTraitCarrierChildControl = AuthoredTraitCarrierChild & {
  readonly marker: WorkspaceMarker;
};

/** Evaluated-only consequences; they never add an authored completion burden. */
export type WorkspaceTraitOfferFeedback = {
  readonly kind: 'ransom';
  readonly assessment: WorkspaceRansomAssessment;
};

/** One exact declaration-owned Pom child beneath an active reward owner. */
export interface WorkspaceLevelResolutionControl {
  readonly acquisitionRoleLabel: string;
  readonly address: LevelResolutionAddress;
  readonly levelCount: number;
  readonly settledEmptyNoOp: boolean;
  /** The engine settled this chosen Pom's screen as Fallback Gold: no boon was left to level. */
  readonly fallsBackToGold: boolean;
  readonly marker: WorkspaceMarker;
  readonly rewardOwner: SemanticAddress;
  readonly value: AuthoredLevelResolution;
  /** Present where the screen can be or was rerolled. */
  readonly screenRerolls?: WorkspaceScreenRerolls;
}

/** One lazy focused-option domain bound to a complete local trait-offer draft. */
export interface WorkspaceTraitOptionDomainInteraction {
  readonly children: readonly WorkspaceTraitCarrierChildInteraction[];
  readonly load: () => TraitOptionDomainProjection | Promise<TraitOptionDomainProjection>;
}

/** A Rare or Epic node's picker: its pool and the nodes each choice relates to. */
export interface WorkspaceHexNodeEditor {
  readonly model: ContextualPickerModel<AuthoredHexTreeEdit>;
  /** Kind and talent, such as "Rare · Omen". */
  readonly heading: string;
  /** The nodes each picker item involves, by item key. */
  readonly relatedNodeKeys: Readonly<Record<string, readonly string[]>>;
  /** The talent each picker item places, by item key. */
  readonly talentKeys: Readonly<Record<string, string>>;
}

/** One Hex board node placed on the native talent grid. */
export interface WorkspaceHexBoardNode {
  readonly nodeKey: string;
  readonly kind: HexNodeKind;
  /** Grid column and row in node-spacing units: depth and slot plus the declared offsets. */
  readonly x: number;
  readonly y: number;
  /** Nodes at the next depth this node links to. */
  readonly linkTo: readonly string[];
  readonly talentKey: string;
  readonly talentLabel: string;
  /** Unique accessible name: kind, talent and depth, such as "Common Omen, depth 3". */
  readonly name: string;
}

/** One node of the Hex tree board. */
export interface WorkspaceHexTreeNode extends WorkspaceHexBoardNode {
  /** Rare and Epic nodes only; Common nodes are dealt by column. */
  readonly editor?: WorkspaceHexNodeEditor;
  /** A tree-wide conflict names this node. */
  readonly conflict: boolean;
}

export interface WorkspaceHexColumnChip {
  readonly talentKey: string;
  readonly label: string;
}

/** One deck a column's deal still holds cards from. */
export interface WorkspaceHexColumnDeckSegment {
  readonly key: string;
  /** The column reaches this deck as a refill, after the one before it emptied. */
  readonly refill: boolean;
  /** The cards not yet dealt; `pick` when the next slot can take it. */
  readonly cards: readonly (WorkspaceHexColumnChip & { readonly pick: boolean })[];
}

/** One Common slot of a column, top to bottom on the map. */
export interface WorkspaceHexColumnSlot {
  readonly nodeKey: string;
  /** Absent for a slot a deal has not reached. */
  readonly talent?: WorkspaceHexColumnChip;
}

/** A Common column's deal so far. */
export interface WorkspaceHexColumnDeal {
  readonly dealt: readonly string[];
  readonly slots: readonly WorkspaceHexColumnSlot[];
  /** The decks' cards left to deal, in deal order. */
  readonly deck: readonly WorkspaceHexColumnDeckSegment[];
  /** The tree edit of the complete deal. */
  readonly edit?: AuthoredHexTreeEdit;
}

/** One Common column in draw order. */
export interface WorkspaceHexColumnRow {
  readonly depth: number;
  /** Such as "Column 2", by draw order. */
  readonly label: string;
  readonly slots: readonly WorkspaceHexColumnSlot[];
  /** Absent past the first column its deck cannot deal: such a column waits on earlier ones. */
  readonly draw?: {
    /** The column's talents are not a deal from its deck. */
    readonly undrawable: boolean;
    /** The column dealt with `dealt`, card by card from the top slot. */
    readonly deal: (dealt: readonly string[]) => WorkspaceHexColumnDeal;
  };
}

export interface WorkspaceHexTreeDomain {
  readonly value: AuthoredHexTreeConfiguration;
  readonly address: HexTreeAddress;
  readonly layoutPicker: ContextualPickerModel<HexLayoutKey>;
  readonly nodes: readonly WorkspaceHexTreeNode[];
  /** The Common talents in declared order, each with its per-tree cap, such as "Growth ×1". */
  readonly deckLegend: readonly string[];
  readonly columns: readonly WorkspaceHexColumnRow[];
  /** Why the nodes cannot form one tree together, one keyed entry per conflict. */
  readonly treeIssues: readonly (readonly [key: string, message: string])[];
  /** The engine's transition of this tree under one edit. */
  readonly edit: (edit: AuthoredHexTreeEdit) => AuthoredHexTreeConfiguration;
}

export interface WorkspaceHexTreeInteraction {
  readonly child: Extract<WorkspaceTraitCarrierChildControl, { readonly kind: 'hexTree' }>;
  readonly update: (
    offer: AuthoredTraitOfferTraits,
    value: AuthoredHexTreeConfiguration,
  ) => AuthoredTraitOfferTraits;
  /** Complete declaration-owned default for the offer's currently selected spell. */
  readonly defaultFor: (offer: AuthoredTraitOfferTraits) => AuthoredHexTreeConfiguration;
  readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
    readonly load: () => WorkspaceHexTreeDomain | undefined;
  };
}

/** Route-loadout-owned Hex controls for Aspect of Selene's fixed Sky Fall. */
export interface WorkspaceAspectHexTreeControl {
  readonly marker: WorkspaceMarker;
  readonly address: HexTreeAddress;
  readonly layoutLabel: string;
  readonly value: AuthoredHexTreeConfiguration;
  /** The saved tree's board, projected when its dialog opens. */
  readonly load: () => WorkspaceHexTreeDomain;
  /** The board of an edited draft of the tree. */
  readonly forDraft: (tree: AuthoredHexTreeConfiguration) => {
    readonly load: () => WorkspaceHexTreeDomain;
  };
  readonly intentFor: (
    tree: AuthoredHexTreeConfiguration,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplaceAspectHexTree' }>>;
}

export interface WorkspaceAllTogetherSetDomain {
  readonly picker: ContextualPickerModel<string | null>;
}

export interface WorkspaceNaturalSelectionRow {
  /** Eligible cores no earlier row placed, plus this row's own target. */
  readonly picker: ContextualPickerModel<string>;
  readonly requiresEarlierRow: boolean;
  /** The one remaining core, which this row takes without a choice. */
  readonly forcedTraitKey?: string;
}

export interface WorkspaceNaturalSelectionDomain {
  readonly complete: boolean;
  /** One row per eligible core in first-pass order. */
  readonly rows: readonly WorkspaceNaturalSelectionRow[];
  /** The persisted target list once the first-pass order is chosen. */
  readonly completedTargets?: readonly string[];
  /** Levels each core gains from the completed targets. */
  readonly levelsLabel?: string;
}

export interface WorkspaceLatestModelHammerRow {
  /** Never offers a Hammer another row holds. */
  readonly picker: ContextualPickerModel<string>;
  readonly requiresEarlierRow: boolean;
  /** The complete target list after choosing each Hammer at this row. */
  readonly valueByTraitKey: Readonly<Record<string, readonly [string] | readonly [string, string]>>;
}

export interface WorkspaceLatestModelTargetsDomain {
  readonly requiredCount: number;
  readonly hammers: readonly WorkspaceLatestModelHammerRow[];
}

export type WorkspaceTraitCarrierChildInteraction =
  | {
      readonly child: Extract<
        WorkspaceTraitCarrierChildControl,
        { readonly kind: 'latestModelTargets' }
      >;
      readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
        readonly load: () => WorkspaceLatestModelTargetsDomain | undefined;
      };
      readonly update: (
        offer: AuthoredTraitOfferTraits,
        targets: readonly [string] | readonly [string, string],
      ) => AuthoredTraitOfferTraits;
    }
  | {
      readonly child: Extract<
        WorkspaceTraitCarrierChildControl,
        { readonly kind: 'traitAcquisitionTarget' }
      >;
      readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
        readonly load: () => WorkspaceTraitAcquisitionTargetDomain | undefined;
      };
      readonly update: (
        offer: AuthoredTraitOfferTraits,
        targetTraitKey: string,
      ) => AuthoredTraitOfferTraits;
    }
  | {
      readonly child: Extract<
        WorkspaceTraitCarrierChildControl,
        { readonly kind: 'allTogetherSet' }
      >;
      readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
        readonly load: () => WorkspaceAllTogetherSetDomain | undefined;
      };
      readonly update: (
        offer: AuthoredTraitOfferTraits,
        result: AuthoredAllTogetherResult,
      ) => AuthoredTraitOfferTraits;
      readonly resultLabel: (result: string | null) => string;
    }
  | {
      readonly child: Extract<
        WorkspaceTraitCarrierChildControl,
        { readonly kind: 'naturalSelectionResult' }
      >;
      readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
        readonly load: () => WorkspaceNaturalSelectionDomain | undefined;
      };
      readonly update: (
        offer: AuthoredTraitOfferTraits,
        targets: NonNullable<AuthoredTraitOption['naturalSelectionTargets']>,
      ) => AuthoredTraitOfferTraits;
      readonly traitLabel: (traitKey: string) => string;
    }
  | WorkspaceCirceResolutionInteraction
  | WorkspaceEchoPomTargetInteraction
  | WorkspaceEchoLastRunBoonInteraction
  | WorkspaceConcaveStoneInteraction
  | WorkspaceHexTreeInteraction;

export interface WorkspaceTraitAcquisitionTargetDomain {
  readonly targetPicker: ContextualPickerModel<string>;
}

export interface WorkspaceConcaveStoneDomain {
  readonly procSupport: number;
  readonly required: boolean;
  readonly residualOptionKeys: readonly TraitOptionKey[];
  readonly resultSupport: 'forced' | 'possible' | 'impossible';
}

export interface WorkspaceConcaveStoneInteraction {
  readonly child: Extract<WorkspaceTraitCarrierChildControl, { readonly kind: 'concaveStone' }>;
  readonly update: (
    offer: AuthoredTraitOfferTraits,
    value: AuthoredConcaveStoneResult | null,
  ) => AuthoredTraitOfferTraits;
  /** Candidate-owned requiredness is distinct from the child's authored structure. */
  readonly completeFor: (offer: AuthoredTraitOfferTraits) => boolean;
  readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
    readonly load: () => WorkspaceConcaveStoneDomain | undefined;
  };
}

export interface WorkspaceRansomAssessment {
  readonly buffedTraitKeys: readonly string[];
  readonly levelBonus: number;
  readonly removedCount: number;
  readonly removedTraitKeys: readonly string[];
}

export interface WorkspaceCirceResolutionDomain {
  readonly arcanaCards: readonly {
    readonly key: string;
    readonly label: string;
    readonly rarity: string | null;
  }[];
  readonly resultRarity: 'Epic' | 'Heroic' | null;
  readonly arcanaPicker: ContextualPickerModel<string>;
  readonly arcanaPickerFor: (selectedKeys: readonly string[]) => ContextualPickerModel<string>;
  readonly effect: 'activateArcana' | 'promoteArcana' | 'disableFear';
  readonly outerAvailable: boolean;
  readonly requiredCount: number;
  readonly vowPicker: ContextualPickerModel<string>;
  readonly vowPickerFor: (selectedKeys: readonly string[]) => ContextualPickerModel<string>;
}

export interface WorkspaceCirceResolutionInteraction {
  readonly child: Extract<WorkspaceTraitCarrierChildControl, { readonly kind: 'circeResolution' }>;
  readonly update: (
    offer: AuthoredTraitOfferTraits,
    value: AuthoredCirceResolution,
  ) => AuthoredTraitOfferTraits;
  /** The catalog label of one chosen Arcana card or Vow. */
  readonly keyLabel: (key: string) => string;
  /** Binds the current draft before handing its loader to the sole React adapter. */
  readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
    readonly load: () => WorkspaceCirceResolutionDomain | undefined;
  };
}

export interface WorkspaceEchoPomTargetDomain {
  readonly emptyNoOpAllowed: boolean;
  readonly picker: ContextualPickerModel<string | null>;
}

export interface WorkspaceEchoPomTargetInteraction {
  readonly child: Extract<WorkspaceTraitCarrierChildControl, { readonly kind: 'echoPomTarget' }>;
  readonly update: (
    offer: AuthoredTraitOfferTraits,
    value: string | null,
  ) => AuthoredTraitOfferTraits;
  readonly targetLabel: (target: string | null) => string;
  readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
    readonly load: () => WorkspaceEchoPomTargetDomain | undefined;
  };
}

export interface WorkspaceEchoLastRunBoonTraitIdentity {
  readonly giverKey: string;
  readonly traitKey: string;
}

export type WorkspaceEchoLastRunBoonDraftRow = Omit<
  AuthoredEchoLastRunBoonDraftRow,
  'giverKey' | 'traitKey'
> & {
  readonly identity?: WorkspaceEchoLastRunBoonTraitIdentity;
};

export type WorkspaceEchoLastRunBoonCarrierDomain =
  | {
      readonly kind: 'allTogether';
      readonly complete: boolean;
      readonly sets: readonly {
        readonly setKey: import('@run-planner/engine/catalog-schema').DirectTraitSetKey;
        readonly picker: ContextualPickerModel<string | null>;
        readonly resultLabel: (result: string | null) => string;
      }[];
    }
  | (WorkspaceNaturalSelectionDomain & {
      readonly kind: 'naturalSelection';
      readonly slotCount: number;
      readonly supported: boolean;
      readonly traitLabel: (traitKey: string) => string;
    });

export interface WorkspaceEchoLastRunBoonDraftSupport {
  readonly rowSupport: readonly boolean[];
  readonly selectedTargetSupported: boolean;
  readonly complete: boolean;
  readonly remainingTraitIdentities: readonly WorkspaceEchoLastRunBoonTraitIdentity[];
  readonly canAppend: boolean;
}

export interface WorkspaceEchoLastRunBoonDomain {
  readonly completeDraft: (
    rows: readonly WorkspaceEchoLastRunBoonDraftRow[],
    selectedIndex: number,
  ) => AuthoredEchoLastRunBoonOffer | undefined;
  readonly draftSupportFor: (
    rows: readonly WorkspaceEchoLastRunBoonDraftRow[],
    selectedIndex: number,
  ) => WorkspaceEchoLastRunBoonDraftSupport;
  readonly nextDraft: (
    rows: readonly WorkspaceEchoLastRunBoonDraftRow[],
    selectedIndex: number,
  ) =>
    | { readonly rows: readonly WorkspaceEchoLastRunBoonDraftRow[]; readonly selectedIndex: number }
    | undefined;
  readonly previousDraft: (
    rows: readonly WorkspaceEchoLastRunBoonDraftRow[],
    selectedIndex: number,
  ) =>
    | { readonly rows: readonly WorkspaceEchoLastRunBoonDraftRow[]; readonly selectedIndex: number }
    | undefined;
  readonly effectiveRarityFor: (option: AuthoredEchoLastRunBoonOption) => TraitRarity | undefined;
  /** The selected row's max-health roll at its acquired rarity; undefined when none. */
  readonly maxHealthRollFor: (
    option: AuthoredEchoLastRunBoonOption,
  ) => WorkspaceMaxHealthRoll | undefined;
  readonly effectiveLevelFor: (
    identity: WorkspaceEchoLastRunBoonTraitIdentity,
  ) => number | undefined;
  readonly labelFor: (identity: WorkspaceEchoLastRunBoonTraitIdentity) => string;
  readonly traitLabel: (traitKey: string) => string;
  /** Native presents this trait's rarity as an Infusion. */
  readonly infusionFor: (traitKey: string) => boolean;
  readonly summaryFor: (value: AuthoredEchoLastRunBoonOffer) => string;
  readonly rarityPickerFor: (
    identity: WorkspaceEchoLastRunBoonTraitIdentity,
    selected?: TraitRarity,
  ) => ContextualPickerModel<TraitRarity>;
  readonly targetPickerFor: (
    option: AuthoredEchoLastRunBoonOption,
  ) => ContextualPickerModel<string>;
  readonly targetRequiredFor: (identity: WorkspaceEchoLastRunBoonTraitIdentity) => boolean;
  readonly carrierKindFor: (
    identity: WorkspaceEchoLastRunBoonTraitIdentity,
  ) => WorkspaceEchoLastRunBoonCarrierDomain['kind'] | undefined;
  readonly carrierForDraft: (
    rows: readonly WorkspaceEchoLastRunBoonDraftRow[],
    selectedIndex: number,
  ) => {
    readonly load: () => WorkspaceEchoLastRunBoonCarrierDomain | undefined;
  };
  readonly naturalSelectionForDraft: (
    rows: readonly WorkspaceEchoLastRunBoonDraftRow[],
    selectedIndex: number,
  ) => { readonly load: () => WorkspaceNaturalSelectionDomain | undefined };
  /** Engine-owned trait distinctness for one transient compound-draft row. */
  readonly traitPickerFor: (
    occupiedTraitKeys: readonly string[],
    selected?: WorkspaceEchoLastRunBoonTraitIdentity,
  ) => ContextualPickerModel<WorkspaceEchoLastRunBoonTraitIdentity>;
}

export interface WorkspaceEchoLastRunBoonInteraction {
  readonly child: Extract<WorkspaceTraitCarrierChildControl, { readonly kind: 'echoLastRunBoon' }>;
  readonly update: (
    offer: AuthoredTraitOfferTraits,
    value: AuthoredEchoLastRunBoonOffer,
  ) => AuthoredTraitOfferTraits;
  readonly forOffer: (offer: AuthoredTraitOfferTraits) => {
    readonly load: () => WorkspaceEchoLastRunBoonDomain | undefined;
  };
}

export interface WorkspaceTraitOfferInteraction {
  readonly acquisitionRoleLabel: string;
  /** Present where the screen can be or was rerolled. */
  readonly screenRerolls?: WorkspaceScreenRerolls;
  readonly launcher: WorkspaceLauncherPresentation;
  /** The authored screen's rows as chips; absent while unauthored or a Gold fallback. */
  readonly inlineOptions?: readonly WorkspaceTraitOfferInlineOption[];
  /** What the picked row becomes, after an arrow: a Chaos curse matures into its blessing. */
  readonly inlineOutcome?: WorkspaceTimelineChip;
  /** Picks a pickable row in one click; a Hex spell takes its default Path of Stars. */
  readonly pickIntent?: (optionKey: TraitOptionKey) => WorkspacePayloadEditIntent<
    Extract<
      ProjectCommand,
      {
        readonly kind:
          | 'ReplaceTraitSelection'
          | 'ReplaceGorgonAthenaOffer'
          | 'ReplaceAcquisitionDisposition'
          | 'EditEchoReplay';
      }
    >
  >;
  readonly choices: readonly WorkspaceInteractionChoice<string>[];
  /** Dedicated Chaos envelope interaction; ordinary trait choices remain above. */
  readonly chaos?: WorkspaceChaosOfferInteraction;
  /** Derived replay and settlement consequences, never authored outcomes. */
  readonly feedbackFor: (value: AuthoredTraitOffer) => readonly WorkspaceTraitOfferFeedback[];
  readonly giver: TraitGiverDeclaration;
  readonly intentFor: (value: AuthoredTraitOffer) => WorkspacePayloadEditIntent<
    Extract<
      ProjectCommand,
      {
        readonly kind:
          | 'ReplaceTraitOffer'
          | 'ReplaceGorgonAthenaOffer'
          | 'ReplaceAcquisitionDisposition'
          | 'EditEchoReplay';
      }
    >
  >;
  readonly key: string;
  readonly load: (
    value?: AuthoredTraitOffer,
  ) => readonly CandidateOptionProjection<AuthoredTraitOffer>[];
  readonly owner: TraitOfferAddress;
  readonly showPersephoneBonus: boolean;
  /** Worry Free's max-health roll on one option at its acquired rarity; undefined when none. */
  readonly maxHealthRoll: (
    value: AuthoredTraitOfferTraits,
    optionKey: TraitOptionKey,
    acquiredRarity: TraitRarity | undefined,
  ) => WorkspaceMaxHealthRoll | undefined;
  readonly rarityEditable: boolean;
  /** Declaration-backed editability for the currently selected trait's rarity. */
  readonly rarityEditableFor: (traitKey: string) => boolean;
  /** Native presents this trait's rarity as an Infusion. */
  readonly infusionFor: (traitKey: string) => boolean;
  readonly resetIntent?: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ResetEncounterTraitOffer' }>
  >;
  readonly optionDomain: (
    value: AuthoredTraitOffer,
    optionKey: TraitOptionKey,
  ) => WorkspaceTraitOptionDomainInteraction;
  /** Conservative Rejected domain from the editor's complete candidate result. */
  readonly rejectedBlockDomain?: (
    rules: WorkspaceRejectedBlockRule,
  ) => WorkspaceRejectedBlockDomain;
  /** Application-owned labels for trait keys carried by engine evidence. */
  readonly traitLabel: (traitKey: string) => string;
  /** Display-only notes for listed traits whose offer condition the planner cannot check. */
  readonly offerNotes: (value: AuthoredTraitOffer) => readonly WorkspaceTraitOfferNote[];
  readonly selectedIntent: (
    selectedOptionKey: AuthoredTraitOfferTraits['selectedOptionKey'],
  ) => WorkspacePayloadEditIntent<
    Extract<
      ProjectCommand,
      {
        readonly kind: 'ReplaceTraitSelection' | 'ReplaceAcquisitionDisposition' | 'EditEchoReplay';
      }
    >
  >;
  readonly value: AuthoredTraitOffer | null;
  /**
   * Whether the offer's candidate context is reached with an authored value or a
   * representable start; only then can its editor open.
   */
  readonly contextReached: boolean;
  /**
   * Exact engine-backed native initial outcome (traits, Gold or Chaos). Draw 0 is the
   * offer's own stable screen; each later draw is another screen at the game's odds.
   */
  readonly traitOfferStartingOutcome?: (draw?: number) => AuthoredTraitOffer | undefined;
  readonly appendTraitOfferDraft?: (
    value: AuthoredTraitOffer,
  ) => AuthoredTraitOfferTraits | undefined;
  readonly removeTraitOfferDraft?: (
    value: AuthoredTraitOfferTraits,
  ) => AuthoredTraitOffer | undefined;
}

/** A listed trait's offer condition the planner does not model; not a finding. */
export interface WorkspaceTraitOfferNote {
  readonly traitKey: string;
  readonly title: string;
  readonly description: string;
}

/** A max-health roll: the offset above the acquired rarity's minimum and its realized health. */
export interface WorkspaceMaxHealthRoll {
  readonly offset: number;
  readonly width: number;
  /** Realized max health at offset 0 and at `width`. */
  readonly minimum: number;
  readonly maximum: number;
  readonly healthFor: (offset: number) => number;
}

export interface WorkspaceRejectedBlockDomain {
  readonly required: boolean;
  /** True only when every surviving branch permits clearing the retained block. */
  readonly canClear: boolean;
  readonly needsRepair: boolean;
  readonly optionKeys: readonly TraitOptionKey[];
}

/** Engine facts from one surviving ordinary-offer branch. */
export interface WorkspaceRejectedBlockRule {
  readonly rejectedBlockRequired: boolean;
  readonly rejectedBlockableOptionKeys: readonly TraitOptionKey[];
  readonly rejectedBlockNeedsRepair: boolean;
}

export interface WorkspaceChaosOfferOptionDomain {
  readonly optionKey: TraitOptionKey;
  readonly cursePicker: ContextualPickerModel<string>;
  readonly requirements: Readonly<
    Record<
      string,
      {
        readonly minimum: number;
        readonly maximum: number;
        readonly step: number;
        readonly authoringDefault: number;
        readonly unit: string;
      }
    >
  >;
}

export interface WorkspaceChaosOfferDomain {
  readonly curseOptions: readonly [
    WorkspaceChaosOfferOptionDomain,
    WorkspaceChaosOfferOptionDomain,
    WorkspaceChaosOfferOptionDomain,
  ];
  readonly selectedCurseKey?: string;
  readonly selectedCurseOperands: readonly ChaosNumericOperand[];
  readonly blessingPicker: ContextualPickerModel<string>;
  readonly rarities: readonly Exclude<TraitRarity, 'Duo'>[];
  readonly blessingOperands: Readonly<Record<string, readonly ChaosNumericOperand[]>>;
}

export interface WorkspaceChaosOfferInteraction {
  readonly blessingLabel: (blessingKey: string) => string;
  /** Native presents this blessing's rarity as an Infusion. */
  readonly blessingInfusion: (blessingKey: string) => boolean;
  readonly curseLabel: (curseKey: string) => string;
  readonly domainFor: (value: AuthoredChaosTraitOffer) => WorkspaceChaosOfferDomain | undefined;
  /**
   * The engine's start of this offer's draw with this option picked: each
   * option of one draw holds its own drawn pair.
   */
  readonly startingPick: (
    draw: number,
    optionKey: TraitOptionKey,
  ) => AuthoredChaosTraitOffer | undefined;
}

/** A random Pom's single target, as its picker and its repair read it. */
export interface WorkspaceRandomLevelTargetDomain {
  /** False where the Pom has no candidate context to judge targets in; nothing is offered. */
  readonly assessed: boolean;
  readonly picker: ContextualPickerModel<string>;
  /** No trait is eligible here. */
  readonly noEligibleTarget: boolean;
  /** The recorded target can be cleared: none is eligible and the Pom may level nothing. */
  readonly clearable: boolean;
}

/** A random Pom's target, picked directly; each pick is one complete edit. */
export interface WorkspaceRandomLevelTargetInteraction {
  readonly targetTraitKey: string | null;
  readonly load: () => WorkspaceRandomLevelTargetDomain;
  readonly intentFor: (
    targetTraitKey: string | null,
  ) => ReturnType<WorkspaceLevelResolutionInteraction['intentFor']>;
}

export interface WorkspaceLevelResolutionInteraction {
  readonly acquisitionRoleLabel: string;
  /** Present where the Pom levels a random target, picked on its control rather than a dialog. */
  readonly randomTarget?: WorkspaceRandomLevelTargetInteraction;
  /** Present where the screen can be or was rerolled. */
  readonly screenRerolls?: WorkspaceScreenRerolls;
  readonly launcher: WorkspaceLauncherPresentation;
  /** Whether the Pom's candidate context is reached; only then can its editor open. */
  readonly contextReached: boolean;
  readonly intentFor: (value: AuthoredLevelResolution) => WorkspacePayloadEditIntent<
    Extract<
      ProjectCommand,
      {
        readonly kind:
          'ReplaceLevelResolution' | 'ReplaceAcquisitionDisposition' | 'EditEchoReplay';
      }
    >
  >;
  readonly key: string;
  /** Declaration-owned increment displayed beside the exact Pom control. */
  readonly levelCount?: number;
  /** The saved screen settled as Fallback Gold; the editor shows it and offers no pick. */
  readonly fallsBackToGold?: true;
  readonly load: (
    value?: AuthoredLevelResolution,
  ) => LevelResolutionCandidateProjection | undefined;
  readonly owner: LevelResolutionAddress;
  readonly traitLabel: (traitKey: string) => string;
  readonly value: AuthoredLevelResolution;
}

/** One node of a Path screen board and what clicking it does. */
export interface WorkspaceHexActivationNode extends WorkspaceHexBoardNode {
  /** Invested on an earlier screen, chosen on this one, choosable now, or neither. */
  readonly state: 'invested' | 'selected' | 'available' | 'unavailable';
  /** The selection after clicking; absent where clicking does nothing. */
  readonly toggled?: readonly string[];
  /** A violation of this screen names this node. */
  readonly conflict: boolean;
  readonly hint?: string;
}

/** The plain Hex tree for one Path screen selection. */
export interface WorkspaceHexActivationBoard {
  readonly treeLabel: string;
  readonly nodes: readonly WorkspaceHexActivationNode[];
  /** Such as "2 of 3 points". */
  readonly pointsLabel: string;
  /** The selection's violations as feedback entries. */
  readonly issues: readonly (readonly [key: string, message: string])[];
}

export interface WorkspaceHexActivationInteraction {
  /** Whether the engine reached this Path screen; only then can its board open. */
  readonly contextReached: boolean;
  readonly launcher: WorkspaceLauncherPresentation;
  /** The saved selection; undefined until one is authored. */
  readonly selectedNodeKeys: readonly string[] | undefined;
  /** Undefined until the screen is reached. */
  readonly boardFor: (selection: readonly string[]) => WorkspaceHexActivationBoard | undefined;
  readonly intentFor: (
    selectedNodeKeys: readonly string[],
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceHexActivation' | 'EditEchoReplay' }>
  >;
}
