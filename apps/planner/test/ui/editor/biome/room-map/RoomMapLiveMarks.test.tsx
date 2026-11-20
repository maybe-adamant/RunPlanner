// @vitest-environment jsdom

import type { ReactElement } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { WorkspaceRoomMap } from '@planner/projections/structured-workspace';
import { roomMapMarkers } from '@planner/projections/roomMapMarkers';
import { RoomMapColumn } from '@planner/ui/editor/biome/room-map/RoomMapColumn';
import { RoomMapHighlightScope } from '@planner/ui/editor/biome/room-map/RoomMapHighlightScope';
import { RoomMapLegend } from '@planner/ui/editor/biome/room-map/RoomMapPoints';
import { roomMapCalibrations } from '@planner/ui/room-maps/roomMapCalibration';

afterEach(cleanup);

const map: WorkspaceRoomMap = {
  doors: [],
  sideDoors: [],
  entries: [{ id: 1, x: 7000, y: 8400 }],
  anchors: [],
  chaosPoints: [],
  fieldsCagePoints: [],
  fieldsOptionalPoints: [],
  shopItems: [],
};

type Live = NonNullable<Parameters<typeof RoomMapColumn>[0]['live']>;

const exact = { x: 7000, y: 8400, precision: 'exact' as const };
const assumed = { x: 7100, y: 8300, precision: 'arranged' as const };

function LiveMap({
  foeHotspot,
  live,
}: {
  readonly foeHotspot?: (trigger: ReactElement) => ReactElement;
  readonly live?: Live;
}) {
  return (
    <RoomMapHighlightScope scope="live">
      <RoomMapColumn
        foeHotspot={foeHotspot}
        gameName="F_PreBoss01"
        {...(live === undefined ? {} : { live })}
        map={map}
        placements={{
          entryId: 1,
          entryEligible: [1],
          entryNumbers: new Map([[1, 1]]),
          anchors: new Map(),
          anchorNumbers: new Map(),
          fieldsPoints: new Map(),
          shopItems: new Map(),
        }}
        roomIdentity="live"
        stage="open"
        title="Preboss"
      />
    </RoomMapHighlightScope>
  );
}

const marks = () =>
  within(screen.getByRole('group', { name: 'Preboss map points' }))
    .getAllByRole('img')
    .map((mark) => ({
      name: mark.getAttribute('aria-label'),
      assumed: mark.dataset.arranged !== undefined,
    }));

const keyNames = () =>
  within(screen.getByRole('list', { name: 'Map key' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('room map live marks', () => {
  it('draws the entry and Melinoë as two marks, each assumed only where its spot is', () => {
    render(
      <LiveMap
        live={{
          biomeKey: 'F',
          entry: exact,
          hero: assumed,
          things: [{ key: 'pom', label: 'Pom', spot: exact }],
        }}
      />,
    );
    expect(marks()).toEqual([
      { name: 'Entry', assumed: false },
      { name: 'Melinoë', assumed: true },
      { name: 'Pom', assumed: false },
    ]);
  });

  it('draws a fight’s foes at their spot, assumed where arranged, and opens its choices from them', () => {
    const foe = {
      kind: 'combat' as const,
      phaseKey: 'Encounter',
      definitionKey: 'GeneratedF',
      label: 'Erebus foes',
      icon: { kind: 'combat' as const, biomeKey: 'F' },
      spot: { x: 7200, y: 8200, precision: 'arranged' as const },
    };
    render(<LiveMap live={{ biomeKey: 'F', entry: exact, hero: assumed, things: [], foe }} />);
    expect(marks()).toEqual([
      { name: 'Entry', assumed: false },
      { name: 'Melinoë', assumed: true },
      { name: 'Erebus foes', assumed: true },
    ]);
    const mark = screen.getByRole('img', { name: 'Erebus foes' });
    expect(mark.dataset.foe).toBeDefined();
    expect(mark.querySelector('img')).not.toBeNull();
    cleanup();
    render(
      <LiveMap
        foeHotspot={(trigger) => trigger}
        live={{
          biomeKey: 'F',
          entry: exact,
          things: [],
          foe: {
            ...foe,
            kind: 'boss',
            definitionKey: 'BossHecate01',
            label: 'Hecate',
            icon: { kind: 'boss', biomeKey: 'F' },
            spot: exact,
          },
        }}
      />,
    );
    const button = screen.getByRole('button', { name: 'Hecate' });
    expect(button.dataset.arranged).toBeUndefined();
  });

  it('draws no Melinoë where the moment has no spot for her', () => {
    render(<LiveMap live={{ biomeKey: 'F', entry: exact, things: [] }} />);
    expect(marks()).toEqual([{ name: 'Entry', assumed: false }]);
  });

  it('marks the planned entry where no moment is shown', () => {
    render(<LiveMap />);
    expect(marks()).toEqual([{ name: 'Entry E1', assumed: false }]);
  });
});

describe('room map key', () => {
  const calibration = roomMapCalibrations.F_PreBoss01!;

  it('names Assumed only while an assumed spot is drawn, and Entry only for a room with one', () => {
    const markers = roomMapMarkers(map, calibration);
    render(<RoomMapLegend chaos={false} markers={markers} />);
    expect(keyNames()).toEqual(['Entry']);
    cleanup();
    render(<RoomMapLegend arranged chaos={false} markers={markers} />);
    expect(keyNames()).toEqual(['Entry', 'Assumed']);
    cleanup();
    render(
      <RoomMapLegend
        arranged={false}
        chaos
        markers={roomMapMarkers({ ...map, entries: [] }, calibration)}
      />,
    );
    expect(keyNames()).toEqual(['Chaos']);
  });
});
