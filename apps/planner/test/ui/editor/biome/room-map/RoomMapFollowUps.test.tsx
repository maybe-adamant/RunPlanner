// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createOccurrenceAddress,
  createOccurrenceId,
  createRouteAddress,
  type OccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import {
  loadUnderworldFGCheckpoint,
  loadUnderworldFStygianWellCheckpoint,
  loadUnderworldTwistScyllaCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { createGoldenFGHIProject, goldenFBiome } from '@run-planner/test-fixtures/underworld';
import type { WorkspaceRowChoice } from '@planner/projections/structured-workspace';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { renderWorkspace } from '@planner-test/support/biome-workbench';
import { withoutRoomActionOrder } from '@planner-test/support/gallery/galleryCase';

afterEach(() => cleanup());

const postboss = createOccurrenceId('golden-f-preboss-shop:postboss');
const switchRoom = createOccurrenceId('golden-f-b5-e1');

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
const caption = () => screen.getByRole('slider', { name: 'Moment' }).getAttribute('aria-valuetext');

/** The F Postboss with the screen-reroll card held, so its Well and Pool can reroll. */
function withScreenRerolls(): ProjectDocument {
  const held = applyProjectCommand(loadUnderworldFStygianWellCheckpoint(), catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: createRouteAddress('Underworld'),
    arcanaKeys: ['DoorReroll'],
  });
  return applyProjectCommand(held, catalog, {
    kind: 'ReplaceJudgmentArcana',
    judgment: {
      kind: 'judgmentArcana',
      routeKey: 'Underworld',
      biomeKey: 'F',
      occurrenceId: createOccurrenceId('golden-f-preboss-shop:boss'),
      phaseKey: 'Encounter',
    },
    arcanaKeys: ['ScreenReroll', 'StartingGold', 'HealthRegen', 'BonusDodge', 'TradeOff'],
  });
}

/** Takes a map thing's verb from its spot, on the room's Timeline in the biome workspace. */
async function takeOnMap(
  project: ProjectDocument,
  room: OccurrenceId,
  thing: string,
  verb: string,
) {
  const view = renderWorkspace(project, 'Underworld', 'F');
  act(() => {
    view.application.store.dispatch(
      semanticOwnerFocused(createOccurrenceAddress(goldenFBiome, room)),
    );
  });
  await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
  expect(caption()).toBe('Now');
  await view.user.click(within(map()).getByRole('button', { name: thing }));
  await view.user.click(screen.getByRole('option', { name: verb }));
}

/**
 * The placed row's moment is selected and its choice opens among the map's moment choices: a
 * picker opens, a toggle takes focus. Nothing on the Timeline opens or takes focus.
 */
async function expectOpenedOnMap(moment: string, choice: WorkspaceRowChoice): Promise<void> {
  await waitFor(() => expect(caption()).toBe(moment));
  await waitFor(() => {
    const holder = document.querySelector<HTMLElement>(
      `.room-map-column [data-row-choice="${choice}"]`,
    );
    expect(holder).not.toBeNull();
    expect(
      holder!.querySelector('[aria-expanded="true"]') !== null ||
        holder!.contains(document.activeElement),
    ).toBe(true);
  });
  const timeline = screen.getByRole('region', { name: 'Room Timeline' });
  expect(timeline.querySelector('[aria-expanded="true"]')).toBeNull();
  expect(timeline.contains(document.activeElement)).toBe(false);
}

describe('room map follow-ups', () => {
  it("opens a Well reroll's restocked list on the map", async () => {
    await takeOnMap(withScreenRerolls(), postboss, 'Stygian Well', 'Reroll');
    await expectOpenedOnMap('After: Reroll Well', 'stygianWellRoll');
  });

  it("opens a Pool reroll's restocked list on the map", async () => {
    await takeOnMap(withScreenRerolls(), postboss, 'Pool of Purging', 'Reroll');
    await expectOpenedOnMap('After: Reroll Pool', 'purgingPoolRoll');
  });

  it("opens a Fateful Twist's result on the map", async () => {
    await takeOnMap(
      withoutRoomActionOrder(loadUnderworldTwistScyllaCheckpoint(), 'F', postboss, 2),
      postboss,
      'Stygian Well',
      'Buy Fateful Twist',
    );
    await expectOpenedOnMap('After: Buy Fateful Twist', 'stygianWellTwist');
  });

  it("opens the Keepsake Rack's keepsake on the map", async () => {
    await takeOnMap(
      withoutRoomActionOrder(loadUnderworldFGCheckpoint(), 'F', postboss, 1),
      postboss,
      'Keepsake Rack',
      'Use Keepsake Rack',
    );
    await expectOpenedOnMap('After: Use Keepsake Rack', 'keepsake');
  });

  it("opens a pressed switch's outcome on the map", async () => {
    const project = applyProjectCommand(createGoldenFGHIProject(), catalog, {
      kind: 'ReplaceChallengeSwitch',
      occurrence: createOccurrenceAddress(goldenFBiome, switchRoom),
      variantKey: 'PerfectClearChallengeSwitch_Pom',
    });
    await takeOnMap(project, switchRoom, 'Unseen Sigil', 'Press Unseen Sigil');
    await expectOpenedOnMap('After: Use Unseen Sigil', 'challengeSwitchOutcome');
  });
});
