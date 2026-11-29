import {
  createBiomeAddress,
  createExitDecisionAddress,
  createOccurrenceAddress,
  createRoomFeatureAddress,
  createFieldsSpatialAddress,
  type FieldsCombatState,
  type FieldsSpatialAddress,
  type FieldsSpatialTarget,
  type OccurrenceId,
  type ProjectCommand,
  type SemanticAddress,
  exitDecisionForSource,
  normalDecisionProgressionForLayout,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import {
  locallyValidRewardOffers,
  offerGod,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import {
  roomLayoutAuthoringForProjectEvaluationAssembly,
  type SemanticFinding,
} from '@run-planner/engine/simulation';
import type { RunRecordFields, RunRecordRoom } from './run-record/model';
import type { RunImportContext } from './import';
import { authoredOccurrence, deliveredCageReward } from './occurrences';
import { recordedOffer } from './vocabulary';
import { challengeSwitchPickups } from './room-uses';
import { savedLosses } from './store-brackets';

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
    const room = context.wholeRecord.rooms[roomIndex]!;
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

/** An entered Fields room's recorded cage rewards, as engine offers; undefined unless every one maps. */
export function recordedCageOffers(
  context: RunImportContext,
  occurrenceId: string,
): readonly ResolvedRewardOffer[] | undefined {
  const visit = fieldsVisit(context, occurrenceId);
  const offers = visit?.fields.cages.map((cage) => recordedOffer(context.catalog, cage.reward));
  return offers === undefined || offers.some((offer) => offer === undefined)
    ? undefined
    : (offers as readonly ResolvedRewardOffer[]);
}

/**
 * The cage phases of an entered Fields room in the order the record opened
 * them, once every slot holds its reward; undefined without every cage's
 * opening time. Record cages are listed in opening order, and each completes
 * the phase of the slot holding its reward.
 */
export function recordedCageOpening(
  context: RunImportContext,
  biomeKey: string,
  occurrenceId: string,
): readonly string[] | undefined {
  const visit = fieldsVisit(context, occurrenceId);
  if (visit === undefined || visit.fields.cageOrder !== 'opening') return undefined;
  const slotsOfCages = recordCageOfSlots(context, biomeKey, occurrenceId, visit.fields);
  return visit.fields.cages.map(
    (_cage, cage) => `Cage${String(slotsOfCages.indexOf(cage) + 1).padStart(2, '0')}`,
  );
}

/**
 * The record's optional rewards: those still listed with their point, then
 * those collected before listing, which no save lists.
 */
function optionalRewards(
  context: RunImportContext,
  visit: NonNullable<ReturnType<typeof fieldsVisit>>,
  gameName: string,
): readonly { readonly reward: string; readonly point?: number; readonly collected?: boolean }[] {
  const listed = visit.fields.optionalRewards.map((entry) => ({
    reward: entry.reward,
    point: entry.point,
    ...(entry.collected === undefined ? {} : { collected: entry.collected }),
  }));
  const unlisted = (counts: ReadonlyMap<string, number>) =>
    [...counts].flatMap(([reward, count]) =>
      Array.from({ length: Math.max(0, count) }, () => ({ reward, collected: true })),
    );
  const drawn = optionalStoreDraws(context, visit, gameName);
  if (drawn !== undefined) return [...listed, ...unlisted(drawn)];
  const cages = new Map<string, number>();
  for (const cage of visit.fields.cages) {
    const name = cage.reward.lootName ?? cage.reward.type;
    cages.set(name, (cages.get(name) ?? 0) + 1);
  }
  const collectedListed = new Map<string, number>();
  for (const entry of visit.fields.optionalRewards)
    if (entry.collected === true)
      collectedListed.set(entry.reward, (collectedListed.get(entry.reward) ?? 0) + 1);
  // Without the store's draws, a use no cage, listed optional or used switch explains is an optional collected in combat.
  const rewardTypes = optionalRewardTypes(context, gameName);
  const switched = challengeSwitchPickups(context.catalog, visit.room);
  const extra = new Map<string, number>();
  for (const [name, count] of Object.entries(visit.room.uses))
    if (rewardTypes.has(name))
      extra.set(
        name,
        count -
          (cages.get(name) ?? 0) -
          (collectedListed.get(name) ?? 0) -
          (switched.get(name) ?? 0),
      );
  return [...listed, ...unlisted(extra)];
}

/**
 * The room's optional rewards no save lists, by reward type: what its optional
 * stores lost from its entry save to the next beyond the listed ones. A use the
 * draws leave over, such as Nemesis's free item, is no optional reward.
 * Undefined when the saves do not bound the draws (a refill, a missing save)
 * or disagree with the listed ones; the room's uses then count them.
 */
function optionalStoreDraws(
  context: RunImportContext,
  visit: NonNullable<ReturnType<typeof fieldsVisit>>,
  gameName: string,
): ReadonlyMap<string, number> | undefined {
  const storeKeys = context.catalog.rooms.byKey[gameName]?.fieldsOptionalRewards?.reward.storeKeys;
  if (storeKeys === undefined || storeKeys.length === 0) return undefined;
  const losses = savedLosses(context, [visit.roomIndex]);
  const drawn = new Map<string, number>();
  for (const storeKey of storeKeys) {
    const lost = losses.get(storeKey);
    if (lost === undefined) return undefined;
    for (const [name, count] of Object.entries(lost))
      if (count > 0) drawn.set(name, (drawn.get(name) ?? 0) + count);
  }
  for (const entry of visit.fields.optionalRewards) {
    const left = (drawn.get(entry.reward) ?? 0) - 1;
    if (left < 0) return undefined;
    drawn.set(entry.reward, left);
  }
  // The room's uses order the unlisted ones, as when they count them.
  const order = Object.keys(visit.room.uses);
  return new Map(
    [...drawn].filter(([, count]) => count > 0).sort(([a], [b]) => rank(order, a) - rank(order, b)),
  );
}

const rank = (order: readonly string[], name: string) => {
  const index = order.indexOf(name);
  return index < 0 ? order.length : index;
};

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
      const optionalCount = optionalRewards(context, visit, occurrence.gameName).length;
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
  const next = visits
    .map((index) => context.wholeRecord.rooms[index + 1])
    .find((room) => room?.fields);
  const untaken = visits
    .flatMap((index) => context.wholeRecord.rooms[index]!.doors)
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
  const { room, exit } = context.roomOf(index);
  const before = room.entry?.fieldsMaxDoorsRolled;
  const after = exit?.entry?.fieldsMaxDoorsRolled;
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
    .map((index) => context.wholeRecord.rooms[index + 1])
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
  const next = visits
    .map((index) => context.wholeRecord.rooms[index + 1])
    .find((room) => room?.fields);
  const untaken = visits
    .flatMap((index) => context.wholeRecord.rooms[index]!.doors)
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
  // An untaken door's cages are the room search's branches over the engine's domain.
  if (visit === undefined) return false;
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
    const entries = optionalRewards(context, visit, occurrence.gameName);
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
    context
      .roomOf(roomIndex)
      .room.traitScreens.flatMap((screen, position) =>
        context.used.has(`screen:${roomIndex}:${position}`) ? [] : [screen.giver],
      ),
  );
  return offers.filter((offer) => givers.has(offerGod(offer) ?? ''));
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

/**
 * Places a Fields room's recorded cages on its slots: the record keeps
 * opening order, and slots are draw order, drawn when the source prepares the
 * room. Outside the room search, which branches on each recorded cage, the
 * first order the plan can draw is placed.
 */
function placeRecordedCages(
  context: RunImportContext,
  reward: Origin<'localReward'>,
  fields: RunRecordFields,
): boolean {
  const offers = fields.cages.map((cage) => recordedOffer(context.catalog, cage.reward));
  const state = fieldsState(context, reward.biomeKey, reward.occurrenceId);
  if (
    state === undefined ||
    offers.some((offer) => offer === undefined) ||
    fields.cages.some((_cage, index) => !(`cage${index + 1}` in state.cages))
  )
    return false;
  const target = (slot: number) => ({ ...reward, slotKey: `cage${slot + 1}` });
  const placeOne = (slot: number, index: number) =>
    context.apply({ kind: 'ReplaceLocalReward', reward: target(slot), value: offers[index]! }) ||
    sameCage(context, target(slot), offers[index]!);
  const first = (slot: number, left: readonly number[]): readonly number[] | undefined => {
    if (left.length === 0) return [];
    for (const index of left) {
      const evaluation = context
        .candidates()
        .evaluate({ kind: 'localReward', reward: target(slot), value: offers[index]! });
      if (
        evaluation.kind === 'localReward' &&
        (!evaluation.result.supported || evaluation.result.findings.length > 0)
      )
        continue;
      const rest = context.probe(() =>
        placeOne(slot, index)
          ? first(
              slot + 1,
              left.filter((other) => other !== index),
            )
          : undefined,
      );
      if (rest !== undefined) return [index, ...rest];
    }
    return undefined;
  };
  const order = first(
    0,
    fields.cages.map((_cage, index) => index),
  );
  return (
    order !== undefined &&
    context.transaction(() => order.every((index, slot) => placeOne(slot, index)))
  );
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

/**
 * Fields optional rewards: their count and, for each, its point when the save
 * still listed it. Authored once the room is entered. The cages open in the
 * record's order through the room search (`recordedCageOpening`).
 */
export function importFieldsRooms(context: RunImportContext): void {
  const project = context.assembly().project;
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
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
      const count = optionalRewards(context, visit, occurrence.gameName).length;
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
  const entries = optionalRewards(context, visit, occurrence!.gameName);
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
