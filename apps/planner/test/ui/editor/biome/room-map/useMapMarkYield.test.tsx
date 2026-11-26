// @vitest-environment jsdom

import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useMapMarkYield, yieldMapMarks } from '@planner/ui/editor/biome/room-map/useMapMarkYield';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

interface Part {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const rect = ({ left, top, width, height }: Part) => new DOMRect(left, top, width, height);

interface MarkSpec {
  readonly className: string;
  readonly left: number;
  readonly top: number;
  readonly size: number | { width: number; height: number };
  readonly badges?: readonly Part[];
  readonly attributes?: Readonly<Record<string, string>>;
}

const door = (left: number, top: number, more: Partial<MarkSpec> = {}): MarkSpec => ({
  className: 'room-map-door',
  left,
  top,
  size: 28,
  ...more,
});
const anchor = (left: number, top: number, more: Partial<MarkSpec> = {}): MarkSpec => ({
  className: 'room-map-point',
  left,
  top,
  size: 24,
  attributes: { 'data-point': 'anchor' },
  ...more,
});
const chaosGate = (left: number, top: number): MarkSpec =>
  door(left, top, { attributes: { 'data-chaos': '' } });
const chaosPoint = (left: number, top: number, more: Partial<MarkSpec> = {}): MarkSpec =>
  door(left, top, { attributes: { 'data-chaos': '', 'data-chaos-point': '' }, ...more });

/**
 * A laid-out layer of the given size whose marks report the given sizes, each
 * with the badges it wears placed from its top left corner, drawn at the map's mark scale.
 */
function layerWith(marks: readonly MarkSpec[], size = { width: 400, height: 300 }, markScale = 1) {
  const layer = document.createElement('div');
  Object.defineProperty(layer, 'clientWidth', { value: size.width });
  Object.defineProperty(layer, 'clientHeight', { value: size.height });
  layer.style.setProperty('--map-control-scale', String(markScale));
  layer.getBoundingClientRect = () => rect({ left: 0, top: 0, ...size });
  for (const mark of marks) {
    const element = document.createElement('span');
    element.className = mark.className;
    for (const [name, value] of Object.entries(mark.attributes ?? {}))
      element.setAttribute(name, value);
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

const marksOf = (layer: HTMLElement) => [
  ...layer.querySelectorAll<HTMLElement>('.room-map-point, .room-map-door, .room-map-entry'),
];

const yielded = (mark: HTMLElement) => ({
  x: parseFloat(mark.style.getPropertyValue('--yield-x') || '0'),
  y: parseFloat(mark.style.getPropertyValue('--yield-y') || '0'),
});

const edge = (mark: HTMLElement) => ({
  x: parseFloat(mark.style.getPropertyValue('--edge-x') || '0'),
  y: parseFloat(mark.style.getPropertyValue('--edge-y') || '0'),
});

const still = { x: 0, y: 0 };

const lines = (layer: HTMLElement) => layer.querySelectorAll('.room-map-tethers line');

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

/** A centred box of the given size on a point. */
const box = (x: number, y: number, width: number, height = width): Part => ({
  left: x - width / 2,
  top: y - height / 2,
  width,
  height,
});

/** A door ring with its corner badge, centred on a point. */
const ringReach = (x: number, y: number, size = 28): Part => ({
  left: x - size / 2 - 8,
  top: y - size / 2 - 8,
  width: size + 8,
  height: size + 8,
});

describe('map marks giving way', () => {
  it('leaves a mark with nothing in its way on its point, with no line', () => {
    const layer = layerWith([door(50, 50, { badges: [cornerBadge] }), anchor(20, 20)]);
    yieldMapMarks(layer);
    for (const mark of marksOf(layer)) expect(yielded(mark)).toEqual(still);
    expect(lines(layer)).toHaveLength(0);
  });

  it('never moves a door: the object it would cover gives way, with a line back to its point', () => {
    const layer = layerWith([anchor(51, 50), door(50, 50, { badges: [cornerBadge] })]);
    yieldMapMarks(layer);
    const [object, exit] = marksOf(layer);
    expect(yielded(exit!)).toEqual(still);
    const { x, y } = yielded(object!);
    expect(clear(box(204 + x, 150 + y, 24), ringReach(200, 150))).toBe(true);
    const line = lines(layer)[0]!;
    expect(lines(layer)).toHaveLength(1);
    expect(Number(line.getAttribute('x1'))).toBeCloseTo(204);
    expect(Number(line.getAttribute('x2'))).toBeCloseTo(204 + x);
  });

  it('moves an object to the same place on its map at every map size', () => {
    const scene = [anchor(51, 50), door(50, 50, { badges: [cornerBadge] })];
    const reference = layerWith(scene);
    yieldMapMarks(reference);
    const doubled = layerWith(scene, { width: 800, height: 600 }, 2);
    yieldMapMarks(doubled);
    const at = yielded(marksOf(reference)[0]!);
    const twice = yielded(marksOf(doubled)[0]!);
    expect(at).not.toEqual(still);
    expect(Math.abs(twice.x - 2 * at.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(twice.y - 2 * at.y)).toBeLessThanOrEqual(1);
  });

  it('gives way to the number a door wears past its ring', () => {
    // The object clears the door's ring but would cover its number below it.
    const number = { left: 7, top: 22, width: 15, height: 15 };
    const layer = layerWith([anchor(51.5, 60), door(50, 50, { badges: [number] })]);
    yieldMapMarks(layer);
    const { x, y } = yielded(marksOf(layer)[0]!);
    expect({ x, y }).not.toEqual(still);
    const numberBox = { left: 186 + 7, top: 136 + 22, width: 15, height: 15 };
    expect(clear(box(206 + x, 180 + y, 24), numberBox)).toBe(true);
  });

  it('never leaves the frame to clear a door beside its point', () => {
    const layer = layerWith([anchor(0, 50), door(4, 50, { badges: [cornerBadge] })]);
    yieldMapMarks(layer);
    const object = marksOf(layer)[0]!;
    const { x, y } = yielded(object);
    const reach = box(edge(object).x + x, 150 + y, 24);
    expect(reach.left).toBeGreaterThanOrEqual(0);
    expect(clear(reach, ringReach(16, 150))).toBe(true);
  });

  it('moves the Chaos gate off an object, and a Chaos point off the gate, never the other way', () => {
    const layer = layerWith([anchor(50, 50), chaosGate(51, 50), chaosPoint(52, 50)]);
    yieldMapMarks(layer);
    const [object, gate, point] = marksOf(layer);
    expect(yielded(object!)).toEqual(still);
    const moved = yielded(gate!);
    expect(clear(box(204 + moved.x, 150 + moved.y, 28), box(200, 150, 24))).toBe(true);
    const shifted = yielded(point!);
    const pointBox = box(208 + shifted.x, 150 + shifted.y, 28);
    expect(clear(pointBox, box(204 + moved.x, 150 + moved.y, 28))).toBe(true);
    expect(clear(pointBox, box(200, 150, 24))).toBe(true);
    expect(lines(layer)).toHaveLength(2);
  });

  it('keeps marks of one rank where they stand, though they cover each other', () => {
    const layer = layerWith([door(50, 50), door(52, 50), anchor(20, 20), anchor(21, 20)]);
    yieldMapMarks(layer);
    for (const mark of marksOf(layer)) expect(yielded(mark)).toEqual(still);
  });

  it('keeps Fields and Shop points on their points, and the gate moves off them', () => {
    const layer = layerWith([
      anchor(51, 50, { attributes: { 'data-point': 'stock' } }),
      anchor(20, 20, { attributes: { 'data-point': 'cage' } }),
      door(50, 50),
      chaosGate(21, 20),
    ]);
    yieldMapMarks(layer);
    const [stock, cage, , gate] = marksOf(layer);
    expect(yielded(stock!)).toEqual(still);
    expect(yielded(cage!)).toEqual(still);
    expect(yielded(gate!)).not.toEqual(still);
  });

  it('clears a door’s room badge by the top edge for a Chaos point, badges and all', () => {
    // H_Combat10's picking at Fit: two wide door marks by its Chaos points near the top edge.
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
        chaosPoint(55.1773, 9.59388, { badges: [chaosNumber] }),
        chaosPoint(77.6027, 62.263, { badges: [chaosNumber] }),
        door(68.8597, 12.1815, { size: wide, badges: wideBadges }),
        door(81.2567, 22.5007, { size: wide, badges: wideBadges }),
      ],
      { width: 453, height: 255 },
    );
    yieldMapMarks(layer);
    const [, point, , exit] = marksOf(layer);
    expect(yielded(exit!)).toEqual(still);
    const { x, y } = yielded(point!);
    const centre = { x: 0.551773 * 453 + x, y: 0.0959388 * 255 + y };
    const number = {
      left: centre.x - 14 + chaosNumber.left,
      top: centre.y - 14 + chaosNumber.top,
      width: chaosNumber.width,
      height: chaosNumber.height,
    };
    const roomBadge = {
      left: 0.688597 * 453 - 40 - 6,
      top: 0.121815 * 255 - 15 - 6,
      width: 18,
      height: 18,
    };
    // Unmoved, the door's room badge covers the point's Chaos number.
    expect(clear({ ...number, left: number.left - x, top: number.top - y }, roomBadge)).toBe(false);
    expect(clear(number, roomBadge)).toBe(true);
    expect(number.top).toBeGreaterThanOrEqual(0);
  });

  it('never gives way to Melinoë, who claims no spot', () => {
    const layer = layerWith([
      { className: 'room-map-hero', left: 50, top: 50, size: 22 },
      anchor(51, 50),
      { className: 'room-map-hero', left: 20, top: 20, size: 22 },
      chaosGate(21, 20),
    ]);
    yieldMapMarks(layer);
    for (const mark of marksOf(layer)) expect(yielded(mark)).toEqual(still);
  });

  it('keeps a wheel offer on its wheel point, under Melinoë and the live wheel there', () => {
    // O_Combat04's Intro once its wheel opens: Melinoë and the wheel stand on its one offer.
    const layer = layerWith(
      [
        { className: 'room-map-entry', left: 23.5976, top: 87.5111, size: 18 },
        { className: 'room-map-hero', left: 50.132, top: 53.4234, size: 22 },
        anchor(50.132, 53.4234, { attributes: { 'data-point': 'live', 'data-own-mark': '' } }),
        door(50.132, 53.4234, { attributes: { 'data-wheel': 'true' } }),
      ],
      { width: 1020, height: 574 },
      1.3161290322580645,
    );
    yieldMapMarks(layer);
    for (const mark of marksOf(layer)) expect(yielded(mark)).toEqual(still);
    expect(lines(layer)).toHaveLength(0);
  });

  it('moves a thing standing in the room off a wheel offer, which stays on its point', () => {
    const layer = layerWith([
      door(50, 50, { attributes: { 'data-wheel': 'true' } }),
      anchor(52, 50, { attributes: { 'data-point': 'live' } }),
    ]);
    yieldMapMarks(layer);
    const [offer, thing] = marksOf(layer);
    expect(yielded(offer!)).toEqual(still);
    const { x, y } = yielded(thing!);
    expect(clear(box(208 + x, 150 + y, 24), box(200, 150, 28))).toBe(true);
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
        anchor(97.7496, 73.131, {
          size: 28,
          badges: [{ left: 19, top: -9, width: 21, height: 15 }],
        }),
      ],
      { width: 465, height: 262 },
      0.6,
    );
    yieldMapMarks(layer);
    const [entry, object] = marksOf(layer);
    // The entry's arrow reached 2.4 pixels past the bottom; the object's number 5.1 past the right.
    expect(edge(entry!)).toEqual({ x: 0, y: -3 });
    expect(edge(object!)).toEqual({ x: -6, y: 0 });
    expect(yielded(object!)).toEqual(still);
    expect(lines(layer)).toHaveLength(0);
  });

  it.each([
    // N_Combat05's second side door by the top edge, at Fit.
    ['an Ephyra side door', 54.7192, 1.48165, { 'data-side': 'true' }, [cornerBadge], 'y', 1],
    // N_Combat09's hidden return door at its Hub entry, by the bottom edge, at Fit.
    [
      'a door that is the entry too',
      22.7914,
      98.9364,
      { 'data-entry': 'true' },
      [cornerBadge, { left: 7, top: 22, width: 15, height: 15 }],
      'y',
      -1,
    ],
    // Q_Boss01's door by the right edge, at Fit.
    ['an exit door', 99.1903, 31.5, {}, [cornerBadge], 'x', -1],
  ] as const)(
    'draws %s at the very edge just inside the frame, with no line',
    (_name, left, top, attributes, badges, axis, sign) => {
      const layer = layerWith(
        [door(left, top, { attributes, badges })],
        { width: 465, height: 262 },
        0.6,
      );
      const exit = marksOf(layer)[0]!;
      yieldMapMarks(layer);
      expect(Math.sign(edge(exit)[axis])).toBe(sign);
      expect(yielded(exit)).toEqual(still);
      expect(lines(layer)).toHaveLength(0);
    },
  );

  it('moves nothing while its layer has no size yet', () => {
    // Unsized, every mark stands on one point: the object would give way to the door.
    const layer = layerWith([anchor(50, 50), door(50, 50)], { width: 0, height: 0 });
    const object = marksOf(layer)[0]!;
    object.style.setProperty('--yield-x', '30px');
    yieldMapMarks(layer);
    expect(yielded(object)).toEqual(still);
    expect(lines(layer)).toHaveLength(0);
  });
});

describe('map marks settling with their map', () => {
  /** A map whose layer is a new element for each room, as a new map's viewport mounts. */
  function Map({ room }: { readonly room: string }) {
    const layer = useRef<HTMLDivElement>(null);
    useMapMarkYield(layer);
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
    const exit = layer.querySelector<HTMLElement>('.room-map-door')!;
    Object.defineProperty(exit, 'offsetWidth', { configurable: true, value: 28 });
    Object.defineProperty(exit, 'offsetHeight', { configurable: true, value: 28 });
    return exit;
  }

  it('settles again on a new room’s layer once it is laid out', () => {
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
      const exit = lay(container, 'second', 400);
      const layer = container.querySelector('[data-room="second"]')!;
      act(() => {
        for (const observer of observers)
          if (observer.observed.includes(layer)) observer.callback();
      });
      // The door at the image's left edge drawn inside by the new layer's sizes.
      expect(edge(exit).x).toBe(14);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('settles again when the map’s image loads', () => {
    const { container } = render(<Map room="first" />);
    const exit = lay(container, 'first', 400);
    const image = document.createElement('img');
    container.querySelector('[data-room="first"]')!.parentElement!.append(image);
    act(() => {
      image.dispatchEvent(new Event('load'));
    });
    expect(edge(exit).x).toBe(14);
  });
});
