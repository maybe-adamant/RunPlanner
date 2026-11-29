import { countedStoreProfile, type CountedStoreProfile } from '@run-planner/engine/reward-kernel';
import { runStateStores } from '@run-planner/engine/simulation';
import { entrySnapshot, recordedEntryStates, type RecordedEntryState } from './conformance';
import type { RunImportContext } from './import';

/*
 * The store arithmetic of one record room's save-to-save window: what the
 * game's stores lost across it beyond the plan's draws, shared by the room's
 * rerolls and ship-wheel offers.
 */

export type Counts = Readonly<Record<string, number>>;

/** Whether a record room's window has closed: the plan entered the next room and holds its entry save. */
export function bracketClosed(context: RunImportContext, roomIndex: number): boolean {
  return (
    roomIndex + 1 < context.runFacts.roomCount &&
    context.entered(context.occurrences.occurrenceOf(roomIndex + 1)) &&
    entrySnapshot(context.assembly(), context.occurrences, roomIndex + 1) !== undefined
  );
}

/** The plan's store contents less the saved ones at a record room's entry save, by store. */
function storeOffsets(
  context: RunImportContext,
  roomIndex: number,
  saved: RecordedEntryState | undefined,
): ReadonlyMap<string, Counts> | undefined {
  const snapshot = entrySnapshot(context.assembly(), context.occurrences, roomIndex);
  if (saved === undefined || snapshot === undefined) return undefined;
  const offsets = new Map<string, Counts>();
  for (const [store, { profile, remaining }] of runStateStores(context.catalog, snapshot)) {
    if (profile.countsUntracked) continue;
    const recorded = saved.rewardStores.get(store);
    if (recorded === undefined) continue;
    const offset: Record<string, number> = {};
    for (const name of new Set([...Object.keys(remaining), ...Object.keys(recorded)]))
      if (!profile.offRoute.includes(name))
        offset[name] = (remaining[name] ?? 0) - (recorded[name] ?? 0);
    offsets.set(store, offset);
  }
  return offsets;
}

/** The engine's profile of a store on the plan's route; undefined for a store the catalog lacks. */
function profileOf(context: RunImportContext, storeKey: string): CountedStoreProfile | undefined {
  const store = context.catalog.rewards.stores.byKey[storeKey];
  return store === undefined
    ? undefined
    : countedStoreProfile(store, context.assembly().project.route.routeKey);
}

/**
 * Whether the plan's stores now change across the bracket exactly as the saved
 * ones do; only `storeKeys` when given.
 */
export function bracketStoresMatch(
  context: RunImportContext,
  roomIndex: number,
  storeKeys?: ReadonlySet<string>,
): boolean {
  const facts = context.roomOf(roomIndex);
  const before = storeOffsets(context, roomIndex, facts.entryState);
  const after = storeOffsets(context, roomIndex + 1, facts.exit?.entryState);
  if (before === undefined || after === undefined) return false;
  return [...after].every(([storeKey, offset]) => {
    if (storeKeys !== undefined && !storeKeys.has(storeKey)) return true;
    const previous = before.get(storeKey) ?? {};
    return [...new Set([...Object.keys(offset), ...Object.keys(previous)])].every(
      (name) => (offset[name] ?? 0) === (previous[name] ?? 0),
    );
  });
}

/** One draw of a bracket: its store and reward type. */
export interface Replaced {
  readonly storeKey: string;
  readonly rewardType: string;
}

interface BracketInput {
  /** Plan less saved store counts at the bracket's first and last entry saves. */
  readonly before: ReadonlyMap<string, Counts>;
  readonly after: ReadonlyMap<string, Counts>;
  /** A store's refill and declared reward order. */
  readonly profile: (storeKey: string) => CountedStoreProfile | undefined;
}

/** Every refill choice's draws; `smallest` is absent when a store explains none. */
interface BracketDraws {
  readonly solutions: readonly (readonly Replaced[])[];
  readonly smallest?: number;
}

/**
 * The draws of a bracket the plan does not know, as multisets: per store, what
 * the game's stores lost beyond the plan's known draws across the bracket,
 * `pre + kF - post` plus the plan's own draws on the unknown owners, for every
 * choice of refill difference k between game and plan that leaves no negative
 * count and makes the total exactly `draws`. Each multiset lists stores in key
 * order and rewards in declaration order.
 */
export function solveBracketDraws(
  input: BracketInput & {
    /** What the plan drew on the owners whose draws are unknown, added back to the loss. */
    readonly planned?: readonly Replaced[];
    readonly draws: number;
  },
): BracketDraws {
  const { before, after, draws } = input;
  const options: {
    readonly storeKey: string;
    readonly replaced: Counts;
    readonly size: number;
  }[][] = [];
  for (const [storeKey, offset] of after) {
    const previous = before.get(storeKey) ?? {};
    const full = input.profile(storeKey)?.refill ?? {};
    const planned: Record<string, number> = {};
    for (const draw of input.planned ?? [])
      if (draw.storeKey === storeKey)
        planned[draw.rewardType] = (planned[draw.rewardType] ?? 0) + 1;
    const names = new Set([
      ...Object.keys(offset),
      ...Object.keys(previous),
      ...Object.keys(full),
      ...Object.keys(planned),
    ]);
    const choices = [];
    for (const refills of [0, 1, -1]) {
      const replaced: Record<string, number> = {};
      let size = 0;
      let valid = true;
      for (const name of names) {
        const count =
          (offset[name] ?? 0) -
          (previous[name] ?? 0) +
          (planned[name] ?? 0) -
          refills * (full[name] ?? 0);
        if (count < 0) valid = false;
        if (count > 0) replaced[name] = count;
        size += Math.max(0, count);
      }
      if (valid) choices.push({ storeKey, replaced, size });
    }
    if (choices.length === 0) return { solutions: [] };
    options.push(choices);
  }
  const smallest = options.reduce(
    (total, choices) => total + Math.min(...choices.map((choice) => choice.size)),
    0,
  );
  const solutions: Replaced[][] = [];
  const search = (index: number, chosen: (typeof options)[number][number][], size: number) => {
    if (size > draws) return;
    if (index === options.length) {
      if (size === draws) solutions.push(drawsOf(chosen, input.profile));
      return;
    }
    for (const choice of options[index]!)
      search(index + 1, [...chosen, choice], size + choice.size);
  };
  search(0, [], 0);
  return { solutions, smallest };
}

function drawsOf(
  chosen: readonly { readonly storeKey: string; readonly replaced: Counts }[],
  profile: BracketInput['profile'],
): Replaced[] {
  const draws: Replaced[] = [];
  for (const choice of [...chosen].sort((left, right) =>
    left.storeKey.localeCompare(right.storeKey),
  )) {
    const declared = profile(choice.storeKey)?.rewardTypes ?? [];
    for (const rewardType of Object.keys(choice.replaced).sort(
      (left, right) => declared.indexOf(left) - declared.indexOf(right),
    ))
      for (let count = 0; count < choice.replaced[rewardType]!; count += 1)
        draws.push({ storeKey: choice.storeKey, rewardType });
  }
  return draws;
}

/** A record room's bracket, or undefined when either entry save has no plan state. */
function bracketInput(context: RunImportContext, roomIndex: number): BracketInput | undefined {
  const facts = context.roomOf(roomIndex);
  const before = storeOffsets(context, roomIndex, facts.entryState);
  const after = storeOffsets(context, roomIndex + 1, facts.exit?.entryState);
  if (before === undefined || after === undefined) return undefined;
  return { before, after, profile: (storeKey) => profileOf(context, storeKey) };
}

export function bracketDraws(
  context: RunImportContext,
  roomIndex: number,
  draws: number,
  planned: readonly Replaced[],
): BracketDraws | undefined {
  const input = bracketInput(context, roomIndex);
  return input === undefined ? undefined : solveBracketDraws({ ...input, planned, draws });
}

/** One save-to-save window's store counts: at its entry save and the next. */
interface StoreWindow {
  readonly before: ReadonlyMap<string, Counts>;
  readonly after: ReadonlyMap<string, Counts>;
}

/**
 * What each store's counts lost across windows, summed, by reward type:
 * without a refill a count only falls, so the windows drew no more of a type
 * than its counts lost. Stores whose counts rose in any window, as a refill
 * makes them, stores a window's saves lack, and stores the engine does not
 * count are left out.
 */
export function lossesAcross(
  windows: readonly StoreWindow[],
  profile: (storeKey: string) => CountedStoreProfile | undefined,
): ReadonlyMap<string, Counts> {
  const losses = new Map<string, Counts>();
  const [first] = windows;
  if (first === undefined) return losses;
  stores: for (const storeKey of first.before.keys()) {
    const counted = profile(storeKey);
    if (counted === undefined || counted.countsUntracked) continue;
    const lost: Record<string, number> = {};
    for (const { before, after } of windows) {
      const counts = before.get(storeKey);
      const later = after.get(storeKey);
      if (counts === undefined || later === undefined) continue stores;
      for (const name of new Set([...Object.keys(counts), ...Object.keys(later)])) {
        const loss = (counts[name] ?? 0) - (later[name] ?? 0);
        if (loss < 0) continue stores;
        lost[name] = (lost[name] ?? 0) + loss;
      }
    }
    losses.set(storeKey, lost);
  }
  return losses;
}

/**
 * What each store's saved counts lost across an occurrence's visits, each
 * visit's window from its entry save to the next (`lossesAcross`); nothing
 * where a visit has no next save.
 */
export function savedLosses(
  context: RunImportContext,
  visits: readonly number[],
): ReadonlyMap<string, Counts> {
  const saved = recordedEntryStates(context.wholeRecord);
  const windows: StoreWindow[] = [];
  for (const roomIndex of visits) {
    const before = saved[roomIndex]?.rewardStores;
    const after = saved[roomIndex + 1]?.rewardStores;
    if (before === undefined || after === undefined) return new Map();
    windows.push({ before, after });
  }
  return lossesAcross(windows, (storeKey) => profileOf(context, storeKey));
}

/** Whether a window's unknown draws fit what its stores lost (`savedLosses`). */
export function withinSavedLosses(
  losses: ReadonlyMap<string, Counts>,
  draws: readonly Replaced[],
): boolean {
  const drawn = new Map<string, number>();
  for (const { storeKey, rewardType } of draws) {
    const lost = losses.get(storeKey);
    if (lost === undefined) continue;
    const key = `${storeKey}\u0000${rewardType}`;
    const count = (drawn.get(key) ?? 0) + 1;
    if (count > (lost[rewardType] ?? 0)) return false;
    drawn.set(key, count);
  }
  return true;
}

/**
 * The rerolls the plan has yet to spend across a bracket: how much further its
 * pool now runs ahead of the saved `NumRerolls`. The plan models every grant,
 * so a gain inside the bracket hides no spend here. Undefined when either entry
 * save has no plan state to compare; an empty saved pool is absent.
 */
export function poolSpends(context: RunImportContext, roomIndex: number): number | undefined {
  const facts = context.roomOf(roomIndex);
  const offset = (index: number, state: RecordedEntryState | undefined) => {
    const snapshot = entrySnapshot(context.assembly(), context.occurrences, index);
    return snapshot === undefined || state === undefined
      ? undefined
      : snapshot.rerolls.remaining - state.numRerolls;
  };
  const before = offset(roomIndex, facts.entryState);
  const after = offset(roomIndex + 1, facts.exit?.entryState);
  return before === undefined || after === undefined ? undefined : after - before;
}
