import type { Catalog } from '../../../catalog-schema';
import type { ProjectDocument } from '../../model';
import { createBiomeAddress, createOccurrenceAddress } from '../../addresses';
import { acquisitionSiteStorageKey } from '../../acquisition/artificer';
import {
  createSeaStarDuplicateRewardState,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  seaStarDuplicateAcquisitionSite,
} from '../../acquisition/sea-star';
import { authoredAcquisitionSourceAt } from '../../acquisition/acquisition-sources';
import { routeStartIncomingReward } from '../../room-state/starting-reward';
import { authoredPickupRoleStatic } from '../../acquisition/pickup-properties';
import { selectedPickupProducers } from '../../acquisition/pickup-producers';
import { resolveEntryDeclaration } from '../../room-state/entry-resolution';
import { failCommand, requireOccurrence, requireTopology, type LocatedBiome } from '../contract';
import { replaceOccurrence, updateOccurrenceTopology } from '../occurrence/mutation';
import type { SeaStarResultCommand } from '../types';

export function applySeaStarResultCommand(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: SeaStarResultCommand,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const owner = command.acquisition.owner;
  const occurrenceId =
    owner.kind === 'acquisitionEntry'
      ? owner.site.owner.kind === 'occurrence'
        ? owner.site.owner.occurrenceId
        : failCommand(command, 'acquisition entry is not occurrence-owned')
      : owner.kind === 'encounterPhase'
        ? owner.owner.occurrenceId
        : owner.kind === 'gorgonPhase'
          ? owner.encounter.owner.occurrenceId
          : owner.occurrenceId;
  const occurrence = requireOccurrence(located.plan, occurrenceId, command);
  const source = authoredAcquisitionSourceAt(
    createBiomeAddress(command.acquisition.routeKey, command.acquisition.biomeKey),
    occurrence,
    command.acquisition,
    routeStartIncomingReward(document, located.routePosition, occurrence) ?? undefined,
  );
  if (source === undefined) failCommand(command, 'has no authored concrete acquisition');
  const reward = source.reward;
  // Sea Star copies only a pickup whose static answers let it.
  if (command.procced) {
    const biome = createBiomeAddress(command.acquisition.routeKey, command.acquisition.biomeKey);
    const routeStart =
      routeStartIncomingReward(document, located.routePosition, occurrence) ?? undefined;
    if (
      !authoredPickupRoleStatic(
        catalog,
        biome,
        occurrence,
        selectedPickupProducers(
          catalog,
          biome,
          occurrence,
          resolveEntryDeclaration(catalog.rooms.byKey[occurrence.gameName]!, located.routePosition),
          located.routePosition.ordinal,
          routeStart,
        ),
        command.acquisition,
        reward,
        routeStart,
      ).seaStar
    )
      failCommand(command, 'its pickup cannot be copied by Sea Star');
  }
  if (reward.dispositionByAcquisitionRole[command.acquisition.acquisitionRole] === undefined)
    failCommand(command, 'does not own the addressed acquisition role');
  const occurrenceAddress = createOccurrenceAddress(
    {
      kind: 'biome',
      routeKey: command.acquisition.routeKey,
      biomeKey: command.acquisition.biomeKey,
    },
    occurrence.occurrenceId,
  );
  const site = seaStarDuplicateAcquisitionSite(occurrenceAddress, command.acquisition);
  const siteKey = acquisitionSiteStorageKey(site);
  const sites = { ...(occurrence.acquisitionSites ?? {}) };
  if (command.procced) {
    const duplicate = createSeaStarDuplicateRewardState(
      catalog,
      reward,
      command.acquisition.acquisitionRole,
      command.acquisition.routeKey,
    );
    sites[siteKey] = Object.freeze({
      pickupEntries: Object.freeze({ [SEA_STAR_DUPLICATE_ENTRY_KEY]: duplicate }),
    });
  } else {
    delete sites[siteKey];
  }
  // The proc is an observation: its duplicate lies live for its owner to pick
  // up, and clearing the proc takes the duplicate's pickup with it.
  const actions = command.procced
    ? occurrence.roomActions.order
    : occurrence.roomActions.order.filter(
        (action) =>
          action.kind !== 'interactAcquisitionEntry' ||
          action.siteKey !== siteKey ||
          action.entryKey !== SEA_STAR_DUPLICATE_ENTRY_KEY,
      );
  const withoutSites = { ...occurrence };
  delete withoutSites.acquisitionSites;
  return updateOccurrenceTopology(
    document,
    located,
    replaceOccurrence(
      topology,
      Object.freeze({
        ...withoutSites,
        ...(Object.keys(sites).length === 0 ? {} : { acquisitionSites: Object.freeze(sites) }),
        roomActions: Object.freeze({ order: Object.freeze(actions) }),
      }),
    ),
  );
}
