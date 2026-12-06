// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  createGoldenFGHIProject,
  goldenGBiome,
  goldenIBiome,
} from '@run-planner/test-fixtures/underworld';
import type { PlannerApplication } from '@planner/composition/createApplication';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import {
  requireWorkspaceBiome,
  projectStructuredWorkspaceFixture,
} from '@planner-test/fixtures/structuredWorkspace';
import { takeLive, takeStepDefaults } from '@planner-test/support/live-row';
import { pressWithPickedResult } from '@planner-test/support/reroll-press';
import { renderWorkspace } from '@planner-test/support/biome-workbench';
import { galleryCases } from '@planner-test/support/gallery/cases';
import { buildGalleryProject } from '@planner-test/support/gallery/galleryCase';

afterEach(() => cleanup());

function focusRoom(
  application: PlannerApplication,
  address: ReturnType<typeof createOccurrenceAddress>,
) {
  act(() => {
    application.store.dispatch(semanticOwnerFocused(address));
  });
}

function timelineRows(): HTMLElement[] {
  return [...screen.getByRole('list', { name: 'Room timeline' }).children] as HTMLElement[];
}

const doorsOpenRow = () =>
  timelineRows().find((row) => row.getAttribute('data-map-stage') === 'open')!;

function mapDoor(doorIndex: number): HTMLElement {
  const map = screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
  // At Doors opened a door's mark is a button opening its row; otherwise a picture.
  return [...within(map).queryAllByRole('img'), ...within(map).queryAllByRole('button')].find(
    (point) => point.getAttribute('aria-label')?.startsWith(`Door ${doorIndex}`),
  )!;
}

const sources = (element: Element | null | undefined) =>
  [...(element?.querySelectorAll('img') ?? [])].map((icon) => icon.getAttribute('src'));

/** The rewards the door's mark holds in its ring. */
const mapFace = (doorIndex: number) =>
  sources(mapDoor(doorIndex).querySelector('.room-map-door-face'));

describe('room map door steps', () => {
  it('previews a Clockwork Goal door by its countdown in its ring, with its room badge', async () => {
    const sourceId = createOccurrenceId('golden-i-combat01');
    const project = createGoldenFGHIProject();
    const batch = requireWorkspaceBiome(
      projectStructuredWorkspaceFixture(project).workspace,
      'I',
    ).nodes.find(
      (node) =>
        node.kind === 'ordinaryBatch' &&
        node.source.kind === 'occurrence' &&
        node.source.occurrenceId === sourceId,
    );
    if (batch?.kind !== 'ordinaryBatch') throw new Error('the source room has no doors');
    const goal = batch.targets.find(
      (target) => target.door.offerRewardSurface.rewards[0]?.clockworkGoalsRemaining !== undefined,
    )!;

    const { application, user } = renderWorkspace(project, 'Underworld', 'I');
    focusRoom(application, createOccurrenceAddress(goldenIBiome, sourceId));
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await user.click(doorsOpenRow());
    // The game's door shows the countdown of goals remaining as its reward preview.
    const face = mapFace(goal.index);
    expect(face).toHaveLength(1);
    expect(face[0]).toMatch(/ClockworkCountdown\d/);
    expect(mapDoor(goal.index).querySelector('.room-map-door-room')).not.toBeNull();
  });

  it('shows a locked door unlocked from its unlock row on', async () => {
    // G_Combat01: its second door can lock.
    const host = createOccurrenceAddress(goldenGBiome, createOccurrenceId('golden-g-b1-e1'));
    const locked = applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'ReplaceLockedExit',
      occurrence: host,
      exitKey: 'exit2',
      locked: true,
    });
    const { application, user } = renderWorkspace(locked, 'Underworld', 'G');
    focusRoom(application, host);
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await takeLive(user, 'Locked doors', 'Unlock Door 2');
    await takeStepDefaults(user);
    await waitFor(() =>
      expect(
        timelineRows().some((row) => row.getAttribute('data-room-action-key')?.includes('exit2')),
      ).toBe(true),
    );

    await user.click(doorsOpenRow());
    expect(mapDoor(2).getAttribute('data-locked')).not.toBeNull();
    expect(mapDoor(2).getAttribute('aria-label')).toMatch(/ · Locked$/);

    const unlockRow = timelineRows().find((row) =>
      row.getAttribute('data-room-action-key')?.includes('exit2'),
    )!;
    await user.click(unlockRow);
    expect(mapDoor(2).getAttribute('data-locked')).toBeNull();
    expect(mapDoor(2).getAttribute('aria-label')).not.toMatch(/Locked/);

    const leaveRow = timelineRows().find((row) => row.classList.contains('timeline-leave-row'))!;
    await user.click(leaveRow);
    expect(mapDoor(2).getAttribute('data-locked')).toBeNull();
  });

  it('marks a door locked under the Enshrouded curse by its lock, its number kept, naming both', async () => {
    const entry = galleryCases.find((candidate) => candidate.id === 'room-map-locked-enshrouded')!;
    const { application, user } = renderWorkspace(buildGalleryProject(entry), 'Underworld', 'G');
    focusRoom(
      application,
      createOccurrenceAddress(goldenGBiome, createOccurrenceId('golden-g-b2-e1')),
    );
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await user.click(doorsOpenRow());
    const door = mapDoor(2);
    expect(door.getAttribute('aria-label')).toMatch(/ · Locked · Hidden by Enshrouded/);
    const corner = door.querySelectorAll('.door-modifier');
    expect(corner).toHaveLength(1);
    expect(corner[0]!.getAttribute('data-modifier')).toBe('locked');
    expect(door.querySelector('.room-map-door-number')?.textContent).toBe('2');
    // The open door's other door shows the curse alone.
    expect(mapDoor(1).querySelector('.door-modifier')?.getAttribute('data-modifier')).toBe(
      'enshrouded',
    );
    // The doors table has room for every modifier: the lock is its toggle, the curse its mark.
    await user.click(screen.getByRole('button', { name: 'Edit doors' }));
    const row = within(screen.getByRole('group', { name: 'Door rows' }))
      .getAllByRole('article')
      .find((candidate) => candidate.textContent?.includes('Door 2'))!;
    expect(within(row).getByRole('button', { name: 'Lock Door 2' })).toBeTruthy();
    expect(within(row).getByRole('img', { name: 'Hidden by Enshrouded' })).toBeTruthy();
  });

  it("shows a rerolled door's new rewards from its reroll row on", async () => {
    const f = createBiomeAddress('Underworld', 'F');
    const sourceId = createOccurrenceId('golden-f-b2-e1');
    const withCard = applyProjectCommand(loadUnderworldFGCheckpoint(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: { kind: 'route', routeKey: 'Underworld' },
      arcanaKeys: ['DoorReroll'],
    });
    const projected = projectStructuredWorkspaceFixture(withCard);
    const batch = requireWorkspaceBiome(projected.workspace, 'F').nodes.find(
      (node) =>
        node.kind === 'ordinaryBatch' &&
        node.source.kind === 'occurrence' &&
        node.source.occurrenceId === sourceId,
    );
    if (batch?.kind !== 'ordinaryBatch' || batch.rerolls === undefined)
      throw new Error('the source room has no Rerolls list');
    const door1Key = semanticAddressKey(
      createIncomingRewardAddress(f, createOccurrenceId('golden-f-b3-e1')),
    );
    const rerolled: ProjectDocument = await pressWithPickedResult(
      withCard,
      batch.rerolls.interactionKey,
      door1Key,
      batch.targets[0]?.door.offerRewardSurface.rewards[0]?.offer,
    );

    const { application, user } = renderWorkspace(rerolled, 'Underworld', 'F');
    focusRoom(application, createOccurrenceAddress(f, sourceId));
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));

    await user.click(doorsOpenRow());
    const firstDraw = mapFace(1);
    const pressRow = timelineRows().find((row) => row.hasAttribute('data-door-press'))!;
    // The pressed chip shows its room, then its rewards.
    const pressedRewards = sources(
      within(within(pressRow).getByRole('list', { name: 'Door summary' }))
        .getAllByRole('listitem')
        .find((chip) => chip.getAttribute('aria-label')?.startsWith('Door 1')),
    ).slice(1);
    expect(pressedRewards).not.toEqual(firstDraw);

    await user.click(pressRow);
    expect(mapFace(1)).toEqual(pressedRewards);

    const leaveRow = timelineRows().find((row) => row.classList.contains('timeline-leave-row'))!;
    await user.click(leaveRow);
    expect(mapFace(1)).toEqual(pressedRewards);
  });
});
