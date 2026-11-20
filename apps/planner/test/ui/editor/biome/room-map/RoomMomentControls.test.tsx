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
const momentChoices = () => screen.queryByRole('group', { name: 'Moment choices' });
const strip = () => screen.getByRole('slider', { name: 'Moment' });

/** Steps the moment strip until its caption names the wanted moment. */
async function selectMoment(
  user: ReturnType<typeof renderWorkspace>['user'],
  caption: string,
): Promise<void> {
  strip().focus();
  for (let step = 0; step < 40; step += 1) {
    if (strip().getAttribute('aria-valuetext') === caption) return;
    await user.keyboard('{ArrowRight}');
  }
  throw new Error(`no moment ${caption}`);
}

describe('room moment controls', () => {
  it("mirrors the Timeline's Fig Leaf at its moment, and nothing at Now", async () => {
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
    expect(momentChoices()).toBeNull();

    // Room entered holds no Timeline choice here: the encounter's customization stays in Overview.
    await selectMoment(view.user, 'At: Room entered');
    expect(momentChoices()).toBeNull();

    await selectMoment(view.user, 'At: Encounter started');
    const mirrored = within(momentChoices()!).getByRole('button', { name: 'Fig Leaf skip' });
    const original = timeline().getByRole('button', { name: 'Fig Leaf skip' });
    expect(mirrored).not.toBe(original);
    expect(mirrored.id).not.toBe(original.id);
    expect(mirrored.getAttribute('aria-pressed')).toBe('false');

    await view.user.click(mirrored);
    expect(
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find((room) => room.occurrenceId === nOccurrenceIds.preHub)
        ?.encounters.figLeafSkipByPhase,
    ).toMatchObject({ Encounter: true });
    expect(
      within(momentChoices()!)
        .getByRole('button', { name: 'Fig Leaf skip' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      timeline().getByRole('button', { name: 'Fig Leaf skip' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it("mirrors a collected boon's offer at its moment", async () => {
    const view = renderOccurrenceWorkbench(
      loadUnderworldFGCheckpoint(),
      'Underworld',
      'F',
      occurrenceById(createOccurrenceId('golden-f-start')),
    );
    openRoomTab('Room Timeline');
    strip().focus();
    for (let step = 0; step < 40; step += 1) {
      if (strip().getAttribute('aria-valuetext')?.startsWith('After: Collect') === true) break;
      await view.user.keyboard('{ArrowRight}');
    }
    expect(
      within(momentChoices()!).getAllByRole('button', { name: /^Edit Trait/ }).length,
    ).toBeGreaterThan(0);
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
    await takeLive(user, 'Locked doors', 'Unlock Door 2');
    await takeStepDefaults(user);
    const unlockRow = [...screen.getByRole('list', { name: 'Room timeline' }).children].find(
      (row) => row.getAttribute('data-room-action-key')?.includes('exit2'),
    ) as HTMLElement;
    await user.click(unlockRow);
    expect(momentChoices()).toBeNull();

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

  it("mirrors a Boss defeat's draws once, at its own defeat", async () => {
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
    await selectMoment(user, 'At: Boss defeated');
    const choices = momentChoices()!;
    expect(within(choices).getAllByRole('button', { name: 'Edit Judgment' })).toHaveLength(1);
    expect(within(choices).getAllByRole('button', { name: 'Edit Crystal Figurine' })).toHaveLength(
      1,
    );
    // The draws' dialog is the Timeline's: the copy opens it there, never a second one.
    await user.click(within(choices).getByRole('button', { name: 'Edit Judgment' }));
    expect(screen.getAllByRole('dialog', { name: 'Judgment editor' })).toHaveLength(1);
  });
});
