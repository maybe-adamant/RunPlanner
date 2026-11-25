// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createOccurrenceAddress, createOccurrenceId } from '@run-planner/engine/authored-project';
import {
  createGoldenFGHIProject,
  goldenFBiome,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import { renderWorkspace } from '@planner-test/support/biome-workbench';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';

afterEach(() => cleanup());

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;

/** The exit marks the map draws: each name, and whether it shows what lies behind it. */
const exitMarks = () =>
  [...map().querySelectorAll<HTMLElement>('.room-map-door')].map(
    (mark) =>
      `${mark.getAttribute('aria-label')}${mark.querySelector('.room-map-door-face') === null ? '' : ' [face]'}`,
  );

const keyNames = () =>
  within(within(map()).getByRole('list', { name: 'Map key' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('room map projections', () => {
  it('draws shut exits with no face on the Overview, and their faces on the Timeline once they open', async () => {
    const view = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'F');
    act(() => {
      view.application.store.dispatch(
        semanticOwnerFocused(
          createOccurrenceAddress(goldenFBiome, createOccurrenceId('golden-f-b5-e1')),
        ),
      );
    });
    await view.user.click(screen.getByRole('tab', { name: 'Room Overview' }));
    const shut = exitMarks().filter((mark) => mark.startsWith('Exit'));
    expect(shut.length).toBeGreaterThan(0);
    expect(shut.every((mark) => mark === 'Exit')).toBe(true);
    expect(exitMarks().some((mark) => mark.endsWith('[face]'))).toBe(false);
    expect(map().querySelectorAll('.room-map-door .room-map-door-number')).toHaveLength(0);
    expect(keyNames()).toContain('Exit');
    expect(keyNames()).toContain('Entry');

    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const doorsOpened = [
      ...screen
        .getByRole('list', { name: 'Room timeline' })
        .querySelectorAll<HTMLElement>(':scope > li'),
    ].find((row) => row.dataset.mapStage === 'open')!;
    fireEvent.pointerDown(doorsOpened);
    expect(keyNames()).toContain('Exit');
    expect(exitMarks().some((mark) => mark.startsWith('Door 1') && mark.endsWith('[face]'))).toBe(
      true,
    );
  });

  it('marks a Fields reward on the Timeline map by its slot kind: a cage’s or an optional one', async () => {
    const view = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'H');
    act(() => {
      view.application.store.dispatch(
        semanticOwnerFocused(
          createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat02')),
        ),
      );
    });
    await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    // As the room is entered, every cage and optional slot holds its reward.
    screen.getByRole('slider', { name: 'Moment' }).focus();
    await view.user.keyboard('{ArrowRight}');
    const slotMarks = () =>
      [
        ...map().querySelectorAll<HTMLElement>(
          '.room-map-point[data-point="live"] .room-map-number',
        ),
      ].map((badge) => `${badge.textContent} ${badge.className}`);
    await waitFor(() => expect(slotMarks().some((mark) => mark.startsWith('C'))).toBe(true));
    expect(slotMarks().some((mark) => mark.startsWith('O'))).toBe(true);
    for (const mark of slotMarks())
      expect(mark).toContain(
        mark.startsWith('C') ? 'room-map-place-cage' : 'room-map-place-optional',
      );
  });
});
