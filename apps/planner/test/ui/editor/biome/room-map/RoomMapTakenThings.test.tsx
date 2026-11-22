// @vitest-environment jsdom

import { act, cleanup, screen, waitFor } from '@testing-library/react';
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

afterEach(() => cleanup());

const postboss = createOccurrenceId('golden-f-preboss-shop:postboss');
const shop = createOccurrenceId('golden-f-preboss-shop');

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
const strip = () => screen.getByRole('slider', { name: 'Moment' });
const marks = () =>
  [...map().querySelectorAll<HTMLElement>('.room-map-point')].map((mark) =>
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

describe('taken things on the room map', () => {
  it('draws a used rack and fountain only at moments they still stand', async () => {
    const view = await openRoom(loadUnderworldFGCheckpoint(), postboss);
    expect(marks()).not.toEqual(expect.arrayContaining(['Fountain']));
    expect(marks()).not.toEqual(expect.arrayContaining(['Keepsake Rack']));
    // As the room is entered, both still stand, unused.
    strip().focus();
    await view.user.keyboard('{ArrowRight}');
    await waitFor(() =>
      expect(marks()).toEqual(expect.arrayContaining(['Fountain', 'Keepsake Rack'])),
    );
  });

  it('leaves a bought shop slot empty', async () => {
    await openRoom(loadUnderworldWorldShopTravelDealCheckpoint(), shop);
    // Travel Deal restocked Max Health's slot with Armor, bought after it.
    expect(marks().some((label) => label?.startsWith('Armor'))).toBe(false);
  });
});
