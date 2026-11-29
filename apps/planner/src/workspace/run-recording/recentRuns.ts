import type { PreviousRuns } from '@run-planner/engine/authored-project';
import { decodeRunRecord, type RunRecord } from '@run-planner/run-import/run-record';
import type { RunImportReport } from '@run-planner/run-import';

import type { RecentRunsHost } from '@planner/persistence/recordHost';
import { PROFILE_GATES, type ProfileGate } from './profileGates';
import type { RawSaveCapture } from './rawSaves';
import type { RunImportHalt, RunImportResult } from './runImportProtocol';
import type { ClosedRun } from './runRecorder';

/** How many recorded runs are kept; the oldest start is dropped first. */
export const RECENT_RUNS_LIMIT = 20;

const ENTRY_VERSION = 1;

export interface RecentRunRoute {
  /** Biome game names in visit order. */
  readonly biomes: readonly string[];
  readonly dream: boolean;
  /** Rooms entered in the stored record. */
  readonly rooms: number;
  readonly endingRoom: string;
}

/**
 * The previous-run flags a run was imported with in place of its record's history, beside the
 * flags the history gave, so the choice can return to them.
 */
export interface RecentRunPreviousRuns {
  readonly set: PreviousRuns;
  readonly recorded: PreviousRuns;
}

/** One recorded run as stored: its record beside the imported plan and report. */
export interface RecentRunEntry {
  readonly entryVersion: typeof ENTRY_VERSION;
  readonly id: string;
  /** The save profile number the run was played on. */
  readonly profile: number;
  readonly runCount: number;
  /** The Nth recorded start of this profile and run count. */
  readonly attempt: number;
  /** Unix seconds of the run-start save. */
  readonly startedAt: number;
  readonly outcome: ClosedRun['outcome'];
  readonly route: RecentRunRoute;
  /** Absent when the record could not be built. */
  readonly record?: RunRecord;
  /** The imported plan's canonical JSON; absent when the import failed. */
  readonly project?: string;
  readonly report?: RunImportReport;
  readonly importKind?: 'complete' | 'stopped';
  /** A room's entry save was missed, so the run was cut before it. */
  readonly gap?: true;
  /** The game was closed during the run, so its recording stopped there. */
  readonly gameClosed?: true;
  /** Mods were seen running while the run was recorded; absent when none were detected. */
  readonly modded?: true;
  /** Why the record or plan could not be built. */
  readonly failure?: string;
  /** Why the import was stopped before it answered, beside its `failure`. */
  readonly halt?: RunImportHalt;
  /** The longest import budget tried for the run, by its place in the budgets; absent for the first. */
  readonly searchLevel?: number;
  /** The profile gates the run failed, so it was not recorded; it has no record or plan. */
  readonly unmetGates?: readonly ProfileGate[];
  /** The flags the last import was given; absent when it read them from the record's history. */
  readonly previousRuns?: RecentRunPreviousRuns;
}

/** A record room by its place in the run, from 1, and its game name. */
export interface RecordedRoom {
  readonly order: number;
  readonly name: string;
}

/** A stored run without its record, plan and report. */
export interface RecentRunSummary {
  readonly id: string;
  readonly profile: number;
  readonly runCount: number;
  readonly attempt: number;
  readonly startedAt: number;
  readonly outcome: ClosedRun['outcome'];
  readonly route: RecentRunRoute;
  readonly importKind?: 'complete' | 'stopped';
  /** Weapon and aspect game names, when the record was built. */
  readonly loadout?: { readonly weapon?: string; readonly aspect?: string };
  readonly reportCount: number;
  /** The run's record is stored, so its plan can be imported again. */
  readonly hasRecord: boolean;
  /** The saves the run was recorded from are kept, so its record can be built again. */
  readonly hasRawSaves: boolean;
  readonly gap: boolean;
  readonly gameClosed: boolean;
  /** Mods were seen running while the run was recorded. */
  readonly modded: boolean;
  readonly failure?: string;
  /** Why the import was stopped; a stall names the room being searched when the record says it. */
  readonly halt?:
    { readonly kind: 'stalled'; readonly room?: RecordedRoom } | { readonly kind: 'cancelled' };
  /** Rooms whose search reached its node budget, in run order. */
  readonly cappedRooms: readonly RecordedRoom[];
  /** An older recorder wrote the record, so only the run's saves can rebuild an import. */
  readonly olderRecord?: true;
  readonly searchLevel: number;
  readonly unmetGates?: readonly ProfileGate[];
  /** Names the imported plan, so a library copy can tell a newer import; absent without one. */
  readonly importStamp?: string;
}

/** Names a run's imported plan: equal plans share it, a different import differs. */
export function recentRunImportStamp(entry: RecentRunEntry): string | undefined {
  const project = entry.project;
  if (project === undefined) return undefined;
  // FNV-1a with the length beside it; it only tells one import from the next.
  let hash = 0x811c9dc5;
  for (let index = 0; index < project.length; index += 1) {
    hash ^= project.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${project.length}:${hash.toString(16).padStart(8, '0')}`;
}

export function recentRunId(run: Pick<ClosedRun, 'profile' | 'startedAt' | 'runCount'>): string {
  return `p${run.profile}-${run.startedAt}-${run.runCount}`;
}

const idStart = (id: string): number | undefined => {
  const match = /^p\d+-(\d+)-\d+$/.exec(id);
  return match === null ? undefined : Number(match[1]);
};

/** A closed run's identity and route, as every stored entry keeps them. */
function closedRunEntry(run: ClosedRun) {
  const entries = run.checkpoints.filter((save) => save.kind === 'entry');
  const last = run.end ?? run.checkpoints[run.checkpoints.length - 1]!;
  return {
    entryVersion: ENTRY_VERSION,
    id: recentRunId(run),
    profile: run.profile,
    runCount: run.runCount,
    attempt: run.attempt,
    startedAt: run.startedAt,
    outcome: run.outcome,
    route: {
      biomes: last.run.biomeVisitOrder,
      dream: last.run.dream,
      rooms: entries.length,
      endingRoom: entries[entries.length - 1]!.currentRoom.name,
    },
    ...(run.modded === true ? { modded: true as const } : {}),
  } as const;
}

/** The stored entry for a run its profile gates refused: no record, plan or report. */
export function refusedRunEntry(run: ClosedRun, gates: readonly ProfileGate[]): RecentRunEntry {
  return {
    ...closedRunEntry(run),
    unmetGates: gates,
    ...(run.gap ? { gap: true as const } : {}),
    ...(run.gameClosed ? { gameClosed: true as const } : {}),
  };
}

/**
 * The stored entry for a closed run and its import, run within the budget at `searchLevel`
 * and given `previousRuns` when it was.
 */
export function recentRunEntry(
  run: ClosedRun,
  result: RunImportResult,
  searchLevel = 0,
  previousRuns?: RecentRunPreviousRuns,
): RecentRunEntry {
  const recordJson = result.recordJson;
  return {
    ...closedRunEntry(run),
    ...(recordJson === undefined ? {} : { record: decodeRunRecord(JSON.parse(recordJson)) }),
    ...(result.kind === 'imported'
      ? { project: result.projectJson, report: result.report, importKind: result.importKind }
      : {
          failure: result.message,
          ...(result.halt === undefined ? {} : { halt: result.halt }),
        }),
    ...(searchLevel === 0 ? {} : { searchLevel }),
    ...(run.gap ? { gap: true as const } : {}),
    ...(run.gameClosed ? { gameClosed: true as const } : {}),
    ...(previousRuns === undefined ? {} : { previousRuns }),
  };
}

/**
 * The budget a retry of the run takes, among `levels` budgets: the next after one that
 * fell short, by a stop, a failure or a room that reached its cap, else the one it last took.
 */
export function retryLevel(summary: RecentRunSummary, levels: number): number {
  const shortfall =
    (summary.failure !== undefined && summary.halt?.kind !== 'cancelled') ||
    summary.cappedRooms.length > 0;
  return Math.min(summary.searchLevel + (shortfall ? 1 : 0), levels - 1);
}

/** The record's room at `roomIndex`, when the record holds it. */
const recordedRoom = (
  record: RunRecord | undefined,
  roomIndex: number,
): RecordedRoom | undefined => {
  const room = record?.rooms[roomIndex];
  return room === undefined ? undefined : { order: roomIndex + 1, name: room.name };
};

function cappedRooms(entry: RecentRunEntry): readonly RecordedRoom[] {
  const indices = new Set(
    (entry.report?.entries ?? []).flatMap((reported) =>
      reported.reason === 'searchCapped' && reported.record !== undefined
        ? [reported.record.roomIndex]
        : [],
    ),
  );
  return [...indices]
    .sort((left, right) => left - right)
    .flatMap((roomIndex) => recordedRoom(entry.record, roomIndex) ?? []);
}

function summaryHalt(
  halt: RunImportHalt,
  entry: RecentRunEntry,
): NonNullable<RecentRunSummary['halt']> {
  if (halt.kind === 'cancelled') return halt;
  const room =
    halt.roomIndex === undefined ? undefined : recordedRoom(entry.record, halt.roomIndex);
  return { kind: 'stalled', ...(room === undefined ? {} : { room }) };
}

export function summarizeRecentRun(entry: RecentRunEntry, hasRawSaves = false): RecentRunSummary {
  const importStamp = recentRunImportStamp(entry);
  return {
    id: entry.id,
    profile: entry.profile,
    runCount: entry.runCount,
    attempt: entry.attempt,
    startedAt: entry.startedAt,
    outcome: entry.outcome,
    route: entry.route,
    ...(entry.importKind === undefined ? {} : { importKind: entry.importKind }),
    ...(entry.record === undefined
      ? {}
      : {
          loadout: {
            ...(entry.record.loadout.weapon === undefined
              ? {}
              : { weapon: entry.record.loadout.weapon }),
            ...(entry.record.loadout.aspect === undefined
              ? {}
              : { aspect: entry.record.loadout.aspect.name }),
          },
        }),
    reportCount: entry.report?.entries.length ?? 0,
    hasRecord: entry.record !== undefined,
    hasRawSaves,
    gap: entry.gap === true,
    gameClosed: entry.gameClosed === true,
    modded: entry.modded === true,
    ...(entry.failure === undefined ? {} : { failure: entry.failure }),
    ...(entry.halt === undefined ? {} : { halt: summaryHalt(entry.halt, entry) }),
    cappedRooms: cappedRooms(entry),
    ...(entry.report?.entries.some((reported) => reported.reason === 'recordPredatesEntrySaves')
      ? { olderRecord: true as const }
      : {}),
    searchLevel: entry.searchLevel ?? 0,
    ...(entry.unmetGates === undefined ? {} : { unmetGates: entry.unmetGates }),
    ...(importStamp === undefined ? {} : { importStamp }),
  };
}

export class RecentRunEntryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecentRunEntryError';
  }
}

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isWhole = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0;
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Previous-run flags in their stored shape; the engine checks them against the route on import. */
function isPreviousRuns(value: unknown): value is PreviousRuns {
  if (!isObject(value)) return false;
  const { forcedStoryRooms, forcedToolPoints, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    (forcedStoryRooms === undefined || isStrings(forcedStoryRooms)) &&
    (forcedToolPoints === undefined ||
      (isObject(forcedToolPoints) &&
        Object.values(forcedToolPoints).every(
          (families) =>
            isStrings(families) &&
            families.every((family) => family === 'Shovel' || family === 'Pickaxe'),
        )))
  );
}

/** Reads a stored entry; the record goes through the engine's strict codec. */
export function decodeRecentRunEntry(json: string): RecentRunEntry {
  const value: unknown = JSON.parse(json);
  const fail = (field: string): never => {
    throw new RecentRunEntryError(`recent run ${field} is malformed`);
  };
  if (!isObject(value) || value.entryVersion !== ENTRY_VERSION) return fail('entryVersion');
  const { id, profile, runCount, attempt, startedAt, outcome, route } = value;
  if (typeof id !== 'string' || idStart(id) === undefined) return fail('id');
  if (!isWhole(profile)) return fail('profile');
  if (!isWhole(runCount)) return fail('runCount');
  if (!isWhole(attempt) || attempt === 0) return fail('attempt');
  if (!isWhole(startedAt)) return fail('startedAt');
  if (
    outcome !== 'victory' &&
    outcome !== 'death' &&
    outcome !== 'reset' &&
    outcome !== 'unfinished'
  )
    return fail('outcome');
  if (
    !isObject(route) ||
    !Array.isArray(route.biomes) ||
    !route.biomes.every((biome) => typeof biome === 'string') ||
    typeof route.dream !== 'boolean' ||
    !isWhole(route.rooms) ||
    typeof route.endingRoom !== 'string'
  )
    return fail('route');
  if (value.project !== undefined && typeof value.project !== 'string') return fail('project');
  if (
    value.report !== undefined &&
    (!isObject(value.report) || !Array.isArray(value.report.entries))
  )
    return fail('report');
  if (
    value.importKind !== undefined &&
    value.importKind !== 'complete' &&
    value.importKind !== 'stopped'
  )
    return fail('importKind');
  if (value.gap !== undefined && value.gap !== true) return fail('gap');
  if (value.gameClosed !== undefined && value.gameClosed !== true) return fail('gameClosed');
  if (value.modded !== undefined && value.modded !== true) return fail('modded');
  if (value.failure !== undefined && typeof value.failure !== 'string') return fail('failure');
  const { halt, searchLevel } = value;
  if (
    halt !== undefined &&
    !(
      isObject(halt) &&
      (halt.kind === 'cancelled'
        ? Object.keys(halt).length === 1
        : halt.kind === 'stalled' && (halt.roomIndex === undefined || isWhole(halt.roomIndex)))
    )
  )
    return fail('halt');
  if (searchLevel !== undefined && (!isWhole(searchLevel) || searchLevel === 0))
    return fail('searchLevel');
  const { unmetGates } = value;
  if (
    unmetGates !== undefined &&
    (!Array.isArray(unmetGates) ||
      unmetGates.length === 0 ||
      !unmetGates.every((gate) => PROFILE_GATES.includes(gate as ProfileGate)))
  )
    return fail('unmetGates');
  const { previousRuns } = value;
  if (
    previousRuns !== undefined &&
    !(
      isObject(previousRuns) &&
      Object.keys(previousRuns).length === 2 &&
      isPreviousRuns(previousRuns.set) &&
      isPreviousRuns(previousRuns.recorded)
    )
  )
    return fail('previousRuns');
  return {
    entryVersion: ENTRY_VERSION,
    id,
    profile,
    runCount,
    attempt,
    startedAt,
    outcome,
    route: {
      biomes: route.biomes as string[],
      dream: route.dream,
      rooms: route.rooms,
      endingRoom: route.endingRoom,
    },
    ...(value.record === undefined ? {} : { record: decodeRunRecord(value.record) }),
    ...(value.project === undefined ? {} : { project: value.project }),
    ...(value.report === undefined ? {} : { report: value.report as unknown as RunImportReport }),
    ...(value.importKind === undefined ? {} : { importKind: value.importKind }),
    ...(value.gap === undefined ? {} : { gap: true as const }),
    ...(value.gameClosed === undefined ? {} : { gameClosed: true as const }),
    ...(value.modded === undefined ? {} : { modded: true as const }),
    ...(value.failure === undefined ? {} : { failure: value.failure }),
    ...(halt === undefined
      ? {}
      : {
          halt:
            halt.kind === 'cancelled'
              ? { kind: 'cancelled' as const }
              : {
                  kind: 'stalled' as const,
                  ...(halt.roomIndex === undefined ? {} : { roomIndex: halt.roomIndex as number }),
                },
        }),
    ...(searchLevel === undefined ? {} : { searchLevel }),
    ...(unmetGates === undefined ? {} : { unmetGates: unmetGates as ProfileGate[] }),
    ...(previousRuns === undefined
      ? {}
      : {
          previousRuns: {
            set: previousRuns.set as PreviousRuns,
            recorded: previousRuns.recorded as PreviousRuns,
          },
        }),
  };
}

/** A stored document this planner cannot read, kept on disk and listed as such. */
export interface UnreadableRecentRun {
  readonly id: string;
  readonly reason: string;
}

export interface RecentRunsListing {
  /** Newest start first. */
  readonly entries: readonly RecentRunEntry[];
  readonly unreadable: readonly UnreadableRecentRun[];
}

export interface RecentRunsStore {
  list(): Promise<RecentRunsListing>;
  read(id: string): Promise<RecentRunEntry>;
  /**
   * Stores a run, then drops the oldest starts beyond the limit. A run that
   * started before every kept run of a full store is not written.
   */
  add(entry: RecentRunEntry): Promise<'stored' | 'olderThanKept'>;
  /** Writes a stored run again in place, such as with a rebuilt plan. */
  replace(entry: RecentRunEntry): Promise<void>;
  delete(id: string): Promise<void>;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** A run's raw saves, when they are captured, go with the run. */
export function createRecentRunsStore(
  host: RecentRunsHost,
  limit: number = RECENT_RUNS_LIMIT,
  rawSaves?: Pick<RawSaveCapture, 'delete'>,
): RecentRunsStore {
  const remove = async (id: string) => {
    await host.delete(id);
    await rawSaves?.delete(id);
  };
  const read = async (id: string) => decodeRecentRunEntry(await host.read(id));
  /** Stored ids with a run identity, newest start first; other files never count. */
  const kept = async () =>
    (await host.list())
      .flatMap((id) => {
        const start = idStart(id);
        return start === undefined ? [] : [{ id, start }];
      })
      .sort((left, right) => right.start - left.start || (left.id < right.id ? 1 : -1));
  return Object.freeze({
    async list() {
      const entries: RecentRunEntry[] = [];
      const unreadable: UnreadableRecentRun[] = [];
      for (const { id } of await kept()) {
        try {
          entries.push(await read(id));
        } catch (error) {
          unreadable.push({ id, reason: message(error) });
        }
      }
      return {
        entries: entries.sort((left, right) => right.startedAt - left.startedAt),
        unreadable,
      };
    },
    read,
    async add(entry: RecentRunEntry) {
      const before = (await kept()).filter(({ id }) => id !== entry.id);
      if (before.length >= limit && entry.startedAt < before[limit - 1]!.start)
        return 'olderThanKept';
      await host.write(entry.id, JSON.stringify(entry));
      for (const { id } of (await kept()).slice(limit)) await remove(id);
      return 'stored';
    },
    replace: (entry: RecentRunEntry) => host.write(entry.id, JSON.stringify(entry)),
    delete: remove,
  });
}
