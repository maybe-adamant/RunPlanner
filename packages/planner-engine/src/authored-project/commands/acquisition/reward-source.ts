import type { Catalog } from '../../../catalog-schema';
import type { AuthoredRewardState, ProjectDocument, RoomOccurrence } from '../../model';
import {
  createBiomeAddress,
  semanticAddressKey,
  type AcquisitionEntryAddress,
  type TraitOfferOwnerAddress,
} from '../../addresses';
import {
  parseClockedTraitGeneratedPickupEntryKey,
  selectedPickupProducerForEntry,
} from '../../acquisition/pickup-producers';
import {
  authoredAcquisitionEntry,
  authoredAcquisitionEntryAtSite,
  authoredShopOffer,
  replaceAuthoredAcquisitionEntry,
  replaceAuthoredAcquisitionEntryAtSite,
  replaceAuthoredShopOffer,
} from '../../shop';
import { parseArtificerReplacementEntryKey } from '../../acquisition/artificer';
import {
  INFERNAL_CONTRACT_PEDESTAL_SITE_KEY,
  infernalContractPedestalProfile,
} from '../../infernal-contract-pedestal';
import {
  HERMES_SHRINE_DELIVERY_PRODUCER_KEY,
  parseHermesShrineDeliveryEntryKey,
} from '../../hermes-shrine-delivery';
import {
  parseSeaStarDuplicateSiteKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  seaStarDuplicateUsesFreshObject,
} from '../../acquisition/sea-star';
import { authoredAcquisitionSources } from '../../acquisition/acquisition-sources';
import { requireShipCombatWheels } from '../../room-state/declaration';
import { incomingLevelEffectSource } from '../../room-state/level-effects';
import { resolveEntryDeclaration } from '../../room-state/entry-resolution';
import {
  isRouteStartIncomingReward,
  routeStartIncomingReward,
  startingRewardAcquisitionFrom,
} from '../../room-state/starting-reward';
import type { LevelResolutionEffectSource } from '../../../reward-kernel/level-effects';
import { failCommand, type LocatedBiome } from '../contract';
import { rerolledRewardOf, withRerolledReward } from '../../rerolls';
import { replaceOccurrence, updateOccurrenceTopology } from '../occurrence/mutation';
import type {
  AnvilResultCommand,
  HexActivationCommand,
  TraitOfferCommand,
  LevelResolutionCommand,
  SteadyGrowthCommand,
} from '../types';

type RewardCommand =
  | TraitOfferCommand
  | SteadyGrowthCommand
  | LevelResolutionCommand
  | AnvilResultCommand
  | HexActivationCommand;

export interface LocatedReward {
  readonly reward: AuthoredRewardState;
  readonly levelEffectSource: LevelResolutionEffectSource;
}

function requireAuthoredReward(
  reward: AuthoredRewardState | null | undefined,
  command: RewardCommand,
  detail: string,
): AuthoredRewardState {
  if (reward === undefined || reward === null) failCommand(command, detail);
  return reward;
}

function pickupEntrySource(
  catalog: Catalog,
  document: ProjectDocument,
  routePosition: import('../../route-context').ResolvedRoutePosition,
  occurrence: RoomOccurrence,
  owner: AcquisitionEntryAddress,
  command: RewardCommand,
): LocatedReward {
  const entry = authoredAcquisitionEntryAtSite(occurrence, owner.site, owner.entryKey);
  if (entry === undefined || entry === null)
    failCommand(command, `missing or unresolved pickup entry ${owner.entryKey}`);
  if (
    owner.site.pointKey === 'roomExit' &&
    occurrence.state.kind === 'shop' &&
    occurrence.state.shop !== undefined
  )
    return Object.freeze({
      reward: entry,
      levelEffectSource: {
        kind: 'shopProfile' as const,
        key: occurrence.state.shop.profileKey,
      },
    });
  if (owner.site.pointKey === INFERNAL_CONTRACT_PEDESTAL_SITE_KEY)
    return Object.freeze({
      reward: entry,
      levelEffectSource: {
        kind: 'shopProfile' as const,
        key: infernalContractPedestalProfile(catalog, occurrence.gameName)?.key ?? '',
      },
    });
  if (parseArtificerReplacementEntryKey(owner.entryKey) !== undefined)
    return Object.freeze({
      reward: entry,
      levelEffectSource: { kind: 'producerLifecycle' as const, key: 'RoomReward' },
    });
  if (
    owner.site.pointKey === 'hermesShrineDelivery' &&
    parseHermesShrineDeliveryEntryKey(owner.entryKey) !== undefined
  )
    return Object.freeze({
      reward: entry,
      levelEffectSource: {
        kind: 'producerLifecycle' as const,
        key: HERMES_SHRINE_DELIVERY_PRODUCER_KEY,
      },
    });
  if (
    owner.site.pointKey === 'roomExit' &&
    parseClockedTraitGeneratedPickupEntryKey(owner.entryKey) !== undefined
  )
    return Object.freeze({
      reward: entry,
      levelEffectSource: { kind: 'producerLifecycle' as const, key: 'GeneratedTraitPickup' },
    });
  const seaStar = parseSeaStarDuplicateSiteKey(owner.site.pointKey);
  if (seaStar !== undefined && owner.entryKey === SEA_STAR_DUPLICATE_ENTRY_KEY) {
    const starting = routeStartIncomingReward(document, routePosition, occurrence);
    const source = authoredAcquisitionSources(
      createBiomeAddress(owner.routeKey, owner.biomeKey),
      occurrence,
      starting ?? undefined,
    ).find(
      (candidate) =>
        semanticAddressKey(candidate.acquisition.owner) === seaStar.sourceKey &&
        candidate.acquisition.acquisitionRole === seaStar.acquisitionRole,
    );
    if (source === undefined) failCommand(command, 'Sea Star duplicate has no authored source');
    // A duplicated loot is a fresh room reward; a consumable keeps its source's producer.
    if (seaStarDuplicateUsesFreshObject(catalog, source.reward, seaStar.acquisitionRole))
      return Object.freeze({
        reward: entry,
        levelEffectSource: { kind: 'producerLifecycle' as const, key: 'RoomReward' },
      });
    const located = locateOwnReward(
      document,
      catalog,
      routePosition,
      occurrence,
      occurrence.state,
      source.acquisition.owner,
      command,
    );
    if (located === undefined) failCommand(command, 'Sea Star duplicate has no located source');
    return Object.freeze({ reward: entry, levelEffectSource: located.levelEffectSource });
  }
  const producer = selectedPickupProducerForEntry(
    catalog,
    createBiomeAddress(owner.routeKey, owner.biomeKey),
    occurrence,
    resolveEntryDeclaration(catalog.rooms.byKey[occurrence.gameName]!, routePosition),
    owner.site.pointKey,
    owner.entryKey,
    routePosition.ordinal,
    routeStartIncomingReward(document, routePosition, occurrence) ?? undefined,
  );
  if (producer === undefined) failCommand(command, 'pickup entry has no unique selected producer');
  return Object.freeze({
    reward: entry,
    levelEffectSource: {
      kind: 'producerLifecycle' as const,
      key: producer.producerLifecycleKey,
    },
  });
}

/**
 * The reward whose acquisition an outcome edit changes: a rerolled owner's
 * effective reward, else its own.
 */
export function locateReward(
  document: ProjectDocument,
  catalog: Catalog,
  routePosition: import('../../route-context').ResolvedRoutePosition,
  occurrence: RoomOccurrence,
  state: RoomOccurrence['state'],
  owner: TraitOfferOwnerAddress,
  command: RewardCommand,
): LocatedReward | undefined {
  const rerolled = rerolledRewardOf({ ...occurrence, state }, owner);
  const located = locateOwnReward(
    document,
    catalog,
    routePosition,
    occurrence,
    state,
    owner,
    command,
  );
  return rerolled === undefined || located === undefined
    ? located
    : Object.freeze({ ...located, reward: rerolled });
}

function locateOwnReward(
  document: ProjectDocument,
  catalog: Catalog,
  routePosition: import('../../route-context').ResolvedRoutePosition,
  occurrence: RoomOccurrence,
  state: RoomOccurrence['state'],
  owner: TraitOfferOwnerAddress,
  command: RewardCommand,
): LocatedReward | undefined {
  switch (owner.kind) {
    case 'acquisitionEntry':
      return pickupEntrySource(catalog, document, routePosition, occurrence, owner, command);
    case 'incomingReward':
      {
        const starting = routeStartIncomingReward(document, routePosition, occurrence);
        if (starting !== undefined) {
          if (starting === null)
            failCommand(command, 'cannot edit acquisition outcome before reward authorship');
          return Object.freeze({
            reward: starting,
            levelEffectSource: {
              kind: 'producerLifecycle' as const,
              key: catalog.runStartReward.incomingReward.producerLifecycleKey,
            },
          });
        }
      }
      switch (state.kind) {
        case 'counted':
        case 'fixed':
        case 'ephyraCombat': {
          const rawRoom = catalog.rooms.byKey[occurrence.gameName];
          const room =
            rawRoom === undefined ? undefined : resolveEntryDeclaration(rawRoom, routePosition);
          const binding = room?.incomingReward;
          if (binding === undefined || binding.kind === 'none')
            failCommand(command, `${occurrence.gameName} has no incoming reward binding`);
          return Object.freeze({
            reward: requireAuthoredReward(
              state.reward,
              command,
              'cannot edit acquisition outcome before reward authorship',
            ),
            levelEffectSource: {
              kind: 'producerLifecycle',
              key: binding.producerLifecycleKey,
            } as const,
          });
        }
        case 'anomaly':
        case 'freeReward': {
          const rawRoom = catalog.rooms.byKey[occurrence.gameName];
          const levelEffectSource = incomingLevelEffectSource(
            catalog,
            occurrence,
            rawRoom === undefined ? undefined : resolveEntryDeclaration(rawRoom, routePosition),
          );
          if (levelEffectSource === undefined)
            failCommand(command, `${occurrence.gameName} has no declared incoming reward binding`);
          return Object.freeze({
            reward: requireAuthoredReward(
              state.reward,
              command,
              'cannot edit acquisition outcome before reward authorship',
            ),
            levelEffectSource,
          });
        }
        case 'none':
        case 'fieldsCombat':
        case 'shipCombat':
        case 'shop':
          failCommand(command, `incoming reward is not owned by ${occurrence.gameName}`);
      }
      break;
    case 'localReward':
      if (state.kind === 'fieldsCombat') {
        const room = catalog.rooms.byKey[occurrence.gameName];
        const cageGroup = room?.localChildren.find((child) => child.key === owner.groupKey);
        const binding =
          cageGroup?.kind === 'boundedRewardSlots'
            ? cageGroup.reward
            : room?.fieldsOptionalRewards?.key === owner.groupKey
              ? room.fieldsOptionalRewards.reward
              : undefined;
        const slotKeys =
          cageGroup?.kind === 'boundedRewardSlots'
            ? cageGroup.slotKeys
            : room?.fieldsOptionalRewards?.key === owner.groupKey
              ? room.fieldsOptionalRewards.slotKeys
              : [];
        if (binding === undefined) {
          failCommand(
            command,
            `${occurrence.gameName} has no Fields reward group ${owner.groupKey}`,
          );
        }
        if (!slotKeys.includes(owner.slotKey)) {
          failCommand(command, `${occurrence.gameName} has no Fields reward slot ${owner.slotKey}`);
        }
        const reward =
          owner.groupKey === 'cages'
            ? state.cages[owner.slotKey]
            : state.optionalRewards[owner.slotKey];
        if (reward === undefined) failCommand(command, `missing Fields reward ${owner.slotKey}`);
        return Object.freeze({
          reward: requireAuthoredReward(
            reward,
            command,
            'cannot edit acquisition outcome before reward authorship',
          ),
          levelEffectSource: {
            kind: 'producerLifecycle',
            key: binding.producerLifecycleKey,
          } as const,
        });
      }
      return failCommand(
        command,
        `${occurrence.gameName} has no local reward ${owner.groupKey}/${owner.slotKey}`,
      );
    case 'rewardWheelOffer':
      if (state.kind !== 'shipCombat') {
        failCommand(command, `${occurrence.gameName} has no reward wheel ${owner.wheelKey}`);
      }
      {
        const wheel = state.wheels[owner.wheelKey];
        const reward = wheel?.offers[owner.offerKey];
        if (wheel === undefined || reward === undefined) {
          failCommand(command, `missing reward wheel offer ${owner.wheelKey}/${owner.offerKey}`);
        }
        const room = catalog.rooms.byKey[occurrence.gameName];
        if (room === undefined) failCommand(command, `unknown room ${occurrence.gameName}`);
        const descriptor = requireShipCombatWheels(catalog, room, occurrence.gameName).find(
          (candidate) => candidate.key === owner.wheelKey,
        );
        if (descriptor === undefined)
          failCommand(command, `unknown reward wheel ${owner.wheelKey}`);
        return Object.freeze({
          reward: requireAuthoredReward(
            reward,
            command,
            'cannot edit acquisition outcome before reward authorship',
          ),
          levelEffectSource: {
            kind: 'producerLifecycle',
            key: descriptor.reward.producerLifecycleKey,
          } as const,
        });
      }
    case 'infernalContractPedestal': {
      const pedestal = occurrence.infernalContractPedestal;
      if (pedestal === undefined)
        failCommand(command, `${occurrence.gameName} has no Contract pedestal`);
      return Object.freeze({
        reward: requireAuthoredReward(
          pedestal.reward,
          command,
          'cannot edit acquisition outcome before reward authorship',
        ),
        levelEffectSource: {
          kind: 'shopProfile' as const,
          key: infernalContractPedestalProfile(catalog, occurrence.gameName)?.key ?? '',
        },
      });
    }
    case 'shopOffer':
      if (state.kind !== 'shop' || state.shop === undefined) {
        failCommand(command, `${occurrence.gameName} has no materialized Shop offers`);
      }
      {
        const reward = authoredShopOffer(occurrence, owner.offerKey)?.reward;
        if (reward === undefined) failCommand(command, `missing Shop offer ${owner.offerKey}`);
        return Object.freeze({
          reward: requireAuthoredReward(
            reward,
            command,
            'cannot edit acquisition outcome before reward authorship',
          ),
          levelEffectSource: {
            kind: 'shopProfile',
            key: state.shop.profileKey,
          } as const,
        });
      }
  }
}

export function updateRewardState(
  catalog: Catalog,
  occurrence: RoomOccurrence,
  state: RoomOccurrence['state'],
  owner: TraitOfferOwnerAddress,
  command: RewardCommand,
  update: (reward: AuthoredRewardState) => AuthoredRewardState,
): RoomOccurrence['state'] {
  switch (owner.kind) {
    case 'acquisitionEntry':
      return failCommand(command, 'site pickup entries are updated on their occurrence overlay');
    case 'incomingReward':
      switch (state.kind) {
        case 'counted':
        case 'fixed':
        case 'anomaly':
        case 'ephyraCombat':
        case 'freeReward':
          return Object.freeze({
            ...state,
            reward: update(
              requireAuthoredReward(
                state.reward,
                command,
                'cannot edit acquisition outcome before reward authorship',
              ),
            ),
          });
        case 'none':
        case 'fieldsCombat':
        case 'shipCombat':
        case 'shop':
          failCommand(command, `incoming reward is not owned by ${occurrence.gameName}`);
      }
      break;
    case 'localReward':
      if (state.kind === 'fieldsCombat') {
        const room = catalog.rooms.byKey[occurrence.gameName];
        const cageGroup = room?.localChildren.find((child) => child.key === owner.groupKey);
        const slotKeys =
          cageGroup?.kind === 'boundedRewardSlots'
            ? cageGroup.slotKeys
            : room?.fieldsOptionalRewards?.key === owner.groupKey
              ? room.fieldsOptionalRewards.slotKeys
              : [];
        if (slotKeys.length === 0) {
          failCommand(
            command,
            `${occurrence.gameName} has no Fields reward group ${owner.groupKey}`,
          );
        }
        if (!slotKeys.includes(owner.slotKey)) {
          failCommand(command, `${occurrence.gameName} has no Fields reward slot ${owner.slotKey}`);
        }
        const reward =
          owner.groupKey === 'cages'
            ? state.cages[owner.slotKey]
            : state.optionalRewards[owner.slotKey];
        if (reward === undefined) failCommand(command, `missing Fields reward ${owner.slotKey}`);
        return Object.freeze({
          ...state,
          ...(owner.groupKey === 'cages'
            ? {
                cages: Object.freeze({
                  ...state.cages,
                  [owner.slotKey]: update(
                    requireAuthoredReward(
                      reward,
                      command,
                      'cannot edit acquisition outcome before reward authorship',
                    ),
                  ),
                }),
              }
            : {
                optionalRewards: Object.freeze({
                  ...state.optionalRewards,
                  [owner.slotKey]: update(
                    requireAuthoredReward(
                      reward,
                      command,
                      'cannot edit acquisition outcome before reward authorship',
                    ),
                  ),
                }),
              }),
        });
      }
      return failCommand(
        command,
        `${occurrence.gameName} has no local reward ${owner.groupKey}/${owner.slotKey}`,
      );
    case 'rewardWheelOffer':
      if (state.kind !== 'shipCombat') {
        failCommand(command, `${occurrence.gameName} has no reward wheel ${owner.wheelKey}`);
      }
      {
        const wheel = state.wheels[owner.wheelKey];
        const reward = wheel?.offers[owner.offerKey];
        if (wheel === undefined || reward === undefined) {
          failCommand(command, `missing reward wheel offer ${owner.wheelKey}/${owner.offerKey}`);
        }
        return Object.freeze({
          ...state,
          wheels: Object.freeze({
            ...state.wheels,
            [owner.wheelKey]: Object.freeze({
              ...wheel,
              offers: Object.freeze({
                ...wheel.offers,
                [owner.offerKey]: update(
                  requireAuthoredReward(
                    reward,
                    command,
                    'cannot edit acquisition outcome before reward authorship',
                  ),
                ),
              }),
            }),
          }),
        });
      }
    case 'shopOffer':
      if (state.kind !== 'shop' || state.shop === undefined) {
        failCommand(command, `${occurrence.gameName} has no materialized Shop offers`);
      }
      {
        const entry = authoredShopOffer(occurrence, owner.offerKey);
        if (entry === undefined) failCommand(command, `missing Shop offer ${owner.offerKey}`);
        return replaceAuthoredShopOffer(
          { ...occurrence, state },
          owner.offerKey,
          Object.freeze({
            ...entry,
            reward: update(
              requireAuthoredReward(
                entry.reward,
                command,
                'cannot edit acquisition outcome before reward authorship',
              ),
            ),
          }),
        ).state;
      }
    case 'infernalContractPedestal':
      return failCommand(command, 'the Contract pedestal is updated on its occurrence overlay');
    case 'encounterPhase':
      return failCommand(command, 'encounter trait offers are updated by the encounter owner path');
  }
  return failCommand(command, `unsupported reward owner ${owner.kind}`);
}

/** Writes one role-owning reward back to its exact persisted owner. */
export function replaceOwnedReward(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  topology: import('../../model').BiomeTopology,
  occurrence: RoomOccurrence,
  owner: TraitOfferOwnerAddress,
  command: RewardCommand,
  nextReward: AuthoredRewardState,
): ProjectDocument {
  if (owner.kind === 'acquisitionEntry') {
    const exactSite = owner.site.pointKey !== 'roomExit';
    const pickup = exactSite
      ? authoredAcquisitionEntryAtSite(occurrence, owner.site, owner.entryKey)
      : authoredAcquisitionEntry(catalog, occurrence, owner.entryKey);
    if (pickup === undefined || pickup === null)
      failCommand(command, `missing pickup entry ${owner.entryKey}`);
    return updateOccurrenceTopology(
      document,
      located,
      replaceOccurrence(
        topology,
        exactSite
          ? replaceAuthoredAcquisitionEntryAtSite(
              occurrence,
              owner.site,
              owner.entryKey,
              nextReward,
            )
          : replaceAuthoredAcquisitionEntry(occurrence, owner.entryKey, nextReward),
      ),
    );
  }
  if (owner.kind === 'infernalContractPedestal') {
    const pedestal = occurrence.infernalContractPedestal;
    if (pedestal === undefined)
      failCommand(command, `${occurrence.gameName} has no Contract pedestal`);
    return updateOccurrenceTopology(
      document,
      located,
      replaceOccurrence(
        topology,
        Object.freeze({
          ...occurrence,
          infernalContractPedestal: Object.freeze({ ...pedestal, reward: nextReward }),
        }),
      ),
    );
  }
  const nextOccurrence = isRouteStartIncomingReward(document, located.routePosition, occurrence)
    ? Object.freeze({
        ...occurrence,
        startingRewardAcquisition: startingRewardAcquisitionFrom(nextReward),
      })
    : replaceOccurrenceReward(catalog, occurrence, owner, command, nextReward);
  return updateOccurrenceTopology(document, located, replaceOccurrence(topology, nextOccurrence));
}

/** Writes an outcome edit to the reward `locateReward` returned: rerolled first. */
export function replaceOccurrenceReward(
  catalog: Catalog,
  occurrence: RoomOccurrence,
  owner: TraitOfferOwnerAddress,
  command: RewardCommand,
  nextReward: AuthoredRewardState,
): RoomOccurrence {
  if (
    (owner.kind === 'incomingReward' ||
      owner.kind === 'localReward' ||
      owner.kind === 'rewardWheelOffer') &&
    rerolledRewardOf(occurrence, owner) !== undefined
  )
    return withRerolledReward(occurrence, owner, nextReward);
  return Object.freeze({
    ...occurrence,
    state: updateRewardState(
      catalog,
      occurrence,
      occurrence.state,
      owner,
      command,
      () => nextReward,
    ),
  });
}
