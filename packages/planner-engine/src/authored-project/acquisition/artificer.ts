import type { Catalog } from '../../catalog-schema';
import { locallyValidRewardOffers, type ResolvedRewardOffer } from '../../reward-kernel';
import type {
  AcquisitionEntryAddress,
  AcquisitionSiteAddress,
  OccurrenceAddress,
  SemanticAddress,
  TraitOfferOwnerAddress,
} from '../addresses';
import {
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  semanticAddressKey,
} from '../addresses';
import { ERIS_GIFT_SITE_KEY } from './eris-gift';
import { CHALLENGE_SWITCH_SITE_KEY } from './challenge-switch';
import { INFERNAL_CONTRACT_PEDESTAL_SITE_KEY } from '../infernal-contract-pedestal';

/** Collision-safe source-owned identity for the separately acquired replacement. */
export function artificerReplacementEntryKey(
  source: SemanticAddress | string,
  acquisitionRole: string,
): string {
  const sourceKey = typeof source === 'string' ? source : semanticAddressKey(source);
  return `artificer:${encodeURIComponent(sourceKey)}:${encodeURIComponent(acquisitionRole)}`;
}

export function parseArtificerReplacementEntryKey(
  key: string,
): { readonly sourceKey: string; readonly acquisitionRole: string } | undefined {
  if (!key.startsWith('artificer:')) return undefined;
  const separator = key.lastIndexOf(':');
  if (separator <= 'artificer:'.length) return undefined;
  try {
    return Object.freeze({
      sourceKey: decodeURIComponent(key.slice('artificer:'.length, separator)),
      acquisitionRole: decodeURIComponent(key.slice(separator + 1)),
    });
  } catch {
    return undefined;
  }
}

/** Exact occurrence-local site that stores one source's produced Artificer reward. */
export function artificerAcquisitionSite(
  occurrence: OccurrenceAddress,
  source: TraitOfferOwnerAddress,
): AcquisitionSiteAddress {
  if (occurrence.routeKey !== source.routeKey || occurrence.biomeKey !== source.biomeKey) {
    throw new Error('Artificer source is outside its occurrence biome');
  }
  return createAcquisitionSiteAddress(
    occurrence,
    `artificerSource:${encodeURIComponent(semanticAddressKey(source))}`,
  );
}

/** The occurrence-local entry that stores one source role's Artificer replacement. */
export function artificerReplacementEntryAddress(
  occurrence: OccurrenceAddress,
  source: TraitOfferOwnerAddress,
  acquisitionRole: string,
): AcquisitionEntryAddress {
  return createAcquisitionEntryAddress(
    artificerAcquisitionSite(occurrence, source),
    artificerReplacementEntryKey(source, acquisitionRole),
  );
}

/** The Artificer redraws from RunProgress without Devotion or Selene. */
export const ARTIFICER_INELIGIBLE_REWARD_TYPES: readonly string[] = Object.freeze([
  'Devotion',
  'SpellDrop',
]);

/** The reward types a replacement may take: RunProgress's, without Devotion or Selene. */
export function artificerReplacementRewardTypes(catalog: Catalog): readonly string[] {
  return Object.freeze(
    [
      ...new Set(
        (catalog.rewards.stores.byKey.RunProgress?.entries ?? []).map((entry) => entry.rewardType),
      ),
    ].filter((rewardType) => !ARTIFICER_INELIGIBLE_REWARD_TYPES.includes(rewardType)),
  );
}

/** Every offer a replacement may take, before the reached state judges it. */
export function artificerReplacementOffers(catalog: Catalog): readonly ResolvedRewardOffer[] {
  return Object.freeze(
    artificerReplacementRewardTypes(catalog).flatMap((rewardType) =>
      locallyValidRewardOffers(catalog.rewards, rewardType),
    ),
  );
}

/** Collision-safe persisted key for one exact occurrence-owned acquisition site. */
export function acquisitionSiteStorageKey(site: AcquisitionSiteAddress): string {
  return site.pointKey === 'roomExit' ||
    site.pointKey.startsWith('traitGenerated:') ||
    site.pointKey.startsWith('nemesisGenerated:') ||
    site.pointKey.startsWith('heraclesBounty:') ||
    site.pointKey === ERIS_GIFT_SITE_KEY ||
    site.pointKey === CHALLENGE_SWITCH_SITE_KEY ||
    site.pointKey === 'hermesShrineDelivery' ||
    site.pointKey === INFERNAL_CONTRACT_PEDESTAL_SITE_KEY ||
    site.pointKey.startsWith('seaStarDuplicate:')
    ? site.pointKey
    : semanticAddressKey(site);
}

/** Reattest one persisted occurrence-local site key at its owning occurrence. */
export function acquisitionSiteFromStorageKey(
  occurrence: OccurrenceAddress,
  storageKey: string,
): AcquisitionSiteAddress | undefined {
  if (storageKey === 'roomExit') return createAcquisitionSiteAddress(occurrence, 'roomExit');
  // Trait-generated sites are closed and reattested by the trait adapter/codec;
  // this parser only reconstructs the existing acquisition-site address.
  if (storageKey.startsWith('traitGenerated:'))
    return createAcquisitionSiteAddress(occurrence, storageKey);
  if (
    storageKey.startsWith('nemesisGenerated:') ||
    storageKey.startsWith('heraclesBounty:') ||
    storageKey === ERIS_GIFT_SITE_KEY ||
    storageKey === CHALLENGE_SWITCH_SITE_KEY
  )
    return createAcquisitionSiteAddress(occurrence, storageKey);
  if (storageKey === 'hermesShrineDelivery' || storageKey === INFERNAL_CONTRACT_PEDESTAL_SITE_KEY)
    return createAcquisitionSiteAddress(occurrence, storageKey);
  if (storageKey.startsWith('seaStarDuplicate:'))
    return createAcquisitionSiteAddress(occurrence, storageKey);
  try {
    const value: unknown = JSON.parse(storageKey);
    if (!Array.isArray(value) || value.length !== 5) return undefined;
    const [kind, routeKey, biomeKey, ownerKey, pointKey] = value;
    if (
      kind !== 'acquisitionSite' ||
      routeKey !== occurrence.routeKey ||
      biomeKey !== occurrence.biomeKey ||
      ownerKey !== semanticAddressKey(occurrence) ||
      typeof pointKey !== 'string'
    )
      return undefined;
    return createAcquisitionSiteAddress(occurrence, pointKey);
  } catch {
    return undefined;
  }
}
