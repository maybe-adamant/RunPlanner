import type {
  AuthoredTranscendentEmbryoOutcome,
  DerivedPickupPlacementCommand,
  FigurineArcanaAddress,
  FountainRarityOutcomeAddress,
  JudgmentArcanaAddress,
  OccurrenceAddress,
  ProjectCommand,
  RoomActionReference,
  SteadyGrowthOutcomeAddress,
  TranscendentEmbryoOutcomeAddress,
} from '@run-planner/engine/authored-project';
import type { InRunTraitRarity } from '@run-planner/engine/catalog-schema';
import type { RoomActionRowLabel } from '@run-planner/engine/simulation';
import type { CandidateProjectionEvaluation } from '@planner/projections/candidates/candidateProjection';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import type { WorkspaceMarker } from './navigation';
import type { WorkspaceRunStateLauncher } from './run-state';
import type {
  WorkspaceLauncherPresentation,
  WorkspaceLevelResolutionControl,
  WorkspaceTraitOfferControl,
} from './traits';
import type { WorkspaceTranscendentEmbryoBlessingLoader } from './keepsake';
import type { WorkspaceRewardControl } from './rewards';
import type { WorkspaceEncounterPhase } from './locals';
import type { NemesisRandomEventAddress } from '@run-planner/engine/authored-project';
import type { WorkspaceCommandIntent, WorkspaceInteractionChoice } from '../contract';
import type { WorkspaceShopSupplementalDescriptor } from './commerce';
import type {
  WorkspaceHermesShrineTravelDealRefill,
  WorkspaceStygianWellTravelDealRefill,
} from './features';

/** Atomic exact-set authoring at one reached Boss-defeated occurrence seam. */
/** A Fields cage or optional reward slot: its short mark ("C1", "O2"), its full name and kind. */
export interface WorkspaceFieldsPlace {
  readonly badge: string;
  readonly label: string;
  readonly kind: 'cage' | 'optional';
}

export interface WorkspaceJudgmentArcanaInteraction {
  readonly choices: readonly WorkspaceInteractionChoice<string>[];
  readonly intentFor: (
    arcanaKeys: readonly string[],
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplaceJudgmentArcana' }>>;
  readonly key: string;
  readonly load: (arcanaKeys?: readonly string[]) => CandidateProjectionEvaluation;
  readonly owner: JudgmentArcanaAddress;
  readonly value: readonly string[];
}

/** Atomic exact-set authoring for Crystal Figurine after Judgment at one Boss seam. */
export interface WorkspaceFigurineArcanaInteraction {
  readonly choices: readonly WorkspaceInteractionChoice<string>[];
  readonly intentFor: (
    arcanaKeys: readonly string[],
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplaceFigurineArcana' }>>;
  readonly key: string;
  readonly load: (arcanaKeys?: readonly string[]) => CandidateProjectionEvaluation;
  readonly owner: FigurineArcanaAddress;
  readonly value: readonly string[];
}

export interface WorkspaceRoomActionProposal {
  readonly kind: 'insert' | 'move' | 'remove' | 'unplace';
  readonly key: string;
  readonly label: string;
  readonly reference: RoomActionReference;
  readonly structurallyAuthorable: boolean;
  /** One relevant placement explanation, or none for an authorable proposal. */
  readonly explanations: readonly string[];
  readonly toIndex?: number;
  /** For a move, the current-order index it lands in front of, as the engine publishes it. */
  readonly anchorIndex?: number;
  /** A move the walk does not reach the row's opening for there, which waits on an earlier choice. */
  readonly unreached?: true;
}

/** A gold amount as shown: one number, or the range of a rolled price. */
export interface WorkspaceGoldAmount {
  readonly label: string;
  /** Why an estimated amount is planned at this value, for its hover. */
  readonly hint?: string;
}

/** The gold one fight paid, with one line per source for its hover. */
export interface WorkspaceFightGold {
  readonly label: string;
  readonly breakdown: string;
  /** The amount is a loss, such as a lost Nemesis bet outweighing the fight's gold. */
  readonly loss?: true;
}

/** The chance the gold held covers a purchase, as a whole percent. */
export interface WorkspacePurchaseAffordability {
  readonly label: string;
  /** How likely the gold held covers the price, by the percent shown. */
  readonly tone: 'high' | 'medium' | 'low';
  /** The estimated gold held just before the purchase. */
  readonly balanceBefore: WorkspaceGoldAmount;
}

/** What a purchase costs and, while the gold held before it is known, the chance to afford it. */
export interface WorkspacePurchaseCost {
  readonly price: WorkspaceGoldAmount;
  readonly affordability?: WorkspacePurchaseAffordability;
}

export interface WorkspaceRoomActionRow {
  readonly address: import('@run-planner/engine/authored-project').RoomActionSemanticAddress;
  readonly key: string;
  readonly label: string;
  /** What the player does, the engine's verb in the Timeline's words. */
  readonly verb?: string;
  /** Engine-published source of a generated pickup; absent for every other action. */
  readonly sourceFamily?: import('@run-planner/engine/authored-project').AcquisitionEntrySourceFamily;
  /** The observed switch's kind on a switch use row, named and pictured by it. */
  readonly challengeSwitchKind?: import('@run-planner/engine/catalog-schema').ChallengeSwitchKind;
  /** The inventory slot bought from, shown as a badge on the row icon. */
  readonly slot?: number;
  /** A Travel Deal refill purchase, marked on its icon; `shownLabel` drops the offer name. */
  readonly travelDeal?: true;
  readonly shownLabel?: string;
  /**
   * The label in parts: its verb, the name an inline source picker can replace,
   * a tag naming where in the room it happens, and what produced the pickup.
   */
  readonly labelParts?: {
    readonly verb?: string;
    readonly name: string;
    readonly tag?: string;
    /** The Fields slot the reward sits in: a short mark on its chip, its full name on hover. */
    readonly place?: WorkspaceFieldsPlace;
    readonly origin?: string;
    /** The NPC a Talk row names, by NPC key; the row shows its portrait with the name as its title. */
    readonly npcKey?: string;
    /** The name is not known; the row shows the unknown `?` face with it as its title. */
    readonly unknown?: true;
    /** The trait the name stands for, such as a Pool sale's; the row shows it as a chip. */
    readonly traitKey?: string;
    /** The name is the room object used; the row shows its icon as a chip after the verb. */
    readonly object?: true;
    /** The reward the name stands for; the row shows it as an icon with the name as its title. */
    readonly reward?: {
      readonly offer: import('@run-planner/engine/reward-kernel').ResolvedRewardOffer;
      /** A quality variant (Boosted), marked on the icon. */
      readonly boosted: boolean;
      /** A Stygian Well item's own key: the row shows that item, not its reward type. */
      readonly itemKey?: string;
      /** A Trial god's boon: which side of the Trial it is, marked on the icon. */
      readonly devotionRole?: WorkspaceDevotionRole;
    };
  };
  readonly marker: WorkspaceMarker;
  readonly proposalKeys: readonly string[];
  readonly reference: RoomActionReference;
  readonly participation: 'required' | 'optional';
  readonly requiredScope?: import('@run-planner/engine/simulation').RoomActionRow['requiredScope'];
  /** Engine-published exact materialization command for one derived acquisition entry. */
  readonly placement?: WorkspaceCommandIntent<DerivedPickupPlacementCommand>;
  readonly rank: number | null;
  /** Artificer output identity authored at this source transformation checkpoint. */
  readonly artificerOutput?: {
    readonly control: WorkspaceRewardControl;
    readonly label: 'Item';
  };
  /** Exact action-owned reward payload, never rediscovered from a rendered key. */
  readonly rewardPayload?: {
    readonly control: WorkspaceRewardControl;
    /** Trait/Pom editing shown beside the action only while this role is actually acquired. */
    readonly inlineLevelResolutions: readonly WorkspaceLevelResolutionControl[];
    readonly inlineTraitOffers: readonly WorkspaceTraitOfferControl[];
    /** A Mystery Box's god, which only the row's verb menu changes; empty until chosen. */
    readonly mysteryGod?: {
      readonly label?: string;
      readonly offer?: import('@run-planner/engine/reward-kernel').ResolvedRewardOffer;
    };
  };
  readonly placementAssessment?: import('@run-planner/engine/simulation').RoomActionRow['placementAssessment'];
  /**
   * The row whose action created this pickup, as the engine names it: the action that spawned
   * it, the purchase whose Travel Deal restocked it, or the Hermes Shrine purchase it delivers.
   */
  readonly madeBy?: {
    readonly label: string;
    /**
     * What made the pickup when something stands between it and the creator's action (a trait,
     * Sea Star, the Artificer, Gold Gold Gold's Echo); absent where the action made it itself.
     */
    readonly source?: string;
    /** The creator's row in this room; absent for one in another room. */
    readonly rowKey?: string;
    /**
     * The creator's step that made it, which reopens there: its result (an Artificer's) or its
     * verbs (a Sea Star copy, Echo's gold); absent where no step made it, such as a boon's own
     * pickup or the item Travel Deal restocked, its own decision on its purchase's Restock line.
     */
    readonly stage?: 'result' | 'verbs';
    readonly owner: import('@run-planner/engine/authored-project').RoomActionSemanticAddress;
  };
  /** The room's assessment stops at the product this row belongs to: its repair region. */
  readonly blockingProduct?: true;
  readonly stale: boolean;

  /** The engine phase the row belongs to; absent when the room plays none it names. */
  readonly phaseKey?: string;
  /** When in the room the engine places the row's use. */
  readonly timing: RoomActionRowLabel;
  /** Exact encounter/Gorgon payload settled by this action. */
  readonly traitOffer?: WorkspaceTraitOfferControl;
  /** Exact Phial target control nested under this occurrence-owned fountain action. */
  readonly fountainRarity?: WorkspaceFountainRarityControl;
  /** The fight outcome of the challenge switch this row uses. */
  readonly challengeSwitchOutcome?: import('./features').WorkspaceChallengeSwitchOutcome;
  /** The locked door this row presses, by its name. */
  readonly unlockDoorLabel?: string;
  /** The fight of the locked door this row presses, once its press is reached. */
  readonly unlockExitEncounter?: import('./features').WorkspaceUnlockExitEncounter;
  /** Exact Fateful Twist result control at this purchased Well action. */
  readonly stygianWellTwist?: {
    readonly address: import('@run-planner/engine/authored-project').RoomFeatureAddress;
    readonly generationKey: import('@run-planner/engine/authored-project').StygianWellGenerationKey;
    readonly marker: WorkspaceMarker;
    readonly itemKey: string | null;
    /** Catalog-derived presentation for the authored result when the picker is closed. */
    readonly itemLabel?: string;
    readonly candidateItemKeys: readonly string[];
    readonly candidateItems: readonly { readonly key: string; readonly label: string }[];
    readonly interactionKey: string;
  };
  /**
   * The list the Pool regenerates as this fountain use makes its entry list stale, shown
   * on its own row right after it.
   */
  readonly purgingPoolRefresh?: {
    readonly slots: readonly import('./features').WorkspacePurgingPoolSlot[];
  };
  /** The restocked slots of this Well or Pool reroll. */
  readonly featureRoll?: {
    readonly feature: import('@run-planner/engine/authored-project').RollFeature;
    readonly slots: readonly import('./features').WorkspaceFeatureRollSlot[];
  };
  /** Refill authoring under the purchase that triggers Travel Deal. */
  readonly travelDealLine?: WorkspaceTravelDealLine;
  /** What this purchase costs; absent for a free item or where the plan is not evaluated. */
  readonly price?: WorkspaceGoldAmount;
  /** Gold this row gains or loses, from the ledger, apart from its fight's. */
  readonly goldGained?: WorkspaceGoldAmount & { readonly loss?: true };
  /** The gold of the fight this row starts: a challenge switch's or locked door's press. */
  readonly fightGold?: WorkspaceFightGold;
  /** The chance the gold held covers the price; absent where the gold held is unknown. */
  readonly affordability?: WorkspacePurchaseAffordability;
  /** Undoes this purchase or collect with its own command. */
  readonly purchaseRemoval?: WorkspaceCommandIntent<
    Extract<
      ProjectCommand,
      {
        readonly kind:
          | 'ReplaceShopPurchaseParticipation'
          | 'SetInfernalContractPedestalCollected'
          | 'SetHermesShrinePurchase'
          | 'SetHermesShrineRush'
          | 'SetStygianWellPurchase'
          | 'RemoveRoomAction';
      }
    >
  >;
  readonly executable: boolean;
}

export type WorkspaceTravelDealLine =
  | {
      readonly kind: 'worldShop';
      readonly offer: Extract<
        WorkspaceShopSupplementalDescriptor,
        { readonly kind: 'travelDealRefill' }
      >;
    }
  | { readonly kind: 'hermesShrine'; readonly refill: WorkspaceHermesShrineTravelDealRefill }
  | { readonly kind: 'stygianWell'; readonly refill: WorkspaceStygianWellTravelDealRefill };

export interface WorkspaceRoomActions {
  readonly timeline: WorkspaceRoomLifecycleTimeline;
  /** An event point of this room, named with its phase as the room's blockers name it. */
  readonly pointName: (
    point: import('@run-planner/engine/authored-project').RoomEventPoint,
  ) => string;
  readonly interactionKey: string;
  readonly owner: OccurrenceAddress;
  readonly proposals: readonly WorkspaceRoomActionProposal[];
  readonly rows: readonly WorkspaceRoomActionRow[];
  /** Retained stale rows rendered once outside active lifecycle order. */
  readonly repairRows: readonly WorkspaceRoomActionRow[];
  readonly steadyGrowth?: readonly WorkspaceSteadyGrowthControl[];
  readonly transcendentEmbryo?: readonly WorkspaceTranscendentEmbryoControl[];
  /** The room's urn gold, shown on its Room entered banner. */
  readonly entryGold?: WorkspaceFightGold;
  /** Each encounter phase's fight gold with the Nemesis bet it settles, shown on its end banner. */
  readonly phaseFightGold?: readonly {
    readonly phaseKey: string;
    readonly gold: WorkspaceFightGold;
  }[];
  /** Loot a source action's settlement spawns, shown under that action's row. */
  readonly actionSpawns?: readonly WorkspaceActionSpawn[];
  /** Sea Star copies, each marked on the row collecting the pickup it copies. */
  readonly spawnCopies?: readonly WorkspaceSpawnCopy[];
  /** What can be done next, at the walk's frontier; absent while the room is unreached. */
  readonly live?: WorkspaceRoomLive;
}

type EngineLiveItem =
  import('@run-planner/engine/simulation').LiveRoom['gaps'][number]['items'][number];

/** The room objects the engine names as live. */
export type WorkspaceLiveObjectKind = Extract<
  EngineLiveItem,
  { readonly kind: 'object' }
>['object'];

/** Which side of a Trial of the Gods a god's boon is on. */
export type WorkspaceDevotionRole = 'chosen' | 'spurned';

/** How a live thing or verb is pictured: the row it acts on, by its icon inputs. */
export interface WorkspaceLiveFace {
  readonly reference?: RoomActionReference;
  readonly sourceFamily?: import('@run-planner/engine/authored-project').AcquisitionEntrySourceFamily;
  readonly challengeSwitchKind?: import('@run-planner/engine/catalog-schema').ChallengeSwitchKind;
  /** The reward it takes or buys. */
  readonly reward?: NonNullable<WorkspaceRoomActionRow['labelParts']>['reward'];
  /** The NPC it talks to. */
  readonly npcKey?: string;
  readonly traitKey?: string;
  /** The Fields cage or optional slot it sits in. */
  readonly place?: WorkspaceFieldsPlace;
}

/** A value a verb's picker offers before the verb applies, each applying it with that value. */
export interface WorkspaceLiveChoice {
  readonly key: string;
  readonly label: string;
  /** The reward it pictures; absent while that reward is not chosen. */
  readonly offer?: import('@run-planner/engine/reward-kernel').ResolvedRewardOffer;
  readonly intent: import('../contract').WorkspaceCommandsIntent;
}

/** What choosing a verb does. */
export type WorkspaceLiveVerbAction =
  /** What a placed row already does: choosing it changes nothing. */
  | { readonly kind: 'current' }
  /** Applies its commands as one edit. */
  | { readonly kind: 'apply'; readonly intent: import('../contract').WorkspaceCommandsIntent }
  /** Lists its values first. */
  | { readonly kind: 'choose'; readonly choices: readonly WorkspaceLiveChoice[] }
  /**
   * Picks a door, cage or wheel offer from the surface's rerolls, then the press's drawn
   * reward on its row `rowKey`; the press goes at action `index`.
   */
  | {
      readonly kind: 'rerollPress';
      readonly interactionKey: string;
      readonly rowKey?: string;
      readonly index: number;
      /** Target keys a press here cannot name yet: a locked door before its unlock. */
      readonly locked?: readonly string[];
      /** The one door, cage or offer it presses, chosen with no target step. */
      readonly target?: string;
    };

/** One interaction with a live thing. */
export interface WorkspaceLiveVerb extends WorkspaceLiveFace {
  readonly key: string;
  readonly label: string;
  readonly action: WorkspaceLiveVerbAction;
  /** The row it acts on, which names one part of an object. */
  readonly acts?: string;
  /** The locked door it unlocks, by its exit key. */
  readonly door?: string;
  /**
   * It stands refused here, with why where its own figures do not say: a press waiting on its
   * door's unlock; empty for one the rerolls held cannot pay, its spend beside it.
   */
  readonly refused?: string;
  /** The reward a reroll press rolls away there. */
  readonly rolls?: import('@run-planner/engine/reward-kernel').ResolvedRewardOffer;
  /** What the press costs there, and the rerolls held there. */
  readonly rerollSpend?: WorkspaceRerollSpend;
}

/**
 * A thing live at the frontier: a pickup on the ground or a room object, with the verbs it
 * offers there, at least one.
 */
export interface WorkspaceLiveItem extends WorkspaceLiveFace {
  readonly key: string;
  readonly label: string;
  readonly group: 'required' | 'optional' | 'object';
  readonly object?: WorkspaceLiveObjectKind;
  /** Still caged: offered with its cage's Unlock. */
  readonly locked?: true;
  /** The row off the Timeline this thing stands for, where finding navigation lands. */
  readonly anchor?: import('@run-planner/engine/authored-project').RoomActionSemanticAddress;
  /** The rows whose placement findings mark this thing. */
  readonly findingOwners: readonly import('@run-planner/engine/authored-project').RoomActionSemanticAddress[];
  readonly verbs: readonly WorkspaceLiveVerb[];
  /** The one door or Ship wheel offer it is, whose own actions alone it lists. */
  readonly stands?: WorkspaceLiveObjectPart;
}

/** A door of the room, by its exit, or one offer of a Ship wheel. */
export type WorkspaceLiveObjectPart =
  | { readonly kind: 'door'; readonly exitKey: string }
  | {
      readonly kind: 'wheelOffer';
      readonly wheelKey: string;
      readonly offerKey: string;
      /** The side a two-offer wheel's offer stands on; absent on a one-offer wheel. */
      readonly side?: 'L' | 'R';
    };

/** A gap before the frontier: what can be inserted there, and its Reset from here. */
export interface WorkspaceLiveGap {
  readonly index: number;
  /** Every thing live there, placed rows' moves included, as the map's marks offer them. */
  readonly items: readonly WorkspaceLiveItem[];
  /** The things whose verbs add something new there, as the `+` lists them. */
  readonly adds: readonly WorkspaceLiveItem[];
  /** Takes back every row after the gap; absent where that changes nothing. */
  readonly reset?: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ResetRoomActionsAfter' }>
  >;
}

/** What picking a verb menu entry does. */
export type WorkspaceVerbMenuTake =
  /** What the row already does: nothing changes. */
  | { readonly kind: 'current' }
  /** Commits the whole edit at once. */
  | { readonly kind: 'commit'; readonly intent: import('../contract').WorkspaceCommandsIntent }
  /** Continues with the next list, `choiceLabel` naming what it chooses. */
  | {
      readonly kind: 'next';
      readonly choiceLabel: string;
      readonly entries: readonly WorkspaceVerbMenuEntry[];
    }
  /**
   * Stages the verb's commands unpublished and opens `picker` on `owner` there; its Save
   * dispatches the commands followed by the picker's own command as one edit.
   */
  | {
      readonly kind: 'staged';
      readonly picker: import('@run-planner/engine/simulation').LiveStagedPicker;
      readonly owner: import('@run-planner/engine/authored-project').SemanticAddress;
      readonly commands: readonly ProjectCommand[];
      /** The row the staged edit places or keeps, which the picker belongs to. */
      readonly rowKey?: string;
      /** The verb's own edit settles the value the picker shows selected; else it asks. */
      readonly defaulted?: true;
    }
  /** Picks a door, cage or wheel press's target, then stages it and picks its result. */
  | {
      readonly kind: 'rerollPress';
      readonly interactionKey: string;
      /** The staged press's row, whose result is picked next. */
      readonly rowKey?: string;
      /** The action index the press takes. */
      readonly index: number;
      /** Target keys a press here cannot name yet: a locked door before its unlock. */
      readonly locked?: readonly string[];
      /** The one door, cage or offer it presses, chosen with no target step. */
      readonly target?: string;
    };

/** One pick of a verb menu, as the engine settles it at the menu's position. */
export interface WorkspaceVerbMenuEntry extends WorkspaceLiveFace {
  readonly key: string;
  readonly label: string;
  /** The reward the pick makes, pictured beside its name. */
  readonly offer?: import('@run-planner/engine/reward-kernel').ResolvedRewardOffer;
  /**
   * A verb on one named thing, such as a Well item it buys: the verb's word and the thing's
   * name, which its picture stands for after the word. The values a verb lists next keep it;
   * it names only an entry whose label is that word and name.
   */
  readonly says?: { readonly word: string; readonly subject: string };
  /** The row's own way, shown selected. */
  readonly current?: true;
  /**
   * The engine refuses it; `reason` says why where the engine explains it. `inline`: it stands
   * greyed among the open picks, as a press waiting on its door's unlock does.
   */
  readonly disabled?: { readonly reason?: string; readonly inline?: true };
  readonly take: WorkspaceVerbMenuTake;
  /** The row the pick acts on, which names one part of an object. */
  readonly acts?: string;
  /** What the purchase it makes costs there. */
  readonly cost?: WorkspacePurchaseCost;
  /** What the reroll it makes costs there, and the rerolls held there. */
  readonly rerollSpend?: WorkspaceRerollSpend;
  /** The reward a reroll press rolls away there: its target's reward as the rows before leave it. */
  readonly rolls?: import('@run-planner/engine/reward-kernel').ResolvedRewardOffer;
}

/** A reroll whose cost rises with each use: its cost and the rerolls held; held is unknown while unreached. */
export interface WorkspaceRerollSpend {
  readonly cost: number;
  readonly held?: number;
}

/** A position's verb menus, by live thing key. */
export interface WorkspaceVerbMenus {
  readonly items: ReadonlyMap<string, readonly WorkspaceVerbMenuEntry[]>;
}

export interface WorkspaceRoomLive {
  /**
   * The verbs at one position, read when its menu opens: a gap by index, or a placed row by
   * its key, whose picks replace its verb in place; or a map moment, where the thing its own
   * row acts on lists that row's verbs and every other thing the gap's after it.
   */
  readonly menuAt: (
    position:
      | { readonly kind: 'gap'; readonly index: number }
      | { readonly kind: 'row'; readonly rowKey: string }
      | { readonly kind: 'moment'; readonly index: number; readonly rowKey?: string },
  ) => import('./structure').WorkspaceLoadable<WorkspaceVerbMenus | undefined>;
  /** The gap the walk stands at. */
  readonly frontier: number;
  /** Every thing live at the frontier, as the map's marks offer them. */
  readonly items: readonly WorkspaceLiveItem[];
  /** The frontier's things whose verbs add something new, as Next lists them. */
  readonly adds: readonly WorkspaceLiveItem[];
  /** Each gap before the frontier, in order. */
  readonly gaps: readonly WorkspaceLiveGap[];
  /** Where each live thing and Melinoë stand at each Timeline entry, loaded for a shown map. */
  readonly map: { readonly load: () => WorkspaceLiveMap | undefined };
}

/** A live thing at its spot on the room's unflipped map, pictured as the Timeline pictures it. */
export interface WorkspaceLiveMapThing extends WorkspaceLiveFace {
  readonly key: string;
  readonly label: string;
  readonly object?: WorkspaceLiveObjectKind;
  /** Caged at this moment, as its Spawned chip shows it. */
  readonly locked?: true;
  readonly spot: import('@run-planner/engine/simulation').RoomMapSpot;
  /**
   * Where its verbs are listed: the live thing whose menu holds them and, for one part of an
   * object (a World Shop item, the Travel Deal refill), the row its own verbs act on; `rows`
   * are every row acting on it, so the moment of any of them reopens its decision here.
   */
  readonly verbs?: {
    readonly item: string;
    readonly acts?: string;
    readonly rows: readonly string[];
  };
  /** The map draws it as its own mark (the Ship wheel, a Fields cage); only its verbs open here. */
  readonly ownMark?: true;
}

/** The room's own fight in progress, pictured by its foes at their spot. */
export interface WorkspaceLiveMapFoe {
  readonly kind: import('@run-planner/engine/simulation').LiveMapFoe['kind'];
  readonly phaseKey: string;
  readonly definitionKey: string;
  /** The encounter's name. */
  readonly label: string;
  /** What pictures its foes. */
  readonly icon: import('./structure').WorkspaceRoomIcon;
  readonly spot: import('@run-planner/engine/simulation').RoomMapSpot;
}

/** What stands in the room right after one Timeline entry, and where Melinoë is. */
export interface WorkspaceLiveMapMoment {
  /**
   * From the room's entry on she always stands somewhere, in a fight at her last spot; absent
   * only once the room is left.
   */
  readonly hero?: import('@run-planner/engine/simulation').RoomMapSpot;
  readonly things: readonly WorkspaceLiveMapThing[];
  /** From a fight's start until its end or its boss's defeat. */
  readonly foe?: WorkspaceLiveMapFoe;
}

/**
 * The room's live things at each Timeline entry the walk reached, in Timeline order. Each spot
 * keeps the engine's precision, exact or arranged, though the map draws both alike.
 */
export interface WorkspaceLiveMap {
  readonly moments: readonly (WorkspaceLiveMapMoment & {
    readonly entry: import('@run-planner/engine/simulation').LiveMapMoment['entry'];
  })[];
  /** After the whole Timeline, once the walk passed the room. */
  readonly end?: WorkspaceLiveMapMoment;
}

/** One item the game spawned, as a chip that leads to the action collecting it. */
export interface WorkspaceSpawnedItem {
  readonly key: string;
  /** The collect action's Timeline row. */
  readonly actionKey: string;
  readonly label: string;
  /** What it spawns as, which its chip shows; absent while its reward is not chosen. */
  readonly reward?: WorkspaceLiveFace['reward'];
  readonly participation: 'required' | 'optional';
  /** The Fields cage or optional slot it sits in, marked on its chip. */
  readonly place?: WorkspaceFieldsPlace;
  /** Spawned before it can be taken; its unlock row lists it again. */
  readonly locked?: true;
  /** Collected in the order, its chip leading to its row; or still on the ground. */
  readonly placed: boolean;
}

/** The boon, keepsake, NPC or room object that spawned a group of items. */
export interface WorkspaceSpawnSource {
  readonly key: string;
  readonly name: string;
  readonly family: import('@run-planner/engine/authored-project').AcquisitionEntrySourceFamily;
  readonly challengeSwitchKind?: import('@run-planner/engine/catalog-schema').ChallengeSwitchKind;
}

/** Consecutive spawned items with one source, in spawn order. */
export interface WorkspaceSpawnGroup {
  readonly key: string;
  /** Absent for the room's own reward or a Fields slot, which stand alone. */
  readonly source?: WorkspaceSpawnSource;
  readonly items: readonly WorkspaceSpawnedItem[];
}

/** Sea Star's copy of a pickup, marked on the row that collects the original. */
export interface WorkspaceSpawnCopy {
  readonly key: string;
  readonly sourceActionKey: string;
  readonly source: WorkspaceSpawnSource;
  readonly item: WorkspaceSpawnedItem;
}

/** What one source action's settlement spawned, read under its row. */
export interface WorkspaceActionSpawn {
  readonly key: string;
  readonly sourceActionKey: string;
  readonly label: string;
  readonly groups: readonly WorkspaceSpawnGroup[];
}

/** One event of the room's graph, as the engine publishes it. */
export type WorkspaceRoomLifecycleBoundary =
  import('@run-planner/engine/authored-project').RoomEvent;

/**
 * The encounter controls one Timeline line hosts for a phase: its identity where the
 * encounter begins, the Fig Leaf skip where its combat starts, and how the fight ended
 * (Aetos, the Gorgon condition, the Nemesis bet or event result, an Anomaly cleared)
 * where the engine observes it: its Combat, or a Nemesis random event's talk row.
 */
export interface WorkspaceEncounterEvents {
  readonly phase: WorkspaceEncounterPhase;
  /**
   * Phase role (when the room has several and no cage names it) and encounter name
   * of a definitional encounter; absent for an encounter settled on entry.
   */
  readonly identityLabel?: string;
  /** Hosts the phase's Fig Leaf skip. */
  readonly start?: true;
  /** The engine's choices observed here, in the room's choice order. */
  readonly choices: readonly import('@run-planner/engine/simulation').EncounterOutcomeChoice[];
}

export type WorkspaceRoomLifecycleTimelineEntry =
  | {
      readonly kind: 'boundary';
      readonly boundary: WorkspaceRoomLifecycleBoundary;
      /** Projection-owned text; React does not reconstruct boundary wording. */
      readonly label: string;
      /** A phase's marker in a room of several: its marker shown with its phase as a chip. */
      readonly phaseTitle?: { readonly marker: string; readonly phase: string };
      /** Projection-owned insertion position immediately adjacent to this boundary. */
      readonly dropIndex: number;
      readonly rank: number;
      readonly placement: 'before' | 'after';
      readonly runState?: WorkspaceRunStateLauncher;
      /** Exact projected encounter controls this banner hosts. */
      readonly supplement?: WorkspaceEncounterEvents;
      /**
       * The marker that leads its phase: its Encounter, or its Combat where the begin shows
       * with it or, in a Ship, as its Wheels open.
       */
      readonly beginsEncounter?: true;
      /** Read-only identity of the cage assigned to this encounter cycle. */
      readonly fieldsCage?: WorkspaceFieldsCageLabel;
      /**
       * The action row whose verb starts this marker (a cage's Unlock, a gate pickup, a
       * wheel's choice, a press), which the engine stands it right after.
       */
      readonly triggerActionKey?: string;
      /** The engine's marker where its phase's fight is over, which carries the fight gold. */
      readonly fightOver?: true;
    }
  | {
      readonly kind: 'action';
      readonly actionKey: string;
      readonly rank: number;
      /** Closed application presentation for rows represented by a lifecycle-boundary control. */
      readonly presentation: 'row' | 'rewardWheelAnchor';
      /** Engine-owned phase grouping for multi-encounter room workbenches. */
      readonly phaseKey?: string;
      /** Exact family-specific Nemesis interaction placed on its required action row. */
      readonly supplement?: {
        readonly kind: 'nemesisInteraction';
        readonly owner: NemesisRandomEventAddress;
        /** Her trade's answer or contest's result is chosen in the row's own sentence. */
        readonly answer?: true;
        /** The row's other encounter choices, observed as she is answered. */
        readonly events?: WorkspaceEncounterEvents;
      };
    }
  | {
      readonly kind: 'automaticEffect';
      readonly effect: 'steadyGrowth' | 'transcendentEmbryo';
      readonly address: SteadyGrowthOutcomeAddress | TranscendentEmbryoOutcomeAddress;
      readonly rank: number;
      readonly phaseKey: string;
    }
  /** Read-only: what the game spawned at one moment, in its spawn order. */
  | {
      readonly kind: 'spawned';
      readonly key: string;
      readonly moment: import('@run-planner/engine/simulation').SpawnMomentKind;
      readonly phaseKey?: string;
      readonly label: string;
      /** Lists locked loot as it becomes takeable rather than as it spawns. */
      readonly unlocks?: true;
      /** Stands right under the entry of its cause; without, it ends the Timeline. */
      readonly underCause?: true;
      readonly groups: readonly WorkspaceSpawnGroup[];
    };

/**
 * One entry past a room's stop, in Timeline order: a row, an automatic effect's target, a
 * lifecycle milestone the walk has not reached, or such a banner with its authored encounter
 * events (Fig Leaf, an outcome's choices).
 */
export type WorkspaceNotReachedEntry =
  | Extract<WorkspaceRoomLifecycleTimelineEntry, { readonly kind: 'action' | 'automaticEffect' }>
  | {
      readonly kind: 'milestone';
      readonly key: string;
      readonly phaseKey?: string;
      readonly boundary: Extract<
        WorkspaceRoomLifecycleTimelineEntry,
        { readonly kind: 'boundary' }
      >;
    }
  | {
      readonly kind: 'events';
      readonly key: string;
      readonly label: string;
      readonly phaseKey: string;
      readonly supplement: WorkspaceEncounterEvents;
    };

/** The settled target's rarity before and after one timed growth; equal when nothing promoted. */
export interface WorkspaceSettledRarity {
  readonly before: import('@run-planner/engine/catalog-schema').TraitRarity;
  readonly after: import('@run-planner/engine/catalog-schema').TraitRarity;
}

export interface WorkspaceSteadyGrowthControl {
  readonly address: SteadyGrowthOutcomeAddress;
  readonly marker: WorkspaceMarker;
  readonly phaseKey: string;
  /** The Steady Growth trait whose interval this is; its icon opens the target picker. */
  readonly sourceTraitKey: string;
  readonly targetTraitKey?: string;
  /** Present only when this cycle settled its target. */
  readonly settledRarity?: WorkspaceSettledRarity;
}

export interface WorkspaceSteadyGrowthDomain {
  readonly emptyNoOp: boolean;
  readonly picker: ContextualPickerModel<string>;
  readonly selectedPossible: boolean;
}

export interface WorkspaceSteadyGrowthInteraction {
  readonly key: string;
  readonly owner: SteadyGrowthOutcomeAddress;
  readonly intentFor: (
    targetTraitKey: string | null,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceSteadyGrowthTarget' }>
  >;
  readonly forTarget: (targetTraitKey?: string | null) => {
    readonly load: () => WorkspaceSteadyGrowthDomain | undefined;
  };
  readonly traitLabel: (traitKey: string) => string;
}

export interface WorkspaceTranscendentEmbryoControl {
  readonly address: TranscendentEmbryoOutcomeAddress;
  readonly marker: WorkspaceMarker;
  readonly phaseKey: string;
  /** The rarity the transformation grants its blessing at. */
  readonly rarity: InRunTraitRarity;
  readonly value?: AuthoredTranscendentEmbryoOutcome | undefined;
}

export interface WorkspaceTranscendentEmbryoInteraction {
  readonly key: string;
  readonly owner: TranscendentEmbryoOutcomeAddress;
  readonly value?: AuthoredTranscendentEmbryoOutcome;
  readonly intentFor: (
    value: AuthoredTranscendentEmbryoOutcome | null,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceTranscendentEmbryoTransformation' }>
  >;
  /** The blessing choice, judged with the given blessing; absent where it is not reached. */
  readonly load: WorkspaceTranscendentEmbryoBlessingLoader;
  /** The blessing as its chip, an empty slot until chosen. */
  readonly launcher: WorkspaceLauncherPresentation;
}

export interface WorkspaceFountainRarityControl {
  readonly address: FountainRarityOutcomeAddress;
  readonly marker: WorkspaceMarker;
  readonly targetTraitKey?: string;
  /** Present only when this fountain use settled with the authored target. */
  readonly settledRarity?: WorkspaceSettledRarity;
  /**
   * `unreached` while the engine has not evaluated this fountain use;
   * `noPhial` when no unused Phial reaches it; `noTargetRequired` when one
   * does and no boon can be targeted. The picker waits.
   */
  readonly pending?: 'unreached' | 'noPhial' | 'noTargetRequired';
}

export interface WorkspaceFountainRarityDomain {
  readonly picker: ContextualPickerModel<string>;
  readonly selectedPossible: boolean;
  readonly targetRequired: boolean;
}

export interface WorkspaceFountainRarityInteraction {
  readonly key: string;
  readonly owner: FountainRarityOutcomeAddress;
  readonly intentFor: (
    targetTraitKey: string | null,
  ) => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceFountainRarityTarget' }>
  >;
  readonly forTarget: (targetTraitKey?: string | null) => {
    readonly load: () => WorkspaceFountainRarityDomain | undefined;
  };
  readonly traitLabel: (traitKey: string) => string;
}

export interface WorkspaceFieldsCageLabel {
  readonly label: string;
  /** The cage's own name ("Cage 1"), told on hover of its subscript. */
  readonly cage: string;
  /** The cage's slot, subscripted on its encounter's name. */
  readonly slot: number;
}

/** Where the walk stops before a Timeline starts: its room's Overview, or an earlier phase. */
export type WorkspaceTimelineWait =
  { readonly kind: 'overview' } | { readonly kind: 'phase'; readonly phaseLabel: string };

export interface WorkspaceRoomLifecycleTimeline {
  /** Up to the room's stop when the walk stops here: its doors and exit are then unreached. */
  readonly entries: readonly WorkspaceRoomLifecycleTimelineEntry[];
  /**
   * Present when the room's walk stops in this room: the authored rows past the stop, in
   * Timeline order and without their phase banners, until the walk reaches them. Empty when
   * the walk stops in the Overview: the whole Timeline then waits, its rows unshown.
   */
  readonly notReached?: readonly WorkspaceNotReachedEntry[];
  /** Where the walk stops before this Timeline starts: its room's Overview. */
  readonly waitsOn?: WorkspaceTimelineWait;
  /** The walk stops in this room before its doors: their picks and Leave row wait. */
  readonly doorsWait?: true;
  readonly boundaries: readonly WorkspaceRoomLifecycleBoundary[];
  /** The doors open after this many ranked rows. */
  readonly doorsAfterRank: number;
}

export interface WorkspaceRoomActionInteraction {
  readonly intentFor: (proposalKey: string) => WorkspaceCommandIntent<
    Extract<
      ProjectCommand,
      {
        readonly kind:
          'InsertRoomAction' | 'RemoveRoomAction' | 'MoveRoomAction' | 'UnplaceGeneratedDelivery';
      }
    >
  >;
  readonly key: string;
  readonly owner: OccurrenceAddress;
  readonly proposals: readonly WorkspaceRoomActionProposal[];
}

export type WorkspaceGeneratedPickupPlacementRepair = ReturnType<
  typeof import('@run-planner/engine/authored-project').structurallyInvalidGeneratedPickupPlacements
>[number] & { readonly label: string; readonly proposalKey: string };
