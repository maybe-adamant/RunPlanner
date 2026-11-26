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

/** The layer's lines from moved marks back to their points, under its marks. */
function tetherLayer(layer: HTMLElement): SVGSVGElement {
  const existing = layer.querySelector<SVGSVGElement>(':scope > svg.room-map-tethers');
  if (existing !== null) return existing;
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('class', 'room-map-tethers');
  svg.setAttribute('aria-hidden', 'true');
  layer.prepend(svg);
  return svg;
}

/** The marks that claim a spot, in the order a line names its mark by. Melinoë claims none. */
const markSelector = '.room-map-point, .room-map-door, .room-map-entry';

/** A moved mark's line lights while its mark is pointed at, focused, previewed or taken. */
const litMark = ':hover, :focus-visible, [data-preview], [data-taken]';

function lightTethers(layer: HTMLElement): void {
  const marks = [...layer.querySelectorAll<HTMLElement>(markSelector)];
  for (const part of layer.querySelectorAll<SVGElement>('.room-map-tethers > [data-mark]')) {
    const mark = marks[Number(part.dataset.mark)];
    if (mark?.matches(litMark) === true) part.setAttribute('data-lit', '');
    else part.removeAttribute('data-lit');
  }
}

/** Whole pixels, rounded inward where the frame holds a box. */
const inward = (value: number) => (value > 0 ? Math.ceil(value) : Math.floor(value));

/** Whole pixels that keep a box in the frame, rounded inward. */
function edgeShift(reach: Box, frame: Box): { dx: number; dy: number } {
  const into = clampInto(reach, frame);
  return { dx: inward(into.dx), dy: inward(into.dy) };
}

function setEdge(mark: HTMLElement, { dx, dy }: { dx: number; dy: number }): void {
  if (dx !== 0) mark.style.setProperty('--edge-x', `${dx}px`);
  if (dy !== 0) mark.style.setProperty('--edge-y', `${dy}px`);
}

/**
 * Where a mark stands among the others: its rank, whether it moves off the marks of the ranks
 * before its own, and whether it is drawn just inside the frame at its very edge. Doors,
 * entries, the Ship wheel and its offers rank first and never move; object spots and the
 * things standing in the room move off them; the Chaos gate off both; the Chaos points shown
 * while its position is picked off all three. Fields and Shop points, the fight and a ring over
 * the map's own mark rank with the objects but stay on their points.
 */
function standing(mark: HTMLElement): {
  readonly rank: number;
  readonly moves: boolean;
  readonly edge: boolean;
} {
  if (mark.matches('.room-map-door[data-chaos]'))
    return { rank: mark.hasAttribute('data-chaos-point') ? 3 : 2, moves: true, edge: true };
  if (mark.matches('.room-map-door')) return { rank: 0, moves: false, edge: true };
  // An entry beyond the frame keeps its own place at the frame's edge.
  if (mark.matches('.room-map-entry'))
    return {
      rank: 0,
      moves: false,
      edge: !mark.matches('[data-off-frame-x], [data-off-frame-y]'),
    };
  return {
    rank: 1,
    moves: mark.matches(
      "[data-point='anchor'], [data-point='live']:not([data-own-mark], [data-foe])",
    ),
    edge: true,
  };
}

const ranks = [0, 1, 2, 3] as const;

/**
 * The least move that takes a mark off the marks it ranks under, kept whole in the frame: away
 * from what it covers or along it, to the nearest place clear of them and of the marks of its
 * own rank too, else the place covering the least of them, those it ranks under first.
 */
function giveWay(
  reach: Box,
  above: readonly Box[],
  peers: readonly Box[],
  frame: Box,
  marks: number,
): { dx: number; dy: number } {
  const cost = (box: Box, others: readonly Box[]) =>
    others.reduce((total, other) => total + overlap(box, other, marks), 0);
  const place = (dx: number, dy: number) => {
    const into = clampInto(shift(reach, dx, dy), frame);
    const x = dx + inward(into.dx);
    const y = dy + inward(into.dy);
    const moved = shift(reach, x, y);
    return { dx: x, dy: y, hit: cost(moved, above), crowd: cost(moved, peers) };
  };
  const start = place(0, 0);
  if (start.hit === 0) return { dx: 0, dy: 0 };
  const box = shift(reach, start.dx, start.dy);
  const hit = above.filter((other) => overlap(box, other, marks) > 0);
  const away = {
    x:
      (box.left + box.right) / 2 -
      hit.reduce((sum, o) => sum + (o.left + o.right) / 2, 0) / hit.length,
    y:
      (box.top + box.bottom) / 2 -
      hit.reduce((sum, o) => sum + (o.top + o.bottom) / 2, 0) / hit.length,
  };
  const heading = Math.hypot(away.x, away.y) < 1e-6 ? Math.PI / 2 : Math.atan2(away.y, away.x);
  const directions = turns.map((turn) => ({
    x: Math.cos(heading + turn),
    y: Math.sin(heading + turn),
  }));
  // A tall or wide mark may go as far as twice its size; no line runs longer.
  const reachLimit = 2 * Math.max(reach.right - reach.left, reach.bottom - reach.top);
  // Steps grow with the marks, so a mark moves to the same place on its map at every size.
  const step = 2 * marks;
  let best = start;
  for (let distance = step; distance <= reachLimit; distance += step) {
    for (const direction of directions) {
      const moved = place(
        start.dx + Math.round(direction.x * distance),
        start.dy + Math.round(direction.y * distance),
      );
      if (moved.hit < best.hit || (moved.hit === best.hit && moved.crowd < best.crowd))
        best = moved;
      if (moved.hit === 0 && moved.crowd === 0) return moved;
    }
  }
  return best;
}

/**
 * Lets the map's crowding marks give way, each only to the marks ranked before it: a mark in
 * the way of one of those moves the least distance that clears it, and a line leads from it
 * back to its point. Doors, entries, the Ship wheel and its offers never move. Every mark whose
 * point stands at the frame's very edge is drawn just inside it, with no line; an entry beyond
 * the frame keeps its own place. Melinoë is in no mark's way.
 */
export function yieldMapMarks(layer: HTMLElement): void {
  const frame: Box = { left: 0, top: 0, right: layer.clientWidth, bottom: layer.clientHeight };
  const marks = [...layer.querySelectorAll<HTMLElement>(markSelector)];
  for (const mark of marks) {
    for (const property of ['--yield-x', '--yield-y', '--edge-x', '--edge-y'])
      mark.style.removeProperty(property);
  }
  // A layer not yet laid out (its image unsized, or hidden) moves nothing.
  if (frame.right === 0 || frame.bottom === 0) {
    layer.querySelector(':scope > svg.room-map-tethers')?.replaceChildren();
    return;
  }
  const scale = layerScale(layer);
  const controls = controlScale(layer);
  const laid = marks.flatMap((mark, index) => {
    if (mark.offsetWidth === 0) return [];
    const { rank, moves, edge } = standing(mark);
    // A mark is measured at its point; an entry beyond the frame where it is drawn.
    const at = edge ? pointOf(mark, layer) : undefined;
    const reach = reachOf(mark, layer, scale, controls, at);
    if (reach === undefined) return [];
    const into = edge ? edgeShift(reach, frame) : { dx: 0, dy: 0 };
    setEdge(mark, into);
    return [
      {
        mark,
        index,
        rank,
        point: at === undefined ? undefined : { x: at.x + into.dx, y: at.y + into.dy },
        moves,
        reach: shift(reach, into.dx, into.dy),
      },
    ];
  });
  const tethers = tetherLayer(layer);
  tethers.replaceChildren();
  const above: Box[] = [];
  for (const rank of ranks) {
    const tier = laid.filter((entry) => entry.rank === rank);
    for (const entry of tier) {
      if (!entry.moves || entry.point === undefined) continue;
      const peers = tier.filter((other) => other !== entry).map((other) => other.reach);
      const { dx, dy } = giveWay(entry.reach, above, peers, frame, controls);
      if (dx === 0 && dy === 0) continue;
      entry.reach = shift(entry.reach, dx, dy);
      entry.mark.style.setProperty('--yield-x', `${dx}px`);
      entry.mark.style.setProperty('--yield-y', `${dy}px`);
      const { x, y } = entry.point;
      const line = document.createElementNS(svgNamespace, 'line');
      line.setAttribute('x1', String(x));
      line.setAttribute('y1', String(y));
      line.setAttribute('x2', String(x + dx));
      line.setAttribute('y2', String(y + dy));
      line.dataset.mark = String(entry.index);
      const dot = document.createElementNS(svgNamespace, 'circle');
      dot.setAttribute('cx', String(x));
      dot.setAttribute('cy', String(y));
      dot.setAttribute('r', String(2.5 * controls));
      dot.dataset.mark = String(entry.index);
      tethers.append(line, dot);
    }
    above.push(...tier.map((entry) => entry.reach));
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
  const settle = () => yieldMapMarks(element);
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
 * Keeps a map layer's crowding marks clear of the marks they rank under as it renders, as its
 * image loads and as it resizes. The layer's element is followed, since a new map stands in a
 * new one.
 */
export function useMapMarkYield(layer: RefObject<HTMLElement | null>): void {
  const followed = useRef<{ readonly element: HTMLElement; readonly release: () => void }>(
    undefined,
  );
  useLayoutEffect(() => {
    const element = layer.current;
    if (followed.current?.element !== element) {
      followed.current?.release();
      followed.current = element === null ? undefined : { element, release: followLayer(element) };
    }
    if (element !== null) yieldMapMarks(element);
  });
  useLayoutEffect(
    () => () => {
      followed.current?.release();
      followed.current = undefined;
    },
    [],
  );
}
