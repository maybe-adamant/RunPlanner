// @vitest-environment jsdom

import { cleanup, screen, waitFor, within } from '@testing-library/react';
import {
  createProjectDocument,
  DEFAULT_PROJECT_NAME,
  encodeProjectDocument,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';
import { afterEach, describe, expect, it } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import {
  createFakeGameModuleHost,
  gameModuleStatus,
  planSlot,
  planSlots,
} from '@planner-test/fixtures/gameModuleHost';
import { EMPTY_LIBRARY_SESSION } from '@planner/persistence/projectLibrary';
import { recentRunCopyKey } from '@planner/projections/recentRunsHome';
import { renderPlannerForInteraction } from '@planner-test/fixtures/renderPlanner';
import { createMemoryProjectLibrary } from '@planner-test/support/memoryProjectLibrary';
import { createMemoryRecordHost } from '@planner-test/support/memoryRecordHost';

function plan(projectId: string, name: string, routeKey = 'Underworld') {
  return createProjectDocument(catalog, { projectId, name, routeKey, configuredBiomeCount: 1 });
}

async function renderLibrary(
  prepare?: (library: ReturnType<typeof createMemoryProjectLibrary>) => Promise<unknown>,
  options: Parameters<typeof createMemoryProjectLibrary>[0] & { readonly recording?: boolean } = {},
) {
  const library = createMemoryProjectLibrary(options);
  await prepare?.(library);
  const application = createApplication({
    projectLibrary: library.adapter,
    ...(options.recording === true ? { recordHost: createMemoryRecordHost() } : {}),
  });
  await application.startupReady;
  const rendered = renderPlannerForInteraction({ application, startWithProject: false });
  const page = await screen.findByRole('region', { name: 'Library' });
  // The heading's count shows once the library has been read.
  await waitFor(() => expect(page.querySelector('.library-toolbar .home-context')).not.toBeNull());
  return { ...rendered, application, library, page };
}

const table = () => screen.getByRole('table');
const rowOf = (name: string) =>
  within(table())
    .getByText(name, { selector: '.library-plan-name, .library-folder-name' })
    .closest('tr')!;

describe('Library screen', () => {
  afterEach(cleanup);

  it('starts on the Library and creates a blank plan in the folder shown, which opens', async () => {
    const { application, library, user } = await renderLibrary();
    expect(screen.getByRole('button', { name: 'Library' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByText('No plans yet.')).toBeTruthy();
    // Home starts with no plan open.
    expect(application.store.getState().projectWorkspace.kind).toBe('noProject');

    await user.click(screen.getByRole('button', { name: 'New plan' }));
    const dialog = await screen.findByRole('dialog', { name: 'Choose a route' });
    expect(
      within(dialog)
        .getAllByRole('button', { name: /^Create / })
        .map((button) => button.textContent),
    ).toEqual(application.editorNavigation.routes.values.map((route) => route.label));
    await user.click(within(dialog).getByRole('button', { name: 'Create Surface plan' }));
    await waitFor(() =>
      expect(application.store.getState().librarySession.view).toEqual({ kind: 'editor' }),
    );
    expect((await library.plans(catalog)).map((stored) => stored.route.routeKey)).toEqual([
      'Surface',
    ]);

    await user.click(screen.getByRole('button', { name: 'Home' }));
    expect(await within(table()).findByText(DEFAULT_PROJECT_NAME)).toBeTruthy();
    // Going Home keeps the plan open.
    expect(application.store.getState().projectWorkspace.kind).toBe('openProject');
  });

  it('lists plans with their route, biomes and slots, and the reason a file cannot open', async () => {
    const { page } = await renderLibrary(async (library) => {
      await library.file(plan('a', 'Erebus opener'));
      await library.adapter.create('{"schemaVersion":120,"projectId":"f","name":"Future"}', '');
    });
    const row = rowOf('Erebus opener');
    expect(within(row).getByText(/^Underworld · /)).toBeTruthy();
    expect(within(row).getByText('1 of 4')).toBeTruthy();
    expect(within(row).getByText(`· ${catalog.biomes.byKey.F!.label}`)).toBeTruthy();
    const future = rowOf('Future');
    expect(
      within(future).getByText('Made by a newer Run Planner; update to open it.'),
    ).toBeTruthy();
    expect(within(future).getByRole('button', { name: 'Open Future' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(within(future).getByRole('button', { name: 'Delete Future' })).toHaveProperty(
      'disabled',
      false,
    );
    // The panel's context counts the whole library; its toolbar carries the Library's actions.
    expect(page.querySelector('.library-toolbar .home-context')?.textContent).toBe(' · 2 plans');
    expect(
      screen.getByRole('button', { name: 'New plan' }).closest('.library-toolbar'),
    ).not.toBeNull();
    // The web library has no folder to reveal.
    expect(within(page).queryByRole('button', { name: 'Open folder' })).toBeNull();
  });

  it('opens a plan from its name, and a folder from its name', async () => {
    const { application, user } = await renderLibrary(async (library) => {
      await library.adapter.createFolder('Practice');
      await library.file(plan('a', 'Erebus opener'));
    });
    await user.click(within(table()).getByRole('button', { name: /^Practice/ }));
    await waitFor(() =>
      expect(application.store.getState().librarySession.libraryFolder).toBe('Practice'),
    );
    const crumbs = screen.getByRole('navigation', { name: 'Folder' });
    await user.click(within(crumbs).getByRole('button', { name: 'Library' }));
    within(table()).getByRole('button', { name: 'Erebus opener' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(application.store.getState().librarySession.view).toEqual({ kind: 'editor' }),
    );
  });

  it('duplicates a plan in place and undoes a deletion from its notice', async () => {
    const { user, library } = await renderLibrary(async (library) => {
      await library.file(plan('a', 'Erebus opener'));
    });
    await user.click(screen.getByRole('button', { name: 'Duplicate Erebus opener' }));
    expect(await within(table()).findByText('Erebus opener (copy)')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Delete Erebus opener' }));
    const notice = await screen.findByRole('status');
    expect(notice.textContent).toBe('Deleted “Erebus opener”Undo');
    await waitFor(() => expect(within(table()).queryByText('Erebus opener')).toBeNull());
    await user.click(within(notice).getByRole('button', { name: 'Undo' }));
    expect(await within(table()).findByText('Erebus opener')).toBeTruthy();
    expect((await library.plans(catalog)).map((stored) => stored.projectId).sort()).toEqual([
      'a',
      expect.any(String),
    ]);
  });

  it('imports several files into the folder shown with one summary notice', async () => {
    const { application, library, user } = await renderLibrary();
    await user.click(screen.getByRole('button', { name: 'Import…' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();

    library.choose({ fileName: 'broken.runplanner.json', json: '{not json' });
    await user.click(screen.getByRole('button', { name: 'Import…' }));
    const failed = await screen.findByRole('status');
    expect(failed.textContent).toBe(
      'Couldn’t read broken.runplanner.json: $: must be valid JSON' + 'Dismiss',
    );
    await user.click(within(failed).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).toBeNull();

    library.choose([
      { fileName: 'surface.runplanner.json', json: encodeProjectDocument(plan('s', 'Outside')) },
      { fileName: 'broken.runplanner.json', json: '{not json' },
      { fileName: 'other.runplanner.json', json: encodeProjectDocument(plan('o', 'Other')) },
    ]);
    await user.click(screen.getByRole('button', { name: 'Import…' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      'Imported 2 · 1 couldn’t be read: broken.runplanner.json: $: must be valid JSON' + 'Dismiss',
    );
    expect(await within(table()).findByText('Outside')).toBeTruthy();
    expect(within(table()).getByText('Other')).toBeTruthy();
    // Importing files nothing open.
    expect(application.store.getState().projectWorkspace.kind).toBe('noProject');

    library.choose({
      fileName: 'surface.runplanner.json',
      json: encodeProjectDocument(plan('s', 'Outside')),
    });
    await user.click(screen.getByRole('button', { name: 'Import…' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Imported “Outside”'));
    // The library already held the identity, so the second copy took a new one.
    expect(new Set((await library.plans(catalog)).map((stored) => stored.projectId)).size).toBe(3);
  });

  it('reads the library again when the window regains focus or the Library is shown', async () => {
    const { library, user } = await renderLibrary();
    await library.file(plan('a', 'Added by hand'));
    expect(within(table()).queryByText('Added by hand')).toBeNull();
    window.dispatchEvent(new Event('focus'));
    expect(await within(table()).findByText('Added by hand')).toBeTruthy();

    await library.file(plan('b', 'Added later'));
    const home = screen.getByRole('navigation', { name: 'Home' });
    await user.click(within(home).getByRole('button', { name: 'Game' }));
    await user.click(within(home).getByRole('button', { name: 'Library' }));
    expect(await within(table()).findByText('Added later')).toBeTruthy();
  });

  it('offers the earlier file once and opens it when imported', async () => {
    const previous = {
      fileName: 'Earlier.runplanner.json',
      json: encodeProjectDocument({ ...createCompleteFGProject(), projectId: 'earlier' }),
    };
    const { application, library, page, user } = await renderLibrary(undefined, {
      previousFile: previous,
    });
    const offer = within(page).getByRole('region', { name: 'Import Earlier.runplanner.json?' });
    await user.click(within(offer).getByRole('button', { name: 'Import' }));
    await waitFor(() =>
      expect(application.store.getState().projectWorkspace.history?.present.projectId).toBe(
        'earlier',
      ),
    );
    cleanup();

    const again = createApplication({ projectLibrary: library.adapter });
    await again.startupReady;
    expect(again.store.getState().librarySession.previousFileOffer).toBeNull();
    expect(again.store.getState().projectWorkspace.kind).toBe('noProject');
  });

  it('offers the plan autosaved before the library and drops the offer once declined', async () => {
    let autosave: string | null = encodeProjectDocument(plan('recovered', 'Unsaved edits'));
    const library = createMemoryProjectLibrary();
    const application = createApplication({
      projectLibrary: library.adapter,
      legacyAutosave: {
        read: () => autosave,
        clear: () => {
          autosave = null;
        },
      },
    });
    await application.startupReady;
    const { user } = renderPlannerForInteraction({ application, startWithProject: false });
    const page = await screen.findByRole('region', { name: 'Library' });
    const offer = await within(page).findByRole('region', { name: 'Recovered unsaved plan' });
    await user.click(within(offer).getByRole('button', { name: 'Not now' }));
    await waitFor(() =>
      expect(within(page).queryByRole('region', { name: 'Recovered unsaved plan' })).toBeNull(),
    );
    expect(autosave).toBeNull();
  });

  it('nests folders, moves plans between them and restores a deleted folder', async () => {
    const { user } = await renderLibrary(async (library) => {
      await library.file(plan('a', 'Erebus opener'));
      await library.file(plan('b', 'Typhon practice', 'Surface'), 'Practice/Bosses');
    });
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    const name = await screen.findByRole('dialog', { name: 'New folder' });
    await user.type(within(name).getByRole('textbox', { name: 'Folder name' }), 'Practice');
    await user.click(within(name).getByRole('button', { name: 'Create' }));
    expect((await within(name).findByRole('alert')).textContent).toBe(
      'Folder failed: A folder named “Practice” is already here.',
    );
    await user.clear(within(name).getByRole('textbox', { name: 'Folder name' }));
    await user.type(within(name).getByRole('textbox', { name: 'Folder name' }), 'Speedrun');
    await user.click(within(name).getByRole('button', { name: 'Create' }));
    expect(await screen.findByRole('button', { name: 'Open folder Speedrun' })).toBeTruthy();
    expect(within(rowOf('Practice')).getByText(/1 plan$/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Move Erebus opener' }));
    const move = await screen.findByRole('dialog', { name: 'Erebus opener' });
    expect(within(move).getByRole('radio', { name: /Library/ })).toHaveProperty('disabled', true);
    await user.click(within(move).getByRole('radio', { name: 'Bosses' }));
    await user.click(within(move).getByRole('button', { name: 'Move to Practice › Bosses' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Erebus opener' })).toBeNull());
    await waitFor(() => expect(within(table()).queryByText('Erebus opener')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Open folder Practice' }));
    await user.click(await screen.findByRole('button', { name: 'Open folder Bosses' }));
    const crumbs = screen.getByRole('navigation', { name: 'Folder' });
    expect(crumbs.textContent).toBe('Library›Practice›Bosses');
    expect(within(table()).getByText('Erebus opener')).toBeTruthy();
    expect(within(table()).getByText('Typhon practice')).toBeTruthy();
    await user.click(within(crumbs).getByRole('button', { name: 'Practice' }));

    await user.click(await screen.findByRole('button', { name: 'Rename folder Bosses' }));
    const rename = await screen.findByRole('dialog', { name: 'Rename folder' });
    const field = within(rename).getByRole('textbox', { name: 'Folder name' });
    await user.clear(field);
    await user.type(field, 'Boss fights');
    await user.click(within(rename).getByRole('button', { name: 'Rename' }));
    expect(await screen.findByRole('button', { name: 'Open folder Boss fights' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Delete folder Boss fights' }));
    const notice = await screen.findByRole('status');
    expect(notice.textContent).toBe('Deleted folder “Boss fights”Undo');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Open folder Boss fights' })).toBeNull(),
    );
    await user.click(within(notice).getByRole('button', { name: 'Undo' }));
    await user.click(await screen.findByRole('button', { name: 'Open folder Boss fights' }));
    expect(await within(table()).findByText('Erebus opener')).toBeTruthy();
  });

  it('searches the whole library by name or route, naming each result’s folder', async () => {
    const { application, user } = await renderLibrary(async (library) => {
      await library.file(plan('a', 'Erebus practice'));
      await library.file(plan('b', 'Typhon practice', 'Surface'), 'Practice/Bosses');
      await library.file(plan('c', 'Fresh run', 'FreshFile'), 'Practice');
    });
    const chips = screen.getByRole('group', { name: 'Show' });
    expect(
      within(chips)
        .getAllByRole('button')
        .map((chip) => chip.textContent),
    ).toEqual([
      'All',
      ...application.editorNavigation.routes.values.map((route) => route.label),
      'In game',
    ]);

    await user.type(screen.getByRole('searchbox', { name: 'Search plans by name' }), 'practice');
    expect(screen.getByRole('navigation', { name: 'Folder' }).textContent).toBe('Whole library');
    // A search keeps the whole library's count and adds how many it shows.
    expect(document.querySelector('.library-toolbar .home-context')?.textContent).toBe(
      ' · 3 plans · 2 shown',
    );
    expect(
      within(rowOf('Typhon practice')).getByRole('button', { name: 'in Practice › Bosses' }),
    ).toBeTruthy();
    expect(
      within(rowOf('Erebus practice')).getByRole('button', { name: 'in Library' }),
    ).toBeTruthy();
    expect(within(table()).queryByText('Fresh run')).toBeNull();

    await user.clear(screen.getByRole('searchbox', { name: 'Search plans by name' }));
    await user.click(
      within(chips).getByRole('button', { name: catalog.routes.byKey.FreshFile!.label }),
    );
    expect(
      within(chips)
        .getByRole('button', { name: catalog.routes.byKey.FreshFile!.label })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(within(table()).getAllByRole('row')).toHaveLength(2);
    await user.click(within(rowOf('Fresh run')).getByRole('button', { name: 'in Practice' }));
    // Opening a result's folder leaves the search.
    expect(screen.getByRole('navigation', { name: 'Folder' }).textContent).toBe('Library›Practice');
    expect(within(chips).getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('filters by recorded runs’ plans, each chip including then excluding', async () => {
    const { user } = await renderLibrary(
      async (library) => {
        await library.file(plan('recorded-surface', 'Profile 1 · Run 1058', 'Surface'));
        await library.file(plan('recorded-underworld', 'Profile 1 · Run 1060'));
        await library.file(plan('authored', 'Surface WR', 'Surface'));
        // The library remembers each recorded run's copy by the plan's identity.
        await library.adapter.writeSession({
          ...EMPTY_LIBRARY_SESSION,
          catalogCopies: {
            [recentRunCopyKey('p1-100-1058')]: 'recorded-surface',
            [recentRunCopyKey('p1-200-1060')]: 'recorded-underworld',
          },
        });
      },
      { recording: true },
    );
    const chips = screen.getByRole('group', { name: 'Show' });
    const names = () =>
      Array.from(table().querySelectorAll('.library-plan-name'), (cell) => cell.textContent).sort();
    await user.click(within(chips).getByRole('button', { name: 'Recorded' }));
    await waitFor(() => expect(names()).toEqual(['Profile 1 · Run 1058', 'Profile 1 · Run 1060']));
    const surface = catalog.routes.byKey.Surface!.label;
    await user.click(within(chips).getByRole('button', { name: surface }));
    expect(names()).toEqual(['Profile 1 · Run 1058']);
    // A second click excludes: recorded runs' plans off any other route.
    await user.click(within(chips).getByRole('button', { name: surface }));
    const excluded = within(chips).getByRole('button', { name: `Not ${surface}` });
    expect(excluded.getAttribute('aria-pressed')).toBe('true');
    expect(names()).toEqual(['Profile 1 · Run 1060']);
    await user.click(within(chips).getByRole('button', { name: 'Recorded' }));
    await user.click(within(chips).getByRole('button', { name: 'Not Recorded' }));
    expect(names()).toEqual(['Profile 1 · Run 1060']);
    await user.click(within(chips).getByRole('button', { name: 'All' }));
    expect(names()).toEqual(['Profile 1 · Run 1058', 'Profile 1 · Run 1060', 'Surface WR']);
    expect(within(chips).getByRole('button', { name: surface }).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('sends each plan from its In game cell, saying why one cannot be sent', async () => {
    const library = createMemoryProjectLibrary();
    const sendable = createCompleteFGProject();
    const opener = await library.file({
      ...sendable,
      projectId: 'opener',
      name: 'Erebus opener',
      route: { ...sendable.route, biomes: sendable.route.biomes.slice(0, 1) },
    });
    await library.file(plan('b', 'Unfinished idea'));
    await library.file(plan('c', 'Not sent yet'));
    await library.adapter.create('{"schemaVersion":120,"projectId":"f","name":"Future"}', '');
    const game = createFakeGameModuleHost();
    const application = createApplication({
      gameModuleHost: game.host,
      projectLibrary: library.adapter,
    });
    await application.startupReady;
    const current = await application.projectOperations.inspectLibraryGamePlan(opener);
    if (current.kind !== 'publishable') throw new Error('fixture must be sendable');
    const held = (slot: 2 | 9, planFingerprint: string) =>
      planSlot(slot, {
        state: 'present',
        modifiedAtMs: Date.now(),
        routeKey: 'Underworld',
        biomeKeys: ['F'],
        planFingerprint,
        projectId: 'opener',
        displayName: 'Erebus opener',
      });
    game.host.status.mockResolvedValue(
      gameModuleStatus({
        inspection: { planSlots: planSlots(held(2, current.planFingerprint), held(9, 'older')) },
      }),
    );
    const { user } = renderPlannerForInteraction({ application, startWithProject: false });
    await screen.findByRole('region', { name: 'Library' });
    const cell = (name: string) =>
      within(rowOf(name)).getByRole('group', { name: `Send ${name} to game` });

    // The default slot, up to date, with the other slot counted; the main part opens the picker.
    await waitFor(() => expect(cell('Erebus opener').textContent).toBe('Slot 2 · up to date+1'));
    expect(cell('Not sent yet').textContent).toBe('Send to game…');
    // A file the planner cannot open has nothing to send.
    expect(within(rowOf('Future')).queryByRole('group')).toBeNull();
    await user.click(within(cell('Erebus opener')).getByText('Slot 2 · up to date'));
    let picker = await screen.findByRole('dialog', { name: 'Slots' });
    expect(within(picker).getByRole('list', { name: 'This plan in game' }).textContent).toContain(
      'Slot 9 · older',
    );
    await user.click(within(picker).getByRole('button', { name: 'Update slot 9' }));
    await waitFor(() => expect(game.published.map((sent) => sent.slotNumber)).toEqual([9]));
    expect(JSON.parse(game.published[0]!.json)).toMatchObject({ displayName: 'Erebus opener' });

    // Readiness is read when asked: the picker says why, and repairs it in the editor.
    await user.click(within(cell('Unfinished idea')).getByText('Send to game…'));
    picker = await screen.findByRole('dialog', { name: 'Slots' });
    expect(
      await within(picker).findByText('Resolve this plan’s findings before sending it.'),
    ).toBeTruthy();
    expect(within(picker).queryByRole('button', { name: /Send here/ })).toBeNull();
    await user.click(within(picker).getByRole('button', { name: 'Open in editor' }));
    await waitFor(() =>
      expect(application.store.getState().librarySession.view).toEqual({ kind: 'editor' }),
    );
    expect(game.published).toHaveLength(1);
  });

  it('names the slots a deleted plan is still in, which keep it', async () => {
    const library = createMemoryProjectLibrary();
    await library.file(plan('a', 'Erebus opener'));
    const game = createFakeGameModuleHost(
      gameModuleStatus({
        inspection: {
          planSlots: planSlots(
            ...([2, 9] as const).map((slot) =>
              planSlot(slot, { state: 'present', projectId: 'a', planFingerprint: 'sent' }),
            ),
          ),
        },
      }),
    );
    const application = createApplication({
      gameModuleHost: game.host,
      projectLibrary: library.adapter,
    });
    await application.startupReady;
    const { user } = renderPlannerForInteraction({ application, startWithProject: false });
    await waitFor(() =>
      expect(document.querySelector('.library-toolbar .home-context')?.textContent).toContain(
        '1 in game',
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Delete Erebus opener' }));
    const notice = await screen.findByText(/^Deleted “Erebus opener”/);
    expect(notice.textContent).toBe('Deleted “Erebus opener” · still in slots 2 and 9');
    expect(game.host.clearSlot).not.toHaveBeenCalled();
  });
});
