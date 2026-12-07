// @vitest-environment jsdom

import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createOccurrenceAddress,
  createOccurrenceId,
  createRouteStartKeepsakeSelectionAddress,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import {
  createGoldenFGHIProject,
  goldenFBiome,
  goldenGBiome,
} from '@run-planner/test-fixtures/underworld';
import {
  loadUnderworldAutomaticBossCheckpoint,
  loadUnderworldFGCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadSurfaceNProject, nOccurrenceIds } from '@run-planner/test-fixtures/surface';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { renderOccurrenceWorkbench, renderWorkspace } from '@planner-test/support/biome-workbench';
import { occurrenceById, openRoomTab } from '@planner-test/support/occurrence-workbench';
import { takeLive, takeStepDefaults } from '@planner-test/support/live-row';

afterEach(() => cleanup());

const timeline = () => within(screen.getByRole('region', { name: 'Room Timeline' }));
const strip = () => screen.getByRole('slider', { name: 'Moment' });
/** The chips under one moment's tick, named by its caption. */
const chipsOf = (moment: string) => within(strip()).queryByRole('group', { name: moment });

describe('room moment rail', () => {
  it("holds the Timeline's Fig Leaf under its moment, and a chip selects its moment", async () => {
    const project = applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Surface'),
      keepsakeKey: 'SkipEncounterKeepsake',
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'N',
      occurrenceById(nOccurrenceIds.preHub),
    );
    openRoomTab('Room Timeline');
    expect(strip().getAttribute('aria-valuetext')).toBe('Now');
    // Room entered holds no Timeline choice here: the encounter's customization stays in Overview.
    expect(chipsOf('At: Room entered')).toBeNull();

    const mirrored = within(chipsOf('At: Encounter started')!).getByRole('button', {
      name: 'Fig Leaf skip',
    });
    const original = timeline().getByRole('button', { name: 'Fig Leaf skip' });
    expect(mirrored).not.toBe(original);
    expect(mirrored.id).not.toBe(original.id);
    expect(mirrored.getAttribute('aria-pressed')).toBe('false');

    await view.user.click(mirrored);
    expect(strip().getAttribute('aria-valuetext')).toBe('At: Encounter started');
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find((room) => room.occurrenceId === nOccurrenceIds.preHub)
        ?.encounters.figLeafSkipByPhase,
    ).toMatchObject({ Encounter: true });
    expect(
      within(chipsOf('At: Encounter started')!)
        .getByRole('button', { name: 'Fig Leaf skip' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      timeline().getByRole('button', { name: 'Fig Leaf skip' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it("shows a collected boon's offer as its moment's chip, opening the offer", async () => {
    const view = renderOccurrenceWorkbench(
      loadUnderworldFGCheckpoint(),
      'Underworld',
      'F',
      occurrenceById(createOccurrenceId('golden-f-start')),
    );
    openRoomTab('Room Timeline');
    const collect = [...strip().querySelectorAll<HTMLElement>('[data-moment^="action:"]')].find(
      (tick) => within(tick).queryByRole('group') !== null,
    )!;
    const chip = within(within(collect).getByRole('group')).getByRole('button', {
      name: /^Edit Trait/,
    });
    await view.user.click(chip);
    expect(strip().getAttribute('aria-valuetext')).toMatch(/^After: Collect/);
    expect(
      view.application.store.getState().editorSession.traitDialogTarget ?? null,
    ).not.toBeNull();
  });

  it("leaves a locked door's fight to the door's mark, which reopens its unlock", async () => {
    const host = createOccurrenceAddress(goldenGBiome, createOccurrenceId('golden-g-b1-e1'));
    const locked = applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'ReplaceLockedExit',
      occurrence: host,
      exitKey: 'exit2',
      locked: true,
    });
    const { application, user } = renderWorkspace(locked, 'Underworld', 'G');
    act(() => {
      application.store.dispatch(semanticOwnerFocused(host));
    });
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await takeLive(user, /^Door 2/, 'Unlock');
    await takeStepDefaults(user);
    const unlockRow = [...screen.getByRole('list', { name: 'Room timeline' }).children].find(
      (row) => row.getAttribute('data-room-action-key')?.includes('exit2'),
    ) as HTMLElement;
    await user.click(unlockRow);
    const unlockTick = strip().querySelector<HTMLElement>('[data-selected]')!;
    expect(within(unlockTick).queryByRole('group')).toBeNull();
    // The unlock's tick shows the door it unlocks, by its number, under the lock.
    expect(unlockTick.querySelector('.door-chip-face .door-chip-number')?.textContent).toBe('2');
    expect(unlockTick.querySelector('.moment-rail-face .icon-toggle-lock')).not.toBeNull();

    const map = screen
      .getAllByRole('region')
      .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
    await user.click(within(map).getByRole('button', { name: /^Door 2/ }));
    await user.click(await screen.findByRole('button', { name: 'Unlock' }));
    const unlock = screen
      .getAllByRole('option', { name: /^Unlock/ })
      .find((option) => option.getAttribute('data-selected-value') === 'true')!;
    await user.click(unlock);
    expect(document.querySelector('.contextual-picker-popover')?.textContent).toContain('As drawn');
  });

  it("holds a Boss defeat's draws once each, as chips at its own defeat", async () => {
    const { application, user } = renderWorkspace(
      loadUnderworldAutomaticBossCheckpoint(),
      'Underworld',
      'F',
    );
    act(() => {
      application.store.dispatch(
        semanticOwnerFocused(
          createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-preboss-shop:boss')),
        ),
      );
    });
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    expect(timeline().getAllByRole('button', { name: 'Edit Judgment' })).toHaveLength(1);
    const choices = chipsOf('At: Boss defeated')!;
    expect(within(choices).getAllByRole('button', { name: 'Edit Judgment' })).toHaveLength(1);
    expect(within(choices).getAllByRole('button', { name: 'Edit Crystal Figurine' })).toHaveLength(
      1,
    );
    // The draws' dialog is the Timeline's: the chip opens it there, never a second one.
    await user.click(
      within(chipsOf('At: Boss defeated')!).getByRole('button', { name: 'Edit Judgment' }),
    );
    expect(screen.getAllByRole('dialog', { name: 'Judgment editor' })).toHaveLength(1);
  });
});
