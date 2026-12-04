// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, screen, waitFor, within } from '@testing-library/react';
import {
  createProjectAddress,
  createProjectDocument,
  encodeProjectDocument,
  type PreviousRuns,
} from '@run-planner/engine/authored-project';
import { decodeRunRecord, encodeRunRecord } from '@run-planner/run-import/run-record';
import { catalog } from '@run-planner/hades2-catalog';
import { createGoldenFGHProject } from '@run-planner/test-fixtures/underworld';
import { afterEach, describe, expect, it } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import { viewChanged } from '@planner/state/librarySessionSlice';
import type { RecordingPreference, RecordingSettings } from '@planner/persistence/recordHost';
import { recordingStatusChanged, runImportProgressed } from '@planner/state/recordingSessionSlice';
import { authoredProjectCommandDispatched } from '@planner/state/projectWorkspaceSlice';
import { recentRunCopyKey } from '@planner/projections/recentRunsHome';
import {
  RUN_IMPORT_BUDGETS,
  type RunImportBudget,
  type RunImporter,
  type RunImportProgress,
} from '@planner/workspace/run-recording/runImport';
import type { RunImportResult } from '@planner/workspace/run-recording/runImportProtocol';
import {
  recentRunImportStamp,
  type RecentRunEntry,
} from '@planner/workspace/run-recording/recentRuns';
import { renderPlannerForInteraction } from '@planner-test/fixtures/renderPlanner';
import { createMemoryProjectLibrary } from '@planner-test/support/memoryProjectLibrary';
import { createMemoryRecordHost } from '@planner-test/support/memoryRecordHost';

const record = decodeRunRecord(
  JSON.parse(
    readFileSync(
      resolve(
        import.meta.dirname,
        '../../../../../packages/run-import/test/run-record/fixtures/underworld-933.run-record.json',
      ),
      'utf8',
    ),
  ),
);

const NOW_SECONDS = Math.floor(Date.now() / 1000);

const victory: RecentRunEntry = {
  entryVersion: 1,
  id: `p2-${NOW_SECONDS - 3_600}-933`,
  profile: 2,
  runCount: 933,
  attempt: 1,
  startedAt: NOW_SECONDS - 3_600,
  outcome: 'victory',
  route: { biomes: ['F', 'G', 'H', 'I'], dream: false, rooms: 41, endingRoom: 'I_Boss01' },
  record,
  project: encodeProjectDocument(createGoldenFGHProject()),
  report: {
    entries: [
      { area: 'doors', reason: 'assumption', record: { roomIndex: 2, visit: 1 } },
      { area: 'traitOffer', reason: 'notInRecord', record: { roomIndex: 1, visit: 1 } },
    ],
  },
  importKind: 'complete',
};

const reset: RecentRunEntry = {
  entryVersion: 1,
  id: `p2-${NOW_SECONDS - 7_200}-1002`,
  profile: 2,
  runCount: 1002,
  attempt: 2,
  startedAt: NOW_SECONDS - 7_200,
  outcome: 'reset',
  route: { biomes: ['F'], dream: false, rooms: 9, endingRoom: 'F_PreBoss01' },
  failure: 'room 3 has no entry save',
};

/** The header control's name: its label, then what a click does. */
const controlName = (label: string, action: string) => `${label}. ${action}`;

/** Recording settings kept in memory, starting with the app as `recordOnOpen` says. */
function memoryPreference(recordOnOpen: boolean): RecordingPreference {
  let value: RecordingSettings = { recordOnOpen, folder: null, keepRawSaves: false };
  return { read: () => value, write: (next) => void (value = next) };
}

async function renderRecentRuns(
  options: {
    readonly startOnRuns?: boolean;
    readonly recordingPreference?: RecordingPreference;
    readonly runImporter?: RunImporter;
    readonly home?: string;
    readonly entries?: readonly RecentRunEntry[];
  } = {},
) {
  const host = createMemoryRecordHost(undefined, options.home);
  for (const entry of options.entries ?? [victory, reset])
    host.recentRuns.files.set(entry.id, JSON.stringify(entry));
  host.recentRuns.files.set(`p2-${NOW_SECONDS - 90_000}-990`, '{"entryVersion":7}');
  const library = createMemoryProjectLibrary();
  const application = createApplication({
    projectLibrary: library.adapter,
    recordHost: host,
    ...(options.runImporter === undefined ? {} : { runImporter: options.runImporter }),
    ...(options.recordingPreference === undefined
      ? {}
      : { recordingPreference: options.recordingPreference }),
  });
  await application.startupReady;
  await application.recording!.start();
  const rendered = renderPlannerForInteraction({ application, startWithProject: false });
  await screen.findByRole('region', { name: 'Library' });
  if (options.startOnRuns !== false)
    await rendered.user.click(
      within(screen.getByRole('navigation', { name: 'Home' })).getByRole('button', {
        name: 'Recent runs',
      }),
    );
  return { ...rendered, application, host, library };
}

const page = () => screen.getByRole('region', { name: 'Recent runs' });
const rowOf = (identity: string) =>
  within(page()).getByRole('row', { name: identity }) as HTMLTableRowElement;
/** The row's status chip, a button unless the run is importing. */
const chipOf = (identity: string) => rowOf(identity).querySelector('.recent-run-status')!;
const VICTORY = 'Profile 2 · Run 933 · Attempt 1';
const RESET = 'Profile 2 · Run 1002 · Attempt 2';

/** Opens a row's status details, the popover holding its reason and guesses. */
async function openDetails(user: { click: (element: Element) => Promise<void> }, identity: string) {
  await user.click(chipOf(identity));
  return screen.findByRole('dialog', { name: /^Profile \d+ · Run \d+ · Attempt \d+ import$/ });
}

/** A row action, named for its run. */
const rowAction = (identity: string, name: string) =>
  within(rowOf(identity)).getByRole('button', { name });

/** Opens a row's import settings, the popup holding its previous-run flags and retry. */
async function openSettings(
  user: { click: (element: Element) => Promise<void> },
  identity: string,
) {
  await user.click(rowAction(identity, `Import settings for ${identity}`));
  return screen.findByRole('dialog', { name: `Import settings for ${identity}` });
}

/** The row's shape: its cells, each kept to one line. */
const rowShape = (identity: string) =>
  [...rowOf(identity).cells].map((cell) => cell.childElementCount > 0 && cell.tagName);

describe('Recent runs screen', () => {
  afterEach(cleanup);

  it('is a Home tab with a header control only with a record host', async () => {
    const application = createApplication({ projectLibrary: createMemoryProjectLibrary().adapter });
    await application.startupReady;
    renderPlannerForInteraction({ application, startWithProject: false });
    await screen.findByRole('region', { name: 'Library' });
    expect(screen.queryByRole('button', { name: 'Recent runs' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Record runs' })).toBeNull();
  });

  it('lists recorded runs newest first, one line each, with a muted line for unreadable ones', async () => {
    await renderRecentRuns();
    const rows = within(page()).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([VICTORY, RESET]);
    const first = rowOf(VICTORY);
    // The run names its profile, run and attempt, a first attempt too.
    expect(first.cells[0]!.textContent).toBe(VICTORY);
    expect(within(first).getByText('Victory').dataset.tone).toBe('ok');
    expect(within(rowOf(RESET)).getByText('Reset').dataset.tone).toBe('attention');
    // The aspect and each biome walked show as icons named for what they are.
    expect(within(first).getByRole('img', { name: 'Aspect of Thanatos' })).toBeTruthy();
    expect(
      within(first.cells[3]!)
        .getAllByRole('img')
        .map((icon) => icon.getAttribute('alt')),
    ).toEqual(['Erebus', 'Oceanus', 'Fields', 'Tartarus']);
    expect(chipOf(VICTORY).textContent).toBe('Imported · 2 guesses');
    expect(chipOf(RESET).textContent).toBe('Not imported');
    // A run with no plan has nothing to open.
    expect(within(rowOf(RESET)).getByRole('button', { name: `Open ${RESET}` })).toHaveProperty(
      'disabled',
      true,
    );
    // Every row holds the same actions; one that does not apply is disabled, never left out.
    const actions = (identity: string) =>
      within(rowOf(identity).cells[6]!)
        .getAllByRole('button')
        .map((button) => [
          button.getAttribute('aria-label')!.replace(identity, '…'),
          (button as HTMLButtonElement).disabled,
        ]);
    expect(actions(VICTORY)).toEqual([
      ['Import settings for …', false],
      ['Rebuild …', false],
      ['Open …', false],
      ['Replace … in library', true],
      ['Delete …', false],
    ]);
    expect(actions(RESET)).toEqual([
      ['Import settings for …', true],
      ['Rebuild …', true],
      ['Open …', true],
      ['Replace … in library', true],
      ['Delete …', false],
    ]);
    expect(within(page()).getByText('1 run can’t be read.')).toBeTruthy();
  });

  it('shows one status chip per state', async () => {
    const partial: RecentRunEntry = {
      ...victory,
      id: `p2-${NOW_SECONDS - 4_000}-1005`,
      runCount: 1005,
      importKind: 'stopped',
    };
    const cancelled: RecentRunEntry = {
      ...reset,
      id: `p2-${NOW_SECONDS - 5_000}-1006`,
      runCount: 1006,
      record,
      failure: 'cancelled',
      halt: { kind: 'cancelled' },
    };
    const { failure: _failure, ...refused } = {
      ...reset,
      id: `p2-${NOW_SECONDS - 6_000}-1004`,
      runCount: 1004,
      unmetGates: ['trueEnding'] as const,
    };
    void _failure;
    const { application } = await renderRecentRuns({
      entries: [victory, partial, cancelled, refused, reset],
    });
    const chips = () =>
      within(page())
        .getAllByRole('row')
        .slice(1)
        .map((row) => {
          const chip = row.querySelector('.recent-run-status')!;
          return [chip.getAttribute('data-kind'), chip.textContent];
        });
    expect(chips()).toEqual([
      ['imported', 'Imported · 2 guesses'],
      ['partial', 'Partial · 2 guesses'],
      ['cancelled', 'Cancelled'],
      ['notRecorded', 'Not recorded'],
      ['notImported', 'Not imported'],
    ]);
    application.store.dispatch(
      runImportProgressed({
        id: victory.id,
        runCount: 933,
        searchLevel: 0,
        rooms: 9,
        roomIndex: 2,
      }),
    );
    await waitFor(() => expect(chips()[0]).toEqual(['importing', 'Importing…']));
    // An importing chip opens nothing.
    expect(chipOf(VICTORY).tagName).toBe('SPAN');
  });

  it('marks a run recorded while mods were running in its status, whatever the outcome', async () => {
    const stopped: RecentRunEntry = {
      ...victory,
      id: `p2-${NOW_SECONDS - 4_000}-1005`,
      runCount: 1005,
      importKind: 'stopped',
    };
    const { user } = await renderRecentRuns({
      entries: [{ ...victory, modded: true }, stopped, { ...reset, modded: true }],
    });
    const STOPPED = 'Profile 2 · Run 1005 · Attempt 1';
    expect(chipOf(VICTORY).textContent).toBe('Imported · 2 guesses');
    expect(chipOf(RESET).textContent).toBe('Not imported');
    expect(chipOf(STOPPED).textContent).toBe('Partial · 2 guesses');
    const note = /changes they made can’t be reconstructed/;
    expect(within(await openDetails(user, VICTORY)).getByText(note)).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(within(await openDetails(user, RESET)).getByText(note)).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(within(await openDetails(user, STOPPED)).queryByText(note)).toBeNull();
  });

  it('starts and stops recording from the header control, waiting or recording', async () => {
    const { application, host, user } = await renderRecentRuns({
      startOnRuns: false,
      recordingPreference: memoryPreference(false),
    });
    await user.click(screen.getByRole('button', { name: 'Record runs' }));
    await waitFor(() => expect(host.watched()).toBe('/saves/Hades II'));
    // The control only starts recording; it does not change the tab.
    expect(application.store.getState().librarySession.view).toEqual({
      kind: 'home',
      tab: 'library',
    });
    await user.click(
      await screen.findByRole('button', {
        name: controlName('Waiting for a run', 'Stop recording'),
      }),
    );
    await waitFor(() => expect(host.watched()).toBeNull());
    await user.click(await screen.findByRole('button', { name: 'Record runs' }));
    await waitFor(() => expect(host.watched()).toBe('/saves/Hades II'));
    application.store.dispatch(
      recordingStatusChanged({
        kind: 'runOpen',
        folder: '/saves/Hades II',
        runs: [{ profile: 2, rooms: 3 }],
      }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: controlName('Recording · 3 rooms', 'Stop recording'),
      }),
    );
    await waitFor(() => expect(host.watched()).toBeNull());
    expect(await screen.findByRole('button', { name: 'Record runs' })).toBeTruthy();
  });

  it('starts recording with the app unless Settings turns that off', async () => {
    const preference = memoryPreference(true);
    const { host, user } = await renderRecentRuns({
      startOnRuns: false,
      recordingPreference: preference,
    });
    expect(host.watched()).toBe('/saves/Hades II');
    await user.click(
      within(screen.getByRole('navigation', { name: 'Home' })).getByRole('button', {
        name: 'Settings',
      }),
    );
    const startup = screen.getByRole('checkbox', { name: 'Record runs when the app opens' });
    expect(startup).toHaveProperty('checked', true);
    await user.click(startup);
    expect(preference.read().recordOnOpen).toBe(false);
    // Recording this session goes on; the next start follows the setting.
    expect(host.watched()).toBe('/saves/Hades II');
    cleanup();
    const next = await renderRecentRuns({ startOnRuns: false, recordingPreference: preference });
    expect(next.host.watched()).toBeNull();
    expect(screen.getByRole('button', { name: 'Record runs' })).toBeTruthy();
  });

  it('opens a run by adding it to the library named after it, then opens that copy', async () => {
    const { application, library, user } = await renderRecentRuns();
    await user.click(within(rowOf(VICTORY)).getByRole('button', { name: `Open ${VICTORY}` }));
    await waitFor(() =>
      expect(application.store.getState().librarySession.view).toEqual({ kind: 'editor' }),
    );
    expect((await library.plans(catalog)).map((plan) => plan.name)).toEqual([
      'Profile 2 · Run 933 · Attempt 1 (Victory)',
    ]);
    application.store.dispatch(viewChanged({ kind: 'home', tab: 'runs' }));
    const row = await screen.findByRole('row', { name: VICTORY });
    await waitFor(() =>
      expect(within(row).getByRole('button', { name: `Open ${VICTORY}` })).toHaveProperty(
        'disabled',
        false,
      ),
    );
    await user.click(within(row).getByRole('button', { name: `Open ${VICTORY}` }));
    await waitFor(() =>
      expect(application.store.getState().librarySession.view).toEqual({ kind: 'editor' }),
    );
    // The second Open reopens the copy rather than adding another.
    expect(await library.plans(catalog)).toHaveLength(1);
  });

  it('shows a run’s guesses by area in its status details, opened by click and closed by Escape', async () => {
    const { user } = await renderRecentRuns();
    const details = await openDetails(user, VICTORY);
    expect(chipOf(VICTORY).getAttribute('aria-expanded')).toBe('true');
    expect(await within(details).findByText('Door order assumed in 1 room')).toBeTruthy();
    const offers = within(details).getByRole('region', { name: 'Boon offers' });
    expect(within(offers).getByText('Guessed')).toBeTruthy();
    // The details only explain; their actions sit on the row.
    expect(within(details).queryByRole('button')).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(chipOf(VICTORY).getAttribute('aria-expanded')).toBe('false');
  });

  it('deletes a run and puts it back on Undo', async () => {
    const { host, user } = await renderRecentRuns();
    await user.click(
      within(rowOf('Profile 2 · Run 1002 · Attempt 2')).getByRole('button', {
        name: 'Delete Profile 2 · Run 1002 · Attempt 2',
      }),
    );
    const toast = await screen.findByRole('status');
    expect(within(toast).getByText('Deleted Profile 2 · Run 1002 · Attempt 2')).toBeTruthy();
    await waitFor(() => expect(within(page()).queryByRole('row', { name: RESET })).toBeNull());
    expect(host.recentRuns.files.has(reset.id)).toBe(false);
    await user.click(within(toast).getByRole('button', { name: 'Undo' }));
    expect(await within(page()).findByRole('row', { name: RESET })).toBeTruthy();
    expect(JSON.parse(host.recentRuns.files.get(reset.id)!)).toEqual(reset);
  });

  /** An importer whose record imports wait until the test settles or cancels them. */
  function heldImporter() {
    const held: ((result: RunImportResult) => void)[] = [];
    const budgets: RunImportBudget[] = [];
    const flags: (PreviousRuns | undefined)[] = [];
    let tell: ((progress: RunImportProgress) => void) | undefined;
    const importer: RunImporter = {
      importRun: () => Promise.resolve({ kind: 'failed', message: 'not used' }),
      importRecord: (recordJson, budget, onProgress, previousRuns) => {
        budgets.push(budget);
        flags.push(previousRuns);
        tell = onProgress;
        return new Promise((resolve) => held.push(resolve));
      },
      cancel: () => {
        for (const resolve of held.splice(0))
          resolve({ kind: 'failed', message: 'cancelled', halt: { kind: 'cancelled' } });
      },
    };
    return {
      importer,
      budgets,
      flags,
      progress: (shown: RunImportProgress) => tell!(shown),
      settle: (result: RunImportResult) => held.shift()!(result),
    };
  }

  it('rebuilds a run’s plan from its row, changing only its chip while the header shows the progress', async () => {
    const { importer, progress, settle } = heldImporter();
    const { host, library, user } = await renderRecentRuns({ runImporter: importer });
    const before = rowShape(VICTORY);
    const rowCount = within(page()).getAllByRole('row').length;
    const otherCells = () =>
      [...rowOf(VICTORY).cells].filter((_, index) => index !== 5).map((cell) => cell.textContent);
    const others = otherCells();
    await user.click(rowAction(VICTORY, `Rebuild ${VICTORY}`));
    await waitFor(() => expect(chipOf(VICTORY).textContent).toBe('Importing…'));
    expect(screen.queryByRole('dialog')).toBeNull();
    // The same cells and no extra lines: nothing in the row shifts but the chip.
    expect(rowShape(VICTORY)).toEqual(before);
    expect(within(page()).getAllByRole('row')).toHaveLength(rowCount);
    expect(otherCells()).toEqual(others);
    progress({ rooms: 9, roomIndex: 4 });
    expect(
      await screen.findByRole('button', {
        name: controlName('Importing · 5/9', 'Cancel import'),
      }),
    ).toBeTruthy();
    // The header is the one progress surface; the page shows neither progress nor Cancel.
    expect(within(page()).queryByText(/5\/9/)).toBeNull();
    expect(within(page()).queryByRole('button', { name: /Cancel/ })).toBeNull();
    settle({
      kind: 'imported',
      recordJson: encodeRunRecord(record),
      projectJson: victory.project!,
      report: { entries: [{ area: 'doors', reason: 'assumption' }] },
      importKind: 'stopped',
    });
    await waitFor(() => expect(chipOf(VICTORY).textContent).toBe('Partial · 1 guess'));
    expect(rowShape(VICTORY)).toEqual(before);
    expect(screen.queryByRole('button', { name: /Cancel import$/ })).toBeNull();
    const stored = JSON.parse(host.recentRuns.files.get(victory.id)!) as RecentRunEntry;
    expect(stored.report).toEqual({ entries: [{ area: 'doors', reason: 'assumption' }] });
    expect(stored.importKind).toBe('stopped');
    // Library copies are separate plans.
    expect(await library.plans(catalog)).toEqual([]);
  });

  it('rebuilds with the previous-run flags set in its import settings, and returns to the record’s', async () => {
    const { importer, flags, settle } = heldImporter();
    const { host, user } = await renderRecentRuns({ runImporter: importer });
    const golden = createGoldenFGHProject();
    const imported = (previousRuns: PreviousRuns | undefined) =>
      settle({
        kind: 'imported',
        recordJson: encodeRunRecord(record),
        projectJson: encodeProjectDocument({
          ...golden,
          route: { ...golden.route, ...(previousRuns === undefined ? {} : { previousRuns }) },
        }),
        report: victory.report!,
        importKind: 'complete',
      });
    const stored = () => JSON.parse(host.recentRuns.files.get(victory.id)!) as RecentRunEntry;
    /** Opens the run's import settings, once its previous-run flags are read. */
    const openFlags = async () => {
      const details = await openSettings(user, VICTORY);
      const boxes = (await within(details).findAllByRole('checkbox')) as HTMLInputElement[];
      return { details, boxes };
    };

    // Prefilled from the plan the record gave: none on.
    const first = await openFlags();
    expect(first.boxes.map((box) => box.checked).every((on) => !on)).toBe(true);
    await user.click(first.boxes[0]!);
    await user.click(within(first.details).getByRole('button', { name: 'Rebuild' }));
    const set = { forcedStoryRooms: ['F_Story01'] };
    expect(flags).toEqual([set]);
    imported(set);
    await waitFor(() => expect(stored().previousRuns).toEqual({ set, recorded: {} }));

    // The next retry starts from the flags the run was last imported with.
    const second = await openFlags();
    expect(second.boxes.map((box) => box.checked)).toEqual(
      first.boxes.map((_, index) => index === 0),
    );
    await user.click(within(second.details).getByRole('button', { name: 'Use recorded' }));
    expect(second.boxes.every((box) => !box.checked)).toBe(true);
    await user.click(within(second.details).getByRole('button', { name: 'Rebuild' }));
    expect(flags).toEqual([set, undefined]);
    imported(undefined);
    await waitFor(() => expect(stored().previousRuns).toBeUndefined());
    expect(stored().project).toBe(encodeProjectDocument(golden));
  });

  it('keeps the plan and reports a rebuild that fails', async () => {
    const { importer, settle } = heldImporter();
    const { host, user } = await renderRecentRuns({ runImporter: importer });
    const before = host.recentRuns.files.get(victory.id);
    await user.click(rowAction(VICTORY, `Rebuild ${VICTORY}`));
    await waitFor(() => expect(chipOf(VICTORY).textContent).toBe('Importing…'));
    settle({ kind: 'failed', message: 'the importer broke' });
    expect((await within(page()).findByRole('alert')).textContent).toContain(
      'Run 933 could not be rebuilt: the importer broke',
    );
    expect(host.recentRuns.files.get(victory.id)).toBe(before);
    expect(chipOf(VICTORY).textContent).toBe('Imported · 2 guesses');
  });

  it('says in its details why a run cannot be imported, offering no import again, and no rebuild while a run imports', async () => {
    const { failure: _failure, ...refused } = {
      ...reset,
      id: `p2-${NOW_SECONDS - 5_000}-1004`,
      runCount: 1004,
      unmetGates: ['trueEnding'] as const,
    };
    void _failure;
    const { application, user } = await renderRecentRuns({ entries: [victory, reset, refused] });
    const refusedDetails = await openDetails(user, 'Profile 2 · Run 1004 · Attempt 2');
    expect(refusedDetails.textContent).toBe('This profile needs the true ending.');
    expect(within(refusedDetails).queryByRole('button')).toBeNull();
    await user.keyboard('{Escape}');
    const resetDetails = await openDetails(user, RESET);
    expect(within(resetDetails).getByText('room 3 has no entry save')).toBeTruthy();
    expect(within(resetDetails).getByText(/No saves were kept/)).toBeTruthy();
    expect(within(resetDetails).queryByRole('button')).toBeNull();
    await user.keyboard('{Escape}');
    for (const identity of [RESET, 'Profile 2 · Run 1004 · Attempt 2']) {
      expect(rowAction(identity, `Rebuild ${identity}`)).toHaveProperty('disabled', true);
      expect(rowAction(identity, `Import settings for ${identity}`)).toHaveProperty(
        'disabled',
        true,
      );
    }
    const rebuild = rowAction(VICTORY, `Rebuild ${VICTORY}`);
    expect(rebuild).toHaveProperty('disabled', false);
    application.store.dispatch(recordingStatusChanged({ kind: 'importing', folder: '/saves' }));
    await waitFor(() => expect(rebuild).toHaveProperty('disabled', true));
  });

  it('searches longer after a stalled import from its import settings, and cancels it from the header keeping the run', async () => {
    const stalled: RecentRunEntry = {
      ...reset,
      record,
      failure: 'stopped',
      halt: { kind: 'stalled', roomIndex: 3 },
    };
    const { importer, budgets, progress } = heldImporter();
    const { host, user } = await renderRecentRuns({
      runImporter: importer,
      entries: [victory, stalled],
    });
    const before = rowShape(RESET);
    // The details name the room that stopped the import; the settings, the longer search's time.
    expect(within(await openDetails(user, RESET)).getByText(/Room 4/)).toBeTruthy();
    await user.keyboard('{Escape}');
    const settings = await openSettings(user, RESET);
    expect(
      within(settings).getByText(`Up to ${RUN_IMPORT_BUDGETS[1]!.stallMs / 60_000} minutes`),
    ).toBeTruthy();
    expect(budgets).toEqual([]);
    await user.click(within(settings).getByRole('button', { name: 'Search longer' }));
    await waitFor(() => expect(budgets).toEqual([RUN_IMPORT_BUDGETS[1]]));
    progress({ rooms: 9, roomIndex: 4 });
    expect(
      await screen.findByRole('button', {
        name: controlName('Importing · 5/9', 'Cancel import'),
      }),
    ).toBeTruthy();
    expect(chipOf(RESET).textContent).toBe('Importing…');
    expect(rowShape(RESET)).toEqual(before);
    const watching = host.watched();
    expect(watching).not.toBeNull();
    await user.click(
      screen.getByRole('button', { name: controlName('Importing · 5/9', 'Cancel import') }),
    );
    await waitFor(() => expect(chipOf(RESET).textContent).toBe('Cancelled'));
    // Cancelling the import leaves recording on.
    expect(host.watched()).toBe(watching);
    const stored = JSON.parse(host.recentRuns.files.get(stalled.id)!) as RecentRunEntry;
    expect(stored.record).toEqual(record);
    expect(stored).toMatchObject({ halt: { kind: 'cancelled' }, searchLevel: 1 });
    expect(rowAction(RESET, `Retry ${RESET}`)).toHaveProperty('disabled', false);
  });

  it('shows why recording stopped and starts again from the control', async () => {
    const { host, user } = await renderRecentRuns({ recordingPreference: memoryPreference(false) });
    host.startFailure = 'No Hades II save folder was found.';
    await user.click(screen.getByRole('button', { name: 'Record runs' }));
    expect(await within(page()).findByRole('alert')).toHaveProperty(
      'textContent',
      'No Hades II save folder was found.',
    );
    // The stopped control starts recording again.
    host.startFailure = null;
    await user.click(
      screen.getByRole('button', { name: controlName('Recording stopped', 'Start recording') }),
    );
    await waitFor(() => expect(host.watched()).toBe('/saves/Hades II'));
  });

  it('keeps the Undo of each deleted run until its notice is dismissed', async () => {
    const { host, user } = await renderRecentRuns();
    for (const identity of ['Profile 2 · Run 933 · Attempt 1', 'Profile 2 · Run 1002 · Attempt 2'])
      await user.click(within(rowOf(identity)).getByRole('button', { name: `Delete ${identity}` }));
    await waitFor(() => expect(host.recentRuns.files.has(reset.id)).toBe(false));
    const first = await screen.findByRole('status');
    expect(within(first).getByText('Deleted Profile 2 · Run 933 · Attempt 1')).toBeTruthy();
    await user.click(within(first).getByRole('button', { name: 'Undo' }));
    const second = await screen.findByText('Deleted Profile 2 · Run 1002 · Attempt 2');
    await user.click(
      within(second.closest('[role="status"]')!).getByRole('button', { name: 'Undo' }),
    );
    await waitFor(() =>
      expect([host.recentRuns.files.has(victory.id), host.recentRuns.files.has(reset.id)]).toEqual([
        true,
        true,
      ]),
    );
    expect(await within(page()).findByRole('row', { name: RESET })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('deletes unreadable runs without an Undo', async () => {
    const { host, user } = await renderRecentRuns();
    await user.click(within(page()).getByRole('button', { name: 'Delete it' }));
    await waitFor(() => expect(within(page()).queryByText('1 run can’t be read.')).toBeNull());
    expect([...host.recentRuns.files.keys()].sort()).toEqual([reset.id, victory.id].sort());
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the save folder again after it changes, with recording off', async () => {
    const { host, user } = await renderRecentRuns({ home: '/saves' });
    expect(await within(page()).findByText('~/Hades II')).toBeTruthy();
    host.chosenFolder = '/saves/Other';
    await user.click(within(page()).getByRole('button', { name: 'Change save folder' }));
    expect(await within(page()).findByText('~/Other')).toBeTruthy();
    host.chosenFolder = '/elsewhere';
    await user.click(within(page()).getByRole('button', { name: 'Change save folder' }));
    expect(await within(page()).findByText('/elsewhere')).toBeTruthy();
    await user.click(within(page()).getByRole('button', { name: 'Use default' }));
    expect(await within(page()).findByText('~/Hades II')).toBeTruthy();
    expect(within(page()).queryByRole('button', { name: 'Use default' })).toBeNull();
  });

  it('reports a recording change that fails', async () => {
    const { host, user } = await renderRecentRuns({
      recordingPreference: {
        read: () => ({ recordOnOpen: false, folder: null, keepRawSaves: false }),
        write: () => {
          throw new Error('Settings could not be saved.');
        },
      },
    });
    host.chosenFolder = '/elsewhere';
    await user.click(within(page()).getByRole('button', { name: 'Change save folder' }));
    expect((await within(page()).findByRole('alert')).textContent).toContain(
      'Settings could not be saved.',
    );
  });

  describe('replacing the library copy', () => {
    const rebuiltProject = encodeProjectDocument(
      createProjectDocument(catalog, {
        projectId: 'run-933',
        routeKey: 'Underworld',
        configuredBiomeCount: 2,
      }),
    );
    const COPY = recentRunCopyKey(victory.id);

    /** Adds the victory to the library from its row, then returns to Recent runs. */
    async function addVictory(rendered: Awaited<ReturnType<typeof renderRecentRuns>>) {
      const { application, user } = rendered;
      await user.click(within(rowOf(VICTORY)).getByRole('button', { name: `Open ${VICTORY}` }));
      await waitFor(() =>
        expect(application.store.getState().librarySession.view).toEqual({ kind: 'editor' }),
      );
      application.store.dispatch(viewChanged({ kind: 'home', tab: 'runs' }));
      await screen.findByRole('region', { name: 'Recent runs' });
    }

    /** Rebuilds the victory into `rebuiltProject`. */
    async function rebuildVictory(
      user: Awaited<ReturnType<typeof renderRecentRuns>>['user'],
      settle: (result: RunImportResult) => void,
    ) {
      await user.click(rowAction(VICTORY, `Rebuild ${VICTORY}`));
      await waitFor(() => expect(chipOf(VICTORY).textContent).toBe('Importing…'));
      settle({
        kind: 'imported',
        recordJson: encodeRunRecord(record),
        projectJson: rebuiltProject,
        report: { entries: [] },
        importKind: 'complete',
      });
      await waitFor(() => expect(chipOf(VICTORY).textContent).toBe('Imported'));
    }

    const REPLACE = `Replace ${VICTORY} in library`;
    const replaceOffered = () => !(rowAction(VICTORY, REPLACE) as HTMLButtonElement).disabled;
    const confirmOf = () => screen.queryByRole('dialog', { name: 'Replace in library' });

    const biomesOfCopy = async (library: Awaited<ReturnType<typeof renderRecentRuns>>['library']) =>
      (await library.plans(catalog)).map((plan) => [plan.name, plan.route.biomes.length]);

    it('stamps the copy on add and offers no replace until a rebuild brings a newer import', async () => {
      const { importer, settle } = heldImporter();
      const rendered = await renderRecentRuns({ runImporter: importer });
      const { application, user } = rendered;
      await addVictory(rendered);
      expect((await application.projectOperations.libraryCopyStamps())[COPY]?.importStamp).toBe(
        recentRunImportStamp(victory),
      );
      expect(replaceOffered()).toBe(false);

      await rebuildVictory(user, settle);
      await waitFor(() => expect(replaceOffered()).toBe(true));
    });

    it('replaces an unedited copy in one click, keeping its name, and Undo puts it back', async () => {
      const { importer, settle } = heldImporter();
      const rendered = await renderRecentRuns({ runImporter: importer });
      const { library, user } = rendered;
      await addVictory(rendered);
      const added = await biomesOfCopy(library);
      await rebuildVictory(user, settle);
      await waitFor(() => expect(replaceOffered()).toBe(true));
      await user.click(rowAction(VICTORY, REPLACE));
      const toast = await screen.findByRole('status');
      expect(within(toast).getByText(`Replaced ${VICTORY} in the library`)).toBeTruthy();
      expect(await biomesOfCopy(library)).toEqual([[added[0]![0], 2]]);
      expect(await rendered.application.projectOperations.listLibrary()).toMatchObject({
        items: [{ folder: '' }],
      });
      await waitFor(() => expect(replaceOffered()).toBe(false));

      await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
      await waitFor(async () => expect(await biomesOfCopy(library)).toEqual(added));
      await waitFor(() => expect(replaceOffered()).toBe(true));
    });

    it('asks before replacing an edited copy; Cancel changes nothing', async () => {
      const { importer, settle } = heldImporter();
      const rendered = await renderRecentRuns({ runImporter: importer });
      const { application, library, user } = rendered;
      await addVictory(rendered);
      // The copy is still open from the add; renaming it is an edit.
      application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'RenameProject',
          project: createProjectAddress(),
          name: 'My run',
        }),
      );
      await application.projectOperations.flush();
      const edited = await biomesOfCopy(library);
      await rebuildVictory(user, settle);
      await waitFor(() => expect(replaceOffered()).toBe(true));
      await user.click(rowAction(VICTORY, REPLACE));
      let confirm = await screen.findByRole('dialog', { name: 'Replace in library' });
      await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(confirmOf()).toBeNull());
      expect(await biomesOfCopy(library)).toEqual(edited);

      await user.click(rowAction(VICTORY, REPLACE));
      confirm = await screen.findByRole('dialog', { name: 'Replace in library' });
      await user.click(within(confirm).getByRole('button', { name: 'Replace' }));
      await screen.findByText(`Replaced ${VICTORY} in the library`);
      expect(await biomesOfCopy(library)).toEqual([['My run', 2]]);
      await waitFor(() => expect(replaceOffered()).toBe(false));
    });

    it('offers replacing a copy added before copies were stamped, asking first', async () => {
      const { application, user } = await renderRecentRuns({ startOnRuns: false });
      await application.projectOperations.addLibraryCopy(
        { key: COPY, title: 'Older copy' },
        victory.project!,
      );
      // The library is read again when the window regains focus.
      window.dispatchEvent(new Event('focus'));
      await user.click(
        within(screen.getByRole('navigation', { name: 'Home' })).getByRole('button', {
          name: 'Recent runs',
        }),
      );
      await waitFor(() =>
        expect(
          within(rowOf(VICTORY)).getByRole('button', { name: `Open ${VICTORY}` }),
        ).toHaveProperty('disabled', false),
      );
      await waitFor(() => expect(replaceOffered()).toBe(true));
      await user.click(rowAction(VICTORY, REPLACE));
      expect(await screen.findByRole('dialog', { name: 'Replace in library' })).toBeTruthy();
    });
  });
});
