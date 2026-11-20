// @vitest-environment jsdom

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  type OccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  loadUnderworldFGCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { renderWorkspace } from '@planner-test/support/biome-workbench';
import { queryTimelineRow } from '@planner-test/support/timeline-rows';

afterEach(() => cleanup());

const postboss = createOccurrenceId('golden-f-preboss-shop:postboss');
const shop = createOccurrenceId('golden-f-preboss-shop');

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
const strip = () => screen.getByRole('slider', { name: 'Moment' });
const trailMarks = () =>
  [...map().querySelectorAll<HTMLElement>('[data-point="trail"]')].map((mark) =>
    mark.getAttribute('aria-label'),
  );
const liveMarks = () =>
  [...map().querySelectorAll<HTMLElement>('[data-point="live"]')].map((mark) =>
    mark.getAttribute('aria-label'),
  );

/** Opens the room's Timeline in the biome workspace, at the room as it stands now. */
async function openRoom(project: ProjectDocument, room: OccurrenceId) {
  const view = renderWorkspace(project, 'Underworld', 'F');
  act(() => {
    view.application.store.dispatch(
      semanticOwnerFocused(createOccurrenceAddress(createBiomeAddress('Underworld', 'F'), room)),
    );
  });
  await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
  return view;
}

describe('trail marks', () => {
  it('keeps a used rack and fountain faint where they stood, from their rows on', async () => {
    const view = await openRoom(loadUnderworldFGCheckpoint(), postboss);
    expect(trailMarks()).toEqual(['Fountain, taken', 'Keepsake Rack, taken']);
    // As the room is entered, both still stand, unused.
    strip().focus();
    await view.user.keyboard('{ArrowRight}');
    await waitFor(() => expect(trailMarks()).toEqual([]));
    expect(liveMarks()).toEqual(expect.arrayContaining(['Fountain', 'Keepsake Rack']));
  });

  it('reopens a used rack’s row, its keepsake a step of it, from its trail mark', async () => {
    const view = await openRoom(loadUnderworldFGCheckpoint(), postboss);
    await view.user.click(within(map()).getByRole('button', { name: 'Keepsake Rack, taken' }));
    const picker = screen.getByRole('dialog', { name: 'Keepsake Rack' });
    const use = within(picker).getByRole('option', { name: 'Use Keepsake Rack' });
    expect(use.getAttribute('data-selected-value')).toBe('true');
    await view.user.click(use);
    expect(await screen.findByRole('dialog', { name: 'Choose Keepsake' })).toBeTruthy();
  });

  it('removes a used rack’s row from its trail mark, as its Timeline row’s Remove does', async () => {
    const view = await openRoom(loadUnderworldFGCheckpoint(), postboss);
    expect(queryTimelineRow('Use Keepsake Rack')).not.toBeNull();
    const edits = view.application.store.getState().projectWorkspace.history!.past.length;
    await view.user.click(within(map()).getByRole('button', { name: 'Keepsake Rack, taken' }));
    await view.user.click(
      within(screen.getByRole('dialog', { name: 'Keepsake Rack' })).getByRole('button', {
        name: 'Remove Use Keepsake Rack',
      }),
    );
    await waitFor(() => expect(queryTimelineRow('Use Keepsake Rack')).toBeNull());
    expect(view.application.store.getState().projectWorkspace.history!.past.length).toBe(edits + 1);
    // Back on its mark, unused.
    expect(trailMarks()).toEqual(['Fountain, taken']);
  });

  it('shows the last item bought from a shop slot', async () => {
    await openRoom(loadUnderworldWorldShopTravelDealCheckpoint(), shop);
    // Travel Deal restocked Max Health's slot with Armor, bought after it.
    expect(trailMarks()).toEqual(['Armor · Travel Deal, taken']);
  });
});
