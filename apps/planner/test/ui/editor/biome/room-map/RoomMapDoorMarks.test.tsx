// @vitest-environment jsdom

import { takeStepDefaults } from '@planner-test/support/live-row';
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
import { loadSurfaceNOPQProject, nBiome } from '@run-planner/test-fixtures/surface';
import {
  createGoldenFGHIProject,
  goldenFBiome,
  goldenGBiome,
} from '@run-planner/test-fixtures/underworld';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { roomKindIcon } from '@planner/ui/editor/biome/roomIcon';
import { renderWorkspace } from '@planner-test/support/biome-workbench';

afterEach(() => cleanup());

type View = ReturnType<typeof renderWorkspace>;

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
// A door's mark, not a reroll's reward chip on the moment rail under the map.
const doorMark = (index: number) =>
  within(map()).getByRole('button', {
    name: new RegExp(`^Door ${index}\\b(?!.*reroll reward)`),
  });
const strip = () => screen.getByRole('slider', { name: 'Moment' });

async function selectMoment(view: View, caption: string): Promise<void> {
  strip().focus();
  for (let step = 0; step < 40; step += 1) {
    if (strip().getAttribute('aria-valuetext') === caption) return;
    await view.user.keyboard('{ArrowRight}');
  }
  throw new Error(`no moment ${caption}`);
}

async function roomTimeline(
  project: ProjectDocument,
  room: OccurrenceAddress,
  routeKey: 'Underworld' | 'Surface' = 'Underworld',
): Promise<View> {
  const view = renderWorkspace(project, routeKey, room.biomeKey);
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
  it("shows the Pre-Hub's exit into the Hub by the Hub's icon in its ring", async () => {
    const room = createOccurrenceAddress(nBiome, createOccurrenceId('surface-n-prehub'));
    await roomTimeline(loadSurfaceNOPQProject(), room, 'Surface');
    const exit = within(map()).getByRole('img', { name: 'Hub' });
    expect(exit.hasAttribute('data-ring')).toBe(false);
    expect(exit.querySelector('.room-map-door-face img')?.getAttribute('src')).toBe(
      roomKindIcon({ kind: 'hub', biomeKey: 'N' }),
    );
  });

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
    expect(within(popover).queryByRole('button', { name: /^Reroll/ })).toBeNull();
    await view.user.click(within(popover).getByRole('button', { name: 'Unlock' }));
    // Its fight is the unlock's next step, as drawn by default, in the same picker.
    expect(await takeStepDefaults(view.user)).toEqual([expect.stringContaining('As drawn')]);
    await waitFor(() =>
      expect(roomOf(view, room).roomActions.order.map(roomActionKey)).toContain(
        roomActionKey({ kind: 'unlockExit', exitKey: 'exit2' }),
      ),
    );
    await waitFor(() =>
      expect(strip().getAttribute('aria-valuetext')).toBe('After: Unlock Door 2'),
    );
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
      await takeStepDefaults(view.user);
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
    await view.user.click(within(popover).getByRole('button', { name: /^Reroll/ }));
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

  it("presses a second reroll of the door at the first reroll's moment", async () => {
    const room = createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-b2-e1'));
    const project = applyProjectCommand(loadUnderworldFGCheckpoint(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Underworld'),
      arcanaKeys: ['DoorReroll'],
    });
    const view = await roomTimeline(project, room);
    const pressReroll = async () => {
      await view.user.click(doorMark(2));
      const popover = screen.getByRole('dialog', { name: 'Door 2' });
      await view.user.click(within(popover).getByRole('button', { name: /^Reroll/ }));
      const reward = (await screen.findAllByRole('option')).find(
        (option) => option.getAttribute('aria-disabled') !== 'true',
      )!;
      await view.user.click(reward);
    };
    const rerolls = () =>
      roomOf(view, room).roomActions.order.filter((reference) => reference.kind === 'reroll');
    await selectMoment(view, 'At: Doors opened');
    await pressReroll();
    await waitFor(() => expect(rerolls()).toHaveLength(1));
    // The map stays at the first reroll's own moment.
    await waitFor(() => expect(strip().getAttribute('aria-valuetext')).toMatch(/Reroll/));
    await view.user.keyboard('{Escape}');
    await pressReroll();
    // A second press, not a change to the first.
    await waitFor(() =>
      expect(rerolls()).toEqual([
        expect.objectContaining({ target: expect.objectContaining({ exitKey: 'exit2' }) }),
        expect.objectContaining({ target: expect.objectContaining({ exitKey: 'exit2' }) }),
      ]),
    );
  });

  it("changes an earlier reroll's drawn reward from its moment's chip, pressing no new reroll", async () => {
    const room = createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-b2-e1'));
    const project = applyProjectCommand(loadUnderworldFGCheckpoint(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: createRouteAddress('Underworld'),
      arcanaKeys: ['DoorReroll'],
    });
    const view = await roomTimeline(project, room);
    const firstEnabled = async () =>
      (await screen.findAllByRole('option')).find(
        (option) => option.getAttribute('aria-disabled') !== 'true',
      )!;
    const pressReroll = async () => {
      await view.user.click(doorMark(2));
      const popover = screen.getByRole('dialog', { name: 'Door 2' });
      await view.user.click(within(popover).getByRole('button', { name: /^Reroll/ }));
      await view.user.click(await firstEnabled());
    };
    const rerolls = () =>
      roomOf(view, room).roomActions.order.filter((reference) => reference.kind === 'reroll');
    await selectMoment(view, 'At: Doors opened');
    await pressReroll();
    await waitFor(() => expect(rerolls()).toHaveLength(1));
    await view.user.keyboard('{Escape}');
    await pressReroll();
    await waitFor(() => expect(rerolls()).toHaveLength(2));
    await view.user.keyboard('{Escape}');
    const pressed = rerolls();
    // Each press's moment holds its drawn reward as a chip.
    const rerollChips = () =>
      within(strip())
        .getAllByRole('group')
        .filter((group) => /Reroll/.test(group.getAttribute('aria-label') ?? ''))
        .map((group) => within(group).getByRole('button', { name: /reroll reward/ }));
    expect(rerollChips()).toHaveLength(2);
    const reward = (chip: HTMLElement) => chip.getAttribute('aria-description');
    const [first, second] = rerollChips().map(reward);
    await view.user.click(rerollChips()[0]!);
    // The chip's moment is selected, and its picker lists rewards until one is chosen.
    expect(strip().getAttribute('aria-valuetext')).toMatch(/Reroll/);
    await screen.findAllByRole('option');
    for (let step = 0; step < 3 && screen.queryAllByRole('option').length > 0; step += 1) {
      const option = screen.getAllByRole('option').find(
        (candidate) =>
          candidate.getAttribute('aria-disabled') !== 'true' &&
          // A reward neither press drew, so the later press stays valid.
          ![first, second].some((drawn) => candidate.textContent?.includes(drawn ?? '')),
      )!;
      await view.user.click(option);
    }
    await waitFor(() => expect(reward(rerollChips()[0]!)).not.toBe(first));
    expect(reward(rerollChips()[1]!)).toBe(second);
    // The same two presses, in their order: no new press.
    expect(rerolls()).toEqual(pressed);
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
