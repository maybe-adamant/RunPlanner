import type { TraitOfferBuild } from '../../traits/offer-build';
import type {
  AcquisitionSiteAddress,
  SemanticAddress,
  TraitOfferOwnerAddress,
} from '../../../authored-project/addresses';
import type { AuthoredRewardState } from '../../../authored-project/model';
import type { PickupProperties } from '../../../authored-project/acquisition/pickup-properties';
import type { ResolvedRewardOffer } from '../../../reward-kernel';
import type { CanonicalResolvedIncomingReward } from '../../materialization';
import type { ResolvedAcquisitionSource } from '../model';

export interface AcquisitionSource {
  readonly origin: TraitOfferOwnerAddress;
  readonly offer: ResolvedRewardOffer;
  /** The pair-member role its room takes; a pair's remainder role resolves by it. */
  readonly takenPairRole?: string;
  readonly producerLifecycleKey: string;
  readonly resolvedStoreKey?: string;
  /** Exact generated-parent provenance; consumers must never recover this from encoded keys. */
  readonly producer?: ResolvedAcquisitionSource['producer'];
  readonly producerKind?: CanonicalResolvedIncomingReward['producerKind'];
  /** The pickup's static properties, placed by its producer or carried from its parent. */
  readonly properties: PickupProperties;
  /**
   * Free god loot the game creates directly instead of giving it (Echo Last
   * Reward, Echo shop duplicate); its materialization spends no provider force.
   */
  readonly createdNotGiven?: true;
  /**
   * Whether this source presents a materialized reward screen the player can
   * act on. The Artificer publishes its replacement-reward domain only from
   * such a screen; a settlement request without one retains the unresolved
   * candidate alone. Every source declares this rule explicitly — it is never
   * inferred from whether some other optional description happens to be set.
   */
  readonly presentsMaterializedScreen: boolean;
  /** Set only by sources that enter the game's SpawnRoomReward Forfeit lane. */
  readonly roomRewardForfeitEligible?: true;
  readonly traitOffersByAcquisitionRole?: CanonicalResolvedIncomingReward['traitOffersByAcquisitionRole'];
  readonly levelResolutionsByAcquisitionRole?: CanonicalResolvedIncomingReward['levelResolutionsByAcquisitionRole'];
  readonly anvilResultsByAcquisitionRole?:
    import('../../../authored-project/model').AnvilResultsByAcquisitionRole | undefined;
  readonly hexActivationsByAcquisitionRole?:
    import('../../../authored-project/model').HexActivationsByAcquisitionRole | undefined;
  readonly dispositionByAcquisitionRole?: AuthoredRewardState['dispositionByAcquisitionRole'];
  /** Exact source-produced payload stored at the occurrence acquisition site. */
  readonly artificerReplacementByAcquisitionRole?: Readonly<
    Record<string, AuthoredRewardState | null>
  >;
  readonly artificerReplacementSiteByAcquisitionRole?: Readonly<
    Record<string, AcquisitionSiteAddress>
  >;
  /** Room-stored pickups this role's completed screen creates (Buried Treasure, Echo). */
  readonly screenProducedPickupsByAcquisitionRole?: Readonly<
    Record<string, readonly import('../../state/pending-resource-pickups').SpawnedPickup[]>
  >;
  /** Absent, the loot's builds read no room or source fact. */
  readonly offerBuild?: TraitOfferBuild | undefined;
  /** Owning Room Action supplied by the reached transition, never reconstructed later. */
  readonly timelineOwner?: SemanticAddress;
}

export function resolvedAcquisitionSource(source: AcquisitionSource): ResolvedAcquisitionSource {
  return Object.freeze({
    offer: source.offer,
    producerLifecycleKey: source.producerLifecycleKey,
    ...(source.resolvedStoreKey === undefined ? {} : { resolvedStoreKey: source.resolvedStoreKey }),
    ...(source.producer === undefined ? {} : { producer: source.producer }),
  });
}
