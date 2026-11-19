import type {
  AcquisitionRoleAddress,
  AcquisitionSiteAddress,
  BiomeAddress,
  OccurrenceAddress,
} from '../addresses';
import type { Catalog } from '../../catalog-schema';
import type { AuthoredRewardState, OccurrenceId } from '../model';
import {
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  semanticAddressKey,
} from '../addresses';
import { acquisitionSiteFromStorageKey, parseArtificerReplacementEntryKey } from './artificer';
import { createUnresolvedAcquisitionRewardState } from '../traits/state';
import { resolveAcquisitionRole } from '../../reward-kernel/history';

export const SEA_STAR_DUPLICATE_ENTRY_KEY = 'seaStarDuplicate';

/** A duplicate loot acquisition is a fresh object; consumables/resources retain their object. */
export function seaStarDuplicateUsesFreshObject(
  catalog: Catalog,
  source: AuthoredRewardState,
  acquisitionRole: string,
): boolean {
  const resolved = resolveAcquisitionRole(
    catalog.rewards,
    source.offer,
    acquisitionRole,
    'roomRewardPickup',
  );
  return (
    catalog.rewards.acquisitions.byKey[resolved.acquisition.gameName]?.canDuplicate === true &&
    resolved.acquisition.kind === 'loot'
  );
}

/**
 * Sea Star's two deliberately distinct authored outcomes. Consumables retain
 * their same-object authored choices for a second use; full Poms are a fresh
 * RoomReward acquisition with none of the source's child authoring copied.
 */
export function createSeaStarDuplicateRewardState(
  catalog: Catalog,
  source: AuthoredRewardState,
  acquisitionRole: string,
  routeKey: string,
): AuthoredRewardState {
  if (seaStarDuplicateUsesFreshObject(catalog, source, acquisitionRole))
    return createUnresolvedAcquisitionRewardState(
      catalog,
      source.offer,
      { kind: 'producerLifecycle', key: 'RoomReward' },
      routeKey,
    );
  // The duplicate opens its own Path screen, chosen by its author.
  const { hexActivationsByAcquisitionRole: _screens, ...retained } = source;
  void _screens;
  return Object.freeze({
    ...retained,
    ...(source.levelResolutionsByAcquisitionRole === undefined
      ? {}
      : {
          levelResolutionsByAcquisitionRole: Object.freeze(
            Object.fromEntries(
              Object.entries(source.levelResolutionsByAcquisitionRole).map(([role, value]) => [
                role,
                value.kind === 'random'
                  ? Object.freeze({ kind: 'random' as const, targetTraitKey: null })
                  : value,
              ]),
            ),
          ),
        }),
  });
}

/** Closed address for the one non-recursive duplicate owned by a source role. */
export function seaStarDuplicateSiteKey(source: AcquisitionRoleAddress): string {
  return `seaStarDuplicate:${encodeURIComponent(semanticAddressKey(source.owner))}:${encodeURIComponent(source.acquisitionRole)}`;
}

export function parseSeaStarDuplicateSiteKey(
  key: string,
): { readonly sourceKey: string; readonly acquisitionRole: string } | undefined {
  if (!key.startsWith('seaStarDuplicate:')) return undefined;
  const separator = key.lastIndexOf(':');
  if (separator <= 'seaStarDuplicate:'.length || separator === key.length - 1) return undefined;
  try {
    const sourceKey = decodeURIComponent(key.slice('seaStarDuplicate:'.length, separator));
    const acquisitionRole = decodeURIComponent(key.slice(separator + 1));
    return sourceKey.length === 0 || acquisitionRole.length === 0
      ? undefined
      : Object.freeze({ sourceKey, acquisitionRole });
  } catch {
    return undefined;
  }
}

export function seaStarDuplicateAcquisitionSite(
  occurrence: OccurrenceAddress,
  source: AcquisitionRoleAddress,
): AcquisitionSiteAddress {
  if (occurrence.routeKey !== source.routeKey || occurrence.biomeKey !== source.biomeKey)
    throw new Error('Sea Star source is outside its occurrence biome');
  return createAcquisitionSiteAddress(occurrence, seaStarDuplicateSiteKey(source));
}

/** Whether the room's own encounter spawns its reward as one that can never duplicate. */
export function roomRewardCannotDuplicate(catalog: Catalog, gameName: string): boolean {
  return (catalog.rooms.byKey[gameName]?.encounterSlotBindings ?? []).some(
    (binding) =>
      binding.kind === 'fixed' &&
      catalog.encounterDefinitions.byKey[binding.encounterDefinitionKey]
        ?.incomingRewardCannotDuplicate === true,
  );
}

/**
 * Owners in one occurrence whose reward can never duplicate because its room's
 * encounter spawned it so: the room reward and its Artificer replacements,
 * which keep its CanDuplicate. A replacement is never converted again.
 */
export function encounterUnduplicableOwnerKeys(
  catalog: Catalog,
  biome: BiomeAddress,
  occurrence: {
    readonly occurrenceId: OccurrenceId;
    readonly gameName: string;
    readonly acquisitionSites?:
      | Readonly<Record<string, { readonly pickupEntries?: Readonly<Record<string, unknown>> }>>
      | undefined;
  },
): ReadonlySet<string> {
  if (!roomRewardCannotDuplicate(catalog, occurrence.gameName)) return new Set();
  const incoming = semanticAddressKey(createIncomingRewardAddress(biome, occurrence.occurrenceId));
  const address = createOccurrenceAddress(biome, occurrence.occurrenceId);
  return new Set([
    incoming,
    ...Object.entries(occurrence.acquisitionSites ?? {}).flatMap(([storageKey, site]) => {
      const siteAddress = acquisitionSiteFromStorageKey(address, storageKey);
      return siteAddress === undefined
        ? []
        : Object.keys(site.pickupEntries ?? {}).flatMap((entryKey) =>
            parseArtificerReplacementEntryKey(entryKey)?.sourceKey === incoming
              ? [semanticAddressKey(createAcquisitionEntryAddress(siteAddress, entryKey))]
              : [],
          );
    }),
  ]);
}
