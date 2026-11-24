// @vitest-environment jsdom

import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DoorMarkFace } from '@planner/ui/editor/biome/room-map/DoorMark';
import {
  useDoorMarkYield,
  yieldDoorMarks,
} from '@planner/ui/editor/biome/room-map/useDoorMarkYield';
import type { DoorChip } from '@planner/ui/editor/biome/doorSummary';
import { DoorChipFace } from '@planner/ui/editor/biome/DecisionWorkbench';
import { doorArrowArtwork } from '@planner/ui/artwork/door-arrows/doorArrowArtwork';
import { clockworkCountdownArtwork } from '@planner/ui/artwork/clockwork/clockworkCountdownArtwork';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { roomKindIcon } from '@planner/ui/editor/biome/roomIcon';

afterEach(() => cleanup());

const chip = (overrides: Partial<DoorChip> = {}): DoorChip => ({
  key: 'exit1',
  label: 'Door 1',
  roomIcon: { kind: 'combat', biomeKey: 'F' },
  roomNumber: '07',
  rewards: ['boon.png'],
  preview: { kind: 'rewards', hiddenInGame: false },
  ...overrides,
});

function noNumber(): DoorChip {
  const { roomNumber: _number, ...rest } = chip();
  void _number;
  return rest;
}

function noPreview(overrides: Partial<DoorChip> = {}): DoorChip {
  const { preview: _preview, ...rest } = chip(overrides);
  void _preview;
  return rest;
}

function face(door: DoorChip | undefined, open: boolean) {
  const { container } = render(<DoorMarkFace chip={door} open={open} />);
  return {
    rewards: [...container.querySelectorAll('.room-map-door-face img')].map((icon) =>
      icon.getAttribute('src'),
    ),
    badge: container.querySelector('.room-map-door-room'),
  };
}

describe('door mark face', () => {
  it('holds an open door’s reward in its ring and its room number on the corner', () => {
    const { rewards, badge } = face(chip(), true);
    expect(rewards).toEqual(['boon.png']);
    expect(badge?.textContent).toBe('07');
    expect(badge?.getAttribute('data-tone')).toBe('underworld');
  });

  it('shows a named room by its icon on the corner', () => {
    const { badge } = face({ ...noNumber(), roomIcon: { kind: 'shop' } }, true);
    expect(badge?.hasAttribute('data-icon')).toBe(true);
    expect(badge?.querySelector('img')).not.toBeNull();
  });

  it('keeps a shut door’s ring empty with its room on the corner', () => {
    const { rewards, badge } = face(chip(), false);
    expect(rewards).toEqual([]);
    expect(badge?.textContent).toBe('07');
  });
});

describe('door previews', () => {
  function shown(door: DoorChip) {
    const { container } = render(<DoorMarkFace chip={door} open />);
    const mark = container.querySelector('.door-preview-hidden');
    return {
      ring: [...container.querySelectorAll('.room-map-door-face img')].map((icon) =>
        icon.getAttribute('src'),
      ),
      badge: container.querySelector('.room-map-door-room')?.textContent,
      hidden: mark?.hasAttribute('data-hidden-in-game') === true ? 'game' : undefined,
      enshrouded: mark?.hasAttribute('data-enshrouded') === true,
      hint: mark?.getAttribute('data-hint'),
    };
  }

  it('draws each preview in the ring and keeps the room number on the corner', () => {
    expect(shown(chip({ preview: { kind: 'rewards', hiddenInGame: false } }))).toMatchObject({
      ring: ['boon.png'],
      badge: '07',
    });
    expect(
      shown(chip({ preview: { kind: 'arrow', direction: 'down', hiddenInGame: false } })),
    ).toMatchObject({ ring: [doorArrowArtwork.down], badge: '07' });
    expect(
      shown(chip({ preview: { kind: 'countdown', remaining: 3, hiddenInGame: false } })),
    ).toMatchObject({ ring: [clockworkCountdownArtwork['3']], badge: '07' });
    expect(shown(chip({ preview: { kind: 'story', hiddenInGame: false } }))).toMatchObject({
      ring: [rewardIcon('Story')],
      badge: '07',
    });
  });

  it('stands the room in the ring where the game draws nothing, unmarked', () => {
    const standIn = shown(chip({ rewards: [], preview: { kind: 'standIn', hiddenInGame: true } }));
    expect(standIn.ring).toEqual([roomKindIcon({ kind: 'combat', biomeKey: 'F' })]);
    expect(standIn.badge).toBe('07');
    expect(standIn.hidden).toBeUndefined();
  });

  it('marks a preview the game hides, and one the Enshrouded curse hides', () => {
    const hidden = shown(chip({ preview: { kind: 'rewards', hiddenInGame: true } }));
    expect(hidden).toMatchObject({ ring: ['boon.png'], hidden: 'game', hint: 'Hidden in game' });
    const enshrouded = shown(
      chip({ preview: { kind: 'rewards', hiddenInGame: true, enshrouded: true } }),
    );
    expect(enshrouded).toMatchObject({
      ring: ['boon.png'],
      enshrouded: true,
      hint: 'Hidden by Enshrouded',
    });
  });

  it("draws the reward a door's room forces in place of its offers", () => {
    expect(
      shown(
        chip({
          rewards: [],
          preview: { kind: 'rewards', hiddenInGame: false, forcedRewardType: 'MixerFBossDrop' },
        }),
      ).ring,
    ).toEqual([rewardIcon('MixerFBossDrop')]);
  });

  it('stands the room in on a door the engine gives no preview: unset or not in the catalog', () => {
    expect(shown(noPreview()).ring).toEqual([roomKindIcon({ kind: 'combat', biomeKey: 'F' })]);
    expect(shown(noPreview({ rewards: [] })).ring).toEqual([
      roomKindIcon({ kind: 'combat', biomeKey: 'F' }),
    ]);
  });

  it('shows a wheel offer, which is no door, by its reward', () => {
    const { roomIcon: _room, roomNumber: _number, ...offer } = noPreview({ wheelOffer: true });
    void _room;
    void _number;
    const { container } = render(<DoorChipFace chip={offer} />);
    expect([...container.querySelectorAll('img')].map((icon) => icon.getAttribute('src'))).toEqual([
      'boon.png',
    ]);
  });

  it('draws a door chip from the same preview, named hidden where the game hides it', () => {
    const { container } = render(
      <DoorChipFace
        chip={chip({ preview: { kind: 'arrow', direction: 'ahead', hiddenInGame: true } })}
      />,
    );
    const icons = [...container.querySelectorAll('img')].map((icon) => icon.getAttribute('src'));
    expect(icons).toContain(doorArrowArtwork.ahead);
    expect(icons).not.toContain('boon.png');
    expect(container.querySelector('[data-hidden-in-game]')?.getAttribute('data-hint')).toBe(
      'Hidden in game',
    );
  });
});

/** A layer of the given size whose marks report the given laid-out sizes. */
function layerWith(
  marks: readonly { className: string; left: number; top: number; size: number }[],
  size = { width: 400, height: 300 },
) {
  const layer = document.createElement('div');
  Object.defineProperty(layer, 'clientWidth', { value: size.width });
  Object.defineProperty(layer, 'clientHeight', { value: size.height });
  for (const mark of marks) {
    const element = document.createElement('span');
    element.className = mark.className;
    element.style.left = `${mark.left}%`;
    element.style.top = `${mark.top}%`;
    Object.defineProperty(element, 'offsetWidth', { value: mark.size });
    Object.defineProperty(element, 'offsetHeight', { value: mark.size });
    layer.append(element);
  }
  document.body.append(layer);
  return layer;
}

const yielded = (door: HTMLElement) => ({
  x: parseFloat(door.style.getPropertyValue('--yield-x') || '0'),
  y: parseFloat(door.style.getPropertyValue('--yield-y') || '0'),
});

describe('door marks giving way', () => {
  it('leaves a door with nothing in its way on its door, with no line', () => {
    const layer = layerWith([{ className: 'room-map-door', left: 50, top: 50, size: 28 }]);
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    expect(yielded(door)).toEqual({ x: 0, y: 0 });
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(0);
  });

  it('moves a door off a mark it would cover and leads a line back to its door', () => {
    const layer = layerWith([
      { className: 'room-map-point', left: 50, top: 50, size: 24 },
      { className: 'room-map-door', left: 51, top: 50, size: 28 },
    ]);
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    const { x, y } = yielded(door);
    // The moved ring, with the badge reaching past its top left corner, clears the point.
    const centre = { x: 204 + x, y: 150 + y };
    const width = Math.min(centre.x + 14, 212) - Math.max(centre.x - 14 - 9, 188);
    const height = Math.min(centre.y + 14, 162) - Math.max(centre.y - 14 - 9, 138);
    expect(width <= 3 || height <= 3).toBe(true);
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(1);
  });

  it('keeps a door at the image edge inside the image', () => {
    const layer = layerWith([{ className: 'room-map-door', left: 0, top: 50, size: 28 }]);
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    // Its ring and the badge reaching past its left side stay in the frame.
    expect(yielded(door).x).toBeGreaterThanOrEqual(14 + 9);
  });

  it('moves nothing while its layer has no size yet', () => {
    // Unsized, every mark stands on one point: a door would give way to them all.
    const layer = layerWith(
      [
        { className: 'room-map-point', left: 50, top: 50, size: 24 },
        { className: 'room-map-door', left: 50, top: 50, size: 28 },
      ],
      { width: 0, height: 0 },
    );
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    door.style.setProperty('--yield-x', '30px');
    yieldDoorMarks(layer);
    expect(yielded(door)).toEqual({ x: 0, y: 0 });
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(0);
  });
});

describe('door marks settling with their map', () => {
  /** A map whose layer is a new element for each room, as a new map's viewport mounts. */
  function Map({ room }: { readonly room: string }) {
    const layer = useRef<HTMLDivElement>(null);
    useDoorMarkYield(layer);
    return (
      <div key={room}>
        <div className="room-map-marker-layer" data-room={room} ref={layer}>
          <span className="room-map-door" style={{ left: '0%', top: '50%' }} />
        </div>
      </div>
    );
  }

  /** Sizes the room's layer and its door as laid out, as a fitted map's become. */
  function lay(container: HTMLElement, room: string, width: number) {
    const layer = container.querySelector<HTMLElement>(`[data-room="${room}"]`)!;
    Object.defineProperty(layer, 'clientWidth', { configurable: true, value: width });
    Object.defineProperty(layer, 'clientHeight', { configurable: true, value: width / 2 });
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    Object.defineProperty(door, 'offsetWidth', { configurable: true, value: 28 });
    Object.defineProperty(door, 'offsetHeight', { configurable: true, value: 28 });
    return door;
  }

  it('gives way again on a new room’s layer once it is laid out', () => {
    const observers: { callback: () => void; observed: Element[] }[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        readonly entry: { callback: () => void; observed: Element[] };
        constructor(callback: () => void) {
          this.entry = { callback, observed: [] };
          observers.push(this.entry);
        }
        observe(target: Element) {
          this.entry.observed.push(target);
        }
        disconnect() {
          this.entry.observed = [];
        }
      },
    );
    try {
      const { container, rerender } = render(<Map room="first" />);
      rerender(<Map room="second" />);
      const door = lay(container, 'second', 400);
      const layer = container.querySelector('[data-room="second"]')!;
      act(() => {
        for (const observer of observers)
          if (observer.observed.includes(layer)) observer.callback();
      });
      // The door at the image's left edge moved in, with its badge, by the new layer's sizes.
      expect(yielded(door).x).toBeGreaterThanOrEqual(14 + 9);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('gives way again when the map’s image loads', () => {
    const { container } = render(<Map room="first" />);
    const door = lay(container, 'first', 400);
    const image = document.createElement('img');
    container.querySelector('[data-room="first"]')!.parentElement!.append(image);
    act(() => {
      image.dispatchEvent(new Event('load'));
    });
    expect(yielded(door).x).toBeGreaterThanOrEqual(14 + 9);
  });
});
