// @vitest-environment jsdom

import type { ReactElement } from 'react';
import { catalog } from '@run-planner/hades2-catalog';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { WorkspaceRoomMap } from '@planner/projections/structured-workspace';
import { roomMapMarkers } from '@planner/projections/roomMapMarkers';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { RoomMapColumn } from '@planner/ui/editor/biome/room-map/RoomMapColumn';
import { RoomMapHighlightScope } from '@planner/ui/editor/biome/room-map/RoomMapHighlightScope';
import { RoomMapLegend, RoomMapSpots } from '@planner/ui/editor/biome/room-map/RoomMapPoints';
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

/** The same room with an object spot, a Fields cage point and a Fields pickup point. */
const setupMap: WorkspaceRoomMap = {
  ...map,
  anchors: [{ id: 2, x: 7200, y: 8200 }],
  fieldsCagePoints: [{ id: 3, x: 7300, y: 8300 }],
  fieldsOptionalPoints: [{ id: 4, x: 7400, y: 8400 }],
};

function LiveMap({
  foeHotspot,
  live,
  roomMap = map,
  stage = 'open',
}: {
  readonly foeHotspot?: (trigger: ReactElement) => ReactElement;
  readonly live?: Live;
  readonly roomMap?: WorkspaceRoomMap;
  readonly stage?: Parameters<typeof RoomMapColumn>[0]['stage'];
}) {
  return (
    <RoomMapHighlightScope scope="live">
      <RoomMapColumn
        foeHotspot={foeHotspot}
        gameName="F_PreBoss01"
        {...(live === undefined ? {} : { live })}
        map={roomMap}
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
        stage={stage}
        title="Preboss"
      />
    </RoomMapHighlightScope>
  );
}

const marks = () =>
  within(screen.getByRole('group', { name: 'Preboss map points' }))
    .getAllByRole('img')
    .map((mark) => mark.getAttribute('aria-label'));

const keyNames = () =>
  within(screen.getByRole('list', { name: 'Map key' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('room map live marks', () => {
  it('draws the entry and Melinoë as two marks, an assumed spot like an exact one', () => {
    render(
      <LiveMap
        live={{
          biomeKey: 'F',
          hero: assumed,
          things: [{ key: 'pom', label: 'Pom', spot: exact }],
        }}
      />,
    );
    expect(marks()).toEqual(['Entry E1', 'Melinoë', 'Pom']);
    expect(
      screen.getByRole('group', { name: 'Preboss map points' }).querySelector('[data-arranged]'),
    ).toBeNull();
    // The key names no assumed spot.
    expect(keyNames()).not.toContain('Assumed');
  });

  it('draws the entry at its start point, as Overview does, and Melinoë at its end', () => {
    // Erebus's Preboss entered at its left pair: HeroStart 50065, then HeroEnd 50059.
    const room = catalog.rooms.byKey['F_PreBoss01']!;
    const points = room.mapPoints!;
    const preboss: WorkspaceRoomMap = {
      ...map,
      entries: points.heroStarts.map(({ id, x, y }) => ({ id, x, y })),
    };
    const end = points.heroEnds.find((point) => point.id === 50059)!;
    const placements = {
      entryId: 50065,
      entryEligible: [50065, 560626],
      entryNumbers: new Map([
        [50065, 1],
        [560626, 2],
      ]),
      anchors: new Map(),
      anchorNumbers: new Map(),
      fieldsPoints: new Map(),
      shopItems: new Map(),
    };
    const entryPlace = (stage: 'overview' | 'open') => {
      render(
        <RoomMapColumn
          gameName="F_PreBoss01"
          {...(stage === 'open'
            ? { live: { biomeKey: 'F', hero: { ...end, precision: 'exact' as const }, things: [] } }
            : {})}
          map={preboss}
          placements={placements}
          roomIdentity="preboss"
          stage={stage}
          title="Preboss"
        />,
      );
      const entries = screen.getAllByRole('img', { name: /^Entry/ });
      const place = entries.map((entry) => [entry.style.left, entry.style.top]);
      const hero = screen.queryByRole('img', { name: 'Melinoë' });
      const heroPlace = hero === null ? undefined : [hero.style.left, hero.style.top];
      cleanup();
      return { place, heroPlace };
    };
    const overview = entryPlace('overview');
    const timeline = entryPlace('open');
    expect(overview.place).toHaveLength(1);
    expect(timeline.place).toEqual(overview.place);
    expect(timeline.heroPlace).toBeDefined();
    expect(timeline.heroPlace).not.toEqual(timeline.place[0]);
  });

  it('draws a fight’s foes at their spot and opens its choices from them', () => {
    const foe = {
      kind: 'combat' as const,
      phaseKey: 'Encounter',
      definitionKey: 'GeneratedF',
      label: 'Erebus foes',
      icon: { kind: 'combat' as const, biomeKey: 'F' },
      spot: { x: 7200, y: 8200, precision: 'arranged' as const },
    };
    render(<LiveMap live={{ biomeKey: 'F', hero: assumed, things: [], foe }} />);
    expect(marks()).toEqual(['Entry E1', 'Melinoë', 'Erebus foes']);
    const mark = screen.getByRole('img', { name: 'Erebus foes' });
    expect(mark.dataset.foe).toBeDefined();
    expect(mark.querySelector('img')).not.toBeNull();
    cleanup();
    render(
      <LiveMap
        foeHotspot={(trigger) => trigger}
        live={{
          biomeKey: 'F',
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
    expect(screen.getByRole('button', { name: 'Hecate' }).dataset.foe).toBeDefined();
  });

  it('draws no Melinoë where the moment has no spot for her', () => {
    render(<LiveMap live={{ biomeKey: 'F', things: [] }} />);
    expect(marks()).toEqual(['Entry E1']);
  });

  it('draws at a moment only what stands in the room, leaving the setup spots to the Overview', () => {
    render(<LiveMap live={{ biomeKey: 'F', things: [] }} roomMap={setupMap} />);
    expect(marks()).toEqual(['Entry E1']);
    expect(keyNames()).toEqual(['Entry']);
    cleanup();
    render(<LiveMap roomMap={setupMap} stage="overview" />);
    expect(marks()).toEqual([
      'Object spot',
      'Fields cage point',
      'Fields pickup point',
      'Entry E1',
    ]);
    expect(keyNames()).toEqual(['Entry', 'Object', 'Cage', 'Pickup']);
  });

  it('pictures the Contract pedestal as the item standing on it, the pedestal while unknown', () => {
    const apollo = {
      offer: {
        rewardType: 'Boon',
        payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
      },
      boosted: false,
    };
    render(
      <LiveMap
        live={{
          biomeKey: 'F',
          things: [
            {
              key: 'pedestal',
              label: 'Apollo',
              object: 'contractPedestal',
              reward: apollo,
              spot: exact,
            },
          ],
        }}
      />,
    );
    const item = screen.getByRole('img', { name: 'Apollo' });
    expect(item.querySelector('img')?.getAttribute('src')).toBe(
      rewardIcon('ApolloUpgrade', 'world'),
    );
    expect(item.dataset.world).toBeDefined();
    cleanup();
    render(
      <LiveMap
        live={{
          biomeKey: 'F',
          things: [{ key: 'pedestal', label: 'Pedestal', object: 'contractPedestal', spot: exact }],
        }}
      />,
    );
    expect(
      screen.getByRole('img', { name: 'Pedestal' }).querySelector('img')?.getAttribute('src'),
    ).toBe(traitIcon('InfernalContractBoon'));
  });

  it('marks the planned entry where no moment is shown', () => {
    render(<LiveMap />);
    expect(marks()).toEqual(['Entry E1']);
  });
});

describe('room map key', () => {
  const calibration = roomMapCalibrations.F_PreBoss01!;

  it('names Entry only for a room with one', () => {
    render(<RoomMapLegend chaos={false} markers={roomMapMarkers(map, calibration)} />);
    expect(keyNames()).toEqual(['Entry']);
    cleanup();
    render(<RoomMapLegend chaos markers={roomMapMarkers({ ...map, entries: [] }, calibration)} />);
    expect(keyNames()).toEqual(['Chaos']);
  });

  it.each([
    'B_Combat21',
    'F_Combat17',
    'F_Combat18',
    'F_Reprieve01',
    'H_Intro',
    'I_Boss01',
    'I_Intro',
    'N_Combat04',
    'N_Combat09',
    'N_Opening01',
    'O_Story01',
    'P_Combat04',
    'P_PreBoss01_Shop',
  ])(
    'turns each entry’s number in %s toward the map, away from the frame it stands by',
    (image) => {
      const room = catalog.rooms.byKey[image.replace(/_Shop$/, '')]!;
      const entries = room.mapPoints!.heroStarts.map(({ id, x, y }) => ({ id, x, y }));
      const markers = roomMapMarkers({ ...map, entries }, roomMapCalibrations[image]!);
      render(
        <RoomMapSpots
          markers={markers}
          placements={{
            entryEligible: entries.map((entry) => entry.id),
            entryNumbers: new Map(entries.map((entry, index) => [entry.id, index + 1])),
            anchors: new Map(),
            anchorNumbers: new Map(),
            fieldsPoints: new Map(),
            shopItems: new Map(),
            preview: { kind: 'entry' },
          }}
        />,
      );
      for (const entry of markers.entries) {
        const mark = screen.getByRole('img', {
          name: `Entry E${entries.findIndex((point) => point.id === entry.id) + 1}`,
        });
        expect(mark.querySelector('.room-map-number')).not.toBeNull();
        // The number stands on the side of its mark nearer the map's middle.
        expect(mark.dataset.badgeX === 'left').toBe(entry.left > 50);
        expect(mark.dataset.badgeY === 'below').toBe(entry.top < 50);
      }
    },
  );
});
