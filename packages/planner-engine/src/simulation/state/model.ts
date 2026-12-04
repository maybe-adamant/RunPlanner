import type { Catalog } from '../../catalog-schema';
import type { TraitOfferOwnerAddress } from '../../authored-project/addresses';
import type {
  HermesDeliveryDueContact,
  HermesDeliveryObligation,
} from '../../authored-project/hermes-shrine-delivery';
import type { ResolvedRoutePosition } from '../../authored-project/route-context';
import type {
  ProducerLifecyclePointKey,
  RewardBagState,
  RewardHistoryState,
  RewardKernelFacts,
  ResourceAmounts,
  ShopGenerationWitness,
} from '../../reward-kernel';
import type { CanonicalShopOffer } from '../materialization';
import type { ArcanaFearState } from '../arcana-fear';
import type { StygianWellRunState } from '../commerce/stygian-well';
import type { HistoryStateView } from '../history';
import type { HexProgressState } from '../hex-progress';
import type { KeepsakeState } from '../keepsakes/state';
import type { TraitHistoryState } from '../traits';
import type { RoomDeparture } from '../room-layout/derivation';

export interface SimulationEquipmentState {
  readonly weaponKey: string;
  /** Null for a fresh profile's aspectless Staff. */
  readonly aspectKey: string | null;
  /** The profile's equipped familiar; a fresh profile has none. */
  readonly familiarKey: string | null;
}

export interface PendingShopTravelRefillState {
  readonly sourceOfferKey: string;
  readonly slotIndex: number;
  readonly rewardTypes: readonly string[];
  readonly excludedNames: ReadonlySet<string>;
  /** Frozen immediately after the triggering purchase; never recompute on resume. */
  readonly generationFacts: RewardKernelFacts;
}

export type PendingShopPaidOffer = Omit<CanonicalShopOffer, 'offerOrigin'> & {
  readonly offerOrigin: TraitOfferOwnerAddress;
  /** The bought item's build: its Shop room's facts and the item's own override. */
  readonly offerBuild?: import('../traits/offer-build').TraitOfferBuild | undefined;
};

export interface PendingShopGoldMaterialization {
  readonly sourceOfferKey: string;
  readonly roleBindings: readonly {
    readonly role: string;
    readonly lifecyclePoint: ProducerLifecyclePointKey;
  }[];
  readonly sourceOffer: PendingShopPaidOffer;
}

export interface PendingShopState {
  readonly profileKey: string;
  readonly witness: ShopGenerationWitness;
  readonly remainingSlotIndexes?: readonly number[];
  readonly firstNormalPurchaseSeen?: boolean;
  readonly travelRefill?: PendingShopTravelRefillState;
  readonly goldMaterialization?: PendingShopGoldMaterialization;
}

export type { HermesDeliveryObligation, HermesDeliveryDueContact };

/** A branch's open Shrine order: the obligation plus the encounter uses left before it falls due. */
export interface PendingHermesShrineDelivery extends HermesDeliveryObligation {
  readonly remainingUses: number;
}

/** The state substates native trait-offer generation reads when a loot's options are built. */
export interface PendingTraitOfferContext {
  readonly traitHistory: TraitHistoryState;
  readonly arcanaFear: ArcanaFearState;
  readonly keepsakes: KeepsakeState;
  readonly equipment: SimulationEquipmentState;
  readonly stygianWell: StygianWellRunState;
  readonly rewardHistory: RewardHistoryState;
  readonly hexProgress: HexProgressState;
}

/**
 * A spawned, unopened loot: the build in force and the state it was built
 * from. An open rebuild reads the state where the screen opens instead.
 */
export interface PendingTraitOfferRecord {
  readonly context: PendingTraitOfferContext;
  readonly build: import('../traits/offer-build').TraitOfferBuildKind;
  /** Present only while the spawn build is in force. */
  readonly spawnArguments?: import('../traits/offer-build').TraitOfferSpawnArguments;
  readonly marks?: import('../traits/offer-build').TraitOfferMarks;
  /**
   * The states of the loot's builds before the one `context` holds, oldest
   * first; absent before its first rebuild. Its close spends from the flags of
   * every build since spawn.
   */
  readonly earlierBuilds?: readonly PendingTraitOfferContext[];
}

export interface SimulationState {
  readonly equipment: SimulationEquipmentState;
  readonly reached: {
    readonly routePosition: ResolvedRoutePosition;
    readonly historyView: HistoryStateView;
  };
  readonly bags: Readonly<Record<string, RewardBagState>>;
  readonly rewardPriorities: readonly string[];
  readonly hexProgress: HexProgressState;
  readonly rewardHistory: RewardHistoryState;
  readonly traitHistory: TraitHistoryState;
  readonly arcanaFear: ArcanaFearState;
  readonly keepsakes: KeepsakeState;
  readonly pendingShops: Readonly<Record<string, PendingShopState>>;
  readonly pendingHermesShrineDeliveries: Readonly<Record<string, PendingHermesShrineDelivery>>;
  readonly stygianWell: StygianWellRunState;
  readonly rewardLookups: Readonly<Record<string, readonly string[]>>;
  /**
   * Transient per-map offered rewards from the transition that reached this
   * room; see `state/offered-rewards.ts`. Sorted and deduplicated so branch
   * equivalence compares the set rather than a generation order.
   */
  readonly offeredRewardTypes: readonly string[];
  /** Unopened trait-bearing loot by room, then by trait-offer or Pom address. */
  readonly pendingTraitOffers: Readonly<
    Record<string, Readonly<Record<string, PendingTraitOfferRecord>>>
  >;
  /** Uncollected resource objects' stored amounts by room, then by object role. */
  readonly pendingResourcePickups: Readonly<
    Record<string, Readonly<Record<string, ResourceAmounts>>>
  >;
  /**
   * Spawned objects Forfeit replaced as they spawned, by room, then by object
   * role: what each role is realized as. Absent while none is uncollected.
   */
  readonly forfeitedPickups?: Readonly<
    Record<string, Readonly<Record<string, import('../../reward-kernel').ConcreteAcquisitionEvent>>>
  >;
  /** The room last left, whose exit the next room's flip and entry read; absent at run start. */
  readonly lastDeparture?: RoomDeparture;
}

export function createEmptyRewardLookups(
  catalog: Catalog,
): Readonly<Record<string, readonly string[]>> {
  return Object.freeze(
    Object.fromEntries(
      catalog.biomeLayouts.values.flatMap((layout) =>
        layout.progression.kind === 'hub'
          ? [[layout.progression.rewardLookup.key, Object.freeze([])] as const]
          : [],
      ),
    ),
  );
}
