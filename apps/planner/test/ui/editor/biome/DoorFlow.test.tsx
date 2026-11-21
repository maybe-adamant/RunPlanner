// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createBiomeAddress,
  createExitDecisionAddress,
  createRouteAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  type OccurrenceAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadSurfaceNOPQProject, oBiome, oOccurrenceIds } from '@run-planner/test-fixtures/surface';
import {
  createGoldenFGHIProject,
  goldenFOccurrenceId,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { authoredProjectUndoRequested } from '@planner/state/projectWorkspaceSlice';
import { doorsEditor, expandDoors, renderWorkspace } from '@planner-test/support/biome-workbench';

afterEach(() => cleanup());

type View = ReturnType<typeof renderWorkspace>;

const f = createBiomeAddress('Underworld', 'F');
const fRoom = createOccurrenceAddress(f, createOccurrenceId('golden-f-b2-e1'));

/** The published plan and the number of edits in history. */
function history(view: View) {
  const state = view.application.store.getState().projectWorkspace.history!;
  return { present: state.present, edits: state.past.length };
}

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
const strip = () => screen.getByRole('slider', { name: 'Moment' });

async function roomTimeline(project: ProjectDocument, room: OccurrenceAddress): Promise<View> {
  const view = renderWorkspace(project, room.routeKey, room.biomeKey);
  act(() => {
    view.application.store.dispatch(semanticOwnerFocused(room));
  });
  const details = screen.getByRole('complementary', { name: 'Details' });
  const tab =
    within(details).queryByRole('tab', { name: 'Room Timeline' }) ??
    within(details)
      .getAllByRole('tab', { name: /Timeline$/ })
      .at(-1)!;
  await view.user.click(tab);
  return view;
}

/** The open picker, its current step's options by name, the selected one marked with a check. */
function stepOptions(): string[] {
  const picker = document.querySelector<HTMLElement>('.contextual-picker-popover')!;
  return [...picker.querySelectorAll<HTMLElement>('[role="option"]')].map((option) => {
    const name = option.querySelector('.contextual-picker-item-label')?.textContent ?? '';
    return option.getAttribute('data-selected-value') === 'true' ? `✓${name}` : name;
  });
}

/** The open picker's current step: its labels and options as read. */
function stepLabel(): string {
  return document.querySelector<HTMLElement>('.contextual-picker-popover')?.textContent ?? '';
}

/** Picks the open step's first open option other than the one selected; returns its name. */
async function pickOther(view: View): Promise<string> {
  const option = await waitFor(() => {
    const picker = document.querySelector<HTMLElement>('.contextual-picker-popover');
    const found = picker?.querySelector<HTMLElement>(
      '[role="option"]:not([aria-disabled="true"]):not([data-selected-value="true"])',
    );
    expect(found).toBeTruthy();
    return found!;
  });
  const name = option.querySelector('.contextual-picker-item-label')?.textContent ?? '';
  await view.user.click(option);
  return name;
}

/** Picks the open step's option of this name. */
async function pick(view: View, name: string | RegExp): Promise<void> {
  const picker = await waitFor(() => {
    const open = document.querySelector<HTMLElement>('.contextual-picker-popover');
    expect(open).not.toBeNull();
    return open!;
  });
  await view.user.click(await within(picker).findByRole('option', { name }));
}

/** The flow committed as one edit, nothing left open, and one Undo takes it back whole. */
async function expectOneEdit(view: View, before: ReturnType<typeof history>): Promise<void> {
  await waitFor(() => expect(history(view).edits).toBe(before.edits + 1));
  expect(document.querySelector('.contextual-picker-popover')).toBeNull();
  act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
  await waitFor(() => expect(history(view).present).toBe(before.present));
}

/** Takes the open flow's room, then its reward as a Boon and the Boon's first god. */
async function roomThenBoon(view: View): Promise<string[]> {
  const steps: string[] = [];
  await pickOther(view);
  await waitFor(() => expect(stepOptions()).toContain('Boon'));
  steps.push(stepLabel());
  await pick(view, /^Boon/);
  await waitFor(() => expect(stepOptions().length).toBeGreaterThan(1));
  steps.push(stepLabel());
  await pickOther(view);
  return steps;
}

/** A Fields room whose doors are not chosen yet, its door roll set: Door 1 waits for its room. */
function freshFieldsDoors(): {
  readonly project: ProjectDocument;
  readonly room: OccurrenceAddress;
} {
  const id = createOccurrenceId('golden-h-combat02');
  const decision = createExitDecisionAddress(goldenHBiome, {
    kind: 'occurrence',
    occurrenceId: id,
  });
  let project = applyProjectCommand(createGoldenFGHIProject(), catalog, {
    kind: 'RemoveExitDecision',
    decision,
  });
  project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceFieldsCageOutcome',
    decision,
    cageOutcome: 'max',
  });
  return { project, room: createOccurrenceAddress(goldenHBiome, id) };
}

/** The door's row drawn pending while its flow is filled. */
const pendingRow = () => document.querySelector<HTMLElement>('.door-row-pending');

/** The pending row's field the open step fills: the room, or a reward by its place. */
const currentField = () =>
  pendingRow()?.querySelector<HTMLElement>('[data-current]')?.dataset.rowField;

/** The pending row's reward chips, by name, an empty one as its name alone. */
const pendingRewards = () =>
  [...(pendingRow()?.querySelectorAll<HTMLElement>('.door-row-reward button') ?? [])].map(
    (chip) => `${chip.getAttribute('aria-label')}${chip.dataset.unknown === 'true' ? ' ?' : ''}`,
  );

/** Picks the open step's first open option whose name matches. */
async function pickOpen(view: View, name: RegExp): Promise<string> {
  const option = await waitFor(() => {
    const found = [
      ...document.querySelectorAll<HTMLElement>(
        '.contextual-picker-popover [role="option"]:not([aria-disabled="true"])',
      ),
    ].find((candidate) => name.test(candidate.textContent ?? ''));
    expect(found).toBeTruthy();
    return found!;
  });
  const label = option.querySelector('.contextual-picker-item-label')?.textContent ?? '';
  await view.user.click(option);
  return label;
}

describe('a door as one flow', () => {
  it('takes a door’s room, then its reward, then the Boon’s god, as one edit from the Timeline doors', async () => {
    const view = await roomTimeline(loadUnderworldFGCheckpoint(), fRoom);
    const before = history(view);
    const doors = expandDoors();
    await view.user.click(within(doors).getByRole('button', { name: 'Door 1 room' }));
    expect(stepOptions().some((option) => option.startsWith('✓'))).toBe(true);
    await roomThenBoon(view);
    await expectOneEdit(view, before);
  });

  it('takes the same flow from the door’s mark on the map, its reroll a verb apart', async () => {
    const withRerolls = applyProjectCommand(loadUnderworldFGCheckpoint(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Underworld'),
      arcanaKeys: ['DoorReroll'],
    });
    const view = await roomTimeline(withRerolls, fRoom);
    const before = history(view);
    strip().focus();
    for (let step = 0; step < 40; step += 1) {
      if (strip().getAttribute('aria-valuetext') === 'At: Doors opened') break;
      await view.user.keyboard('{ArrowRight}');
    }
    await view.user.click(within(map()).getByRole('button', { name: /^Door 1\b/ }));
    const popover = screen.getByRole('dialog', { name: 'Door 1' });
    // The batch rules head the door, and the reroll stays a verb of its own, outside the flow.
    expect(within(popover).getByText('Reward Pool')).toBeTruthy();
    expect(within(popover).getByRole('button', { name: 'Reroll' })).toBeTruthy();
    await view.user.click(within(popover).getByRole('button', { name: 'Door 1 room' }));
    const steps = await roomThenBoon(view);
    expect(steps.some((step) => /Reroll/.test(step))).toBe(false);
    await expectOneEdit(view, before);
  });

  it('drops the whole flow when closed before its last step', async () => {
    const view = await roomTimeline(loadUnderworldFGCheckpoint(), fRoom);
    const before = history(view);
    await view.user.click(within(expandDoors()).getByRole('button', { name: 'Door 1 room' }));
    await pickOther(view);
    await waitFor(() => expect(stepOptions()).toContain('Boon'));
    await view.user.keyboard('{Escape}');
    expect(history(view).present).toBe(before.present);
  });

  it('opens a reward chip at its reward step', async () => {
    const view = await roomTimeline(loadUnderworldFGCheckpoint(), fRoom);
    const before = history(view);
    const doors = expandDoors();
    const reward = within(within(doors).getAllByRole('article')[0]!).getByRole('button', {
      name: /^Reward/,
    });
    await view.user.click(reward);
    // No room step: the door's reward, its standing value selected.
    await waitFor(() => expect(stepOptions()).toContain('✓Max Health'));
    expect(stepLabel()).toContain('Reward type');
    await pick(view, /^Boon/);
    await pickOther(view);
    await expectOneEdit(view, before);
  });

  it('lets settlement clear a reward the new room no longer holds', async () => {
    const room = createOccurrenceAddress(f, goldenFOccurrenceId(6, 1));
    const view = await roomTimeline(createGoldenFGHIProject(), room);
    const before = history(view);
    const door = () => within(expandDoors()).getAllByRole('article')[0]!;
    expect(within(door()).getByRole('button', { name: /^Reward/ })).toBeTruthy();
    await view.user.click(within(door()).getByRole('button', { name: 'Door 1 room' }));
    // A Story room holds no reward: the flow ends with its room, the old reward gone with it.
    await pick(view, 'Arachne');
    await waitFor(() => expect(history(view).edits).toBe(before.edits + 1));
    expect(document.querySelector('.contextual-picker-popover')).toBeNull();
    const target = history(view)
      .present.route.biomes.find((biome) => biome.biomeKey === 'F')!
      .topology!.occurrences.find(
        (occurrence) => occurrence.occurrenceId === goldenFOccurrenceId(7, 1),
      )!;
    expect(target.gameName).toBe('F_Story01');
    expect(within(door()).queryByRole('button', { name: /^Reward/ })).toBeNull();
    await expectOneEdit(view, before);
  });

  it('takes a Fields door’s room, then one reward step per cage', async () => {
    const room = createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat02'));
    const view = await roomTimeline(createGoldenFGHIProject(), room);
    const before = history(view);
    await view.user.click(within(expandDoors()).getByRole('button', { name: 'Door 1 room' }));
    const labels: string[] = [];
    // The room kept, then each cage's reward kept at its default.
    for (let step = 0; step < 12; step += 1) {
      const picker = document.querySelector<HTMLElement>('.contextual-picker-popover');
      if (picker === null) break;
      labels.push(stepLabel());
      await view.user.click(
        await waitFor(() => {
          const option = picker.querySelector<HTMLElement>(
            '[role="option"][data-selected-value="true"]',
          );
          expect(option).not.toBeNull();
          return option!;
        }),
      );
    }
    // The room, then one step per cage the door shows, in cage order.
    expect(labels[0]).toContain('Door 1 room');
    const cages = labels.slice(1).map((label) => /^Cage \d/.exec(label)?.[0]);
    expect(cages.length).toBeGreaterThanOrEqual(2);
    expect(cages.length).toBeLessThanOrEqual(3);
    expect(cages).toEqual(cages.map((_, index) => `Cage ${index + 1}`));
    // Every default kept: nothing changed.
    expect(history(view)).toEqual(before);
  });

  it('opens each step inline under the field it fills, inside the doors table', async () => {
    const room = createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat02'));
    const view = await roomTimeline(createGoldenFGHIProject(), room);
    const doors = expandDoors();
    const table = doors.closest<HTMLElement>('.doors-moment-popover')!;
    await view.user.click(within(doors).getByRole('button', { name: 'Door 1 room' }));
    /** The open step's list: inside the doors table, under the field whose control holds it. */
    const openStep = () => {
      const pickers = document.querySelectorAll<HTMLElement>('.contextual-picker-popover');
      expect(pickers).toHaveLength(1);
      expect(table.contains(pickers[0]!)).toBe(true);
      // No second popover is stacked over the table.
      expect(document.querySelectorAll('[data-radix-popper-content-wrapper]')).toHaveLength(1);
      return pickers[0]!;
    };
    /** The field's control the open step sits under. */
    const fieldOf = (picker: HTMLElement) =>
      table.querySelector(`[aria-controls="${picker.id}"]`)!.getAttribute('aria-label');
    expect(fieldOf(openStep())).toBe('Door 1 room');
    await view.user.click(
      await waitFor(() => {
        const option = openStep().querySelector<HTMLElement>(
          '[role="option"][data-selected-value="true"]',
        );
        expect(option).not.toBeNull();
        return option!;
      }),
    );
    // The room kept, the first cage's reward opens under the cage's own chip.
    await waitFor(() => expect(fieldOf(openStep())).toMatch(/^Cage 1/));
    // Escape drops the flow and leaves the table open.
    await view.user.keyboard('{Escape}');
    expect(document.querySelector('.contextual-picker-popover')).toBeNull();
    expect(table.isConnected).toBe(true);
  });

  it('hangs an open step over the doors table, leaving its rows where they stand', async () => {
    const room = createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat02'));
    const view = await roomTimeline(createGoldenFGHIProject(), room);
    const doors = expandDoors();
    const table = doors.closest<HTMLElement>('.doors-moment-popover')!;
    const rows = table.querySelector<HTMLElement>('.inline-picker-body')!;
    const doorTwo = within(doors)
      .getByRole('button', { name: 'Door 2 room' })
      .closest<HTMLElement>('.door-row')!;
    const doorTwoBefore = doorTwo.outerHTML;
    await view.user.click(within(doors).getByRole('button', { name: 'Door 1 room' }));
    const picker = await waitFor(() => {
      const open = table.querySelector<HTMLElement>('.contextual-picker-popover');
      expect(open).not.toBeNull();
      return open!;
    });
    // The list is in the popover's layer, out of the rows' flow: no row moves or grows.
    expect(picker.parentElement!.classList.contains('inline-picker-layer')).toBe(true);
    expect(rows.contains(picker)).toBe(false);
    expect(rows.querySelector('[role="option"]')).toBeNull();
    expect(doorTwo.isConnected).toBe(true);
    expect(doorTwo.outerHTML).toBe(doorTwoBefore);
    // Keyboard leaves the list as it leaves the field: Shift+Tab returns to the field's control.
    await waitFor(() => expect(picker.contains(document.activeElement)).toBe(true));
    await view.user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(within(doors).getByRole('button', { name: 'Door 1 room' }));
  });

  it('draws a Fields door as its settled row while filled: the room, then each empty cage in turn', async () => {
    const { project, room } = freshFieldsDoors();
    const view = await roomTimeline(project, room);
    const before = history(view);
    const doors = expandDoors();
    const published = within(doors).getByRole('article', { name: 'Door 1 unspecified room offer' });
    await view.user.click(within(doors).getByRole('button', { name: 'Door 1 room' }));
    const picked = await pickOpen(view, /^Combat/);
    // The picked room on the row, pending, with one empty control per cage the room holds.
    await waitFor(() => expect(pendingRow()).not.toBeNull());
    expect(published.closest('[hidden]')).not.toBeNull();
    const roomField = pendingRow()!.querySelector('[data-row-field="room"]')!;
    expect(roomField.textContent).toContain(picked.replace(/ \(.*$/, ''));
    const cages = pendingRewards();
    expect(cages.length).toBeGreaterThanOrEqual(2);
    expect(cages).toEqual(cages.map((_, index) => `Cage ${index + 1} ?`));
    // The picker moves to Cage 1; its type, then its god, stay at that cage.
    expect(currentField()).toBe('0');
    expect(stepLabel()).toContain('Cage 1');
    await pickOpen(view, /^Boon/);
    await waitFor(() => expect(stepOptions().length).toBeGreaterThan(1));
    expect(currentField()).toBe('0');
    await pickOther(view);
    // Cage 1 shows its pick as settled; the picker moves on to Cage 2.
    await waitFor(() => expect(currentField()).toBe('1'));
    expect(pendingRewards()[0]).toMatch(/^Cage 1: Boon/);
    expect(pendingRewards()[1]).toBe('Cage 2 ?');
    expect(history(view).edits).toBe(before.edits);
    for (let cage = 1; cage < cages.length; cage += 1) {
      await waitFor(() => expect(currentField()).toBe(String(cage)));
      await pickOpen(view, /^(Max Health|Gold|Max Magick|Pom)/);
    }
    // One edit, the row as it was drawn, no longer pending.
    await waitFor(() => expect(history(view).edits).toBe(before.edits + 1));
    expect(pendingRow()).toBeNull();
    const taken = within(expandDoors()).getAllByRole('article')[0]!;
    expect(within(taken).getByRole('button', { name: 'Door 1 room' }).textContent).toContain(
      picked.replace(/ \(.*$/, ''),
    );
    expect(within(taken).getAllByRole('button', { name: /^Cage \d: / })).toHaveLength(cages.length);
    await expectOneEdit(view, before);
  });

  it('leaves a Fields door’s row as it was when its flow is dropped after the room', async () => {
    const { project, room } = freshFieldsDoors();
    const view = await roomTimeline(project, room);
    const before = history(view);
    const doors = expandDoors();
    const row = () => within(doors).getByRole('article', { name: 'Door 1 unspecified room offer' });
    const rowBefore = row().outerHTML;
    await view.user.click(within(doors).getByRole('button', { name: 'Door 1 room' }));
    await pickOpen(view, /^Combat/);
    await waitFor(() => expect(currentField()).toBe('0'));
    await view.user.keyboard('{Escape}');
    expect(pendingRow()).toBeNull();
    expect(document.querySelector('.contextual-picker-popover')).toBeNull();
    expect(row().closest('[hidden]')).toBeNull();
    expect(row().outerHTML).toBe(rowBefore);
    expect(history(view)).toEqual(before);
  });

  it('draws a door’s new room with its reward, then moves the picker to that reward', async () => {
    const view = await roomTimeline(loadUnderworldFGCheckpoint(), fRoom);
    const before = history(view);
    await view.user.click(within(expandDoors()).getByRole('button', { name: 'Door 1 room' }));
    const picked = await pickOther(view);
    await waitFor(() => expect(pendingRow()).not.toBeNull());
    expect(pendingRow()!.querySelector('[data-row-field="room"]')!.textContent).toContain(
      picked.replace(/ \(.*$/, ''),
    );
    expect(pendingRewards()).toHaveLength(1);
    expect(pendingRewards()[0]).toMatch(/^Reward/);
    expect(currentField()).toBe('0');
    await pickOpen(view, /^Boon/);
    await waitFor(() => expect(stepOptions().length).toBeGreaterThan(1));
    expect(currentField()).toBe('0');
    await pickOther(view);
    await expectOneEdit(view, before);
  });

  it('takes a Ship door’s room alone', async () => {
    const room = createOccurrenceAddress(oBiome, oOccurrenceIds.intro);
    const view = await roomTimeline(loadSurfaceNOPQProject(), room);
    const before = history(view);
    await view.user.click(within(expandDoors()).getByRole('button', { name: 'Door 1 room' }));
    await pickOther(view);
    await expectOneEdit(view, before);
    expect(doorsEditor()).toBeTruthy();
  });
});
