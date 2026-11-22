/**
 * The zoom shortcuts (Ctrl or Cmd with the wheel, `+`/`=`, `-` and `0`) zoom the app, except over
 * a zoom surface: an element that zooms its own content, such as a map. A hovered surface takes
 * the keys before one holding focus; the wheel goes to the surface under the pointer.
 */

export type ZoomShortcut = 'in' | 'out' | 'reset';

const surfaceAttribute = 'data-zoom-surface';
const hoveredValue = 'hovered';

/** The zoom a key press asks for, or nothing when it is not a zoom shortcut. */
export function zoomShortcutKey(event: KeyboardEvent): ZoomShortcut | undefined {
  if (event.isComposing || event.altKey || (!event.ctrlKey && !event.metaKey)) return undefined;
  switch (event.key) {
    case '+':
    case '=':
      return 'in';
    case '-':
      return 'out';
    case '0':
      return 'reset';
    default:
      return undefined;
  }
}

/** Whether a wheel event is a zoom gesture; a trackpad pinch arrives as one. */
export function isZoomWheel(event: WheelEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && event.deltaY !== 0;
}

const wheelStep = 80;

/**
 * Accumulates zoom-wheel deltas so a trackpad's many small events zoom one step at a time, and
 * returns each event's step direction (1 zooms in, -1 out, 0 not yet).
 */
export function createZoomWheelAccumulator(): (event: WheelEvent) => 1 | -1 | 0 {
  let accumulated = 0;
  let lastTime = 0;
  return (event) => {
    const delta =
      event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    if (event.timeStamp - lastTime > 250 || Math.sign(delta) !== Math.sign(accumulated)) {
      accumulated = 0;
    }
    lastTime = event.timeStamp;
    accumulated += delta;
    if (Math.abs(accumulated) < wheelStep) return 0;
    const direction = accumulated > 0 ? -1 : 1;
    accumulated %= wheelStep;
    return direction;
  };
}

/** Marks an element as a zoom surface, and whether the pointer is over it. */
export function markZoomSurface(element: HTMLElement, hovered: boolean): void {
  element.setAttribute(surfaceAttribute, hovered ? hoveredValue : '');
}

export function unmarkZoomSurface(element: HTMLElement): void {
  element.removeAttribute(surfaceAttribute);
}

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, textarea, select') !== null)
  );
}

/** The zoom surface that takes this shortcut, or nothing when the app zooms. */
export function zoomSurfaceFor(event: KeyboardEvent | WheelEvent): Element | undefined {
  if (isEditable(event.target)) return undefined;
  if (event.type === 'wheel') {
    return event.target instanceof Element
      ? (event.target.closest(`[${surfaceAttribute}]`) ?? undefined)
      : undefined;
  }
  return (
    document.querySelector(`[${surfaceAttribute}="${hoveredValue}"]`) ??
    document.activeElement?.closest(`[${surfaceAttribute}]`) ??
    undefined
  );
}
