import type {
  EncounterDefinition,
  EncounterEnvelopeKind,
  EncounterGate,
  EncounterSlotActivation,
  EncounterPhaseKind,
  GeneratedEncounterSelection,
  InfiniteRosterSelection,
  NpcShoppingProtection,
} from '@run-planner/engine/catalog-schema';
import type { RequirementExpression } from '@run-planner/engine/requirements';
import type { RawCountedRewardBinding } from '../rewards/types';

export interface RawEncounterRewardWheelAttachment {
  readonly kind: 'rewardWheel';
  readonly key: string;
  readonly reward: RawCountedRewardBinding;
  readonly defaultStoreKey: string;
  readonly offerKeys: readonly string[];
  readonly offerCount: {
    readonly min: number;
    readonly max: number;
    readonly defaultValue: number;
  };
  readonly picked: 'exactlyOne';
}

export interface RawEncounterLocalRewardAttachment {
  readonly kind: 'localReward';
  readonly groupKey: string;
  readonly slotKey: string;
}

export interface RawEncounterEnvelopeSlotDeclaration {
  readonly key: string;
  readonly activation: EncounterSlotActivation;
  readonly activationRequirement?: RequirementExpression;
  readonly rewardAttachment?: RawEncounterLocalRewardAttachment | RawEncounterRewardWheelAttachment;
  /** The slot whose encounter's money store this slot's kills drain; absent, its own. */
  readonly moneyStoreSlotKey?: string;
}

export interface RawEncounterEnvelopeDeclaration {
  readonly key: string;
  readonly kind: EncounterEnvelopeKind;
  readonly slots: readonly RawEncounterEnvelopeSlotDeclaration[];
}

/**
 * The encounter's trigger script, each value cited to its game line. Absent
 * values are the game default: `StartEncounter` starts combat itself
 * (RoomLogic.lua:1856-1859) and nothing else applies.
 */
export interface RawEncounterScriptDeclaration {
  readonly gate?: EncounterGate;
  readonly waitReadyBeforeEnd?: true;
  /** A fight a row's press begins and starts, with no end effects; absent for the room's own encounters. */
  readonly press?: {
    readonly records: boolean;
    readonly generatedAt: 'entry' | 'start';
  };
}

export interface RawEncounterDefinitionDeclaration {
  readonly key: string;
  readonly label: string;
  readonly kind: EncounterPhaseKind;
  readonly script?: RawEncounterScriptDeclaration;
  readonly countsEncounterDepth: boolean;
  /** Exact encounter-level policy for advancing delayed Hermes Shrine delivery uses. */
  readonly advancesHermesShrineDeliveryUses?: boolean;
  readonly canEncounterSkip?: boolean;
  readonly blocksFigLeaf?: boolean;
  readonly blocksGorgon?: boolean;
  readonly hostsGorgon?: boolean;
  readonly aetosWaves?: readonly number[];
  readonly skipEndEncounterEffects?: boolean;
  /** Native `SkipBossTraits`: a boss fight that runs no post-boss effects. */
  readonly skipBossTraits?: true;
  readonly blocksKeepsakeSelectionKeys?: readonly string[];
  readonly requirements?: RequirementExpression;
  readonly enemyTriggeredIntroduction?: boolean;
  readonly sequenceEffect?: { readonly kind: 'terminateSuffix' };
  readonly npcPresentationKey?: string;
  readonly npcShoppingProtection?: NpcShoppingProtection;
  readonly hostsNpcShoppingEvents?: boolean;
  readonly traitOfferProducer?: {
    readonly kind: 'traitOffer';
    readonly giverKey: string;
  };
  /** A required interaction using the phase's ordinary interactEncounter action. */
  readonly requiresInteraction?: boolean;
  /** F/G event contact retains its draw but disables its canonical acquisition. */
  readonly suppressesIncomingReward?: boolean;
  /** The encounter spawns the room reward before its combat rather than after it. */
  readonly createsIncomingRewardAtStart?: boolean;
  /** The room reward this encounter spawns can never be duplicated (Sea Star). */
  readonly incomingRewardCannotDuplicate?: true;
  /**
   * A kill-contest bet on the encounter's end: the bet is the held gold up to
   * `maxBet`; a win pays it times the money multiplier, a loss takes it.
   */
  readonly goldBet?: { readonly maxBet: number };
  /** Native money store, drawn when native generates the encounter (RunLogic.lua:1186-1190). */
  readonly moneyStore?: EncounterDefinition['moneyStore'];
  readonly killBounty?: EncounterDefinition['killBounty'];
  /** Closed policy owned by the one ordinary Nemesis random-event identity. */
  readonly nemesisRandomEvent?: {
    readonly freeItem: {
      /** The conversation sets that open this family. */
      readonly textLines: readonly string[];
      readonly resultRewardTypes: readonly [
        'EmptyMaxHealthDrop',
        'HealDrop',
        'LastStandDrop',
        'ArmorBoost',
      ];
      readonly conditionalResultRewardType: 'LastStandDrop';
      readonly response: 'none';
      readonly pickupRequired: false;
    };
    readonly goldTrade: {
      /** The conversation sets that open this family. */
      readonly textLines: readonly string[];
      readonly variants: readonly {
        readonly rewardType: string;
        readonly enteredBiome: { readonly min?: number; readonly max?: number };
        readonly requirement: 'none' | 'pomLegal' | 'hammerEarlyOrLate';
        /** Gold paid on accept, an integer drawn evenly from `min..max`. */
        readonly goldCost: { readonly min: number; readonly max: number };
      }[];
      readonly response: readonly ['accept', 'decline'];
      readonly pickupRequiredOnAccept: true;
    };
    readonly damageTrade: {
      /** The conversation sets that open this family. */
      readonly textLines: readonly string[];
      readonly variants: readonly {
        readonly rewardType: string;
        readonly enteredBiome: { readonly min?: number; readonly max?: number };
        readonly requirement: 'none' | 'pomLegal' | 'talentLegal';
      }[];
      /** Held traits that make her damage lines ineligible (`NoHitShieldAvailable`). */
      readonly unavailableWhileHeldTraitKeys: readonly string[];
      readonly response: readonly ['accept', 'decline'];
      readonly pickupRequiredOnAccept: true;
    };
    readonly traitTrade: {
      /** The conversation sets that open this family. */
      readonly textLines: readonly string[];
      readonly response: readonly ['accept', 'decline'];
      readonly pickupRequiredOnAccept: true;
      readonly fixedResultRewardType: 'RoomMoneyTripleDrop';
      readonly traitSelection: 'eligibleGodTraitCommonPriority';
    };
    readonly damageContest: {
      /** The conversation sets that open this family. */
      readonly textLines: readonly string[];
      readonly successResultRewardTypes: readonly [
        'MaxHealthDrop',
        'MaxManaDrop',
        'StackUpgrade',
        'RoomMoneyDrop',
        'TalentDrop',
      ];
      readonly failureResultRewardType: 'RoomRewardConsolationPrize';
      readonly response: 'none';
      /** Only LootData results drop through `CreateLoot`, which gates the exit. */
      readonly requiredResultRewardTypes: readonly ['StackUpgrade'];
    };
    readonly hOptionalCapacityReservation: 1;
  };
  /** Closed native encounter-customization domains. Absence means no planner control. */
  readonly customization?: readonly RawEncounterCustomizationDecisionDeclaration[];
  /** Native SpawnWaves of an all-fixed combat identity, in wave order. */
  readonly fixedRoster?: readonly (readonly RawEncounterFixedSpawn[])[];
  /** A miniboss or boss encounter's own enemies, the boss among them. */
  readonly bossRoster?: RawBossRosterDeclaration;
}

/** A miniboss or boss encounter's spawned and pre-placed enemies in native order. */
export interface RawBossRosterDeclaration {
  readonly waves: readonly (readonly RawBossRosterSpawn[])[];
  /** Random spawn picks, each one option by weight, fielded after the waves. */
  readonly choices?: readonly (readonly {
    readonly weight: number;
    readonly spawns: readonly RawBossRosterSpawn[];
  }[])[];
  /** The encounter's `WipeEnemiesOnKill` enemy. */
  readonly wipedByEnemyKey?: string;
}

export interface RawBossRosterSpawn {
  readonly enemyKey: string;
  readonly count: number;
  /** Spawns from an egg the player may kill before it hatches. */
  readonly hatched?: true;
}

/** One native fixed spawn: an enemy identity declared by a generated pool and its count. */
export interface RawEncounterFixedSpawn {
  readonly enemyKey: string;
  readonly count: number;
}

export interface RawEncounterCustomizationChoice {
  readonly key: string;
  readonly label: string;
  /** The native result identity consumed by the downstream Boss adapter. */
  readonly nativeId: string;
  readonly excludedRouteKeys?: readonly string[];
}

export type RawEncounterCustomizationDecisionDeclaration =
  | {
      readonly key: string;
      readonly label: string;
      readonly selection: GeneratedEncounterSelection;
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly selection: {
        readonly kind: 'single';
        readonly choices: readonly RawEncounterCustomizationChoice[];
      };
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly selection: {
        readonly kind: 'orderedPrefix';
        readonly choices: readonly RawEncounterCustomizationChoice[];
        readonly maximumLength: 2;
      };
    }
  | {
      readonly key: string;
      readonly label: string;
      /** Native inclusive cocoon-count draw bounds for combat setup. */
      readonly selection: {
        readonly kind: 'cocoonCount';
        readonly minimum: number;
        readonly maximum: number;
      };
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly selection: InfiniteRosterSelection;
    }
  | {
      readonly key: string;
      readonly label: string;
      readonly selection: { readonly kind: 'cocoonRewardPoint' };
    };

export interface RawEncounterSetDeclaration {
  readonly key: string;
  readonly encounterDefinitionKeys: readonly string[];
  readonly defaultAuthoringProfileKey: string;
  /**
   * Authored choices whose exact game definition is selected from the
   * currently eligible member at encounter preparation time.
   */
  readonly authoringProfiles?: readonly {
    readonly key: string;
    readonly encounterDefinitionKeys: readonly string[];
    readonly label?: string;
    readonly routeKeys?: readonly string[];
    readonly resolution?:
      | { readonly kind: 'direct'; readonly encounterDefinitionKey: string }
      | {
          readonly kind: 'rewardContext';
          readonly firstBiomeEncounterDefinitionKey?: string;
          /** Route-specific first-biome identity; it wins over the default on that route. */
          readonly firstBiomeEncounterDefinitionKeyByRoute?: Readonly<Record<string, string>>;
          readonly defaultEncounterDefinitionKey: string;
          readonly encounterDefinitionKeyByRewardType: Readonly<Record<string, string>>;
        };
  }[];
}

export type RawEncounterSlotBinding =
  | {
      readonly slotKey: string;
      readonly kind: 'set';
      readonly encounterSetKey: string;
    }
  | {
      readonly slotKey: string;
      readonly kind: 'fixed';
      readonly encounterDefinitionKey: string;
      readonly rivalsEncounterDefinitionKey?: string;
      readonly shadowEncounterDefinitionKey?: string;
    };

/**
 * One enemy's native `MoneyDropOnDeath` as its `InheritFrom` chain resolves
 * it: a parcel's value is either `ValuePerDifficulty` times the enemy's
 * `DifficultyRating` up to that times `ValuePerDifficultyMaxValueVariance`, or
 * a fixed `MinValue`..`MaxValue`.
 */
export type RawEnemyGoldDropDeclaration =
  | {
      readonly key: string;
      readonly kind: 'parcel';
      readonly chance: number;
      readonly minParcels: number;
      readonly maxParcels: number;
      readonly value:
        | {
            readonly kind: 'perDifficulty';
            readonly valuePerDifficulty: number;
            readonly maxValueVariance: number;
            readonly difficultyRating: number;
          }
        | { readonly kind: 'fixed'; readonly min: number; readonly max: number };
    }
  | {
      readonly key: string;
      readonly kind: 'unitGroup';
      readonly unitKey: string;
      readonly size: number;
    }
  | { readonly key: string; readonly kind: 'none' };
