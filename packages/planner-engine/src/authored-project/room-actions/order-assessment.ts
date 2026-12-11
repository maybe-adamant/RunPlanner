import type { RoomActionReference, RoomOccurrence } from '../model';
import { CHALLENGE_SWITCH_ACTION } from '../acquisition/challenge-switch';
import type { RoomActionContribution, RoomActionDependency, RoomActionDomain } from './domain';
import {
  roomActionOpeningPoint,
  roomEventPlaces,
  roomEventPointPasses,
  roomEventPointKey,
  roomEventPointResolves,
  type RoomEventGraph,
  type RoomEventPoint,
} from './event-graph';
import { roomActionKey } from './state';

function frozen<T>(value: T): T {
  return Object.freeze(value);
}

/**
 * Why a row cannot stand where it is placed, in its bounds: it stands before
 * its spawn or enabler can happen (a required action ordered after it must
 * come first, or the point never happens in this room), or past its deadline
 * (an action ordered before it opens at or after that point).
 */
export type RoomActionBoundBlocker =
  | {
      readonly kind: 'beforeSpawn' | 'beforeEnabler';
      readonly reference: RoomActionReference;
      readonly detail: string;
      /** The row's spawn or enabler it stands before. */
      readonly point: RoomEventPoint;
      /** A required action ordered after the row whose deadline passes before the point. */
      readonly requiredAction?: RoomActionReference;
      /** The point never happens in this room. */
      readonly unavailable?: true;
      /** The required action opens a gate the row waits behind and is not placed yet. */
      readonly unplacedGate?: true;
    }
  | {
      readonly kind: 'pastDeadline';
      readonly reference: RoomActionReference;
      readonly detail: string;
      /** The row's deadline, which the walk passes before it reaches the row. */
      readonly deadline: RoomEventPoint;
      /**
       * The nearest action ordered before the row whose opening passes it; for
       * the doors opening, the last required action they wait on, absent where
       * they wait on none.
       */
      readonly precedingAction?: RoomActionReference;
    };

/** A placement's blockers: the prefix's dependency and bound issues. */
export type RoomActionPlacementBlocker =
  | {
      readonly kind: 'dependency';
      readonly reference: RoomActionReference;
      readonly detail: string;
      readonly dependency: RoomActionDependency;
    }
  | RoomActionBoundBlocker;

export type RoomActionOrderIssue =
  | { readonly kind: 'stale'; readonly reference: RoomActionReference }
  | { readonly kind: 'unrankedRequired'; readonly reference: RoomActionReference }
  | RoomActionPlacementBlocker;

/** Whether a placement waits behind a gate whose required action is not placed yet. */
export function waitsOnUnplacedGate(blockers: readonly RoomActionPlacementBlocker[]): boolean {
  return blockers.some((blocker) => 'unplacedGate' in blocker && blocker.unplacedGate === true);
}

/** Whether an order issue blocks a placement: every issue but a stale or unranked row. */
export function isPlacementBlocker(
  issue: RoomActionOrderIssue,
): issue is RoomActionPlacementBlocker {
  return issue.kind !== 'stale' && issue.kind !== 'unrankedRequired';
}

/** The structural facts one occurrence's action order is judged against. */
export interface RoomActionOrderContext {
  readonly active: ReadonlyMap<string, RoomActionContribution>;
  readonly eventGraph: RoomEventGraph;
  /** An action nothing may follow (a left switch press: leaving ends the room). */
  readonly terminalActionKey?: string;
  /** Where a point stands in the room's graph. */
  readonly place: (point: RoomEventPoint) => number;
  /** Active required action keys. */
  readonly requiredKeys: readonly string[];
}

export function roomActionOrderContext(options: {
  readonly contributions: readonly RoomActionContribution[];
  readonly eventGraph: RoomEventGraph;
  readonly terminalActionKey?: string;
}): RoomActionOrderContext {
  const active = new Map(
    options.contributions.map((entry) => [roomActionKey(entry.reference), entry] as const),
  );
  const required = [...active].filter(([, entry]) => entry.participation === 'required');
  const place = roomEventPlaces(options.eventGraph);
  return frozen({
    active,
    eventGraph: options.eventGraph,
    ...(options.terminalActionKey === undefined
      ? {}
      : { terminalActionKey: options.terminalActionKey }),
    place,
    requiredKeys: frozen(required.map(([key]) => key)),
  });
}

/** Action keys by reference identity; a key is a pure function of its frozen reference. */
const actionKeys = new WeakMap<RoomActionReference, string>();

function keyOf(reference: RoomActionReference): string {
  let key = actionKeys.get(reference);
  if (key === undefined) {
    key = roomActionKey(reference);
    actionKeys.set(reference, key);
  }
  return key;
}

/** The left switch press ends its room's actions; no other action is terminal. */
export function terminalRoomActionKey(
  occurrence: Pick<RoomOccurrence, 'challengeSwitch'>,
): string | undefined {
  return occurrence.challengeSwitch?.outcome === 'left'
    ? roomActionKey(CHALLENGE_SWITCH_ACTION)
    : undefined;
}

/**
 * The Keepsake Rack is not a required room object: it stands wherever it is
 * placed, so no bound of its own or of another row is judged against it.
 */
function standsAnywhere(entry: RoomActionContribution): boolean {
  return entry.reference.kind === 'interactKeepsakeRack';
}

/**
 * The bound a row's opening place belongs to: an enabler when it has one.
 */
function openingKind(entry: RoomActionContribution): 'beforeSpawn' | 'beforeEnabler' {
  return entry.bounds.enabler === undefined ? 'beforeSpawn' : 'beforeEnabler';
}

/**
 * The stale, dependency and bound issues of the rows at or before `through`,
 * row issues first: a row is judged by the rows before it, by whether its
 * spawn happens in the room, and a locked door's press by the required rows
 * its exits wait on.
 */
function rowAndBoundIssues(
  order: readonly RoomActionReference[],
  context: RoomActionOrderContext,
  through: number,
): { readonly rows: RoomActionOrderIssue[]; readonly crossings: RoomActionOrderIssue[] } {
  const { active, eventGraph } = context;
  const rows: RoomActionOrderIssue[] = [];
  const crossings: RoomActionOrderIssue[] = [];
  const keys = order.map(keyOf);
  const indexes = new Map(keys.map((key, index) => [key, index]));
  let exitsReadyIndex: number | undefined;
  let doors: DoorsOpening | undefined;
  const reached: RoomActionContribution[] = [];
  for (let ownIndex = 0; ownIndex <= through && ownIndex < order.length; ownIndex += 1) {
    const reference = order[ownIndex]!;
    const entry = active.get(keys[ownIndex]!);
    if (entry === undefined) {
      rows.push(frozen({ kind: 'stale', reference }));
      continue;
    }
    for (const dependency of entry.dependencies) {
      const dependencyKey = keyOf(dependency.action);
      const dependencyIndex = indexes.get(dependencyKey);
      if (dependencyIndex !== undefined && ownIndex > dependencyIndex) continue;
      rows.push(
        frozen({
          kind: 'dependency',
          reference,
          detail: `must follow ${dependencyKey}`,
          dependency,
        }),
      );
    }
    const { spawn, enabler } = entry.bounds;
    if (spawn.kind === 'encounterEnd' && !roomEventPointResolves(eventGraph, spawn))
      rows.push(
        frozen({
          kind: 'beforeSpawn',
          reference,
          detail: `waits on ${roomEventPointKey(spawn)}, which the room never reaches`,
          point: spawn,
          unavailable: true as const,
        }),
      );
    if (enabler?.kind === 'exitsReady') {
      // The exits are ready once every required action is done.
      exitsReadyIndex ??= context.requiredKeys.reduce(
        (index, key) => Math.max(index, indexes.get(key) ?? -1),
        -1,
      );
      if (ownIndex < exitsReadyIndex)
        rows.push(
          frozen({
            kind: 'beforeEnabler',
            reference,
            detail: 'must follow the last required action',
            point: enabler,
          }),
        );
    }
    if (standsAnywhere(entry)) continue;
    const judged = judgedDeadline(entry, context);
    const passedAt = judged
      ? reached.findLast((before) => passes(before, entry, context))
      : undefined;
    if (passedAt !== undefined)
      crossings.push(
        frozen({
          kind: 'pastDeadline',
          reference: entry.reference,
          detail: `must stand before ${roomEventPointKey(entry.bounds.deadline)}, which ${keyOf(passedAt.reference)} passes`,
          deadline: entry.bounds.deadline,
          precedingAction: passedAt.reference,
        }),
      );
    else if (judged && entry.bounds.deadline.kind === 'doorsOpened') {
      doors ??= doorsOpening(order, indexes, context);
      if (doors.afterIndex !== undefined && ownIndex > doors.afterIndex)
        crossings.push(
          frozen({
            kind: 'pastDeadline',
            reference: entry.reference,
            detail: `must stand before doorsOpened, which ${doors.after === undefined ? 'the room reaches before any action' : `${keyOf(doors.after)} opens`}`,
            deadline: entry.bounds.deadline,
            ...(doors.after === undefined ? {} : { precedingAction: doors.after }),
          }),
        );
    }
    reached.push(entry);
  }
  return { rows, crossings };
}

/** Where the doors open in an order: after the last required action they wait on. */
interface DoorsOpening {
  /** The index they open after (-1 before every row); undefined while one is unplaced. */
  readonly afterIndex?: number;
  /** The last required action they wait on, absent where they wait on none. */
  readonly after?: RoomActionReference;
}

/**
 * The doors open once every required action they wait on is taken, so a row
 * due as they open stands past its deadline after the last of them. While one
 * is unplaced they stay shut past every placed row.
 */
function doorsOpening(
  order: readonly RoomActionReference[],
  indexes: ReadonlyMap<string, number>,
  context: RoomActionOrderContext,
): DoorsOpening {
  const ready = doorsReadyAfterRank(
    [...context.active].map(([key, entry]) => {
      const index = indexes.get(key);
      return {
        key,
        participation: entry.participation,
        rank: index === undefined ? null : index + 1,
        stale: false,
        bounds: entry.bounds,
      };
    }),
  );
  if (ready.unplaced.length > 0) return frozen({});
  const after = ready.afterRank === 0 ? undefined : order[ready.afterRank - 1];
  return frozen({ afterIndex: ready.afterRank - 1, ...(after === undefined ? {} : { after }) });
}

/**
 * Every structural issue of one authored order: stale, missing required,
 * dependency, past its deadline and before its opening.
 */
export function assessRoomActionOrder(
  order: readonly RoomActionReference[],
  context: RoomActionOrderContext,
): readonly RoomActionOrderIssue[] {
  const { rows, crossings } = rowAndBoundIssues(order, context, order.length - 1);
  const ranked = new Set(order.map(keyOf));
  const unranked = context.requiredKeys
    .filter((key) => !ranked.has(key))
    .map((key) =>
      frozen({ kind: 'unrankedRequired' as const, reference: context.active.get(key)!.reference }),
    );
  const requiredFirst = order.flatMap((reference, index) => {
    const issue = requiredFirstIssue(reference, requiredAfter(order, index, context), context);
    return issue === undefined ? [] : [issue];
  });
  return frozen([...rows, ...unranked, ...crossings, ...requiredFirst]);
}

/**
 * Whether the walk, reaching `before` where it opens, has passed `entry`'s
 * deadline. Taking one pickup of a choice (a Trial's god) starts the fight its
 * siblings are due before, so a sibling after it is past its deadline.
 */
function passes(
  before: RoomActionContribution,
  entry: RoomActionContribution,
  context: RoomActionOrderContext,
): boolean {
  if (before.choiceGroup !== undefined && before.choiceGroup === entry.choiceGroup) return true;
  return roomEventPointPasses(
    context.place,
    roomActionOpeningPoint(before.bounds),
    entry.bounds.deadline,
  );
}

/**
 * Whether a row's deadline is judged here: an action whose bounds name a
 * phase or wheel the room does not play has none; its placement is its own
 * finding.
 */
function judgedDeadline(entry: RoomActionContribution, context: RoomActionOrderContext): boolean {
  const { eventGraph } = context;
  return (
    roomEventPointResolves(eventGraph, entry.bounds.deadline) &&
    roomEventPointResolves(eventGraph, roomActionOpeningPoint(entry.bounds)) &&
    roomEventPointResolves(eventGraph, entry.bounds.spawn)
  );
}

/** The ranked required actions ordered after `index` whose deadlines are judged. */
function requiredAfter(
  order: readonly RoomActionReference[],
  index: number,
  context: RoomActionOrderContext,
): readonly RoomActionContribution[] {
  return order.slice(index + 1).flatMap((reference) => {
    const entry = context.active.get(keyOf(reference));
    return entry?.participation === 'required' &&
      !standsAnywhere(entry) &&
      judgedDeadline(entry, context)
      ? [entry]
      : [];
  });
}

/**
 * A ranked required action is taken by its deadline: a row ordered before it
 * whose opening passes that deadline would pass it first, so the required
 * action must come first. The one named is the earliest deadline it passes.
 */
function requiredFirstIssue(
  reference: RoomActionReference,
  required: readonly RoomActionContribution[],
  context: RoomActionOrderContext,
): RoomActionBoundBlocker | undefined {
  const entry = context.active.get(keyOf(reference));
  if (entry === undefined || standsAnywhere(entry)) return undefined;
  const first = required
    .filter((candidate) => passes(entry, candidate, context))
    .reduce<RoomActionContribution | undefined>(
      (earliest, candidate) =>
        earliest === undefined ||
        context.place(candidate.bounds.deadline) < context.place(earliest.bounds.deadline)
          ? candidate
          : earliest,
      undefined,
    );
  if (first === undefined) return undefined;
  return frozen({
    kind: openingKind(entry),
    reference: entry.reference,
    detail: `must follow ${keyOf(first.reference)}, a required action whose deadline passes first`,
    point: roomActionOpeningPoint(entry.bounds),
    requiredAction: first.reference,
  });
}

/** Each row at or before `lastIndex` that a required action ordered after it must precede. */
function requiredFirstBlockers(
  order: readonly RoomActionReference[],
  lastIndex: number,
  context: RoomActionOrderContext,
): RoomActionPlacementBlocker[] {
  const required = requiredAfter(order, lastIndex, context);
  if (required.length === 0) return [];
  return order.slice(0, lastIndex + 1).flatMap((reference) => {
    const issue = requiredFirstIssue(reference, required, context);
    return issue === undefined ? [] : [issue];
  });
}

/**
 * Whether a gate's row stands in the order, or a pickup of its choice does
 * (a Trial's other god, whose use starts the same fight).
 */
function gateOpenedBy(
  gate: RoomActionReference,
  placed: ReadonlySet<string>,
  context: RoomActionOrderContext,
): boolean {
  const key = keyOf(gate);
  if (placed.has(key)) return true;
  const group = context.active.get(key)?.choiceGroup;
  if (group === undefined) return false;
  for (const [candidate, entry] of context.active)
    if (entry.choiceGroup === group && placed.has(candidate)) return true;
  return false;
}

/**
 * Each row at or before `lastIndex` that opens past a gate whose row is not
 * placed: the phase's combat starts only once that row is used, so nothing
 * after it can be reached first.
 */
function unplacedGateBlockers(
  order: readonly RoomActionReference[],
  lastIndex: number,
  context: RoomActionOrderContext,
): RoomActionPlacementBlocker[] {
  const placed = new Set(order.map(keyOf));
  const gates = context.eventGraph.events.flatMap((event) =>
    event.kind === 'encounterStarted' &&
    event.trigger.kind === 'action' &&
    context.active.has(keyOf(event.trigger.action)) &&
    !gateOpenedBy(event.trigger.action, placed, context)
      ? [
          {
            point: frozen({ kind: 'gate' as const, phaseKey: event.phaseKey }),
            action: event.trigger.action,
          },
        ]
      : [],
  );
  if (gates.length === 0) return [];
  return order.slice(0, lastIndex + 1).flatMap((reference) => {
    const entry = context.active.get(keyOf(reference));
    if (entry === undefined || standsAnywhere(entry)) return [];
    const opening = roomActionOpeningPoint(entry.bounds);
    const gate = gates.find((candidate) =>
      roomEventPointPasses(context.place, opening, candidate.point),
    );
    return gate === undefined
      ? []
      : [
          frozen({
            kind: openingKind(entry),
            reference,
            detail: `waits on ${roomEventPointKey(gate.point)}, which ${keyOf(gate.action)} must open first`,
            point: opening,
            requiredAction: gate.action,
            unplacedGate: true as const,
          }),
        ];
  });
}

/** A proposed order, judged as the walk reaches its last placed action. */
export interface RoomActionPlacementAssessment {
  readonly order: readonly RoomActionReference[];
  /** Dependency and bound issues of the placed actions and every row before them. */
  readonly blockers: readonly RoomActionPlacementBlocker[];
  /** A left switch press at or before a placed action ends the room before an action after it. */
  readonly followsTerminal: boolean;
  readonly structurallyAuthorable: boolean;
}

/** One insertion position and the order it yields. */
export interface RoomActionInsertionAssessment extends RoomActionPlacementAssessment {
  readonly toIndex: number;
}

/**
 * Judges actions placed through `order[lastIndex]` by their prefix, as the
 * walk reaches them: each placed action and every row before it must keep its
 * bounds and dependencies, follow every ranked required action that opens
 * earlier, and none may follow a left switch press. Other rows after
 * the placed actions take no part; an issue the placement gives them is theirs
 * when the walk reaches them.
 */
export function assessRoomActionPlacement(
  order: readonly RoomActionReference[],
  lastIndex: number,
  context: RoomActionOrderContext,
): RoomActionPlacementAssessment {
  const { rows, crossings } = rowAndBoundIssues(order, context, lastIndex);
  const blockers: readonly RoomActionPlacementBlocker[] = frozen([
    ...[...rows, ...crossings].filter(isPlacementBlocker),
    ...requiredFirstBlockers(order, lastIndex, context),
    ...unplacedGateBlockers(order, lastIndex, context),
  ]);
  const terminalIndex =
    context.terminalActionKey === undefined
      ? -1
      : order.findIndex((reference) => keyOf(reference) === context.terminalActionKey);
  const followsTerminal =
    terminalIndex >= 0 && terminalIndex <= lastIndex && terminalIndex < order.length - 1;
  return frozen({
    order: frozen([...order]),
    blockers,
    followsTerminal,
    structurallyAuthorable: blockers.length === 0 && !followsTerminal,
  });
}

export function assessRoomActionInsertion(
  order: readonly RoomActionReference[],
  reference: RoomActionReference,
  toIndex: number,
  context: RoomActionOrderContext,
): RoomActionInsertionAssessment {
  const next = [...order];
  next.splice(toIndex, 0, reference);
  return frozen({ toIndex, ...assessRoomActionPlacement(next, toIndex, context) });
}

/** The order a move yields: the row lands at `toIndex`. */
export function movedRoomActionOrder(
  order: readonly RoomActionReference[],
  fromIndex: number,
  toIndex: number,
): readonly RoomActionReference[] {
  const next = [...order];
  const [reference] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, reference!);
  return frozen(next);
}

/** One move and the order it yields, judged like an insertion at its landing. */
export function assessRoomActionMove(
  order: readonly RoomActionReference[],
  fromIndex: number,
  toIndex: number,
  context: RoomActionOrderContext,
): RoomActionPlacementAssessment {
  return assessRoomActionPlacement(
    movedRoomActionOrder(order, fromIndex, toIndex),
    toIndex,
    context,
  );
}

/** The contract error for an index whose placement is not structurally authorable. */
export function roomActionPlacementRefusal(
  index: number,
  reference: RoomActionReference,
  assessment: RoomActionPlacementAssessment,
): string | undefined {
  if (assessment.structurallyAuthorable) return undefined;
  if (assessment.followsTerminal)
    return `index ${index} follows leaving the switch fight, which ends the room`;
  const detail = assessment.blockers
    .map((blocker) => `${roomActionKey(blocker.reference)} ${blocker.detail}`)
    .join('; ');
  return `index ${index} is not a legal position for ${roomActionKey(reference)}: ${detail}`;
}

/**
 * Why inserting the action at this index is refused, or undefined when it is
 * structurally authorable. A command accepts its own default index without it.
 */
export function roomActionInsertionRefusal(
  order: readonly RoomActionReference[],
  reference: RoomActionReference,
  index: number,
  context: RoomActionOrderContext,
): string | undefined {
  if (!Number.isInteger(index) || index < 0 || index > order.length)
    return `index must be an integer from 0 through ${order.length}`;
  return roomActionPlacementRefusal(
    index,
    reference,
    assessRoomActionInsertion(order, reference, index, context),
  );
}

/** The order context a command judges an occurrence's insertion against. */
export function roomActionOrderContextForOccurrence(
  domain: Pick<RoomActionDomain, 'contributions' | 'eventGraph'>,
  occurrence: Pick<RoomOccurrence, 'challengeSwitch'>,
): RoomActionOrderContext {
  const terminalActionKey = terminalRoomActionKey(occurrence);
  return roomActionOrderContext({
    contributions: domain.contributions,
    eventGraph: domain.eventGraph,
    ...(terminalActionKey === undefined ? {} : { terminalActionKey }),
  });
}

/** A row as the doors-open predicate reads it: placed at its rank, or unplaced. */
export interface DoorsRow {
  readonly key: string;
  readonly participation: RoomActionContribution['participation'];
  readonly rank: number | null;
  readonly stale: boolean;
  readonly bounds: RoomActionContribution['bounds'];
}

/**
 * When the doors can open: after the last placed required row they wait on,
 * every required row but those that follow them. A required row they wait on
 * still unplaced holds them after every placed row that may precede them, so
 * a Keepsake Rack used before an unplaced fountain stays taken; the walk also
 * waits for every encounter to end.
 */
export function doorsReadyAfterRank<Row extends DoorsRow>(
  rows: readonly Row[],
): { readonly afterRank: number; readonly unplaced: readonly Row[] } {
  const waitedOn = rows.filter(
    (row) => !row.stale && row.participation === 'required' && !opensAfterDoors(row.bounds),
  );
  const unplaced = waitedOn.filter((row) => row.rank === null);
  const held =
    unplaced.length === 0
      ? waitedOn
      : rows.filter((row) => !row.stale && row.rank !== null && !opensAfterDoors(row.bounds));
  return {
    afterRank: Math.max(0, ...held.map((row) => row.rank ?? 0)),
    unplaced,
  };
}

/**
 * The last rank that settles before the doors open, as the game sees the room:
 * a required row they wait on still unplaced holds them after every placed row.
 * The walk keeps `doorsReadyAfterRank`: it takes the placed rows that may
 * precede the doors, then stops at that unplaced row.
 */
export function doorsHeldThroughRank(rows: readonly DoorsRow[]): number {
  const ready = doorsReadyAfterRank(rows);
  return ready.unplaced.length > 0 ? Number.POSITIVE_INFINITY : ready.afterRank;
}

/** A row usable only once the doors open, or once its exits are ready: the doors never wait on it. */
export function opensAfterDoors(bounds: RoomActionContribution['bounds']): boolean {
  return bounds.enabler?.kind === 'doorsOpened' || bounds.enabler?.kind === 'exitsReady';
}
