import {
  decodeRunRecord,
  encodeRunRecord,
  type RunRecordSavedValuePaths,
} from '@run-planner/run-import/run-record';

import type {
  RecordHost,
  RecordingPreference,
  SaveFileDelivery,
  WatchedSave,
} from '@planner/persistence/recordHost';
import {
  recentRunsLoaded,
  recordingProblemReported,
  recordingStatusChanged,
  runImportProgressed,
  type RecordingStatus,
} from '@planner/state/recordingSessionSlice';
import type { PlannerStore } from '@planner/state/store';
import {
  createRecentRunsStore,
  RECENT_RUNS_LIMIT,
  recentRunEntry,
  recentRunId,
  refusedRunEntry,
  summarizeRecentRun,
  type RecentRunEntry,
  type RecentRunPreviousRuns,
} from './recentRuns';
import { createOpenRunStore } from './openRuns';
import { unmetProfileGates } from './profileGates';
import { createRawSaveCapture } from './rawSaves';
import { RUN_IMPORT_BUDGETS, type RunImporter, type RunImportProgress } from './runImport';
import {
  abandonOpenRuns,
  advanceRecorder,
  EMPTY_RECORDER,
  observeSave,
  reachesFirstPreboss,
  restoreOpenRuns,
  type OpenRun,
  type ClosedRun,
  type RecorderState,
  type RunAttempt,
  type RecorderStep,
  type SaveObservation,
} from './runRecorder';
import { SaveFileError } from './saveFile';

/** Re-reads of a save whose read raced the game's write. */
const SAVE_READ_ATTEMPTS = 4;
const SAVE_REREAD_DELAY_MS = 100;

export interface RecordingController {
  /** Reads the stored runs and starts watching when recording starts with the app. */
  start(): Promise<void>;
  /** Starts or stops watching for this session; the app's next start follows `recordsOnOpen`. */
  setEnabled(enabled: boolean): Promise<void>;
  /** Whether recording starts when the app opens. */
  recordsOnOpen(): boolean;
  setRecordOnOpen(on: boolean): void;
  /** Watches `folder` instead of the discovered save folder; null returns to discovery. */
  setFolder(folder: string | null): Promise<void>;
  /**
   * The folder recording watches: the chosen one, else the one found on this computer; with
   * the user's home folder, which it is shown relative to.
   */
  saveFolder(): Promise<{
    readonly folder: string | null;
    readonly chosen: boolean;
    readonly home: string | null;
  }>;
  /** Asks for a save folder and watches it; nothing changes when the user cancels. */
  chooseFolder(): Promise<void>;
  readRun(id: string): Promise<RecentRunEntry>;
  /** Deletes a stored run; resolves with it for Undo, or null when it could not be read. */
  deleteRun(id: string): Promise<RecentRunEntry | null>;
  /** Writes a deleted run back. */
  restoreRun(entry: RecentRunEntry): Promise<void>;
  /**
   * Imports a stored run again with the current importer, within the import budget at
   * `searchLevel`, from its raw saves when they were captured, else from its record. A run
   * with a plan keeps it unless the import succeeds, and rejects with the reason unless it
   * was cancelled; a run without one keeps the new failure and the record it built. The
   * route takes `previousRuns` when given, the record's history after `'recorded'`, else the
   * flags the run was last imported with; the run keeps them with its new plan.
   */
  rebuildRun(
    id: string,
    searchLevel?: number,
    previousRuns?: RecentRunPreviousRuns | 'recorded',
  ): Promise<void>;
  /** Stops the import underway, which keeps the record it built. */
  cancelImport(): void;
  /** Whether each run started from now on keeps every save it was recorded from. */
  keepsRawSaves(): boolean;
  /** A run being recorded keeps the choice it started with. */
  setKeepRawSaves(keep: boolean): void;
  /** The bytes of every kept raw save. */
  rawSavesSize(): Promise<number>;
  revealRawSaves(): Promise<void>;
  /** Deletes the stored runs' raw saves; the runs themselves and open runs' saves stay. */
  clearRawSaves(): Promise<void>;
  /** Settles once every delivered save has been handled. */
  idle(): Promise<void>;
  dispose(): void;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Feeds delivered saves, in arrival order, through the run recorder; a closed
 * run that reached its first biome's Preboss is imported and stored, unless
 * its profile fails a gate, when only the failed gates are stored.
 */
export function createRecordingController(options: {
  readonly host: RecordHost;
  readonly preference: RecordingPreference;
  readonly store: Pick<PlannerStore, 'dispatch'>;
  readonly importer: RunImporter;
  readonly prebossRooms: ReadonlyMap<string, ReadonlySet<string>>;
  /** The catalog's Arcana card names, every one of which a recorded profile must own at rank III. */
  readonly arcanaCards: readonly string[];
  /** The trait-table values each save keeps for the run record. */
  readonly savedValuePaths: RunRecordSavedValuePaths;
  /** The catalog's weapon names, which pick the hero's primary weapon out of `Hero.Weapons`. */
  readonly primaryWeapons: ReadonlySet<string>;
  readonly delay?: (ms: number) => Promise<void>;
}): RecordingController {
  const {
    host,
    preference,
    store,
    importer,
    prebossRooms,
    arcanaCards,
    savedValuePaths,
    primaryWeapons,
  } = options;
  const delay =
    options.delay ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const capture = createRawSaveCapture(host.rawSaves);
  /** Profiles whose open run keeps its raw saves. */
  const capturing = new Set<number>();
  const recentRuns = createRecentRunsStore(host.recentRuns, RECENT_RUNS_LIMIT, capture);
  const openRuns = createOpenRunStore(host.recentRuns);
  let recorder: RecorderState = EMPTY_RECORDER;
  /** Each profile's attempt memory as last written to the store. */
  const savedAttempts = new Map<number, RunAttempt>();
  let folder: string | null = null;
  /** Whether recording is on this session, watching or failed to watch. */
  let enabled = false;
  /** Bumped whenever the watch starts or stops, so deliveries of an earlier watch are dropped. */
  let generation = 0;
  let queue: Promise<void> = Promise.resolve();
  let disposed = false;

  const enqueue = (task: () => Promise<void>) => {
    queue = queue.then(task).catch((error: unknown) => {
      store.dispatch(recordingProblemReported(message(error)));
    });
    return queue;
  };
  /** Runs after every queued save, like one, but settles with the task's own outcome. */
  const exclusive = (task: () => Promise<void>) => {
    const done = queue.then(task);
    queue = done.catch(() => undefined);
    return done;
  };
  const publish = (status: RecordingStatus) => store.dispatch(recordingStatusChanged(status));
  const publishWatching = () => {
    if (folder === null) return;
    const runs = [...recorder.runs.values()].map((run) => ({
      profile: run.profile,
      rooms: run.checkpoints.filter((save) => save.kind === 'entry').length,
    }));
    publish(runs.length === 0 ? { kind: 'watching', folder } : { kind: 'runOpen', folder, runs });
  };
  const report = (problem: string) => store.dispatch(recordingProblemReported(problem));
  /** A raw-save failure is reported; recording goes on without those bytes. */
  const raw = async (task: () => Promise<void>) => {
    try {
      await task();
    } catch (error) {
      report(`Raw saves could not be kept: ${message(error)}`);
    }
  };
  /** The closed run's raw saves, when it kept them, go with it: kept as `id`, or dropped. */
  const settleRaw = async (profile: number, id: string | null) => {
    if (!capturing.delete(profile)) return;
    await raw(() => (id === null ? capture.discard(profile) : capture.keep(profile, id)));
  };
  const reloadRuns = async () => {
    const listing = await recentRuns.list();
    // Stored runs' raw saves sit in folders named by their run ids.
    const rawFolders = new Set(await host.rawSaves.folders().catch(() => []));
    store.dispatch(
      recentRunsLoaded({
        runs: listing.entries.map((entry) => summarizeRecentRun(entry, rawFolders.has(entry.id))),
        unreadable: listing.unreadable,
      }),
    );
  };
  /** Publishes the import of run `id` at `searchLevel` as it goes; null once it settles. */
  const progress = (id: string, runCount: number, searchLevel: number) => {
    const publishProgress = (shown: RunImportProgress | null) =>
      store.dispatch(
        runImportProgressed({
          id,
          runCount,
          searchLevel,
          rooms: shown?.rooms ?? null,
          roomIndex: shown?.roomIndex ?? null,
        }),
      );
    publishProgress(null);
    return publishProgress;
  };
  const settled = () => store.dispatch(runImportProgressed(null));

  /** Runs whose store write failed; each later step writes them again. */
  let unsaved: RecentRunEntry[] = [];
  /** Whether the run is kept, now or once a later write succeeds. */
  const write = async (entry: RecentRunEntry): Promise<boolean> => {
    try {
      if ((await recentRuns.add(entry)) === 'stored') return true;
      report(`Run ${entry.runCount} started before every kept run, so it was not kept.`);
      return false;
    } catch (error) {
      unsaved.push(entry);
      report(`Run ${entry.runCount} could not be saved yet: ${message(error)}`);
      return true;
    }
  };
  const writeUnsaved = async () => {
    const waiting = unsaved;
    unsaved = [];
    for (const entry of waiting) await write(entry);
  };

  /** Imports and stores each closed run that reached its first Preboss, one failure at a time. */
  const keep = async (runs: readonly ClosedRun[]) => {
    const retried = unsaved.length > 0;
    await writeUnsaved();
    let stored = retried;
    for (const run of runs) {
      if (!reachesFirstPreboss(prebossRooms, run)) {
        await settleRaw(run.profile, null);
        continue;
      }
      stored = true;
      const gates = unmetProfileGates(run, arcanaCards);
      if (gates.length > 0) {
        await write(refusedRunEntry(run, gates));
        await settleRaw(run.profile, null);
        continue;
      }
      let kept = false;
      try {
        if (folder !== null) publish({ kind: 'importing', folder });
        const result = await importer
          .importRun(run, RUN_IMPORT_BUDGETS[0]!, progress(recentRunId(run), run.runCount, 0))
          .catch((error: unknown) => ({ kind: 'failed' as const, message: message(error) }))
          .finally(settled);
        kept = await write(recentRunEntry(run, result));
      } catch (error) {
        report(`Run ${run.runCount} could not be kept: ${message(error)}`);
      }
      await settleRaw(run.profile, kept ? recentRunId(run) : null);
    }
    if (stored) await reloadRuns().catch((error: unknown) => report(message(error)));
  };

  /** The save's observation and the bytes it was read from, after any re-read. */
  const observe = async (
    delivery: SaveFileDelivery,
  ): Promise<{ readonly observation: SaveObservation | undefined; readonly bytes: Uint8Array }> => {
    let bytes = delivery.bytes;
    for (let attempt = 1; ; attempt += 1) {
      try {
        return {
          observation: observeSave(delivery.fileName, bytes, savedValuePaths, primaryWeapons),
          bytes,
        };
      } catch (error) {
        if (!(error instanceof SaveFileError) || attempt >= SAVE_READ_ATTEMPTS) throw error;
      }
      await delay(SAVE_REREAD_DELAY_MS);
      bytes = await host.readSave(delivery.fileName);
    }
  };

  /**
   * Keeps each profile's open run on disk for a restart; a closed run's
   * document goes only once the run has been kept, so a crash mid-import
   * restores it.
   */
  const persist = async (
    before: ReadonlyMap<number, OpenRun>,
    after: ReadonlyMap<number, OpenRun>,
  ) => {
    for (const profile of new Set([...before.keys(), ...after.keys()])) {
      const run = after.get(profile);
      if (run === before.get(profile)) continue;
      try {
        if (run === undefined) await openRuns.remove(profile);
        else await openRuns.save(run);
      } catch (error) {
        report(
          `The run being recorded on profile ${profile} could not be kept for a restart: ${message(error)}`,
        );
      }
    }
    // A memory whose write failed is written again at the next save.
    for (const [profile, attempt] of recorder.attempts) {
      if (savedAttempts.get(profile) === attempt) continue;
      try {
        await openRuns.saveAttempt(profile, attempt);
        savedAttempts.set(profile, attempt);
      } catch (error) {
        report(`The attempt count on profile ${profile} could not be kept: ${message(error)}`);
      }
    }
  };

  const advance = async (step: RecorderStep) => {
    const before = recorder.runs;
    const unsupportedBefore = recorder.unsupported;
    recorder = step.state;
    for (const [profile, version] of recorder.unsupported)
      if (unsupportedBefore.get(profile) !== version)
        report(
          `Profile ${profile} uses a save format (version ${version.toString(16)}) that is not supported yet, so its run is not recorded.`,
        );
    await keep(step.closed);
    await persist(before, recorder.runs);
  };

  /** The stored run rebuilt from its raw saves: decoded, folded and imported as when recorded. */
  const rebuildFromSaves = async (
    entry: RecentRunEntry,
    searchLevel: number,
    previousRuns: RecentRunPreviousRuns | undefined,
    onProgress: (shown: RunImportProgress) => void,
  ): Promise<RecentRunEntry | undefined> => {
    const saves = await capture.read(entry.id);
    if (saves.length === 0) return undefined;
    let state: RecorderState = EMPTY_RECORDER;
    const closed: ClosedRun[] = [];
    for (const save of saves) {
      const observation = observeSave(save.fileName, save.bytes, savedValuePaths, primaryWeapons);
      if (observation === undefined) continue;
      const step = advanceRecorder(state, observation);
      state = step.state;
      closed.push(...step.closed);
    }
    closed.push(...abandonOpenRuns(state).closed);
    const found = closed.find((run) => recentRunId(run) === entry.id);
    if (found === undefined) throw new Error('its raw saves do not hold this run');
    // The saves alone cannot show the attempt number, how a reset run ended or whether mods ran.
    const run: ClosedRun = {
      ...found,
      attempt: entry.attempt,
      outcome: entry.outcome,
      ...(entry.modded === true ? { modded: true as const } : {}),
    };
    const budget = RUN_IMPORT_BUDGETS[searchLevel]!;
    return recentRunEntry(
      run,
      await importer.importRun(run, budget, onProgress, previousRuns?.set),
      searchLevel,
      previousRuns,
    );
  };

  const rebuildFromRecord = async (
    entry: RecentRunEntry,
    searchLevel: number,
    previousRuns: RecentRunPreviousRuns | undefined,
    onProgress: (shown: RunImportProgress) => void,
  ): Promise<RecentRunEntry> => {
    if (entry.record === undefined) throw new Error('it has no record');
    const budget = RUN_IMPORT_BUDGETS[searchLevel]!;
    const result = await importer.importRecord(
      encodeRunRecord(entry.record),
      budget,
      onProgress,
      previousRuns?.set,
    );
    const {
      project: _project,
      report: _report,
      importKind: _importKind,
      failure: _failure,
      halt: _halt,
      searchLevel: _searchLevel,
      previousRuns: _previousRuns,
      ...kept
    } = entry;
    void [_project, _report, _importKind, _failure, _halt, _searchLevel, _previousRuns];
    return {
      ...kept,
      ...(result.recordJson === undefined
        ? {}
        : { record: decodeRunRecord(JSON.parse(result.recordJson)) }),
      ...(result.kind === 'imported'
        ? { project: result.projectJson, report: result.report, importKind: result.importKind }
        : { failure: result.message, ...(result.halt === undefined ? {} : { halt: result.halt }) }),
      ...(searchLevel === 0 ? {} : { searchLevel }),
      ...(previousRuns === undefined ? {} : { previousRuns }),
    };
  };

  const stopHost = () => host.stop().catch((error: unknown) => report(message(error)));

  /**
   * Where a delivered save goes among the raw saves: an open run's save is added before the
   * step, so a run it ends takes it along; a run start's begins its folder after the step has
   * moved the ended run's away.
   */
  const rawPlacement = (
    observation: SaveObservation,
    step: RecorderStep,
  ): 'before' | 'start' | undefined => {
    if (observation.kind !== 'checkpoint') return undefined;
    const { profile, checkpoint } = observation;
    if (step.closed.some((run) => run.profile === profile && run.end === checkpoint))
      return 'before';
    const open = step.state.runs.get(profile);
    const previous = recorder.runs.get(profile);
    if (open === undefined || open === previous) return undefined;
    return previous === undefined || step.closed.some((run) => run.profile === profile)
      ? 'start'
      : 'before';
  };

  const deliver = (watch: number) => (delivery: WatchedSave) => {
    void enqueue(async () => {
      if (watch !== generation) return;
      let observation: SaveObservation | undefined;
      let bytes: Uint8Array;
      try {
        ({ observation, bytes } = await observe(delivery));
      } catch (error) {
        report(`${delivery.fileName} could not be read: ${message(error)}`);
        return;
      }
      if (observation === undefined || watch !== generation) return;
      const step = advanceRecorder(recorder, observation, delivery.modsRunning);
      const placement = rawPlacement(observation, step);
      const { profile } = observation;
      const kept = { fileName: delivery.fileName, bytes };
      if (placement === 'before' && capturing.has(profile))
        await raw(() => capture.append(profile, kept, false));
      await advance(step);
      if (placement === 'start') {
        if (preference.read().keepRawSaves) {
          capturing.add(profile);
          await raw(() => capture.append(profile, kept, true));
        } else await raw(() => capture.discard(profile));
      }
      // A stop or restart while this save was imported owns the status and the watch.
      if (watch !== generation) return;
      publishWatching();
    });
  };

  const stopWatching = async () => {
    generation += 1;
    folder = null;
    await stopHost();
    // Stopping ends the runs being recorded where their saves stop, as they stand once
    // every earlier save has been handled.
    await enqueue(async () => {
      await advance(abandonOpenRuns(recorder));
      recorder = { ...EMPTY_RECORDER, attempts: recorder.attempts };
    });
  };

  const startWatching = async (chosen: string | null) => {
    await stopWatching();
    const watch = generation;
    store.dispatch(recordingProblemReported(null));
    // Runs being recorded when the planner last closed continue before the first poll.
    await enqueue(async () => {
      if (watch !== generation) return;
      const restored = await openRuns.restore();
      for (const problem of restored.problems) report(problem);
      recorder = restoreOpenRuns(recorder, restored.runs, restored.attempts);
      // A memory raised from an open run is written at the next save.
      for (const [profile, attempt] of restored.attempts) savedAttempts.set(profile, attempt);
      // Raw saves left by a run that is neither stored nor still open go; an open run that
      // was keeping its saves goes on keeping them.
      capturing.clear();
      await raw(async () => {
        await capture.prune(
          new Set([...(await host.recentRuns.list()), ...unsaved.map((entry) => entry.id)]),
          new Set(recorder.runs.keys()),
        );
        for (const profile of recorder.runs.keys())
          if (await capture.holds(profile)) capturing.add(profile);
      });
    });
    if (watch !== generation) return;
    try {
      const watched = await host.start(chosen, deliver(watch), (problem) => {
        if (watch === generation) report(problem);
      });
      if (watch !== generation || disposed) return;
      folder = watched;
      publishWatching();
    } catch (error) {
      publish({ kind: 'error', message: message(error) });
    }
  };

  return Object.freeze({
    async start() {
      await reloadRuns().catch((error: unknown) => {
        store.dispatch(recordingProblemReported(message(error)));
      });
      const saved = preference.read();
      if (saved.recordOnOpen) {
        enabled = true;
        await startWatching(saved.folder);
      }
    },
    async setEnabled(on: boolean) {
      enabled = on;
      if (on) await startWatching(preference.read().folder);
      else {
        await stopWatching();
        publish({ kind: 'off' });
      }
    },
    async setFolder(chosen: string | null) {
      const saved = preference.read();
      preference.write({ ...saved, folder: chosen });
      if (enabled) await startWatching(chosen);
    },
    async saveFolder() {
      const chosen = preference.read().folder;
      const home = await host.homeFolder();
      return chosen === null
        ? { folder: await host.discoverFolder(), chosen: false, home }
        : { folder: chosen, chosen: true, home };
    },
    async chooseFolder() {
      const saved = preference.read();
      const picked = await host.chooseFolder(saved.folder ?? (await host.discoverFolder()));
      if (picked === null) return;
      preference.write({ ...saved, folder: picked });
      if (enabled) await startWatching(picked);
    },
    readRun: (id: string) => recentRuns.read(id),
    async deleteRun(id: string) {
      const entry = await recentRuns.read(id).catch(() => null);
      await recentRuns.delete(id);
      await reloadRuns();
      return entry;
    },
    async restoreRun(entry: RecentRunEntry) {
      await write(entry);
      await reloadRuns();
    },
    rebuildRun: (id: string, searchLevel = 0, previousRuns?: RecentRunPreviousRuns | 'recorded') =>
      exclusive(async () => {
        const level = Math.min(Math.max(searchLevel, 0), RUN_IMPORT_BUDGETS.length - 1);
        const entry = await recentRuns.read(id);
        const flags =
          previousRuns === 'recorded' ? undefined : (previousRuns ?? entry.previousRuns);
        const failed = (reason: string, cause?: unknown) =>
          new Error(`Run ${entry.runCount} could not be rebuilt: ${reason}`, { cause });
        const onProgress = progress(entry.id, entry.runCount, level);
        let rebuilt: RecentRunEntry;
        try {
          rebuilt =
            (await rebuildFromSaves(entry, level, flags, onProgress)) ??
            (await rebuildFromRecord(entry, level, flags, onProgress));
        } catch (error) {
          throw failed(message(error), error);
        } finally {
          settled();
        }
        if (rebuilt.project === undefined && entry.project !== undefined) {
          if (rebuilt.halt?.kind === 'cancelled') return;
          // The plan stays; the run remembers the longer search it tried.
          if (level > (entry.searchLevel ?? 0)) {
            await recentRuns.replace({ ...entry, searchLevel: level });
            await reloadRuns();
          }
          throw failed(rebuilt.failure ?? 'the import failed');
        }
        if (rebuilt.record === undefined && entry.record !== undefined)
          rebuilt = { ...rebuilt, record: entry.record };
        await recentRuns.replace(rebuilt);
        await reloadRuns();
      }),
    cancelImport: () => importer.cancel(),
    recordsOnOpen: () => preference.read().recordOnOpen,
    setRecordOnOpen(on: boolean) {
      preference.write({ ...preference.read(), recordOnOpen: on });
    },
    keepsRawSaves: () => preference.read().keepRawSaves,
    setKeepRawSaves(keep: boolean) {
      preference.write({ ...preference.read(), keepRawSaves: keep });
    },
    rawSavesSize: () => host.rawSaves.size(),
    revealRawSaves: () => host.rawSaves.reveal(),
    // After every queued save, so a run being kept has its saves moved first.
    clearRawSaves: () => exclusive(() => capture.clear()),
    idle: () => queue,
    dispose() {
      disposed = true;
      generation += 1;
      // The window is closing; the host drops its watch with it.
      void host.stop().catch(() => undefined);
    },
  });
}
