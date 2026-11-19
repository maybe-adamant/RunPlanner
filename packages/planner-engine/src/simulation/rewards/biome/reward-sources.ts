import {
  createAcquisitionEntryAddress,
  semanticAddressKey,
  type AcquisitionEntryAddress,
  type AcquisitionSiteAddress,
  type TraitOfferOwnerAddress,
} from '../../../authored-project/addresses';
import type { AuthoredRewardState } from '../../../authored-project/model';
import { parseClockedTraitGeneratedPickupEntryKey } from '../../../authored-project/acquisition/pickup-producers';
import {
  acquisitionSiteStorageKey,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  parseArtificerReplacementEntryKey,
} from '../../../authored-project/acquisition/artificer';
import type { CanonicalAuthoredRoom } from '../../materialization';
import type { Catalog } from '../../../catalog-schema';
import {
  pickupPropertiesIn,
  type PickupProperties,
} from '../../../authored-project/acquisition/pickup-properties';
import { TRAVEL_DEAL_REFILL_ENTRY_KEY } from '../../../authored-project/shop';

function canonicalRewardState(reward: {
  readonly offer: AuthoredRewardState['offer'];
  readonly traitOffersByAcquisitionRole?: AuthoredRewardState['traitOffersByAcquisitionRole'];
  readonly levelResolutionsByAcquisitionRole?: AuthoredRewardState['levelResolutionsByAcquisitionRole'];
  readonly hexActivationsByAcquisitionRole?: AuthoredRewardState['hexActivationsByAcquisitionRole'];
  readonly dispositionByAcquisitionRole?: AuthoredRewardState['dispositionByAcquisitionRole'];
}): AuthoredRewardState {
  return Object.freeze({
    offer: reward.offer,
    traitOffersByAcquisitionRole: reward.traitOffersByAcquisitionRole ?? Object.freeze({}),
    ...(reward.levelResolutionsByAcquisitionRole === undefined
      ? {}
      : { levelResolutionsByAcquisitionRole: reward.levelResolutionsByAcquisitionRole }),
    ...(reward.hexActivationsByAcquisitionRole === undefined
      ? {}
      : { hexActivationsByAcquisitionRole: reward.hexActivationsByAcquisitionRole }),
    dispositionByAcquisitionRole: reward.dispositionByAcquisitionRole ?? Object.freeze({}),
  });
}

interface CanonicalRewardSource {
  readonly owner: TraitOfferOwnerAddress;
  readonly reward: AuthoredRewardState;
  readonly producerLifecycleKey?: string;
}

function canonicalRewardSources(room: CanonicalAuthoredRoom): readonly CanonicalRewardSource[] {
  const candidates: CanonicalRewardSource[] = [];
  if (room.incomingReward !== undefined)
    candidates.push({
      owner: room.incomingReward.origin,
      reward: canonicalRewardState(room.incomingReward),
      producerLifecycleKey: room.incomingReward.producerLifecycleKey,
    });
  for (const reward of [...(room.localRewards ?? []), ...(room.fieldsOptionalRewards ?? [])])
    candidates.push({
      owner: reward.origin,
      reward: canonicalRewardState(reward),
      producerLifecycleKey: reward.producerLifecycleKey,
    });
  for (const wheel of room.rewardWheels ?? [])
    for (const reward of wheel.offers)
      candidates.push({
        owner: reward.origin,
        reward: canonicalRewardState(reward),
        producerLifecycleKey: wheel.producerLifecycleKey,
      });
  if (room.entryState?.kind === 'shop')
    for (const reward of room.entryState.offers)
      candidates.push({ owner: reward.offerOrigin, reward: canonicalRewardState(reward) });
  for (const site of Object.values(room.acquisitionSites))
    for (const [entryKey, reward] of Object.entries(site.entries)) {
      if (reward === null) continue;
      // A clocked trait pickup has no producer site; its declarations share one
      // lifecycle. The Artificer spawns its replacement as a room reward.
      const producerLifecycleKey =
        site.address.pointKey === 'roomExit' &&
        parseClockedTraitGeneratedPickupEntryKey(entryKey) !== undefined
          ? 'GeneratedTraitPickup'
          : parseArtificerReplacementEntryKey(entryKey) !== undefined
            ? 'RoomReward'
            : room.pickupProducers?.find((producer) => producer.siteKey === site.address.pointKey)
                ?.producerLifecycleKey;
      candidates.push({
        owner: createAcquisitionEntryAddress(site.address, entryKey),
        reward,
        ...(producerLifecycleKey === undefined ? {} : { producerLifecycleKey }),
      });
    }
  return candidates;
}

/** Resolves one canonical authored source for a generated acquisition site. */
export function canonicalArtificerSource(
  room: CanonicalAuthoredRoom,
  sourceKey: string,
): CanonicalRewardSource | undefined {
  return canonicalRewardSources(room).find(
    (candidate) => semanticAddressKey(candidate.owner) === sourceKey,
  );
}

/** The static properties of one canonical room owner's pickup. */
export function canonicalPickupProperties(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  owner: TraitOfferOwnerAddress,
): PickupProperties {
  const sources = new Map(
    canonicalRewardSources(room).map((source) => [semanticAddressKey(source.owner), source]),
  );
  const shop = room.entryState?.kind === 'shop' ? room.entryState : undefined;
  return pickupPropertiesIn(
    catalog,
    {
      gameName: room.gameName,
      sellsEntry: (entryKey) =>
        shop !== undefined &&
        (shop.offers.some((offer) => offer.offerKey === entryKey) ||
          (entryKey === TRAVEL_DEAL_REFILL_ENTRY_KEY && shop.travelDealRefill !== undefined)),
      source: (ownerKey) => sources.get(ownerKey),
      producerLifecycleKey: (siteKey, entryKey) =>
        room.pickupProducers?.find(
          (producer) =>
            producer.siteKey === siteKey &&
            producer.pickups.some((pickup) => pickup.key === entryKey),
        )?.producerLifecycleKey,
    },
    owner,
  );
}

/** Where a room keeps each acquisition entry's Artificer replacement, and the reward it holds. */
export function canonicalArtificerReplacements(room: CanonicalAuthoredRoom): {
  readonly artificerReplacementFor: (
    source: AcquisitionEntryAddress,
    role: string,
  ) => AuthoredRewardState | null;
  readonly artificerReplacementSiteFor: (source: AcquisitionEntryAddress) => AcquisitionSiteAddress;
} {
  return Object.freeze({
    artificerReplacementFor: (source: AcquisitionEntryAddress, role: string) =>
      room.acquisitionSites[
        acquisitionSiteStorageKey(artificerAcquisitionSite(room.origin, source))
      ]?.entries[artificerReplacementEntryKey(source, role)] ?? null,
    artificerReplacementSiteFor: (source: AcquisitionEntryAddress) =>
      artificerAcquisitionSite(room.origin, source),
  });
}
