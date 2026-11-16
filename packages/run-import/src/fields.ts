import {
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createExitDecisionAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createRoomFeatureAddress,
  createFieldsSpatialAddress,
  type FieldsCombatState,
  type FieldsSpatialAddress,
  type FieldsSpatialTarget,
  type OccurrenceId,
  type ProjectCommand,
  type RoomOccurrence,
  type SemanticAddress,
  exitDecisionForSource,
  normalDecisionProgressionForLayout,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import {
  locallyValidRewardOffers,
  offerGod,
  pickupUseName,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import {
  roomLayoutAuthoringForProjectEvaluationAssembly,
  type SemanticFinding,
} from '@run-planner/engine/simulation';
import type { RunRecordFields, RunRecordRoom } from './run-record/model';
import type { RunImportContext } from './import';
import { insertRoomAction, roomActionAddress } from './actions';
import {
  convertAcquisition,
  recordedConversions,
  type ConversionKind,
  type ConversionReplacement,
} from './dispositions';
import { authoredOccurrence, deliveredCageReward } from './occurrences';
import { chooseRoomFit, ROOM_SEARCH_LIMIT, searchRoom, stateFingerprint } from './room-search';
import { recordedOffer } from './vocabulary';
import { challengeSwitchPickups } from './room-uses';
import { recordedEntryStates } from './conformance';
import { savedBracketDraws } from './store-brackets';

type Origin<K extends SemanticAddress['kind']> = Extract<SemanticAddress, { readonly kind: K }>;

const record = (roomIndex: number) => ({ roomIndex, visit: 0 });

/** Record cages in opening order own slots `cage1`, `cage2`, … and phases `Cage01`, `Cage02`, …. */
export const cageIndexOfSlot = (slotKey: string) => Number(/^cage(\d+)$/.exec(slotKey)?.[1]) - 1;
export const cageIndexOfPhase = (phaseKey: string) => Number(/^Cage(\d+)$/.exec(phaseKey)?.[1]) - 1;

function fieldsVisit(
  context: RunImportContext,
  occurrenceId: string,
):
  | { readonly roomIndex: number; readonly room: RunRecordRoom; readonly fields: RunRecordFields }
  | undefined {
  for (const roomIndex of context.occurrences.visitsOf(occurrenceId)) {
    const room = context.record.rooms[roomIndex]!;
    if (room.fields !== undefined) return { roomIndex, room, fields: room.fields };
  }
  return undefined;
}

function fieldsState(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
): FieldsCombatState | undefined {
  const state = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId)?.state;
  return state?.kind === 'fieldsCombat' ? state : undefined;
}

/**
 * The record's optional rewards: those still listed with their point, then
 * those collected before listing, which no save lists.
 */
function optionalRewards(
  context: RunImportContext,
  visit: NonNullable<ReturnType<typeof fieldsVisit>>,
  rewardTypes: ReadonlySet<string>,
): readonly { readonly reward: string; readonly point?: number; readonly collected?: boolean }[] {
  const listed = visit.fields.optionalRewards.map((entry) => ({
    reward: entry.reward,
    point: entry.point,
    ...(entry.collected === undefined ? {} : { collected: entry.collected }),
  }));
  const cages = new Map<string, number>();
  for (const cage of visit.fields.cages) {
    const name = cage.reward.lootName ?? cage.reward.type;
    cages.set(name, (cages.get(name) ?? 0) + 1);
  }
  const collectedListed = new Map<string, number>();
  for (const entry of visit.fields.optionalRewards)
    if (entry.collected === true)
      collectedListed.set(entry.reward, (collectedListed.get(entry.reward) ?? 0) + 1);
  // A use no cage, listed optional or used switch explains is an optional collected in combat.
  const switched = challengeSwitchPickups(context.catalog, visit.room);
  const unlisted = Object.entries(visit.room.uses).flatMap(([name, count]) => {
    if (!rewardTypes.has(name)) return [];
    const extra =
      count - (cages.get(name) ?? 0) - (collectedListed.get(name) ?? 0) - (switched.get(name) ?? 0);
    return Array.from({ length: Math.max(0, extra) }, () => ({ reward: name, collected: true }));
  });
  return [...listed, ...unlisted];
}

/** The reward types an optional slot of this room admits: its stores' entries. */
function optionalRewardTypes(context: RunImportContext, gameName: string): ReadonlySet<string> {
  const reward = context.catalog.rooms.byKey[gameName]?.fieldsOptionalRewards?.reward;
  if (reward === undefined) return new Set();
  const stores = context.catalog.rewards.stores;
  return new Set([
    ...reward.allowedRewardTypes,
    ...reward.storeKeys.flatMap(
      (key) => stores.byKey[key]?.entries.map((entry) => entry.rewardType) ?? [],
    ),
  ]);
}

/** Answers Fields cage outcomes and cage and optional rewards from the record. */
export function answerFields(context: RunImportContext, reason: SemanticFinding): boolean {
  const origin = reason.origin;
  if (reason.code === 'batchStateMissing' && origin.kind === 'exitDecision')
    return answerCageOutcome(context, origin);
  if (reason.code === 'rewardMissing' && origin.kind === 'localReward')
    return answerFieldsReward(context, origin);
  return false;
}

/**
 * The record's Fields points, which the plan never asks for: each recorded
 * cage's and optional reward's point over the one the plan stored when the
 * room was reached, and the room's entry where the game picks it.
 */
export function importFieldsPoints(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      if (occurrence.state.kind !== 'fieldsCombat') continue;
      const visit = fieldsVisit(context, occurrence.occurrenceId);
      if (visit === undefined) continue;
      const address = createOccurrenceAddress(
        createBiomeAddress(project.route.routeKey, biome.biomeKey),
        occurrence.occurrenceId,
      );
      importFieldsEntry(context, address, visit);
      const used = `fieldsPoints:${occurrence.occurrenceId}`;
      if (context.used.has(used) || !context.pending(occurrence.occurrenceId)) continue;
      context.used.add(used);
      const optionalCount = optionalRewards(
        context,
        visit,
        optionalRewardTypes(context, occurrence.gameName),
      ).length;
      const targets = [
        ...visit.fields.cages.map((_cage, index) => ({
          kind: 'cage' as const,
          slotKey: `cage${index + 1}`,
        })),
        ...Array.from({ length: optionalCount }, (_entry, index) => ({
          kind: 'optional' as const,
          slotKey: `optional${index + 1}`,
        })),
      ];
      answerSpatialPoints(
        context,
        address,
        targets.map((target) => createFieldsSpatialAddress(address, target)),
      );
    }
}

/** A slot's stored point, null while it has none. */
function storedPoint(state: FieldsCombatState, target: FieldsSpatialTarget): number | null {
  return target.kind === 'cage'
    ? (state.spatial.cagePointIdBySlot[target.slotKey] ?? null)
    : target.kind === 'optional'
      ? (state.spatial.optionalPointIdBySlot[target.slotKey] ?? null)
      : state.spatial.nemesisPointId;
}

/**
 * Writes the room's recorded points in one edit. A slot the record does not
 * place keeps the point the plan stored for it unless a recorded slot of its
 * family takes that point: cleared, it takes a free one as the room is filled.
 */
function answerSpatialPoints(
  context: RunImportContext,
  room: Origin<'occurrence'>,
  spatials: readonly FieldsSpatialAddress[],
): void {
  const answers = spatials.flatMap((spatial) => {
    const answer = recordedSpatialPoint(context, spatial);
    return answer === undefined ? [] : [{ spatial, answer }];
  });
  if (answers.length === 0) return;
  const recorded = answers.flatMap(({ spatial, answer }) =>
    answer.assumed === true ? [] : [{ spatial, pointId: answer.pointId }],
  );
  const family = (target: FieldsSpatialTarget) => (target.kind === 'cage' ? 'cage' : 'optional');
  const taken = (target: FieldsSpatialTarget, pointId: number) =>
    recorded.some(
      (answer) =>
        family(answer.spatial.target) === family(target) &&
        answer.pointId === pointId &&
        semanticAddressKey(answer.spatial) !==
          semanticAddressKey(createFieldsSpatialAddress(room, target)),
    );
  const applied = context.transaction(() => {
    for (const { spatial, pointId } of recorded) {
      const state = fieldsState(context, spatial.biomeKey, spatial.occurrenceId);
      if (state === undefined) return false;
      if (storedPoint(state, spatial.target) === pointId) continue;
      if (!context.apply({ kind: 'ReplaceFieldsSpatialPoint', spatial, pointId })) return false;
    }
    const state = fieldsState(context, room.biomeKey, room.occurrenceId);
    if (state === undefined) return false;
    const unplaced: FieldsSpatialTarget[] = [
      ...Object.keys(state.spatial.cagePointIdBySlot).map((slotKey) => ({
        kind: 'cage' as const,
        slotKey,
      })),
      ...Object.keys(state.spatial.optionalPointIdBySlot).map((slotKey) => ({
        kind: 'optional' as const,
        slotKey,
      })),
      { kind: 'nemesis' as const },
    ].filter(
      (target) =>
        !recorded.some(
          (answer) =>
            semanticAddressKey(answer.spatial) ===
            semanticAddressKey(createFieldsSpatialAddress(room, target)),
        ),
    );
    for (const target of unplaced) {
      const pointId = storedPoint(state, target);
      if (pointId === null || !taken(target, pointId)) continue;
      const spatial = createFieldsSpatialAddress(room, target);
      if (!context.apply({ kind: 'ReplaceFieldsSpatialPoint', spatial, pointId: null }))
        return false;
    }
    return true;
  });
  if (!applied) {
    context.refuse();
    return;
  }
  const visit = fieldsVisit(context, room.occurrenceId);
  const state = fieldsState(context, room.biomeKey, room.occurrenceId);
  for (const { spatial, answer } of answers) {
    if (answer.assumed !== true || state === undefined || visit === undefined) continue;
    const pointId = storedPoint(state, spatial.target);
    if (pointId === null) continue;
    context.note({
      area: 'fields',
      reason: 'assumption',
      address: spatial,
      applied: { kind: 'ReplaceFieldsSpatialPoint', spatial, pointId },
      record: record(visit.roomIndex),
    });
  }
}

/** The recorded entry, where the room's settled layout leaves the game to pick it. */
function importFieldsEntry(
  context: RunImportContext,
  occurrence: Origin<'occurrence'>,
  visit: NonNullable<ReturnType<typeof fieldsVisit>>,
): void {
  const used = `fieldsEntry:${occurrence.occurrenceId}`;
  if (context.used.has(used)) return;
  const layout = roomLayoutAuthoringForProjectEvaluationAssembly(context.assembly(), occurrence);
  // The entry is settled once the room's entry is reached.
  if (layout === undefined) return;
  context.used.add(used);
  const recorded = visit.fields.entryPoint;
  if (recorded === undefined) return;
  // The plan stored an entry when the room was reached; the record's replaces it.
  const settledEntry = layout.settlement.entry;
  if (
    settledEntry.kind !== 'unknown' &&
    (settledEntry.point.startPointId === recorded || settledEntry.point.endPointId === recorded)
  )
    return;
  // A save may name the entry by its end point.
  const choice = layout.entries.find(
    (entry) => entry.option.startPointId === recorded || entry.option.endPointId === recorded,
  );
  if (choice === undefined) {
    const settled = layout.settlement.entry;
    if (
      (settled.kind === 'fixed' || settled.kind === 'derived') &&
      (settled.point.startPointId === recorded || settled.point.endPointId === recorded)
    )
      return;
    context.note({
      area: 'fields',
      reason: 'refused',
      address: createRoomFeatureAddress(occurrence, { kind: 'roomLayoutEntry' }),
      record: record(visit.roomIndex),
    });
    return;
  }
  if (!context.applyValid(choice.command))
    context.note({
      area: 'fields',
      reason: 'refused',
      address: createRoomFeatureAddress(occurrence, { kind: 'roomLayoutEntry' }),
      applied: choice.command,
      record: record(visit.roomIndex),
    });
}

/** The cage count a source's doors show: the entered Fields room's, or a door never taken. */
function observedCageCount(context: RunImportContext, occurrenceId: string): number | undefined {
  const visits = context.occurrences.visitsOf(occurrenceId);
  const next = visits.map((index) => context.record.rooms[index + 1]).find((room) => room?.fields);
  const untaken = visits
    .flatMap((index) => context.record.rooms[index]!.doors)
    .find((door) => door.cageRewards !== undefined);
  return next?.fields?.cages.length ?? untaken?.cageRewards?.length;
}

const fieldsOutcomeSupported = (
  context: RunImportContext,
  decision: Origin<'exitDecision'>,
  cageOutcome: 'min' | 'max',
) => {
  const evaluation = context
    .candidates()
    .evaluate({ kind: 'fieldsCageOutcome', decision, cageOutcome });
  return evaluation.kind === 'fieldsCageOutcome' && evaluation.result.selectedPossible;
};

/**
 * An earlier source of the biome whose doors show no cage count holds a
 * provisional roll; when a later recorded roll is supported only after that
 * roll is the other outcome (each Max roll counts toward the biome's ceiling),
 * the earlier roll is switched, latest first, and reported. Returns whether
 * `cageOutcome` became supported at `decision`.
 */
function switchUnseenRoll(
  context: RunImportContext,
  decision: Origin<'exitDecision'>,
  cageOutcome: 'min' | 'max',
): boolean {
  if (decision.source.kind !== 'occurrence') return false;
  const first = context.occurrences.visitsOf(decision.source.occurrenceId)[0];
  if (first === undefined) return false;
  const biome = createBiomeAddress(decision.routeKey, decision.biomeKey);
  const topology = context
    .assembly()
    .project.route.biomes.find((entry) => entry.biomeKey === decision.biomeKey)?.topology;
  for (let index = first - 1; index >= 0; index--) {
    if (context.occurrences.biomeOfRoom[index] !== decision.biomeKey) break;
    const occurrenceId = context.occurrences.occurrenceOf(index);
    if (observedCageCount(context, occurrenceId) !== undefined) continue;
    const source = { kind: 'occurrence' as const, occurrenceId: occurrenceId as OccurrenceId };
    const state =
      topology === undefined || topology === null
        ? undefined
        : exitDecisionForSource(topology, source)?.normal;
    const held = state?.kind === 'batch' ? state.batchState : undefined;
    if (held === undefined || held === null) continue;
    const command: ProjectCommand = {
      kind: 'ReplaceFieldsCageOutcome',
      decision: createExitDecisionAddress(biome, source),
      cageOutcome: held.cageOutcome === 'min' ? 'max' : 'min',
    };
    if (
      context.transaction(
        () => context.apply(command) && fieldsOutcomeSupported(context, decision, cageOutcome),
      )
    ) {
      context.note({
        area: 'fields',
        reason: 'assumption',
        address: createExitDecisionAddress(biome, source),
        applied: command,
        record: record(index),
      });
      return true;
    }
  }
  return false;
}

/**
 * The roll the source's door unlock made: `SelectFieldsDoorCageCount` counts
 * each Max roll in `FieldsMaxDoorsRolled` (EventLogic.lua:475-503), so the
 * counter's gain from the source's entry save to the next room's is the roll.
 * Undefined when a save lacks the counter.
 */
export function countedCageOutcome(
  context: RunImportContext,
  occurrenceId: string,
): 'min' | 'max' | undefined {
  const index = context.occurrences.visitsOf(occurrenceId)[0];
  if (index === undefined) return undefined;
  const before = context.record.rooms[index]?.entry?.fieldsMaxDoorsRolled;
  const after = context.record.rooms[index + 1]?.entry?.fieldsMaxDoorsRolled;
  if (before === undefined || after === undefined) return undefined;
  return after === before ? 'min' : after === before + 1 ? 'max' : undefined;
}

/**
 * The roll the entered Fields room's cages show: Min for the biome's minimum
 * where the room holds more, Max for any other count. Undefined when no Fields
 * room was entered from the source, or its capacity is the minimum, which
 * either roll yields.
 */
function enteredCageOutcome(
  context: RunImportContext,
  occurrenceId: string,
  minimum: number,
): 'min' | 'max' | undefined {
  const entered = context.occurrences
    .visitsOf(occurrenceId)
    .map((index) => context.record.rooms[index + 1])
    .find((room) => room?.fields);
  if (entered?.fields === undefined) return undefined;
  const count = entered.fields.cages.length;
  if (count !== minimum) return 'max';
  const cageGroup = context.catalog.rooms.byKey[entered.name]?.localChildren.find(
    (child) => child.kind === 'boundedRewardSlots' && child.key === 'cages',
  );
  return cageGroup?.kind === 'boundedRewardSlots' && cageGroup.maxActiveSlots > minimum
    ? 'min'
    : undefined;
}

/**
 * One roll sets every Fields door's cage count: the minimum, or the maximum
 * the doors' rooms hold. The Max counter pins it, unless the entered Fields
 * room's cages show the other roll: a game module that sets cage counts
 * itself leaves the counter on the native roll, so the room is believed and
 * the conflict reported. A record without the counter reads the roll from
 * the cage counts its doors show.
 */
function answerCageOutcome(context: RunImportContext, decision: Origin<'exitDecision'>): boolean {
  if (decision.source.kind !== 'occurrence') return false;
  const layout = context.catalog.biomeLayouts.byKey[decision.biomeKey];
  const policy =
    layout === undefined ? undefined : normalDecisionProgressionForLayout(layout)?.batchPolicy;
  const counted =
    policy?.kind === 'fields'
      ? countedCageOutcome(context, decision.source.occurrenceId)
      : undefined;
  if (counted !== undefined) {
    const entered =
      policy?.kind === 'fields'
        ? enteredCageOutcome(context, decision.source.occurrenceId, policy.minDoorCageRewards)
        : undefined;
    const cageOutcome = entered ?? counted;
    const command = cageOutcomeCommand(context, decision, cageOutcome);
    if (fieldsOutcomeSupported(context, decision, cageOutcome) && context.applyValid(command)) {
      if (cageOutcome !== counted)
        context.note({
          area: 'fields',
          reason: 'assumption',
          address: decision,
          applied: command,
          record: record(context.occurrences.visitsOf(decision.source.occurrenceId)[0]!),
        });
      return true;
    }
    context.refuse();
    return false;
  }
  const visits = context.occurrences.visitsOf(decision.source.occurrenceId);
  const next = visits.map((index) => context.record.rooms[index + 1]).find((room) => room?.fields);
  const untaken = visits
    .flatMap((index) => context.record.rooms[index]!.doors)
    .find((door) => door.cageRewards !== undefined);
  const count = observedCageCount(context, decision.source.occurrenceId);
  if (count === undefined || policy?.kind !== 'fields') return false;
  const supported = (['min', 'max'] as const).filter((cageOutcome) => {
    const evaluation = context
      .candidates()
      .evaluate({ kind: 'fieldsCageOutcome', decision, cageOutcome });
    return evaluation.kind === 'fieldsCageOutcome' && evaluation.result.selectedPossible;
  });
  const minimum = policy?.minDoorCageRewards;
  const outcome: 'min' | 'max' | undefined =
    minimum === undefined ? undefined : count === minimum ? 'min' : 'max';
  const cageGroup = context.catalog.rooms.byKey[
    next?.name ?? untaken?.room ?? ''
  ]?.localChildren.find((child) => child.kind === 'boundedRewardSlots' && child.key === 'cages');
  // A minimum equal to the entered room's capacity is also what the maximum yields.
  const ambiguous =
    outcome === 'min' &&
    supported.includes('max') &&
    cageGroup?.kind === 'boundedRewardSlots' &&
    cageGroup.maxActiveSlots === count;
  const ordered = outcome === undefined ? [] : [outcome];
  for (const cageOutcome of ordered) {
    if (!supported.includes(cageOutcome) && !switchUnseenRoll(context, decision, cageOutcome))
      continue;
    const command = cageOutcomeCommand(context, decision, cageOutcome);
    if (!context.applyValid(command)) continue;
    if (ambiguous)
      context.note({
        area: 'fields',
        reason: 'assumption',
        address: decision,
        applied: command,
        record: record(visits[0]!),
      });
    return true;
  }
  context.refuse();
  return false;
}

/** Authors a source's cage roll, initializing its exit decision when it has none. */
function cageOutcomeCommand(
  context: RunImportContext,
  decision: Origin<'exitDecision'>,
  cageOutcome: 'min' | 'max',
): ProjectCommand {
  const topology = context
    .assembly()
    .project.route.biomes.find((biome) => biome.biomeKey === decision.biomeKey)?.topology;
  const existing =
    topology === undefined || topology === null || decision.source.kind !== 'occurrence'
      ? undefined
      : exitDecisionForSource(topology, decision.source);
  return existing === undefined
    ? { kind: 'InitializeExitDecision', decision, edit: { kind: 'fieldsCageOutcome', cageOutcome } }
    : { kind: 'ReplaceFieldsCageOutcome', decision, cageOutcome };
}

function answerFieldsReward(context: RunImportContext, reward: Origin<'localReward'>): boolean {
  const visit = fieldsVisit(context, reward.occurrenceId);
  if (visit === undefined) {
    if (reward.groupKey !== 'cages') return false;
    const recorded = untakenCageRewards(context, reward.occurrenceId);
    return recorded !== undefined
      ? answerUntakenCages(context, reward, recorded)
      : solveUnrecordedCages(context, reward);
  }
  let offers: readonly ResolvedRewardOffer[];
  if (reward.groupKey === 'cages') {
    const placed = `cagesPlaced:${reward.occurrenceId}`;
    if (!context.used.has(placed)) {
      context.used.add(placed);
      if (placeRecordedCages(context, reward, visit.fields)) return true;
    }
    const cage = visit.fields.cages[cageIndexOfSlot(reward.slotKey)];
    const offer = recordedOffer(context.catalog, cage?.reward);
    offers = offer === undefined ? [] : [offer];
  } else if (reward.groupKey === 'optionalRewards') {
    const occurrence = authoredOccurrence(
      context.assembly().project,
      reward.biomeKey,
      reward.occurrenceId,
    );
    if (occurrence === undefined) return false;
    const entries = optionalRewards(
      context,
      visit,
      optionalRewardTypes(context, occurrence.gameName),
    );
    const name = entries[Number(/^optional(\d+)$/.exec(reward.slotKey)?.[1]) - 1]?.reward;
    offers = name === undefined ? [] : locallyValidRewardOffers(context.catalog.rewards, name);
    // No optional reward is natively a boon; one an Artificer replacement drew opens on its recorded screen's god.
    if (offers.length > 1) offers = recordedScreenOffers(context, visit.roomIndex, offers);
  } else return false;
  if (offers.length !== 1) return false;
  for (const offer of offers) {
    const evaluation = context.candidates().evaluate({ kind: 'localReward', reward, value: offer });
    const command: ProjectCommand = { kind: 'ReplaceLocalReward', reward, value: offer };
    if (
      evaluation.kind !== 'localReward' ||
      !evaluation.result.supported ||
      evaluation.result.findings.length > 0 ||
      !context.applyValid(command)
    )
      continue;
    return true;
  }
  context.refuse();
  return false;
}

/** The boon offers whose god gave one of the room's recorded screens no answer has taken. */
function recordedScreenOffers(
  context: RunImportContext,
  roomIndex: number,
  offers: readonly ResolvedRewardOffer[],
): readonly ResolvedRewardOffer[] {
  const givers = new Set(
    context.record.rooms[roomIndex]!.traitScreens.flatMap((screen, position) =>
      context.used.has(`screen:${roomIndex}:${position}`) ? [] : [screen.giver],
    ),
  );
  return offers.filter((offer) => givers.has(offerGod(offer) ?? ''));
}

/** The cage rewards a door never taken rolled, by the offered occurrence it created. */
function untakenCageRewards(context: RunImportContext, occurrenceId: string) {
  const offered = context.occurrences.offeredDoor(occurrenceId);
  if (offered === undefined) return undefined;
  const roomIndex = offered.roomIndex;
  const door = context.record.rooms[roomIndex]?.doors.find(
    (candidate) => candidate.door === offered.door,
  );
  return door?.cageRewards === undefined ? undefined : { roomIndex, rewards: door.cageRewards };
}

function permutations<T>(values: readonly T[]): T[][] {
  if (values.length <= 1) return [[...values]];
  return values.flatMap((value, index) =>
    permutations([...values.slice(0, index), ...values.slice(index + 1)]).map((rest) => [
      value,
      ...rest,
    ]),
  );
}

/** One way to author a door's recorded cages: an engine-legal offer per slot, in slot order. */
type CageValues = readonly { readonly slotKey: string; readonly value: ResolvedRewardOffer }[];

/**
 * Each way to author `types` on `slots` in order: every offer of a slot's
 * type the engine admits once the earlier slots hold theirs.
 */
function expandCageOffers(
  context: RunImportContext,
  reward: Origin<'localReward'>,
  slots: readonly string[],
  types: readonly string[],
  prefix: CageValues = [],
): CageValues[] {
  const slotKey = slots[prefix.length];
  if (slotKey === undefined) return [prefix];
  const target = { ...reward, slotKey };
  const admitted = context.probe(() =>
    prefix.every(({ slotKey: held, value }) =>
      context.apply({ kind: 'ReplaceLocalReward', reward: { ...reward, slotKey: held }, value }),
    )
      ? locallyValidRewardOffers(context.catalog.rewards, types[prefix.length]!).filter((value) => {
          const evaluation = context
            .candidates()
            .evaluate({ kind: 'localReward', reward: target, value });
          return (
            evaluation.kind === 'localReward' &&
            evaluation.result.supported &&
            evaluation.result.findings.length === 0
          );
        })
      : [],
  );
  return admitted.flatMap((value) =>
    expandCageOffers(context, reward, slots, types, [...prefix, { slotKey, value }]),
  );
}

/** Each distinct order of `types`. */
const distinctOrders = (types: readonly string[]) =>
  permutations(types).filter(
    (order, index, all) => all.findIndex((other) => other.join() === order.join()) === index,
  );

/** The offers a choice draws, ignoring their order: another order is the same saved state. */
const drawnOffers = (values: CageValues) =>
  values
    .map(({ value }) => JSON.stringify(value))
    .sort()
    .join();

/** Whether the Fields room a source visit entered holds every cage the record gives it. */
function takenCagesHeld(context: RunImportContext, biomeKey: string, sourceIndex: number): boolean {
  const taken = context.record.rooms[sourceIndex + 1]?.fields;
  if (taken === undefined) return true;
  const state = fieldsState(context, biomeKey, context.occurrences.occurrenceOf(sourceIndex + 1));
  const held = Object.values(state?.cages ?? {}).flatMap((cage) =>
    cage === null ? [] : [JSON.stringify(cage.offer)],
  );
  return taken.cages.every((cage) => {
    const index = held.indexOf(JSON.stringify(recordedOffer(context.catalog, cage.reward)));
    if (index < 0) return false;
    held.splice(index, 1);
    return true;
  });
}

/**
 * An untaken door's cages take the reward types the stores lost for them;
 * the roll order and a boon's god are not saved. The source's doors draw
 * their cages together, so each order with each engine-legal offer is
 * authored with the entered Fields room's recorded cages pinned beside it,
 * and the first the source room's next entry save accepts is kept. Without
 * one the cages stay open.
 */
function answerUntakenCages(
  context: RunImportContext,
  reward: Origin<'localReward'>,
  recorded: NonNullable<ReturnType<typeof untakenCageRewards>>,
): boolean {
  const state = fieldsState(context, reward.biomeKey, reward.occurrenceId);
  if (state === undefined) return false;
  const slots = Object.keys(state.cages).filter(
    (slotKey) => cageIndexOfSlot(slotKey) < recorded.rewards.length,
  );
  if (slots.length !== recorded.rewards.length) return false;
  const sourceIndex = recorded.roomIndex;
  const search = searchRoom(context, {
    roomIndex: sourceIndex,
    candidates: (function* () {
      for (const order of distinctOrders(recorded.rewards))
        yield* expandCageOffers(
          context,
          reward,
          slots,
          slots.map((slotKey) => order[cageIndexOfSlot(slotKey)]!),
        );
    })(),
    author: (values: CageValues) => {
      const commands = values.map(({ slotKey, value }): ProjectCommand => ({
        kind: 'ReplaceLocalReward',
        reward: { ...reward, slotKey },
        value,
      }));
      if (!commands.every((command) => context.apply(command))) return undefined;
      return { commands, drawn: drawnOffers(values) };
    },
    // The entered room's recorded cages, and a reroll redrawing a cage, are authored on the probe as the walk would.
    settles: [context.occurrences.occurrenceOf(sourceIndex + 1)],
    sweep: true,
    fits: () => takenCagesHeld(context, reward.biomeKey, sourceIndex),
  });
  const accepted = search.fits.filter((fit) => fit.accepted);
  const chosen = accepted[0]?.choice;
  if (search.fits.length === 0) context.refuse();
  if (
    chosen === undefined ||
    !context.transaction(() => chosen.commands.every((command) => context.apply(command)))
  )
    return false;
  // Another order of the same offers is the same saved state; another offer is a choice.
  const others = accepted.filter(
    (fit, index) =>
      fit.choice.drawn !== chosen.drawn &&
      accepted.findIndex((first) => first.choice.drawn === fit.choice.drawn) === index,
  );
  if (search.fits.length > 1 || search.capped)
    context.note({
      area: 'fields',
      reason: 'assumption',
      address: reward,
      applied: chosen.commands[0]!,
      ...(others.length > 0 ? { alternatives: others.flatMap((fit) => fit.choice.commands) } : {}),
      record: record(sourceIndex),
    });
  return true;
}

/**
 * The record cage each slot holds. Slots follow the game's draw order, which
 * the record does not keep: a slot whose delivered reward is a recorded cage's
 * holds it, and the rest take the cages left in opening order.
 */
function recordCageOfSlots(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
  fields: RunRecordFields,
): readonly number[] {
  const state = fieldsState(context, biomeKey, occurrenceId);
  const offers = fields.cages.map((cage) =>
    JSON.stringify(recordedOffer(context.catalog, cage.reward)),
  );
  const held = fields.cages.map((_cage, index) => {
    const slotKey = `cage${index + 1}`;
    const occurrence = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId);
    const delivered =
      state === undefined || occurrence === undefined
        ? undefined
        : deliveredCageReward(
            createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
            occurrence,
            slotKey,
          );
    return delivered === null || delivered === undefined
      ? undefined
      : JSON.stringify(delivered.offer);
  });
  const free = new Set(fields.cages.keys());
  const indices: (number | undefined)[] = held.map((offer) => {
    const match = [...free].find((index) => offers[index] === offer);
    if (match !== undefined) free.delete(match);
    return match;
  });
  return indices.map((index) => {
    if (index !== undefined) return index;
    const next = [...free][0]!;
    free.delete(next);
    return next;
  });
}

/** A Fields room's recorded cages and every slot order the plan can draw them in. */
interface RecordedCageOrders {
  readonly offers: readonly ResolvedRewardOffer[];
  /** Each order, as record cage indices by slot, with the state it enters the room with. */
  readonly orders: readonly {
    readonly order: readonly number[];
    readonly state: string | undefined;
  }[];
  /** Places one order on the slots; a slot already holding its cage takes it unchanged. */
  readonly place: (order: readonly number[]) => boolean;
  readonly commands: (order: readonly number[]) => readonly ProjectCommand[];
}

/**
 * `firstWhenUnentered`: when the first order leaves the room unentered, its
 * states cannot be compared yet, so the enumeration stops at it.
 */
function recordedCageOrders(
  context: RunImportContext,
  reward: Origin<'localReward'>,
  fields: RunRecordFields,
  firstWhenUnentered = false,
): RecordedCageOrders | undefined {
  const offers = fields.cages.map((cage) => recordedOffer(context.catalog, cage.reward));
  const state = fieldsState(context, reward.biomeKey, reward.occurrenceId);
  if (
    state === undefined ||
    offers.some((offer) => offer === undefined) ||
    fields.cages.some((_cage, index) => !(`cage${index + 1}` in state.cages))
  )
    return undefined;
  const target = (slot: number) => ({ ...reward, slotKey: `cage${slot + 1}` });
  const placeOne = (slot: number, index: number) =>
    context.apply({ kind: 'ReplaceLocalReward', reward: target(slot), value: offers[index]! }) ||
    sameCage(context, target(slot), offers[index]!);
  const entered = () => stateFingerprint(context, reward, 'roomEntered');
  const orders: { readonly order: readonly number[]; readonly state: string | undefined }[] = [];
  const draw = (slot: number, left: readonly number[], prefix: readonly number[]): void => {
    if (left.length === 0) {
      orders.push({ order: prefix, state: entered() });
      return;
    }
    for (const index of left) {
      if (
        orders.length >= ROOM_SEARCH_LIMIT ||
        (firstWhenUnentered && orders.length === 1 && orders[0]!.state === undefined)
      )
        return;
      const evaluation = context
        .candidates()
        .evaluate({ kind: 'localReward', reward: target(slot), value: offers[index]! });
      if (
        evaluation.kind === 'localReward' &&
        (!evaluation.result.supported || evaluation.result.findings.length > 0)
      )
        continue;
      context.probe(() => {
        if (placeOne(slot, index))
          draw(
            slot + 1,
            left.filter((other) => other !== index),
            [...prefix, index],
          );
      });
    }
  };
  draw(
    0,
    fields.cages.map((_cage, index) => index),
    [],
  );
  return {
    offers: offers as readonly ResolvedRewardOffer[],
    orders,
    place: (order) => order.every((index, slot) => placeOne(slot, index)),
    commands: (order) =>
      order.map((index, slot): ProjectCommand => ({
        kind: 'ReplaceLocalReward',
        reward: target(slot),
        value: offers[index]!,
      })),
  };
}

/** Whether the orders all enter the room with one state, so none leaves a trace a later save could show. */
const ordersAlike = (orders: RecordedCageOrders['orders']) =>
  orders[0]?.state !== undefined && orders.every((other) => other.state === orders[0]!.state);

/**
 * Places a Fields room's recorded cages on its slots: the record keeps
 * opening order, and slots are draw order, drawn when the source prepares the
 * room. The first order the plan can draw is placed; when the orders do not
 * all enter the room with one state, as after a refill, or the room is not
 * entered yet, the order is judged once it is (`judgeRecordedCageOrders`).
 */
function placeRecordedCages(
  context: RunImportContext,
  reward: Origin<'localReward'>,
  fields: RunRecordFields,
): boolean {
  const cages = recordedCageOrders(context, reward, fields, true);
  const first = cages?.orders[0];
  if (cages === undefined || first === undefined) return false;
  if (!context.transaction(() => cages.place(first.order))) return false;
  if (!ordersAlike(cages.orders)) context.used.add(`cageOrderOpen:${reward.occurrenceId}`);
  return true;
}

/**
 * Judges each entered Fields room whose recorded cage orders may enter it
 * with different states: alike orders keep the first, otherwise the order the
 * source's next entry save (the room's own) accepts is placed, other accepted
 * orders reported, and without one the plan stops at the room.
 */
function judgeRecordedCageOrders(
  context: RunImportContext,
  biomeKey: string,
  occurrence: RoomOccurrence,
): void {
  const id = occurrence.occurrenceId;
  if (!context.used.has(`cageOrderOpen:${id}`) || context.used.has(`cageOrderJudged:${id}`)) return;
  const visit = fieldsVisit(context, id);
  const reward = createLocalRewardAddress(
    createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
    id,
    'cages',
    'cage1',
  ) as Origin<'localReward'>;
  if (visit === undefined || stateFingerprint(context, reward, 'roomEntered') === undefined) return;
  context.used.add(`cageOrderJudged:${id}`);
  const cages = recordedCageOrders(context, reward, visit.fields);
  if (cages === undefined || ordersAlike(cages.orders)) return;
  const search = searchRoom(context, {
    roomIndex: Math.max(0, visit.roomIndex - 1),
    candidates: cages.orders.map((entry) => entry.order),
    author: (order) => (cages.place(order) ? order : undefined),
    settles: 'all',
    sweep: true,
    fingerprint: () => stateFingerprint(context, reward, 'roomEntered') ?? '',
  });
  const choice = chooseRoomFit(search.fits);
  const at = record(visit.roomIndex);
  if (choice === undefined || !context.transaction(() => cages.place(choice.chosen.choice))) {
    context.halt({ area: 'fields', code: 'cageOrderUnaccepted', address: reward, record: at });
    return;
  }
  if (choice.equivalents.length > 0 || search.capped)
    context.note({
      area: 'fields',
      reason: 'notInRecord',
      address: reward,
      applied: cages.commands(choice.chosen.choice)[0]!,
      alternatives: choice.equivalents.flatMap((fit) => cages.commands(fit.choice)),
      record: at,
    });
}

/** Whether a cage slot already holds the value, so placing it changes nothing. */
function sameCage(
  context: RunImportContext,
  reward: Origin<'localReward'>,
  value: ResolvedRewardOffer,
): boolean {
  const held = fieldsState(context, reward.biomeKey, reward.occurrenceId)?.cages[reward.slotKey];
  return (
    held !== null && held !== undefined && JSON.stringify(held.offer) === JSON.stringify(value)
  );
}

/** The occurrence's cage slots the plan still asks a reward for. */
function missingCageSlots(context: RunImportContext, occurrenceId: string): readonly string[] {
  return context
    .assembly()
    .evaluation.findings.flatMap((finding) =>
      finding.code === 'rewardMissing' &&
      finding.origin.kind === 'localReward' &&
      finding.origin.occurrenceId === occurrenceId &&
      finding.origin.groupKey === 'cages'
        ? [finding.origin.slotKey]
        : [],
    );
}

/** One way to author an untaken door's cages: an offer per slot, and the source's Artificer replacement. */
interface CageCandidate {
  readonly values: CageValues;
  readonly replacement: string | undefined;
}

/**
 * The candidates of one bracket solution: each replacement type the source's
 * Artificer may take, then each cage order with each offer the engine admits.
 */
function* cageCandidates(
  context: RunImportContext,
  reward: Origin<'localReward'>,
  slots: readonly string[],
  solution: readonly string[],
  artificer: boolean,
): Generator<CageCandidate> {
  const replacements = artificer ? [...new Set(solution)] : [undefined];
  for (const replacement of replacements) {
    const cages = [...solution];
    if (replacement !== undefined) cages.splice(cages.indexOf(replacement), 1);
    for (const order of distinctOrders(cages))
      for (const values of expandCageOffers(context, reward, slots, order))
        yield { values, replacement };
  }
}

/**
 * An untaken door's cages the record cannot attribute, as when a store
 * refilled, take the reward types the stores lost across the source room
 * beyond the plan's other draws. The source room's waiting Artificer
 * replacement is one more of those draws, searched with the cages. Each
 * multiset that bracket explains is authored in each order, a boon with each
 * god the engine admits, with the entered Fields room's questions answered
 * and the walk's sweep run after it (its recorded cages are drawn with the
 * same batch), and fits when that room holds its recorded cages and the
 * source room adds no store difference at the next entry save; the first fit
 * that save accepts is kept, and without one the cages stay open. Other
 * accepted fits are reported, as is any boon's god, which no save shows.
 */
function solveUnrecordedCages(context: RunImportContext, reward: Origin<'localReward'>): boolean {
  const offered = context.occurrences.offeredDoor(reward.occurrenceId);
  const occurrence = authoredOccurrence(
    context.assembly().project,
    reward.biomeKey,
    reward.occurrenceId,
  );
  const group =
    occurrence === undefined
      ? undefined
      : context.catalog.rooms.byKey[occurrence.gameName]?.localChildren.find(
          (child) => child.kind === 'boundedRewardSlots' && child.key === 'cages',
        );
  const solved = `untakenCages:${reward.occurrenceId}`;
  if (
    offered === undefined ||
    context.used.has(solved) ||
    group?.kind !== 'boundedRewardSlots' ||
    group.reward.kind !== 'countedChoice' ||
    group.reward.storeKeys.length !== 1
  )
    return false;
  context.used.add(solved);
  const storeKey = group.reward.storeKeys[0]!;
  const sourceIndex = offered.roomIndex;
  // A provisional fill shows how many cages the door holds.
  const measured = context.probe(() => {
    const slots: string[] = [];
    for (let slotKey: string | undefined = reward.slotKey; slotKey !== undefined;) {
      if (!fillUnrecordedCage(context, { ...reward, slotKey })) return undefined;
      const value = fieldsState(context, reward.biomeKey, reward.occurrenceId)?.cages[slotKey];
      if (value === null || value === undefined) return undefined;
      slots.push(slotKey);
      slotKey = missingCageSlots(context, reward.occurrenceId)[0];
    }
    return slots;
  });
  // The source's Artificer is released to the walk whatever the search finds.
  const artificer =
    storeKey === context.catalog.rewards.artificerRedraw.storeKey &&
    fieldsConversionWaits(context, sourceIndex);
  if (artificer) context.used.add(`fieldsConversionReleased:${sourceIndex}`);
  if (measured === undefined) return false;
  // The entered room's cages and the doors' rewards the store declares are the window's known draws.
  const declared = new Set(
    context.catalog.rewards.stores.byKey[storeKey]?.entries.map((entry) => entry.rewardType),
  );
  const known = [
    ...(context.record.rooms[sourceIndex + 1]?.fields?.cages ?? []).map((cage) => cage.reward.type),
    ...context.record.rooms[sourceIndex]!.doors.flatMap((door) =>
      door.reward !== undefined && declared.has(door.reward.type) ? [door.reward.type] : [],
    ),
  ];
  const solutions = savedBracketDraws(
    context,
    sourceIndex,
    storeKey,
    known,
    measured.length + (artificer ? 1 : 0),
  );
  const slots = [...measured].sort((left, right) => cageIndexOfSlot(left) - cageIndexOfSlot(right));
  const search = searchRoom(context, {
    roomIndex: sourceIndex,
    candidates: (function* () {
      for (const solution of solutions)
        if (solution.every((draw) => draw.storeKey === storeKey))
          yield* cageCandidates(
            context,
            reward,
            slots,
            solution.map((draw) => draw.rewardType),
            artificer,
          );
    })(),
    author: ({ values, replacement }) => {
      const commands = values.map(({ slotKey, value }): ProjectCommand => ({
        kind: 'ReplaceLocalReward',
        reward: { ...reward, slotKey },
        value,
      }));
      if (
        !commands.every((command) => context.apply(command)) ||
        (replacement !== undefined &&
          !convertFieldsPickups(context, sourceIndex, {
            kinds: ['artificer'],
            replacement: { rewardType: replacement, assumed: false },
          }))
      )
        return undefined;
      const boons = values.filter(({ value }) => offerGod(value) !== undefined).length;
      return { commands, boons, replacement, drawn: drawnOffers(values) };
    },
    settles: [context.occurrences.occurrenceOf(sourceIndex + 1)],
    sweep: true,
    fits: () => {
      const acceptance = context.acceptance(sourceIndex);
      // A next save the candidate never reaches refuses it; one the record lacks judges nothing.
      return (
        takenCagesHeld(context, reward.biomeKey, sourceIndex) &&
        (acceptance.verdict === 'unchecked'
          ? acceptance.reason !== 'unreached'
          : acceptance.introduced.every((difference) => difference.area !== 'stores'))
      );
    },
  });
  const choice = chooseRoomFit(search.fits);
  if (choice === undefined) return false;
  const chosen = choice.chosen.choice;
  // Another order of the same draws is the same saved state; another multiset is a choice.
  const others = search.fits.filter(
    (fit, index, all) =>
      fit.accepted &&
      (fit.choice.drawn !== chosen.drawn || fit.choice.replacement !== chosen.replacement) &&
      all.findIndex(
        (first) =>
          first.choice.drawn === fit.choice.drawn &&
          first.choice.replacement === fit.choice.replacement,
      ) === index,
  );
  if (
    !context.transaction(
      () =>
        chosen.commands.every((command) => context.apply(command)) &&
        (chosen.replacement === undefined ||
          convertFieldsPickups(context, sourceIndex, {
            kinds: ['artificer'],
            replacement: {
              rewardType: chosen.replacement,
              assumed: others.some((fit) => fit.choice.replacement !== chosen.replacement),
            },
          })),
    )
  )
    return false;
  if (chosen.replacement !== undefined) context.used.add(`conversion:${sourceIndex}`);
  if (others.length > 0 || chosen.boons > 0 || search.capped)
    context.note({
      area: 'fields',
      reason: 'assumption',
      address: reward,
      applied: chosen.commands[0]!,
      ...(others.length > 0 ? { alternatives: others.flatMap((fit) => fit.choice.commands) } : {}),
      record: record(sourceIndex),
    });
  return true;
}

/**
 * A provisional fill of a cage the save never shows, which only measures how
 * many cages a door holds: the first eligible reward, preferring types the
 * record's later rooms of the biome do not need.
 */
function fillUnrecordedCage(context: RunImportContext, reward: Origin<'localReward'>): boolean {
  const occurrence = authoredOccurrence(
    context.assembly().project,
    reward.biomeKey,
    reward.occurrenceId,
  );
  const sourceIndex = context.occurrences.roomIndexOfOccurrence(reward.occurrenceId);
  const group =
    occurrence === undefined
      ? undefined
      : context.catalog.rooms.byKey[occurrence.gameName]?.localChildren.find(
          (child) => child.kind === 'boundedRewardSlots' && child.key === 'cages',
        );
  if (
    sourceIndex === undefined ||
    group?.kind !== 'boundedRewardSlots' ||
    group.reward.kind !== 'countedChoice'
  )
    return false;
  const needed = new Set<string>();
  context.record.rooms.forEach((room, index) => {
    if (index <= sourceIndex || context.occurrences.biomeOfRoom[index] !== reward.biomeKey) return;
    for (const cage of room.fields?.cages ?? []) needed.add(cage.reward.type);
    if (room.reward?.type !== undefined) needed.add(room.reward.type);
    for (const door of room.doors) if (door.reward !== undefined) needed.add(door.reward.type);
  });
  const stores = context.catalog.rewards.stores;
  const types = [
    ...new Set(
      group.reward.storeKeys.flatMap(
        (key) => stores.byKey[key]?.entries.map((entry) => entry.rewardType) ?? [],
      ),
    ),
  ];
  const ordered = [
    ...types.filter((type) => !needed.has(type)),
    ...types.filter((type) => needed.has(type)),
  ];
  for (const type of ordered)
    for (const value of locallyValidRewardOffers(context.catalog.rewards, type)) {
      const evaluation = context.candidates().evaluate({ kind: 'localReward', reward, value });
      if (
        evaluation.kind !== 'localReward' ||
        !evaluation.result.supported ||
        evaluation.result.findings.length > 0
      )
        continue;
      const command: ProjectCommand = { kind: 'ReplaceLocalReward', reward, value };
      if (context.applyValid(command)) return true;
    }
  return false;
}

/**
 * Picks up each optional reward the record collected, once its slot holds a
 * reward: one picked up after combat, or one only the room's uses show.
 */
function collectOptionalRewards(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
): void {
  const state = fieldsState(context, biomeKey, occurrenceId);
  const visit = state === undefined ? undefined : fieldsVisit(context, occurrenceId);
  if (state === undefined || visit === undefined) return;
  const gameName = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId)!.gameName;
  const entries = optionalRewards(context, visit, optionalRewardTypes(context, gameName));
  for (const [index, entry] of entries.entries()) {
    const slotKey = `optional${index + 1}`;
    const used = `fieldsOptionalPickup:${occurrenceId}:${slotKey}`;
    if (
      entry.collected !== true ||
      context.used.has(used) ||
      state.optionalRewards[slotKey] == null
    )
      continue;
    context.used.add(used);
    if (
      !insertRoomAction(context, biomeKey, occurrenceId, {
        kind: 'interactLocalReward',
        groupKey: 'optionalRewards',
        slotKey,
      })
    )
      context.note({
        area: 'fields',
        reason: 'refused',
        address: createLocalRewardAddress(
          createBiomeAddress(context.assembly().project.route.routeKey, biomeKey),
          occurrenceId as OccurrenceId,
          'optionalRewards',
          slotKey,
        ),
        record: record(visit.roomIndex),
      });
  }
}

/**
 * Whether a Fields room's recorded Artificer waits for an untaken door's cage
 * solve: its replacement is one more draw of the window that solve reads,
 * from the same store, when a door the record gives no cages for leads to a
 * room with cages and the next entry save bounds the window.
 */
function fieldsConversionWaits(context: RunImportContext, roomIndex: number): boolean {
  const room = context.record.rooms[roomIndex];
  const next = context.record.rooms[roomIndex + 1];
  if (
    room?.fields === undefined ||
    !recordedConversions(context, roomIndex).includes('artificer') ||
    context.used.has(`conversion:${roomIndex}`) ||
    context.used.has(`fieldsConversionReleased:${roomIndex}`) ||
    recordedEntryStates(context.record)[roomIndex + 1] === undefined
  )
    return false;
  const caged = room.doors.filter(
    (door) =>
      door.cageRewards === undefined &&
      context.catalog.rooms.byKey[door.room]?.localChildren.some(
        (child) => child.kind === 'boundedRewardSlots' && child.key === 'cages',
      ),
  );
  // The entered door's cages are the next room's recorded ones.
  const entered = next?.fields !== undefined && caged.some((door) => door.room === next.name);
  return caged.length > (entered ? 1 : 0);
}

/**
 * Applies a Fields room's recorded conversions to its pickups the room's uses
 * do not show: cages in slot order, then optional rewards, those the record
 * saw leave the room first. Artificer takes `replacement` when a search pinned one.
 * False, changing nothing, until every cage and optional reward holds a
 * reached pickup, or when a pinned replacement does not place.
 */
function convertFieldsPickups(
  context: RunImportContext,
  roomIndex: number,
  {
    kinds = recordedConversions(context, roomIndex),
    replacement,
  }: {
    readonly kinds?: readonly ConversionKind[];
    readonly replacement?: ConversionReplacement;
  } = {},
): boolean {
  const room = context.record.rooms[roomIndex]!;
  const biomeKey = context.occurrences.biomeOfRoom[roomIndex]!;
  const project = context.assembly().project;
  const occurrence = authoredOccurrence(
    project,
    biomeKey,
    context.occurrences.occurrenceOf(roomIndex),
  );
  const visit =
    occurrence === undefined ? undefined : fieldsVisit(context, occurrence.occurrenceId);
  if (occurrence?.state.kind !== 'fieldsCombat' || visit === undefined) return false;
  const state = occurrence.state;
  const biome = createBiomeAddress(project.route.routeKey, biomeKey);
  const optional = optionalRewards(
    context,
    visit,
    optionalRewardTypes(context, occurrence.gameName),
  );
  const slots = (group: Readonly<Record<string, unknown>>, prefix: string) =>
    Object.keys(group).sort(
      (left, right) => Number(left.slice(prefix.length)) - Number(right.slice(prefix.length)),
    );
  const pickups = [
    ...slots(state.cages, 'cage').map((slotKey) => ({
      groupKey: 'cages',
      slotKey,
      reward: deliveredCageReward(biome, occurrence, slotKey),
      gone: false,
    })),
    ...slots(state.optionalRewards, 'optional').map((slotKey) => ({
      groupKey: 'optionalRewards',
      slotKey,
      reward: state.optionalRewards[slotKey],
      gone: optional[Number(slotKey.slice('optional'.length)) - 1]?.collected === true,
    })),
  ].flatMap(({ groupKey, slotKey, reward, gone }) => {
    const role =
      reward === null || reward === undefined
        ? undefined
        : Object.keys(reward.dispositionByAcquisitionRole)[0];
    return reward === null || reward === undefined || role === undefined
      ? []
      : [
          {
            reward,
            gone,
            groupKey,
            acquisition: createAcquisitionRoleAddress(
              createLocalRewardAddress(biome, occurrence.occurrenceId, groupKey, slotKey),
              role,
            ),
          },
        ];
  });
  const reached = ({ acquisition }: (typeof pickups)[number]) =>
    context.candidates().evaluate({ kind: 'acquisitionConversion', acquisition }).kind ===
    'acquisitionConversion';
  // An optional reward left in the room is never reached; every other pickup is waited for.
  if (
    pickups.length !== room.fields!.cages.length + optional.length ||
    pickups.some((pickup) => (pickup.gone || pickup.groupKey === 'cages') && !reached(pickup))
  )
    return false;
  // A use names each collected pickup; the ones left over may have been converted.
  const uses = { ...room.uses };
  const uncollected = pickups
    .filter((pickup) => {
      const name = pickupUseName(
        context.catalog.rewards,
        pickup.reward.offer,
        pickup.acquisition.acquisitionRole,
      );
      if (name === undefined || (uses[name] ?? 0) === 0) return true;
      uses[name] = uses[name]! - 1;
      return false;
    })
    .filter(reached)
    .sort((left, right) => Number(right.gone) - Number(left.gone));
  // The search pins one replacement: only the first Artificer takes it.
  let unpinned = replacement;
  for (const kind of recordedConversions(context, roomIndex)) {
    const target = uncollected.find(({ acquisition }) => {
      const evaluation = context
        .candidates()
        .evaluate({ kind: 'acquisitionConversion', acquisition });
      return (
        evaluation.kind === 'acquisitionConversion' &&
        (kind === 'artificer'
          ? evaluation.result.artificerSupported
          : evaluation.result.timePieceSupported)
      );
    });
    const pinned = kind === 'artificer' ? unpinned : undefined;
    if (kind === 'artificer') unpinned = undefined;
    if (target === undefined) {
      if (pinned !== undefined) return false;
      if (kinds.includes(kind))
        context.note({
          area: 'conversion',
          reason: 'refused',
          address: createOccurrenceAddress(biome, occurrence.occurrenceId as OccurrenceId),
          record: record(roomIndex),
        });
      continue;
    }
    uncollected.splice(uncollected.indexOf(target), 1);
    if (!kinds.includes(kind)) continue;
    if (
      !convertAcquisition(
        context,
        target.acquisition,
        kind,
        target.reward.offer.rewardType,
        roomIndex,
        pinned,
      ) &&
      pinned !== undefined
    )
      return false;
  }
  return true;
}

/**
 * A Fields room's recorded conversions act on its pickups once the room is
 * entered and its rewards placed; an Artificer an untaken door's cage solve
 * searches waits for it.
 */
export function importFieldsConversions(context: RunImportContext): void {
  for (const roomIndex of context.record.rooms.keys()) {
    const used = `conversion:${roomIndex}`;
    if (
      context.record.rooms[roomIndex]!.fields === undefined ||
      recordedConversions(context, roomIndex).length === 0 ||
      context.used.has(used) ||
      fieldsConversionWaits(context, roomIndex) ||
      !context.pending(context.occurrences.occurrenceOf(roomIndex))
    )
      continue;
    if (convertFieldsPickups(context, roomIndex)) context.used.add(used);
  }
}

/**
 * Fields optional rewards: their count and, for each, its point when the save
 * still listed it. Authored once the room is entered.
 */
export function importFieldsRooms(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      if (occurrence.state.kind === 'fieldsCombat')
        judgeRecordedCageOrders(context, biome.biomeKey, occurrence);
      collectOptionalRewards(context, biome.biomeKey, occurrence.occurrenceId);
      const used = `fieldsCount:${occurrence.occurrenceId}`;
      if (
        occurrence.state.kind !== 'fieldsCombat' ||
        context.used.has(used) ||
        !context.pending(occurrence.occurrenceId)
      )
        continue;
      const visit = fieldsVisit(context, occurrence.occurrenceId);
      if (visit === undefined) continue;
      context.used.add(used);
      const address = createOccurrenceAddress(
        createBiomeAddress(project.route.routeKey, biome.biomeKey),
        occurrence.occurrenceId,
      );
      const count = optionalRewards(
        context,
        visit,
        optionalRewardTypes(context, occurrence.gameName),
      ).length;
      if (
        count !== occurrence.state.optionalRewardCount &&
        !context.applyValid({
          kind: 'ReplaceFieldsOptionalRewardCount',
          occurrence: address,
          optionalRewardCount: count,
        })
      )
        context.note({
          area: 'fields',
          reason: 'refused',
          address: createRoomFeatureAddress(address, { kind: 'fieldsOptionalRewardCount' }),
          record: record(visit.roomIndex),
        });
      // Cages complete in opening order, which the slots' draw order need not follow.
      const slotsOfCages = recordCageOfSlots(
        context,
        biome.biomeKey,
        occurrence.occurrenceId,
        visit.fields,
      );
      if (
        visit.fields.cageOrder === 'opening' &&
        slotsOfCages.some((cage, slot) => cage !== slot) &&
        !moveCagesInto(
          context,
          biome.biomeKey,
          occurrence.occurrenceId,
          visit.fields.cages.map(
            (_cage, cage) => `Cage${String(slotsOfCages.indexOf(cage) + 1).padStart(2, '0')}`,
          ),
        )
      )
        context.note({
          area: 'fields',
          reason: 'refused',
          address,
          record: record(visit.roomIndex),
        });
      // Without every cage's opening time the cages' order is the default.
      if (visit.fields.cageOrder === 'unknown' && visit.fields.cages.length > 1)
        context.note({
          area: 'fields',
          reason: 'notInRecord',
          address,
          record: record(visit.roomIndex),
        });
    }
}

/**
 * Moves the room's cage rows into `phaseKeys` order, as one edit: each cage row
 * begins its fight, so the rows' order is the cages' order.
 */
function moveCagesInto(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
  phaseKeys: readonly string[],
): boolean {
  const cages = new Set(phaseKeys);
  return context.transaction(() => {
    for (let slot = 0; slot < phaseKeys.length - 1; slot += 1) {
      const order = authoredOccurrence(context.assembly().project, biomeKey, occurrenceId)!
        .roomActions.order;
      const positions = order.flatMap((reference, index) =>
        reference.kind === 'completeFieldsCage' && cages.has(reference.phaseKey)
          ? [{ index, phaseKey: reference.phaseKey }]
          : [],
      );
      const target = positions[slot];
      const source = positions.find((position) => position.phaseKey === phaseKeys[slot]);
      if (target === undefined || source === undefined) return false;
      if (source.index === target.index) continue;
      if (
        !context.apply({
          kind: 'MoveRoomAction',
          action: roomActionAddress(context, biomeKey, occurrenceId, order[source.index]!),
          toIndex: target.index,
        })
      )
        return false;
    }
    return true;
  });
}

/**
 * A Fields point from the record: a cage's point by its spawn group's
 * representative or by elimination, an optional reward's listed point. An
 * optional reward collected in combat has no saved point: it is assumed where
 * the plan stored it. Nemesis's point is never saved.
 */
function recordedSpatialPoint(
  context: RunImportContext,
  spatial: FieldsSpatialAddress,
): { readonly pointId: number; readonly assumed?: never } | { readonly assumed: true } | undefined {
  const visit = fieldsVisit(context, spatial.occurrenceId);
  const occurrence = authoredOccurrence(
    context.assembly().project,
    spatial.biomeKey,
    spatial.occurrenceId,
  );
  const declaration =
    occurrence === undefined
      ? undefined
      : context.catalog.rooms.byKey[occurrence.gameName]?.fieldsSpatial;
  if (visit === undefined || declaration === undefined) return undefined;
  const target = spatial.target;
  if (target.kind === 'cage') {
    const pointOf = (cageIndex: number) => {
      const ids = new Set(visit.fields.cages[cageIndex]?.spawnPointIds ?? []);
      return declaration.cageSpawnRepresentatives.find((entry) => ids.has(entry.spawnPointId))
        ?.cagePointId;
    };
    const index = recordCageOfSlots(context, spatial.biomeKey, spatial.occurrenceId, visit.fields)[
      cageIndexOfSlot(target.slotKey)
    ]!;
    const pointId = pointOf(index);
    if (pointId !== undefined) return { pointId };
    // The one cage point no other cage's spawn group names.
    const named = new Set(
      visit.fields.cages.flatMap((_cage, other) => {
        const point = other === index ? undefined : pointOf(other);
        return point === undefined ? [] : [point];
      }),
    );
    const unmatched = visit.fields.cages.filter((_cage, other) => pointOf(other) === undefined);
    const left = declaration.cagePointIds.filter(
      (point) =>
        !named.has(point) &&
        !declaration.cageSpawnRepresentatives.some((entry) => entry.cagePointId === point),
    );
    return unmatched.length === 1 && left.length === 1 ? { pointId: left[0]! } : undefined;
  }
  if (target.kind !== 'optional') return undefined;
  const entries = optionalRewards(
    context,
    visit,
    optionalRewardTypes(context, occurrence!.gameName),
  );
  const entry = entries[Number(/^optional(\d+)$/.exec(target.slotKey)?.[1]) - 1];
  if (entry === undefined) return undefined;
  return entry.point === undefined ? { assumed: true } : { pointId: entry.point };
}

/** The Fields occurrence a phase belongs to, for the encounter importer. */
export function recordedCageEncounter(
  context: RunImportContext,
  occurrenceId: OccurrenceId | string,
  phaseKey: string,
) {
  const visit = fieldsVisit(context, occurrenceId);
  const cage =
    visit === undefined
      ? undefined
      : visit.fields.cages[
          recordCageOfSlots(
            context,
            context.occurrences.biomeOfRoom[visit.roomIndex]!,
            occurrenceId,
            visit.fields,
          )[cageIndexOfPhase(phaseKey)]!
        ];
  return visit === undefined || cage === undefined
    ? undefined
    : { encounter: cage.encounter, roomIndex: visit.roomIndex };
}
