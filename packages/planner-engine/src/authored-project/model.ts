import type { ResolvedRewardOffer } from '../reward-kernel/model';
import type {
  AuthoredGorgonAthenaOffer,
  AuthoredLevelResolution,
  AuthoredHexTreeConfiguration,
  AuthoredTranscendentEmbryoOutcome,
  AuthoredTraitOffer,
} from './traits/state';
import type { RunModifiersRecord } from './run-modifiers';
import type { RunStartPoint } from './practice-start';
import type { PlanEnd } from './plan-end';
import type { PreviousRuns } from './previous-runs';
import { stableHash } from './stable-hash';

export const PROJECT_DOCUMENT_SCHEMA_VERSION = 104 as const;
/** The minor version within the current major; a saved document omits it at 0. */
export const PROJECT_DOCUMENT_SCHEMA_REVISION: number = 11;
export type ResourceFamily = import('../catalog-schema').ResourceFamily;
/** Route ownership supplies the route key; the selected host is exact and durable. */
export interface ResourcePlacement {
  readonly biomeKey: string;
  readonly occurrenceId: OccurrenceId;
}
export type ResourcePlacements = Readonly<Record<ResourceFamily, ResourcePlacement | null>>;

declare const occurrenceIdBrand: unique symbol;

export type OccurrenceId = string & {
  readonly [occurrenceIdBrand]: 'OccurrenceId';
};

export interface ShopOfferState {
  /** Exact declaration-owned Shop item; null retains an ambiguous migrated selection for repair. */
  readonly optionKey: string | null;
  readonly reward: AuthoredRewardState | null;
}

export type AuthoredAnvilResult = {
  readonly kind: 'anvilOfFates';
  readonly removedTraitKey: string | null;
  readonly addedTraitKeys: readonly [string, string];
};

export type TraitOffersByAcquisitionRole = Readonly<Record<string, AuthoredTraitOffer | null>>;
export type LevelResolutionsByAcquisitionRole = Readonly<Record<string, AuthoredLevelResolution>>;
/** Exact Anvil of Fates result for each role whose concrete acquisition declares that pickup effect. */
export type AnvilResultsByAcquisitionRole = Readonly<Record<string, AuthoredAnvilResult | null>>;

/** The Hex nodes one writable Path of Stars screen invests, `depth:slot` keys. */
export interface AuthoredHexActivation {
  readonly selectedNodeKeys: readonly string[];
}
/** Present for a Path screen role once authored; absent before. */
export type HexActivationsByAcquisitionRole = Readonly<Record<string, AuthoredHexActivation>>;

export type AcquisitionDisposition =
  { readonly kind: 'normal' } | { readonly kind: 'timePiece' } | { readonly kind: 'artificer' };

export interface AuthoredRewardState {
  readonly offer: ResolvedRewardOffer;
  readonly traitOffersByAcquisitionRole: TraitOffersByAcquisitionRole;
  readonly levelResolutionsByAcquisitionRole?: LevelResolutionsByAcquisitionRole | undefined;
  readonly anvilResultsByAcquisitionRole?: AnvilResultsByAcquisitionRole | undefined;
  readonly hexActivationsByAcquisitionRole?: HexActivationsByAcquisitionRole | undefined;
  /** Exact player disposition for every declared concrete acquisition role. */
  readonly dispositionByAcquisitionRole: Readonly<Record<string, AcquisitionDisposition>>;
}

export type AuthoredStartingRewardAcquisition = Omit<AuthoredRewardState, 'offer'>;

/**
 * A rerolled owner's redraws and the outcomes of its effective item. `results`
 * holds each press of this owner's reward, by reroll id, from its room or Hub,
 * null while the owner has not set that press's result; `pressId` names the
 * press whose item `acquisition` belongs to. The acquisition is absent exactly
 * when the owner cannot draw that press's reward.
 */
export interface RerolledRewardState {
  readonly results: Readonly<Record<string, ResolvedRewardOffer | null>>;
  readonly pressId: string;
  readonly acquisition?: AuthoredStartingRewardAcquisition;
}

/** The narrow loadout surface consumed by room/reward materialization. */
export interface RouteWeaponAspectLoadout {
  /** Null only on a fresh profile, whose fixed aspectless Staff is not a selection. */
  readonly weaponKey: string | null;
  readonly aspectKey: string | null;
}

/** Complete persisted route configuration. */
export interface RouteLoadout extends RouteWeaponAspectLoadout {
  /** Non-default run-wide execution settings; absence preserves native behavior. */
  readonly runModifiers?: RunModifiersRecord;
  /** Route-owned offer selected before an entry room exists. */
  readonly startingReward: ResolvedRewardOffer | null;
  readonly manualArcanaKeys: readonly string[];
  readonly fearRanks: Readonly<Record<string, number>>;
  /** Mandatory on a mature save; a fresh profile starts without a keepsake. */
  readonly startingKeepsakeKey: string | null;
  /** Mandatory on a mature save; a fresh profile has no familiar. */
  readonly familiarKey: string | null;
  /** Dormant unless the route-start selection equips a supported keepsake. */
  readonly keepsakeEquipResults?: AuthoredKeepsakeEquipResults;
  /** Complete Sky Fall Hex tree, present only for Aspect of Selene. */
  readonly aspectHexTree?: AuthoredHexTreeConfiguration;
}

/** Exact immediate products owned by one keepsake-selection frontier. */
export interface AuthoredKeepsakeEquipResults {
  readonly jeweledPom?: {
    readonly traitKey: string;
    readonly rarity?: import('../catalog-schema').TraitRarity;
  };
  readonly experimentalHammer?: AuthoredExperimentalHammerEquipResult;
  /** Exact Chaos blessing granted by Transcendent Embryo at this frontier. */
  readonly transcendentEmbryo?: AuthoredTranscendentEmbryoOutcome;
}

/** One immediate equip result; the Embryo's later blessings belong to their landing rooms. */
export type AuthoredKeepsakeEquipResultValue = AuthoredKeepsakeEquipResults[
  'jeweledPom' | 'experimentalHammer' | 'transcendentEmbryo'];

/** Sparse Phial choice for one exact fountain use, owned by an occurrence or the Hub. */
export interface AuthoredFountainRarityResult {
  readonly targetTraitKey: string;
}

export type AuthoredExperimentalHammerEquipResult =
  { readonly kind: 'selected'; readonly traitKey: string } | { readonly kind: 'exhausted' };

/**
 * The Zagreus Contract pedestal's one free item, a ZagPedestalOptions option.
 * It is a Preboss room feature: present at every pedestal-declaring Preboss
 * occurrence whatever its reward form, spawned only while the hero holds
 * InfernalContractBoon. Membership of `interactInfernalContractPedestal` in
 * the room's order is the collected fact.
 */
export interface InfernalContractPedestalState {
  /** Exact declaration-owned option; null retains an ambiguous migrated selection for repair. */
  readonly optionKey: string | null;
  readonly reward: AuthoredRewardState | null;
}

/**
 * The hidden return door of an Ephyra combat, Mini-Boss or side room, filled
 * when the room's doors first unlock: a placeholder room that is never
 * entered and the reward drawn for it. A null field is not missing: the
 * simulation settles the room to the first eligible placeholder in the
 * declared set order (the no-draw Preboss first for main rooms), and the
 * reward to the type the reached state can draw with the most entries left in
 * the placeholder's store (ties in declaration order), and
 * publishes that value. A pinned value never falls back. A pinned reward
 * requires a pinned room that draws one.
 */
export interface PhantomExitState {
  readonly placeholderRoomGameName: string | null;
  readonly rewardType: string | null;
}

export interface ShopState {
  readonly profileKey: string;
  readonly offers: Readonly<Record<string, ShopOfferState>>;
  /** Retained Travel Deal refill inventory; its purchase action remains a roomExit pickup. */
  readonly travelDealRefill?: ShopOfferState;
}

export type PurgingPoolSlotKey = 'left' | 'middle' | 'right';

/**
 * The Pool's sell lists: the entry list the room generates on entry, the list
 * the Pool regenerates when the fountain use makes the entry list stale, and
 * each later list a `rerollPurgingPool` room action draws. A blank slot is
 * stocked by the edit whose settlement first reaches it. Use follows from the
 * room's actions.
 */
export interface PurgingPoolState {
  readonly traitKeyBySlot: Readonly<Record<PurgingPoolSlotKey, string | null>>;
  /**
   * The regenerated list's stocked slots, used only while the fountain use
   * changes a listed boon's rarity; absent when nothing is stocked.
   */
  readonly refreshTraitKeyBySlot?: Readonly<Partial<Record<PurgingPoolSlotKey, string>>>;
  /**
   * The stocked slots of each present Pool reroll's list, by its `rerollId`;
   * absent when nothing is stocked.
   */
  readonly rerollTraitKeyBySlot?: Readonly<
    Record<string, Readonly<Partial<Record<PurgingPoolSlotKey, string>>>>
  >;
  /** The `ChallengeSwitchBase` anchor it stands on; absent until first reach stores its stable draw. */
  readonly anchorId?: number;
}

export type HermesShrineSlotKey = 'first' | 'secondLeft' | 'secondRight';
export type HermesShrineGenerationKey =
  'initial:first' | 'initial:secondLeft' | 'initial:secondRight' | 'travelDealRefill';

export function hermesShrineInitialGenerationKey(
  slotKey: HermesShrineSlotKey,
): HermesShrineGenerationKey {
  return `initial:${slotKey}`;
}

export function hermesShrineInitialSlotKey(
  generationKey: HermesShrineGenerationKey,
): HermesShrineSlotKey | undefined {
  if (!generationKey.startsWith('initial:')) return undefined;
  const slotKey = generationKey.slice('initial:'.length);
  return slotKey === 'first' || slotKey === 'secondLeft' || slotKey === 'secondRight'
    ? slotKey
    : undefined;
}

/** Encounters a delayed Shrine delivery counts down, rolled with each stocked item (`RoomDelay`). */
export type HermesShrineDelay = 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const HERMES_SHRINE_DELAYS: readonly HermesShrineDelay[] = Object.freeze([
  2, 3, 4, 5, 6, 7, 8,
]);

/**
 * A newly stocked item's delay until the author picks the rolled one: spread
 * across the game's roll range by a stable hash of the item's identity.
 */
export function defaultHermesShrineDelay(
  occurrenceId: string,
  generationKey: HermesShrineGenerationKey,
): HermesShrineDelay {
  const hash = stableHash(`${occurrenceId}|${generationKey}`);
  return HERMES_SHRINE_DELAYS[hash % HERMES_SHRINE_DELAYS.length]!;
}

/**
 * One visible Shrine item with the delay rolled for it. Concrete payload and
 * pickup detail belong to delivery; a rush ignores the delay.
 */
export interface HermesShrineInventoryOffer {
  readonly rewardType: string;
  readonly delay: HermesShrineDelay;
}

/** A Travel Deal child is a fourth generation, never a replacement initial slot. */
export interface HermesShrineTravelDealRefill {
  readonly offer: HermesShrineInventoryOffer | null;
}

/**
 * Complete entry-time Shrine inventory. Each purchase is its timeline action,
 * which owns its rush and order.
 */
export interface HermesShrineState {
  readonly offerBySlot: Readonly<Record<HermesShrineSlotKey, HermesShrineInventoryOffer | null>>;
  /** Retained for repair even when its qualifying Travel Deal prefix changes. */
  readonly travelDealRefill?: HermesShrineTravelDealRefill;
  /**
   * The `ChallengeSwitchBase` anchor it stands on, or `none` when no anchor is
   * free for it: the store exists without its object. Absent until first reach
   * stores its stable draw.
   */
  readonly anchorId?: RoomObjectAnchorId;
}

/** A stored object anchor: a `ChallengeSwitchBase` id, or `none` for a Shrine without its object. */
export type RoomObjectAnchorId = number | 'none';

/** A RoomShop is runtime-random until the player elects to model this visit. */
export type StygianWellSlotKey = 'healing' | 'secondLeft' | 'secondRight';
/**
 * One Well item position: a roll's slot, the roll named `initial` or by its
 * `rerollStygianWell` action's id, or the Travel Deal refill.
 */
export type StygianWellGenerationKey = `${string}:${StygianWellSlotKey}` | 'travelDealRefill';
/**
 * The Well's stock: the initial roll and each later roll a `rerollStygianWell`
 * room action draws. A blank slot is stocked by the edit whose settlement first
 * reaches it, with a stable legal draw. Use and purchases follow from the
 * room's actions.
 */
export interface StygianWellState {
  readonly offerKeyBySlot: Readonly<Record<StygianWellSlotKey, string | null>>;
  /**
   * The stocked slots of each present Well reroll, by its `rerollId`; a slot
   * bought earlier in the room is not restocked. Absent when nothing is stocked.
   */
  readonly rerollOfferKeyBySlot?: Readonly<
    Record<string, Readonly<Partial<Record<StygianWellSlotKey, string>>>>
  >;
  /**
   * A bought Fateful Twist's result, by the generation it was bought from; the
   * game rolls it per bought generation. Absent when none is recorded.
   */
  readonly twistResultKeyByGeneration?: Readonly<
    Partial<Record<StygianWellGenerationKey, string | null>>
  >;
  readonly travelDealRefillKey?: string | null;
  /** The `ChallengeSwitchBase` anchor it stands on; absent until first reach stores its stable draw. */
  readonly anchorId?: number;
}

/** Occurrence-owned payloads for one exact acquisition point. */
export interface AuthoredAcquisitionSiteState {
  /** Site-materialized optional pickups only. Shop offers remain producer-owned. */
  readonly pickupEntries?: Readonly<Record<string, AuthoredRewardState | null>>;
}

/** Each Fields point is optional: null leaves the game to place that slot. */
export interface FieldsSpatialState {
  readonly cagePointIdBySlot: Readonly<Record<string, number | null>>;
  readonly optionalPointIdBySlot: Readonly<Record<string, number | null>>;
  readonly nemesisPointId: number | null;
}

export interface FieldsCombatState {
  readonly kind: 'fieldsCombat';
  /** Each cage's first native draw, the reward its door showed when the doors unlocked. */
  readonly cages: Readonly<Record<string, AuthoredRewardState | null>>;
  /** A rerolled cage's redraws and outcomes; see `rerolledIncomingReward`. */
  readonly rerolledCages?: Readonly<Record<string, RerolledRewardState>>;
  readonly optionalRewardCount: number;
  readonly optionalRewards: Readonly<Record<string, AuthoredRewardState | null>>;
  readonly spatial: FieldsSpatialState;
}

/**
 * What a pickup, purchase or sale row acts on: the content of its item when
 * the row was placed (see `roomActionItemContent`). Never part of the row's
 * key; a row whose item now holds different content no longer applies.
 */
export type RoomActionContent = readonly string[];

/**
 * One stable reference to a player-triggered interaction owned by a room
 * occurrence. Payload remains on the referenced semantic owner; this union
 * stores chronology identity and, for a row acting on an item, that item's
 * content.
 */
export type RoomActionReference =
  | { readonly kind: 'collectRequiredReward' }
  | { readonly kind: 'completeFieldsCage'; readonly phaseKey: string }
  | {
      readonly kind: 'interactIncomingReward';
      readonly producerPoint: string;
      readonly acquisitionRole: string;
      readonly content?: RoomActionContent;
    }
  | {
      readonly kind: 'interactLocalReward';
      readonly groupKey: string;
      readonly slotKey: string;
      readonly content?: RoomActionContent;
    }
  | { readonly kind: 'chooseRewardWheel'; readonly wheelKey: string }
  | {
      readonly kind: 'interactWheelReward';
      readonly wheelKey: string;
      readonly content?: RoomActionContent;
    }
  | {
      readonly kind: 'interactShopOffer';
      readonly offerKey: string;
      readonly content?: RoomActionContent;
    }
  | { readonly kind: 'interactInfernalContractPedestal'; readonly content?: RoomActionContent }
  | {
      readonly kind: 'purchaseStygianWellOffer';
      readonly generationKey: StygianWellGenerationKey;
      readonly content?: RoomActionContent;
    }
  | {
      readonly kind: 'purchaseHermesShrineOffer';
      readonly generationKey: HermesShrineGenerationKey;
      readonly content?: RoomActionContent;
    }
  /** Rushing one bought Shrine item: it is delivered in this room, not counted down. */
  | {
      readonly kind: 'rushHermesShrineOffer';
      readonly generationKey: HermesShrineGenerationKey;
      readonly content?: RoomActionContent;
    }
  | {
      readonly kind: 'sellPurgingPoolTrait';
      readonly slotKey: PurgingPoolSlotKey;
      /** The sold list's reroll id; absent is the initial list. */
      readonly rollKey?: string;
      readonly content?: RoomActionContent;
    }
  | { readonly kind: 'interactEncounter'; readonly phaseKey: string }
  | { readonly kind: 'interactGorgon'; readonly phaseKey: string }
  | {
      readonly kind: 'interactAcquisitionEntry';
      readonly siteKey: string;
      readonly entryKey: string;
      readonly content?: RoomActionContent;
    }
  | { readonly kind: 'useFountain' }
  | { readonly kind: 'interactKeepsakeRack' }
  | { readonly kind: 'interactEris' }
  /** Starting and claiming the room's challenge switch, after its doors open. */
  | { readonly kind: 'interactChallengeSwitch' }
  | UnlockExitRoomAction
  | RerollRoomAction
  | StygianWellRerollAction
  | PurgingPoolRerollAction;

/**
 * Pressing one of the room's locked doors: it starts the door's fight, and
 * once that is fought out the door opens. One per locked exit; the fight's
 * observed rolls belong to the door, in `customizationByLockedExit`.
 */
export interface UnlockExitRoomAction {
  readonly kind: 'unlockExit';
  readonly exitKey: string;
}

/**
 * One Well reroll, identified by its persisted `rerollId`. It restocks every
 * slot not bought earlier in the room; the Well holds what it restocked.
 */
export interface StygianWellRerollAction {
  readonly kind: 'rerollStygianWell';
  readonly rerollId: string;
}

/**
 * One Pool reroll, identified by its persisted `rerollId`. It redraws the
 * whole list from the current traits; the Pool holds the list it drew.
 */
export interface PurgingPoolRerollAction {
  readonly kind: 'rerollPurgingPool';
  readonly rerollId: string;
}

/**
 * What one door, wheel or cage reroll redraws. A door and a cage name the
 * source room's exit and its target occurrence; the cage slot the game picked
 * is wherever the target holds the press's result. A wheel offer is this
 * room's own.
 */
export type RerollTarget =
  | { readonly kind: 'door'; readonly exitKey: string; readonly occurrenceId: OccurrenceId }
  | { readonly kind: 'cage'; readonly exitKey: string; readonly occurrenceId: OccurrenceId }
  | { readonly kind: 'wheelOffer'; readonly wheelKey: string; readonly offerKey: string };

/** A press's target with the cage slot it redrew, as commands name it and the walk reads it. */
export type ResolvedRerollTarget =
  | Exclude<RerollTarget, { readonly kind: 'cage' }>
  | {
      readonly kind: 'cage';
      readonly exitKey: string;
      readonly occurrenceId: OccurrenceId;
      readonly slotKey: string;
    };

/**
 * One reroll press, a repeatable action identified by its persisted
 * `rerollId`, never by its position. It names its target; the reward its
 * redraw produced is the target's observation, and the target owner keeps its
 * first native draw.
 */
export interface RerollRoomAction {
  readonly kind: 'reroll';
  readonly rerollId: string;
  readonly target: RerollTarget;
}

export interface RoomActionState {
  readonly order: readonly RoomActionReference[];
}

export interface RewardWheelState {
  readonly storeKey: string;
  readonly offerCount: number;
  /** Each offer's first native draw. */
  readonly offers: Readonly<Record<string, AuthoredRewardState | null>>;
  /** A rerolled offer's redraws and outcomes; see `rerolledIncomingReward`. */
  readonly rerolledOffers?: Readonly<Record<string, RerolledRewardState>>;
  readonly pickedOfferIndex: number;
}

export interface ShipCombatState {
  readonly kind: 'shipCombat';
  readonly encounterCount: 2 | 3;
  readonly wheels: Readonly<Record<string, RewardWheelState>>;
}

export interface AuthoredGorgonPhaseResult {
  /** Gorgon-only phase trigger; never a general offer eligibility condition. */
  readonly athenaTriggerConditionMet: boolean;
  /** Conditional ordinary Athena offer; omitted while dormant. */
  readonly athenaOffer?: AuthoredGorgonAthenaOffer | null;
}

/** Closed, phase-local realization of the single Nemesis random-event encounter. */
export type AuthoredNemesisRandomEventKind =
  'freeItem' | 'goldTrade' | 'damageTrade' | 'traitTrade' | 'damageContest';

/** Closed declaration-independent family domain for phase configuration. */
export const NEMESIS_RANDOM_EVENT_FAMILIES = Object.freeze([
  'freeItem',
  'goldTrade',
  'damageTrade',
  'traitTrade',
  'damageContest',
] as const satisfies readonly AuthoredNemesisRandomEventKind[]);

/** Her answer to a trade; null until the plan says how she was answered. */
export type AuthoredNemesisTradeResponse = 'accept' | 'decline' | null;

export type AuthoredNemesisRandomEventOutcome =
  | { readonly kind: 'freeItem' }
  | { readonly kind: 'goldTrade'; readonly response: AuthoredNemesisTradeResponse }
  | { readonly kind: 'damageTrade'; readonly response: AuthoredNemesisTradeResponse }
  | {
      readonly kind: 'traitTrade';
      /** The family may be selected before its interaction-time boon is chosen. */
      readonly traitKey: string | null;
      readonly response: AuthoredNemesisTradeResponse;
    }
  /** The contest's result; null until the plan says how it went. */
  | { readonly kind: 'damageContest'; readonly result: 'success' | 'failure' | null };

/** A Nemesis combat's kill race against the player. */
export type AuthoredNemesisBetOutcome = 'win' | 'tie' | 'loss';

export const NEMESIS_BET_OUTCOMES = Object.freeze([
  'win',
  'tie',
  'loss',
] as const satisfies readonly AuthoredNemesisBetOutcome[]);

/** Sparse explicit encounter decisions. Omission is the declaration's native Default. */
export type AuthoredEncounterCustomization =
  | AuthoredGeneratedEncounterCustomization
  | { readonly kind: 'single'; readonly choiceKey: string }
  | { readonly kind: 'orderedPrefix'; readonly choiceKeys: readonly string[] }
  /** Exact cocoon count; the declared native range is assessed during preparation. */
  | { readonly kind: 'cocoonCount'; readonly count: number }
  | { readonly kind: 'cocoonRewardPoint'; readonly spawnPointId: number }
  /** Ordered native FillEnemyTypes draws; exact eligibility is assessed during preparation. */
  | { readonly kind: 'infiniteRoster'; readonly typeKeys: readonly string[] };

export interface AuthoredGeneratedEncounterCustomization {
  readonly kind: 'generated';
  /** Optional native base-difficulty roll; omission retains native RandomInt. */
  readonly baseRoll?: number;
  readonly waveCount?: number;
  readonly highlightKey?: string;
  /** Optional native Fangs type and ordered attribute prefix. */
  readonly fangs?: { readonly typeKey: string; readonly perkKeys: readonly string[] };
  /** Per-wave source request conversions for Vow of Menace. Omission resolves to zero. */
  readonly menace?: readonly {
    readonly waveIndex: number;
    readonly conversions: Readonly<
      Record<string, { readonly count: number; readonly targetKey?: string }>
    >;
  }[];
  /** Unlisted native wave indices remain Default. */
  readonly waves?: readonly {
    readonly waveIndex: number;
    /** Remaining generated types, excluding the shared highlight and fixed spawns. */
    readonly typeKeys: readonly string[];
    /** Sparse native RandomNormal samples, keyed to generated enemy identity. */
    readonly allocations?: Readonly<Record<string, number>>;
  }[];
}

export type SideRoomGeneration = 'generated' | 'notGenerated';

/**
 * Concrete authored encounter selections belong to the room instance that
 * owns the envelope slots. Fixed slots have no selection entry; a fixed
 * encounter may still own an authored trait offer when its declaration
 * publishes one.
 */
export interface RoomEncounterState {
  /** Sparse explicit Aetos placement, independent of encounter composition. */
  readonly aetosWaveByPhase?: Readonly<Record<string, number>>;
  readonly encounterKeyByPhase: Readonly<Record<string, string>>;
  /** Complete declaration-owned phase-local Fig Leaf dispositions, including fixed slots. */
  readonly figLeafSkipByPhase: Readonly<Record<string, boolean>>;
  /** Sparse Boss-defeated Judgment selections keyed by their exact Boss phase. */
  readonly judgmentArcanaKeysByPhase?: Readonly<Record<string, readonly string[]>>;
  /** Sparse Boss-defeated Crystal Figurine selections keyed by their exact Boss phase. */
  readonly figurineArcanaKeysByPhase?: Readonly<Record<string, readonly string[]>>;
  /** Complete declaration-owned Gorgon condition/result for each phase. */
  readonly gorgonResultByPhase: Readonly<Record<string, AuthoredGorgonPhaseResult>>;
  /** Sparse authored offers keyed by stable phase and concrete encounter. */
  readonly traitOffersByPhase?: Readonly<
    Record<string, Readonly<Record<string, AuthoredTraitOffer | null>>>
  >;
  /** Sparse phase-owned event detail; null is unresolved. */
  readonly nemesisRandomEventByPhase?: Readonly<
    Record<string, AuthoredNemesisRandomEventOutcome | null>
  >;
  /**
   * Complete kill-race outcomes keyed by every phase whose binding can field a
   * Nemesis bet combat, null until answered; dormant while another encounter is selected.
   */
  readonly nemesisBetOutcomeByPhase: Readonly<Record<string, AuthoredNemesisBetOutcome | null>>;
  /** Sparse explicit decisions keyed by stable phase and declaration decision key. */
  readonly customizationByPhase?: Readonly<
    Record<string, Readonly<Record<string, AuthoredEncounterCustomization>>>
  >;
  /**
   * Sparse explicit decisions of each locked door's fight, keyed by the door's
   * exit key and the fight's decision key; only a door in `lockedExits`.
   */
  readonly customizationByLockedExit?: Readonly<
    Record<string, Readonly<Record<string, AuthoredEncounterCustomization>>>
  >;
}

export interface EphyraCombatState {
  readonly kind: 'ephyraCombat';
  readonly reward: AuthoredRewardState | null;
}

/**
 * An Anomaly retains the normal-door offer it displaced, even when that offer
 * is not presently admitted by the Anomaly declaration. Evaluation owns the
 * resulting finding; persistence must never silently reroll or discard it.
 */
export interface AnomalyRoomState {
  readonly kind: 'anomaly';
  readonly reward: AuthoredRewardState | null;
  /** Whether the capture point was cleared; null until answered. */
  readonly success: boolean | null;
}

export type AuthoredRoomState =
  | { readonly kind: 'none' }
  | { readonly kind: 'fixed'; readonly reward: AuthoredRewardState | null }
  | { readonly kind: 'counted'; readonly reward: AuthoredRewardState | null }
  | AnomalyRoomState
  | EphyraCombatState
  | FieldsCombatState
  | ShipCombatState
  | { readonly kind: 'shop'; readonly shop?: ShopState }
  | { readonly kind: 'freeReward'; readonly reward: AuthoredRewardState | null };

export type BatchRewardStoreState =
  | { readonly kind: 'authoredBaseStore'; readonly baseRewardStoreKey: string | null }
  | { readonly kind: 'sourceOfferPoint' }
  | { readonly kind: 'none' };

export interface FieldsCageBatchState {
  readonly cageOutcome: 'min' | 'max';
}

export type AuthoredBatchState = FieldsCageBatchState | null;

export type AuthoredFieldValue = boolean | number | string;

export type AuthoredBiomeState = Readonly<Record<string, AuthoredFieldValue | null>>;

export interface RoomOccurrence {
  readonly occurrenceId: OccurrenceId;
  readonly gameName: string;
  /**
   * Present only on an Anomaly room occupying a normal G target. The owning
   * target remains the topology identity; this remembers the displaced G
   * declaration for semantic revert without creating a shadow occurrence.
   */
  readonly anomalyReplacement?: AnomalyReplacementProvenance;
  readonly state: AuthoredRoomState;
  /** Present only on the first itinerary entry's active topology start. */
  readonly startingRewardAcquisition?: AuthoredStartingRewardAcquisition;
  /** Sparse because ordinary mandatory singleton points need no authored state. */
  readonly acquisitionSites?: Readonly<Record<string, AuthoredAcquisitionSiteState>>;
  readonly encounters: RoomEncounterState;
  /** One explicit occurrence-local chronology; fixed checkpoints stay derived. */
  readonly roomActions: RoomActionState;
  /** Source-owned closed sibling continuations emitted by this occurrence. */
  readonly additionalExits: readonly AuthoredAdditionalExit[];
  /** Present exactly where the room offers its keepsake rack on this route. */
  readonly keepsakeRack?: AuthoredKeepsakeRack;
  /** Present only at a route-declared Eris host, as an observation rather than a condition. */
  readonly eris?: AuthoredErisObservation;
  /** Present only where a challenge switch was observed, at a declared host. */
  readonly challengeSwitch?: AuthoredChallengeSwitch;
  /**
   * Present only where doors were observed locked, at a declared lock host:
   * the locked doors' exit keys in exit order, never the first door, and
   * never beside an observed challenge switch.
   */
  readonly lockedExits?: readonly string[];
  /** Present only when this exact occurrence owns a realized Phial target. */
  readonly fountainRarityResult?: AuthoredFountainRarityResult;
  /**
   * The Steady Growth target of each source landing at this room's encounter
   * end, by the giving trait offer's semantic key; sparse.
   */
  readonly steadyGrowthOutcomes?: Readonly<Record<string, string>>;
  /**
   * The Transcendent Embryo blessing of each installing selection whose
   * interval lands here, by the selection's semantic key; sparse.
   */
  readonly transcendentEmbryoOutcomes?: Readonly<Record<string, AuthoredTranscendentEmbryoOutcome>>;
  /** Present only at declaration-owned F/G/H fixed Postboss Pool hosts. */
  readonly purgingPool?: PurgingPoolState;
  /** Present at declaration-owned Shrine hosts; never guarded by a global interaction flag. */
  readonly hermesShrine?: HermesShrineState;
  readonly stygianWell?: StygianWellState;
  /** Present exactly at Preboss occurrences whose declaration places the Contract pedestal. */
  readonly infernalContractPedestal?: InfernalContractPedestalState;
  /** Present exactly where the room declares a phantom exit. */
  readonly phantomExit?: PhantomExitState;
  /**
   * The door's redraws and its effective item's outcomes. The state's own
   * reward stays the door's first native draw, inert while this is present.
   */
  readonly rerolledIncomingReward?: RerolledRewardState;
  /** Where the room stands as entered; absent fields leave the game to decide. */
  readonly layout?: RoomLayout;
}

/**
 * The room's own placement facts: its horizontal flip and the `HeroStart` it
 * is entered at. Each is optional; whether a value is possible is derived
 * from the previous room's exit and reported, never refused.
 */
export interface RoomLayout {
  readonly flipped?: boolean;
  readonly entryStartPointId?: number;
}

/** A Postboss rack; a null key leaves the held keepsake unchanged. */
export interface AuthoredKeepsakeRack {
  readonly keepsakeKey: string | null;
  readonly equipResults?: AuthoredKeepsakeEquipResults;
}

/** Eris stood in the room on entry; her spawn condition is observed, never simulated. */
export interface AuthoredErisObservation {
  readonly spawned: true;
}

/**
 * How a pressed switch's fight ended. `left`: the player left the room before
 * it ended (`EndedEarly`), so nothing is claimed. PerfectClear ends `hitless`
 * or `failed` (a hit, claiming the Onion); Time and Elite end `finished`.
 */
export type ChallengeSwitchOutcome = 'left' | 'finished' | 'hitless' | 'failed';

/**
 * A challenge switch observed in the room: its obstacle variant (and so its
 * kind and reward) is rolled on entry, never simulated. The claim outcome is
 * read only while the switch's interaction is in the room's order.
 */
export interface AuthoredChallengeSwitch {
  readonly variantKey: string;
  /** How the pressed switch's fight ended, null until answered; read only while it is pressed. */
  readonly outcome: ChallengeSwitchOutcome | null;
  /** The claim's bonus Nectar dropped; only a claim with no damage taken can drop it. */
  readonly nectarDropped: boolean;
  /** Elite switch only: its pinned elite and attributes; absent leaves both native. */
  readonly elite?: AuthoredChallengeSwitchElite;
  /**
   * Sparse explicit decisions of the kind's encounter at this host, keyed by
   * declaration decision key, as a room phase's `customizationByPhase` entry.
   */
  readonly customization?: Readonly<Record<string, AuthoredEncounterCustomization>>;
  /** The `ChallengeSwitchBase` anchor it stands on; absent until first reach stores its stable draw. */
  readonly anchorId?: number;
}

/**
 * The Elite switch's one elite, drawn on entry, and an ordered prefix of the
 * attributes forced on it when its encounter starts.
 */
export interface AuthoredChallengeSwitchElite {
  readonly enemyKey: string;
  readonly attributeKeys: readonly string[];
}

export interface AnomalyReplacementProvenance {
  readonly replacedRoomGameName: string;
}

export interface ExitTargetReference {
  readonly exitKey: string;
  readonly occurrenceId: OccurrenceId;
}

export type ExitDecisionSource =
  | { readonly kind: 'occurrence'; readonly occurrenceId: OccurrenceId }
  | { readonly kind: 'hubDecision'; readonly decisionKey: string };

export type ExitSelection =
  | { readonly kind: 'derived' }
  | { readonly kind: 'unresolved' }
  | { readonly kind: 'normal'; readonly exitKey: string }
  | { readonly kind: 'additional'; readonly additionalExitKey: string };

export interface NormalDoorBatch {
  readonly kind: 'batch';
  readonly rewardStore: BatchRewardStoreState;
  readonly batchState: AuthoredBatchState;
  readonly targets: readonly ExitTargetReference[];
}

/**
 * Persisted additional exits are source-occurrence owned. They are not normal
 * targets and an exit decision never duplicates their ownership.
 */
export interface ZagreusContractAdditionalExit {
  readonly kind: 'zagreusContract';
  readonly key: 'zagreusContract';
  readonly occurrenceId: OccurrenceId;
}

export interface IxionGeneratedChaosOrigin {
  readonly kind: 'ixionGenerated';
  readonly sourceBiomeKey: string;
  readonly sourceOccurrenceId: OccurrenceId;
  readonly generationKey: StygianWellGenerationKey;
}

export interface ChaosAdditionalExit {
  readonly kind: 'chaos';
  readonly key: 'chaos';
  /** One-based physical SecretPoint index; absent until stored, the engine publishing its stable draw. */
  readonly spawnPointIndex?: number;
  readonly occurrenceId: OccurrenceId;
  /** Present only when Ixion inserted this gate; omission means authored. */
  readonly origin?: IxionGeneratedChaosOrigin;
}

export type AuthoredAdditionalExit = ZagreusContractAdditionalExit | ChaosAdditionalExit;

export interface ExitDecision {
  readonly kind: 'exit';
  readonly source: ExitDecisionSource;
  readonly normal: NormalDoorBatch;
  readonly selection: ExitSelection;
}

export interface HubTargetReference {
  readonly hubSlotKey: string;
  readonly occurrenceId: OccurrenceId;
}

/**
 * One ordered Hub action: a main-room visit through an open slot, the fountain
 * use, or a board-door reroll of a slot not yet entered, in any Hub stay.
 */
export type HubAction =
  | { readonly kind: 'roomVisit'; readonly hubSlotKey: string }
  | { readonly kind: 'useFountain' }
  | HubRerollAction;

/**
 * One board-door reroll press; its result is the slot room's observation, and
 * that room keeps its first native draw.
 */
export interface HubRerollAction {
  readonly kind: 'reroll';
  readonly rerollId: string;
  readonly hubSlotKey: string;
}

export interface HubDecision {
  readonly kind: 'hub';
  readonly hubKey: string;
  readonly source: Extract<ExitDecisionSource, { readonly kind: 'occurrence' }>;
  readonly openTargets: readonly HubTargetReference[];
  /**
   * Chronological prefix of room visits and at most one fountain use; a visit
   * repeating an earlier one, left by an earlier edit, is kept as a finding.
   */
  readonly actions: readonly HubAction[];
  /** Present only when the Hub fountain use owns an authored Phial target. */
  readonly fountainRarityResult?: AuthoredFountainRarityResult;
}

export interface LocalVisitTargetReference {
  readonly occurrenceId: OccurrenceId;
  readonly generation: SideRoomGeneration;
}

/**
 * Parent-occurrence-owned topology for one declaration-fixed local room group.
 * Payload and encounter state live on the referenced ordinary occurrences.
 */
export interface LocalVisitDecision {
  readonly kind: 'localVisit';
  readonly sourceOccurrenceId: OccurrenceId;
  readonly groupKey: string;
  readonly targetsBySlot: Readonly<Record<string, LocalVisitTargetReference>>;
  readonly visitOrder: readonly OccurrenceId[];
}

export type NextRoomDecision = ExitDecision | HubDecision | LocalVisitDecision;

export interface BiomeTopology {
  readonly startOccurrenceId: OccurrenceId;
  readonly occurrences: readonly RoomOccurrence[];
  readonly decisions: readonly NextRoomDecision[];
  readonly fixedRoomLinks: readonly FixedRoomLink[];
}

/**
 * A Preboss -> Boss link is an ordinary door in native: the boss room receives
 * a reward store by the same rule every other door uses (individual store,
 * else forced store, else the batch roll). Where the biome genuinely rolls at
 * that door the author owns the outcome, and `rewardStoreKey` carries it.
 *
 * Unresolved is encoded as ABSENCE here, deliberately unlike the sibling
 * `authoredBaseStore.baseRewardStoreKey`, which spells it `null`. Absence is
 * what buys the byte-identical, no-bump serialization: a link that never
 * authors a store emits exactly the two keys it emitted before this field
 * existed. Switching to `null` to "mirror" the batch surface would write a new
 * key into every existing link and force a schema bump, so it must not be done.
 *
 * The field is wire-optional. Absent means unresolved — a saved project from
 * before the field existed decodes as unresolved and is repaired through the
 * ordinary store command surface, never rewritten on load. Links that cannot
 * roll (pinned or excluded boss doors, and every Boss -> PostBoss link) leave
 * it absent permanently; the command surface bounds which links may carry it.
 */
export interface FixedRoomLink {
  readonly sourceOccurrenceId: OccurrenceId;
  readonly targetOccurrenceId: OccurrenceId;
  readonly rewardStoreKey?: string;
}

export interface AuthoredBiomePlan {
  readonly biomeKey: string;
  readonly state: AuthoredBiomeState;
  readonly topology: BiomeTopology | null;
  /** Dormant until Gift Gift Gift reaches a Hammer replay at this biome start. */
  readonly echoKeepsakeReplayResults?: Pick<
    AuthoredKeepsakeEquipResults,
    'experimentalHammer' | 'transcendentEmbryo'
  >;
}

export interface AuthoredRoutePlan {
  readonly routeKey: string;
  /** Complete selected order; distinct from the currently authored prefix. */
  readonly itineraryBiomeKeys: readonly string[];
  readonly loadout: RouteLoadout;
  readonly resourcePlacements: ResourcePlacements;
  /** A Practice mode start; absent is a full run. */
  readonly practiceStart?: RunStartPoint;
  /** The room the plan ends after; absent ends at the configured prefix. */
  readonly planEnd?: PlanEnd;
  /** What the player's recent runs force; absent is every flag off. */
  readonly previousRuns?: PreviousRuns;
  readonly draft: AuthoredDraftSpec;
  readonly biomes: readonly AuthoredBiomePlan[];
}

/** The persisted Draft settings; the loadout and route are read from the project. */
export interface AuthoredDraftSpec {
  readonly godKeys: readonly string[];
  /** Targeted story NPC by biome; a biome left out has no story target. */
  readonly storyNpcByBiome: Readonly<Record<string, string>>;
  readonly fieldNpcsByBiome: Readonly<Record<string, readonly string[]>>;
  /** Each giver's basket traits in its acquisition order; a Duo sits in its host god's list. */
  readonly basketByGiver: Readonly<Record<string, readonly string[]>>;
  /** Rack keepsake by the biome its rack follows; a missing entry keeps the held keepsake. */
  readonly rackKeepsakeByBiome: Readonly<Record<string, string>>;
  readonly seed: number;
  /** Favour mid-biome Shops, which have no combat; absent is off, so it is saved only when on. */
  readonly preferMidshops?: true;
  /** God boons planned per biome, by biome; a biome left out keeps its biome's default. */
  readonly godBoonsByBiome?: Readonly<Record<string, number>>;
  /** The most god boons from one god; absent is the default. */
  readonly perGodCap?: number;
  /** In Tartarus, always take the Clockwork Goal door; absent is off, so it is saved only when on. */
  readonly pursueTartarusGoal?: true;
  /** How early a windowed room is forced; absent is the softened ramp. */
  readonly roomForcing?: DraftRoomForcing;
  /** How readily a draft buys Shop items against its expected gold; absent is normal. */
  readonly spending?: DraftSpending;
  /** Further attempts per biome after its first success; absent is the default. */
  readonly retriesPerBiome?: number;
  /** Percent chance a room rolls a resource point; absent is the default. */
  readonly resourceRoomChance?: number;
  /** Filler kinds a draft favours, highest first; absent ranks none. */
  readonly fillerPriority?: readonly DraftFillerRank[];
}

/** A non-boon reward kind a draft can rank, each covering all its variants. */
export type DraftFillerKind = 'maxHealth' | 'maxMagick' | 'gold' | 'pom';

/** A ranked filler kind and the pickups per run it is wanted for; no amount ranks it all run. */
export interface DraftFillerRank {
  readonly kind: DraftFillerKind;
  readonly amount?: number;
}

/** How readily a draft buys Shop items: never, or against a stricter or looser gold bar. */
export type DraftSpending = 'none' | 'careful' | 'normal' | 'greedy';

/** When a draft forces a room inside its depth window: only at the deadline, on a softened ramp, or at the game's odds. */
export type DraftRoomForcing = 'deadline' | 'softened' | 'game';

export interface ProjectDocument {
  readonly schemaVersion: typeof PROJECT_DOCUMENT_SCHEMA_VERSION;
  readonly projectId: string;
  /** The plan's name: trimmed, non-blank and bounded (see project-name). */
  readonly name: string;
  readonly catalogVersion: string;
  readonly route: AuthoredRoutePlan;
}
