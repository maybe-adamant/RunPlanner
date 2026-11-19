import { rerolledRewardOf, withRerolledReward } from '../../rerolls';
import type { Catalog } from '../../../catalog-schema';
import type {
  AcquisitionDisposition,
  AuthoredRewardState,
  ProjectDocument,
  RoomOccurrence,
} from '../../model';
import { failCommand, requireOccurrence, requireTopology, type LocatedBiome } from '../contract';
import { replaceOccurrence, updateOccurrenceTopology } from '../occurrence/mutation';
import type { AcquisitionDispositionCommand } from '../types';
import { createNormalDispositionByAcquisitionRole } from '../../acquisition/reward-state';
import {
  authoredAcquisitionEntryAtSite,
  replaceAuthoredAcquisitionEntryAtSite,
  authoredShopOffer,
  replaceAuthoredShopOffer,
} from '../../shop';
import {
  acquisitionSiteStorageKey,
  artificerReplacementEntryAddress,
} from '../../acquisition/artificer';
import { createBiomeAddress, createOccurrenceAddress } from '../../addresses';
import { authoredPickupRoleStatic } from '../../acquisition/pickup-properties';
import { selectedPickupProducers } from '../../acquisition/pickup-producers';
import { resolveEntryDeclaration } from '../../room-state/entry-resolution';
import {
  defaultHermesShrineDeliveryReward,
  parseHermesShrineDeliveryEntryKey,
} from '../../hermes-shrine-delivery';
import {
  routeStartIncomingReward,
  startingRewardAcquisitionFrom,
} from '../../room-state/starting-reward';

function retainArtificerReplacementEntry(
  occurrence: RoomOccurrence,
  located: LocatedBiome,
  source: import('../../addresses').TraitOfferOwnerAddress,
  acquisitionRole: string,
  active: boolean,
): RoomOccurrence {
  if (!active) return occurrence;
  const entry = artificerReplacementEntryAddress(
    createOccurrenceAddress(
      { routeKey: source.routeKey, biomeKey: source.biomeKey, kind: 'biome' },
      occurrence.occurrenceId,
    ),
    source,
    acquisitionRole,
  );
  const siteKey = acquisitionSiteStorageKey(entry.site);
  const entryKey = entry.entryKey;
  const current = occurrence.acquisitionSites?.[siteKey];
  return Object.freeze({
    ...occurrence,
    acquisitionSites: Object.freeze({
      ...(occurrence.acquisitionSites ?? {}),
      [siteKey]: Object.freeze({
        ...current,
        pickupEntries: Object.freeze({
          ...(current?.pickupEntries ?? {}),
          [entryKey]: current?.pickupEntries?.[entryKey] ?? null,
        }),
      }),
    }),
  });
}

function updateReward(
  reward: AuthoredRewardState,
  catalog: Catalog,
  role: string,
  value: AcquisitionDisposition,
): AuthoredRewardState {
  const normalDisposition = createNormalDispositionByAcquisitionRole(catalog, reward.offer);
  const roleKeys = Object.keys(normalDisposition);
  if (!roleKeys.includes(role)) throw new Error(`${role} is not an acquisition role`);
  return Object.freeze({
    ...reward,
    dispositionByAcquisitionRole: Object.freeze({
      ...normalDisposition,
      ...reward.dispositionByAcquisitionRole,
      [role]: value,
    }),
  });
}

/**
 * One command owns only the persisted role-local disposition. It refuses only
 * what the pickup's static answers never allow; the rest of eligibility is
 * evaluated later by the chronological acquisition evaluator so invalid
 * authored acquisition dispositions remain repairable findings.
 */
export function applyAcquisitionDispositionCommand(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: AcquisitionDispositionCommand,
): ProjectDocument {
  if (
    command.value.kind !== 'normal' &&
    command.value.kind !== 'timePiece' &&
    command.value.kind !== 'artificer'
  ) {
    failCommand(command, 'disposition must be normal, timePiece, or artificer');
  }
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
  if (
    owner.routeKey !== command.acquisition.routeKey ||
    owner.biomeKey !== command.acquisition.biomeKey
  ) {
    failCommand(command, 'acquisition owner is outside its addressed biome');
  }
  const biome = createBiomeAddress(owner.routeKey, owner.biomeKey);
  const routeStart = routeStartIncomingReward(document, located.routePosition, occurrence);
  const role = command.acquisition.acquisitionRole;
  const replace = (reward: AuthoredRewardState) => {
    let updated: AuthoredRewardState;
    try {
      updated = updateReward(reward, catalog, role, command.value);
    } catch (error) {
      return failCommand(
        command,
        error instanceof Error ? error.message : 'invalid acquisition role',
      );
    }
    if (command.value.kind !== 'normal') {
      // The pickup's properties and its acquisition's declaration both judge it.
      const allowed = authoredPickupRoleStatic(
        catalog,
        biome,
        occurrence,
        selectedPickupProducers(
          catalog,
          biome,
          occurrence,
          resolveEntryDeclaration(catalog.rooms.byKey[occurrence.gameName]!, located.routePosition),
          located.routePosition.ordinal,
          routeStart ?? undefined,
        ),
        command.acquisition,
        reward,
        routeStart ?? undefined,
      );
      if (command.value.kind === 'artificer' ? !allowed.artificer : !allowed.goldify)
        failCommand(
          command,
          command.value.kind === 'artificer'
            ? 'its pickup cannot take Artificer'
            : 'its pickup cannot take the Time Piece',
        );
    }
    return updated;
  };
  // A rerolled owner's acquisition is its effective reward's.
  const rerolledOwner =
    owner.kind === 'incomingReward' ||
    owner.kind === 'localReward' ||
    owner.kind === 'rewardWheelOffer'
      ? owner
      : undefined;
  const rerolled =
    rerolledOwner === undefined ? undefined : rerolledRewardOf(occurrence, rerolledOwner);
  if (rerolledOwner !== undefined && rerolled !== undefined)
    return updateOccurrenceTopology(
      document,
      located,
      replaceOccurrence(
        topology,
        retainArtificerReplacementEntry(
          withRerolledReward(occurrence, rerolledOwner, replace(rerolled)),
          located,
          owner,
          role,
          command.value.kind === 'artificer',
        ),
      ),
    );
  let state: RoomOccurrence['state'];
  switch (owner.kind) {
    case 'gorgonPhase':
      failCommand(command, 'Gorgon phase has no acquisition conversion surface');
      break;
    case 'acquisitionEntry': {
      const shrineDelivery =
        owner.site.pointKey === 'hermesShrineDelivery'
          ? parseHermesShrineDeliveryEntryKey(owner.entryKey)
          : undefined;
      const retainedEntry = authoredAcquisitionEntryAtSite(occurrence, owner.site, owner.entryKey);
      const rushedSource =
        shrineDelivery !== undefined &&
        shrineDelivery.routeKey === owner.routeKey &&
        shrineDelivery.biomeKey === owner.biomeKey &&
        shrineDelivery.sourceOccurrenceId === occurrence.occurrenceId
          ? shrineDelivery.generationKey === 'travelDealRefill'
            ? occurrence.hermesShrine?.travelDealRefill?.offer
            : occurrence.hermesShrine?.offerBySlot[
                shrineDelivery.generationKey.slice(
                  'initial:'.length,
                ) as import('../../model').HermesShrineSlotKey
              ]
          : undefined;
      const entry =
        retainedEntry === undefined && rushedSource !== undefined && rushedSource !== null
          ? defaultHermesShrineDeliveryReward(
              catalog,
              rushedSource.rewardType,
              located.routePosition.routeKey,
            )
          : retainedEntry;
      if (entry === undefined || entry === null)
        failCommand(command, 'missing or unresolved pickup entry');
      const replaced = replaceOccurrence(
        topology,
        retainArtificerReplacementEntry(
          replaceAuthoredAcquisitionEntryAtSite(
            occurrence,
            owner.site,
            owner.entryKey,
            replace(entry),
          ),
          located,
          owner,
          role,
          command.value.kind === 'artificer',
        ),
      );
      return updateOccurrenceTopology(document, located, replaced);
    }
    case 'incomingReward':
      {
        const starting = routeStartIncomingReward(document, located.routePosition, occurrence);
        if (starting !== undefined) {
          if (starting === null)
            failCommand(command, 'cannot edit acquisition disposition before reward authorship');
          const replacedOccurrence = retainArtificerReplacementEntry(
            Object.freeze({
              ...occurrence,
              startingRewardAcquisition: startingRewardAcquisitionFrom(replace(starting)),
            }),
            located,
            owner,
            role,
            command.value.kind === 'artificer',
          );
          return updateOccurrenceTopology(
            document,
            located,
            replaceOccurrence(topology, replacedOccurrence),
          );
        }
      }
      switch (occurrence.state.kind) {
        case 'counted':
        case 'fixed':
        case 'anomaly':
        case 'ephyraCombat':
        case 'freeReward':
          if (occurrence.state.reward === null)
            failCommand(command, 'cannot edit acquisition disposition before reward authorship');
          state = Object.freeze({ ...occurrence.state, reward: replace(occurrence.state.reward) });
          break;
        default:
          return failCommand(command, `${occurrence.gameName} has no incoming reward`);
      }
      break;
    case 'localReward':
      if (occurrence.state.kind === 'fieldsCombat') {
        const rewards =
          owner.groupKey === 'cages'
            ? occurrence.state.cages
            : owner.groupKey === 'optionalRewards'
              ? occurrence.state.optionalRewards
              : undefined;
        const reward = rewards?.[owner.slotKey];
        if (reward === undefined) failCommand(command, `missing local reward ${owner.slotKey}`);
        if (reward === null)
          failCommand(command, 'cannot edit acquisition disposition before reward authorship');
        const nextReward = replace(reward);
        state = Object.freeze({
          ...occurrence.state,
          ...(owner.groupKey === 'cages'
            ? {
                cages: Object.freeze({
                  ...occurrence.state.cages,
                  [owner.slotKey]: nextReward,
                }),
              }
            : {
                optionalRewards: Object.freeze({
                  ...occurrence.state.optionalRewards,
                  [owner.slotKey]: nextReward,
                }),
              }),
        });
      } else {
        return failCommand(command, `${occurrence.gameName} has no local reward`);
      }
      break;
    case 'rewardWheelOffer': {
      if (occurrence.state.kind !== 'shipCombat')
        return failCommand(command, `${occurrence.gameName} has no reward wheel`);
      const wheel = occurrence.state.wheels[owner.wheelKey];
      const reward = wheel?.offers[owner.offerKey];
      if (wheel === undefined || reward === undefined)
        return failCommand(
          command,
          `missing reward wheel offer ${owner.wheelKey}/${owner.offerKey}`,
        );
      if (reward === null)
        failCommand(command, 'cannot edit acquisition disposition before reward authorship');
      state = Object.freeze({
        ...occurrence.state,
        wheels: Object.freeze({
          ...occurrence.state.wheels,
          [owner.wheelKey]: Object.freeze({
            ...wheel,
            offers: Object.freeze({ ...wheel.offers, [owner.offerKey]: replace(reward) }),
          }),
        }),
      });
      break;
    }
    case 'shopOffer': {
      if (occurrence.state.kind !== 'shop' || occurrence.state.shop === undefined)
        return failCommand(command, `${occurrence.gameName} has no materialized Shop offers`);
      const entry = authoredShopOffer(occurrence, owner.offerKey);
      if (entry === undefined) return failCommand(command, `missing Shop offer ${owner.offerKey}`);
      if (entry.reward === null)
        failCommand(command, 'cannot edit acquisition disposition before reward authorship');
      state = replaceAuthoredShopOffer(
        occurrence,
        owner.offerKey,
        Object.freeze({ ...entry, reward: replace(entry.reward) }),
      ).state;
      break;
    }
    case 'infernalContractPedestal': {
      const pedestal = occurrence.infernalContractPedestal;
      if (pedestal === undefined)
        return failCommand(command, `${occurrence.gameName} has no Contract pedestal`);
      if (pedestal.reward === null)
        failCommand(command, 'cannot edit acquisition disposition before reward authorship');
      const replacedOccurrence = retainArtificerReplacementEntry(
        Object.freeze({
          ...occurrence,
          infernalContractPedestal: Object.freeze({
            ...pedestal,
            reward: replace(pedestal.reward),
          }),
        }),
        located,
        owner,
        role,
        command.value.kind === 'artificer',
      );
      return updateOccurrenceTopology(
        document,
        located,
        replaceOccurrence(topology, replacedOccurrence),
      );
    }
    case 'encounterPhase':
      return failCommand(command, 'encounter trait offers are not reward acquisition roles');
  }
  const replacedOccurrence = retainArtificerReplacementEntry(
    Object.freeze({ ...occurrence, state }),
    located,
    owner,
    role,
    command.value.kind === 'artificer',
  );
  return updateOccurrenceTopology(
    document,
    located,
    replaceOccurrence(topology, replacedOccurrence),
  );
}
