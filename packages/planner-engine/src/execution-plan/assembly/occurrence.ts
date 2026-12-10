import { roomOpensRewardWheels } from '../../simulation/encounters/model';
import type { CanonicalAuthoredRoom, CanonicalBatch } from '../../simulation/materialization';
import type { Catalog } from '../../catalog-schema';
import type { PublishedBiomeEvaluation } from '../../simulation/evaluation/evaluation-products';
import type { RunStateSnapshot } from '../../simulation/rewards/run-state';
import { executionRoomOwnerKey } from './support';
import type { ExecutionLinkedDoor } from './route';
import { assembleExecutionOverview, executionReward } from './overview';
import { executionTimelineTransactions } from './timeline-transactions';
import { assembleTimelineRelations } from './timeline-relations';
import type { PlannerTimelineFacts } from '../../simulation/timeline-facts';
import { assembleOccurrenceDiagnostics } from './diagnostics';
import { assembleExecutionDoors } from './doors';
import { assembleGAnomalyReplacement } from './g-anomaly';
import type { ExecutionOccurrence, ExecutionRoomExitConformance } from '../model';
import type { CanonicalHubDecision, CanonicalHubVisit } from '../../simulation/materialization';
import { hubOverview, localSlotsOverview } from './hub';
import { assembleExecutionRoomGuide } from './room-guide';
import { executionRoomRerolls } from './rerolls';
import {
  createRoomRunStateCheckpointAddress,
  semanticAddressKey,
} from '../../authored-project/addresses';

export function executionOccurrence(
  catalog: Catalog,
  room: CanonicalAuthoredRoom,
  snapshots: ReadonlyMap<string, RunStateSnapshot>,
  batches: ReadonlyMap<string, CanonicalBatch>,
  linkedDoors: ReadonlyMap<string, ExecutionLinkedDoor>,
  crossBiomeTarget: CanonicalAuthoredRoom | undefined,
  crossBiomeSourceId: string | undefined,
  biome: PublishedBiomeEvaluation,
  transactions: ReturnType<typeof executionTimelineTransactions>,
  timelineFacts: PlannerTimelineFacts,
  roomExitConformance: ExecutionRoomExitConformance | undefined,
  hub: CanonicalHubDecision | undefined,
  hubExit: CanonicalBatch | undefined,
  /** The Hub visit whose main room this is. */
  hubVisit: CanonicalHubVisit | undefined,
  selected: boolean,
  nativeExclusions: ReadonlyMap<string, readonly string[]>,
  publishesRerollPool: boolean,
): ExecutionOccurrence {
  const batch = batches.get(executionRoomOwnerKey(room));
  const publishedHub =
    hub === undefined ? undefined : hubOverview(catalog, hub, hubExit, biome.rewards.hubDepartures);
  const publishedLocalSlots =
    hubVisit === undefined ? undefined : localSlotsOverview(hubVisit.localSlots);
  const diagnostics = assembleOccurrenceDiagnostics(catalog, room, snapshots);
  const anomaly = assembleGAnomalyReplacement(room);
  const rerolls = selected ? executionRoomRerolls(room, batch) : undefined;
  // A Ship room's earliest Run State is its first phase start, before any wheel press.
  const firstShipPhase = roomOpensRewardWheels(room) ? room.encounterPhases[0]?.slotKey : undefined;
  const entrySnapshot = snapshots.get(
    semanticAddressKey(
      createRoomRunStateCheckpointAddress(
        room.origin,
        firstShipPhase === undefined
          ? { kind: 'roomEntered' }
          : { kind: 'beforeEncounterStart', phaseKey: firstShipPhase },
      ),
    ),
  );
  const rerollPoolAtEntry =
    entrySnapshot === undefined || !publishesRerollPool
      ? undefined
      : entrySnapshot.rerolls.remaining;
  return Object.freeze({
    id: room.occurrenceId,
    owner: executionRoomOwnerKey(room),
    biomeKey: room.origin.biomeKey as import('../model').ExecutionBiomeKey,
    gameName: room.gameName,
    kind: room.encounterEnvelopeKey,
    ...(anomaly === undefined ? {} : { anomaly }),
    overview: Object.freeze({
      ...assembleExecutionOverview(catalog, room, biome, batch, transactions, nativeExclusions),
      ...(publishedHub === undefined ? {} : { hub: publishedHub }),
      ...(publishedLocalSlots === undefined ? {} : { localSlots: publishedLocalSlots }),
    }),
    timeline: assembleTimelineRelations(transactions, room, timelineFacts),
    roomGuide: assembleExecutionRoomGuide(
      catalog,
      room,
      batch,
      biome,
      transactions,
      selected,
      hubVisit,
    ),
    ...(rerolls === undefined ? {} : { rerolls }),
    ...(rerollPoolAtEntry === undefined ? {} : { rerollPoolAtEntry }),
    doors: assembleExecutionDoors({
      room,
      batches,
      linkedDoors,
      crossBiomeTarget,
      crossBiomeSourceId,
      rewardForRoom: (target) => executionReward(target, 'generated'),
      endsPlan: biome.authoring === 'ended' && biome.planEnd.occurrenceId === room.occurrenceId,
    }),
    ...(roomExitConformance === undefined
      ? {}
      : {
          roomExitConformance,
        }),
    ...(diagnostics === undefined ? {} : { diagnostics }),
  });
}
