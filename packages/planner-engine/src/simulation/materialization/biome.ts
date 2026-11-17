import type {
  BiomeLayout,
  Catalog,
  HubDecisionDescriptor,
  RoomDeclaration,
} from '../../catalog-schema';
import {
  createBiomeAddress,
  createBatchRewardStoreAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createHubDecisionAddress,
  createHubVisitAddress,
  createHubFountainAddress,
  type BiomeAddress,
  type ExitDecisionSourceAddress,
} from '../../authored-project/addresses';
import type {
  AuthoredBiomeState,
  AuthoredBiomePlan,
  BiomeTopology,
  ExitDecision,
  ExitDecisionSource,
  ExitTargetReference,
  HubDecision,
  OccurrenceId,
  RoomOccurrence,
  RouteWeaponAspectLoadout,
} from '../../authored-project/model';
import type { ResolvedRoutePosition } from '../../authored-project/route-context';
import { isRouteCompletionRoom } from '../../authored-project/completion-boss';
import {
  additionalExitsForDecision,
  bossDoorRewardStoreLinkForSource,
  exitDecisionForSource,
  hubDecisionHandoffReadiness,
  hubTerminalTakeoverForSource,
  isExactTerminalTakeoverEnvelope,
  selectedExitContinuation,
  selectedExitKey,
} from '../../authored-project/topology/query';
import { legalTopologyOccurrenceRoom } from '../../authored-project/topology/room-ownership';
import type { CompleteBiomeCompletenessResult } from '../completeness';
import { batchTakesOverNormalDoors } from './decision-facts';
import {
  BiomeMaterializationContractError,
  canonicalPhysicalExits,
  materializeAdditionalContinuations,
  materializeBatch,
  selectedBatchContinuation,
} from './batch';
import { clockworkDoors, type ClockworkBatchDoors } from '../../authored-project/clockwork-doors';
import { materializeHubDecision } from './hub';
import { materializeAuthoredRoom } from './rooms/assemble';
import type {
  BiomeMaterializationLoadout,
  CanonicalAuthoredRoom,
  CanonicalAdditionalContinuation,
  CanonicalBatch,
  CanonicalBiome,
  CanonicalBiomeState,
  CanonicalDecision,
  CanonicalDecisionParent,
  CanonicalFixedRoomLink,
  CanonicalRoomReference,
  MaterializedBiomePrefix,
  MaterializedExitDecisionFrontier,
  MaterializedHubContinuationFrontier,
  MaterializedHubDecisionFrontier,
} from './model';

function fail(detail: string): never {
  throw new BiomeMaterializationContractError(detail);
}

/** A selection is a nonblank key, or null where the route's save profile fixes it. */
function authoredOrAbsent(value: unknown): boolean {
  return value === null || (typeof value === 'string' && value.length > 0);
}

function requireLoadout(context: BiomeMaterializationLoadout): BiomeMaterializationLoadout {
  if (
    context === null ||
    typeof context !== 'object' ||
    !authoredOrAbsent(context.weaponKey) ||
    !authoredOrAbsent(context.aspectKey) ||
    context.fearRanks === undefined
  ) {
    fail('public biome materialization requires a route weapon and aspect loadout');
  }
  return Object.freeze({
    weaponKey: context.weaponKey,
    aspectKey: context.aspectKey,
    fearRanks: context.fearRanks,
    startingReward: context.startingReward,
  });
}

function sourceAddress(source: ExitDecisionSource): ExitDecisionSourceAddress {
  return source.kind === 'occurrence'
    ? Object.freeze({ kind: 'occurrence', occurrenceId: source.occurrenceId })
    : Object.freeze({ kind: 'hubDecision', decisionKey: source.decisionKey });
}

function requireLayout(
  catalog: Catalog,
  biome: BiomeAddress,
  position: ResolvedRoutePosition,
): BiomeLayout {
  const route = catalog.routes.byKey[biome.routeKey];
  if (
    route === undefined ||
    position.biomeKey !== biome.biomeKey ||
    !position.itineraryBiomeKeys.includes(biome.biomeKey)
  ) {
    fail(`${biome.routeKey} does not place biome ${biome.biomeKey}`);
  }
  const layout = catalog.biomeLayouts.byKey[biome.biomeKey];
  if (layout === undefined) fail(`catalog has no ${biome.biomeKey} layout`);
  return layout;
}

function occurrenceMap(topology: BiomeTopology): ReadonlyMap<OccurrenceId, RoomOccurrence> {
  return new Map(topology.occurrences.map((occurrence) => [occurrence.occurrenceId, occurrence]));
}

function requireOccurrence(
  occurrences: ReadonlyMap<OccurrenceId, RoomOccurrence>,
  occurrenceId: OccurrenceId,
): RoomOccurrence {
  const occurrence = occurrences.get(occurrenceId);
  if (occurrence === undefined) fail(`trusted topology lost occurrence ${occurrenceId}`);
  return occurrence;
}

function requireRoom(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
  occurrence: RoomOccurrence,
): RoomDeclaration {
  const room = legalTopologyOccurrenceRoom(catalog, layout, topology, occurrence.occurrenceId);
  if (room === undefined) fail(`trusted topology lost legal room ${occurrence.gameName}`);
  return room;
}

function roomReference(room: CanonicalAuthoredRoom): CanonicalRoomReference {
  return Object.freeze({
    origin: room.origin,
    occurrenceId: room.occurrenceId,
    gameName: room.gameName,
  });
}

function canonicalBiomeState(biomeKey: string, state: AuthoredBiomeState): CanonicalBiomeState {
  const unresolved = Object.entries(state).find(([, value]) => value === null);
  if (unresolved !== undefined) fail(`${biomeKey} has no authored ${unresolved[0]}`);
  return Object.freeze(
    Object.fromEntries(Object.entries(state)) as Record<string, boolean | number | string>,
  );
}
function hubDecisionForSource(
  topology: BiomeTopology,
  descriptor: HubDecisionDescriptor,
  source: ExitDecisionSource,
): HubDecision | undefined {
  if (source.kind !== 'occurrence') return undefined;
  return topology.decisions.find(
    (candidate): candidate is HubDecision =>
      candidate.kind === 'hub' &&
      candidate.hubKey === descriptor.hubKey &&
      candidate.source.occurrenceId === source.occurrenceId,
  );
}

function handoffDecision(topology: BiomeTopology, descriptor: HubDecisionDescriptor): ExitDecision {
  const decision = exitDecisionForSource(topology, {
    kind: 'hubDecision',
    decisionKey: descriptor.hubKey,
  });
  if (decision === undefined) fail(`${descriptor.hubKey} completed-Hub exit is missing`);
  return decision;
}

function materializeStart(
  catalog: Catalog,
  biome: BiomeAddress,
  routePosition: ResolvedRoutePosition,
  layout: BiomeLayout,
  topology: BiomeTopology,
  occurrence: RoomOccurrence,
  loadout: BiomeMaterializationLoadout,
): CanonicalAuthoredRoom {
  const room = requireRoom(catalog, layout, topology, occurrence);
  return materializeAuthoredRoom({
    catalog,
    biome,
    topology,
    routePosition,
    room,
    occurrence,
    role: 'ordinary',
    entered: true,
    entry: true,
    ...(loadout === undefined ? {} : { loadout }),
  });
}

function prefix(
  biome: BiomeAddress,
  biomeState: CanonicalBiomeState,
  entryRoom: CanonicalAuthoredRoom | undefined,
  decisions: readonly CanonicalDecision[],
  frontier?: MaterializedExitDecisionFrontier | MaterializedHubDecisionFrontier,
  fixedRoomLinks?: readonly CanonicalFixedRoomLink[],
): MaterializedBiomePrefix {
  return Object.freeze({
    kind: 'biomePrefix',
    routeKey: biome.routeKey,
    biomeKey: biome.biomeKey,
    ...(entryRoom === undefined ? {} : { entryRoom }),
    decisions: Object.freeze([...decisions]),
    ...(fixedRoomLinks === undefined ? {} : { fixedRoomLinks }),
    ...(frontier === undefined ? {} : { frontier }),
    biomeState,
  });
}

function fixedRoomSuccessor(
  catalog: Catalog,
  biome: BiomeAddress,
  routePosition: ResolvedRoutePosition,
  layout: BiomeLayout,
  topology: BiomeTopology,
  occurrences: ReadonlyMap<OccurrenceId, RoomOccurrence>,
  source: CanonicalAuthoredRoom,
  loadout: BiomeMaterializationLoadout,
): CanonicalFixedRoomLink | undefined {
  const link = topology.fixedRoomLinks.find(
    (candidate) => candidate.sourceOccurrenceId === source.occurrenceId,
  );
  if (link === undefined) return undefined;
  const occurrence = requireOccurrence(occurrences, link.targetOccurrenceId);
  const room = requireRoom(catalog, layout, topology, occurrence);
  if (room.kind === 'PostBoss' && room.gameName !== routePosition.completion.postbossRoomGameName) {
    fail(`trusted topology lost route-position Postboss ${occurrence.gameName}`);
  }
  const target = materializeAuthoredRoom({
    catalog,
    biome,
    topology,
    routePosition,
    room,
    occurrence,
    role: 'ordinary',
    entered: true,
    // The boss door runs the ordinary door rule. Where the author owns that
    // roll the authored value is the batch store outright; it is not a tweak
    // to the host's store, so it replaces the Preboss inheritance rather than
    // layering over it. Absent, the link is unresolved and the previous
    // inheritance stands, which is what every pinned or excluded door needs.
    ...(link.rewardStoreKey !== undefined
      ? { batchStoreKey: link.rewardStoreKey }
      : source.kind === 'authored' && source.incomingReward?.resolvedStoreKey !== undefined
        ? { batchStoreKey: source.incomingReward.resolvedStoreKey }
        : {}),
    loadout,
    configuredRivalsRank: loadout.fearRanks.BossDifficultyShrineUpgrade ?? 0,
  });
  // The store this door rolls is decided as the source room is left, resolved
  // or not, and is addressed by that room, as the completeness pass addresses it.
  const bossDoor = bossDoorRewardStoreLinkForSource(catalog, topology, source.occurrenceId);
  return Object.freeze({
    kind: 'fixedRoomLink',
    source,
    target,
    ...(bossDoor === undefined
      ? {}
      : {
          bossDoorRewardStore: Object.freeze({
            origin: createBatchRewardStoreAddress(biome, {
              kind: 'occurrence',
              occurrenceId: source.occurrenceId,
            }),
            ...(link.rewardStoreKey === undefined ? {} : { storeKey: link.rewardStoreKey }),
          }),
        }),
  });
}

function fixedRoomChain(
  catalog: Catalog,
  biome: BiomeAddress,
  routePosition: ResolvedRoutePosition,
  layout: BiomeLayout,
  topology: BiomeTopology,
  occurrences: ReadonlyMap<OccurrenceId, RoomOccurrence>,
  source: CanonicalAuthoredRoom,
  loadout: BiomeMaterializationLoadout,
): readonly CanonicalFixedRoomLink[] {
  const links: CanonicalFixedRoomLink[] = [];
  let current = source;
  const visited = new Set<OccurrenceId>();
  while (!visited.has(current.occurrenceId)) {
    visited.add(current.occurrenceId);
    const link = fixedRoomSuccessor(
      catalog,
      biome,
      routePosition,
      layout,
      topology,
      occurrences,
      current,
      loadout,
    );
    if (link === undefined) break;
    links.push(link);
    current = link.target;
  }
  return Object.freeze(links);
}

/**
 * A completion chain ends the biome only at its terminal room: the Postboss,
 * or the Boss where the route position has none. A chain stopped earlier, by
 * a plan end, publishes its last room as an outgoing frontier with no doors.
 */
function completionChainPrefix(
  catalog: Catalog,
  biome: BiomeAddress,
  routePosition: ResolvedRoutePosition,
  biomeState: CanonicalBiomeState,
  entryRoom: CanonicalAuthoredRoom,
  decisions: readonly CanonicalDecision[],
  chainStart: CanonicalAuthoredRoom,
  links: readonly CanonicalFixedRoomLink[],
  end: OccurrenceId | undefined,
): MaterializedBiomePrefix {
  const last = links.at(-1)?.target ?? chainStart;
  const terminal =
    isRouteCompletionRoom(catalog, routePosition, last.gameName) &&
    (routePosition.completion.postbossRoomGameName === null ||
      last.gameName === routePosition.completion.postbossRoomGameName);
  const fixedRoomLinks = links.length === 0 ? undefined : links;
  if (terminal) return prefix(biome, biomeState, entryRoom, decisions, undefined, fixedRoomLinks);
  return prefix(
    biome,
    biomeState,
    entryRoom,
    decisions,
    decisionFrontier(
      biome,
      undefined,
      Object.freeze({ kind: 'occurrence', occurrenceId: last.occurrenceId }),
      roomReference(last),
      undefined,
      undefined,
      undefined,
      last.occurrenceId === end,
    ),
    fixedRoomLinks,
  );
}

/**
 * N's bounded Hub progression has two deliberately narrow empty envelopes.
 * They still complete the entered source-room lifecycle against an empty
 * outgoing projection: Opening exposes its depth-one entry picker, and the
 * selected PreHub exposes the depth-two terminal Hub takeover. Ordinary empty
 * decisions intentionally do not acquire this continuation behavior.
 */
function hubContinuationFrontier(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
  source: ExitDecisionSource,
  decision: ExitDecision | undefined,
): MaterializedHubContinuationFrontier | undefined {
  if (
    layout.progression.kind !== 'hub' ||
    source.kind !== 'occurrence' ||
    decision === undefined ||
    !isExactTerminalTakeoverEnvelope(decision)
  ) {
    return undefined;
  }
  if (source.occurrenceId === topology.startOccurrenceId) {
    return Object.freeze({ kind: 'boundedEntry', hubKey: layout.progression.hubKey });
  }
  const terminal = hubTerminalTakeoverForSource(catalog, layout, topology, source);
  return terminal === undefined
    ? undefined
    : Object.freeze({ kind: 'terminalTakeover', hubKey: terminal.hubKey });
}

function decisionFrontier(
  biome: BiomeAddress,
  decision: ExitDecision | undefined,
  source: ExitDecisionSource,
  parent: CanonicalDecisionParent,
  partial?: CanonicalBatch,
  hubContinuation?: MaterializedHubContinuationFrontier,
  additional: readonly CanonicalAdditionalContinuation[] = Object.freeze([]),
  planEnd = false,
): MaterializedExitDecisionFrontier {
  const address = sourceAddress(source);
  const pickedExitKey = decision === undefined ? null : selectedExitKey(decision);
  if (decision?.selection.kind === 'derived' && pickedExitKey === undefined) {
    fail('complete width-one batch has no target');
  }
  return Object.freeze({
    kind: 'exitDecision',
    origin: createExitDecisionAddress(biome, address),
    parent,
    targets: partial?.targets ?? Object.freeze([]),
    additional,
    ...(partial === undefined ? {} : { partialBatch: partial, batchState: partial.batchState }),
    selectedExitKey: pickedExitKey ?? null,
    selectedOrigin: createExitSelectionAddress(biome, address),
    ...(hubContinuation === undefined ? {} : { hubContinuation }),
    ...(planEnd ? { planEnd: true as const } : {}),
  });
}

function isCompleteBatch(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
  occurrences: ReadonlyMap<OccurrenceId, RoomOccurrence>,
  decision: ExitDecision,
): boolean {
  if (decision.selection.kind === 'unresolved') return false;
  const normal = decision.normal;
  const takeover = batchTakesOverNormalDoors(
    catalog,
    (occurrenceId) => occurrences.get(occurrenceId),
    decision,
  );
  const physicalExits = canonicalPhysicalExits(catalog, layout, topology, decision.source);
  const allPhysicalTargets = [...physicalExits.keys()].every((exitKey) =>
    normal.targets.some((target) => target.exitKey === exitKey),
  );
  const hasStore =
    takeover ||
    normal.rewardStore.kind !== 'authoredBaseStore' ||
    normal.rewardStore.baseRewardStoreKey !== null;
  const selected = selectedExitContinuation(
    decision,
    additionalExitsForDecision(topology, decision),
  );
  if (decision.selection.kind === 'derived' && selected?.kind !== 'normal') {
    fail('complete width-one batch has no target');
  }
  const pickedOccurrence =
    selected?.kind === 'normal'
      ? occurrences.get(selected.target.occurrenceId)
      : selected?.kind === 'additional'
        ? occurrences.get(selected.exit.occurrenceId)
        : undefined;
  const selectedChaos = selected?.kind === 'additional' && selected.exit.kind === 'chaos';
  return (
    (selectedChaos || (allPhysicalTargets && hasStore)) &&
    selected !== undefined &&
    !(pickedOccurrence?.state.kind === 'shop' && pickedOccurrence.state.shop === undefined)
  );
}

function materializeContiguousBatchPrefix(
  catalog: Catalog,
  biome: BiomeAddress,
  routePosition: ResolvedRoutePosition,
  layout: BiomeLayout,
  topology: BiomeTopology,
  occurrences: ReadonlyMap<OccurrenceId, RoomOccurrence>,
  decision: ExitDecision | undefined,
  parent: CanonicalDecisionParent,
  sourceRoom: RoomDeclaration | undefined,
  sourceAuthoredRoom: CanonicalAuthoredRoom | undefined,
  clockwork: ClockworkBatchDoors | undefined,
  loadout?: RouteWeaponAspectLoadout,
): CanonicalBatch | undefined {
  if (decision === undefined || sourceRoom === undefined) return undefined;
  const takeover = batchTakesOverNormalDoors(
    catalog,
    (occurrenceId) => occurrences.get(occurrenceId),
    decision,
  );
  if (
    !takeover &&
    decision.normal.rewardStore.kind === 'authoredBaseStore' &&
    decision.normal.rewardStore.baseRewardStoreKey === null
  ) {
    return undefined;
  }
  const targetsByExit = new Map(
    decision.normal.targets.map((target) => [target.exitKey, target] as const),
  );
  const physicalExits = canonicalPhysicalExits(catalog, layout, topology, decision.source);
  const contiguous: ExitTargetReference[] = [];
  for (const exitKey of physicalExits.keys()) {
    const target = targetsByExit.get(exitKey);
    if (target === undefined) break;
    contiguous.push(target);
  }
  if (contiguous.length === 0) return undefined;
  const partialDecision: ExitDecision = Object.freeze({
    ...decision,
    normal: Object.freeze({ ...decision.normal, targets: Object.freeze(contiguous) }),
  });
  return materializeBatch(
    catalog,
    biome,
    routePosition,
    layout,
    topology,
    occurrences,
    partialDecision,
    parent,
    sourceAuthoredRoom,
    clockwork,
    { allowUnselected: true, physicalExits },
    loadout,
  );
}

/**
 * Materializes only the structurally complete selected prefix. The first
 * absent or unresolved decision remains explicit frontier state; it is never
 * silently reinterpreted as a completed room choice.
 */
export function materializeBiomePrefix(
  catalog: Catalog,
  biome: BiomeAddress,
  routePosition: ResolvedRoutePosition,
  plan: AuthoredBiomePlan,
  loadout: BiomeMaterializationLoadout,
  /** The plan's end room, whose exit selection and later structure the plan already leaves out. */
  end?: OccurrenceId,
): MaterializedBiomePrefix | null {
  loadout = requireLoadout(loadout);
  const layout = requireLayout(catalog, biome, routePosition);
  if (Object.values(plan.state).some((value) => value === null)) return null;
  const biomeState = canonicalBiomeState(layout.biomeKey, plan.state);
  const topology = plan.topology;
  if (topology === null) return prefix(biome, biomeState, undefined, []);
  const occurrences = occurrenceMap(topology);
  const startOccurrence = requireOccurrence(occurrences, topology.startOccurrenceId);
  const entryRoom = materializeStart(
    catalog,
    biome,
    routePosition,
    layout,
    topology,
    startOccurrence,
    loadout,
  );
  const decisions: CanonicalDecision[] = [];
  const fixedRoomLinks: CanonicalFixedRoomLink[] = [];
  let current = entryRoom;
  const clockwork = clockworkDoors(catalog, layout, topology, plan.state);
  const traversed = new Set<OccurrenceId>();
  while (!traversed.has(current.occurrenceId)) {
    traversed.add(current.occurrenceId);
    const source: ExitDecisionSource = Object.freeze({
      kind: 'occurrence',
      occurrenceId: current.occurrenceId,
    });
    const decision = exitDecisionForSource(topology, source);
    const sourceRoom = requireRoom(
      catalog,
      layout,
      topology,
      requireOccurrence(occurrences, current.occurrenceId),
    );
    if (decision === undefined) {
      const authoredHub =
        layout.progression.kind === 'hub'
          ? hubDecisionForSource(topology, layout.progression, source)
          : undefined;
      if (authoredHub !== undefined && layout.progression.kind === 'hub') {
        const hub = materializeHubDecision(
          catalog,
          biome,
          routePosition,
          layout.progression,
          authoredHub,
          topology.decisions.filter((candidate) => candidate.kind === 'localVisit'),
          topology,
          loadout,
        );
        decisions.push(hub);
        const hubReadiness = hubDecisionHandoffReadiness(layout.progression, authoredHub);
        if (hubReadiness.kind === 'openSetIncomplete') {
          return prefix(
            biome,
            biomeState,
            entryRoom,
            decisions,
            Object.freeze({
              kind: 'hubBoard',
              origin: createHubDecisionAddress(biome, layout.progression.hubKey),
            }),
          );
        }
        if (hubReadiness.kind === 'visitOrderIncomplete') {
          return prefix(
            biome,
            biomeState,
            entryRoom,
            decisions,
            Object.freeze({
              kind: 'hubVisit',
              origin: createHubVisitAddress(
                biome,
                layout.progression.hubKey,
                hubReadiness.actualCount + 1,
              ),
            }),
          );
        }
        if (hubReadiness.kind !== 'ready') {
          fail(`${layout.progression.hubKey} Hub handoff lost its authored decision`);
        }
        // Six visits keep the authored handoff, but departure follows the fountain use.
        if (hub.fountain === undefined) {
          return prefix(
            biome,
            biomeState,
            entryRoom,
            decisions,
            Object.freeze({
              kind: 'hubFountain',
              origin: createHubFountainAddress(biome, layout.progression.hubKey),
            }),
          );
        }
        const handoffSource: ExitDecisionSource = Object.freeze({
          kind: 'hubDecision',
          decisionKey: layout.progression.hubKey,
        });
        const handoff = exitDecisionForSource(topology, handoffSource);
        const parent = Object.freeze({ origin: hub.room.origin, gameName: hub.room.gameName });
        if (
          handoff === undefined ||
          !isCompleteBatch(catalog, layout, topology, occurrences, handoff)
        ) {
          return prefix(
            biome,
            biomeState,
            entryRoom,
            decisions,
            decisionFrontier(biome, handoff, handoffSource, parent),
          );
        }
        const materialized = materializeBatch(
          catalog,
          biome,
          routePosition,
          layout,
          topology,
          occurrences,
          handoff,
          parent,
          undefined,
          undefined,
          { physicalExits: canonicalPhysicalExits(catalog, layout, topology, handoff.source) },
          loadout,
        );
        decisions.push(materialized);
        const selected = selectedBatchContinuation(materialized);
        if (selected?.kind !== 'normal')
          return prefix(biome, biomeState, entryRoom, decisions, undefined, undefined);
        const chain = fixedRoomChain(
          catalog,
          biome,
          routePosition,
          layout,
          topology,
          occurrences,
          selected.target.room,
          loadout,
        );
        return completionChainPrefix(
          catalog,
          biome,
          routePosition,
          biomeState,
          entryRoom,
          decisions,
          selected.target.room,
          chain,
          end,
        );
      }
      const fixed = fixedRoomSuccessor(
        catalog,
        biome,
        routePosition,
        layout,
        topology,
        occurrences,
        current,
        loadout,
      );
      if (fixed !== undefined) {
        fixedRoomLinks.push(fixed);
        current = fixed.target;
        continue;
      }
      if (
        fixedRoomLinks.length > 0 ||
        isRouteCompletionRoom(catalog, routePosition, sourceRoom.gameName)
      ) {
        const chainStart = fixedRoomLinks[0]?.source ?? current;
        return completionChainPrefix(
          catalog,
          biome,
          routePosition,
          biomeState,
          entryRoom,
          decisions,
          chainStart,
          Object.freeze([...fixedRoomLinks]),
          end,
        );
      }
      return prefix(
        biome,
        biomeState,
        entryRoom,
        decisions,
        decisionFrontier(
          biome,
          undefined,
          source,
          roomReference(current),
          undefined,
          undefined,
          undefined,
          current.occurrenceId === end,
        ),
      );
    }
    if (!isCompleteBatch(catalog, layout, topology, occurrences, decision)) {
      const hubContinuation = hubContinuationFrontier(catalog, layout, topology, source, decision);
      const partial = materializeContiguousBatchPrefix(
        catalog,
        biome,
        routePosition,
        layout,
        topology,
        occurrences,
        decision,
        roomReference(current),
        sourceRoom,
        current,
        clockwork?.batches.get(current.occurrenceId),
        loadout,
      );
      const additional =
        partial?.additional ??
        materializeAdditionalContinuations(
          catalog,
          biome,
          routePosition,
          layout,
          topology,
          occurrences,
          decision,
          loadout,
        );
      return prefix(
        biome,
        biomeState,
        entryRoom,
        decisions,
        decisionFrontier(
          biome,
          decision,
          source,
          roomReference(current),
          partial,
          hubContinuation,
          additional,
          current.occurrenceId === end,
        ),
      );
    }
    const materialized = materializeBatch(
      catalog,
      biome,
      routePosition,
      layout,
      topology,
      occurrences,
      decision,
      roomReference(current),
      current,
      clockwork?.batches.get(current.occurrenceId),
      { physicalExits: canonicalPhysicalExits(catalog, layout, topology, decision.source) },
      loadout,
    );
    decisions.push(materialized);
    const selected = selectedBatchContinuation(materialized);
    if (selected === undefined) {
      return prefix(
        biome,
        biomeState,
        entryRoom,
        decisions,
        undefined,
        fixedRoomLinks.length === 0 ? undefined : Object.freeze([...fixedRoomLinks]),
      );
    }
    current = selected.kind === 'normal' ? selected.target.room : selected.continuation.room;
  }
  fail(`${layout.biomeKey} prefix selected spine contains a cycle`);
}

/**
 * A complete biome's materialization as the selected prefix it is: the same
 * rooms and decisions, with no frontier.
 */
export function canonicalBiomePrefix(biome: CanonicalBiome): MaterializedBiomePrefix {
  return prefix(
    createBiomeAddress(biome.routeKey, biome.biomeKey),
    biome.biomeState,
    biome.entryRoom,
    biome.decisions,
    undefined,
    biome.fixedRoomLinks.length === 0 ? undefined : biome.fixedRoomLinks,
  );
}

export function materializeBiome(
  catalog: Catalog,
  biome: BiomeAddress,
  routePosition: ResolvedRoutePosition,
  completeness: CompleteBiomeCompletenessResult,
  loadout: BiomeMaterializationLoadout,
  echoKeepsakeReplayResults?: Pick<
    import('../../authored-project/model').AuthoredKeepsakeEquipResults,
    'experimentalHammer' | 'transcendentEmbryo' | 'transcendentEmbryoTransformations'
  >,
): CanonicalBiome {
  loadout = requireLoadout(loadout);
  if (completeness.completion !== 'complete') fail('biome materialization requires completeness');
  const layout = requireLayout(catalog, biome, routePosition);
  const topology = completeness.topology;
  const occurrences = occurrenceMap(topology);
  const biomeState = canonicalBiomeState(layout.biomeKey, completeness.biomeState);
  const startOccurrence = requireOccurrence(occurrences, topology.startOccurrenceId);
  const entryRoom = materializeStart(
    catalog,
    biome,
    routePosition,
    layout,
    topology,
    startOccurrence,
    loadout,
  );
  const decisions: CanonicalDecision[] = [];
  const fixedRoomLinks: CanonicalFixedRoomLink[] = [];
  let currentRoom = entryRoom;
  const clockwork = clockworkDoors(catalog, layout, topology, biomeState);
  let enteredPreboss: CanonicalAuthoredRoom | undefined;
  const traversed = new Set<OccurrenceId>();

  while (!traversed.has(currentRoom.occurrenceId)) {
    traversed.add(currentRoom.occurrenceId);
    const source: ExitDecisionSource = Object.freeze({
      kind: 'occurrence',
      occurrenceId: currentRoom.occurrenceId,
    });
    const decision = exitDecisionForSource(topology, source);
    if (decision === undefined) {
      const sourceRoom = requireRoom(
        catalog,
        layout,
        topology,
        requireOccurrence(occurrences, currentRoom.occurrenceId),
      );
      const fixed = fixedRoomSuccessor(
        catalog,
        biome,
        routePosition,
        layout,
        topology,
        occurrences,
        currentRoom,
        loadout,
      );
      if (fixed !== undefined) {
        fixedRoomLinks.push(fixed);
        currentRoom = fixed.target;
        continue;
      }
      const authoredHub =
        layout.progression.kind === 'hub'
          ? hubDecisionForSource(topology, layout.progression, source)
          : undefined;
      if (authoredHub !== undefined && layout.progression.kind === 'hub') {
        const hub = materializeHubDecision(
          catalog,
          biome,
          routePosition,
          layout.progression,
          authoredHub,
          topology.decisions.filter((candidate) => candidate.kind === 'localVisit'),
          topology,
          loadout,
        );
        decisions.push(hub);
        const handoff = handoffDecision(topology, layout.progression);
        const materialized = materializeBatch(
          catalog,
          biome,
          routePosition,
          layout,
          topology,
          occurrences,
          handoff,
          Object.freeze({ origin: hub.room.origin, gameName: hub.room.gameName }),
          undefined,
          undefined,
          { physicalExits: canonicalPhysicalExits(catalog, layout, topology, handoff.source) },
          loadout,
        );
        decisions.push(materialized);
        enteredPreboss = materialized.targets.find((target) => target.picked)?.room;
        if (enteredPreboss !== undefined) {
          fixedRoomLinks.push(
            ...fixedRoomChain(
              catalog,
              biome,
              routePosition,
              layout,
              topology,
              occurrences,
              enteredPreboss,
              loadout,
            ),
          );
        }
        break;
      }
      if (isRouteCompletionRoom(catalog, routePosition, sourceRoom.gameName)) break;
      fail(`${currentRoom.gameName} has no selected-spine exit decision`);
    }
    const materialized = materializeBatch(
      catalog,
      biome,
      routePosition,
      layout,
      topology,
      occurrences,
      decision,
      roomReference(currentRoom),
      currentRoom,
      clockwork?.batches.get(currentRoom.occurrenceId),
      { physicalExits: canonicalPhysicalExits(catalog, layout, topology, decision.source) },
      loadout,
    );
    decisions.push(materialized);
    const selected = selectedBatchContinuation(materialized);
    if (selected === undefined) fail(`${currentRoom.gameName} lost selected target`);
    const nextRoom = selected.kind === 'normal' ? selected.target.room : selected.continuation.room;
    if (catalog.rooms.byKey[nextRoom.gameName]?.kind === 'Preboss') enteredPreboss = nextRoom;
    currentRoom = nextRoom;
  }
  if (enteredPreboss === undefined) fail(`${layout.biomeKey} has no selected Preboss`);
  return Object.freeze({
    kind: 'biome',
    routeKey: biome.routeKey,
    biomeKey: layout.biomeKey,
    entryRoom,
    decisions: Object.freeze(decisions),
    fixedRoomLinks: Object.freeze(fixedRoomLinks),
    biomeState,
    ...(echoKeepsakeReplayResults === undefined ? {} : { echoKeepsakeReplayResults }),
  });
}
