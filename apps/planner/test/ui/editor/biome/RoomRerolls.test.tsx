// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { type PlannerApplication } from '@planner/composition/createApplication';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { openLeavePicker, renderWorkspace } from '@planner-test/support/biome-workbench';
import { liveChip, takeLive } from '@planner-test/support/live-row';

afterEach(cleanup);

const f = createBiomeAddress('Underworld', 'F');
const source = createOccurrenceId('golden-f-b2-e1');

function withArcana(project: ProjectDocument, arcanaKeys: readonly string[]): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: { kind: 'route', routeKey: project.route.routeKey },
    arcanaKeys,
  });
}

function presses(application: PlannerApplication) {
  return application.store
    .getState()
    .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'F')!
    .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === source)!
    .roomActions.order.filter((action) => action.kind === 'reroll');
}

async function openDoors(view: ReturnType<typeof renderWorkspace>) {
  act(() =>
    view.application.store.dispatch(semanticOwnerFocused(createOccurrenceAddress(f, source))),
  );
  const details = screen.getByRole('complementary', { name: 'Details' });
  await view.user.click(within(details).getByRole('tab', { name: 'Room Timeline' }));
  return within(details);
}

/** The room's door chips on the live row, where a press on a door is added. */
function doorChips(): HTMLElement[] {
  const row = document.querySelector<HTMLElement>('.timeline-live-row');
  return row === null ? [] : within(row).queryAllByRole('button', { name: /^Door \d/ });
}

/** The room's door presses on its Timeline, in order. */
function pressRows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-door-press]')];
}

/**
 * Appends a press on its door: its chip's Reroll stages the press and opens its reward picker,
 * where the first offered reward is taken, step by step; the press and its reward are then
 * placed as one edit.
 */
async function appendPress(view: ReturnType<typeof renderWorkspace>, door: RegExp) {
  const count = presses(view.application).length;
  const edits = view.application.store.getState().projectWorkspace.history!.past.length;
  await takeLive(view.user, door, 'Reroll');
  await screen.findByRole('listbox');
  // Nothing is placed while the reward is being chosen.
  expect(presses(view.application)).toHaveLength(count);
  for (let step = 0; step < 4 && screen.queryByRole('listbox') !== null; step += 1) {
    const option = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .find((candidate) => candidate.getAttribute('aria-disabled') !== 'true')!;
    await view.user.click(option);
  }
  await waitFor(() => expect(presses(view.application)).toHaveLength(count + 1));
  expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(edits + 1);
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
}

describe('RoomRerolls', () => {
  it('appends presses from the live row as Timeline rows and removes a press', async () => {
    const view = renderWorkspace(
      withArcana(loadUnderworldFGCheckpoint(), ['DoorReroll']),
      'Underworld',
      'F',
    );
    await openDoors(view);
    // Choosing the door and then its reward places the press with that reward.
    await appendPress(view, /^Door 2/);
    const [row] = pressRows();
    expect(within(row!).getByText('Reroll')).toBeTruthy();
    // The press names its door by the door's chip: its number.
    expect(within(row!).getByRole('list', { name: 'Door 2' }).textContent).toBe('2');
    expect(within(row!).getByRole('button', { name: 'Door 2 reroll reward' })).toBeTruthy();
    // The doors keep their first draws; the press row's chips show them as it leaves them.
    expect(screen.queryAllByRole('img', { name: /^Rerolled into / })).toHaveLength(0);
    expect(within(row!).getByRole('list', { name: 'Door summary' })).toBeTruthy();

    await appendPress(view, /^Door 1/);
    await waitFor(() => expect(presses(view.application)).toHaveLength(2));
    const [first, second] = presses(view.application);
    await view.user.click(
      within(pressRows()[0]!).getByRole('button', { name: /^Remove .* from timeline$/ }),
    );
    await waitFor(() => expect(presses(view.application)).toEqual([second]));
    expect(first).not.toEqual(second);
  });

  it('shows a door press refused at an empty pool, and none without the card', async () => {
    let view = renderWorkspace(
      withArcana(loadUnderworldFGCheckpoint(), ['DoorReroll']),
      'Underworld',
      'F',
    );
    await openDoors(view);
    for (const door of [/^Door 2/, /^Door 1/, /^Door 2/]) {
      const count = presses(view.application).length;
      await appendPress(view, door);
      await waitFor(() => expect(presses(view.application)).toHaveLength(count + 1));
    }
    // The pool spent, each door still lists its press, refused beside the rerolls held.
    await view.user.click(liveChip(/^Door 1/));
    expect(
      (await screen.findByRole('option', { name: /^Reroll/ })).getAttribute('aria-disabled'),
    ).toBe('true');
    cleanup();

    view = renderWorkspace(loadUnderworldFGCheckpoint(), 'Underworld', 'F');
    await openDoors(view);
    expect(doorChips()).toEqual([]);
  });

  it('edits a press reward on its own Timeline row and shows the final reward on the Leave row', async () => {
    const view = renderWorkspace(
      withArcana(loadUnderworldFGCheckpoint(), ['DoorReroll']),
      'Underworld',
      'F',
    );
    await openDoors(view);
    await appendPress(view, /^Door 2/);
    await waitFor(() => expect(presses(view.application)).toHaveLength(1));
    const [press] = presses(view.application);
    if (press?.kind !== 'reroll') throw new Error('Door 2 press is missing');
    const row = pressRows()[0]!;
    // The row is edited in place: no link elsewhere.
    expect(within(row).queryByRole('button', { name: 'Doors' })).toBeNull();
    // Picking Door 2 to leave shows its reward as the press left it.
    const exitDoor = async () =>
      within(
        await openLeavePicker(view.user, screen.getByRole('complementary', { name: 'Details' })),
      ).getByRole('option', { name: /^Door 2 ·/ });
    await view.user.click(await exitDoor());
    expect((await exitDoor()).getAttribute('data-selected-value')).toBe('true');
  });
});
