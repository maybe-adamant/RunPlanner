import type { ProjectEvaluationAssembly } from '../simulation/evaluation/evaluation-products';
import type { Catalog } from '../catalog-schema';
import type { RunModifiers } from '../authored-project/run-modifiers';
import type { StartInstallationUnavailableReason } from '../simulation/start-installation/model';
import type { ResourceExecutionPolicy, ResourcePointDisposition } from '../simulation/resources';
import type { TraitElement, TraitRarity } from '../catalog-schema';
import type {
  PendingKeepsakeEffects,
  RoomExitConformanceFactKind,
} from '../simulation/rewards/run-state-conformance';

/** The single room-session execution artifact supported by the app compiler. */
export const EXECUTION_PLAN_FORMAT = 'run-planner-execution' as const;
export const EXECUTION_CATALOG_VERSION = '0.55.0-anvil-of-fates' as const;
export type ExecutionBiomeKey = 'F' | 'G' | 'H' | 'I' | 'N' | 'O' | 'P' | 'Q';

export type ExecutionRunStateCount =
  | { readonly kind: 'exact'; readonly count: number }
  | { readonly kind: 'range'; readonly min: number; readonly max: number };

export type ExecutionTraitSlot = 'Melee' | 'Secondary' | 'Ranged' | 'Rush' | 'Mana' | 'Spell';
export type ExecutionTraitOptionKey = 'option1' | 'option2' | 'option3';
/** A Well roll's slot, the roll named `initial` or by its reroll id, or the Travel Deal refill. */
export type ExecutionWellGenerationKey =
  `${string}:${'healing' | 'secondLeft' | 'secondRight'}` | 'travelDealRefill';
export type ExecutionHermesShrineGenerationKey =
  'initial:first' | 'initial:secondLeft' | 'initial:secondRight' | 'travelDealRefill';
/** One authored Well item at its generation. */
export interface ExecutionWellOffer {
  readonly generationKey: Exclude<ExecutionWellGenerationKey, 'travelDealRefill'>;
  readonly offerKey: string;
  /** A bought Fateful Twist's result. */
  readonly twistResultKey?: string;
}
/** Closed normalized effects that can be resolved from one Well offer. */
export type ExecutionWellEffect =
  | 'neutral'
  | 'spark'
  | 'yarn'
  | 'hymn'
  | 'discount'
  | 'emptySlot'
  | 'extended'
  | 'twist'
  | 'lastStand';
/** Closed lifecycle windows copied from the engine's Room Action authority. */
export type ExecutionLifecycleWindow =
  | { readonly kind: 'standard'; readonly phase: 'beforeCombat' | 'afterCombat' }
  | { readonly kind: 'bossDefeated'; readonly phaseKey: string }
  | { readonly kind: 'encounterEnd'; readonly phaseKey: string }
  | { readonly kind: 'shipPreCombat'; readonly wheelKey: string }
  | { readonly kind: 'shipPostCombat'; readonly wheelKey: string }
  | { readonly kind: 'postOutgoing' };

type ExecutionPendingKeepsakeEffects = Omit<PendingKeepsakeEffects, 'gorgon'> & {
  readonly gorgon:
    | { readonly status: 'pending'; readonly rarity: TraitRarity }
    | { readonly status: 'consumed' | 'expired' }
    | null;
};

/** Diagnostic evidence only. It is never a lifecycle or transaction cursor. */
export interface ExecutionRunStateDiagnostic {
  readonly owner: string;
  readonly checkpoint: 'roomEntered' | 'beforeRoomExit';
  readonly counters: {
    readonly biomeDepthCache: number;
    /** Absent while native BiomeEncounterDepth is unset. */
    readonly biomeEncounterDepth?: number;
    readonly routeEncounterDepth: number;
    readonly roomHistoryOrdinal: number;
  };
  readonly bags: readonly {
    readonly storeKey: string;
    readonly remaining: ExecutionRunStateCount;
  }[];
  readonly godPool: {
    readonly acquiredSourceKeys: readonly string[];
    readonly effectiveSourceKeys: readonly string[];
    readonly capNarrowed: boolean;
  };
  readonly traits: {
    readonly equipped: readonly {
      readonly traitKey: string;
      readonly rarity?: string;
      readonly level?: number;
      readonly hammerRank?: 'RankI' | 'RankII';
    }[];
    readonly slots: readonly { readonly slot: ExecutionTraitSlot; readonly traitKey?: string }[];
    readonly elements: Readonly<Record<TraitElement, number>>;
    readonly godRarityCounts: Readonly<Record<string, number>>;
    readonly upgradableCount: number;
    readonly bannedTraitKeys: readonly string[];
  };
  readonly arcana: {
    readonly active: readonly {
      readonly key: string;
      readonly origin: 'manual' | 'automatic' | 'temporary';
      readonly rarity: 'Common' | 'Rare' | 'Epic' | 'Heroic';
      /** False while Barren holds this equipped card's trait unequipped. */
      readonly held: boolean;
    }[];
  };
  readonly vows: {
    readonly configuredRanks: Readonly<Record<string, number>>;
    readonly effectiveRanks: Readonly<Record<string, number>>;
    readonly disabledKeys: readonly string[];
  };
  readonly forfeit: 'inactive' | 'available' | 'consumed';
  readonly chaos: {
    readonly active: readonly {
      readonly curseKey: string;
      readonly blessingKey: string;
      readonly rarity: string;
      readonly clock: 'encounters' | 'locations' | 'godBoonScreens';
      readonly remaining: number;
      readonly curseValues: Readonly<Record<string, number>>;
      readonly blessingValues: Readonly<Record<string, number>>;
    }[];
    readonly matured: readonly {
      readonly blessingKey: string;
      readonly rarity: string;
      readonly blessingValues: Readonly<Record<string, number>>;
    }[];
  };
  readonly keepsakes: {
    /** Omitted when no keepsake is equipped. */
    readonly currentKey?: string;
    readonly usedKeys: readonly string[];
    readonly blockedKeys: readonly string[];
    readonly fatedStatus: 'Unknown' | 'Fated' | 'Unfated';
    /** Every held keepsake trait with its rank, slot and charge counters. */
    readonly held: readonly Omit<
      ExecutionStartKeepsakeTrait,
      'escalatingKeepsakeValue' | 'currentKeepsakeDamageBonus' | 'currentArmor'
    >[];
  };
  readonly equipment: {
    /** Omitted for an aspectless run. */
    readonly aspect?: { readonly key: string; readonly rarity: 'Legendary' | 'Perfect' };
    readonly familiar?: { readonly name: string; readonly stackMultiplier: number };
  };
  readonly rewardPriorities: readonly string[];
  readonly hexProgress: {
    readonly spellTraitKey?: string;
    readonly layoutKey?: string;
    readonly talentKeys: readonly string[];
    readonly closed: boolean;
    readonly bankedPathPoints: number;
    readonly investedPathPoints: number;
    readonly olympianTalentInvested: boolean;
  };
  readonly hexNodes: {
    /** The held tree's realised talents, empty before a Hex is held. */
    readonly nodes: ExecutionHexTreeNodes;
    /** Invested node keys (`depth:slot`) in investment order. */
    readonly investedNodes: readonly string[];
  };
  /**
   * Native `RewardStores` exact across every planned branch, as remaining counts
   * aligned with `RewardStoreData[name]`, untouched ones at initial counts; a
   * store that differs by branch is omitted.
   */
  readonly rewardStores: readonly {
    readonly name: string;
    readonly remainingEntryCounts: readonly number[];
  }[];
  /** `remainingCount` is omitted while Barren holds The Artificer unequipped. */
  readonly artificer: { readonly usedCount: number; readonly remainingCount?: number } | null;
  readonly retainedEffects: {
    readonly echoShopDuplicateStatus: 'pending' | 'consumed' | null;
    readonly keepsakes: ExecutionPendingKeepsakeEffects;
    readonly steadyGrowth: readonly {
      readonly traitKey: string;
      readonly progress: number;
      readonly interval: number;
    }[];
    readonly hermesShrineDeliveries: readonly {
      readonly sourceKey: string;
      readonly sourceOccurrenceId: string;
      readonly generationKey: string;
      readonly rewardType: string;
      readonly remainingUses: number;
      readonly rushed: boolean;
      readonly dueOccurrenceId?: string;
      readonly dueSequence?: number;
    }[];
    readonly stygianWell: {
      readonly sparkUses: number;
      readonly yarnUses: number;
      readonly hymnUses: number;
      readonly discountUses: readonly number[];
      readonly emptySlotUses: readonly number[];
      readonly extendedUses: number;
    };
  };
}

export type ExecutionRoomExitConformanceFactKind = RoomExitConformanceFactKind;

export interface ExecutionRoomExitConformance {
  /**
   * Each kind selects the corresponding expected value from the occurrence's
   * beforeRoomExit Run State frame. Values are not duplicated on the wire.
   */
  readonly facts: readonly ExecutionRoomExitConformanceFact[];
}

export type ExecutionRoomExitConformanceFact =
  | {
      readonly kind: Exclude<
        ExecutionRoomExitConformanceFactKind,
        'traitInventory' | 'rewardStores'
      >;
    }
  | {
      readonly kind: 'traitInventory';
      /** Traits the planner asserts are not held at room exit, beyond the frames. */
      readonly absentTraitKeys?: readonly string[];
    };

/** A required reward's resource drop: native consumable, profile resource and amount. */
export interface ExecutionRequiredRewardDrop {
  readonly consumableKey: string;
  readonly resourceKey: string;
  readonly amount: number;
}

export interface ExecutionReward {
  readonly rewardType: string;
  readonly producerLifecycleKey: string;
  readonly resolvedStoreKey?: string;
  readonly source?: string;
  readonly spurnedSource?: string;
  readonly acquisitionEnabled?: boolean;
}

/**
 * A phantom exit as the simulation settled it: the placeholder room
 * `ChooseNextRoomData` must return for the return door, and the reward its
 * store draw must yield, absent when the placeholder draws nothing.
 */
export interface ExecutionPhantomExit {
  readonly placeholderRoomGameName: string;
  readonly reward?: {
    readonly rewardType: string;
    readonly storeKey: string;
    /** The drawn god, for a reward that carries one. */
    readonly source?: string;
    readonly spurnedSource?: string;
  };
}

/**
 * What one reroll press redraws: a door of this room, one cage of a door into a
 * Fields room (the one-based `CageRewards` index the game would pick at
 * random), or one offer of this room's ship wheel.
 */
export type ExecutionRerollTarget =
  | { readonly kind: 'door'; readonly exitKey: string }
  | { readonly kind: 'cage'; readonly exitKey: string; readonly cageIndex: number }
  | { readonly kind: 'wheelOffer'; readonly wheelKey: string; readonly offerKey: string };

/** One reroll press: its target and the reward the native redraw must yield. */
export interface ExecutionReroll {
  /** Stable opaque reroll identity; never a position. */
  readonly owner: string;
  readonly target: ExecutionRerollTarget;
  readonly reward: ExecutionReward;
}

/**
 * An entered room's flip and entry; the entry is absent only for a room
 * without entry points. `derived` names the values the arrival door decides,
 * which the runtime checks instead of steering.
 */
export interface ExecutionRoomLayout {
  readonly flipped: boolean;
  readonly entry?: {
    readonly startPointId: number;
    readonly endPointId: number;
  };
  readonly derived?: readonly ('flipped' | 'entry')[];
}

/**
 * Inputs consumed by native Mourning Fields setup: the point of each active
 * cage and optional reward, and of a planned Nemesis.
 */
export interface ExecutionFieldsLayout {
  readonly cagePoints: readonly {
    readonly slotKey: string;
    readonly pointId: number;
  }[];
  readonly optionalRewards: readonly {
    readonly slotKey: string;
    readonly pointId: number;
    readonly reward: ExecutionReward;
  }[];
  readonly nemesisPointId?: number;
}

/** Exact native result of the authored Anvil of Fates purchase. */
export interface ExecutionAnvilResult {
  readonly kind: 'anvilOfFates';
  readonly removedTraitKey: string | null;
  readonly addedTraitKeys: readonly [string, string];
}

/**
 * The planner's one source-independent Travel Deal replacement product.
 *
 * The replacement has different native coordinates for each carrier, so the
 * union preserves those coordinates instead of flattening them into a
 * source-specific pseudo-purchase.  `ExecutionTimelineTransaction.owner` is
 * the single refill-realization owner; `source` and `replacement` describe
 * only the native position/generation and expected replacement payload.
 */
export type ExecutionTravelDealRefill =
  | {
      readonly carrier: 'worldShop';
      readonly source: {
        readonly owner: string;
        readonly offerKey: string;
      };
      readonly replacement: {
        /** Zero-based native `StoreOptions` position of the replaced item. */
        readonly slotIndex: number;
        readonly groupIndex: number;
        readonly optionKey: string;
        readonly reward: ExecutionReward;
      };
    }
  | {
      readonly carrier: 'stygianWell';
      readonly source: {
        readonly owner: string;
        readonly generationKey: Exclude<ExecutionWellGenerationKey, 'travelDealRefill'>;
      };
      readonly replacement: {
        readonly generationKey: 'travelDealRefill';
        readonly offerKey: string;
        readonly effect: ExecutionWellEffect;
        readonly twistResultKey?: string;
      };
    }
  | {
      readonly carrier: 'hermesShrine';
      readonly source: {
        readonly generationKey: Exclude<ExecutionHermesShrineGenerationKey, 'travelDealRefill'>;
        readonly slotIndex: 1 | 2 | 3;
      };
      readonly replacement: {
        readonly generationKey: 'travelDealRefill';
        readonly slotIndex: 1 | 2 | 3;
        readonly optionKey: string;
        readonly rewardType: string;
        /** Native `RoomDelay` rolled with the item; a rush ignores it. */
        readonly roomDelay: 2 | 3 | 4 | 5 | 6 | 7 | 8;
        readonly deliverySourceKey?: string;
        readonly purchase?: {
          readonly rushed: boolean;
        };
      };
    };

/** The one free pedestal item spawned by an Infernal Contract. */
export interface ExecutionInfernalContract {
  readonly sourceOwner: string;
  readonly rewardType: string;
}

/** The exact direct grants produced inside All Together's native acquisition. */
export interface ExecutionAllTogetherResult {
  readonly earth: string | null;
  readonly fire: string | null;
  readonly air: string | null;
  readonly water: string | null;
}

/** The exact native result of a selected Circe trait. */
export type ExecutionCirceResolution =
  | { readonly kind: 'activateArcana'; readonly arcanaKeys: readonly string[] }
  | { readonly kind: 'promoteArcana'; readonly arcanaKeys: readonly string[] }
  | { readonly kind: 'disableFear'; readonly vowKeys: readonly string[] };

/** Concave Stone's one native post-selection roll and optional residual row. */
export type ExecutionConcaveStoneResult =
  | { readonly kind: 'noProc' }
  | { readonly kind: 'proc'; readonly optionKey: ExecutionTraitOptionKey };

/** The realised talent on every non-Olympian node (`depth:slot`) of the native tree. */
export type ExecutionHexTreeNodes = Readonly<Record<string, string>>;

/** Frozen generated composition of the selected Spell's native talent tree. */
export interface ExecutionHexTree {
  readonly layoutKey: string;
  readonly nodes: ExecutionHexTreeNodes;
  readonly godSent?: {
    readonly olympianTalentKey: string;
    readonly lineageTalentKey: string;
  };
}

/**
 * Order-sensitive state the planner expects a trait screen to read when it
 * opens, each field present only on screens that read it.
 */
export interface ExecutionTraitScreenExpectation {
  /** Remaining `Uses` of the `ForceSwaps` (Sacrificial Hymn) trait. */
  readonly hymnUses?: number;
  /** Total `RemainingUses` of Yarn (`TemporaryBoonRarityTrait`, `RarityBonus`). */
  readonly yarnUses?: number;
  /** Closing the screen spends one Hymn use (loot `UseSwapTrait`). */
  readonly consumesHymn?: boolean;
  /** Closing the screen spends one Yarn use (loot `RarityBoosted`). */
  readonly consumesYarn?: boolean;
  /** Closing the screen spends one Ordinary (`ChaosCommonCurse`) use. */
  readonly consumesOrdinary?: boolean;
  /** Concave Stone `DoubleBoonChance` trait `Uses` and whether this loot can proc it. */
  readonly concaveStone?: { readonly uses: number; readonly giverProcs: boolean };
  /** `RarityUpgradeData.Uses` of the rarify source this menu reads. */
  readonly rarifyUses?: number;
  /** Echo last-run menu: `ElementalRarityUpgradeBoon` is `Activated`. */
  readonly rarityFloor?: boolean;
}

/** Echo's exact native Boon Boon Boon menu beneath one selected outer row. */
export interface ExecutionEchoLastRunBoonOffer {
  readonly options: readonly {
    readonly giver: string;
    readonly key: string;
    readonly rarity: string;
    /** Exact native provider recorded by SelectEchoBoon, when declaration-owned. */
    readonly lootHistorySource?: string;
    readonly targetTraitKey?: string;
    readonly naturalSelectionTargets?: readonly string[];
    readonly allTogetherResult?: ExecutionAllTogetherResult;
  }[];
  readonly selected: ExecutionTraitOptionKey;
  readonly expectation?: ExecutionTraitScreenExpectation;
}

export type ExecutionTraitOffer =
  | {
      readonly kind: 'fallbackGold';
      readonly giver: string;
      readonly expectation?: ExecutionTraitScreenExpectation;
      /** Screens installed on each native reroll before this Gold screen, oldest first. */
      readonly rerolledScreens?: readonly ExecutionRerolledTraitScreen[];
    }
  | {
      readonly kind: 'traits';
      readonly giver: string;
      readonly options: readonly {
        readonly key: string;
        /** Native row rarity before Calling Card/provider rarification. */
        readonly baseRarity?: string;
        readonly rarity?: string;
        readonly effectiveLevel?: number;
        /** Complete declaration-owned direct grant result for a selected All Together option. */
        readonly allTogetherResult?: ExecutionAllTogetherResult;
        /** Ordered successful increments produced inside Natural Selection's native distribution. */
        readonly naturalSelectionTargets?: readonly string[];
        /** Exact equipped target selected by this trait's native acquisition effect. */
        readonly targetTraitKey?: string;
        /** Frozen Concave Stone disposition owned by this selected source option. */
        readonly concaveStoneResult?: ExecutionConcaveStoneResult;
        /** Exact Arcana/Fear mutation selected by a Circe trait. */
        readonly circeResolution?: ExecutionCirceResolution;
        /** Exact Rank-I Hammer selected by Icarus's native Latest Model mutation. */
        readonly icarusHammerTargets?: readonly string[];
        /** Exact greatest-level target selected by Echo's native Pom effect. */
        readonly echoPomTarget?: string | null;
        /** Exact mixed-provider rows opened by Echo's native Boon replay. */
        readonly echoLastRunBoon?: ExecutionEchoLastRunBoonOffer;
        readonly replacement?: {
          readonly slot: string;
          readonly replacedTraitKey: string;
          readonly oldRarity: string;
          readonly newTraitKey: string;
          readonly requiredRarity: string;
          readonly levelBonus?: number;
        };
      }[];
      readonly selected: ExecutionTraitOptionKey;
      readonly rejected?: ExecutionTraitOptionKey;
      /** Present only for a selected ordinary SpellDrop offer. */
      readonly hexTree?: ExecutionHexTree;
      readonly expectation?: ExecutionTraitScreenExpectation;
      /** Screens installed on each native reroll before these final rows, oldest first. */
      readonly rerolledScreens?: readonly ExecutionRerolledTraitScreen[];
    }
  | {
      readonly kind: 'chaos';
      readonly giver: 'Chaos';
      readonly curseOptions: readonly {
        readonly curseKey: string;
        readonly requirementCount: number;
      }[];
      readonly selected: ExecutionTraitOptionKey;
      readonly selectedCurseValues: Readonly<Record<string, number>>;
      readonly blessingKey: string;
      readonly rarity: string;
      readonly blessingValues: Readonly<Record<string, number>>;
      /** Curse screens installed on each native reroll before these final rows, oldest first. */
      readonly rerolledScreens?: readonly ExecutionRerolledChaosScreen[];
    };

/**
 * A trait screen the game shows and then rerolls: the first is installed when
 * the screen opens, the k-th later one on the k-th native reroll; no pick.
 */
export interface ExecutionRerolledTraitScreen {
  readonly options: readonly {
    readonly key: string;
    /** Native row rarity before this screen's Rarify clicks; absent when none raised it. */
    readonly baseRarity?: string;
    readonly rarity?: string;
    /** The row's installed level (Persephone, Jeweled Pom), as on a final row. */
    readonly effectiveLevel?: number;
    /** An exchange row: the boon it replaces, as on a final row. */
    readonly replacement?: NonNullable<
      Extract<ExecutionTraitOffer, { readonly kind: 'traits' }>['options'][number]['replacement']
    >;
  }[];
  readonly rejected?: ExecutionTraitOptionKey;
}

/** A Chaos screen the game shows and then rerolls; its blessings stay native. */
export interface ExecutionRerolledChaosScreen {
  readonly curseOptions: readonly {
    readonly curseKey: string;
    readonly requirementCount: number;
  }[];
}

/** A Pom level screen the game shows and then rerolls. */
export interface ExecutionRerolledLevelScreen {
  readonly offeredTargets: readonly string[];
}

export interface ExecutionLevelResolution {
  readonly offeredTargets: readonly string[];
  readonly selectedTarget: string | null;
  readonly levelCount: number;
  /** Screens installed on each native reroll before these final rows, oldest first. */
  readonly rerolledScreens?: readonly ExecutionRerolledLevelScreen[];
}

/** Published acquisition roles are all intended materializations.
 *
 * Time Piece is intentionally absent: the planner consumes that acquisition
 * during simulation and publication omits it. Published acquisitions steer
 * their exact native outcomes and retain meaningful local dependencies;
 * planner-selected named conformance independently proves durable modeled
 * state. Simulation-neutral acquisitions require no second runtime proof.
 */
export type ExecutionAcquisitionDisposition = 'normal' | 'artificer';

export interface ExecutionAcquisitionRole {
  readonly role: string;
  readonly disposition: ExecutionAcquisitionDisposition;
  readonly producer?: {
    readonly kind: 'seaStarDuplicate' | 'artificerReplacement' | 'echoLastReward';
    readonly sourceOwner: string;
    readonly sourceRole: string;
  };
  readonly lifecyclePoint: string;
  readonly kind: string;
  readonly gameName: string;
  /**
   * The exact Sea Star result at this free, normal, duplicate-capable source.
   * A produced duplicate deliberately omits this field, preventing recursion.
   */
  readonly seaStarResult?: { readonly kind: 'proc' | 'noProc' };
  /**
   * Source-owned Artificer materialization input used when its generated
   * child was consumed by Time Piece and therefore has no transaction of its
   * own.  This is intentionally only the native replacement identity and
   * reward steering payload; it is not a second acquisition node.
   */
  readonly replacement?: {
    readonly reward: ExecutionReward;
    readonly gameName: string;
  };
  readonly settlement?: { readonly site: string; readonly entry: string };
  readonly traitOffer?: ExecutionTraitOffer;
  readonly levelResolution?: ExecutionLevelResolution;
  /** Nodes this role's writable Path screen plans to invest; room exit proves the investment. */
  readonly plannedHexNodeKeys?: readonly string[];
}

export type ExecutionExperimentalHammerEquipResult =
  { readonly kind: 'selected'; readonly traitKey: string } | { readonly kind: 'exhausted' };

export interface ExecutionTranscendentEmbryoEquipResult {
  readonly blessingKey: string;
  readonly blessingValues: Readonly<Record<string, number>>;
}

export interface ExecutionKeepsakeEquipResults {
  readonly jeweledPom?: {
    readonly traitKey: string;
    readonly rarity?: string;
  };
  readonly experimentalHammer?: ExecutionExperimentalHammerEquipResult;
  readonly transcendentEmbryo?: ExecutionTranscendentEmbryoEquipResult;
}

/** Closed wire product for Gift Gift Gift's immediate volatile replay. */
export type ExecutionVolatileKeepsakeEquipResults =
  | {
      readonly experimentalHammer: ExecutionExperimentalHammerEquipResult;
      readonly transcendentEmbryo?: never;
    }
  | {
      readonly experimentalHammer?: never;
      readonly transcendentEmbryo: ExecutionTranscendentEmbryoEquipResult;
    };

/** A run without a starting keepsake omits the key, its rarity and any equip result. */
export type ExecutionStartingKeepsake =
  | { readonly keepsakeKey?: never; readonly rarity?: never; readonly equipResults?: never }
  | {
      readonly keepsakeKey: string;
      /** Rarity name of the native `GetKeepsakeLevel` level; the planner's rank III is `Epic`. */
      readonly rarity: ExecutionKeepsakeRarity;
      readonly equipResults?: ExecutionKeepsakeEquipResults;
    };

/** Native `TraitRarityData.WeaponRarityUpgradeOrder` below Perfect. */
export type ExecutionAspectRarity = 'Common' | 'Rare' | 'Epic' | 'Heroic' | 'Legendary';

/** The player-selected run-start configuration the game module installs for the run. */
export interface ExecutionStartingLoadout {
  readonly weaponKey: string;
  /** Omitted when the run starts with no aspect (a fresh profile's Staff). */
  readonly aspectKey?: string;
  /** Rarity name of the native `GetWeaponUpgradeLevel` level (rank V is `Legendary`); present exactly with `aspectKey`. */
  readonly aspectRarity?: ExecutionAspectRarity;
  /** The equipped familiar; native `GetFamiliarTraitStacks` for each of its upgraded traits. */
  readonly familiar?: { readonly name: string; readonly traitStacks: number };
  readonly arcana: readonly {
    readonly key: string;
    readonly origin: 'manual' | 'automatic';
    readonly rarity: 'Common' | 'Rare' | 'Epic' | 'Heroic';
  }[];
  readonly fear: {
    readonly configuredRanks: Readonly<Record<string, number>>;
    readonly effectiveRanks: Readonly<Record<string, number>>;
  };
  /** Present only for Aspect of Selene's native linked-spell initialization. */
  readonly startingHex?: {
    readonly spellTraitKey: 'SpellMoonBeamTrait';
    readonly layoutKey: string;
    readonly nodes: ExecutionHexTreeNodes;
    readonly godSent?: {
      readonly olympianTalentKey: string;
      readonly lineageTalentKey: string;
    };
  };
}

export interface ExecutionGeneratedEncounterCustomization {
  readonly decisionKey: string;
  readonly kind: 'generated';
  readonly waveCount: number;
  readonly baseRoll?: number;
  /** Final native DifficultyRating from which the published counts were derived. */
  readonly expectedBudget: number;
  readonly highlight?: { readonly choiceKey: string; readonly nativeId: string };
  readonly fangs?: {
    readonly type: { readonly choiceKey: string; readonly nativeId: string };
    readonly perks: readonly string[];
  };
  /** Source request conversions resolved by the engine; zero values remain explicit only when authored. */
  readonly menace?: readonly {
    readonly waveIndex: number;
    readonly conversions: readonly {
      readonly source: { readonly choiceKey: string; readonly nativeId: string };
      readonly count: number;
      readonly target?: { readonly choiceKey: string; readonly nativeId: string };
    }[];
  }[];
  readonly waves: readonly {
    readonly waveIndex: number;
    readonly types: readonly {
      readonly choiceKey: string;
      readonly nativeId: string;
      readonly source: 'fixed' | 'template' | 'highlight' | 'addition';
    }[];
    /** Complete source spawn requests keyed by native enemy id. */
    readonly counts: Readonly<Record<string, number>>;
  }[];
}

/** Settled in the Hub before the next room entry, or before the final handoff when last. */
export interface ExecutionHubFountainUse {
  readonly kind: 'fountainUse';
  readonly owner: string;
  readonly interactionKey: 'fountain';
  /** Completed room visits, each returned to the Hub, before this use. */
  readonly precedingVisitCount: number;
  readonly aromaticPhialTarget?: string;
}

/**
 * Conformance checked when the Hub is left after `precedingVisitCount`
 * completed visits. Each fact kind selects its expected value from this frame.
 */
export interface ExecutionHubDepartureConformance {
  readonly precedingVisitCount: number;
  readonly facts: readonly { readonly kind: 'traitInventory' }[];
  readonly traits: { readonly equipped: ExecutionRunStateDiagnostic['traits']['equipped'] };
  /** The full Run State on leaving the Hub, after its board draws and fountain use. */
  readonly beforeRoomExit?: ExecutionRunStateDiagnostic;
}

export interface ExecutionOverview {
  /** Persistent N Hub board, published on the selected occurrence that reaches the Hub. */
  readonly hub?: {
    readonly room: { readonly gameName: string };
    readonly slots: readonly {
      readonly slotKey: string;
      readonly physicalDoorId: number;
      readonly room: { readonly id: string; readonly biomeKey: string; readonly gameName: string };
      readonly reward: ExecutionReward;
    }[];
    /** Absent when the plan ends inside the Hub stay, after its last planned visit. */
    readonly finalHandoff?: {
      readonly id: string;
      readonly biomeKey: string;
      readonly gameName: string;
    };
    /** Distinct room visits planned before the final handoff, or before the plan's end. */
    readonly requiredVisitCount: number;
    /** The one Hub-owned fountain use; absent only when the plan ends before it. */
    readonly fountain?: ExecutionHubFountainUse;
    /**
     * One entry per Hub departure, ordered by preceding visits: 0..requiredVisitCount
     * with the final handoff, 0..requiredVisitCount - 1 when the plan ends in the stay.
     */
    readonly departures: readonly ExecutionHubDepartureConformance[];
    /** Board rerolls pressed across Hub stays, in order; absent is none. */
    readonly rerolls?: readonly {
      readonly owner: string;
      readonly slotKey: string;
      readonly reward: ExecutionReward;
    }[];
    /**
     * The Hub's actions in stay order: per stay its rerolls before the fountain,
     * the fountain, its rerolls after it, then the visit's door choice. A row's
     * key is its action owner, as `fountain.owner` and `rerolls[].owner` name it.
     */
    readonly guide: readonly ExecutionGuideRow[];
  };
  /** Complete declared N side-door state for a visited main room. */
  readonly localSlots?: readonly {
    readonly slotKey: string;
    readonly physicalDoorId: number;
    readonly generation: 'generated' | 'notGenerated';
    readonly room?: { readonly id: string; readonly biomeKey: string; readonly gameName: string };
    readonly reward?: ExecutionReward;
  }[];
  readonly incomingReward?: ExecutionReward;
  /**
   * The room's native required reward, which the module preserves rather than
   * treating as a simulated acquisition; `ChosenRewardType` holds its consumable.
   */
  readonly requiredReward?: ExecutionRequiredRewardDrop;
  /** Native Encounter carriers intentionally omitted from simulated phases. */
  readonly unmodeledEncounterKeys?: readonly string[];
  readonly encounterPhases: readonly {
    readonly slotKey: string;
    readonly encounterKey: string;
    readonly kind: string;
    /** Native Fig Leaf decision for this exact eligible phase, when supported. */
    readonly figLeafSkip?: boolean;
    /** Sparse resolved encounter settings, using declaration identity and native operands. */
    readonly customization?: readonly (
      | {
          readonly decisionKey: string;
          readonly kind: 'single';
          readonly choiceKey: string;
          readonly nativeId: string;
        }
      | {
          readonly decisionKey: string;
          readonly kind: 'orderedPrefix';
          readonly choices: readonly { readonly choiceKey: string; readonly nativeId: string }[];
        }
      | {
          readonly decisionKey: string;
          /** Combat cocoon setup draws exactly this count; placement stays native. */
          readonly kind: 'cocoonCount';
          readonly count: number;
        }
      | {
          readonly decisionKey: string;
          readonly kind: 'cocoonRewardPoint';
          readonly spawnPointId: number;
        }
      | {
          readonly decisionKey: string;
          /** Ordered FillEnemyTypes roster; native FillEnemyCounts marks it infinite. */
          readonly kind: 'infiniteRoster';
          readonly types: readonly { readonly choiceKey: string; readonly nativeId: string }[];
        }
      | ExecutionGeneratedEncounterCustomization
    )[];
    /**
     * Enemies this generated phase's native roll must not draw: those whose
     * introduction would replace the encounter, then once-per-run enemies a
     * later authored composition draws through native eligibility. It governs
     * an uncustomized phase's roll, and an authored phase's only when its
     * composition is declined; it may name that composition's own members.
     */
    readonly excludedEnemies?: readonly { readonly choiceKey: string; readonly nativeId: string }[];
  }[];
  /** Exact active ShipCombat wheel materialization for each encounter phase. */
  readonly rewardWheels?: readonly {
    readonly wheelKey: string;
    readonly phaseKey: string;
    /** Semantic owner of the encounter phase carrying this wheel. */
    readonly phaseOwner: string;
    readonly offerCount: number;
    readonly storeKey: string;
    readonly offers: readonly {
      readonly offerKey: string;
      readonly reward: ExecutionReward;
    }[];
    readonly pickedOfferKey: string;
  }[];
  readonly requiredObjects: readonly string[];
  readonly shop?: {
    readonly profileKey: string;
    /** Emitted items in native order; a row's index is its `StoreOptions` position. */
    readonly offers: readonly {
      readonly offerKey: string;
      /** Zero-based declared profile slot; validly empty slots have no row. */
      readonly profileSlotIndex: number;
      /** Opaque exact join to this row's participating Timeline transaction. */
      readonly transactionOwner?: string;
      readonly optionKey: string;
      readonly rewardType: string;
      readonly source?: string;
      readonly spurnedSource?: string;
    }[];
  };
  /** The Preboss Contract pedestal's spawned item, in either reward form. */
  readonly infernalContractPedestal?: ExecutionInfernalContract;
  /** The hidden return door the room fills at its first doors unlock. */
  readonly phantomExit?: ExecutionPhantomExit;
  /** Complete native SurfaceShop inventory and authored delivery dispositions. */
  readonly hermesShrine?: {
    readonly offers: readonly {
      readonly generationKey: Exclude<ExecutionHermesShrineGenerationKey, 'travelDealRefill'>;
      /** Native StoreData option identity. */
      readonly optionKey: string;
      readonly rewardType: string;
      /** One-based native SurfaceShop button/StoreOptions index. */
      readonly slotIndex: 1 | 2 | 3;
      /** Native `RoomDelay` rolled with the item; a rush ignores it. */
      readonly roomDelay: 2 | 3 | 4 | 5 | 6 | 7 | 8;
      /** Exact delivery entry key carried through native pending-item copies. */
      readonly deliverySourceKey?: string;
      readonly purchase?: {
        readonly rushed: boolean;
      };
    }[];
    /**
     * The `ChallengeSwitchBase` anchor it stands on, or `none` where no anchor
     * is left for it: the store exists, its object never spawns.
     */
    readonly anchorId: number | 'none';
  };
  readonly stygianWell?: {
    /** The initial roll's three slots. */
    readonly offers: readonly ExecutionWellOffer[];
    /**
     * Each Well reroll in action order: the k-th native reroll installs the
     * k-th entry. Every restocked slot is listed, and the slots bought before
     * it, which the game leaves blank, in `boughtSlots`; together they are
     * the three slots.
     */
    readonly rerolls?: readonly {
      readonly rollKey: string;
      readonly offers: readonly ExecutionWellOffer[];
      readonly boughtSlots?: readonly ('healing' | 'secondLeft' | 'secondRight')[];
    }[];
    /** The `ChallengeSwitchBase` anchor it stands on, its room's pin when pinned. */
    readonly anchorId: number;
  };
  readonly purgingPool?: {
    /** The entry list the room generates on entry, slot by slot. */
    readonly traits: readonly {
      readonly slotKey: 'left' | 'middle' | 'right';
      readonly traitKey: string;
    }[];
    /**
     * The list the Pool regenerates when it first opens because the fountain
     * use changed a listed boon's rarity; absent when the entry list stays.
     */
    readonly refreshTraits?: readonly {
      readonly slotKey: 'left' | 'middle' | 'right';
      readonly traitKey: string;
    }[];
    /**
     * Each Pool reroll in action order: the k-th native reroll installs the
     * k-th entry, slot by slot.
     */
    readonly rerolls?: readonly {
      readonly rollKey: string;
      readonly traits: readonly {
        readonly slotKey: 'left' | 'middle' | 'right';
        readonly traitKey: string;
      }[];
    }[];
    /** The `ChallengeSwitchBase` anchor it stands on. */
    readonly anchorId: number;
  };
  readonly keepsakeRack?: { readonly keepsakeKey?: string };
  /**
   * The observed challenge switch and the encounter native generates for it
   * at entry: its authored composition, or an Elite switch's pinned elite and
   * forced attribute prefix. Absent decisions stay native.
   */
  readonly challengeSwitch?: {
    readonly variantKey: string;
    readonly encounterKey: string;
    readonly customization?: readonly ExecutionGeneratedEncounterCustomization[];
    readonly elite?: {
      readonly enemy: { readonly choiceKey: string; readonly nativeId: string };
      readonly attributeKeys: readonly string[];
    };
    /** The `ChallengeSwitchBase` anchor it stands on. */
    readonly anchorId: number;
  };
  /**
   * The doors observed locked when the room's doors open, in exit order
   * (never the first), each with the fight `AttemptUseDoor` generates at its
   * press when the plan presses it: its authored composition, absent
   * decisions staying native. Absent where every door opens.
   */
  readonly lockedExits?: readonly {
    readonly exitKey: string;
    readonly unlock?: {
      readonly encounterKey: string;
      readonly customization?: readonly ExecutionGeneratedEncounterCustomization[];
    };
  }[];
  readonly fountain?: { readonly aromaticPhialTarget?: string };
  /** An entered room's flip and entry, each steered or, where `derived`, checked. */
  readonly layout?: ExecutionRoomLayout;
  /** Authored Fields points; cage identities stay on door targets. */
  readonly fields?: ExecutionFieldsLayout;
  /** Chaos gates and Zagreus Contract exits are room features, not normal doors. */
  readonly additional?: readonly ExecutionAdditionalExit[];
}

interface ExecutionAdditionalExitBase {
  readonly owner: string;
  readonly room: { readonly id: string; readonly biomeKey: string; readonly gameName: string };
  readonly ixionOrigin?: {
    readonly sourceBiomeKey: string;
    readonly sourceOccurrenceId: string;
    readonly generationKey: string;
  };
}

/** A Chaos gate, on its stored SecretPoint, or a Zagreus Contract exit, which has none. */
export type ExecutionAdditionalExit =
  | (ExecutionAdditionalExitBase & {
      readonly kind: 'chaos';
      /** One-based index into numerically sorted native SecretPoint IDs. */
      readonly spawnPointIndex: number;
    })
  | (ExecutionAdditionalExitBase & { readonly kind: 'zagreusContract' });

export type ExecutionResourcePolicy = ResourceExecutionPolicy;
export type ExecutionResourcePointDisposition = ResourcePointDisposition;

/** The closed G Anomaly capture-point product, including authored provenance. */
export interface ExecutionAnomalyReplacement {
  readonly replacedRoomGameName: string;
  readonly success: boolean;
}

export type ExecutionTimelineTransaction =
  | {
      /** The player's exact wheel choice; native selection remains authoritative. */
      readonly kind: 'chooseRewardWheel';
      readonly owner: string;
      readonly window: ExecutionLifecycleWindow;
      readonly wheelKey: string;
      readonly pickedOfferKey: string;
    }
  | {
      readonly kind: 'acquisition';
      readonly owner: string;
      readonly sourceOwner: string;
      readonly reward: ExecutionReward;
      readonly producerLifecycleKey: string;
      readonly roles: readonly ExecutionAcquisitionRole[];
      /** Exact source occurrence/generation identity, unique across same-host deliveries. */
      readonly hermesShrineSourceKey?: string;
      readonly window: ExecutionLifecycleWindow;
    }
  | {
      readonly kind: 'encounterInteraction';
      readonly owner: string;
      readonly phaseKey: string;
      readonly resolution?:
        | { readonly kind: 'traitOffer'; readonly offer: ExecutionTraitOffer }
        | {
            readonly kind: 'nemesisRandomEvent';
            readonly outcome:
              | {
                  readonly kind: 'freeItem';
                  /** Exact native consumable constrained when Nemesis creates the world pickup. */
                  readonly itemGameName: string;
                }
              | {
                  readonly kind: 'goldTrade' | 'damageTrade';
                  readonly response: 'accept' | 'decline';
                }
              | {
                  readonly kind: 'traitTrade';
                  readonly traitKey: string;
                  readonly response: 'accept' | 'decline';
                }
              | { readonly kind: 'damageContest'; readonly result: 'success' | 'failure' };
          };
      readonly window: ExecutionLifecycleWindow;
    }
  | {
      readonly kind: 'automatic';
      readonly owner: string;
      readonly effect: 'steadyGrowth';
      readonly phaseKey: string;
      readonly source: string;
      readonly target: string;
      readonly rarity?: string;
      readonly window: ExecutionLifecycleWindow;
    }
  | {
      readonly kind: 'automatic';
      readonly owner: string;
      readonly effect: 'transcendentEmbryo';
      readonly phaseKey: string;
      readonly source: string;
      readonly target: string;
      readonly rarity: string;
      readonly blessingValues: Readonly<Record<string, number>>;
      readonly window: ExecutionLifecycleWindow;
    }
  | {
      readonly kind: 'automatic';
      readonly owner: string;
      readonly effect: 'judgment' | 'crystalFigurine';
      readonly phaseKey: string;
      readonly arcanaKeys: readonly string[];
      readonly rarity: string;
      readonly window: ExecutionLifecycleWindow;
    }
  | {
      /** The source-independent result of an accepted direct/item-effect use. */
      readonly kind: 'itemEffect';
      readonly owner: string;
      readonly window: ExecutionLifecycleWindow;
      readonly itemKey: string;
      readonly effect: ExecutionWellEffect;
      readonly extended: boolean;
    }
  | {
      /** A native transformation, such as Anvil or Stygian Well Twist. */
      readonly kind: 'transformation';
      readonly owner: string;
      readonly window: ExecutionLifecycleWindow;
      readonly transformation:
        | ExecutionAnvilResult
        | {
            readonly kind: 'stygianWellTwist';
            readonly sourceItemKey: string;
            readonly resultItemKey: string;
          };
    }
  | {
      /** The exact dynamic replacement created by Travel Deal. */
      readonly kind: 'travelDealRefill';
      readonly owner: string;
      readonly window: ExecutionLifecycleWindow;
      readonly refill: ExecutionTravelDealRefill;
    }
  | {
      readonly kind: 'keepsakeChange';
      readonly owner: string;
      readonly window: ExecutionLifecycleWindow;
      readonly keepsakeKey: string;
      readonly equipResults?: ExecutionKeepsakeEquipResults;
    }
  | {
      /** Gift Gift Gift's one-shot volatile replay at the succeeding biome start. */
      readonly kind: 'keepsakeReplay';
      readonly owner: string;
      readonly window: ExecutionLifecycleWindow;
      readonly keepsakeKey: string;
      readonly equipResults: ExecutionVolatileKeepsakeEquipResults;
    }
  | {
      readonly kind: 'fountainUse';
      readonly owner: string;
      readonly interactionKey: 'fountain';
      readonly window: ExecutionLifecycleWindow;
      readonly aromaticPhialTarget?: string;
    };

export interface ExecutionTimelineDependency {
  readonly owner: string;
  readonly afterOwner: string;
}

export interface ExecutionTimelineObligation {
  readonly owner: string;
  readonly checkpoint: 'roomEntered' | 'outgoingGeneration' | 'exitUsable' | 'roomExit';
}

export interface ExecutionTimeline {
  readonly transactions: readonly ExecutionTimelineTransaction[];
  readonly dependencies: readonly ExecutionTimelineDependency[];
  readonly obligations: readonly ExecutionTimelineObligation[];
}

/** What the player does in one guide row; the module words it. */
export type ExecutionGuideVerb =
  | 'collect'
  | 'buy'
  | 'rush'
  | 'sell'
  | 'talkTo'
  | 'use'
  | 'unlock'
  | 'reroll'
  | 'choose'
  | 'go'
  | 'goldify'
  | 'transform';

/**
 * What a guide row acts on, by stable key. A subject the catalog names also
 * carries its short name, the catalog's short label or else its label, and,
 * where the catalog declares one, its icon's key in the plan's `guideIcons`;
 * the module decides what to render.
 */
export type ExecutionGuideSubject =
  /**
   * A reward; a boon or Trial names its god as `source`, and `name` and `icon`
   * are the god's. A variant sharing its base item's icon carries its `mark`.
   */
  | {
      readonly kind: 'reward';
      readonly rewardType: string;
      readonly source?: string;
      readonly name: string;
      readonly icon?: string;
      readonly mark?: string;
    }
  | {
      readonly kind: 'requiredDrop';
      readonly dropKey: string;
      readonly name: string;
      readonly icon?: string;
    }
  | {
      readonly kind: 'shopItem';
      readonly itemKey: string;
      readonly name: string;
      readonly icon?: string;
    }
  | {
      readonly kind: 'trait';
      readonly traitKey: string;
      readonly name: string;
      readonly icon?: string;
    }
  | { readonly kind: 'npc'; readonly npcKey: string; readonly name: string; readonly icon?: string }
  | {
      readonly kind: 'object';
      readonly object:
        'fountain' | 'keepsakeRack' | 'stygianWell' | 'purgingPool' | 'challengeSwitch';
      readonly switchKind?: import('../catalog-schema').ChallengeSwitchKind;
      readonly name: string;
      readonly icon?: string;
    }
  /**
   * A door of the room by its one-based index, a Hub door by its slot (with
   * its combat room's number), an Ephyra side door by its side slot (with its
   * place in the room as `label`), or an additional continuation. A room or Hub door to a miniboss room marks it.
   * `icon` is the preview art a door shows where it shows no reward, and a
   * Chaos gate's or Contract door's own art.
   */
  | {
      readonly kind: 'door';
      readonly index: number;
      readonly miniboss?: true;
      readonly icon?: string;
    }
  | {
      readonly kind: 'door';
      readonly hubSlotKey: string;
      readonly roomNumber?: number;
      readonly miniboss?: true;
      readonly icon?: string;
    }
  | {
      readonly kind: 'door';
      readonly localSlotKey: string;
      readonly label: string;
      readonly icon?: string;
    }
  | {
      readonly kind: 'door';
      readonly additional: 'chaos' | 'zagreusContract';
      readonly icon?: string;
    };

/**
 * One icon of the plan's guide subjects: a texture of the always-loaded GUI
 * package by its game path, the height and width of its visible part in that
 * texture's pixels, and the frame pixels left and right of that part; padding
 * is below zero where the visible part is declared wider than the art.
 */
export interface ExecutionGuideIcon {
  readonly texture: string;
  readonly visibleHeight: number;
  readonly visibleWidth: number;
  readonly padLeft: number;
  readonly padRight: number;
}

/** A reward variant's guide mark: one or two printable ASCII characters. */
export const EXECUTION_GUIDE_MARK = /^[!-~]{1,2}$/;

/** An Ephyra side door's place label: up to 12 characters of ASCII words. */
export const EXECUTION_GUIDE_DOOR_LABEL = /^(?=.{1,12}$)[!-~]+( [!-~]+)*$/;

/** The plan's guide icon table, by icon key. */
export type ExecutionGuideIcons = Readonly<Record<string, ExecutionGuideIcon>>;

/** Where a made pickup comes from; a trait source carries its short name. */
export type ExecutionGuideOrigin =
  | { readonly kind: 'trait'; readonly traitKey: string; readonly name: string }
  | { readonly kind: 'echo'; readonly effect: 'lastReward' | 'doubleShop' }
  | {
      readonly kind:
        | 'artificer'
        | 'seaStar'
        | 'nemesisEvent'
        | 'erisGift'
        | 'challengeSwitch'
        | 'heraclesBounty'
        | 'hermesShrineDelivery'
        | 'travelDeal';
    };

/** Where in the room a guide row's subject stands. */
export type ExecutionGuidePlace =
  | { readonly kind: 'cage' | 'optional'; readonly index: number }
  | { readonly kind: 'wheel'; readonly wheelKey: string }
  | { readonly kind: 'wheelOffer'; readonly wheelKey: string; readonly offerKey: string }
  | { readonly kind: 'door'; readonly index: number }
  | { readonly kind: 'doorCage'; readonly door: number; readonly cage: number }
  | { readonly kind: 'hubSlot'; readonly hubSlotKey: string };

/** Every detail the planner knows beside a row's verb and subject. */
export interface ExecutionGuideQualifiers {
  /** The one-based inventory slot bought or sold from. */
  readonly slot?: number;
  /**
   * The Well or Pool list, from 2 for the first reroll's; on a screen reroll,
   * the screen the reroll shows, from 2 for the first.
   */
  readonly roll?: number;
  /** How a challenge switch's fight ends; `left` claims nothing. */
  readonly outcome?: 'left' | 'finished' | 'hitless' | 'failed';
  readonly origin?: ExecutionGuideOrigin;
  readonly place?: ExecutionGuidePlace;
  readonly devotionRole?: 'chosen' | 'spurned';
  readonly quality?: 'boosted';
  /** The god a Mystery Boon hides, by reward type, with its short name. */
  readonly hiddenGod?: { readonly source: string; readonly name: string };
  /** The trait Aromatic Phial raises at a fountain, with its short name. */
  readonly phialTrait?: { readonly traitKey: string; readonly name: string };
  /** The keepsake a rack equips, with its short name and, where the catalog declares one, its icon's key. */
  readonly keepsake?: {
    readonly keepsakeKey: string;
    readonly name: string;
    readonly icon?: string;
  };
  /** On every goldify row and only there: the native pickup the Time Piece destroys, by its game name. */
  readonly pickupName?: string;
  /** What the action turns its subject into: a reroll's draw, the Artificer's or a Twist's result. */
  readonly result?: ExecutionGuideSubject;
  /**
   * What a chosen door shows, each a reward or required drop subject: its room
   * reward (a Trial's chosen then spurned god), forced drop or Fields cages.
   * Absent where the door shows a mark (Story without a reward, an arrow, a
   * countdown) or the game hides its preview.
   */
  readonly rewards?: readonly ExecutionGuideSubject[];
}

/**
 * The key of a room guide's door choice, which follows every action row. A
 * main room's side door choices follow it, each keyed by its side slot's owner.
 */
export const EXECUTION_GUIDE_EXIT_KEY = JSON.stringify(['chooseExit']);

/**
 * One display-ordered room or Hub action, or a door choice, told as a verb,
 * its subject and qualifiers; optionally joined to its exact transaction. A
 * transaction whose screen is rerolled k times has k reroll rows joined to it,
 * rolls 2 to k + 1 in order, immediately before its own row.
 */
export interface ExecutionGuideRow {
  /** Stable opaque key; this is not presentation text. */
  readonly key: string;
  readonly verb: ExecutionGuideVerb;
  readonly subject: ExecutionGuideSubject;
  readonly qualifiers: ExecutionGuideQualifiers;
  /** Present only when this action owner's exact occurrence transaction exists. */
  readonly transactionOwner?: string;
}

export interface ExecutionDoorTarget {
  readonly exitKey: string;
  readonly index: number;
  readonly room: { readonly id: string; readonly biomeKey: string; readonly gameName: string };
  /** Whether the destination Overview publishes a Zagreus Contract additional exit. */
  readonly zagreusContractPresent: boolean;
  readonly reward?: ExecutionReward;
  /** Ordered cage rewards generated on this Fields target, including previews. */
  readonly cageRewards?: readonly ExecutionReward[];
}

export type ExecutionDoors =
  | {
      readonly kind: 'batch';
      readonly owner: string;
      readonly targets: readonly ExecutionDoorTarget[];
      /**
       * The batch's native Fields cage-count roll outcome, present when its
       * targets carry cages: `max` advances `FieldsMaxDoorsRolled`, `min` does
       * not, even where a door's capacity clamps the max to the min.
       */
      readonly cageCountOutcome?: 'min' | 'max';
      readonly resolvedSharedRewardStoreKey?: string;
    }
  | {
      readonly kind: 'fixed';
      readonly owner: string;
      readonly target: {
        readonly id: string;
        readonly biomeKey: string;
        readonly gameName: string;
      };
      /** Whether the destination Overview publishes a Zagreus Contract additional exit. */
      readonly zagreusContractPresent: boolean;
    }
  | { readonly kind: 'terminal'; readonly owner: string };

export interface ExecutionOccurrence {
  readonly suppressedNpcShopping?: readonly import('../catalog-schema').NpcShoppingFamily[];
  readonly id: string;
  readonly owner: string;
  readonly biomeKey: ExecutionBiomeKey;
  readonly gameName: string;
  readonly kind: string;
  /** Published only for the G Anomaly occurrence; ordinary target replacement stays in Doors/topology. */
  readonly anomaly?: ExecutionAnomalyReplacement;
  readonly overview: ExecutionOverview;
  readonly timeline: ExecutionTimeline;
  /** Existing canonical action chronology, projected for read-only room guidance. */
  readonly roomGuide: readonly ExecutionGuideRow[];
  /** Door, cage and wheel rerolls in the room's action order; absent is none. */
  readonly rerolls?: readonly ExecutionReroll[];
  /** The planned `NumRerolls` when the room is entered; absent while the plan authors no reroll. */
  readonly rerollPoolAtEntry?: number;
  readonly doors: ExecutionDoors;
  readonly roomExitConformance?: ExecutionRoomExitConformance;
  readonly diagnostics?: {
    readonly roomEntered?: ExecutionRunStateDiagnostic;
    readonly beforeRoomExit?: ExecutionRunStateDiagnostic;
  };
}

export type ExecutionRouteKey = 'Underworld' | 'FreshFile' | 'Surface' | 'Dream';

export type ExecutionConfiguredExtent =
  | {
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ['F'];
      readonly terminalBiomeKey: 'F';
    }
  | {
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ['F', 'G'];
      readonly terminalBiomeKey: 'G';
    }
  | {
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ['F', 'G', 'H'];
      readonly terminalBiomeKey: 'H';
    }
  | {
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ['F', 'G', 'H', 'I'];
      readonly terminalBiomeKey: 'I';
    }
  | {
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ['N'];
      readonly terminalBiomeKey: 'N';
    }
  | {
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ['N', 'O'];
      readonly terminalBiomeKey: 'O';
    }
  | {
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ['N', 'O', 'P'];
      readonly terminalBiomeKey: 'P';
    }
  | {
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ['N', 'O', 'P', 'Q'];
      readonly terminalBiomeKey: 'Q';
    }
  | {
      /** Ordered public Dream itinerary prefix; native selection becomes passive after it ends. */
      readonly kind: 'configuredPrefix';
      readonly biomeKeys: readonly ExecutionBiomeKey[];
      readonly terminalBiomeKey: ExecutionBiomeKey;
    };

export type ExecutionOlympusAetos =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'target';
      readonly occurrenceId: string;
      readonly phaseKey: string;
      readonly wave: number;
    };

/** Native trait `Rarity` names. */
export type ExecutionTraitRarity = 'Common' | 'Rare' | 'Epic' | 'Heroic' | 'Legendary' | 'Duo';
export type ExecutionKeepsakeRarity = 'Common' | 'Rare' | 'Epic' | 'Heroic';

/** One stub native `RoomHistory` record. */
export interface ExecutionStartRoomRecord {
  readonly name: string;
  /** RoomData declares or inherits `NextRoomSet`, where native biome depth counts from. */
  readonly nextRoomSet?: true;
}

/**
 * One trait the start installs through `GetProcessedTraitData` and
 * `AddTraitToHero` without `FromLoot`, with the per-instance native fields its
 * skipped acquire would otherwise have written.
 */
export interface ExecutionStartTrait {
  readonly name: string;
  readonly rarity?: ExecutionTraitRarity;
  readonly stackNum?: number;
  /** Native `BlockInRunRarify`, set when Personal Loan pays out. */
  readonly blockInRunRarify?: true;
  /** Native `UpgradedTraitName` (Bridal Glow). */
  readonly upgradedTraitName?: string;
  /** Native `SelectedTrait` (Icarus slot boost). */
  readonly selectedTrait?: string;
  /** Native `GrantedTrait` on Jeweled Pom's Hades boon. */
  readonly grantedTrait?: true;
  /** Native `RepeatedKeepsake` (Gift Gift Gift). */
  readonly repeatedKeepsake?: string;
  /** Native `CurrentRoom` of a `RoomsPerUpgrade` trait, including Steady Growth. */
  readonly currentRoom?: number;
  /**
   * Biome ordinal (1-4) of a pick from an NPC menu that on Dream runs sets each
   * option's rarity to `RarityUpgradeOrder[EnteredBiomes]`; the module installs
   * it at that rarity on every route. Exclusive with `rarity`.
   */
  readonly acquisitionOrdinal?: number;
  /** `EchoIncreaseStats` fields (Fight Fight Fight). */
  readonly echoIncreaseStats?: {
    readonly statMultiplier: number;
    readonly blockDecay: boolean;
    readonly startMaxHealth: number;
    readonly startMaxMana: number;
  };
  /** `GiveDurationHammer`'s `RemainingUses`; the hammer also counts encounters and expires. */
  readonly durationHammerUses?: number;
  /**
   * Native `StoredGold` of an unpaid loan (Personal Loan): the plan's estimated
   * gold at its take, rounded, plus its return at its current rarity.
   */
  readonly storedGold?: number;
}

/** An active Chaos curse: the processed curse trait carrying its blessing in `OnExpire`. */
export interface ExecutionStartChaosCurse {
  readonly name: string;
  readonly remainingUses: number;
  readonly curseValues: Readonly<Record<string, number>>;
  readonly blessing: {
    readonly name: string;
    readonly rarity: ExecutionTraitRarity;
    readonly blessingValues: Readonly<Record<string, number>>;
  };
}

export interface ExecutionStartChaosBlessing {
  readonly name: string;
  readonly rarity: ExecutionTraitRarity;
  readonly blessingValues: Readonly<Record<string, number>>;
  /** Native `FromChaosKeepsake` (Transcendent Embryo). */
  readonly fromChaosKeepsake?: true;
}

/** One keepsake trait the hero holds, with its per-instance native fields. */
export interface ExecutionStartKeepsakeTrait {
  readonly name: string;
  readonly rarity: ExecutionKeepsakeRarity;
  /** In the keepsake slot, equipped natively; otherwise held unslotted. */
  readonly slotted?: true;
  readonly remainingUses?: number;
  readonly uses?: number;
  /** Native `RarityUpgradeData.Uses`. */
  readonly rarityUpgradeUses?: number;
  readonly boonConversionUses?: number;
  readonly currentKeepsakeDamageBonus?: number;
  readonly escalatingKeepsakeValue?: number;
  readonly currentRoom?: number;
  /** Silken Sash's native `CurrentArmor`. */
  readonly currentArmor?: number;
}

export interface ExecutionStartKeepsake {
  /** Native `GameState.FatedStatus`, which Jeweled Pom, Calling Card and Time Piece read. */
  readonly fatedStatus: 'Unknown' | 'Fated' | 'Unfated';
  /** Native `CurrentRun.KeepsakeCache`. */
  readonly keepsakeCache: readonly string[];
  /** Native `CurrentRun.BlockedKeepsakes`. */
  readonly blockedKeepsakes: readonly string[];
  /** Exactly the keepsake traits the hero holds; at most one is slotted. */
  readonly traits: readonly ExecutionStartKeepsakeTrait[];
  /** Fig Leaf's `PersistentDionysusSkipKeepsake` trait. */
  readonly persistentDionysusSkip?: { readonly remainingUses: number };
}

export interface ExecutionStartArcanaCard {
  readonly name: string;
  readonly rarity: ExecutionKeepsakeRarity;
  /** Listed in native `CurrentRun.TemporaryMetaUpgrades`. */
  readonly temporary?: true;
  /** Barren holds this equipped card's trait unequipped. */
  readonly unequipped?: true;
  /** Native `CurrentRoom` of a room-growth card (The Centaur). */
  readonly currentRoom?: number;
  /** Native `MetaConversionUses` (The Artificer). */
  readonly metaConversionUses?: number;
}

/** What recorded one hidden max-stat grant: pickups, or the trait, Arcana or keepsake. */
export type ExecutionMaxStatSource =
  | { readonly kind: 'pickups' }
  | { readonly kind: 'trait' | 'arcana' | 'keepsake'; readonly key: string };

export interface ExecutionStartMaxStatGrant {
  readonly source: ExecutionMaxStatSource;
  readonly maxHealth: number;
  readonly maxMana: number;
}

export interface ExecutionStartWell {
  /** Timed Well traits with their native `RemainingUses` clocks. */
  readonly timedTraits: readonly {
    readonly name: string;
    readonly clock: 'encounters' | 'rooms' | 'bosses';
    readonly remainingUses: number;
  }[];
  readonly sparkUses: number;
  readonly yarnUses: number;
  readonly hymnUses: number;
  readonly extendedUses: number;
  /** Native `CurrentRun.WellShopPurchases`. */
  readonly wellShopPurchases: Readonly<Record<string, number>>;
}

export interface ExecutionStartHex {
  /** The held Spell, published here only; `traits` omits it. */
  readonly spellTraitName: string;
  readonly tree?: ExecutionHexTree;
  /** Invested node keys (`depth:slot`) in investment order. */
  readonly investedNodes: readonly string[];
  /** Native `CurrentRun.AllSpellInvestedCache`. */
  readonly allSpellInvested: boolean;
}

/** Biome-local state a Preboss or Boss start installs; an Opening's native Intro resets it. */
export interface ExecutionStartBiome {
  readonly biomeDepthCache: number;
  /** Absent while native BiomeEncounterDepth is unset. */
  readonly biomeEncounterDepth?: number;
  readonly biomeUseRecord: Readonly<Record<string, number>>;
  /** Forfeit's skip is spent: native `BiomeBoonSkipCount` reaches its vow rank. */
  readonly forfeitConsumed: boolean;
  /** Native `ActivatedThisBiome` on `PersistentDionysusSkipKeepsake`. */
  readonly dionysusSkipActivated: boolean;
  /** I's `RemainingClockworkGoals` and `MaxClockworkNonGoalRewards`, at an I Preboss. */
  readonly clockwork?: {
    readonly remainingClockworkGoals: number;
    readonly maxClockworkNonGoalRewards: number;
  };
}

export interface ExecutionStartEssences {
  readonly Fire: number;
  readonly Air: number;
  readonly Earth: number;
  readonly Water: number;
}

/**
 * The planner's exact state at a mid-run start, in the native terms the game
 * module installs into a fresh run. State the planner does not know starts as
 * a fresh install leaves it.
 */
export interface ExecutionStartState {
  readonly point: 'opening' | 'preboss' | 'boss';
  readonly biomeKey: ExecutionBiomeKey;
  /** The selected start occurrence; execution's route cursor starts at its index. */
  readonly occurrenceId: string;
  /** The native start `RoomName`. */
  readonly roomName: string;
  /** Added to `GameState.Resources.Money` on top of the game's own starting gold. */
  readonly gold: number;
  /** Native `BiomeVisitOrder`; `EnteredBiomes` is its length. */
  readonly biomeVisitOrder: readonly string[];
  readonly roomHistory: readonly ExecutionStartRoomRecord[];
  /** Native `CurrentRun.EncounterDepth`. */
  readonly encounterDepth: number;
  readonly lastDevotionDepth?: number;
  /** Present exactly for a Preboss or Boss start. */
  readonly biome?: ExecutionStartBiome;
  readonly aspectPerfect: boolean;
  readonly familiar?: { readonly name: string; readonly stackMultiplier: number };
  /** Held traits, less those native `StartNewRun` installs and the Spell (`hex`). */
  readonly traits: readonly ExecutionStartTrait[];
  /**
   * Collected essences per element, each one hidden `<Element>Essence` trait
   * (an `ElementalBoost` counts once in each element).
   */
  readonly elementEssences: ExecutionStartEssences;
  readonly chaosCurses: readonly ExecutionStartChaosCurse[];
  readonly chaosBlessings: readonly ExecutionStartChaosBlessing[];
  readonly keepsake: ExecutionStartKeepsake;
  readonly arcana: readonly ExecutionStartArcanaCard[];
  /** Native `ShrineUpgradesDisabled`: vows Circe disabled. */
  readonly disabledVows: readonly string[];
  readonly maxStats: {
    /** The expected maxima for the self-check. */
    readonly maxHealth: number;
    readonly maxMana: number;
    /** Recorded amounts no installed trait re-creates, installed as hidden traits. */
    readonly hiddenGrants: readonly ExecutionStartMaxStatGrant[];
  };
  /** Armor held in one hidden `MinorArmorBoon` (its `BaseAmount`); none when 0. */
  readonly itemArmor: number;
  readonly stygianWell: ExecutionStartWell;
  /** Pending `StorePendingDeliveryItem` traits. */
  readonly hermesDeliveries: readonly {
    readonly rewardType: string;
    readonly remainingUses: number;
  }[];
  readonly hex?: ExecutionStartHex;
  /** Native `CurrentRun.NumTalentPoints`: unspent points, held with or without a Spell. */
  readonly talentPoints: number;
  /** Native `CurrentRun.RewardPriorities`. */
  readonly rewardPriorities: readonly string[];
  readonly useRecord: Readonly<Record<string, number>>;
  readonly lootTypeHistory: Readonly<Record<string, number>>;
  readonly consumableRecord: Readonly<Record<string, number>>;
  /** Native `CurrentRun.BannedTraits`. */
  readonly bannedTraits: readonly string[];
  /**
   * Native `RewardStores` exact across every planned branch, as remaining
   * counts aligned with `RewardStoreData[name]`; other stores stay native.
   */
  readonly rewardStores: readonly {
    readonly name: string;
    readonly remainingEntryCounts: readonly number[];
  }[];
}

export interface ExecutionPlan {
  readonly format: typeof EXECUTION_PLAN_FORMAT;
  readonly catalogVersion: string;
  /** The planner's authored schema pair at compile time; the module admits only its own. */
  readonly schemaVersion: number;
  readonly schemaRevision: number;
  readonly projectId: string;
  readonly planFingerprint: string;
  /** Presentation-only plan name (the project's name); outside the fingerprint. */
  readonly displayName?: string;
  readonly routeKey: ExecutionRouteKey;
  readonly runModifiers?: RunModifiers;
  readonly startingLoadout: ExecutionStartingLoadout;
  readonly startingKeepsake: ExecutionStartingKeepsake;
  readonly extent: ExecutionConfiguredExtent;
  /** Complete occurrence records; selectedOccurrenceIds is the route cursor. */
  readonly selectedOccurrenceIds: readonly string[];
  /** Engine-owned physical resource-point policy for each selected occurrence. */
  readonly resources: ExecutionResourcePolicy;
  readonly rewardStoreComparison: ExecutionRewardStoreComparison;
  /** Required exactly when Olympus belongs to the configured extent. */
  readonly olympusAetos?: ExecutionOlympusAetos;
  /** Present exactly when the run starts mid-run (Practice mode). */
  readonly startState?: ExecutionStartState;
  /** Each icon the guide subjects name, once, by the key they name it with. */
  readonly guideIcons: ExecutionGuideIcons;
  readonly occurrences: readonly ExecutionOccurrence[];
}

/** Explicit engine-owned product assembled only at publication time. */
export interface ExecutionSemanticProduct {
  readonly catalogVersion: string;
  readonly projectId: string;
  readonly routeKey: ExecutionRouteKey;
  readonly runModifiers?: RunModifiers;
  readonly startingLoadout: ExecutionStartingLoadout;
  readonly startingKeepsake: ExecutionStartingKeepsake;
  readonly extent: ExecutionPlan['extent'];
  readonly selectedOccurrenceIds: readonly string[];
  readonly resources: ExecutionResourcePolicy;
  readonly rewardStoreComparison: ExecutionRewardStoreComparison;
  readonly olympusAetos?: ExecutionOlympusAetos;
  readonly startState?: ExecutionStartState;
  readonly guideIcons: ExecutionGuideIcons;
  readonly occurrences: readonly ExecutionOccurrence[];
}

/**
 * The native reward stores every room exit compares with its beforeRoomExit
 * frame, each with the reward types the planner and native count alike: a type
 * the store also declares for another route is left out, since native keeps
 * such entries from every fill and no draw takes them, and Secrets, which every
 * offered Chaos gate draws, is never compared. The frame's counts are summed by
 * type over `RewardStoreData[name]`.
 */
export type ExecutionRewardStoreComparison = readonly {
  readonly name: string;
  readonly rewardTypes: readonly string[];
}[];

export interface ExecutionAssemblerInput {
  readonly assembly: ProjectEvaluationAssembly;
  /** Catalog-backed admission remains the owner of Dream itinerary legality. */
  readonly catalog: Catalog;
  /** Whether internal-stage run modifiers take part in publication; absent, they are ignored. */
  readonly internalRunModifiers?: boolean;
}

export interface ExecutionCompilerInput {
  readonly product: ExecutionSemanticProduct;
  /** The project's name, carried for display only. */
  readonly displayName?: string;
}

export interface ExecutionCompilerError extends Error {
  readonly code:
    | 'notEligible'
    | 'unsupportedRoute'
    | 'unsupportedExtent'
    | 'openingMissing'
    | 'openingSelectionMissing'
    | 'executionCoverageMissing'
    | 'startPointIneligible';
  /** Why the authored start point cannot start the run; present exactly for `startPointIneligible`. */
  readonly startPointReason?: StartInstallationUnavailableReason;
}
