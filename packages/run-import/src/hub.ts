import {
  createBiomeAddress,
  createExitDecisionAddress,
  createHubDecisionAddress,
  createHubSlotAddress,
  createLocalVisitOrderAddress,
  createLocalVisitSlotAddress,
  createOccurrenceId,
  createPhantomExitAddress,
  hubTerminalTakeoverForSource,
  phantomPlaceholderDraw,
  type HubAction,
  type HubDecision,
  type SemanticAddress,
  type TargetAddress,
} from '@run-planner/engine/authored-project';
import type { SemanticFinding } from '@run-planner/engine/simulation';
import type { RunImportContext } from './import';
import type { RoomView } from './room-view';
import { usedFountain } from './vocabulary';

type Origin<K extends SemanticAddress['kind']> = Extract<SemanticAddress, { readonly kind: K }>;

/** Answers the Hub board, its visit order and its side rooms from the record. */
export function answerHub(context: RunImportContext, reason: SemanticFinding): boolean {
  const origin = reason.origin;
  switch (reason.code) {
    case 'targetMissing':
      return origin.kind === 'target' && enterHub(context, origin);
    case 'hubOpenSetIncomplete':
      return origin.kind === 'hubOpenSet' && openHubSlot(context, origin);
    case 'hubVisitOrderIncomplete':
      return (
        (origin.kind === 'hubVisit' || origin.kind === 'hubFountain') && visitOrder(context, origin)
      );
    case 'sideRoomGenerationUnavailable':
      return origin.kind === 'localVisitSlot' && sideRoomGeneration(context, origin, reason);
    default:
      return false;
  }
}

function hubLayout(context: RunImportContext, biomeKey: string) {
  const progression = context.catalog.biomeLayouts.byKey[biomeKey]?.progression;
  return progression?.kind === 'hub' ? progression : undefined;
}

function hubDecision(context: RunImportContext, biomeKey: string, hubKey: string) {
  return context
    .assembly()
    .project.route.biomes.find((biome) => biome.biomeKey === biomeKey)
    ?.topology?.decisions.find(
      (candidate): candidate is HubDecision =>
        candidate.kind === 'hub' && candidate.hubKey === hubKey,
    );
}

/** The bounded entry's only target is the Hub, entered when the record's next room is its board. */
function enterHub(context: RunImportContext, target: TargetAddress): boolean {
  const project = context.assembly().project;
  const layout = context.catalog.biomeLayouts.byKey[target.biomeKey];
  const topology = project.route.biomes.find(
    (biome) => biome.biomeKey === target.biomeKey,
  )?.topology;
  const hub = hubLayout(context, target.biomeKey);
  if (layout === undefined || hub === undefined || topology === undefined || topology === null)
    return false;
  const terminal = hubTerminalTakeoverForSource(context.catalog, layout, topology, target.source);
  if (terminal === undefined) return false;
  // The record's Preboss room takes this identity once it is entered.
  const prebossOccurrenceId = createOccurrenceId(`${target.biomeKey}-preboss`);
  const decision = createExitDecisionAddress(
    createBiomeAddress(target.routeKey, target.biomeKey),
    target.source,
  );
  const address = createHubDecisionAddress(
    createBiomeAddress(target.routeKey, target.biomeKey),
    terminal.hubKey,
  );
  return (
    context.apply({
      kind: 'InitializeExitDecision',
      decision,
      edit: { kind: 'hub', hub: address, prebossOccurrenceId },
    }) ||
    context.apply({ kind: 'ReplaceWithHubDecision', decision, hub: address, prebossOccurrenceId })
  );
}

/** The turn's record room when it is the Hub's board: its own facts answer the board's questions. */
function turnBoard(context: RunImportContext, biomeKey: string): RoomView | undefined {
  const hub = hubLayout(context, biomeKey);
  const board = context.turnRoom();
  return hub !== undefined &&
    context.occurrences.biomeOfRoom[board.index] === biomeKey &&
    board.room.name === hub.restoreRoomGameName
    ? board
    : undefined;
}

/**
 * Opens every door the first board offered, by its physical door id, each
 * under its offered identity; the record's rooms adopt them as they are entered.
 */
function openHubSlot(context: RunImportContext, openSet: Origin<'hubOpenSet'>): boolean {
  const hub = hubLayout(context, openSet.biomeKey);
  const board = turnBoard(context, openSet.biomeKey);
  if (hub === undefined || board === undefined) return false;
  const boardIndex = board.index;
  const open = new Set(
    hubDecision(context, openSet.biomeKey, openSet.hubKey)?.openTargets.map(
      (target) => target.hubSlotKey,
    ) ?? [],
  );
  const biome = createBiomeAddress(openSet.routeKey, openSet.biomeKey);
  // Every recorded door opens at once: the open-set question stops at its minimum.
  let opened = false;
  for (const door of board.room.doors) {
    const slot = hub.slots.find((candidate) => candidate.physicalDoorId === door.door);
    if (slot === undefined) {
      context.note({
        area: 'hub',
        reason: 'refused',
        address: openSet,
        record: { roomIndex: boardIndex, visit: 0, door: door.door },
      });
      continue;
    }
    if (open.has(slot.slotKey)) continue;
    const occurrenceId = context.occurrences.offeredOccurrence(boardIndex, door.door);
    const room = context.catalog.rooms.byKey[slot.roomGameName];
    const localOccurrenceIdsBySlot = Object.fromEntries(
      (room?.localChildren ?? []).flatMap((child) =>
        child.kind === 'fixedRoomSlots'
          ? child.slots.map(
              (local) =>
                [local.slotKey, createOccurrenceId(`${occurrenceId}-${local.slotKey}`)] as const,
            )
          : [],
      ),
    );
    const address = createHubSlotAddress(biome, openSet.hubKey, slot.slotKey);
    if (
      context.apply({ kind: 'OpenHubSlot', slot: address, occurrenceId, localOccurrenceIdsBySlot })
    )
      opened = true;
    else {
      context.refuse();
      context.note({
        area: 'hub',
        reason: 'refused',
        address,
        record: { roomIndex: boardIndex, visit: 0, door: door.door },
      });
    }
  }
  return opened;
}

/**
 * The board stay's own actions: its fountain use, then the visit to the main
 * room it exits to. A board door taken twice, or one the board did not open,
 * has no visit to author.
 */
function stayActions(
  context: RunImportContext,
  board: RoomView,
  decision: HubDecision,
  biomeKey: string,
): HubAction[] {
  const hub = hubLayout(context, biomeKey);
  if (hub === undefined) return [];
  const actions: HubAction[] = [];
  if (
    usedFountain(context.catalog, board.room) &&
    !decision.actions.some((action) => action.kind === 'useFountain')
  )
    actions.push({ kind: 'useFountain' });
  const exit = board.exit;
  const slot = hub.slots.find((candidate) => candidate.roomGameName === exit?.name);
  if (slot === undefined) return actions;
  const open = decision.openTargets.some((target) => target.hubSlotKey === slot.slotKey);
  const visited = decision.actions.some(
    (action) => action.kind === 'roomVisit' && action.hubSlotKey === slot.slotKey,
  );
  if (open && !visited) {
    actions.push({ kind: 'roomVisit', hubSlotKey: slot.slotKey });
    return actions;
  }
  const used = `hubVisit:${board.index + 1}`;
  if (!context.used.has(used)) {
    context.used.add(used);
    context.note({
      area: 'hub',
      reason: 'refused',
      address: createHubDecisionAddress(
        createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
        decision.hubKey,
      ),
      record: { roomIndex: board.index + 1, visit: 0 },
    });
  }
  return actions;
}

/** Answers the turn's board stay: the visit order grows by that stay's own actions. */
function visitOrder(
  context: RunImportContext,
  visit: Origin<'hubVisit'> | Origin<'hubFountain'>,
): boolean {
  const decision = hubDecision(context, visit.biomeKey, visit.hubKey);
  const board = turnBoard(context, visit.biomeKey);
  if (decision === undefined || board === undefined) return false;
  const actions = stayActions(context, board, decision, visit.biomeKey);
  const hub = createHubDecisionAddress(
    createBiomeAddress(visit.routeKey, visit.biomeKey),
    visit.hubKey,
  );
  // The longest prefix of the stay the engine admits, so a refused visit keeps the fountain use.
  for (let length = actions.length; length > 0; length--) {
    const prefix = [...decision.actions, ...actions.slice(0, length)];
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'hubActionOrder', hub, actions: prefix });
    if (evaluation.kind === 'hubActionOrder' && !evaluation.result.selectedPossible) continue;
    if (context.apply({ kind: 'ReplaceHubActionOrder', hub, actions: prefix })) return true;
  }
  if (actions.length > 0) context.refuse();
  return false;
}

/**
 * Whether the main room's visits the turn may read offered a side slot's
 * door; undefined when unknown.
 */
function recordedGeneration(
  context: RunImportContext,
  biomeKey: string,
  sourceOccurrenceId: string,
  slotKey: string,
): 'generated' | 'notGenerated' | undefined {
  const room =
    context.catalog.rooms.byKey[
      context
        .assembly()
        .project.route.biomes.find((biome) => biome.biomeKey === biomeKey)
        ?.topology?.occurrences.find((entry) => entry.occurrenceId === sourceOccurrenceId)
        ?.gameName ?? ''
    ];
  const local = room?.localChildren
    .flatMap((child) => (child.kind === 'fixedRoomSlots' ? child.slots : []))
    .find((candidate) => candidate.slotKey === slotKey);
  const visits = context.visitRooms(sourceOccurrenceId);
  if (local === undefined || visits.length === 0) return undefined;
  return visits.some(({ room: visited }) =>
    visited.doors.some((door) => door.door === local.physicalDoorId),
  )
    ? 'generated'
    : 'notGenerated';
}

/** A side room was generated when its main room's visit offered its door. */
function sideRoomGeneration(
  context: RunImportContext,
  slot: Origin<'localVisitSlot'>,
  reason: SemanticFinding,
): boolean {
  const generation = recordedGeneration(
    context,
    slot.biomeKey,
    slot.sourceOccurrenceId,
    slot.slotKey,
  );
  if (generation === undefined) return false;
  const supported = reason.evidence['supportOutcomes'];
  if (Array.isArray(supported) && !supported.includes(generation)) {
    context.refuse();
    return false;
  }
  if (context.apply({ kind: 'SetLocalVisitGeneration', slot, generation })) return true;
  context.refuse();
  return false;
}

/**
 * Side rooms entered from a main room, in record order. Their visit order is
 * optional authorship the route never asks for, so it is set once its side
 * rooms exist.
 */
export function importSideRoomVisits(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes) {
    for (const decision of biome.topology?.decisions ?? []) {
      if (decision.kind !== 'localVisit' || !context.inTurn(decision.sourceOccurrenceId)) continue;
      // Each visited main room's saves show which side doors it offered, though the route never asks.
      for (const [slotKey, target] of Object.entries(decision.targetsBySlot)) {
        const used = `sideGeneration:${decision.sourceOccurrenceId}:${slotKey}`;
        const generation = recordedGeneration(
          context,
          biome.biomeKey,
          decision.sourceOccurrenceId,
          slotKey,
        );
        if (generation === undefined || target.generation === generation || context.used.has(used))
          continue;
        context.used.add(used);
        const slot = createLocalVisitSlotAddress(
          createBiomeAddress(project.route.routeKey, biome.biomeKey),
          decision.sourceOccurrenceId,
          decision.groupKey,
          slotKey,
        );
        if (!context.apply({ kind: 'SetLocalVisitGeneration', slot, generation }))
          context.note({
            area: 'hub',
            reason: 'refused',
            address: slot,
            record: {
              roomIndex:
                context.occurrences.visitsOf(target.occurrenceId)[0] ??
                context.occurrences.visitsOf(decision.sourceOccurrenceId)[0]!,
              visit: 0,
            },
          });
      }
      const current = context
        .assembly()
        .project.route.biomes.find((entry) => entry.biomeKey === biome.biomeKey)
        ?.topology?.decisions.find(
          (entry) =>
            entry.kind === 'localVisit' &&
            entry.sourceOccurrenceId === decision.sourceOccurrenceId &&
            entry.groupKey === decision.groupKey,
        );
      if (current?.kind !== 'localVisit') continue;
      const firstVisit = (occurrenceId: string) => context.visitRooms(occurrenceId)[0]?.index;
      const entered = Object.values(current.targetsBySlot)
        .map((target) => target.occurrenceId)
        .filter((occurrenceId) => firstVisit(occurrenceId) !== undefined)
        .sort((left, right) => firstVisit(left)! - firstVisit(right)!);
      if (
        entered.length === current.visitOrder.length &&
        entered.every((occurrenceId, index) => current.visitOrder[index] === occurrenceId)
      )
        continue;
      const used = `sideVisits:${decision.sourceOccurrenceId}:${entered.join(',')}`;
      if (context.used.has(used)) continue;
      context.used.add(used);
      const order = createLocalVisitOrderAddress(
        createBiomeAddress(project.route.routeKey, biome.biomeKey),
        decision.sourceOccurrenceId,
        decision.groupKey,
      );
      if (!context.apply({ kind: 'ReplaceLocalVisitOrder', order, occurrenceIds: entered }))
        context.note({
          area: 'hub',
          reason: 'refused',
          address: order,
          record: { roomIndex: context.occurrences.visitsOf(entered[0]!)[0]!, visit: 0 },
        });
    }
  }
}

/**
 * Pins every visited room's phantom exit to what its first visit's return
 * door held: the door no declared side slot owns, with its placeholder room
 * and, where that room draws, its offered reward type.
 */
export function importPhantomExits(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes) {
    for (const occurrence of biome.topology?.occurrences ?? []) {
      const current = occurrence.phantomExit;
      const firstVisit = context.occurrences.visitsOf(occurrence.occurrenceId)[0];
      const used = `phantomExit:${occurrence.occurrenceId}`;
      if (current === undefined || firstVisit !== context.turn() || context.used.has(used))
        continue;
      context.used.add(used);
      const room = context.catalog.rooms.byKey[occurrence.gameName];
      const sideDoorIds = new Set(
        room?.localChildren.flatMap((child) =>
          child.kind === 'fixedRoomSlots' ? child.slots.map((slot) => slot.physicalDoorId) : [],
        ) ?? [],
      );
      const exit = createPhantomExitAddress(
        createBiomeAddress(project.route.routeKey, biome.biomeKey),
        occurrence.occurrenceId,
      );
      const doors = context
        .roomOf(firstVisit)
        .room.doors.filter((door) => !sideDoorIds.has(door.door));
      const door = doors.length === 1 ? doors[0] : undefined;
      if (door === undefined) {
        context.note({
          area: 'hub',
          reason: 'notInRecord',
          address: exit,
          record: { roomIndex: firstVisit, visit: 0 },
        });
        continue;
      }
      const draws = phantomPlaceholderDraw(context.catalog, door.room) !== undefined;
      const value = Object.freeze({
        placeholderRoomGameName: door.room,
        rewardType: draws ? (door.reward?.type ?? null) : null,
      });
      if (
        value.placeholderRoomGameName === current.placeholderRoomGameName &&
        value.rewardType === current.rewardType
      )
        continue;
      if (!context.apply({ kind: 'ReplacePhantomExit', exit, value }))
        context.note({
          area: 'hub',
          reason: 'refused',
          address: exit,
          record: { roomIndex: firstVisit, visit: 0, door: door.door },
        });
    }
  }
}
