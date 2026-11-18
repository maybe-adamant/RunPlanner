import type {
  AcquisitionEntryAddress,
  AcquisitionSiteAddress,
  BatchRewardStoreAddress,
  OccurrenceAddress,
  SemanticAddress,
  SteadyGrowthOutcomeAddress,
  TranscendentEmbryoOutcomeAddress,
  TargetAddress,
} from '../../authored-project/addresses';
import type { ConcreteAcquisitionEvent, ResolvedRewardOffer } from '../../reward-kernel/model';
import type { SemanticFinding } from '../model';
import type { SelectedLevelResolutionAssessment, SelectedTraitOfferAssessment } from '../traits';
import type { RunStateAvailability, RunStateSnapshot } from './run-state';
import type { EncounterPhaseAddress } from '../../authored-project/addresses';
import type { TraitRarity } from '../../catalog-schema';
import type { NemesisRandomEventAddress } from '../../authored-project/addresses';
import type { PlannerTimelineFacts } from '../timeline-facts';
import type { StygianWellEffect } from '../commerce/stygian-well';
import type { PurchasePriceContextPublication } from '../commerce/gold/price-context';
import type { GoldEventPublication } from '../commerce/gold/gain-context';
import type { AuthoredKeepsakeEquipResults } from '../../authored-project/model';

/** Exact planner-owned realization of a Travel Deal Stygian Well refill. */
export interface WellRefillRealization {
  readonly owner: SemanticAddress;
  /** Stable inventory owner; it becomes the purchase owner only when bought. */
  readonly inventoryOwner: SemanticAddress;
  readonly sourceOwner: SemanticAddress;
  readonly generationKey: 'travelDealRefill';
  readonly offerKey: string;
  readonly effect: StygianWellEffect;
  readonly twistResultKey?: string;
}

/** Exact planner-owned Arcana/keepsake resolution at one reached Boss defeat seam. */
export interface BossArcanaOutcome {
  readonly owner: SemanticAddress;
  readonly effect: 'judgment' | 'crystalFigurine';
  readonly phaseKey: string;
  readonly arcanaKeys: readonly string[];
  readonly rarity: TraitRarity;
}

export interface FigLeafPhaseCandidateSupport {
  readonly origin: EncounterPhaseAddress;
  readonly supported: boolean;
  readonly selected: boolean;
  readonly remainingUses: number;
  readonly activatedThisBiome: boolean;
}

/** Exact reached-phase authoring capability captured by the reward fold. */
export interface GorgonPhaseCandidateSupport {
  readonly origin: EncounterPhaseAddress;
  readonly supported: boolean;
  /** Source level at the outcome and one resolved deterministic Athena rarity. */
  readonly rarityLevel?: import('../keepsakes/state').GorgonRarityLevel;
  readonly rarity?: TraitRarity;
  /** Sparse source override is lower precedence than a room override. */
  readonly boonRarityItemOverride?: import('../../catalog-schema').BoonRarityOverride;
  /** Gorgon rank II-IV ignores Yarn and other temporary rarity contributions. */
  readonly suppressTemporaryBoonRarity?: boolean;
}

export type NemesisRandomEventFamily =
  'freeItem' | 'goldTrade' | 'damageTrade' | 'traitTrade' | 'damageContest';

/** Why her lines of one family cannot be queued from the state she reads them in. */
export type NemesisRandomEventFamilyRefusal =
  | { readonly kind: 'heldTrait'; readonly traitKey: string }
  | { readonly kind: 'noSellableGodTrait' };

/**
 * One selected Nemesis random event: its families once its room is entered,
 * as she queues her event on spawn from the entry state, and its domains once
 * her interaction is reached.
 */
export interface NemesisRandomEventCandidateSupport {
  readonly origin: NemesisRandomEventAddress;
  readonly familyKeys: readonly NemesisRandomEventFamily[];
  /** Families the entry state cannot queue, each with its reason. */
  readonly unavailableFamilies: Readonly<
    Partial<Record<NemesisRandomEventFamily, NemesisRandomEventFamilyRefusal>>
  >;
  /** Declaration-owned closed controls; UI does not infer these policy values. */
  readonly goldTradeResponses: readonly ('accept' | 'decline')[];
  readonly damageTradeResponses: readonly ('accept' | 'decline')[];
  readonly traitTradeResponses: readonly ('accept' | 'decline')[];
  readonly damageContestResults: readonly ('success' | 'failure')[];
  readonly traitTradeRewardType: string;
  readonly damageContestFailureRewardType: string;
  /** The domains at her interaction's one reached state; absent until it is reached. */
  readonly assessment?: NemesisRandomEventAssessment;
}

export interface NemesisRandomEventAssessment {
  readonly freeItemRewardTypes: readonly string[];
  readonly goldTradeRewardTypes: readonly string[];
  readonly damageTradeRewardTypes: readonly string[];
  readonly damageContestSuccessRewardTypes: readonly string[];
  /** Common eligible traits take precedence; otherwise this is the eligible God-trait domain. */
  readonly traitTradeTraitKeys: readonly string[];
}

interface RewardEventBase {
  readonly rewardSequence: number;
  readonly historySequence: number;
  readonly origin: SemanticAddress;
}

/** Engine-owned provenance for one concrete acquisition recorded in the reward ledger. */
export interface ResolvedAcquisitionSource {
  readonly offer: ResolvedRewardOffer;
  readonly producerLifecycleKey: string;
  readonly resolvedStoreKey?: string;
  /** Present only when this acquisition is a generated child of an earlier source role. */
  readonly producer?: {
    readonly kind: 'seaStarDuplicate' | 'artificerReplacement' | 'echoLastReward';
    readonly sourceOwner: SemanticAddress;
    /** Exact action that reached the producer source, when one exists. */
    readonly sourceTimelineOwner?: SemanticAddress;
    readonly sourceRole: string;
  };
}

export type RewardEvent =
  | (RewardEventBase & {
      readonly kind: 'rewardOffered';
      readonly offer: ResolvedRewardOffer;
      readonly storeKey?: string;
    })
  | (RewardEventBase & {
      readonly kind: 'concreteAcquisition';
      readonly source: ResolvedAcquisitionSource;
      readonly acquisition: ConcreteAcquisitionEvent;
      /** Present when the acquisition was applied by a canonical settlement site. */
      readonly settlement?: {
        readonly site: AcquisitionSiteAddress;
        readonly entry: AcquisitionEntryAddress;
      };
      /** Exact Sea Star branch at this source, when the native chance is live. */
      readonly seaStarResult?: { readonly kind: 'proc' | 'noProc' };
      /** The nodes this acquisition's writable Path screen invested. */
      readonly investedHexNodeKeys?: readonly string[];
    })
  | (RewardEventBase & {
      /** Source was destroyed and a separate RunProgress replacement was generated. */
      readonly kind: 'artificerConversion';
      readonly source: ResolvedAcquisitionSource;
      readonly acquisition: ConcreteAcquisitionEvent;
      readonly replacement: ResolvedRewardOffer;
      readonly settlement?: {
        readonly site: AcquisitionSiteAddress;
        readonly entry: AcquisitionEntryAddress;
      };
    })
  | (RewardEventBase & {
      /** Evidence of a Time Piece choice; intentionally no Gold acquisition exists. */
      readonly kind: 'conversionToGold';
      readonly source: ResolvedAcquisitionSource;
      readonly acquisition: ConcreteAcquisitionEvent;
      readonly settlement?: {
        readonly site: AcquisitionSiteAddress;
        readonly entry: AcquisitionEntryAddress;
      };
    })
  | (RewardEventBase & {
      /** Forfeit replaced this reward as it spawned; its Onion settles at the pickup. */
      readonly kind: 'rewardForfeited';
      readonly rewardType: 'Boon' | 'HermesUpgrade';
      readonly replacementRewardType: 'RoomRewardConsolationPrize';
    })
  | (RewardEventBase & {
      readonly kind: 'shopInventorySupported';
      readonly profileKey: string;
      /** Declared profile slot keys, in native flattened group order. */
      readonly slotKeys: readonly string[];
      /** Declared slot order; null where the slot's group validly emitted nothing. */
      readonly optionKeys: readonly (string | null)[];
      /** Native StoreData group for each declared slot. */
      readonly slotGroupIndexes: readonly number[];
    });

export interface RewardStoreCandidateSupport {
  readonly origin: BatchRewardStoreAddress;
  readonly historySequence: number;
  readonly enteredStoreCount: number;
  readonly enteredMetaStoreCount: number;
  readonly currentMetaRatio: number | null;
  readonly metaSelectionValue: number;
  readonly supportStoreKeys: readonly string[];
}

export interface RewardStoreSupportEntry extends RewardStoreCandidateSupport {
  readonly authoredStoreKey: string;
  readonly selectedPossible: boolean;
}

export interface RewardBranch {
  readonly state: import('../state/model').SimulationState;
  readonly events: readonly RewardEvent[];
  readonly processedThroughHistorySequence: number;
}

export interface TargetRewardHistoryCheckpoint {
  readonly origin: TargetAddress;
  readonly historySequence: number;
  /** The exact reached state at this generation contact. */
  readonly state: import('../state/model').SimulationState;
}

interface RewardSimulationBase {
  readonly biomeKey: string;
  readonly validity: 'invalid' | 'valid';
  /** The one reached state the walk ended on; none when a block stopped it. */
  readonly frontier: RewardBranch | undefined;
  readonly findings: readonly SemanticFinding[];
  /**
   * Rewards whose latest preview, before they spawned, showed Forfeit would
   * take them (the door's or wheel's Onion); absent when none did.
   */
  readonly forfeitPeeks?: readonly import('./biome/offer-lifecycle/spawned-trait-offers').ForfeitPeek[];
}

/** A start inside its biome, at its Preboss or completion Boss. */
export type MidBiomeStartPoint = 'preboss' | 'boss';

/**
 * The exact state a room's preparation received: after its predecessor's
 * departure and before its own preparation and entry effects. It already
 * includes the room's own creation (its incoming offer and bag effects). A raw
 * state, never a Run State checkpoint.
 */
export interface RoomStartStateCapture {
  readonly owner: import('../../authored-project/addresses').OccurrenceAddress;
  readonly gameName: string;
  readonly state: import('../state/model').SimulationState;
}

/** Canonical Run State when the Hub is left after `precedingVisitCount` completed visits. */
export interface HubDepartureRunState {
  readonly hub: import('../../authored-project/addresses').HubDecisionAddress;
  readonly precedingVisitCount: number;
  /** Immediately before the Hub departure, after any fountain use in that interval. */
  readonly departure: RunStateSnapshot;
}

/**
 * One reached phantom exit as the simulation settled it: the placeholder room
 * (pinned or first eligible) and the offer the reached state drew for it.
 * Execution publication and the editor's effective value read this product;
 * neither settles the draw again.
 */
export interface PhantomExitSettlement {
  readonly owner: import('../../authored-project/addresses').PhantomExitAddress;
  readonly historySequence: number;
  readonly placeholderRoomGameName: string;
  readonly placeholderPinned: boolean;
  /** Every declared placeholder in settlement order, with why one is turned away here. */
  readonly placeholderCandidates: readonly import('../generation/phantom-exit').PhantomPlaceholderCandidate[];
  /** The placeholder's own store; absent when its fixed or Shop reward draws nothing. */
  readonly storeKey?: string;
  readonly rewardPinned: boolean;
  /** The offer the reached state drew; absent when nothing is drawn. */
  readonly offer?: import('../../reward-kernel').ResolvedRewardOffer;
}

/**
 * One reached door, cage, wheel or Hub board reroll. Each costs one reroll from
 * the run's pool; the pool remainder is the reached state's.
 */
export interface RerollSettlement {
  readonly owner:
    | import('../../authored-project/addresses').RoomActionAddress
    | import('../../authored-project/addresses').HubRerollAddress;
  /** The reward owner it redraws. */
  readonly target: import('../../authored-project/rerolls').RerolledRewardOwner;
  readonly historySequence: number;
  readonly reward: import('../../reward-kernel').ResolvedRewardOffer;
  /** The run's pool remainder before this reroll. */
  readonly poolRemainingBefore: number;
  /** The run's pool remainder after this reroll, absent when the reroll did not settle. */
  readonly poolRemainingAfter?: number;
}

/** The run's reroll pool after one history event, at the reached state. */
export interface RerollPoolPoint {
  readonly historySequence: number;
  readonly remaining: number;
}

/** One target a press appended to a surface may name. */
export interface RerollSurfaceTarget {
  readonly target: import('../../authored-project/rerolls').RerollPressTarget;
  readonly owner: import('../../authored-project/rerolls').RerolledRewardOwner;
  /** Its reward when its doors were assigned: the first draw, or a restored Hub stay's persisted offer. */
  readonly assigned: import('../../reward-kernel').ResolvedRewardOffer;
  /** Its current reward at the append point; a press that did not settle changed nothing. */
  readonly current: import('../../reward-kernel').ResolvedRewardOffer;
  /** Why a press of it is refused; absent when it can be rerolled. */
  readonly unavailable?: 'notRerollable' | 'slotEntered';
}

/**
 * A reached reroll surface at its append point, after every press authored
 * on it: a room's doors once they unlock, a ship wheel's offers before its
 * use, or one Hub stay's board.
 */
export interface RerollSurfaceSettlement {
  readonly surface: import('../../authored-project/rerolls').RerollSurface;
  /** The history event a press appended to the surface would follow. */
  readonly historySequence: number;
  /** Whether a held card enabled door rerolls when its targets were assigned. */
  readonly enabled: boolean;
  /** The run's pool when the surface opened, at the reached state. */
  readonly poolRemainingAtStart: number;
  /** The run's pool at the append point, at the reached state. */
  readonly poolRemaining: number;
  readonly targets: readonly RerollSurfaceTarget[];
}

export interface BiomeRewardSimulation extends RewardSimulationBase {
  readonly generatedPickupPlacements?: readonly import('./acquisition/contracts').GeneratedPickupPlacement[];
  /** Reward transitions publish only exact owner relations; room actions publish structural facts. */
  readonly timelineFacts: PlannerTimelineFacts;
  /** Exact one-shot Gift Gift Gift volatile result reached at this biome start. */
  readonly volatileEchoKeepsakeReplay?: {
    readonly capturedKeepsakeKey: string;
    readonly result:
      | {
          readonly kind: 'experimentalHammer';
          readonly value: NonNullable<AuthoredKeepsakeEquipResults['experimentalHammer']>;
        }
      | {
          readonly kind: 'transcendentEmbryo';
          readonly value: NonNullable<AuthoredKeepsakeEquipResults['transcendentEmbryo']>;
        };
  };
  /** Deferred Stygian Well Travel Deal refill payloads, separate from authored purchases. */
  readonly wellRefillRealizations: readonly WellRefillRealization[];
  /**
   * Each reached purchase's price facts in settlement order. Guidance input
   * only: it never feeds chronology, branch equivalence or findings.
   */
  readonly purchasePriceContexts: readonly PurchasePriceContextPublication[];
  /** Each reached gold contact and door opening in walk order; guidance input only, like prices. */
  readonly goldEvents: readonly GoldEventPublication[];
  /** Exact automatic Boss resolutions; empty Figurine keys mean consumption without activation. */
  readonly bossArcanaOutcomes: readonly BossArcanaOutcome[];
  /** Reached phantom exits in chronological order. */
  readonly phantomExits: readonly PhantomExitSettlement[];
  /** Each entered room's settled flip and entry, in entry order. */
  readonly roomLayouts: readonly import('../room-layout/settlement').RoomLayoutSettlement[];
  /** Reached door, cage, wheel and Hub board rerolls in chronological order. */
  readonly rerolls: readonly RerollSettlement[];
  /** The run's reroll pool after each walked event where it changed. */
  readonly rerollPool: readonly RerollPoolPoint[];
  /** Every reached reroll surface at its append point. */
  readonly rerollSurfaces: readonly RerollSurfaceSettlement[];
  readonly storeSupport: readonly RewardStoreSupportEntry[];
  readonly targetHistory: readonly TargetRewardHistoryCheckpoint[];
  readonly runStateSnapshots: readonly RunStateSnapshot[];
  readonly runStateAvailability: readonly RunStateAvailability[];
  /** Every reached Hub departure in order; execution-only, never a Run State launcher. */
  readonly hubDepartures: readonly HubDepartureRunState[];
  /** The reached Preboss's and completion Boss's start states, the mid-run start installations' sources. */
  readonly midBiomeStartStates?: Readonly<
    Partial<Record<MidBiomeStartPoint, RoomStartStateCapture>>
  >;
  /**
   * Each reached observed switch's encounter as native generates it at its
   * room's entry, with the entry's vow ranks; absent when the biome has none.
   */
  readonly challengeSwitchEncounters?: readonly {
    readonly origin: OccurrenceAddress;
    readonly encounterKey: string;
    readonly customization?: import('../encounters/model').ResolvedEncounterPhase['customization'];
    readonly generatedCustomization?: import('../encounters/model').ResolvedEncounterPhase['generatedCustomization'];
  }[];
  /**
   * Each reached locked door's press and its fight as `AttemptUseDoor`
   * generates it there; absent when the biome presses none.
   */
  readonly unlockExitEncounters?: readonly {
    readonly origin: OccurrenceAddress;
    readonly exitKey: string;
    readonly encounterKey: string;
    readonly customization?: import('../encounters/model').ResolvedEncounterPhase['customization'];
    readonly generatedCustomization?: import('../encounters/model').ResolvedEncounterPhase['generatedCustomization'];
  }[];
  /** Exact room-entry Pool generation assessments, before any sale action, then its refresh's and each reroll's. */
  readonly purgingPoolAssessments: readonly {
    readonly origin: import('../../authored-project/addresses').OccurrenceAddress;
    readonly assessment: import('../commerce/purging-pool').PurgingPoolAssessment;
    readonly refresh?: import('../commerce/purging-pool').PurgingPoolAssessment;
    readonly rolls?: Readonly<
      Record<
        string,
        {
          readonly offeredSlotKeys: readonly import('../../authored-project/model').PurgingPoolSlotKey[];
        }
      >
    >;
  }[];
  /** Exact room-entry Shrine placement and inventory assessments. */
  readonly hermesShrineAssessments: readonly {
    readonly origin: import('../../authored-project/addresses').OccurrenceAddress;
    readonly assessment: import('../commerce/hermes-shrine').HermesShrineCandidateContext;
  }[];
  /** Exact room-entry Well placement and inventory assessment, then each purchase's and reroll's. */
  readonly stygianWellAssessments: readonly {
    readonly origin: import('../../authored-project/addresses').OccurrenceAddress;
    readonly entry: import('../commerce/stygian-well').StygianWellEntryCandidateContext;
    readonly actions: readonly import('../commerce/stygian-well').StygianWellActionCandidateContext[];
  }[];
  /** Open Shrine delivery obligations at the biome's end; no pending object is persisted. */
  readonly hermesShrineDeliveries: readonly import('../commerce/hermes-shrine').DerivedHermesShrineDelivery[];
  readonly selectedTraitOffers: readonly SelectedTraitOfferAssessment[];
  readonly selectedLevelResolutions: readonly SelectedLevelResolutionAssessment[];
  readonly figLeafPhaseCandidates: readonly FigLeafPhaseCandidateSupport[];
  readonly gorgonPhaseCandidates: readonly GorgonPhaseCandidateSupport[];
  readonly nemesisRandomEventCandidates: readonly NemesisRandomEventCandidateSupport[];
  /** Exact reached automatic Steady Growth checkpoints, each at its landing. */
  readonly steadyGrowthOutcomes: readonly {
    readonly address: SteadyGrowthOutcomeAddress;
    /** The occurrence whose encounter end this cycle lands at. */
    readonly owner: OccurrenceAddress;
    /** The trait offer that gave this Steady Growth. */
    readonly source: import('../../authored-project/addresses').TraitOfferAddress;
    readonly sourceTraitKey: string;
    readonly phaseKey: string;
    /** The source's interval this landing settles, counted from 1; derived, never authored. */
    readonly cycle: number;
    /** The landing room's authored target for this source. */
    readonly targetTraitKey?: string;
    readonly requiredInterval: number;
    readonly progressBefore: number;
    /** The target's rarity before and after this cycle settled; absent when it blocked or had no target. */
    readonly rarityBefore?: import('../../catalog-schema').TraitRarity;
    readonly rarityAfter?: import('../../catalog-schema').TraitRarity;
  }[];
  /**
   * Each timed outcome a room held for a source the walk carried that did not
   * land there, in walk order; edit settlement removes them. Absent when none.
   */
  readonly unlandedTimedOutcomes?: readonly (
    SteadyGrowthOutcomeAddress | TranscendentEmbryoOutcomeAddress
  )[];
  /** Exact reached automatic Transcendent Embryo checkpoints, each at its landing. */
  readonly transcendentEmbryoOutcomes: readonly {
    readonly address: TranscendentEmbryoOutcomeAddress;
    /** The occurrence whose encounter end this cycle lands at. */
    readonly owner: OccurrenceAddress;
    /** The selection that installed this Embryo. */
    readonly source:
      | import('../../authored-project/addresses').KeepsakeSelectionAddress
      | import('../../authored-project/addresses').EchoKeepsakeReplayAddress;
    readonly sourceBlessingKey: string;
    readonly phaseKey: string;
    /** The Embryo's interval this landing settles, counted from 1; derived, never authored. */
    readonly cycle: number;
    /** The landing room's authored blessing for this Embryo's source. */
    readonly value?: import('../../authored-project/traits/state').AuthoredTranscendentEmbryoOutcome;
    readonly transformationRarity: import('../../catalog-schema').InRunTraitRarity;
    readonly progressBefore: number;
  }[];
  /**
   * Each reached fountain use that settled with an authored Phial target, with
   * that target's rarity before and after it (equal when nothing promoted).
   */
  readonly fountainRarityOutcomes: readonly {
    readonly address: import('../../authored-project/addresses').FountainRarityOutcomeAddress;
    readonly targetTraitKey: string;
    readonly rarityBefore: import('../../catalog-schema').TraitRarity;
    readonly rarityAfter: import('../../catalog-schema').TraitRarity;
  }[];
  readonly derivedAcquisitionEntries: readonly {
    readonly address: import('../../authored-project/addresses').AcquisitionEntryAddress;
    readonly kind: import('./acquisition/contracts').DerivedAcquisitionEntryFrontier['kind'];
    readonly sourceOfferKey?: string;
    readonly slotIndex?: number;
    readonly rewardTypes?: readonly string[];
    readonly fixedReward?: import('../../authored-project/model').AuthoredRewardState;
    readonly retainedSourceMismatch?: boolean;
    readonly eligibleSourceOfferKeys?: readonly string[];
  }[];
}

export type RewardSimulation = BiomeRewardSimulation;

/** The encounter end where a source's cycle lands; derived, never authored. */
export interface AutomaticOutcomeLanding {
  readonly owner: OccurrenceAddress;
  readonly phaseKey: string;
}
