// @vitest-environment jsdom

import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { loadSurfaceNProject } from '@run-planner/test-fixtures/surface';
import { roomMapPosition } from '@planner/projections/roomMapMarkers';
import { roomMapCalibrations } from '@planner/ui/room-maps/roomMapCalibration';
import { selectHubTab } from '@planner-test/support/hub-workbench';
import { renderHubDecisionWorkbench } from '@planner-test/support/biome-workbench';

function linkedDoors(): readonly string[] {
  return [
    ...screen
      .getByRole('region', { name: 'Ephyra Hub map' })
      .querySelectorAll<HTMLElement>('[data-hub-slot-key][data-preview]'),
  ].map((door) => door.dataset.hubSlotKey ?? '');
}

describe('HubBoardMap', () => {
  it('keeps its zoom controls collapsed until the map controls are expanded, on both tabs', () => {
    renderHubDecisionWorkbench(loadSurfaceNProject());
    for (const tab of ['Hub Overview', 'Hub Timeline'] as const) {
      selectHubTab(tab);
      expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Map controls' }));
      expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Map controls' }));
    }
  });

  it('takes the zoom shortcuts while the pointer is over the map', () => {
    renderHubDecisionWorkbench(loadSurfaceNProject());
    const viewport = screen.getByRole('region', { name: 'Ephyra Hub map viewport' });
    fireEvent.pointerEnter(viewport);
    expect(fireEvent.keyDown(document.body, { key: '=', ctrlKey: true })).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Map controls' }));
    expect(within(viewport).getByRole('status').textContent).toBe('125%');
    fireEvent.keyDown(document.body, { key: '0', ctrlKey: true });
    expect(within(viewport).getByRole('status').textContent).toBe('100%');
  });

  it('links an Overview row and its door both ways while either is hovered or focused', () => {
    renderHubDecisionWorkbench(loadSurfaceNProject());
    const row = within(screen.getByRole('list', { name: 'Doors in draw order' })).getByRole(
      'listitem',
      { name: 'Combat 05' },
    );
    expect(linkedDoors()).toEqual([]);
    fireEvent.pointerEnter(row);
    expect(linkedDoors()).toEqual(['combat05']);
    fireEvent.pointerLeave(row);
    expect(linkedDoors()).toEqual([]);

    const door = screen.getByRole('button', { name: 'Close Combat 05' });
    fireEvent.pointerEnter(door);
    expect(row.hasAttribute('data-map-pointed')).toBe(true);
    fireEvent.pointerLeave(door);
    expect(row.hasAttribute('data-map-pointed')).toBe(false);
    fireEvent.focus(door);
    expect(row.hasAttribute('data-map-pointed')).toBe(true);
    fireEvent.blur(door);
    expect(row.hasAttribute('data-map-pointed')).toBe(false);

    // A closed door has no row to link.
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'Open Combat 04' }));
    expect(linkedDoors()).toEqual([]);
    expect(
      screen.getByRole('list', { name: 'Doors in draw order' }).querySelector('[data-map-pointed]'),
    ).toBeNull();
  });

  it('marks each combat door by its encounter size and every other door by its room', () => {
    renderHubDecisionWorkbench(loadSurfaceNProject());
    const map = screen.getByRole('region', { name: 'Ephyra Hub map' });
    const corner = (slot: string) =>
      map.querySelector<HTMLElement>(`[data-hub-slot-key="${slot}"] > .room-map-door-room`)!;
    const rating = (slot: string) =>
      corner(slot).querySelector<HTMLElement>('.hub-combat-rating-dot')?.dataset.rating;
    expect(rating('combat12')).toBe('small');
    expect(rating('combat05')).toBe('normal');
    expect(rating('combat01')).toBe('large');
    for (const slot of ['miniBoss01', 'miniBoss02', 'story']) {
      expect(rating(slot)).toBeUndefined();
      expect(corner(slot).querySelector('img')).not.toBeNull();
    }
    // The dot is colour alone, so each door also says its rating.
    expect(
      screen.getByRole('button', { name: 'Close Combat 05' }).getAttribute('aria-description'),
    ).toContain('Normal · 1–2 waves');
    expect(
      within(screen.getByRole('list', { name: 'Map key' }))
        .getAllByRole('listitem')
        .map((entry) => entry.textContent),
    ).toEqual(['Small · 1–2 waves', 'Normal · 1–2 waves', 'Large · 2–3 waves']);
  });

  it('stands each Hub slot door at its door on the calibrated Hub map', () => {
    renderHubDecisionWorkbench(loadSurfaceNProject());
    const hub = catalog.biomeLayouts.values.flatMap((layout) =>
      layout.progression.kind === 'hub' ? [layout.progression] : [],
    )[0]!;
    const room = catalog.rooms.byKey[hub.terminal.roomGameName]!;
    const calibration = roomMapCalibrations[room.gameName]!;
    const markers = [
      ...screen
        .getByRole('region', { name: 'Ephyra Hub map' })
        .querySelectorAll<HTMLElement>('[data-hub-slot-key]'),
    ];
    expect(markers.map((marker) => marker.dataset.hubSlotKey).sort()).toEqual(
      hub.slots.map((slot) => slot.slotKey).sort(),
    );
    for (const slot of hub.slots) {
      const door = room.mapPoints!.exitDoors.find((entry) => entry.id === slot.physicalDoorId)!;
      const { left, top } = roomMapPosition(door, calibration);
      const marker = markers.find((entry) => entry.dataset.hubSlotKey === slot.slotKey)!;
      expect(marker.style.left).toBe(`${left}%`);
      // A few crowded doors are nudged apart vertically for display only.
      expect(Math.abs(parseFloat(marker.style.top) - top)).toBeLessThan(9);
    }
  });
});
