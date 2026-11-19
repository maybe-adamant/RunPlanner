// @vitest-environment jsdom

import { act, cleanup, configure, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createOccurrenceAddress,
  createOccurrenceId,
  createRouteAddress,
  roomActionKey,
  type OccurrenceAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  createGoldenFGHIProject,
  goldenFBiome,
  goldenGBiome,
} from '@run-planner/test-fixtures/underworld';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { renderWorkspace } from '@planner-test/support/biome-workbench';

afterEach(() => cleanup());

type View = ReturnType<typeof renderWorkspace>;

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
const doorMark = (index: number) =>
  within(map()).getByRole('button', { name: new RegExp(`^Door ${index}\\b`) });
const strip = () => screen.getByRole('slider', { name: 'Moment' });

async function selectMoment(view: View, caption: string): Promise<void> {
  strip().focus();
  for (let step = 0; step < 40; step += 1) {
    if (strip().getAttribute('aria-valuetext') === caption) return;
    await view.user.keyboard('{ArrowRight}');
  }
  throw new Error(`no moment ${caption}`);
}

async function roomTimeline(project: ProjectDocument, room: OccurrenceAddress): Promise<View> {
  const view = renderWorkspace(project, 'Underworld', room.biomeKey);
  act(() => {
    view.application.store.dispatch(semanticOwnerFocused(room));
  });
  await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
  return view;
}

const roomOf = (view: View, room: OccurrenceAddress) =>
  view.application.store
    .getState()
    .projectWorkspace.history!.present.route.biomes.find(
      (biome) => biome.biomeKey === room.biomeKey,
    )!
    .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === room.occurrenceId)!;

describe('room map door marks', () => {
  it('unlocks a locked door from its mark', async () => {
    const room = createOccurrenceAddress(goldenGBiome, createOccurrenceId('golden-g-b1-e1'));
    const project = applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'ReplaceLockedExit',
      occurrence: room,
      exitKey: 'exit2',
      locked: true,
    });
    const view = await roomTimeline(project, room);
    await selectMoment(view, 'At: Doors opened');
    await view.user.click(doorMark(2));
    const popover = screen.getByRole('dialog', { name: 'Door 2' });
    // The door's own row stays beside what the moment lets it do.
    expect(within(popover).getByText('Reward Pool')).toBeTruthy();
    expect(within(popover).queryByRole('button', { name: 'Reroll' })).toBeNull();
    await view.user.click(within(popover).getByRole('button', { name: 'Unlock' }));
    await waitFor(() =>
      expect(roomOf(view, room).roomActions.order.map(roomActionKey)).toContain(
        roomActionKey({ kind: 'unlockExit', exitKey: 'exit2' }),
      ),
    );
    // Its fight opens among the map's own choices at the unlock's moment, never on the Timeline.
    await waitFor(() =>
      expect(strip().getAttribute('aria-valuetext')).toBe('After: Unlock Door 2'),
    );
    await waitFor(() => {
      const fight = document.querySelector<HTMLElement>(
        '.room-map-column [data-row-choice="unlockExitFight"]',
      );
      expect(fight).not.toBeNull();
      expect(
        fight!.querySelector('[aria-expanded="true"]') !== null ||
          fight!.contains(document.activeElement),
      ).toBe(true);
    });
    const timeline = screen.getByRole('region', { name: 'Room Timeline' });
    expect(timeline.querySelector('[aria-expanded="true"]')).toBeNull();
    expect(timeline.contains(document.activeElement)).toBe(false);
  });

  it('unlocks a door once from its mark under StrictMode', async () => {
    const room = createOccurrenceAddress(goldenGBiome, createOccurrenceId('golden-g-b1-e1'));
    const project = applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'ReplaceLockedExit',
      occurrence: room,
      exitKey: 'exit2',
      locked: true,
    });
    configure({ reactStrictMode: true });
    try {
      const view = await roomTimeline(project, room);
      const edits = () => view.application.store.getState().projectWorkspace.history!.past.length;
      await selectMoment(view, 'At: Doors opened');
      const count = edits();
      await view.user.click(doorMark(2));
      const popover = screen.getByRole('dialog', { name: 'Door 2' });
      await view.user.click(within(popover).getByRole('button', { name: 'Unlock' }));
      const unlock = roomActionKey({ kind: 'unlockExit', exitKey: 'exit2' });
      await waitFor(() =>
        expect(roomOf(view, room).roomActions.order.map(roomActionKey)).toContain(unlock),
      );
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(edits()).toBe(count + 1);
      expect(
        roomOf(view, room).roomActions.order.filter(
          (reference) => roomActionKey(reference) === unlock,
        ),
      ).toHaveLength(1);
    } finally {
      configure({ reactStrictMode: false });
    }
  });

  it('presses a reroll of the clicked door and picks its result', async () => {
    const room = createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-b2-e1'));
    const project = applyProjectCommand(loadUnderworldFGCheckpoint(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Underworld'),
      arcanaKeys: ['DoorReroll'],
    });
    const view = await roomTimeline(project, room);
    await selectMoment(view, 'At: Doors opened');
    await view.user.click(doorMark(2));
    const popover = screen.getByRole('dialog', { name: 'Door 2' });
    await view.user.click(within(popover).getByRole('button', { name: 'Reroll' }));
    // No target step: the press names the clicked door, its drawn reward picked next.
    const reward = (await screen.findAllByRole('option')).find(
      (option) => option.getAttribute('aria-disabled') !== 'true',
    )!;
    await view.user.click(reward);
    await waitFor(() =>
      expect(
        roomOf(view, room).roomActions.order.filter((reference) => reference.kind === 'reroll'),
      ).toEqual([
        expect.objectContaining({ target: expect.objectContaining({ exitKey: 'exit2' }) }),
      ]),
    );
  });

  it('leaves by the clicked door at Leave room', async () => {
    const room = createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-b5-e1'));
    const view = await roomTimeline(createGoldenFGHIProject(), room);
    await selectMoment(view, 'At: Leave room');
    await view.user.click(doorMark(2));
    const leave = within(screen.getByRole('dialog', { name: 'Door 2' })).getByRole('button', {
      name: 'Leave room',
    });
    expect(leave.getAttribute('aria-pressed')).toBe('false');
    await view.user.click(leave);
    await view.user.keyboard('{Escape}');
    // The pick stays on the map, at its moment.
    expect(strip().getAttribute('aria-valuetext')).toBe('At: Leave room');
    await view.user.click(doorMark(2));
    expect(
      within(screen.getByRole('dialog', { name: 'Door 2' }))
        .getByRole('button', { name: 'Leave room' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });
});
