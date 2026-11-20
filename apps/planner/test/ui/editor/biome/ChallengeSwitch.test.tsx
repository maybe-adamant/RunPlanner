// @vitest-environment jsdom

import { takeFirstStepItem } from '@planner-test/support/live-row';
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
} from '@run-planner/engine/authored-project';
import { loadUnderworldFGHICheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { createGoldenFGHIProject, goldenFBiome } from '@run-planner/test-fixtures/underworld';
import type { PlannerApplication } from '@planner/composition/createApplication';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { authoredProjectUndoRequested } from '@planner/state/projectWorkspaceSlice';
import { renderWorkspace } from '@planner-test/support/biome-workbench';
import { pickRoomObjectAction } from '@planner-test/support/occurrence-workbench';

afterEach(() => cleanup());

const hostId = createOccurrenceId('golden-f-b5-e1');
const oneSpotId = createOccurrenceId('golden-h-combat05');

function hostRoom(application: PlannerApplication) {
  const workspace = application.store.getState().projectWorkspace;
  if (workspace.kind !== 'openProject') throw new Error('expected an open project');
  return workspace.history.present.route.biomes
    .find((biome) => biome.biomeKey === 'F')!
    .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === hostId)!;
}

function openHost(application: PlannerApplication) {
  act(() => {
    application.store.dispatch(semanticOwnerFocused(createOccurrenceAddress(goldenFBiome, hostId)));
  });
}

/** Adds the switch of one kind from that kind's toggle. */
async function addSwitch(user: ReturnType<typeof renderWorkspace>['user'], kind: string) {
  await user.click(screen.getByRole('button', { name: kind }));
}

describe('challenge switch rows on the room Overview', () => {
  it('adds a switch, replaces its kind, stands it on an anchor and removes it again', async () => {
    const { application, user } = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'F');
    openHost(application);
    await user.click(screen.getByRole('tab', { name: 'Room Overview' }));

    // A kind's toggle adds that kind on an anchor the edit stores.
    await user.click(screen.getByRole('button', { name: 'Infernal Trove' }));
    expect(hostRoom(application).challengeSwitch?.variantKey).toBe('TimeChallengeSwitch_Money');
    expect(hostRoom(application).challengeSwitch?.anchorId).toBeDefined();

    // Another kind's toggle replaces it.
    await user.click(screen.getByRole('button', { name: 'Unseen Sigil' }));
    expect(hostRoom(application).challengeSwitch?.variantKey).toBe(
      'PerfectClearChallengeSwitch_Pom',
    );

    // Another free anchor is picked in place of the stored one.
    await user.click(screen.getByRole('button', { name: 'Switch spot' }));
    await user.click(
      screen
        .getAllByRole('option', { name: /^A\d+$/ })
        .find((option) => option.getAttribute('data-selected-value') !== 'true')!,
    );
    expect(hostRoom(application).challengeSwitch?.anchorId).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Unseen Sigil' }));
    expect(hostRoom(application).challengeSwitch).toBeUndefined();
    act(() => {
      application.store.dispatch(authoredProjectUndoRequested());
    });
    expect(hostRoom(application).challengeSwitch?.variantKey).toBe(
      'PerfectClearChallengeSwitch_Pom',
    );
  });

  it('refuses a second object on a one-spot room until the first leaves', async () => {
    const { application, user } = renderWorkspace(
      loadUnderworldFGHICheckpoint(),
      'Underworld',
      'H',
    );
    const room = () => {
      const workspace = application.store.getState().projectWorkspace;
      if (workspace.kind !== 'openProject') throw new Error('expected an open project');
      return workspace.history.present.route.biomes
        .find((biome) => biome.biomeKey === 'H')!
        .topology!.occurrences.find((occurrence) => occurrence.occurrenceId === oneSpotId)!;
    };
    act(() => {
      application.store.dispatch(
        semanticOwnerFocused(
          createOccurrenceAddress(createBiomeAddress('Underworld', 'H'), oneSpotId),
        ),
      );
    });
    await user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    await user.click(screen.getByRole('button', { name: 'Stygian Well' }));
    expect(room().stygianWell).toBeDefined();
    for (const kind of ['Infernal Trove', 'Unseen Sigil', 'Moon Monument'])
      expect(screen.getByRole<HTMLButtonElement>('button', { name: kind }).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Stygian Well' }));
    expect(room().stygianWell).toBeUndefined();
    await addSwitch(user, 'Infernal Trove');
    expect(room().challengeSwitch?.variantKey).toBe('TimeChallengeSwitch_Money');
  });

  it("adds the observed switch's use from its object entry", async () => {
    const { application, user } = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'F');
    openHost(application);
    await user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    await addSwitch(user, 'Infernal Trove');
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));

    await pickRoomObjectAction(user, 'Infernal Trove', 'Press Infernal Trove');
    // The press asks its fight's outcome: nothing is selected until it is answered.
    await takeFirstStepItem(user);
    expect(
      hostRoom(application).roomActions.order.some(
        (reference) => reference.kind === 'interactChallengeSwitch',
      ),
    ).toBe(true);
    expect(hostRoom(application).challengeSwitch?.outcome).toBe('left');
  });

  it("picks a pressed switch's outcome with or without its Nectar on its Timeline row", async () => {
    const { application, user } = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'F');
    openHost(application);
    await user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    await addSwitch(user, 'Unseen Sigil');
    await user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await pickRoomObjectAction(user, 'Unseen Sigil', 'Press Unseen Sigil');

    // Pressing the switch asks its outcome in the same picker, as one edit.
    await user.click(await screen.findByRole('option', { name: 'succeed with Nectar' }));
    expect(hostRoom(application).challengeSwitch).toMatchObject({
      outcome: 'hitless',
      nectarDropped: true,
    });

    // The Timeline's own control; the map mirrors it at the press's moment.
    await user.click(
      within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
        name: 'Switch outcome: succeed with Nectar',
      }),
    );
    await user.click(screen.getByRole('option', { name: 'fail' }));
    expect(hostRoom(application).challengeSwitch).toMatchObject({
      outcome: 'failed',
      nectarDropped: false,
    });
  });
});
