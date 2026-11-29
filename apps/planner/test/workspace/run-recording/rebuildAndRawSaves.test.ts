import {
  parseProjectDocument,
  previousRunsDomain,
  type PreviousRuns,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import type { RecordingSettings } from '@planner/persistence/recordHost';
import { createMemoryRecordHost } from '@planner-test/support/memoryRecordHost';
import { sampleSaveBytes } from '@planner-test/support/syntheticSave';
import {
  createRecordingSessionReducer,
  type RecordingSessionState,
} from '@planner/state/recordingSessionSlice';
import type { PlannerStore } from '@planner/state/store';
import { createRecordingController } from '@planner/workspace/run-recording/recordingController';
import {
  decodeRecentRunEntry,
  type RecentRunEntry,
} from '@planner/workspace/run-recording/recentRuns';
import {
  createInProcessRunImporter,
  RUN_IMPORT_BUDGETS,
  type RunImportBudget,
  type RunImportProgress,
  type RunImporter,
} from '@planner/workspace/run-recording/runImport';
import type {
  RunImportHalt,
  RunImportResult,
} from '@planner/workspace/run-recording/runImportProtocol';
import type { ClosedRun } from '@planner/workspace/run-recording/runRecorder';

/**
 * An importer that builds the record for real, then stops as `halt` says, keeping the record
 * as the worker importer does; it records each budget it was given.
 */
function stoppingImporter(halt: () => RunImportHalt | undefined) {
  const real = createInProcessRunImporter(catalog);
  const budgets: RunImportBudget[] = [];
  const stop = async (result: Promise<RunImportResult>): Promise<RunImportResult> => {
    const done = await result;
    const stopped = halt();
    return stopped === undefined
      ? done
      : {
          kind: 'failed',
          message: `stopped: ${stopped.kind}`,
          ...(done.recordJson === undefined ? {} : { recordJson: done.recordJson }),
          halt: stopped,
        };
  };
  const importer: RunImporter = {
    importRun: (run: ClosedRun, budget) => {
      budgets.push(budget);
      return stop(real.importRun(run, budget));
    },
    importRecord: (json, budget) => {
      budgets.push(budget);
      return stop(real.importRecord(json, budget));
    },
    cancel: () => undefined,
  };
  return { importer, budgets };
}

const RUN_ID = 'p1-1793057328-1002';
const OPENING = ['002', '004', '006', '009', '011'];
const SAVE = 'Profile1_Temp.sav';

/**
 * A recording controller over a memory host that keeps full recordings when `rawSaves` is set.
 * The trimmed captures end at N_Hub, so runs are kept there.
 */
function setup(options: {
  readonly rawSaves: boolean;
  readonly importer?: RunImporter;
  readonly host?: ReturnType<typeof createMemoryRecordHost>;
}) {
  const reducer = createRecordingSessionReducer();
  let state: RecordingSessionState = reducer(undefined, { type: 'init' });
  const dispatch = ((action: Parameters<typeof reducer>[1]) => {
    state = reducer(state, action);
    return action;
  }) as PlannerStore['dispatch'];
  const host = options.host ?? createMemoryRecordHost();
  let settings: RecordingSettings = {
    recordOnOpen: true,
    folder: null,
    keepRawSaves: options.rawSaves,
  };
  const controller = createRecordingController({
    host,
    preference: { read: () => settings, write: (value) => void (settings = value) },
    store: { dispatch },
    importer: options.importer ?? createInProcessRunImporter(catalog),
    prebossRooms: new Map([['N', new Set(['N_Hub'])]]),
    arcanaCards: catalog.arcanaCards.values.map((card) => card.key),
    savedValuePaths: new Map(),
    primaryWeapons: new Set(),
    delay: () => Promise.resolve(),
  });
  const deliver = async (bytes: Uint8Array, modsRunning = false) => {
    host.deliver({ fileName: SAVE, bytes, modsRunning });
    await controller.idle();
  };
  return {
    host,
    controller,
    state: () => state,
    deliver,
    stored: () => decodeRecentRunEntry(host.recentRuns.files.get(RUN_ID)!),
    settings: () => settings,
    rawFiles: (folder: string) => [...(host.rawSaves.folderFiles.get(folder)?.keys() ?? [])],
    /** Plays run 1002's opening, then starts run 1003, which closes it. */
    async playRun(modsRunning = false) {
      await controller.start();
      for (const id of OPENING) await deliver(sampleSaveBytes(`surface-${id}`), modsRunning);
      await deliver(sampleSaveBytes('surface-002', { runCount: 1003 }));
    },
  };
}

describe('rebuilding a stored run', () => {
  it('replaces the plan and report from the stored record and keeps the record', async () => {
    const context = setup({ rawSaves: false });
    await context.playRun();
    const recorded = context.stored();
    expect(recorded.project).toBeDefined();
    context.host.recentRuns.files.set(
      RUN_ID,
      JSON.stringify({ ...recorded, project: '{"stale":true}', report: { entries: [] } }),
    );

    await context.controller.rebuildRun(RUN_ID);

    const rebuilt = context.stored();
    expect(rebuilt.record).toEqual(recorded.record);
    expect(rebuilt.project).toBe(recorded.project);
    expect(rebuilt.report).toEqual(recorded.report);
    expect(rebuilt.importKind).toBe(recorded.importKind);
    expect(context.state().recentRuns).toMatchObject([
      { id: RUN_ID, reportCount: recorded.report!.entries.length },
    ]);
  });

  it('keeps the old plan and reports why when the import fails', async () => {
    const real = createInProcessRunImporter(catalog);
    const context = setup({
      rawSaves: false,
      importer: {
        importRun: (run, budget) => real.importRun(run, budget),
        importRecord: () => Promise.resolve({ kind: 'failed', message: 'the importer broke' }),
        cancel: () => undefined,
      },
    });
    await context.playRun();
    const before = context.host.recentRuns.files.get(RUN_ID);

    await expect(context.controller.rebuildRun(RUN_ID)).rejects.toThrow(
      'Run 1002 could not be rebuilt: the importer broke',
    );
    expect(context.host.recentRuns.files.get(RUN_ID)).toBe(before);
  });

  it('rebuilds from the raw saves when they were kept, without the stored record', async () => {
    const context = setup({ rawSaves: true });
    await context.playRun();
    const recorded = context.stored();
    const { record: _record, project: _project, ...bare } = recorded;
    void [_record, _project];
    context.host.recentRuns.files.set(
      RUN_ID,
      JSON.stringify({ ...bare, failure: 'an older importer failed' }),
    );

    await context.controller.rebuildRun(RUN_ID);

    expect(context.stored()).toEqual(recorded);
  });

  it('keeps the modded mark of a run rebuilt from its raw saves', async () => {
    const context = setup({ rawSaves: true });
    await context.playRun(true);
    const recorded = context.stored();
    expect(recorded).toMatchObject({ modded: true, record: { moddedSession: true } });
    context.host.recentRuns.files.set(RUN_ID, JSON.stringify({ ...recorded, project: '{}' }));

    await context.controller.rebuildRun(RUN_ID);

    expect(context.stored()).toEqual(recorded);
  });

  it('keeps the record of an import that stalled, and retries it with the next budget', async () => {
    let halt: RunImportHalt | undefined = { kind: 'stalled', roomIndex: 2 };
    const { importer, budgets } = stoppingImporter(() => halt);
    const context = setup({ rawSaves: false, importer });
    await context.playRun();
    const stalled = context.stored();
    expect(stalled.record).toBeDefined();
    expect(stalled.project).toBeUndefined();
    expect(stalled).toMatchObject({ halt: { kind: 'stalled', roomIndex: 2 } });
    expect(budgets).toEqual([RUN_IMPORT_BUDGETS[0]]);
    expect(context.state().recentRuns).toMatchObject([
      { hasRecord: true, halt: { kind: 'stalled' }, searchLevel: 0 },
    ]);

    halt = undefined;
    await context.controller.rebuildRun(RUN_ID, 1);

    expect(budgets.at(-1)).toBe(RUN_IMPORT_BUDGETS[1]);
    const rebuilt = context.stored();
    expect(rebuilt.project).toBeDefined();
    expect(rebuilt).toMatchObject({ searchLevel: 1 });
    expect(rebuilt).not.toHaveProperty('failure');
    expect(rebuilt).not.toHaveProperty('halt');
    expect(context.state().importing).toBeNull();
  });

  it('keeps the record of a cancelled import, which a retry imports', async () => {
    let halt: RunImportHalt | undefined = { kind: 'cancelled' };
    const { importer } = stoppingImporter(() => halt);
    const context = setup({ rawSaves: false, importer });
    await context.playRun();
    expect(context.stored()).toMatchObject({ halt: { kind: 'cancelled' } });
    expect(context.stored().record).toBeDefined();

    halt = undefined;
    await context.controller.rebuildRun(RUN_ID);
    expect(context.stored().project).toBeDefined();
  });

  it('stores what a retry of a run without a plan built, its record and why it stopped', async () => {
    let halt: RunImportHalt | undefined = undefined;
    const { importer } = stoppingImporter(() => halt);
    const context = setup({ rawSaves: true, importer });
    await context.playRun();
    const { record: _record, project: _project, report: _report, ...bare } = context.stored();
    void [_record, _project, _report];
    // An earlier import timed out before it kept anything: only the raw saves remain.
    context.host.recentRuns.files.set(
      RUN_ID,
      JSON.stringify({ ...bare, failure: 'The run import took too long.' }),
    );

    halt = { kind: 'stalled', roomIndex: 1 };
    await context.controller.rebuildRun(RUN_ID, 1);

    const stopped = context.stored();
    expect(stopped.record).toBeDefined();
    expect(stopped.project).toBeUndefined();
    expect(stopped).toMatchObject({ halt: { kind: 'stalled', roomIndex: 1 }, searchLevel: 1 });
    expect(context.state().recentRuns).toMatchObject([
      { hasRecord: true, hasRawSaves: true, searchLevel: 1 },
    ]);
  });

  it('keeps the plan when a longer search fails, remembering the search it tried', async () => {
    let halt: RunImportHalt | undefined;
    const { importer } = stoppingImporter(() => halt);
    const context = setup({ rawSaves: false, importer });
    await context.playRun();
    const before = context.stored();

    halt = { kind: 'cancelled' };
    await context.controller.rebuildRun(RUN_ID, 2);
    expect(context.stored()).toEqual(before);

    halt = { kind: 'stalled' };
    await expect(context.controller.rebuildRun(RUN_ID, 2)).rejects.toThrow('stopped: stalled');
    expect(context.stored()).toEqual({ ...before, searchLevel: 2 });
  });

  it('publishes the import underway with its room progress, and clears it once settled', async () => {
    const real = createInProcessRunImporter(catalog);
    let release: (() => void) | undefined;
    let tell: ((progress: RunImportProgress) => void) | undefined;
    const context = setup({
      rawSaves: false,
      importer: {
        importRun: (run, budget) => real.importRun(run, budget),
        importRecord: (json, budget, onProgress) =>
          new Promise<RunImportResult>((resolve) => {
            tell = onProgress;
            release = () => void real.importRecord(json, budget).then(resolve);
          }),
        cancel: () => undefined,
      },
    });
    await context.playRun();
    const rebuilt = context.controller.rebuildRun(RUN_ID, 1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(context.state().importing).toEqual({
      id: RUN_ID,
      runCount: 1002,
      searchLevel: 1,
      rooms: null,
      roomIndex: null,
    });
    tell!({ rooms: 9, roomIndex: 3 });
    expect(context.state().importing).toMatchObject({ rooms: 9, roomIndex: 3 });
    release!();
    await rebuilt;
    expect(context.state().importing).toBeNull();
  });

  it('falls back to the stored record when the run has no raw saves', async () => {
    const context = setup({ rawSaves: true });
    await context.playRun();
    const recorded = context.stored();
    context.host.rawSaves.folderFiles.delete(RUN_ID);
    context.host.recentRuns.files.set(
      RUN_ID,
      JSON.stringify({ ...recorded, project: '{"stale":true}' }),
    );

    await context.controller.rebuildRun(RUN_ID);

    expect(context.stored().project).toBe(recorded.project);
  });
});

describe('rebuilding with set previous-run flags', () => {
  /** The real importer, noting the previous-run flags each import was given. */
  function flagsImporter() {
    const real = createInProcessRunImporter(catalog);
    const given: (PreviousRuns | undefined)[] = [];
    const importer: RunImporter = {
      importRun: (run, budget, onProgress, previousRuns) => {
        given.push(previousRuns);
        return real.importRun(run, budget, onProgress, previousRuns);
      },
      importRecord: (json, budget, onProgress, previousRuns) => {
        given.push(previousRuns);
        return real.importRecord(json, budget, onProgress, previousRuns);
      },
      cancel: () => undefined,
    };
    return { importer, given };
  }
  const plannedFlags = (entry: RecentRunEntry) =>
    parseProjectDocument(entry.project!, catalog).route.previousRuns;

  it.each([false, true])(
    'imports with the set flags, keeps them for the next retry and returns to the record’s on request (raw saves %s)',
    async (rawSaves) => {
      const { importer, given } = flagsImporter();
      const context = setup({ rawSaves, importer });
      await context.playRun();
      const recorded = context.stored();
      const recordedFlags = plannedFlags(recorded) ?? {};
      const route = parseProjectDocument(recorded.project!, catalog).route;
      const [point] = previousRunsDomain(catalog, route).toolPoints;
      const set: PreviousRuns = { forcedToolPoints: { [point!.biomeKey]: ['Pickaxe'] } };
      expect(recordedFlags).not.toEqual(set);
      const choice = { set, recorded: recordedFlags };

      await context.controller.rebuildRun(RUN_ID, 0, choice);
      expect(given.at(-1)).toEqual(set);
      expect(context.stored().previousRuns).toEqual(choice);
      expect(plannedFlags(context.stored())).toEqual(set);

      // A retry without a choice takes the flags the run was last imported with.
      await context.controller.rebuildRun(RUN_ID);
      expect(given.at(-1)).toEqual(set);
      expect(context.stored().previousRuns).toEqual(choice);

      await context.controller.rebuildRun(RUN_ID, 0, 'recorded');
      expect(given.at(-1)).toBeUndefined();
      expect(context.stored()).toEqual(recorded);
    },
  );
});

describe('raw save capture', () => {
  it('keeps an open run’s saves, moves them to the kept run and deletes them with it', async () => {
    const context = setup({ rawSaves: true });
    await context.controller.start();
    for (const id of OPENING) await context.deliver(sampleSaveBytes(`surface-${id}`));
    const opening = context.rawFiles('open-p1');
    expect(opening[0]).toBe(`000-${SAVE}`);
    expect(opening.length).toBeGreaterThan(1);
    expect(context.host.rawSaves.folderFiles.get('open-p1')!.get(`000-${SAVE}`)).toEqual(
      sampleSaveBytes('surface-002'),
    );

    await context.deliver(sampleSaveBytes('surface-002', { runCount: 1003 }));
    // Run 1002's saves went with it; run 1003's start begins a fresh folder.
    expect(context.rawFiles(RUN_ID)).toEqual(opening);
    expect(context.rawFiles('open-p1')).toEqual([`000-${SAVE}`]);

    await context.controller.deleteRun(RUN_ID);
    expect(context.host.rawSaves.folderFiles.has(RUN_ID)).toBe(false);
  });

  it('deletes the raw saves of a run rolling off the limit', async () => {
    const context = setup({ rawSaves: true });
    // Twenty older runs fill the store; the oldest has raw saves.
    for (let index = 0; index < 20; index += 1)
      context.host.recentRuns.files.set(`p1-${1_000 + index}-${index}`, '{}');
    await context.host.rawSaves.write('p1-1000-0', `000-${SAVE}`, Uint8Array.of(1));
    await context.playRun();
    expect(context.host.recentRuns.files.has('p1-1000-0')).toBe(false);
    expect(context.host.rawSaves.folderFiles.has('p1-1000-0')).toBe(false);
    expect(context.rawFiles(RUN_ID).length).toBeGreaterThan(0);
  });

  it('deletes the raw saves of a run below the threshold', async () => {
    const context = setup({ rawSaves: true });
    await context.controller.start();
    await context.deliver(sampleSaveBytes('surface-002'));
    await context.deliver(sampleSaveBytes('surface-002', { runCount: 1003 }));
    expect([...context.host.rawSaves.folderFiles.keys()]).toEqual(['open-p1']);
    expect(context.host.recentRuns.files.has(RUN_ID)).toBe(false);
  });

  it('removes raw saves of runs neither stored nor open when recording starts', async () => {
    const host = createMemoryRecordHost();
    await host.rawSaves.write('open-p4', `000-${SAVE}`, Uint8Array.of(1));
    await host.rawSaves.write('p9-1-1', `000-${SAVE}`, Uint8Array.of(1));
    const context = setup({ rawSaves: true, host });
    await context.playRun();
    expect([...host.rawSaves.folderFiles.keys()].sort()).toEqual(['open-p1', RUN_ID]);
  });

  it('is kept by a composition only while the setting is on', async () => {
    for (const keepRawSaves of [true, false]) {
      const host = createMemoryRecordHost();
      const application = createApplication({
        devBuild: true,
        recordHost: host,
        recordingPreference: {
          read: () => ({ recordOnOpen: false, folder: null, keepRawSaves }),
          write: () => undefined,
        },
        runImporter: createInProcessRunImporter(catalog),
      });
      await application.startupReady;
      await application.recording!.setEnabled(true);
      for (const id of OPENING) {
        host.deliver({ fileName: SAVE, bytes: sampleSaveBytes(`surface-${id}`) });
        await application.recording!.idle();
      }
      // Run 1002 is below the catalog's Preboss threshold, so it closes without being kept.
      host.deliver({ fileName: SAVE, bytes: sampleSaveBytes('surface-002', { runCount: 1003 }) });
      await application.recording!.idle();
      expect(application.store.getState().recordingSession.status).toMatchObject({
        kind: 'runOpen',
      });
      expect([...host.rawSaves.folderFiles.keys()]).toEqual(keepRawSaves ? ['open-p1'] : []);
      application.dispose();
    }
  });

  it('starts keeping from the next run and lets the open run finish when turned off', async () => {
    const context = setup({ rawSaves: false });
    await context.controller.start();
    await context.deliver(sampleSaveBytes('surface-002'));
    context.controller.setKeepRawSaves(true);
    expect(context.settings()).toEqual({ recordOnOpen: true, folder: null, keepRawSaves: true });
    for (const id of OPENING.slice(1)) await context.deliver(sampleSaveBytes(`surface-${id}`));
    // Run 1002 began before the setting, so none of its saves are kept.
    expect(context.host.rawSaves.folderFiles.size).toBe(0);

    await context.deliver(sampleSaveBytes('surface-002', { runCount: 1003 }));
    expect(context.host.recentRuns.files.has(RUN_ID)).toBe(true);
    expect(context.host.rawSaves.folderFiles.has(RUN_ID)).toBe(false);
    expect(context.rawFiles('open-p1')).toEqual([`000-${SAVE}`]);

    context.controller.setKeepRawSaves(false);
    expect(context.controller.keepsRawSaves()).toBe(false);
    await context.deliver(sampleSaveBytes('surface-004', { runCount: 1003 }));
    // Run 1003 keeps the choice it started with.
    expect(context.rawFiles('open-p1')).toEqual([`000-${SAVE}`, `001-${SAVE}`]);
    await context.deliver(sampleSaveBytes('surface-002', { runCount: 1004 }));
    expect(context.host.rawSaves.folderFiles.has('open-p1')).toBe(false);
  });

  it('goes on keeping an open run’s saves after a restart', async () => {
    const host = createMemoryRecordHost();
    const first = setup({ rawSaves: true, host });
    await first.controller.start();
    await first.deliver(sampleSaveBytes('surface-002'));
    first.controller.dispose();

    const second = setup({ rawSaves: false, host });
    await second.controller.start();
    await second.deliver(sampleSaveBytes('surface-004'));
    expect(second.rawFiles('open-p1')).toEqual([`000-${SAVE}`, `001-${SAVE}`]);
  });

  it('clears the stored runs’ raw saves only, never the runs or an open run’s saves', async () => {
    const context = setup({ rawSaves: true });
    await context.playRun();
    await context.host.rawSaves.write('open-p2', `000-${SAVE}`, Uint8Array.of(1));
    const documents = [...context.host.recentRuns.files.keys()].sort();
    expect([...context.host.rawSaves.folderFiles.keys()].sort()).toEqual([
      'open-p1',
      'open-p2',
      RUN_ID,
    ]);
    const before = await context.controller.rawSavesSize();

    await context.controller.clearRawSaves();

    expect([...context.host.rawSaves.folderFiles.keys()].sort()).toEqual(['open-p1', 'open-p2']);
    expect([...context.host.recentRuns.files.keys()].sort()).toEqual(documents);
    expect(documents).toContain(RUN_ID);
    expect(await context.controller.rawSavesSize()).toBeLessThan(before);
    // The cleared run rebuilds from its record.
    await context.controller.rebuildRun(RUN_ID);
    await context.controller.revealRawSaves();
    expect(context.host.rawSaves.reveals()).toBe(1);
  });
});
