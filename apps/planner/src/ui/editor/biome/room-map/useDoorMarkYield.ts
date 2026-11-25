import { useLayoutEffect, useRef, type RefObject } from 'react';

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** How far marks may touch, in pixels, before one counts as covering the other. */
const touch = 3;

/** How far a door mark's corner badges reach past its ring, on every side. */
const badgeOverhang = 9;

const svgNamespace = 'http://www.w3.org/2000/svg';

function overlap(a: Box, b: Box): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > touch && height > touch ? width * height : 0;
}

/** The part of a box outside the frame, as an area. */
function outside(box: Box, frame: Box): number {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const inWidth = Math.max(0, Math.min(box.right, frame.right) - Math.max(box.left, frame.left));
  const inHeight = Math.max(0, Math.min(box.bottom, frame.bottom) - Math.max(box.top, frame.top));
  return width * height - inWidth * inHeight;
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

/** The map's controls overlay. */
const mapControls = '.room-map-viewport-overlay > .room-map-controls';

/** Clear room kept around the map's controls. */
const controlsMargin = 4;

/**
 * The map's own controls over the layer's corner, in layer pixels, as they
 * sit over the map unpanned: no door mark gives way under them.
 */
function controlsZone(layer: HTMLElement): Box | undefined {
  const canvas = layer.closest('.room-map-canvas');
  // Where the controls fold, their button: the open controls cover the map only while in use.
  const controls =
    canvas?.querySelector<HTMLElement>(`${mapControls} > button[aria-expanded]`) ??
    canvas?.querySelector<HTMLElement>(mapControls);
  const scroll = canvas?.querySelector<HTMLElement>('.room-map-scroll');
  if (controls == null || scroll == null) return undefined;
  const layerBox = layer.getBoundingClientRect();
  if (layerBox.width === 0 || layer.clientWidth === 0) return undefined;
  const scale = layerBox.width / layer.clientWidth;
  const box = controls.getBoundingClientRect();
  if (box.width === 0) return undefined;
  // Where the layer stands with the map unpanned, so the zone stays put while it pans.
  const x = layerBox.left + scroll.scrollLeft * scale;
  const y = layerBox.top + scroll.scrollTop * scale;
  return {
    left: (box.left - x) / scale - controlsMargin,
    top: (box.top - y) / scale - controlsMargin,
    right: (box.right - x) / scale + controlsMargin,
    bottom: (box.bottom - y) / scale + controlsMargin,
  };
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

/**
 * Lets each door mark give way to the marks it would cover, to the map's
 * controls and to the map's edge: a mark in the way moves the least distance that clears it, away from
 * what it covers or along it, and a line leads from it back to its door. A
 * door with nothing in its way stays on its door, with no line.
 */
export function yieldDoorMarks(layer: HTMLElement): void {
  const frame: Box = { left: 0, top: 0, right: layer.clientWidth, bottom: layer.clientHeight };
  // A layer not yet laid out (its image unsized, or hidden) moves nothing.
  if (frame.right === 0 || frame.bottom === 0) {
    for (const door of layer.querySelectorAll<HTMLElement>('.room-map-door')) {
      door.style.removeProperty('--yield-x');
      door.style.removeProperty('--yield-y');
    }
    layer.querySelector(':scope > svg.room-map-door-tethers')?.replaceChildren();
    return;
  }
  const zone = controlsZone(layer);
  const others: Box[] = zone === undefined ? [] : [zone];
  for (const mark of layer.querySelectorAll<HTMLElement>(
    '.room-map-point, .room-map-entry, .room-map-hero',
  )) {
    const point = pointOf(mark, layer);
    if (point === undefined || mark.offsetWidth === 0) continue;
    others.push(centredBox(point, mark.offsetWidth, mark.offsetHeight));
  }
  const doors = [...layer.querySelectorAll<HTMLElement>('.room-map-door')];
  const tethers = tetherLayer(layer);
  tethers.replaceChildren();
  for (const [index, door] of doors.entries()) {
    door.style.removeProperty('--yield-x');
    door.style.removeProperty('--yield-y');
    const point = pointOf(door, layer);
    if (point === undefined || door.offsetWidth === 0) continue;
    const box = centredBox(point, door.offsetWidth, door.offsetHeight);
    // The mark with its corner badges stays in the frame and off other marks.
    const reach = {
      left: box.left - badgeOverhang,
      top: box.top - badgeOverhang,
      right: box.right + badgeOverhang,
      bottom: box.bottom + badgeOverhang,
    };
    const cost = (dx: number, dy: number) => {
      const moved = shift(reach, dx, dy);
      return (
        outside(moved, frame) + others.reduce((total, other) => total + overlap(moved, other), 0)
      );
    };
    let best = { dx: 0, dy: 0, cost: cost(0, 0) };
    if (best.cost > 0) {
      const hit = others.filter((other) => overlap(reach, other) > 0);
      const away =
        hit.length > 0
          ? {
              x: point.x - hit.reduce((sum, o) => sum + (o.left + o.right) / 2, 0) / hit.length,
              y: point.y - hit.reduce((sum, o) => sum + (o.top + o.bottom) / 2, 0) / hit.length,
            }
          : {
              x: reach.left < frame.left ? 1 : reach.right > frame.right ? -1 : 0,
              y: reach.top < frame.top ? 1 : reach.bottom > frame.bottom ? -1 : 0,
            };
      const length = Math.hypot(away.x, away.y);
      const unit = length < 1e-6 ? { x: 0, y: 1 } : { x: away.x / length, y: away.y / length };
      const directions = [unit, { x: -unit.y, y: unit.x }, { x: unit.y, y: -unit.x }];
      const reachLimit = Math.max(box.right - box.left, box.bottom - box.top) * 1.5;
      search: for (let distance = 2; distance <= reachLimit; distance += 2) {
        for (const direction of directions) {
          const dx = Math.round(direction.x * distance);
          const dy = Math.round(direction.y * distance);
          const moved = cost(dx, dy);
          if (moved < best.cost) best = { dx, dy, cost: moved };
          if (moved === 0) break search;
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
      dot.setAttribute('r', '2.5');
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
