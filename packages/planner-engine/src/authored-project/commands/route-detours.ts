import type { Catalog, RoomDeclaration } from '../../catalog-schema';
import { chaosGateSpawnPointIndices } from '../chaos-gate-position';
import { createInitialExitDecision } from '../batchState';
import type {
  AnomalyReplacementProvenance,
  AnomalyRoomState,
  AuthoredAdditionalExit,
  BiomeTopology,
  IxionGeneratedChaosOrigin,
  ExitDecision,
  ExitSelection,
  OccurrenceId,
  ProjectDocument,
  RoomOccurrence,
} from '../model';
import { createDefaultRoomState } from '../room-state/defaults';
import { createDefaultRoomEncounterState } from '../room-state/encounter-envelope';
import { reconcileRoomEncounterState } from '../room-state/encounter-reconciliation';
import { requireCountedBinding } from '../room-state/declaration';
import {
  exitDecisionForSource,
  normalDecisionProgressionForLayout,
  selectedExitKey,
  selectedOrdinaryBatchIndex,
} from '../topology/query';
import { sameExitDecisionSource } from '../topology/source-identity';
import { applyTopologyRemovalImpact, describeTopologyRemovalImpact } from '../topology/impact';
import { createEmptyRoomActionState } from '../room-actions/state';
import {
  failCommand,
  requireAnomalyRoom,
  requireOccurrence,
  declaredRoom,
  requireRoom,
  requireTopology,
  withBiome,
  type LocatedBiome,
} from './contract';
import { replaceOccurrence } from './occurrence/mutation';
import { reconcileReplacementRoomLocalState } from './room-replacement';
import { reconcileNormalTargetEntryStates } from './selection-state';
import { reconcileExitDecisionToDeclaredCapacity } from './topology-reconciliation';
import { exitKeysForTopologySource } from './topology/construction';
import type { RouteDetourCommand } from './types';

function replaceDecision(topology: BiomeTopology, replacement: ExitDecision): BiomeTopology {
  return Object.freeze({
    ...topology,
    decisions: Object.freeze(
      topology.decisions.map((decision) =>
        decision.kind === 'exit' && sameExitDecisionSource(decision.source, replacement.source)
          ? replacement
          : decision,
      ),
    ),
  });
}

function appendDecision(topology: BiomeTopology, decision: ExitDecision): BiomeTopology {
  return Object.freeze({
    ...topology,
    decisions: Object.freeze([...topology.decisions, decision]),
  });
}

function appendOccurrence(
  topology: BiomeTopology,
  occurrence: RoomOccurrence,
  command: RouteDetourCommand,
): BiomeTopology {
  if (
    topology.occurrences.some((candidate) => candidate.occurrenceId === occurrence.occurrenceId)
  ) {
    failCommand(command, `occurrence ${occurrence.occurrenceId} already exists`);
  }
  return Object.freeze({
    ...topology,
    occurrences: Object.freeze([...topology.occurrences, occurrence]),
  });
}

function updateTopology(
  document: ProjectDocument,
  located: LocatedBiome,
  topology: BiomeTopology,
): ProjectDocument {
  return withBiome(document, located, { ...located.plan, topology });
}

function anomalyDescriptor(
  located: LocatedBiome,
  command: RouteDetourCommand,
): NonNullable<
  Extract<typeof located.layout.progression, { readonly kind: 'generated' }>['anomalyReplacement']
> {
  if (located.layout.progression.kind !== 'generated') {
    failCommand(command, `${located.layout.biomeKey} has no declared Anomaly replacement`);
  }
  const descriptor = located.layout.progression.anomalyReplacement;
  if (descriptor === undefined) {
    failCommand(command, `${located.layout.biomeKey} has no declared Anomaly replacement`);
  }
  return descriptor;
}

function requireContractBossRoom(
  catalog: Catalog,
  gameName: string,
  command: RouteDetourCommand,
): RoomDeclaration {
  const room = catalog.rooms.byKey[gameName];
  if (
    room === undefined ||
    room.roomSetKey !== 'C' ||
    room.mode.kind !== 'authored' ||
    room.mode.templateKey !== 'ContractBoss'
  ) {
    failCommand(command, `${gameName} is not the declared Zagreus contract room`);
  }
  return room;
}

function requireAnomalyOccurrence(
  catalog: Catalog,
  located: LocatedBiome,
  topology: BiomeTopology,
  occurrenceId: OccurrenceId,
  command: RouteDetourCommand,
): {
  readonly occurrence: RoomOccurrence & {
    readonly anomalyReplacement: AnomalyReplacementProvenance;
    readonly state: AnomalyRoomState;
  };
  readonly rememberedRoom: RoomDeclaration;
} {
  const descriptor = anomalyDescriptor(located, command);
  const occurrence = requireOccurrence(located.plan, occurrenceId, command);
  if (occurrence.anomalyReplacement === undefined || occurrence.state.kind !== 'anomaly') {
    failCommand(command, `${occurrenceId} is not an Anomaly replacement occurrence`);
  }
  const anomalyOccurrence: RoomOccurrence & {
    readonly anomalyReplacement: AnomalyReplacementProvenance;
    readonly state: AnomalyRoomState;
  } = occurrence as RoomOccurrence & {
    readonly anomalyReplacement: AnomalyReplacementProvenance;
    readonly state: AnomalyRoomState;
  };
  requireAnomalyRoom(catalog, anomalyOccurrence.gameName, command);
  if (!descriptor.replacementRoomGameNames.includes(anomalyOccurrence.gameName)) {
    failCommand(command, `${anomalyOccurrence.gameName} is not a declared Anomaly replacement map`);
  }
  const rememberedRoom = declaredRoom(
    catalog,
    anomalyOccurrence.anomalyReplacement.replacedRoomGameName,
    command,
  );
  if (!descriptor.replaceableTargetRoomGameNames.includes(rememberedRoom.gameName)) {
    failCommand(command, `${rememberedRoom.gameName} is not an Anomaly-replaceable G target`);
  }
  const owners = topology.decisions.filter(
    (decision): decision is ExitDecision =>
      decision.kind === 'exit' &&
      decision.normal.targets.some(
        (target) => target.occurrenceId === anomalyOccurrence.occurrenceId,
      ),
  );
  if (owners.length !== 1) {
    failCommand(command, 'Anomaly replacement must have one normal-target owner');
  }
  return Object.freeze({ occurrence: anomalyOccurrence, rememberedRoom });
}

function switchTargetToAnomaly(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'SwitchTargetToAnomaly' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const descriptor = anomalyDescriptor(located, command);
  const decision = exitDecisionForSource(topology, command.target.source);
  const target = decision?.normal.targets.find(
    (candidate) => candidate.exitKey === command.target.exitKey,
  );
  if (decision === undefined || target === undefined) {
    failCommand(command, 'normal Anomaly target does not exist');
  }
  const occurrence = requireOccurrence(located.plan, target.occurrenceId, command);
  if (occurrence.anomalyReplacement !== undefined || occurrence.state.kind !== 'counted') {
    failCommand(command, 'target is not a replaceable counted host room');
  }
  const rememberedRoom = declaredRoom(catalog, occurrence.gameName, command);
  if (!descriptor.replaceableTargetRoomGameNames.includes(rememberedRoom.gameName)) {
    failCommand(command, `${rememberedRoom.gameName} is not an Anomaly-replaceable target`);
  }
  requireCountedBinding(rememberedRoom, rememberedRoom.gameName);
  const replacementRoom = requireAnomalyRoom(
    catalog,
    descriptor.defaultReplacementRoomGameName,
    command,
  );
  const replacementDraft: RoomOccurrence = Object.freeze({
    occurrenceId: occurrence.occurrenceId,
    gameName: replacementRoom.gameName,
    anomalyReplacement: Object.freeze({ replacedRoomGameName: rememberedRoom.gameName }),
    state: Object.freeze({
      kind: 'anomaly',
      reward: occurrence.state.reward,
      success: null,
    }),
    encounters: createDefaultRoomEncounterState(
      catalog,
      replacementRoom,
      `occurrences.${occurrence.occurrenceId}.encounters`,
    ),
    roomActions: occurrence.roomActions,
    additionalExits: Object.freeze([]),
  });
  const replacement = reconcileReplacementRoomLocalState(
    catalog,
    document.route,
    located,
    occurrence,
    replacementDraft,
  );
  const source = {
    kind: 'occurrence',
    occurrenceId: occurrence.occurrenceId,
  } as const;
  const outgoing = exitDecisionForSource(topology, source);
  const additionalRoots = new Set(
    (occurrence.additionalExits ?? []).map((additionalExit) => additionalExit.occurrenceId),
  );
  const withoutAdditionalExits =
    additionalRoots.size === 0
      ? topology
      : applyTopologyRemovalImpact(
          topology,
          describeTopologyRemovalImpact(topology, additionalRoots),
        );
  const withReplacement = replaceOccurrence(withoutAdditionalExits, replacement);
  const reconciled =
    outgoing === undefined
      ? withReplacement
      : reconcileExitDecisionToDeclaredCapacity(
          catalog,
          located,
          withReplacement,
          outgoing,
          'prune',
          command,
        );
  return updateTopology(document, located, reconciled);
}

function replaceAnomalyMap(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'ReplaceAnomalyMap' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const descriptor = anomalyDescriptor(located, command);
  const { occurrence } = requireAnomalyOccurrence(
    catalog,
    located,
    topology,
    command.occurrence.occurrenceId,
    command,
  );
  if (!descriptor.replacementRoomGameNames.includes(command.gameName)) {
    failCommand(command, `${command.gameName} is not a declared Anomaly replacement map`);
  }
  if (occurrence.gameName === command.gameName) return document;
  const replacementRoom = requireAnomalyRoom(catalog, command.gameName, command);
  return updateTopology(
    document,
    located,
    replaceOccurrence(
      topology,
      Object.freeze({
        ...occurrence,
        gameName: replacementRoom.gameName,
        encounters: reconcileRoomEncounterState(
          catalog,
          requireAnomalyRoom(catalog, occurrence.gameName, command),
          occurrence.encounters,
          replacementRoom,
          createDefaultRoomEncounterState(
            catalog,
            replacementRoom,
            `occurrences.${occurrence.occurrenceId}.encounters`,
          ),
        ),
      }),
    ),
  );
}

function replaceAnomalyReplacedRoom(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'ReplaceAnomalyReplacedRoom' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const descriptor = anomalyDescriptor(located, command);
  const { occurrence } = requireAnomalyOccurrence(
    catalog,
    located,
    topology,
    command.occurrence.occurrenceId,
    command,
  );
  if (!descriptor.replaceableTargetRoomGameNames.includes(command.gameName)) {
    failCommand(command, `${command.gameName} is not an Anomaly-replaceable G target`);
  }
  if (occurrence.anomalyReplacement.replacedRoomGameName === command.gameName) return document;
  const replacedRoom = declaredRoom(catalog, command.gameName, command);
  const binding = requireCountedBinding(replacedRoom, replacedRoom.gameName);
  const reward = occurrence.state.reward;
  // An Anomaly's offer stays in its remembered room's domain; one that room filters resets.
  const keepsReward =
    reward === null || binding.allowedRewardTypes.includes(reward.offer.rewardType);
  const replaced = Object.freeze({
    ...occurrence,
    anomalyReplacement: Object.freeze({
      ...occurrence.anomalyReplacement,
      replacedRoomGameName: replacedRoom.gameName,
    }),
    ...(keepsReward ? {} : { state: Object.freeze({ ...occurrence.state, reward: null }) }),
  });
  return updateTopology(
    document,
    located,
    replaceOccurrence(
      topology,
      keepsReward
        ? replaced
        : reconcileReplacementRoomLocalState(
            catalog,
            document.route,
            located,
            occurrence,
            replaced,
          ),
    ),
  );
}

function replaceAnomalySuccess(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'ReplaceAnomalySuccess' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const { occurrence } = requireAnomalyOccurrence(
    catalog,
    located,
    topology,
    command.occurrence.occurrenceId,
    command,
  );
  if (occurrence.state.success === command.success) return document;
  return updateTopology(
    document,
    located,
    replaceOccurrence(
      topology,
      Object.freeze({
        ...occurrence,
        state: Object.freeze({ ...occurrence.state, success: command.success }),
      }),
    ),
  );
}

function revertAnomaly(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'RevertAnomaly' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const { occurrence, rememberedRoom } = requireAnomalyOccurrence(
    catalog,
    located,
    topology,
    command.occurrence.occurrenceId,
    command,
  );
  requireCountedBinding(rememberedRoom, rememberedRoom.gameName);
  const restored = reconcileReplacementRoomLocalState(
    catalog,
    document.route,
    located,
    occurrence,
    Object.freeze({
      occurrenceId: occurrence.occurrenceId,
      gameName: rememberedRoom.gameName,
      state: Object.freeze({
        kind: 'counted',
        reward: occurrence.state.reward,
      }),
      encounters: createDefaultRoomEncounterState(
        catalog,
        rememberedRoom,
        `occurrences.${occurrence.occurrenceId}.encounters`,
      ),
      roomActions: occurrence.roomActions,
      additionalExits: occurrence.additionalExits ?? Object.freeze([]),
    }),
  );
  return updateTopology(document, located, replaceOccurrence(topology, restored));
}

function requireContractSource(
  catalog: Catalog,
  located: LocatedBiome,
  topology: BiomeTopology,
  occurrenceId: OccurrenceId,
  command: RouteDetourCommand,
): { readonly occurrence: RoomOccurrence; readonly room: RoomDeclaration } {
  if (selectedOrdinaryBatchIndex(topology, occurrenceId) === undefined) {
    failCommand(command, 'a Zagreus contract source must be on the selected spine');
  }
  const occurrence = requireOccurrence(located.plan, occurrenceId, command);
  const room = declaredRoom(catalog, occurrence.gameName, command);
  if (
    room.kind !== 'Shop' ||
    occurrence.state.kind !== 'shop' ||
    occurrence.state.shop === undefined
  ) {
    failCommand(
      command,
      'a Zagreus contract requires a selected Midshop with materialized Shop state',
    );
  }
  return Object.freeze({ occurrence, room });
}

function additionalDeclaration(
  room: RoomDeclaration,
  additionalExitKey: string,
  command: RouteDetourCommand,
): Extract<RoomDeclaration['additionalExits'][number], { readonly kind: 'zagreusContract' }> {
  const declaration = room.additionalExits.find(
    (
      candidate,
    ): candidate is Extract<
      RoomDeclaration['additionalExits'][number],
      { readonly kind: 'zagreusContract' }
    > => candidate.kind === 'zagreusContract' && candidate.key === additionalExitKey,
  );
  if (declaration === undefined) {
    failCommand(command, `${additionalExitKey} is not declared by ${room.gameName}`);
  }
  return declaration;
}

function chaosDeclaration(
  room: RoomDeclaration,
  additionalExitKey: string,
  command: RouteDetourCommand,
): Extract<RoomDeclaration['additionalExits'][number], { readonly kind: 'chaos' }> {
  const declaration = room.additionalExits.find(
    (
      candidate,
    ): candidate is Extract<
      RoomDeclaration['additionalExits'][number],
      { readonly kind: 'chaos' }
    > => candidate.kind === 'chaos' && candidate.key === additionalExitKey,
  );
  if (declaration === undefined) {
    failCommand(command, `${additionalExitKey} is not declared by ${room.gameName}`);
  }
  return declaration;
}

function requireChaosSource(
  catalog: Catalog,
  located: LocatedBiome,
  topology: BiomeTopology,
  occurrenceId: OccurrenceId,
  command: RouteDetourCommand,
): { readonly occurrence: RoomOccurrence; readonly room: RoomDeclaration } {
  if (selectedOrdinaryBatchIndex(topology, occurrenceId) === undefined) {
    failCommand(command, 'a Chaos source must be on the selected spine');
  }
  const occurrence = requireOccurrence(located.plan, occurrenceId, command);
  // A Chaos gate opens only in a room of the host biome itself.
  const room = requireRoom(catalog, occurrence.gameName, located.layout.biomeKey, command);
  if (room.mode.kind !== 'authored') {
    failCommand(command, 'a Chaos source must be an authored host room');
  }
  return Object.freeze({ occurrence, room });
}

function chaosHost(
  located: LocatedBiome,
  command: RouteDetourCommand,
): NonNullable<typeof located.layout.chaos> {
  const host = located.layout.chaos;
  if (host === undefined) {
    failCommand(command, `${located.layout.biomeKey} has no Chaos room policy`);
  }
  return host;
}

function normalSelectionWithAdditional(
  selection: ExitSelection,
  decision: ExitDecision,
): ExitSelection {
  if (selection.kind !== 'derived') return selection;
  const [target] = decision.normal.targets;
  if (decision.normal.targets.length !== 1 || target === undefined) {
    throw new Error('decoded derived selection omitted its width-one normal target');
  }
  return Object.freeze({ kind: 'normal', exitKey: target.exitKey });
}

function addZagreusContract(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'AddZagreusContract' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const { occurrence, room: sourceRoom } = requireContractSource(
    catalog,
    located,
    topology,
    command.additional.occurrenceId,
    command,
  );
  const declaration = additionalDeclaration(
    sourceRoom,
    command.additional.additionalExitKey,
    command,
  );
  const source = Object.freeze({
    kind: 'occurrence' as const,
    occurrenceId: command.additional.occurrenceId,
  });
  const existing = exitDecisionForSource(topology, source);
  if ((occurrence.additionalExits ?? []).some((additional) => additional.key === declaration.key)) {
    failCommand(command, `${declaration.key} is already authored`);
  }
  const contractRoom = requireContractBossRoom(catalog, declaration.targetRoomGameName, command);
  const progression = normalDecisionProgressionForLayout(located.layout);
  if (progression === undefined) {
    failCommand(command, 'a Zagreus contract source requires normal host progression');
  }
  const contract: AuthoredAdditionalExit = Object.freeze({
    kind: 'zagreusContract',
    key: declaration.key,
    occurrenceId: command.occurrenceId,
  });
  const nextDecision: ExitDecision =
    existing === undefined
      ? createInitialExitDecision(
          progression,
          source,
          sourceRoom.mode.kind === 'authored' ? sourceRoom.mode.templateKey : undefined,
        )
      : Object.freeze({
          kind: 'exit',
          source,
          normal: existing.normal,
          selection: normalSelectionWithAdditional(existing.selection, existing),
        });
  const contractOccurrence: RoomOccurrence = Object.freeze({
    occurrenceId: command.occurrenceId,
    gameName: contractRoom.gameName,
    state: createDefaultRoomState(catalog, contractRoom, {
      routeKey: located.routePosition.routeKey,
      role: 'ordinary',
      entryActive: false,
      loadout: located.loadout,
    }),
    encounters: createDefaultRoomEncounterState(
      catalog,
      contractRoom,
      `occurrences.${command.occurrenceId}.encounters`,
    ),
    roomActions: createEmptyRoomActionState(),
    additionalExits: Object.freeze([]),
  });
  const withContract = appendOccurrence(topology, contractOccurrence, command);
  const withSource = replaceOccurrence(
    withContract,
    Object.freeze({
      ...occurrence,
      additionalExits: Object.freeze([...(occurrence.additionalExits ?? []), contract]),
    }),
  );
  return updateTopology(
    document,
    located,
    existing === undefined
      ? appendDecision(withSource, nextDecision)
      : replaceDecision(withSource, nextDecision),
  );
}

function removeZagreusContract(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'RemoveZagreusContract' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const { occurrence, room: sourceRoom } = requireContractSource(
    catalog,
    located,
    topology,
    command.additional.occurrenceId,
    command,
  );
  const declaration = additionalDeclaration(
    sourceRoom,
    command.additional.additionalExitKey,
    command,
  );
  const source = Object.freeze({
    kind: 'occurrence' as const,
    occurrenceId: command.additional.occurrenceId,
  });
  const decision = exitDecisionForSource(topology, source);
  const additional = (occurrence.additionalExits ?? []).find(
    (candidate) => candidate.key === declaration.key,
  );
  if (decision === undefined || additional === undefined) {
    failCommand(command, `${declaration.key} is not authored`);
  }
  const impact = describeTopologyRemovalImpact(topology, new Set([additional.occurrenceId]));
  const withoutContract = applyTopologyRemovalImpact(topology, impact);
  const retainedDecision = exitDecisionForSource(withoutContract, source);
  if (retainedDecision === undefined) {
    throw new Error('removing an additional target removed its source decision');
  }
  const remainingAdditional = (occurrence.additionalExits ?? []).filter(
    (candidate) => candidate.key !== declaration.key,
  );
  const selection: ExitSelection =
    remainingAdditional.length === 0 && retainedDecision.normal.targets.length === 1
      ? Object.freeze({ kind: 'derived' })
      : retainedDecision.selection.kind === 'additional' &&
          retainedDecision.selection.additionalExitKey === declaration.key
        ? Object.freeze({ kind: 'unresolved' })
        : retainedDecision.selection;
  const nextDecision = Object.freeze({
    ...retainedDecision,
    selection,
  });
  const withDecision = replaceDecision(withoutContract, nextDecision);
  return updateTopology(
    document,
    located,
    reconcileNormalTargetEntryStates(
      catalog,
      located,
      withDecision,
      nextDecision,
      selectedExitKey(nextDecision),
      command,
    ),
  );
}

function addChaos(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'AddChaos' | 'GenerateChaos' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const { occurrence, room: sourceRoom } = requireChaosSource(
    catalog,
    located,
    topology,
    command.additional.occurrenceId,
    command,
  );
  const declaration = chaosDeclaration(sourceRoom, command.additional.additionalExitKey, command);
  if (command.kind === 'AddChaos' && !declaration.canSpawn)
    failCommand(command, `${sourceRoom.gameName} cannot naturally spawn a Chaos gate`);
  if (!declaration.canHost) failCommand(command, `${sourceRoom.gameName} cannot host a Chaos gate`);
  if (occurrence.additionalExits.some((additional) => additional.key === declaration.key)) {
    failCommand(command, `${declaration.key} is already authored`);
  }
  const host = chaosHost(located, command);
  const chaosRoom = catalog.rooms.byKey[host.defaultRoomGameName];
  if (chaosRoom === undefined) {
    failCommand(command, `unknown Chaos map ${host.defaultRoomGameName}`);
  }
  if (
    chaosRoom.roomSetKey !== 'Chaos' ||
    chaosRoom.mode.kind !== 'authored' ||
    chaosRoom.mode.templateKey !== 'Chaos'
  ) {
    failCommand(command, `${chaosRoom.gameName} is not a declared Chaos map`);
  }
  const source = Object.freeze({
    kind: 'occurrence' as const,
    occurrenceId: occurrence.occurrenceId,
  });
  const existing = exitDecisionForSource(topology, source);
  const progression = normalDecisionProgressionForLayout(located.layout);
  if (progression === undefined) {
    failCommand(command, 'a Chaos source requires normal host progression');
  }
  const additional: AuthoredAdditionalExit = Object.freeze({
    kind: 'chaos' as const,
    key: 'chaos' as const,
    occurrenceId: command.occurrenceId,
    ...(command.kind === 'GenerateChaos'
      ? {
          origin: Object.freeze({
            kind: 'ixionGenerated' as const,
            sourceBiomeKey: command.sourceBiomeKey,
            sourceOccurrenceId: command.sourceOccurrenceId,
            generationKey: command.generationKey,
          } satisfies IxionGeneratedChaosOrigin),
        }
      : {}),
  });
  const nextDecision: ExitDecision =
    existing === undefined
      ? createInitialExitDecision(
          progression,
          source,
          sourceRoom.mode.kind === 'authored' ? sourceRoom.mode.templateKey : undefined,
        )
      : Object.freeze({
          kind: 'exit',
          source,
          normal: existing.normal,
          selection: normalSelectionWithAdditional(existing.selection, existing),
        });
  const chaosOccurrence: RoomOccurrence = Object.freeze({
    occurrenceId: command.occurrenceId,
    gameName: chaosRoom.gameName,
    state: createDefaultRoomState(catalog, chaosRoom, {
      routeKey: located.routePosition.routeKey,
      role: 'ordinary',
      entryActive: false,
      loadout: located.loadout,
    }),
    encounters: createDefaultRoomEncounterState(
      catalog,
      chaosRoom,
      `occurrences.${command.occurrenceId}.encounters`,
    ),
    roomActions: createEmptyRoomActionState(),
    additionalExits: Object.freeze([]),
  });
  const withChaos = appendOccurrence(topology, chaosOccurrence, command);
  const withSource = replaceOccurrence(
    withChaos,
    Object.freeze({
      ...occurrence,
      additionalExits: Object.freeze([...occurrence.additionalExits, additional]),
    }),
  );
  return updateTopology(
    document,
    located,
    existing === undefined
      ? appendDecision(withSource, nextDecision)
      : replaceDecision(withSource, nextDecision),
  );
}

function setChaosSpawnPoint(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'SetChaosSpawnPoint' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const { occurrence, room } = requireChaosSource(
    catalog,
    located,
    topology,
    command.additional.occurrenceId,
    command,
  );
  const gate = occurrence.additionalExits.find(
    (exit) => exit.kind === 'chaos' && exit.key === command.additional.additionalExitKey,
  );
  if (gate?.kind !== 'chaos') failCommand(command, 'Chaos gate is not authored');
  const value = command.spawnPointIndex;
  if (value !== null && !chaosGateSpawnPointIndices(room).includes(value))
    failCommand(command, `${value} is outside the ${room.gameName} SecretPoint domain`);
  if (gate.spawnPointIndex === (value ?? undefined)) return document;
  const replacement = { ...gate };
  if (value === null) delete replacement.spawnPointIndex;
  else replacement.spawnPointIndex = value;
  Object.freeze(replacement);
  return updateTopology(
    document,
    located,
    replaceOccurrence(
      topology,
      Object.freeze({
        ...occurrence,
        additionalExits: Object.freeze(
          occurrence.additionalExits.map((exit) => (exit === gate ? replacement : exit)),
        ),
      }),
    ),
  );
}

function removeChaos(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'RemoveChaos' | 'RemoveGeneratedChaos' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  if (
    command.kind === 'RemoveChaos' &&
    selectedOrdinaryBatchIndex(topology, command.additional.occurrenceId) === undefined
  ) {
    failCommand(command, 'a Chaos source must be on the selected spine');
  }
  const occurrence = requireOccurrence(located.plan, command.additional.occurrenceId, command);
  const source = Object.freeze({
    kind: 'occurrence' as const,
    occurrenceId: occurrence.occurrenceId,
  });
  const decision = exitDecisionForSource(topology, source);
  const additional = occurrence.additionalExits.find(
    (candidate): candidate is Extract<AuthoredAdditionalExit, { readonly kind: 'chaos' }> =>
      candidate.kind === 'chaos' && candidate.key === command.additional.additionalExitKey,
  );
  if (additional === undefined) {
    failCommand(command, `${command.additional.additionalExitKey} is not authored`);
  }
  if (command.kind === 'RemoveChaos' && additional.origin !== undefined)
    failCommand(command, 'Ixion-generated Chaos gates are removed by their purchase');
  if (command.kind === 'RemoveGeneratedChaos' && additional.origin?.kind !== 'ixionGenerated')
    failCommand(command, 'only an Ixion-generated Chaos gate can be removed internally');
  const impact = describeTopologyRemovalImpact(topology, new Set([additional.occurrenceId]));
  const withoutChaos = applyTopologyRemovalImpact(topology, impact);
  if (decision === undefined) {
    return updateTopology(document, located, withoutChaos);
  }
  const retainedDecision = exitDecisionForSource(withoutChaos, source);
  if (retainedDecision === undefined) {
    throw new Error('removing an additional target removed its source decision');
  }
  const remainingAdditional = occurrence.additionalExits.filter(
    (candidate) => candidate.key !== additional.key,
  );
  const selection: ExitSelection =
    remainingAdditional.length === 0 && retainedDecision.normal.targets.length === 1
      ? Object.freeze({ kind: 'derived' })
      : retainedDecision.selection.kind === 'additional' &&
          retainedDecision.selection.additionalExitKey === additional.key
        ? Object.freeze({ kind: 'unresolved' })
        : retainedDecision.selection;
  const nextDecision = Object.freeze({ ...retainedDecision, selection });
  const withDecision = replaceDecision(withoutChaos, nextDecision);
  return updateTopology(
    document,
    located,
    reconcileNormalTargetEntryStates(
      catalog,
      located,
      withDecision,
      nextDecision,
      selectedExitKey(nextDecision),
      command,
    ),
  );
}

function replaceChaosMap(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: Extract<RouteDetourCommand, { readonly kind: 'ReplaceChaosMap' }>,
): ProjectDocument {
  const topology = requireTopology(located.plan, command);
  const occurrence = requireOccurrence(located.plan, command.occurrence.occurrenceId, command);
  const source = topology.occurrences.find((candidate) =>
    candidate.additionalExits.some(
      (additional) =>
        additional.kind === 'chaos' && additional.occurrenceId === occurrence.occurrenceId,
    ),
  );
  if (source === undefined) {
    failCommand(command, `${occurrence.occurrenceId} is not an authored Chaos map`);
  }
  const host = chaosHost(located, command);
  if (!host.roomGameNames.includes(command.gameName)) {
    failCommand(
      command,
      `${command.gameName} is outside the ${located.layout.biomeKey} Chaos map domain`,
    );
  }
  const room = catalog.rooms.byKey[command.gameName];
  if (room === undefined) {
    failCommand(command, `unknown Chaos map ${command.gameName}`);
  }
  if (
    room.roomSetKey !== 'Chaos' ||
    room.mode.kind !== 'authored' ||
    room.mode.templateKey !== 'Chaos'
  ) {
    failCommand(command, `${command.gameName} is not a declared Chaos map`);
  }
  const remapped = replaceOccurrence(
    topology,
    Object.freeze({
      ...occurrence,
      gameName: room.gameName,
      state: createDefaultRoomState(catalog, room, {
        routeKey: located.routePosition.routeKey,
        role: 'ordinary',
        entryActive: false,
        loadout: located.loadout,
      }),
      encounters: createDefaultRoomEncounterState(
        catalog,
        room,
        `occurrences.${occurrence.occurrenceId}.encounters`,
      ),
    }),
  );
  // A narrower map trims the Chaos room's own continuation to its doors.
  const chaosSource = { kind: 'occurrence' as const, occurrenceId: occurrence.occurrenceId };
  const outgoing = exitDecisionForSource(remapped, chaosSource);
  if (outgoing === undefined) return updateTopology(document, located, remapped);
  const doors = new Set(
    exitKeysForTopologySource(catalog, located, remapped, chaosSource, command),
  );
  return updateTopology(
    document,
    located,
    outgoing.normal.targets.every((target) => doors.has(target.exitKey))
      ? remapped
      : reconcileExitDecisionToDeclaredCapacity(
          catalog,
          located,
          remapped,
          outgoing,
          'rekey',
          command,
        ),
  );
}

export function applyRouteDetourCommand(
  document: ProjectDocument,
  catalog: Catalog,
  located: LocatedBiome,
  command: RouteDetourCommand,
): ProjectDocument {
  switch (command.kind) {
    case 'SwitchTargetToAnomaly':
      return switchTargetToAnomaly(document, catalog, located, command);
    case 'ReplaceAnomalyMap':
      return replaceAnomalyMap(document, catalog, located, command);
    case 'ReplaceAnomalyReplacedRoom':
      return replaceAnomalyReplacedRoom(document, catalog, located, command);
    case 'ReplaceAnomalySuccess':
      return replaceAnomalySuccess(document, catalog, located, command);
    case 'RevertAnomaly':
      return revertAnomaly(document, catalog, located, command);
    case 'AddZagreusContract':
      return addZagreusContract(document, catalog, located, command);
    case 'RemoveZagreusContract':
      return removeZagreusContract(document, catalog, located, command);
    case 'AddChaos':
    case 'GenerateChaos':
      return addChaos(document, catalog, located, command);
    case 'RemoveChaos':
    case 'RemoveGeneratedChaos':
      return removeChaos(document, catalog, located, command);
    case 'SetChaosSpawnPoint':
      return setChaosSpawnPoint(document, catalog, located, command);
    case 'ReplaceChaosMap':
      return replaceChaosMap(document, catalog, located, command);
  }
}
