// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { DoorMarkFace } from '@planner/ui/editor/biome/room-map/DoorMark';
import { yieldDoorMarks } from '@planner/ui/editor/biome/room-map/useDoorMarkYield';
import type { DoorChip } from '@planner/ui/editor/biome/doorSummary';

afterEach(() => cleanup());

const chip = (overrides: Partial<DoorChip> = {}): DoorChip => ({
  key: 'exit1',
  label: 'Door 1',
  roomIcon: { kind: 'combat', biomeKey: 'F' },
  roomNumber: '07',
  rewards: ['boon.png'],
  ...overrides,
});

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
    const { badge } = face(chip({ roomIcon: { kind: 'shop' }, roomNumber: undefined }), true);
    expect(badge?.hasAttribute('data-icon')).toBe(true);
    expect(badge?.querySelector('img')).not.toBeNull();
  });

  it('keeps a shut door’s ring empty with its room on the corner', () => {
    const { rewards, badge } = face(chip(), false);
    expect(rewards).toEqual([]);
    expect(badge?.textContent).toBe('07');
  });
});

/** A layer of the given size whose marks report the given laid-out sizes. */
function layerWith(
  marks: readonly { className: string; left: number; top: number; size: number }[],
) {
  const layer = document.createElement('div');
  Object.defineProperty(layer, 'clientWidth', { value: 400 });
  Object.defineProperty(layer, 'clientHeight', { value: 300 });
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
});
