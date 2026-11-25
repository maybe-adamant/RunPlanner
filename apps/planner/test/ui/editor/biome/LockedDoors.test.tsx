// @vitest-environment jsdom

import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createExitSelectionAddress,
  createOccurrenceAddress,
  createOccurrenceId,
} from '@run-planner/engine/authored-project';
import { createGoldenFGHIProject, goldenGBiome } from '@run-planner/test-fixtures/underworld';
import type { PlannerApplication } from '@planner/composition/createApplication';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import {
  authoredProjectCommandDispatched,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import {
  expandDoors,
  leaveOptionNames,
  openLeavePicker,
  renderWorkspace,
} from '@planner-test/support/biome-workbench';
import { takeLive, takeStepDefaults } from '@planner-test/support/live-row';
import { lockIcon, lockOpenIcon } from '@planner/ui/controls/lockIcon';

afterEach(() => cleanup());

// G_Combat01: its second door can lock.
const hostId = createOccurrenceId('golden-g-b1-e1');

function hostRoom(application: PlannerApplication) {
  const workspace = application.store.getState().projectWorkspace;
  if (workspace.kind !== 'openProject') throw new Error('expected an open project');
  return workspace.history.present.route.biomes
    .find((biome) => biome.biomeKey === 'G')!
    .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === hostId)!;
}

function openHost(application: PlannerApplication) {
  act(() => {
    application.store.dispatch(semanticOwnerFocused(createOccurrenceAddress(goldenGBiome, hostId)));
  });
}

async function openDoorRows(user: ReturnType<typeof renderWorkspace>['user']) {
  await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
  expandDoors();
}

describe('locked doors', () => {
  it('locks a door on its row, presses it from the Doors object and leaves through it', async () => {
    const { application, user } = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'G');
    openHost(application);
    await user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    expect(screen.queryByRole('button', { name: 'Lock Doors' })).toBeNull();
    await openDoorRows(user);
    // Door 1 never locks.
    expect(screen.queryByRole('button', { name: 'Lock Door 1' })).toBeNull();
    const lock = () => screen.getByRole('button', { name: 'Lock Door 2' });
    expect(lock().getAttribute('aria-pressed')).toBe('false');
    await user.click(lock());
    expect(hostRoom(application).lockedExits).toEqual(['exit2']);
    expect(lock().getAttribute('aria-pressed')).toBe('true');
    // Its fight is customized on its press row only, never among the doors.
    // The Timeline's own launcher; the map mirrors it at the Unlock row's moment.
    const customize = () =>
      within(screen.getByRole('region', { name: 'Room Timeline' })).queryAllByRole('button', {
        name: /Customize locked door fight/,
      });
    expect(customize()).toHaveLength(0);
    // The Doors opened line shows the door locked.
    expect(
      screen
        .getByRole('button', { name: 'Edit doors' })
        .querySelector('.door-modifier[data-modifier="locked"]'),
    ).not.toBeNull();
    // A door still locked is not offered for leaving.
    const exitNames = async () => {
      const names = leaveOptionNames(await openLeavePicker(user));
      await user.keyboard('{Escape}');
      return names;
    };
    expect((await exitNames()).some((name) => name.startsWith('Door 2'))).toBe(false);

    await takeLive(user, 'Locked doors', 'Unlock Door 2');
    await takeStepDefaults(user);
    expect(hostRoom(application).roomActions.order.at(-1)).toEqual({
      kind: 'unlockExit',
      exitKey: 'exit2',
    });
    expect(customize()).toHaveLength(1);
    expect(customize()[0]!.closest('[role="dialog"]')).toBeNull();

    expect((await exitNames()).some((name) => name.startsWith('Door 2'))).toBe(true);
  });

  it("unlocking the last locked door turns the room's locks off", async () => {
    const { application, user } = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'G');
    openHost(application);
    await openDoorRows(user);
    const lock = () => screen.getByRole('button', { name: 'Lock Door 2' });
    await user.click(lock());
    expect(hostRoom(application).lockedExits).toEqual(['exit2']);

    await user.click(lock());
    expect(hostRoom(application).lockedExits).toBeUndefined();
    expect(lock().getAttribute('aria-pressed')).toBe('false');
    act(() => {
      application.store.dispatch(authoredProjectUndoRequested());
    });
    expect(hostRoom(application).lockedExits).toEqual(['exit2']);
    expect(lock().getAttribute('aria-pressed')).toBe('true');
  });

  it('marks the shut doors when the room is left through a door still locked', async () => {
    const { application, user } = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'G');
    openHost(application);
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const trigger = () => screen.getByRole('button', { name: 'Edit doors' });
    expect(trigger().getAttribute('aria-expanded')).toBe('false');

    act(() => {
      application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceLockedExit',
          occurrence: createOccurrenceAddress(goldenGBiome, hostId),
          exitKey: 'exit2',
          locked: true,
        }),
      );
    });
    // A lock alone needs nothing of the doors.
    expect(trigger().hasAttribute('data-has-findings')).toBe(false);
    act(() => {
      application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'SetExitSelection',
          selection: createExitSelectionAddress(goldenGBiome, {
            kind: 'occurrence',
            occurrenceId: hostId,
          }),
          value: { kind: 'normal', exitKey: 'exit2' },
        }),
      );
    });
    expect(trigger().hasAttribute('data-has-findings')).toBe(true);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('shows each door by its lock, shut or open, while its toggle cannot change', async () => {
    const { application, user } = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'G');
    // G_Combat10, deep enough for a challenge switch, whose second door can lock.
    const switchHostId = createOccurrenceId('golden-g-b4-e1');
    act(() => {
      application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(goldenGBiome, switchHostId)),
      );
    });
    await openDoorRows(user);
    const lock = () => screen.getByRole('button', { name: 'Lock Door 2' });
    const shape = () => lock().querySelector('img.artwork-label-icon')?.getAttribute('src');
    expect(shape()).toBe(lockOpenIcon);
    await user.click(lock());
    expect(shape()).toBe(lockIcon);
    await user.click(lock());

    // A challenge switch keeps the doors unlocked: the toggle cannot change and stays open.
    await user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    await user.click(screen.getByRole('button', { name: 'Infernal Trove' }));
    await openDoorRows(user);
    expect((lock() as HTMLButtonElement).disabled).toBe(true);
    expect(lock().getAttribute('aria-pressed')).toBe('false');
    expect(shape()).toBe(lockOpenIcon);
  });
});
