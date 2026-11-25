// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';

import type { WorkspaceRoomMap } from '@planner/projections/structured-workspace';
import { RoomMapColumn, type RoomMapStage } from '@planner/ui/editor/biome/room-map/RoomMapColumn';
import { RoomMapHighlightScope } from '@planner/ui/editor/biome/room-map/RoomMapHighlightScope';
import type { RoomMapPlacements } from '@planner/ui/editor/biome/room-map/RoomMapPoints';

afterEach(cleanup);

// N_Combat01, entered from its Hub door at the start its hidden return door stands at.
const points = catalog.rooms.byKey.N_Combat01!.mapPoints!;
const returnDoor = points.exitDoors.find((door) => door.standsAtHeroStartId !== undefined)!;
const hubEntry = returnDoor.standsAtHeroStartId!;
const start = points.heroStarts.find((candidate) => candidate.id === hubEntry)!;
const map: WorkspaceRoomMap = {
  doors: [{ id: returnDoor.id, x: start.x, y: start.y, doorIndex: 1, entryId: hubEntry }],
  sideDoors: [],
  entries: points.heroStarts.map(({ id, x, y }) => ({ id, x, y })),
  anchors: [],
  chaosPoints: [],
  fieldsCagePoints: [],
  fieldsOptionalPoints: [],
  shopItems: [],
};

const placements = (entryId: number): Omit<RoomMapPlacements, 'preview'> => ({
  entryId,
  entryEligible: [entryId],
  entryNumbers: new Map([[entryId, 1]]),
  anchors: new Map(),
  anchorNumbers: new Map(),
  fieldsPoints: new Map(),
  shopItems: new Map(),
});

function EphyraMap({ stage }: { readonly stage: RoomMapStage }) {
  return (
    <RoomMapHighlightScope scope="ephyra">
      <RoomMapColumn
        gameName="N_Combat01"
        map={map}
        placements={placements(hubEntry)}
        roomIdentity="ephyra"
        stage={stage}
        title="Combat 01"
      />
    </RoomMapHighlightScope>
  );
}

const marks = () =>
  within(screen.getByRole('group', { name: 'Combat 01 map points' }))
    .getAllByRole('img')
    .map((mark) => mark.getAttribute('aria-label'));

const key = () =>
  within(screen.getByRole('list', { name: 'Map key' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('an Ephyra return door at its Hub entry', () => {
  it('is one mark on the Overview: the shut exit that is also the entry', () => {
    render(<EphyraMap stage="overview" />);
    expect(marks()).toEqual(['Entry · exit']);
    expect(key()).toEqual(['Entry · exit']);
  });

  it('is one mark on the Timeline: the door, named the entry too', () => {
    render(<EphyraMap stage="closed" />);
    expect(marks()).toEqual(['Door 1 · Entry · Closed']);
    expect(key()).toEqual(['Entry · exit']);
  });
});
