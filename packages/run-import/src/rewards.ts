import {
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  pairMemberRoles,
  takenPairRole,
  traitGiverForAcquisitionRole,
  type IncomingRewardAddress,
  type OccurrenceId,
  type ProjectCommand,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import { offerGod, type ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import {
  liveRoomForProjectEvaluationAssembly,
  type SemanticFinding,
} from '@run-planner/engine/simulation';
import type { RunImportContext } from './import';
import type { RunRecordDoor } from './run-record/model';
import { placeLiveRoomAction } from './actions';
import { authoredOccurrence } from './occurrences';
import { placeBatchDoors, takenDoor } from './topology';
import { recordedOffer } from './vocabulary';

const rewardCodes: ReadonlySet<string> = new Set([
  'rewardMissing',
  'rewardBagEntryUnavailable',
  'rewardSourceUnavailable',
  'rewardAcquisitionUnavailable',
]);

const supported = (evaluation: { readonly kind: string }): boolean => {
  if (!('result' in evaluation)) return false;
  const result = evaluation.result as {
    readonly supported?: boolean;
    readonly findings?: unknown[];
  };
  return result.supported === true && (result.findings?.length ?? 0) === 0;
};

/**
 * The reward a room's record names: the entered visit's own, else the door
 * that offered it; a Hub main room's is its first board's door offer.
 */
export function recordedRoomOffer(
  context: RunImportContext,
  occurrenceId: string,
): ResolvedRewardOffer | undefined {
  const index = context.occurrences.firstVisit(occurrenceId);
  if (index !== undefined) {
    const hubDoor = hubSlotDoor(context, occurrenceId, index);
    if (hubDoor !== undefined) return recordedOffer(context.catalog, hubDoor.reward);
    // A room entered without collecting keeps the offer its door showed.
    const reward =
      index === context.turn() + 1
        ? context.turnRoom().exit?.reward
        : context.roomOf(index).room.reward;
    return (
      recordedOffer(context.catalog, reward) ??
      (index === 0
        ? undefined
        : recordedOffer(context.catalog, takenDoor(context, index - 1)?.reward))
    );
  }
  const offered =
    context.occurrences.offeredDoor(occurrenceId) ?? sideRoomDoor(context, occurrenceId);
  if (offered === undefined) return undefined;
  const door = context
    .roomOf(offered.roomIndex)
    .room.doors.find((candidate) => candidate.door === offered.door);
  return recordedOffer(context.catalog, door?.reward);
}

/**
 * A Hub main room's door on the Hub's first board stay, entered from any of
 * its stays: that board drew every open slot's reward, and a later stay's
 * press redraws it.
 */
function hubSlotDoor(
  context: RunImportContext,
  occurrenceId: string,
  enteredIndex: number,
): RunRecordDoor | undefined {
  const biomeKey = context.occurrences.biomeOfRoom[enteredIndex] ?? '';
  const hub = context.catalog.biomeLayouts.byKey[biomeKey]?.progression;
  if (hub?.kind !== 'hub' || !context.occurrences.boardVisits(biomeKey).includes(enteredIndex - 1))
    return undefined;
  const gameName = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId)?.gameName;
  const slot = hub.slots.find((candidate) => candidate.roomGameName === gameName);
  return slot === undefined
    ? undefined
    : context.documented
        .firstBoardDoors(biomeKey)
        ?.find((door) => door.door === slot.physicalDoorId);
}

/** The main room's visit that offered a side room's physical door, never entered. */
function sideRoomDoor(
  context: RunImportContext,
  occurrenceId: string,
): { readonly roomIndex: number; readonly door: number } | undefined {
  for (const biome of context.assembly().project.route.biomes) {
    const topology = biome.topology;
    for (const decision of topology?.decisions ?? []) {
      if (decision.kind !== 'localVisit') continue;
      const slotKey = Object.entries(decision.targetsBySlot).find(
        ([, target]) => target.occurrenceId === occurrenceId,
      )?.[0];
      if (slotKey === undefined) continue;
      const source = topology!.occurrences.find(
        (entry) => entry.occurrenceId === decision.sourceOccurrenceId,
      );
      const door = context.catalog.rooms.byKey[source?.gameName ?? '']?.localChildren
        .flatMap((child) => (child.kind === 'fixedRoomSlots' ? child.slots : []))
        .find((slot) => slot.slotKey === slotKey)?.physicalDoorId;
      const roomIndex = context
        .visitRooms(decision.sourceOccurrenceId)
        .find((visit) => visit.room.doors.some((entry) => entry.door === door))?.index;
      return door === undefined || roomIndex === undefined ? undefined : { roomIndex, door };
    }
  }
  return undefined;
}

function rewardOf(context: RunImportContext, biomeKey: string, occurrenceId: string) {
  const state = context
    .assembly()
    .project.route.biomes.find((biome) => biome.biomeKey === biomeKey)
    ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId)?.state;
  return state !== undefined && 'reward' in state ? state.reward : undefined;
}

/** The other targets generated in the same door batch as an occurrence, Hub board included. */
function batchPeers(
  context: RunImportContext,
  origin: IncomingRewardAddress,
): readonly OccurrenceId[] {
  const topology = context
    .assembly()
    .project.route.biomes.find((entry) => entry.biomeKey === origin.biomeKey)?.topology;
  for (const decision of topology?.decisions ?? []) {
    const targets =
      decision.kind === 'exit'
        ? decision.normal.targets
        : decision.kind === 'hub'
          ? decision.openTargets
          : [];
    const ids = targets.map((target) => target.occurrenceId);
    if (ids.includes(origin.occurrenceId)) return ids.filter((id) => id !== origin.occurrenceId);
  }
  return [];
}

/**
 * A batch's doors share one god exclusion set: a god repeats only once the
 * batch's distinct gods are offered (`ordinaryPeerSupport`; RewardLogic.lua:188-262).
 * Before a door repeating a god, every peer bringing a god no authored peer
 * offers is authored first, one door per god.
 */
function authorNewGodsFirst(
  context: RunImportContext,
  origin: IncomingRewardAddress,
  value: ResolvedRewardOffer,
): void {
  const god = offerGod(value);
  if (god === undefined) return;
  const biome = createBiomeAddress(origin.routeKey, origin.biomeKey);
  const peers = batchPeers(context, origin);
  const gods = new Set<string>();
  for (const peer of peers) {
    const reward = rewardOf(context, origin.biomeKey, peer);
    const peerGod = reward === null || reward === undefined ? undefined : offerGod(reward.offer);
    if (peerGod !== undefined) gods.add(peerGod);
  }
  if (!gods.has(god)) return;
  for (const peer of peers) {
    if (rewardOf(context, origin.biomeKey, peer) !== null) continue;
    const recorded = recordedRoomOffer(context, peer);
    const recordedGod = recorded === undefined ? undefined : offerGod(recorded);
    if (recorded === undefined || recordedGod === undefined || gods.has(recordedGod)) continue;
    const reward = createIncomingRewardAddress(biome, peer);
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'incomingReward', reward, value: recorded });
    if (
      supported(evaluation) &&
      context.apply({ kind: 'ReplaceIncomingReward', reward, value: recorded })
    )
      gods.add(recordedGod);
  }
}

/** Answers a room's incoming reward and the run's starting reward from the record. */
export function answerReward(context: RunImportContext, reason: SemanticFinding): boolean {
  const origin: SemanticAddress = reason.origin;
  // An unauthored reward owns no actions yet; authoring it schedules them.
  const unauthored =
    reason.code === 'roomActionPlacementRequired' &&
    origin.kind === 'incomingReward' &&
    rewardOf(context, origin.biomeKey, origin.occurrenceId) === null;
  if (!rewardCodes.has(reason.code) && !unauthored) return false;
  if (origin.kind === 'startingReward') {
    // The first biome's start: the turn's room, or a Dream prologue's exit.
    const start = context.occurrences.prologue;
    const value = recordedOffer(
      context.catalog,
      start === context.turn() + 1
        ? context.turnRoom().exit?.reward
        : start < context.runFacts.roomCount
          ? context.roomOf(start).room.reward
          : undefined,
    );
    if (value === undefined) return false;
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'startingReward', reward: origin, value });
    if (
      supported(evaluation) &&
      context.apply({ kind: 'ReplaceStartingReward', reward: origin, value })
    )
      return true;
    context.refuse();
    return false;
  }
  if (origin.kind === 'incomingReward') {
    const value = recordedRoomOffer(context, origin.occurrenceId);
    if (value === undefined) return false;
    // A later door's room may force the batch's store, so every door is placed first.
    placeBatchDoors(context, origin.occurrenceId);
    authorNewGodsFirst(context, origin, value);
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'incomingReward', reward: origin, value });
    const command: ProjectCommand = { kind: 'ReplaceIncomingReward', reward: origin, value };
    if (supported(evaluation) && context.apply(command)) return true;
    context.refuse();
    return false;
  }
  return false;
}

/**
 * A Trial's pick, read in its room's own turn: the god whose screen the room
 * opens first is taken before the fight (`StartDevotionTest`,
 * EncounterLogic.lua:1695-1707), so its entry pickup is collected by the
 * engine's own verb. A record without that screen leaves the pick open.
 */
export function importTrialPick(context: RunImportContext): void {
  const roomIndex = context.turn();
  const occurrenceId = context.occurrences.occurrenceOf(roomIndex);
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex];
  if (
    biomeKey === undefined ||
    context.occurrences.firstVisit(occurrenceId) !== roomIndex ||
    !context.entered(occurrenceId)
  )
    return;
  const occurrence = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
  const reward =
    occurrence !== undefined && 'reward' in occurrence.state ? occurrence.state.reward : null;
  if (occurrence === undefined || reward === null) return;
  const members = pairMemberRoles(context.catalog, reward.offer);
  if (
    members.length === 0 ||
    takenPairRole(context.catalog, reward.offer, occurrence.roomActions.order) !== undefined
  )
    return;
  const giverOf = (role: string) =>
    traitGiverForAcquisitionRole(context.catalog, reward.offer, role);
  const taken = context
    .turnRoom()
    .room.traitScreens.map(
      (screen) => context.catalog.traitGiverByAcquisitionGameName[screen.giver],
    )
    .flatMap((giver) =>
      members.filter((role) => giver !== undefined && giverOf(role) === giver),
    )[0];
  if (taken === undefined) return;
  const live = liveRoomForProjectEvaluationAssembly(
    context.catalog,
    context.assembly(),
    createOccurrenceAddress(
      createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
      occurrenceId as OccurrenceId,
    ),
    'placements',
  );
  const pickup = live?.gaps
    .flatMap((gap) => gap.items)
    .find(
      (item) =>
        item.kind === 'pickup' &&
        item.reference.kind === 'interactIncomingReward' &&
        item.reference.acquisitionRole === taken,
    );
  if (pickup?.kind === 'pickup')
    placeLiveRoomAction(context, biomeKey, occurrenceId, pickup.reference);
}
