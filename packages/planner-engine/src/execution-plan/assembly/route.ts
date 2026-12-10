import type { RunStateSnapshot } from '../../simulation/rewards/run-state';
import type {
  CanonicalAuthoredRoom,
  CanonicalBatch,
  CanonicalHubDecision,
} from '../../simulation/materialization';
import type { PublishedBiomeEvaluation } from '../../simulation/evaluation/evaluation-products';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  semanticAddressKey,
} from '../../authored-project/addresses';
import type { ResolvedGeneratedPhase } from '../../simulation/encounters/model';
import { ExecutionCompilerError as CompilerError } from '../assembler-errors';
import { executionRoomOwnerKey } from './support';
import type { ExecutionAssemblerInput } from '../model';

export function executionRoomSnapshots(
  biome: PublishedBiomeEvaluation,
): ReadonlyMap<string, RunStateSnapshot> {
  const result = new Map<string, RunStateSnapshot>();
  for (const snapshot of biome.rewards.runStateSnapshots) {
    result.set(semanticAddressKey(snapshot.owner), snapshot);
  }
  return result;
}

function addRoom(
  rooms: CanonicalAuthoredRoom[],
  seen: Set<string>,
  room: CanonicalAuthoredRoom,
): void {
  const key = executionRoomOwnerKey(room);
  if (seen.has(key)) return;
  seen.add(key);
  rooms.push(room);
}

/** Every reached generated phase of the route in generation order: biome, room entry, phase. */
export function executionGeneratedPhases(
  biomes: readonly PublishedBiomeEvaluation[],
): readonly ResolvedGeneratedPhase[] {
  return biomes.flatMap((biome) => {
    const roomOrder = new Map(
      biome.history.rooms.map((room, index) => [semanticAddressKey(room.origin), index] as const),
    );
    const roomIndex = (phase: ResolvedGeneratedPhase) => {
      const index = roomOrder.get(
        semanticAddressKey(
          createOccurrenceAddress(
            createBiomeAddress(phase.origin.routeKey, phase.origin.biomeKey),
            phase.origin.owner.occurrenceId,
          ),
        ),
      );
      if (index === undefined)
        throw new CompilerError(
          'executionCoverageMissing',
          `generated phase ${semanticAddressKey(phase.origin)} has no entered room`,
        );
      return index;
    };
    return [...biome.roomGeneration.resolvedGenerated].sort(
      (left, right) => roomIndex(left) - roomIndex(right),
    );
  });
}

export function orderedExecutionRooms(
  biomes: readonly PublishedBiomeEvaluation[],
): CanonicalAuthoredRoom[] {
  const rooms: CanonicalAuthoredRoom[] = [];
  const seen = new Set<string>();
  for (const evaluation of biomes) {
    const snapshot = evaluation.snapshot;
    addRoom(rooms, seen, snapshot.entryRoom);
    for (const decision of snapshot.decisions) {
      if (decision.kind === 'batch') {
        for (const target of decision.targets) addRoom(rooms, seen, target.room);
        for (const additional of decision.additional) addRoom(rooms, seen, additional.room);
      } else {
        for (const target of decision.board.targets) addRoom(rooms, seen, target.room);
        for (const visit of decision.visits)
          for (const local of visit.localSlots)
            if (local.localVisit.generation === 'generated') addRoom(rooms, seen, local);
      }
    }
    for (const link of snapshot.fixedRoomLinks) {
      addRoom(rooms, seen, link.source);
      addRoom(rooms, seen, link.target);
    }
  }
  const selectedIds = biomes.flatMap((biome) =>
    biome.history.rooms.flatMap((view) =>
      view.origin.kind === 'occurrence' ? [view.origin.occurrenceId] : [],
    ),
  );
  const hasHub = biomes.some((biome) =>
    biome.snapshot.decisions.some((decision) => decision.kind === 'hub'),
  );
  if (!hasHub) return rooms;
  const byId = new Map(rooms.map((room) => [room.occurrenceId, room] as const));
  const selected = selectedIds.map((id) => {
    const room = byId.get(id);
    if (room === undefined)
      throw new CompilerError('executionCoverageMissing', `selected occurrence ${id} is missing`);
    return room;
  });
  const selectedSet = new Set(selectedIds);
  return [...selected, ...rooms.filter((room) => !selectedSet.has(room.occurrenceId))];
}

export function executionHubs(
  biomes: readonly PublishedBiomeEvaluation[],
): readonly CanonicalHubDecision[] {
  return Object.freeze(
    biomes.flatMap((evaluation) =>
      evaluation.snapshot.decisions.filter(
        (decision): decision is CanonicalHubDecision => decision.kind === 'hub',
      ),
    ),
  );
}

export function executionBatchesByRoom(
  biomes: readonly PublishedBiomeEvaluation[],
): ReadonlyMap<string, CanonicalBatch> {
  const result = new Map<string, CanonicalBatch>();
  for (const evaluation of biomes) {
    for (const decision of evaluation.snapshot.decisions) {
      if (decision.kind !== 'batch' || decision.parent.origin.kind !== 'occurrence') continue;
      result.set(semanticAddressKey(decision.parent.origin), decision);
    }
  }
  return result;
}

/** The one door a fixed link opens out of its source room, as published. */
export interface ExecutionLinkedDoor {
  readonly target: CanonicalAuthoredRoom;
  /** The authored store a rolling boss door draws; absent where the door never rolls. */
  readonly storeKey?: string;
}

/** Each published room's linked door, keyed by its source room. */
export function executionLinkedDoorsByRoom(
  biomes: readonly PublishedBiomeEvaluation[],
): ReadonlyMap<string, ExecutionLinkedDoor> {
  const result = new Map<string, ExecutionLinkedDoor>();
  for (const evaluation of biomes) {
    for (const link of evaluation.snapshot.fixedRoomLinks) {
      const storeKey = link.bossDoorRewardStore?.storeKey;
      result.set(
        executionRoomOwnerKey(link.source),
        Object.freeze({ target: link.target, ...(storeKey === undefined ? {} : { storeKey }) }),
      );
    }
  }
  return result;
}

export function completeExecutionBiomes(
  assembly: ExecutionAssemblerInput['assembly'],
): PublishedBiomeEvaluation[] {
  const route = assembly.evaluation.route;
  if (!route.summary.eligibleForExecutionPlan) {
    throw new CompilerError('notEligible', 'project evaluation is not eligible for execution');
  }
  const values: PublishedBiomeEvaluation[] = [];
  for (const biome of route.biomes) {
    if (!('snapshot' in biome)) {
      throw new CompilerError('notEligible', `${biome.biomeKey} is not complete-valid`);
    }
    values.push(biome);
  }
  // A plan that ends publishes the biomes through its end; the rest are dormant.
  if (
    values.length !==
    route.configuredBiomeKeys.length - (route.processing.afterPlanEnd?.length ?? 0)
  )
    throw new CompilerError('notEligible', 'project evaluation does not reach its plan end');
  return values;
}
