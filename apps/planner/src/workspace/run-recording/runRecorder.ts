import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { RunRecordSavedValuePaths } from '@run-planner/run-import/run-record';

import { extractSaveCheckpoint, type SaveCheckpoint } from './saveCheckpoint';
import { decodeSaveFile, readSaveContainer } from './saveFile';

/** The `SGB1` format version every save of the audited game build carries. */
export const SUPPORTED_SAVE_VERSION = 0x12;

/** `Profile<N>.sav` is the hub profile; `Profile<N>_Temp.sav` its run checkpoint. */
export function parseSaveFileName(
  fileName: string,
): { readonly profile: number; readonly temp: boolean } | undefined {
  const match = /^Profile(\d{1,4})(_Temp)?\.sav$/.exec(fileName);
  return match === null ? undefined : { profile: Number(match[1]), temp: match[2] !== undefined };
}

/** What one delivered save tells the recorder. */
export type SaveObservation =
  | { readonly kind: 'checkpoint'; readonly profile: number; readonly checkpoint: SaveCheckpoint }
  | {
      readonly kind: 'unsupportedVersion';
      readonly profile: number;
      readonly version: number;
      /** The header names a run-start entry save, though its payload cannot be read. */
      readonly runStart: boolean;
    };

/**
 * Reduces one delivered save to its observation; the raw bytes are dropped here.
 * Throws `SaveFileError` for an unreadable file (a read that raced the write),
 * which the caller may read again.
 */
export function observeSave(
  fileName: string,
  bytes: Uint8Array,
  savedValuePaths: RunRecordSavedValuePaths,
  primaryWeapons: ReadonlySet<string>,
): SaveObservation | undefined {
  const name = parseSaveFileName(fileName);
  if (name === undefined) return undefined;
  const { header } = readSaveContainer(bytes);
  if (header.version !== SUPPORTED_SAVE_VERSION)
    return {
      kind: 'unsupportedVersion',
      profile: name.profile,
      version: header.version,
      runStart:
        name.temp &&
        header.nextMap !== '' &&
        (header.mapName === 'Hub_PreRun' || header.runCount === 0),
    };
  return {
    kind: 'checkpoint',
    profile: name.profile,
    checkpoint: extractSaveCheckpoint(
      decodeSaveFile(bytes),
      name.temp,
      savedValuePaths,
      primaryWeapons,
    ),
  };
}

/** A run being recorded: its room saves in arrival order, rewrites applied. */
export interface OpenRun {
  readonly profile: number;
  readonly runCount: number;
  /** The Nth recorded start of this profile's run count; a reset repeats the run count. */
  readonly attempt: number;
  readonly checkpoints: readonly SaveCheckpoint[];
  /** Mods were seen running as one of its saves arrived. */
  readonly modded?: true;
}

/** A profile's latest recorded run start, which numbers the next attempt. */
export interface RunAttempt {
  readonly runCount: number;
  readonly attempt: number;
  /** Unix seconds of that start save, so the same save delivered again keeps its number. */
  readonly startedAt: number;
}

/** The later of two run starts: by run count, then attempt. */
function laterAttempt(left: RunAttempt | undefined, right: RunAttempt): RunAttempt {
  if (left === undefined) return right;
  return right.runCount > left.runCount ||
    (right.runCount === left.runCount && right.attempt > left.attempt)
    ? right
    : left;
}

const openRunAttempt = (run: OpenRun): RunAttempt => ({
  runCount: run.runCount,
  attempt: run.attempt,
  startedAt: run.checkpoints[0]!.timestamp,
});

export interface RecorderState {
  /** At most one open run per save profile. */
  readonly runs: ReadonlyMap<number, OpenRun>;
  readonly attempts: ReadonlyMap<number, RunAttempt>;
  /**
   * Profiles whose latest run save has a format version the recorder does not know, by
   * that version; such a profile records again from its next readable save.
   */
  readonly unsupported: ReadonlyMap<number, number>;
}

export const EMPTY_RECORDER: RecorderState = Object.freeze({
  runs: new Map(),
  attempts: new Map(),
  unsupported: new Map(),
});

/**
 * How a run ended: its end save showed a victory or death; a new start of the same
 * run count without one is a reset; otherwise the end is unknown.
 */
export type ClosedRunOutcome = 'victory' | 'death' | 'reset' | 'unfinished';

/** A finished run's saves, ready to build its record. */
export interface ClosedRun {
  readonly profile: number;
  readonly runCount: number;
  readonly attempt: number;
  /** Unix seconds of the run-start save. */
  readonly startedAt: number;
  readonly checkpoints: readonly SaveCheckpoint[];
  /** The hub save of the dead hero; absent when it was not seen or the run is cut. */
  readonly end?: SaveCheckpoint;
  /** A cut run keeps the outcome its end save showed. */
  readonly outcome: ClosedRunOutcome;
  /** A room's entry save was missed, so the run is cut before that room. */
  readonly gap: boolean;
  /** The game was closed during the run, so its recording stopped at the last save before. */
  readonly gameClosed: boolean;
  /** Mods were seen running as one of its saves, its end save included, arrived. */
  readonly modded?: true;
}

export interface RecorderStep {
  readonly state: RecorderState;
  readonly closed: readonly ClosedRun[];
}

const depth = (checkpoint: SaveCheckpoint) => checkpoint.history.length;

const sameSave = (left: SaveCheckpoint, right: SaveCheckpoint) =>
  left.kind === right.kind &&
  depth(left) === depth(right) &&
  left.timestamp === right.timestamp &&
  left.worldTime === right.worldTime;

/**
 * A new profile's first attempt (run count 0) loads its opening room directly, never
 * visiting `Hub_PreRun`, so its first save is the entry save of the room after it. Run
 * count 0 at depth 1 is the whole discriminator: every room save's departure is its last
 * history room, and the Hub is never in the history. A run of that count opened at its own
 * `Hub_PreRun` start (`continuesHubStart`) is extended instead.
 */
const isFreshStart = (checkpoint: SaveCheckpoint) =>
  checkpoint.kind === 'entry' && checkpoint.runCount === 0 && depth(checkpoint) === 1;

const isHubStart = (checkpoint: SaveCheckpoint) =>
  checkpoint.kind === 'entry' && checkpoint.mapName === 'Hub_PreRun' && depth(checkpoint) === 0;

const isRunStart = (checkpoint: SaveCheckpoint) =>
  isHubStart(checkpoint) || isFreshStart(checkpoint);

/** Whether the save continues an open run of its count that began at its Hub start. */
const continuesHubStart = (run: OpenRun | undefined, checkpoint: SaveCheckpoint) =>
  run !== undefined &&
  run.runCount === checkpoint.runCount &&
  run.checkpoints[0] !== undefined &&
  isHubStart(run.checkpoints[0]) &&
  !isHubStart(checkpoint);

/**
 * The opening room's entry, read from the fresh start save: the opening room
 * grants nothing, so the hero and run leave it as they entered.
 */
function freshOpeningEntry(start: SaveCheckpoint): SaveCheckpoint {
  const { departure, ...save } = start;
  return { ...save, mapName: '', nextMap: start.history[0]!, history: [], currentRoom: departure! };
}

/** Cuts the run before the first room whose entry save is missing. */
function close(
  run: OpenRun,
  ending: SaveCheckpoint | 'reset' | 'unfinished' | 'gameClosed',
): ClosedRun {
  const end = typeof ending === 'string' ? undefined : ending;
  const entered = new Set(
    run.checkpoints.filter((save) => save.kind === 'entry').map((save) => depth(save)),
  );
  const deepest = Math.max(
    end === undefined ? -1 : depth(end) - 1,
    ...run.checkpoints.map((save) => depth(save)),
  );
  let gapAt: number | undefined;
  for (let index = 0; index <= deepest && gapAt === undefined; index += 1)
    if (!entered.has(index)) gapAt = index;
  const checkpoints =
    gapAt === undefined ? run.checkpoints : run.checkpoints.filter((save) => depth(save) < gapAt!);
  const kept = gapAt === undefined ? end : undefined;
  return Object.freeze({
    profile: run.profile,
    runCount: run.runCount,
    attempt: run.attempt,
    startedAt: run.checkpoints[0]!.timestamp,
    checkpoints: Object.freeze(checkpoints),
    ...(kept === undefined ? {} : { end: kept }),
    outcome:
      ending === 'gameClosed'
        ? 'unfinished'
        : typeof ending === 'string'
          ? ending
          : ending.run.cleared
            ? 'victory'
            : 'death',
    gap: gapAt !== undefined,
    gameClosed: ending === 'gameClosed',
    ...(run.modded === true ? { modded: true as const } : {}),
  });
}

/**
 * Whether the save of the open run's count comes from a later game session: a relaunch
 * restarts the world clock, and a run is recorded within one session only.
 */
const afterRelaunch = (run: OpenRun, checkpoint: SaveCheckpoint) =>
  checkpoint.worldTime < run.checkpoints[run.checkpoints.length - 1]!.worldTime &&
  !run.checkpoints.some((save) => sameSave(save, checkpoint));

/**
 * Adds one room save to its open run. A rewritten entry (a reload from an
 * earlier checkpoint) supersedes that room and everything after it.
 */
function extend(run: OpenRun, checkpoint: SaveCheckpoint): OpenRun | undefined {
  if (run.checkpoints.some((save) => sameSave(save, checkpoint))) return undefined;
  const at = depth(checkpoint);
  const checkpoints = run.checkpoints.filter((save) =>
    checkpoint.kind === 'entry'
      ? depth(save) < at
      : !(save.kind === 'postReward' && depth(save) === at),
  );
  return { ...run, checkpoints: Object.freeze([...checkpoints, checkpoint]) };
}

/**
 * Folds one observation into the recorder, in arrival order. A save that arrived while mods
 * were running marks the run it belongs to: the open run it extends or starts, or the run
 * it ends.
 */
export function advanceRecorder(
  state: RecorderState,
  observation: SaveObservation,
  modsRunning = false,
): RecorderStep {
  const step = advance(state, observation);
  if (!modsRunning || observation.kind !== 'checkpoint') return step;
  const { profile, checkpoint } = observation;
  // Only a hub save of the run's own count, in the same session, ends it.
  const endedHere = (run: ClosedRun) =>
    checkpoint.kind === 'hub' && run.runCount === checkpoint.runCount && !run.gameClosed;
  const closed = step.closed.map((run) =>
    endedHere(run) && run.modded !== true ? Object.freeze({ ...run, modded: true as const }) : run,
  );
  const open = step.state.runs.get(profile);
  if (open === undefined || open.modded === true) return { state: step.state, closed };
  return {
    state: {
      ...step.state,
      runs: new Map(step.state.runs).set(profile, { ...open, modded: true }),
    },
    closed,
  };
}

function advance(state: RecorderState, observation: SaveObservation): RecorderStep {
  if (observation.kind === 'unsupportedVersion') {
    const { profile, version } = observation;
    const open = state.runs.get(profile);
    // A save outside any run of this profile, such as a stale one, changes nothing.
    if (open === undefined && (!observation.runStart || state.unsupported.get(profile) === version))
      return { state, closed: [] };
    // The profile's open run ends where its readable saves stop.
    const runs = new Map(state.runs);
    runs.delete(profile);
    return {
      state: {
        runs,
        attempts: state.attempts,
        unsupported: new Map(state.unsupported).set(profile, version),
      },
      closed: open === undefined ? [] : [close(open, 'unfinished')],
    };
  }
  const { profile, checkpoint } = observation;
  if (state.unsupported.has(profile)) {
    const unsupported = new Map(state.unsupported);
    unsupported.delete(profile);
    state = { ...state, unsupported };
  }
  const open = state.runs.get(profile);
  const runs = new Map(state.runs);
  const attempts = new Map(state.attempts);
  const closed: ClosedRun[] = [];
  const settle = () => ({ state: { runs, attempts, unsupported: state.unsupported }, closed });

  if (checkpoint.kind === 'hub') {
    if (open === undefined || checkpoint.runCount < open.runCount) return { state, closed: [] };
    // The hub save of a later run means the open run ended unseen.
    if (checkpoint.runCount > open.runCount) closed.push(close(open, 'unfinished'));
    else if (checkpoint.run.heroDead)
      closed.push(close(open, afterRelaunch(open, checkpoint) ? 'gameClosed' : checkpoint));
    else return { state, closed: [] };
    runs.delete(profile);
    return settle();
  }

  // A new start of the open run's count without its end save: the run was reset.
  const reset =
    open !== undefined &&
    checkpoint.runCount === open.runCount &&
    isRunStart(checkpoint) &&
    !continuesHubStart(open, checkpoint) &&
    !open.checkpoints.some((save) => sameSave(save, checkpoint));
  if (open !== undefined && checkpoint.runCount === open.runCount && !reset) {
    if (afterRelaunch(open, checkpoint)) {
      closed.push(close(open, 'gameClosed'));
      runs.delete(profile);
      return settle();
    }
    const next = extend(open, checkpoint);
    if (next === undefined) return { state, closed: [] };
    runs.set(profile, next);
    return settle();
  }
  if (open !== undefined && checkpoint.runCount < open.runCount) return { state, closed: [] };
  // A later run without the open run's end save: the open run ended unseen.
  if (open !== undefined) {
    closed.push(close(open, reset ? 'reset' : 'unfinished'));
    runs.delete(profile);
  }
  // A run is recorded only from its start save.
  if (isRunStart(checkpoint)) {
    const previous = attempts.get(profile);
    const attempt =
      previous?.runCount !== checkpoint.runCount
        ? 1
        : previous.startedAt === checkpoint.timestamp
          ? previous.attempt
          : previous.attempt + 1;
    attempts.set(profile, {
      runCount: checkpoint.runCount,
      attempt,
      startedAt: checkpoint.timestamp,
    });
    runs.set(profile, {
      profile,
      runCount: checkpoint.runCount,
      attempt,
      checkpoints: Object.freeze(
        isFreshStart(checkpoint) ? [freshOpeningEntry(checkpoint), checkpoint] : [checkpoint],
      ),
    });
  }
  return closed.length === 0 && !runs.has(profile) ? { state, closed } : settle();
}

/**
 * Adds open runs kept across a restart; a profile already recording keeps its run. Each
 * profile's attempt memory becomes the latest of the known, stored and open-run starts, so a
 * lost memory write never repeats a number.
 */
export function restoreOpenRuns(
  state: RecorderState,
  runs: readonly OpenRun[],
  attempts: ReadonlyMap<number, RunAttempt>,
): RecorderState {
  const restoredAttempts = new Map(state.attempts);
  const remember = (profile: number, attempt: RunAttempt) => {
    const latest = laterAttempt(restoredAttempts.get(profile), attempt);
    if (latest !== restoredAttempts.get(profile)) restoredAttempts.set(profile, latest);
  };
  for (const [profile, attempt] of attempts) remember(profile, attempt);
  const restored = new Map(state.runs);
  for (const run of [...restored.values(), ...runs]) remember(run.profile, openRunAttempt(run));
  for (const run of runs) if (!restored.has(run.profile)) restored.set(run.profile, run);
  return { runs: restored, attempts: restoredAttempts, unsupported: state.unsupported };
}

/** Ends every open run as unfinished, as recording stops. */
export function abandonOpenRuns(state: RecorderState): RecorderStep {
  return {
    state: { runs: new Map(), attempts: state.attempts, unsupported: state.unsupported },
    closed: [...state.runs.values()].map((run) => close(run, 'unfinished')),
  };
}

/** Preboss room game names by biome, from every route's completion declarations. */
export function prebossRoomsByBiome(catalog: Catalog): ReadonlyMap<string, ReadonlySet<string>> {
  const rooms = new Map<string, Set<string>>();
  for (const route of catalog.routes.values)
    for (const [biome, room] of Object.entries(route.completion.prebossRoomGameNameByBiomeKey)) {
      const names = rooms.get(biome) ?? new Set<string>();
      names.add(room);
      rooms.set(biome, names);
    }
  return rooms;
}

/** Whether the run's recorded rooms reach its first biome's Preboss: the keep threshold. */
export function reachesFirstPreboss(
  prebossRooms: ReadonlyMap<string, ReadonlySet<string>>,
  run: ClosedRun,
): boolean {
  const last = run.end ?? run.checkpoints[run.checkpoints.length - 1];
  const firstBiome = last?.run.biomeVisitOrder[0];
  const names = firstBiome === undefined ? undefined : prebossRooms.get(firstBiome);
  return (
    names !== undefined &&
    run.checkpoints.some((save) => save.kind === 'entry' && names.has(save.currentRoom.name))
  );
}
