import { useLayoutEffect, useRef, type RefObject } from 'react';

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** How far marks may touch, in pixels at their reference size, before one covers the other. */
const touch = 3;

const svgNamespace = 'http://www.w3.org/2000/svg';

function overlap(a: Box, b: Box, marks: number): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > touch * marks && height > touch * marks ? width * height : 0;
}

/** A mark's point on the layer, from its place in percent of the layer. */
function pointOf(mark: HTMLElement, layer: HTMLElement): { x: number; y: number } | undefined {
  const left = parseFloat(mark.style.left);
  const top = parseFloat(mark.style.top);
  if (Number.isNaN(left) || Number.isNaN(top)) return undefined;
  return { x: (left / 100) * layer.clientWidth, y: (top / 100) * layer.clientHeight };
}

/** A centred mark's box, by its laid-out size: a scaled preview keeps the box of its place. */
function centredBox(point: { x: number; y: number }, width: number, height: number): Box {
  return {
    left: point.x - width / 2,
    top: point.y - height / 2,
    right: point.x + width / 2,
    bottom: point.y + height / 2,
  };
}

const shift = (box: Box, dx: number, dy: number): Box => ({
  left: box.left + dx,
  right: box.right + dx,
  top: box.top + dy,
  bottom: box.bottom + dy,
});

const union = (a: Box, b: Box): Box => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});

const area = (box: Box) => (box.right - box.left) * (box.bottom - box.top);

/** The layer's pixels per laid-out pixel on screen, or nothing while it has no size. */
function layerScale(layer: HTMLElement): number | undefined {
  const width = layer.getBoundingClientRect().width;
  return width > 0 ? width / layer.clientWidth : undefined;
}

/** The size the map's marks are drawn at, against the map they are drawn on. */
function controlScale(layer: HTMLElement): number {
  const scale = parseFloat(getComputedStyle(layer).getPropertyValue('--map-control-scale'));
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

/** A mark's own CSS scale past the map's, which a previewed mark wears without growing its place. */
function ownScale(mark: HTMLElement, marks: number): number {
  const scale = parseFloat(getComputedStyle(mark).scale);
  return Number.isFinite(scale) && scale > 0 ? scale / marks : 1;
}

/**
 * A mark's reach on the layer: its laid-out box around its centre with every
 * badge it wears past that box, by where the badges stand around the mark as drawn.
 */
function reachOf(
  mark: HTMLElement,
  layer: HTMLElement,
  scale: number | undefined,
  marks: number,
  centre: { x: number; y: number } | undefined,
): Box | undefined {
  const drawn = scale === undefined ? undefined : mark.getBoundingClientRect();
  const layerBox = scale === undefined ? undefined : layer.getBoundingClientRect();
  const at =
    centre ??
    (drawn === undefined || layerBox === undefined || scale === undefined
      ? pointOf(mark, layer)
      : {
          x: (drawn.left + drawn.width / 2 - layerBox.left) / scale,
          y: (drawn.top + drawn.height / 2 - layerBox.top) / scale,
        });
  if (at === undefined) return undefined;
  let reach = centredBox(at, mark.offsetWidth * marks, mark.offsetHeight * marks);
  if (drawn === undefined || scale === undefined) return reach;
  const cx = drawn.left + drawn.width / 2;
  const cy = drawn.top + drawn.height / 2;
  const per = scale * ownScale(mark, marks);
  for (const part of mark.querySelectorAll<Element>('*')) {
    // An icon's own drawing stays inside its picture.
    if (part instanceof SVGElement && part.ownerSVGElement !== null) continue;
    const box = part.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    reach = union(reach, {
      left: at.x + (box.left - cx) / per,
      top: at.y + (box.top - cy) / per,
      right: at.x + (box.right - cx) / per,
      bottom: at.y + (box.bottom - cy) / per,
    });
  }
  return reach;
}

/** Moves a box the least that keeps it in the frame; one wider than the frame keeps its centre there. */
function clampInto(box: Box, frame: Box): { dx: number; dy: number } {
  const axis = (low: number, high: number, min: number, max: number) =>
    high - low > max - min
      ? (min + max) / 2 - (low + high) / 2
      : low < min
        ? min - low
        : high > max
          ? max - high
          : 0;
  return {
    dx: axis(box.left, box.right, frame.left, frame.right),
    dy: axis(box.top, box.bottom, frame.top, frame.bottom),
  };
}

/** Directions to look along, from the way away and turning out from it on both sides by turns. */
const turns = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8].map(
  (turn) => (turn * Math.PI) / 8,
);

/** The layer's lines from moved door marks back to their doors, under its marks. */
function tetherLayer(layer: HTMLElement): SVGSVGElement {
  const existing = layer.querySelector<SVGSVGElement>(':scope > svg.room-map-door-tethers');
  if (existing !== null) return existing;
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('class', 'room-map-door-tethers');
  svg.setAttribute('aria-hidden', 'true');
  layer.prepend(svg);
  return svg;
}

/** A moved door mark's line lights while its mark is pointed at, focused, previewed or taken. */
const litMark = ':hover, :focus-visible, [data-preview], [data-taken]';

function lightTethers(layer: HTMLElement): void {
  const doors = [...layer.querySelectorAll<HTMLElement>('.room-map-door')];
  for (const part of layer.querySelectorAll<SVGElement>('.room-map-door-tethers > [data-door]')) {
    const door = doors[Number(part.dataset.door)];
    if (door?.matches(litMark) === true) part.setAttribute('data-lit', '');
    else part.removeAttribute('data-lit');
  }
}

/** Whole pixels that keep a box in the frame, rounded inward. */
function edgeShift(reach: Box, frame: Box): { dx: number; dy: number } {
  const into = clampInto(reach, frame);
  const inward = (value: number) => (value > 0 ? Math.ceil(value) : Math.floor(value));
  return { dx: inward(into.dx), dy: inward(into.dy) };
}

function setEdge(mark: HTMLElement, { dx, dy }: { dx: number; dy: number }): void {
  if (dx !== 0) mark.style.setProperty('--edge-x', `${dx}px`);
  if (dy !== 0) mark.style.setProperty('--edge-y', `${dy}px`);
}

/**
 * Lets each door mark give way to the marks it would cover and to the map's
 * edge: a mark in the way moves the least distance that clears it, away from
 * what it covers or along it, and a line leads from it back to its door. A
 * door with nothing in its way stays on its door, with no line. A wheel offer stays on its
 * wheel, and Melinoë is in no mark's way. A mark that never gives way (an entry, an object or
 * other point, the wheel), an Ephyra side door and a door that is the entry too are drawn just
 * inside the frame where their point stands at its very edge, with no line; an entry beyond the
 * frame keeps its own place.
 */
export function yieldDoorMarks(layer: HTMLElement): void {
  const frame: Box = { left: 0, top: 0, right: layer.clientWidth, bottom: layer.clientHeight };
  const doors = [...layer.querySelectorAll<HTMLElement>('.room-map-door')];
  // A wheel offer stands on its wheel point, which no other mark moves it off.
  const yielding = doors.filter((door) => !door.hasAttribute('data-wheel'));
  const fixed = [
    ...layer.querySelectorAll<HTMLElement>(
      '.room-map-point, .room-map-entry:not([data-off-frame-x], [data-off-frame-y]), .room-map-door[data-wheel]',
    ),
  ];
  for (const mark of [...doors, ...fixed]) {
    for (const property of ['--yield-x', '--yield-y', '--edge-x', '--edge-y'])
      mark.style.removeProperty(property);
  }
  // A layer not yet laid out (its image unsized, or hidden) moves nothing.
  if (frame.right === 0 || frame.bottom === 0) {
    layer.querySelector(':scope > svg.room-map-door-tethers')?.replaceChildren();
    return;
  }
  const scale = layerScale(layer);
  const marks = controlScale(layer);
  const others: Box[] = [];
  // Melinoë claims no spot: she stands where the moment places her, under any mark.
  for (const mark of [
    ...fixed,
    ...layer.querySelectorAll<HTMLElement>(
      '.room-map-entry:is([data-off-frame-x], [data-off-frame-y])',
    ),
  ]) {
    if (mark.offsetWidth === 0) continue;
    const reach = reachOf(mark, layer, scale, marks, undefined);
    if (reach === undefined) continue;
    const edge = fixed.includes(mark) ? edgeShift(reach, frame) : { dx: 0, dy: 0 };
    setEdge(mark, edge);
    others.push(shift(reach, edge.dx, edge.dy));
  }
  const placed = yielding.flatMap((door) => {
    const index = doors.indexOf(door);
    const at = pointOf(door, layer);
    if (at === undefined || door.offsetWidth === 0) return [];
    const drawn = reachOf(door, layer, scale, marks, at);
    if (drawn === undefined) return [];
    // A side door, and a door that is the entry too, stand at their place, drawn inside the
    // frame like the marks that never move.
    const edge =
      door.hasAttribute('data-side') || door.hasAttribute('data-entry')
        ? edgeShift(drawn, frame)
        : { dx: 0, dy: 0 };
    setEdge(door, edge);
    const point = { x: at.x + edge.dx, y: at.y + edge.dy };
    return [{ door, index, point, reach: shift(drawn, edge.dx, edge.dy) }];
  });
  // The biggest marks find room first; smaller ones fit around them.
  placed.sort((a, b) => area(b.reach) - area(a.reach) || a.index - b.index);
  const tethers = tetherLayer(layer);
  tethers.replaceChildren();
  for (const { door, index, point, reach } of placed) {
    // The mark with its badges stays whole in the frame, as off other marks as it can.
    const place = (dx: number, dy: number) => {
      const into = clampInto(shift(reach, dx, dy), frame);
      // Whole pixels, rounded inward where the frame holds it.
      const inward = (value: number) => (value > 0 ? Math.ceil(value) : Math.floor(value));
      const x = dx + inward(into.dx);
      const y = dy + inward(into.dy);
      const moved = shift(reach, x, y);
      return {
        dx: x,
        dy: y,
        cost: others.reduce((total, other) => total + overlap(moved, other, marks), 0),
      };
    };
    let best = place(0, 0);
    if (best.cost > 0) {
      const at = { x: point.x + best.dx, y: point.y + best.dy };
      const hit = others.filter(
        (other) => overlap(shift(reach, best.dx, best.dy), other, marks) > 0,
      );
      const away = {
        x: at.x - hit.reduce((sum, o) => sum + (o.left + o.right) / 2, 0) / hit.length,
        y: at.y - hit.reduce((sum, o) => sum + (o.top + o.bottom) / 2, 0) / hit.length,
      };
      const heading = Math.hypot(away.x, away.y) < 1e-6 ? Math.PI / 2 : Math.atan2(away.y, away.x);
      const directions = turns.map((turn) => ({
        x: Math.cos(heading + turn),
        y: Math.sin(heading + turn),
      }));
      // A tall or wide mark may go as far as twice its size; no line runs longer.
      const reachLimit = 2 * Math.max(reach.right - reach.left, reach.bottom - reach.top);
      const start = best;
      // Steps grow with the marks, so a mark moves to the same place on its map at every size.
      const step = 2 * marks;
      search: for (let distance = step; distance <= reachLimit; distance += step) {
        for (const direction of directions) {
          const moved = place(
            start.dx + Math.round(direction.x * distance),
            start.dy + Math.round(direction.y * distance),
          );
          if (moved.cost < best.cost) best = moved;
          if (moved.cost === 0) break search;
        }
      }
    }
    if (best.dx !== 0 || best.dy !== 0) {
      door.style.setProperty('--yield-x', `${best.dx}px`);
      door.style.setProperty('--yield-y', `${best.dy}px`);
      const line = document.createElementNS(svgNamespace, 'line');
      line.setAttribute('x1', String(point.x));
      line.setAttribute('y1', String(point.y));
      line.setAttribute('x2', String(point.x + best.dx));
      line.setAttribute('y2', String(point.y + best.dy));
      line.dataset.door = String(index);
      const dot = document.createElementNS(svgNamespace, 'circle');
      dot.setAttribute('cx', String(point.x));
      dot.setAttribute('cy', String(point.y));
      dot.setAttribute('r', String(2.5 * marks));
      dot.dataset.door = String(index);
      tethers.append(line, dot);
    }
    others.push(shift(reach, best.dx, best.dy));
  }
  lightTethers(layer);
}

/** Re-yields a layer's marks as its image loads and as it or its frame resizes; returns the release. */
function followLayer(element: HTMLElement): () => void {
  const light = () => requestAnimationFrame(() => lightTethers(element));
  const events = ['pointerover', 'pointerout', 'focusin', 'focusout'] as const;
  for (const event of events) element.addEventListener(event, light);
  // The map's image loads beside the layer; a load does not bubble, so it is caught on the way down.
  const frame = element.parentElement;
  const settle = () => yieldDoorMarks(element);
  frame?.addEventListener('load', settle, true);
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(settle);
  observer?.observe(element);
  if (frame !== null) observer?.observe(frame);
  return () => {
    for (const event of events) element.removeEventListener(event, light);
    frame?.removeEventListener('load', settle, true);
    observer?.disconnect();
  };
}

/**
 * Keeps a map layer's door marks clear of its other marks as it renders, as its image loads
 * and as it resizes. The layer's element is followed, since a new map stands in a new one.
 */
export function useDoorMarkYield(layer: RefObject<HTMLElement | null>): void {
  const followed = useRef<{ readonly element: HTMLElement; readonly release: () => void }>(
    undefined,
  );
  useLayoutEffect(() => {
    const element = layer.current;
    if (followed.current?.element !== element) {
      followed.current?.release();
      followed.current = element === null ? undefined : { element, release: followLayer(element) };
    }
    if (element !== null) yieldDoorMarks(element);
  });
  useLayoutEffect(
    () => () => {
      followed.current?.release();
      followed.current = undefined;
    },
    [],
  );
}
