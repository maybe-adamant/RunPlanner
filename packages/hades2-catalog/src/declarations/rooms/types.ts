import type {
  AuthoredFieldDescriptor,
  ExitBehavior,
  FieldsSpatialDeclaration,
  RequiredRoomObjectDescriptor,
  RoomCaps,
  RoomCounterEffects,
  RoomForce,
  RoomKind,
  RoomMode,
  RoomStructuralTag,
  HERMES_SHRINE_SHOP_PROFILE_KEY,
  STYGIAN_WELL_SHOP_PROFILE_KEY,
} from '@run-planner/engine/catalog-schema';
import type { EnteredRewardStoreHistoryPolicy } from '@run-planner/engine/reward-kernel';
import type { RequirementExpression } from '@run-planner/engine/requirements';
import type { RawEncounterSlotBinding } from '../encounters/types';
import type { RawCountedRewardBinding, RawRewardProducerBinding } from '../rewards/types';

export interface RawEntryContextualEncounterRule {
  readonly routeKey: 'Dream' | 'FreshFile';
  readonly position: 'every' | 'first';
  readonly encounterDefinitionKey: string;
}

/** Raw declaration override for a room-owned non-incoming reward group. */
export interface RawRoomOfferRewardBinding {
  readonly kind: 'localRewardGroup';
  readonly groupKey: string;
}

export type RawPrebossBatchPolicy =
  | {
      readonly kind: 'takeOverNormalDoors';
      readonly remainingOffers:
        | { readonly kind: 'none' }
        | { readonly kind: 'counted'; readonly reward: RawCountedRewardBinding };
    }
  | { readonly kind: 'retainNormalPeers' };

export type RawLocalChildDescriptor =
  | {
      readonly key: string;
      readonly kind: 'boundedRewardSlots';
      /** Optional declaration-owned capability for a projected offer surface. */
      readonly offerRewardCapability?: 'fieldsCages';
      readonly slotKeys: readonly string[];
      readonly rawCapacity: number;
      readonly maxActiveSlots: number;
      readonly reward: RawCountedRewardBinding;
      readonly fields: readonly AuthoredFieldDescriptor[];
    }
  | {
      readonly key: string;
      readonly kind: 'fixedRoomSlots';
      readonly slots: readonly {
        readonly slotKey: string;
        readonly roomGameName: string;
        readonly physicalDoorId: number;
        readonly availabilityRank: number;
        /** The side door's place in its room's map, a cell of a 3×3 grid. */
        readonly guidePosition: import('@run-planner/engine/catalog-schema').DoorGuidePosition;
      }[];
      readonly rewardGeneration: 'nativeDoorOrder';
      readonly fields: readonly AuthoredFieldDescriptor[];
    };

export interface RawRoomExitDeclaration {
  readonly index: number;
  readonly type: string;
  /** This room's physical door denies the reroll its exit type allows. */
  readonly allowReroll?: false;
  /** This room's door obstacle hides or shows its preview unlike its exit type's. */
  readonly previewHiddenInGame?: boolean;
  /** This room's door obstacle draws no default arrow although its exit type's does. */
  readonly previewDefaultArrow?: null;
  /** This exit's map door and the `HeroStart` it is one place with for planning. */
  readonly standsAtHeroStart?: { readonly doorId: number; readonly heroStartId: number };
}

export interface RawExitTypeDeclaration {
  readonly key: string;
  readonly compatibilityPolicyKey: string;
  readonly behavior?: ExitBehavior;
}

export interface RawZagreusContractAdditionalExitDeclaration {
  readonly kind: 'zagreusContract';
  readonly key: 'zagreusContract';
  readonly exitType: string;
  readonly targetRoomGameName: string;
  readonly maxEnteredThisRoute: number;
  readonly requirement?: RequirementExpression;
}

export interface RawChaosAdditionalExitDeclaration {
  readonly kind: 'chaos';
  readonly key: 'chaos';
  readonly exitType: string;
  readonly canHost: boolean;
  readonly canSpawn: boolean;
  readonly requirement?: RequirementExpression;
}

export type RawAdditionalExitDeclaration =
  RawZagreusContractAdditionalExitDeclaration | RawChaosAdditionalExitDeclaration;

/** The room a route's save profile realizes instead; it has no lifecycle profile. */
export interface RawRoomRouteOverlay {
  readonly routeKey: 'FreshFile';
  readonly label: string;
  readonly kind: RoomKind;
  readonly mode: RoomMode;
  readonly incomingReward: RawRewardProducerBinding;
  readonly encounterSlotBindings: readonly RawEncounterSlotBinding[];
}

export interface RawRoomDeclaration {
  readonly cocoonRewardPointIds?: readonly number[];
  readonly gameName: string;
  readonly label: string;
  readonly roomSetKey: string;
  readonly kind: RoomKind;
  readonly mode: RoomMode;
  readonly lifecycleProfileKey?: string;
  readonly structuralTags: readonly RoomStructuralTag[];
  readonly exits: readonly RawRoomExitDeclaration[];
  readonly additionalExits?: readonly RawAdditionalExitDeclaration[];
  readonly incomingReward: RawRewardProducerBinding;
  readonly entryContextualEncounterRules?: readonly RawEntryContextualEncounterRule[];
  readonly routeOverlays?: readonly RawRoomRouteOverlay[];
  /** Native `ForcedReward` drop and `CanSpawnDreamReward` of a boss room. */
  readonly requiredReward?: {
    readonly dropKey: string;
    readonly canSpawnDreamReward?: true;
  };
  /** Optional override for a bounded local reward group exposed by this room. */
  readonly offerRewardBinding?: RawRoomOfferRewardBinding;
  /** The game room flag that suppresses Gift trait offers in this room. */
  readonly blockGiftBoons?: boolean;
  /** The game room flag that suppresses Gorgon Amulet in this room. */
  readonly blocksGorgon?: boolean;
  /** Native RoomData `NextRoomSet`, declared or inherited; native biome depth counts from it. */
  readonly nextRoomSet?: boolean;
  /** RoomData `HideRewardPreview`, a door arrow into the room and `UseDefaultRewardPreview`. */
  readonly doorPreview?: import('@run-planner/engine/catalog-schema').RoomDoorPreview;
  /** Native RoomData `NoReroll`, declared or inherited. */
  readonly noReroll?: boolean;
  /** Native RoomData `ForceDoorAllowReroll`, declared or inherited. */
  readonly forceDoorAllowReroll?: boolean;
  /** The native return door fills a placeholder; its room set follows the room's template. */
  readonly phantomExit?: true;
  readonly hasKeepsakeRack?: boolean;
  readonly keepsakeRackExcludedRouteKeys?: readonly string[];
  readonly hasRequiredFountain?: boolean;
  readonly purgingPool?: {
    readonly slotKeys: readonly ['left', 'middle', 'right'];
    readonly excludedRouteKeys?: readonly string[];
    readonly screenReroll: boolean;
  };
  /** Exact installed `ChallengeSwitchBase` anchors available to competing secret spawns. */
  readonly challengeSwitchAnchorCount?: number;
  /** Exact installed `SecretPoint` anchors for forced Chaos gates. */
  readonly secretPointAnchorCount?: number;
  /** Exact declaration-owned Surface Shop chance and forced status. */
  readonly surfaceShop?: {
    readonly profileKey: typeof HERMES_SHRINE_SHOP_PROFILE_KEY;
    readonly spawnChance: number;
    readonly forced?: true;
  };
  readonly roomShop?: {
    readonly profileKey: typeof STYGIAN_WELL_SHOP_PROFILE_KEY;
    readonly spawnChance: number;
    readonly forced?: true;
    readonly excludedRouteKeys?: readonly string[];
  };
  readonly boonRarityOverride?: import('@run-planner/engine/catalog-schema').BoonRarityOverride;
  /** Source `ForceLootTableFirstRun`/`ForceCommonLootFirstRun` for the route with no completed run. */
  readonly firstRunOffer?: import('@run-planner/engine/catalog-schema').FirstRunTraitOfferRule;
  /** Source `SpawnErisForCurse` in `StartUnthreadedEvents`, reachable only on this route. */
  readonly erisHost?: import('@run-planner/engine/catalog-schema').ErisHostDeclaration;
  readonly prebossBatchPolicy?: RawPrebossBatchPolicy;
  readonly forcedRewardStoreKey?: string;
  readonly individualRewardStoreKey?: string;
  readonly enteredRewardStoreHistory: EnteredRewardStoreHistoryPolicy;
  readonly encounterEnvelopeKey: string;
  /** Exact native carriers for a zero-slot envelope; they have no planner lifecycle effects. */
  readonly unmodeledEncounterKeys?: readonly string[];
  /** Exact room-level policy for temporary Hammer encounter uses. */
  readonly advancesExperimentalHammerUses: boolean;
  /** Source `IgnoreEncounterUses`; suppresses encounter-counted end effects. */
  readonly ignoreEncounterUses?: boolean;
  /** Exact room-level policy for advancing delayed Hermes Shrine delivery uses. */
  readonly advancesHermesShrineDeliveryUses?: boolean;
  /** Source `SkipRoomsPerUpgrade`, used by Steady Growth at end effects. */
  readonly skipRoomsPerUpgrade?: boolean;
  /** Source `SkipTimedDropResources`, used by declaration-clocked timed pickups. */
  readonly skipTimedDropResources?: boolean;
  /** Source `SkipTimedDropResourceInDream`, used by declaration-clocked timed pickups. */
  readonly skipTimedDropResourcesInDream?: boolean;
  readonly encounterSlotBindings: readonly RawEncounterSlotBinding[];
  readonly counters?: Omit<RoomCounterEffects, 'resetsBiomeDepthCache'>;
  readonly caps: RoomCaps;
  /** Exact source-backed point support, declared beside this room literal. */
  readonly resourcePointSupport: import('@run-planner/engine/catalog-schema').ResourcePointSupport;
  readonly eligibility?: RequirementExpression;
  readonly force?: RoomForce;
  readonly requiredObjects?: readonly RequiredRoomObjectDescriptor[];
  readonly localChildren?: readonly RawLocalChildDescriptor[];
  readonly fieldsOptionalRewards?: {
    readonly key: 'optionalRewards';
    readonly optionalRewardCapacity: number;
    readonly reward: RawCountedRewardBinding;
  };
  readonly fieldsSpatial?: FieldsSpatialDeclaration;
  readonly infernalContractReward?: {
    readonly entryKey: 'infernalContractReward';
    readonly producerLifecycleKey: string;
    readonly rewardTypes: readonly [string, string, string, string, string];
  };
}
