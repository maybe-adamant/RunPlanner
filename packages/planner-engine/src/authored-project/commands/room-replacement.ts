import { parseClockedTraitGeneratedPickupEntryKey } from '../acquisition/pickup-producers';
import { biomeStartRoomGameNames, resolveBiomeStart } from '../route-profile';
import type { Catalog, RoomDeclaration } from '../../catalog-schema';
import type {
  AuthoredAcquisitionSiteState,
  BiomeTopology,
  ExitDecision,
  ExitDecisionSource,
  OccurrenceId,
  ProjectDocument,
  RoomOccurrence,
} from '../model';
import { createBiomeAddress, createOccurrenceAddress } from '../addresses';
import { sourceOfferPointStoreKey } from '../batchState';
import { authoredAcquisitionSources } from '../acquisition/acquisition-sources';
import {
  acquisitionSiteStorageKey,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
} from '../acquisition/artificer';
import type { RoomOccurrenceRole, RoomStateContext } from '../room-state/declaration';
import { createDefaultRoomState } from '../room-state/defaults';
import { reconcileRoomEncounterState } from '../room-state/encounter-reconciliation';
import { createDefaultRoomEncounterState } from '../room-state/encounter-envelope';
import { activeRoomActionReferences, roomActionKey } from '../room-actions/state';
import { reconcileReplacementRoomState } from '../room-state/replacement';
import { carryRerolledRecords } from '../rerolls';
import {
  normalDecisionProgressionForLayout,
  selectedExitKey,
  selectedOrdinaryBatchIndex,
  hubVisitSlotKeys,
} from '../topology/query';
import { fieldsDefaultActiveCageCount } from '../fields';
import { resolveRoutePosition } from '../route-context';
import { resolveEntryDeclaration } from '../room-state/entry-resolution';
import { composeStartingReward } from '../room-state/starting-reward';

import {
  failCommand,
  requireOccurrence,
  declaredRoom,
  requireRoom,
  requireTopology,
  type LocatedBiome,
} from './contract';
import { replaceOccurrence, updateOccurrenceTopology } from './occurrence/mutation';
import type { RoomReplacementCommand } from './types';

function resolvedBatchStore(
  topology: BiomeTopology,
  decision: ExitDecision,
  command: RoomReplacementCommand,
): string | undefined {
  if (decision.normal.kind !== 'batch') return undefined;
  if (decision.normal.rewardStore.kind === 'authoredBaseStore') {
    return decision.normal.rewardStore.baseRewardStoreKey ?? undefined;
  }
  if (decision.normal.rewardStore.kind === 'none') return undefined;
  if (decision.source.kind !== 'occurrence') {
    failCommand(command, 'a Hub batch cannot derive a source reward wheel');
  }
  const storeKey = sourceOfferPointStoreKey(topology, decision.source);
  if (storeKey === undefined) {
    failCommand(command, 'source-derived reward store requires an active ShipCombat wheel');
  }
  return storeKey;
}

function incomingStore(
  topology: BiomeTopology,
  source: ExitDecisionSource,
  command: RoomReplacementCommand,
): string | undefined {
  if (source.kind !== 'occurrence') return undefined;
  const owner = topology.decisions.find(
    (decision): decision is ExitDecision =>
      decision.kind === 'exit' &&
      decision.normal.kind === 'batch' &&
      decision.normal.targets.some((target) => target.occurrenceId === source.occurrenceId),
  );
  return owner === undefined ? undefined : resolvedBatchStore(topology, owner, command);
}

function prebossRole(
  room: RoomDeclaration,
  targetIndex: number,
  command: RoomReplacementCommand,
): RoomOccurrenceRole {
  if (room.kind !== 'Preboss') return 'ordinary';
  const policy = room.prebossBatchPolicy;
  if (policy === undefined) failCommand(command, `${room.gameName} has no Preboss batch policy`);
  if (policy.kind === 'retainNormalPeers' || targetIndex === 0) return 'prebossShop';
  if (policy.remainingOffers.kind !== 'counted') {
    failCommand(command, `${room.gameName} has no remaining Preboss offer for this exit`);
  }
  return 'prebossFreeReward';
}

interface OccurrenceContext {
  readonly role: RoomOccurrenceRole;
  readonly entryActive: boolean;
  readonly resolvedStoreKey?: string;
  readonly owner?: ExitDecision;
}

function reconcileReplacementAcquisitionSites(
  located: LocatedBiome,
  previous: RoomOccurrence,
  replacement: RoomOccurrence,
  routeStartIncoming?: import('../model').AuthoredRewardState,
): Readonly<Record<string, AuthoredAcquisitionSiteState>> | undefined {
  const biome = createBiomeAddress(located.routeKey, located.layout.biomeKey);
  const owner = createOccurrenceAddress(biome, replacement.occurrenceId);
  const sites: Record<string, AuthoredAcquisitionSiteState> = {
    ...(replacement.acquisitionSites ?? {}),
  };
  // Timing is assessed by edit settlement; retain representable payload here.
  for (const [siteKey, site] of Object.entries(previous.acquisitionSites ?? {})) {
    const entries = Object.fromEntries(
      Object.entries(site.pickupEntries ?? {}).filter(
        ([key]) =>
          siteKey === 'hermesShrineDelivery' ||
          parseClockedTraitGeneratedPickupEntryKey(key) !== undefined,
      ),
    );
    if (Object.keys(entries).length > 0)
      sites[siteKey] = Object.freeze({
        ...(sites[siteKey] ?? {}),
        pickupEntries: Object.freeze({ ...(sites[siteKey]?.pickupEntries ?? {}), ...entries }),
      });
  }
  for (const source of authoredAcquisitionSources(biome, replacement, routeStartIncoming)) {
    const sourceOwner = source.acquisition.owner;
    const role = source.acquisition.acquisitionRole;
    if (source.reward.dispositionByAcquisitionRole[role]?.kind !== 'artificer') continue;
    const siteKey = acquisitionSiteStorageKey(artificerAcquisitionSite(owner, sourceOwner));
    const entryKey = artificerReplacementEntryKey(sourceOwner, role);
    const previousEntries = previous.acquisitionSites?.[siteKey]?.pickupEntries;
    if (previousEntries === undefined || !Object.hasOwn(previousEntries, entryKey)) continue;
    const current = sites[siteKey];
    sites[siteKey] = Object.freeze({
      ...current,
      pickupEntries: Object.freeze({
        ...(current?.pickupEntries ?? {}),
        [entryKey]: previousEntries[entryKey]!,
      }),
    });
  }
  return Object.keys(sites).length === 0 ? undefined : Object.freeze(sites);
}

/**
 * Carries an occurrence's room-local authorship onto a replacement declaration:
 * only the actions the replacement can host, then its required defaults, and
 * the rerolled items whose first draw the replacement kept.
 */
export function reconcileReplacementRoomLocalState(
  catalog: Catalog,
  route: ProjectDocument['route'],
  located: LocatedBiome,
  previous: RoomOccurrence,
  replacement: RoomOccurrence,
): RoomOccurrence {
  const biome = createBiomeAddress(located.routeKey, located.layout.biomeKey);
  const routePosition = resolveRoutePosition(catalog, route, located.layout.biomeKey);
  const firstPlan = route.biomes[0];
  const startingReward =
    routePosition.isFirst &&
    firstPlan?.biomeKey === located.layout.biomeKey &&
    firstPlan.topology?.startOccurrenceId === replacement.occurrenceId
      ? composeStartingReward(route.loadout.startingReward, replacement.startingRewardAcquisition)
      : undefined;
  const acquisitionSites = reconcileReplacementAcquisitionSites(
    located,
    previous,
    replacement,
    startingReward ?? undefined,
  );
  const withSites = Object.freeze({
    ...replacement,
    ...(acquisitionSites === undefined ? {} : { acquisitionSites }),
    roomActions: previous.roomActions,
  });
  const topology = located.plan.topology;
  if (topology === null) throw new Error('a replaced room needs its biome topology');
  const activeKeys = new Set(
    activeRoomActionReferences(
      catalog,
      biome,
      topology,
      withSites,
      routePosition,
      startingReward === undefined
        ? undefined
        : {
            incomingRewardBinding: catalog.runStartReward.incomingReward,
            incomingRewardState: startingReward,
          },
    ).map(roomActionKey),
  );
  const retained = previous.roomActions.order.filter((reference) =>
    activeKeys.has(roomActionKey(reference)),
  );
  return carryRerolledRecords(
    biome,
    previous,
    Object.freeze({
      ...withSites,
      roomActions: Object.freeze({ order: Object.freeze(retained) }),
    }),
  );
}

function occurrenceContext(
  topology: BiomeTopology,
  catalog: Catalog,
  located: LocatedBiome,
  occurrenceId: OccurrenceId,
  command: RoomReplacementCommand,
  replacementRoom: RoomDeclaration,
): OccurrenceContext {
  if (topology.startOccurrenceId === occurrenceId) {
    return Object.freeze({ role: 'ordinary', entryActive: true });
  }
  for (const decision of topology.decisions) {
    if (decision.kind === 'hub') {
      if (decision.openTargets.some((target) => target.occurrenceId === occurrenceId)) {
        return Object.freeze({
          role: 'ordinary',
          entryActive: decision.openTargets.some(
            (target) =>
              target.occurrenceId === occurrenceId &&
              hubVisitSlotKeys(decision).includes(target.hubSlotKey),
          ),
        });
      }
      continue;
    }
    if (decision.kind === 'localVisit') {
      if (
        Object.values(decision.targetsBySlot).some((target) => target.occurrenceId === occurrenceId)
      ) {
        return Object.freeze({
          role: 'ordinary',
          entryActive: decision.visitOrder.includes(occurrenceId),
        });
      }
      continue;
    }
    const targetIndex = decision.normal.targets.findIndex(
      (target) => target.occurrenceId === occurrenceId,
    );
    if (targetIndex < 0) continue;
    const room = replacementRoom;
    const role = prebossRole(room, targetIndex, command);
    const target = decision.normal.targets[targetIndex];
    const resolvedStoreKey =
      role === 'prebossFreeReward'
        ? (room.individualRewardStoreKey ??
          room.forcedRewardStoreKey ??
          incomingStore(topology, decision.source, command))
        : resolvedBatchStore(topology, decision, command);
    return Object.freeze({
      role,
      entryActive: target?.exitKey === selectedExitKey(decision),
      ...(resolvedStoreKey === undefined ? {} : { resolvedStoreKey }),
      owner: decision,
    });
  }
  failCommand(command, `occurrence ${occurrenceId} has no structural owner`);
}

function asRoomStateContext(
  routeKey: string,
  context: OccurrenceContext,
  loadout: LocatedBiome['loadout'],
  activeCageCount?: number,
): RoomStateContext {
  return Object.freeze({
    routeKey,
    role: context.role,
    entryActive: context.entryActive,
    loadout,
    ...(activeCageCount === undefined ? {} : { activeCageCount }),
    ...(context.resolvedStoreKey === undefined
      ? {}
      : { resolvedStoreKey: context.resolvedStoreKey }),
  });
}

function requireOrdinaryBatchTarget(
  topology: BiomeTopology,
  catalog: Catalog,
  located: LocatedBiome,
  occurrenceId: OccurrenceId,
  replacement: RoomDeclaration,
  command: RoomReplacementCommand,
): void {
  const context = occurrenceContext(topology, catalog, located, occurrenceId, command, replacement);
  if (context.owner === undefined || context.owner.normal.kind !== 'batch') return;
  const ownerTargets = context.owner.normal.targets.map((target) => {
    const occurrence = topology.occurrences.find(
      (candidate) => candidate.occurrenceId === target.occurrenceId,
    );
    return occurrence?.occurrenceId === occurrenceId
      ? replacement
      : occurrence === undefined
        ? undefined
        : catalog.rooms.byKey[occurrence.gameName];
  });
  if (ownerTargets.some((room) => room?.prebossBatchPolicy?.kind === 'takeOverNormalDoors')) {
    failCommand(
      command,
      'takeover Preboss targets can only change through their atomic batch command',
    );
  }
  if (
    replacement.kind === 'Boss' ||
    replacement.kind === 'Intro' ||
    replacement.kind === 'Opening' ||
    replacement.kind === 'PostBoss'
  ) {
    failCommand(command, `${replacement.gameName} is not an ordinary normal-door target`);
  }
  if (replacement.kind === 'PreHub' && located.layout.progression.kind !== 'hub') {
    failCommand(command, `${replacement.gameName} is not an ordinary normal-door target`);
  }
  if (replacement.prebossBatchPolicy?.kind === 'takeOverNormalDoors') {
    failCommand(command, 'takeover Preboss targets require an atomic takeover batch command');
  }
  const progression = normalDecisionProgressionForLayout(located.layout);
  if (progression?.progressionPolicy.kind === 'staged') {
    const batchIndex =
      context.owner.source.kind === 'occurrence'
        ? selectedOrdinaryBatchIndex(topology, context.owner.source.occurrenceId)
        : undefined;
    const stage =
      batchIndex === undefined ? undefined : progression.progressionPolicy.stages[batchIndex];
    if (stage === undefined || !stage.roomGameNames.includes(replacement.gameName)) {
      failCommand(
        command,
        `${replacement.gameName} is not available in stage ${stage?.key ?? '?'}`,
      );
    }
  }
}

function reconcileSourceRewardStore(
  topology: BiomeTopology,
  located: LocatedBiome,
  occurrenceId: OccurrenceId,
  replacementRoom: RoomDeclaration,
): BiomeTopology {
  const progression = normalDecisionProgressionForLayout(located.layout);
  if (progression === undefined) return topology;
  const sourceRoomTemplateKey =
    replacementRoom.mode.kind === 'authored' ? replacementRoom.mode.templateKey : undefined;
  const policy =
    (sourceRoomTemplateKey === undefined
      ? undefined
      : progression.rewardStoreOverrides.find(
          (override) => override.sourceRoomTemplateKey === sourceRoomTemplateKey,
        )?.policy) ?? progression.rewardStorePolicy;
  return Object.freeze({
    ...topology,
    decisions: Object.freeze(
      topology.decisions.map((decision) => {
        if (
          decision.kind !== 'exit' ||
          decision.source.kind !== 'occurrence' ||
          decision.source.occurrenceId !== occurrenceId
        ) {
          return decision;
        }
        const current = decision.normal.rewardStore;
        const rewardStore =
          policy.kind === 'authoredBaseStore' &&
          current.kind === 'authoredBaseStore' &&
          (current.baseRewardStoreKey === null ||
            policy.storeKeys.includes(current.baseRewardStoreKey))
            ? current
            : policy.kind === 'authoredBaseStore'
              ? Object.freeze({ kind: 'authoredBaseStore' as const, baseRewardStoreKey: null })
              : Object.freeze({ kind: policy.kind });
        return rewardStore === current
          ? decision
          : Object.freeze({
              ...decision,
              normal: Object.freeze({ ...decision.normal, rewardStore }),
            });
      }),
    ),
  });
}

export function applyRoomReplacementCommand(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: RoomReplacementCommand,
): ProjectDocument {
  const current = requireTopology(located.plan, command);
  const occurrence = requireOccurrence(located.plan, command.occurrence.occurrenceId, command);
  if (occurrence.gameName === command.gameName) return document;
  if (occurrence.anomalyReplacement !== undefined)
    failCommand(command, 'an Anomaly occurrence changes through its Anomaly commands');
  const replacedRoom = declaredRoom(catalog, occurrence.gameName, command);
  const routePosition = resolveRoutePosition(catalog, document.route, located.plan.biomeKey);
  const replacementRoom = resolveEntryDeclaration(
    requireRoom(catalog, command.gameName, located.layout.biomeKey, command),
    routePosition,
  );
  if (
    replacementRoom.kind === 'Preboss' &&
    located.routePosition.completion.prebossRoomGameName !== replacementRoom.gameName
  ) {
    failCommand(
      command,
      `${replacementRoom.gameName} is not this route position's declared Preboss`,
    );
  }
  if (current.startOccurrenceId === occurrence.occurrenceId) {
    const allowed = biomeStartRoomGameNames(
      resolveBiomeStart(catalog, located.routeKey, located.layout),
    );
    if (!allowed.includes(replacementRoom.gameName)) {
      failCommand(command, `${replacementRoom.gameName} is not a declared start room`);
    }
  }
  const hubTarget = current.decisions.find(
    (decision) =>
      decision.kind === 'hub' &&
      decision.openTargets.some((target) => target.occurrenceId === occurrence.occurrenceId),
  );
  if (hubTarget !== undefined) failCommand(command, 'Hub slot identity is declaration-fixed');
  const localVisitTarget = current.decisions.find(
    (decision) =>
      decision.kind === 'localVisit' &&
      Object.values(decision.targetsBySlot).some(
        (target) => target.occurrenceId === occurrence.occurrenceId,
      ),
  );
  if (localVisitTarget !== undefined) {
    failCommand(command, 'local visit slot identity is declaration-fixed');
  }
  requireOrdinaryBatchTarget(
    current,
    catalog,
    located,
    occurrence.occurrenceId,
    replacementRoom,
    command,
  );
  if (
    replacementRoom.kind === 'Preboss' &&
    current.decisions.some(
      (decision) =>
        decision.kind === 'exit' &&
        decision.source.kind === 'occurrence' &&
        decision.source.occurrenceId === occurrence.occurrenceId,
    )
  ) {
    failCommand(command, 'remove the downstream exit decision before selecting a Preboss room');
  }
  const context = occurrenceContext(
    current,
    catalog,
    located,
    occurrence.occurrenceId,
    command,
    replacementRoom,
  );
  const replacementDefault = createDefaultRoomState(
    catalog,
    replacementRoom,
    asRoomStateContext(
      located.routePosition.routeKey,
      context,
      located.loadout,
      context.owner === undefined
        ? undefined
        : fieldsDefaultActiveCageCount({
            catalog,
            layout: located.layout,
            topology: current,
            decision: context.owner,
            room: replacementRoom,
            replacingOccurrenceId: occurrence.occurrenceId,
          }),
    ),
  );
  const replacementState = reconcileReplacementRoomState(
    catalog,
    resolveEntryDeclaration(replacedRoom, routePosition),
    occurrence.state,
    replacementRoom,
    replacementDefault,
  );
  const replacementDraft: RoomOccurrence = Object.freeze({
    occurrenceId: occurrence.occurrenceId,
    gameName: replacementRoom.gameName,
    ...(occurrence.fountainRarityResult !== undefined &&
    (replacementRoom.hasRequiredFountain ||
      (replacementRoom.mode.kind === 'authored' && replacementRoom.mode.templateKey === 'Fountain'))
      ? { fountainRarityResult: occurrence.fountainRarityResult }
      : {}),
    // Timed outcomes are keyed by their source; where one lands is the walk's judgment.
    ...(occurrence.steadyGrowthOutcomes === undefined
      ? {}
      : { steadyGrowthOutcomes: occurrence.steadyGrowthOutcomes }),
    ...(occurrence.transcendentEmbryoOutcomes === undefined
      ? {}
      : { transcendentEmbryoOutcomes: occurrence.transcendentEmbryoOutcomes }),
    state: replacementState,
    ...(current.startOccurrenceId === occurrence.occurrenceId && routePosition.isFirst
      ? occurrence.startingRewardAcquisition === undefined
        ? {}
        : { startingRewardAcquisition: occurrence.startingRewardAcquisition }
      : {}),
    ...(replacementState.kind === 'shop' && replacementState.shop !== undefined
      ? { acquisitionSites: Object.freeze({ roomExit: Object.freeze({}) }) }
      : {}),
    encounters: reconcileRoomEncounterState(
      catalog,
      resolveEntryDeclaration(replacedRoom, routePosition),
      occurrence.encounters,
      replacementRoom,
      createDefaultRoomEncounterState(
        catalog,
        replacementRoom,
        `occurrences.${occurrence.occurrenceId}.encounters`,
      ),
    ),
    roomActions: occurrence.roomActions,
    additionalExits: occurrence.additionalExits ?? Object.freeze([]),
  });
  const replacement = reconcileReplacementRoomLocalState(
    catalog,
    document.route,
    located,
    occurrence,
    replacementDraft,
  );
  return updateOccurrenceTopology(
    document,
    located,
    reconcileSourceRewardStore(
      replaceOccurrence(current, replacement),
      located,
      occurrence.occurrenceId,
      replacementRoom,
    ),
  );
}
