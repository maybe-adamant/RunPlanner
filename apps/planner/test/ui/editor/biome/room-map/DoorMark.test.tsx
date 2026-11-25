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

const combatIcon = roomKindIcon({ kind: 'combat', biomeKey: 'F' });

function face(door: DoorChip | undefined, open: boolean, number?: number | string) {
  const { container } = render(<DoorMarkFace chip={door} number={number} open={open} />);
  return {
    rewards: [...container.querySelectorAll('.room-map-door-face img')].map((icon) =>
      icon.getAttribute('src'),
    ),
    badge: container.querySelector('.room-map-door-room'),
    number: container.querySelector('.room-map-door-number')?.textContent,
  };
}

describe('door mark face', () => {
  it('holds an open door’s reward in its ring, its room kind alone on the corner and its number under it', () => {
    const { rewards, badge, number } = face(chip(), true, 2);
    expect(rewards).toEqual(['boon.png']);
    expect(badge?.querySelector('img')?.getAttribute('src')).toBe(combatIcon);
    expect(badge?.textContent).toBe('');
    expect(number).toBe('2');
  });

  it('shows a named room by its icon on the corner', () => {
    const { badge } = face({ ...noNumber(), roomIcon: { kind: 'shop' } }, true);
    expect(badge?.querySelector('img')).not.toBeNull();
  });

  it('keeps a shut door’s ring empty with its room on the corner', () => {
    const { rewards, badge } = face(chip(), false);
    expect(rewards).toEqual([]);
    expect(badge?.querySelector('img')?.getAttribute('src')).toBe(combatIcon);
  });
});

describe('Fields door mark', () => {
  function cagesIn(rewards: readonly string[], onionReward: number) {
    const { container } = render(
      <DoorMarkFace
        chip={chip({
          cages: true,
          rewards,
          preview: { kind: 'rewards', hiddenInGame: false, onion: true },
          onionReward,
        })}
        number={1}
        open
      />,
    );
    const rings = container.querySelectorAll('.room-map-door-cages');
    return {
      rings: rings.length,
      faces: container.querySelectorAll('.room-map-door-face').length,
      count: rings[0]?.getAttribute('data-count') ?? undefined,
      cages: [...(rings[0]?.children ?? [])].map((cage) => ({
        reward: (cage.matches('img') ? cage : cage.querySelector('.onion-host-icon'))?.getAttribute(
          'src',
        ),
        onion: cage.querySelector('.onion-mark') !== null,
      })),
    };
  }

  it.each([
    [['boon.png', 'hermes.png'], 1, '2'],
    [['boon.png', 'hammer.png', 'hermes.png'], 2, '3'],
  ] as const)(
    'holds %j in one ring in draw order, the Onion on the cage Forfeit takes',
    (rewards, onionReward, count) => {
      expect(cagesIn(rewards, onionReward)).toEqual({
        rings: 1,
        faces: 0,
        count,
        cages: rewards.map((reward, index) => ({ reward, onion: index === onionReward })),
      });
    },
  );
});

describe('door previews', () => {
  function shown(door: DoorChip) {
    const { container } = render(<DoorMarkFace chip={door} open />);
    const mark = container.querySelector('.door-modifier');
    return {
      ring: [...container.querySelectorAll('.room-map-door-face img')].map((icon) =>
        icon.getAttribute('src'),
      ),
      badge: container.querySelector('.room-map-door-room img')?.getAttribute('src'),
      modifier: mark?.getAttribute('data-modifier') ?? undefined,
    };
  }

  it('draws each preview in the ring and keeps the room on the corner', () => {
    expect(shown(chip({ preview: { kind: 'rewards', hiddenInGame: false } }))).toMatchObject({
      ring: ['boon.png'],
      badge: combatIcon,
    });
    expect(
      shown(chip({ preview: { kind: 'arrow', direction: 'down', hiddenInGame: false } })),
    ).toMatchObject({ ring: [doorArrowArtwork.down], badge: combatIcon });
    expect(
      shown(chip({ preview: { kind: 'countdown', remaining: 3, hiddenInGame: false } })),
    ).toMatchObject({ ring: [clockworkCountdownArtwork['3']], badge: combatIcon });
    expect(shown(chip({ preview: { kind: 'story', hiddenInGame: false } }))).toMatchObject({
      ring: [rewardIcon('Story')],
      badge: combatIcon,
    });
  });

  it('stands the room in the ring where the game draws nothing, unmarked', () => {
    const standIn = shown(chip({ rewards: [], preview: { kind: 'standIn', hiddenInGame: true } }));
    // The room in the ring is not repeated on the corner.
    expect(standIn.ring).toEqual([combatIcon]);
    expect(standIn.badge).toBeUndefined();
    expect(standIn.modifier).toBeUndefined();
  });

  it('marks a preview the game hides, and one the Enshrouded curse hides', () => {
    const hidden = shown(chip({ preview: { kind: 'rewards', hiddenInGame: true } }));
    expect(hidden).toMatchObject({
      ring: ['boon.png'],
      modifier: 'hiddenInGame',
    });
    const enshrouded = shown(
      chip({ preview: { kind: 'rewards', hiddenInGame: true, enshrouded: true } }),
    );
    expect(enshrouded).toMatchObject({
      ring: ['boon.png'],
      modifier: 'enshrouded',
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

  it('draws a door chip from the same preview, marked hidden where the game hides it', () => {
    const { container } = render(
      <DoorChipFace
        chip={chip({ preview: { kind: 'arrow', direction: 'ahead', hiddenInGame: true } })}
      />,
    );
    const icons = [...container.querySelectorAll('img')].map((icon) => icon.getAttribute('src'));
    expect(icons).toContain(doorArrowArtwork.ahead);
    expect(icons).not.toContain('boon.png');
    expect(container.querySelector('[data-modifier="hiddenInGame"]')).not.toBeNull();
  });
});

interface Part {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const rect = ({ left, top, width, height }: Part) => new DOMRect(left, top, width, height);

/**
 * A laid-out layer of the given size whose marks report the given sizes, each
 * with the badges it wears placed from its top left corner, drawn at the map's mark scale.
 */
function layerWith(
  marks: readonly {
    className: string;
    left: number;
    top: number;
    size: number | { width: number; height: number };
    badges?: readonly Part[];
  }[],
  size = { width: 400, height: 300 },
  markScale = 1,
) {
  const layer = document.createElement('div');
  Object.defineProperty(layer, 'clientWidth', { value: size.width });
  Object.defineProperty(layer, 'clientHeight', { value: size.height });
  layer.style.setProperty('--map-control-scale', String(markScale));
  layer.getBoundingClientRect = () => rect({ left: 0, top: 0, ...size });
  for (const mark of marks) {
    const element = document.createElement('span');
    element.className = mark.className;
    element.style.left = `${mark.left}%`;
    element.style.top = `${mark.top}%`;
    const laid =
      typeof mark.size === 'number' ? { width: mark.size, height: mark.size } : mark.size;
    Object.defineProperty(element, 'offsetWidth', { value: laid.width });
    Object.defineProperty(element, 'offsetHeight', { value: laid.height });
    const width = laid.width * markScale;
    const height = laid.height * markScale;
    const corner = {
      x: (mark.left / 100) * size.width - width / 2,
      y: (mark.top / 100) * size.height - height / 2,
    };
    element.getBoundingClientRect = () => rect({ left: corner.x, top: corner.y, width, height });
    for (const badge of mark.badges ?? []) {
      const part = document.createElement('span');
      part.getBoundingClientRect = () =>
        rect({
          left: corner.x + badge.left * markScale,
          top: corner.y + badge.top * markScale,
          width: badge.width * markScale,
          height: badge.height * markScale,
        });
      element.append(part);
    }
    layer.append(element);
  }
  document.body.append(layer);
  return layer;
}

const yielded = (door: HTMLElement) => ({
  x: parseFloat(door.style.getPropertyValue('--yield-x') || '0'),
  y: parseFloat(door.style.getPropertyValue('--yield-y') || '0'),
});

/** A door ring's room badge on its top left corner, as drawn. */
const cornerBadge: Part = { left: -8, top: -8, width: 18, height: 18 };

/** How far two boxes cover each other, in pixels on each axis. */
function covered(a: Part, b: Part) {
  return {
    x: Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left),
    y: Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top),
  };
}

const clear = (a: Part, b: Part) => {
  const { x, y } = covered(a, b);
  return x <= 3 || y <= 3;
};

/** A ring of the given size with its corner badge, centred on a point. */
const ringReach = (x: number, y: number, size = 28): Part => ({
  left: x - size / 2 - 8,
  top: y - size / 2 - 8,
  width: size + 8,
  height: size + 8,
});

describe('door marks giving way', () => {
  it('leaves a door with nothing in its way on its door, with no line', () => {
    const layer = layerWith([
      { className: 'room-map-door', left: 50, top: 50, size: 28, badges: [cornerBadge] },
    ]);
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    expect(yielded(door)).toEqual({ x: 0, y: 0 });
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(0);
  });

  it('moves a door, with its badge, off a mark it would cover and leads a line back to its door', () => {
    const layer = layerWith([
      { className: 'room-map-point', left: 50, top: 50, size: 24 },
      { className: 'room-map-door', left: 51, top: 50, size: 28, badges: [cornerBadge] },
    ]);
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    const { x, y } = yielded(door);
    const point = { left: 188, top: 138, width: 24, height: 24 };
    expect(clear(ringReach(204 + x, 150 + y), point)).toBe(true);
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(1);
  });

  it('moves a door to the same place on its map at every map size', () => {
    const scene = [
      { className: 'room-map-point', left: 50, top: 50, size: 24 },
      { className: 'room-map-door', left: 51, top: 50, size: 28, badges: [cornerBadge] },
    ];
    const reference = layerWith(scene);
    yieldDoorMarks(reference);
    const doubled = layerWith(scene, { width: 800, height: 600 }, 2);
    yieldDoorMarks(doubled);
    const at = yielded(reference.querySelector<HTMLElement>('.room-map-door')!);
    const twice = yielded(doubled.querySelector<HTMLElement>('.room-map-door')!);
    expect(at).not.toEqual({ x: 0, y: 0 });
    expect(Math.abs(twice.x - 2 * at.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(twice.y - 2 * at.y)).toBeLessThanOrEqual(1);
  });

  it('gives way to the number a mark wears past its ring', () => {
    // The door clears the point's ring but would cover its number on the top right.
    const number = { left: 15, top: -9, width: 18, height: 15 };
    const layer = layerWith([
      { className: 'room-map-point', left: 50, top: 50, size: 24, badges: [number] },
      { className: 'room-map-door', left: 57, top: 42, size: 28 },
    ]);
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    const { x, y } = yielded(door);
    expect({ x, y }).not.toEqual({ x: 0, y: 0 });
    const moved = { left: 228 - 14 + x, top: 126 - 14 + y, width: 28, height: 28 };
    expect(clear(moved, { left: 188 + 15, top: 138 - 9, width: 18, height: 15 })).toBe(true);
  });

  it('keeps a door at the image edge inside the image, badge and all', () => {
    const layer = layerWith([
      { className: 'room-map-door', left: 0, top: 50, size: 28, badges: [cornerBadge] },
    ]);
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    expect(yielded(door).x).toBe(14 + 8);
  });

  it('never leaves the frame to clear a mark beside its door', () => {
    const layer = layerWith([
      { className: 'room-map-point', left: 8, top: 50, size: 24 },
      { className: 'room-map-door', left: 0, top: 50, size: 28, badges: [cornerBadge] },
    ]);
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    const { x, y } = yielded(door);
    const reach = ringReach(x, 150 + y);
    expect(reach.left).toBeGreaterThanOrEqual(0);
    expect(clear(reach, { left: 20, top: 138, width: 24, height: 24 })).toBe(true);
  });

  it('places the biggest mark first, so a smaller one gives way to it', () => {
    const layer = layerWith([
      { className: 'room-map-door', left: 56, top: 50, size: 28 },
      { className: 'room-map-door', left: 50, top: 50, size: { width: 86, height: 45 } },
    ]);
    yieldDoorMarks(layer);
    const [small, big] = layer.querySelectorAll<HTMLElement>('.room-map-door');
    expect(yielded(big!)).toEqual({ x: 0, y: 0 });
    const { x, y } = yielded(small!);
    const moved = { left: 224 - 14 + x, top: 150 - 14 + y, width: 28, height: 28 };
    expect(clear(moved, { left: 157, top: 127.5, width: 86, height: 45 })).toBe(true);
  });

  it('clears a Chaos number beside a wide door mark by the top edge, badges and all', () => {
    // H_Combat10's marks at Fit, with two wide door marks by its Chaos points near the top edge.
    const chaosNumber = { left: 14, top: -7, width: 21, height: 15 };
    const wideBadges = [
      { left: -6, top: -6, width: 18, height: 18 },
      { left: 33, top: 24, width: 15, height: 15 },
    ];
    const wide = { width: 80, height: 30 };
    const layer = layerWith(
      [
        { className: 'room-map-entry', left: 51.3079, top: 88.9649, size: 18 },
        { className: 'room-map-hero', left: 76.6957, top: 40.2294, size: 22 },
        {
          className: 'room-map-point',
          left: 55.1773,
          top: 9.59388,
          size: 28,
          badges: [chaosNumber],
        },
        {
          className: 'room-map-point',
          left: 77.6027,
          top: 62.263,
          size: 28,
          badges: [chaosNumber],
        },
        {
          className: 'room-map-door',
          left: 68.8597,
          top: 12.1815,
          size: wide,
          badges: wideBadges,
        },
        {
          className: 'room-map-door',
          left: 81.2567,
          top: 22.5007,
          size: wide,
          badges: wideBadges,
        },
      ],
      { width: 453, height: 255 },
    );
    yieldDoorMarks(layer);
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    const { x, y } = yielded(door);
    const centre = { x: 0.688597 * 453 + x, y: 0.121815 * 255 + y };
    const reach = { left: centre.x - 46, top: centre.y - 21, width: 86, height: 45 };
    const number = {
      left: 0.551773 * 453 - 14 + chaosNumber.left,
      top: 0.0959388 * 255 - 14 + chaosNumber.top,
      width: chaosNumber.width,
      height: chaosNumber.height,
    };
    // Unmoved, the door's room badge covers the point's Chaos number.
    expect(clear({ ...reach, left: reach.left - x, top: reach.top - y }, number)).toBe(false);
    expect(clear(reach, number)).toBe(true);
    expect(reach.top).toBeGreaterThanOrEqual(0);
  });

  it('never gives way to Melinoë, who claims no spot', () => {
    const layer = layerWith([
      { className: 'room-map-hero', left: 50, top: 50, size: 22 },
      { className: 'room-map-door', left: 51, top: 50, size: 28, badges: [cornerBadge] },
    ]);
    yieldDoorMarks(layer);
    expect(yielded(layer.querySelector<HTMLElement>('.room-map-door')!)).toEqual({ x: 0, y: 0 });
  });

  it('keeps a wheel offer on its wheel point, under Melinoë and the live wheel there', () => {
    // O_Combat04's Intro once its wheel opens: Melinoë and the wheel stand on its one offer.
    const layer = layerWith(
      [
        { className: 'room-map-entry', left: 23.5976, top: 87.5111, size: 18 },
        { className: 'room-map-hero', left: 50.132, top: 53.4234, size: 22 },
        { className: 'room-map-point', left: 50.132, top: 53.4234, size: 24 },
        { className: 'room-map-door', left: 50.132, top: 53.4234, size: 28 },
      ],
      { width: 1020, height: 574 },
      1.3161290322580645,
    );
    const offer = layer.querySelector<HTMLElement>('.room-map-door')!;
    offer.setAttribute('data-wheel', 'true');
    yieldDoorMarks(layer);
    expect(yielded(offer)).toEqual({ x: 0, y: 0 });
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(0);
  });

  it('moves a door off a wheel offer, which stays on its point', () => {
    const layer = layerWith([
      { className: 'room-map-door', left: 50, top: 50, size: 28 },
      { className: 'room-map-door', left: 52, top: 50, size: 28 },
    ]);
    const [offer, door] = layer.querySelectorAll<HTMLElement>('.room-map-door');
    offer!.setAttribute('data-wheel', 'true');
    yieldDoorMarks(layer);
    expect(yielded(offer!)).toEqual({ x: 0, y: 0 });
    const { x, y } = yielded(door!);
    const moved = { left: 208 - 14 + x, top: 150 - 14 + y, width: 28, height: 28 };
    expect(clear(moved, { left: 186, top: 136, width: 28, height: 28 })).toBe(true);
  });

  it('draws an entry or object at the very edge of the frame just inside it, with no line', () => {
    // B_Combat21's E2 by the bottom edge and I_Combat14's A2 by the right one, at Fit.
    const layer = layerWith(
      [
        {
          className: 'room-map-entry',
          left: 28.9248,
          top: 98.8611,
          size: 18,
          badges: [{ left: 18, top: -8, width: 21, height: 15 }],
        },
        {
          className: 'room-map-point',
          left: 97.7496,
          top: 73.131,
          size: 28,
          badges: [{ left: 19, top: -9, width: 21, height: 15 }],
        },
      ],
      { width: 465, height: 262 },
      0.6,
    );
    yieldDoorMarks(layer);
    const [entry, anchor] = layer.querySelectorAll<HTMLElement>('.room-map-entry, .room-map-point');
    const edge = (mark: HTMLElement) => ({
      x: parseFloat(mark.style.getPropertyValue('--edge-x') || '0'),
      y: parseFloat(mark.style.getPropertyValue('--edge-y') || '0'),
    });
    // The entry's arrow reached 2.4 pixels past the bottom; the object's number 5.1 past the right.
    expect(edge(entry!)).toEqual({ x: 0, y: -3 });
    expect(edge(anchor!)).toEqual({ x: -6, y: 0 });
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(0);
  });

  it('draws an Ephyra side door at the top edge just inside it, with no line', () => {
    // N_Combat05's second side door, at Fit.
    const layer = layerWith(
      [
        {
          className: 'room-map-door',
          left: 54.7192,
          top: 1.48165,
          size: 28,
          badges: [cornerBadge],
        },
      ],
      { width: 465, height: 262 },
      0.6,
    );
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    door.setAttribute('data-side', 'true');
    yieldDoorMarks(layer);
    expect(door.style.getPropertyValue('--edge-y')).not.toBe('');
    expect(yielded(door)).toEqual({ x: 0, y: 0 });
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(0);
  });

  it('draws a door that is the entry too, at the bottom edge, just inside it with no line', () => {
    // N_Combat09's hidden return door at its Hub entry, at Fit.
    const layer = layerWith(
      [
        {
          className: 'room-map-door',
          left: 22.7914,
          top: 98.9364,
          size: 28,
          badges: [cornerBadge, { left: 7, top: 22, width: 15, height: 15 }],
        },
      ],
      { width: 465, height: 262 },
      0.6,
    );
    const door = layer.querySelector<HTMLElement>('.room-map-door')!;
    door.setAttribute('data-entry', 'true');
    yieldDoorMarks(layer);
    expect(parseFloat(door.style.getPropertyValue('--edge-y'))).toBeLessThan(0);
    expect(yielded(door)).toEqual({ x: 0, y: 0 });
    expect(layer.querySelectorAll('.room-map-door-tethers line')).toHaveLength(0);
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
      // The door at the image's left edge moved in by the new layer's sizes.
      expect(yielded(door).x).toBe(14);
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
    expect(yielded(door).x).toBe(14);
  });
});
