import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  createZoomWheelAccumulator,
  isZoomWheel,
  markZoomSurface,
  unmarkZoomSurface,
  zoomShortcutKey,
  zoomSurfaceFor,
} from '../shell/zoomShortcuts';

export interface MapZoomActions {
  /** One step in (1) or out (-1) about the view's centre. */
  step(direction: 1 | -1): void;
  /** One step in (1) or out (-1) keeping the map point under the pointer in place. */
  stepAt(direction: 1 | -1, client: { readonly x: number; readonly y: number }): void;
  reset(): void;
}

/**
 * Takes the app's zoom shortcuts for a map while the pointer is over it or focus is inside it.
 * Returns the ref of the element that is the map's zoom surface.
 */
export function useMapZoomShortcuts(
  actions: MapZoomActions,
): (element: HTMLElement | null) => void {
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const actionsRef = useRef(actions);
  useLayoutEffect(() => {
    actionsRef.current = actions;
  });

  useEffect(() => {
    if (surface === null) return undefined;
    markZoomSurface(surface, surface.matches(':hover'));
    const enter = () => markZoomSurface(surface, true);
    const leave = () => markZoomSurface(surface, false);
    const wheelStep = createZoomWheelAccumulator();
    const wheel = (event: WheelEvent) => {
      if (!event.cancelable || !isZoomWheel(event) || zoomSurfaceFor(event) !== surface) return;
      event.preventDefault();
      const direction = wheelStep(event);
      if (direction !== 0) {
        actionsRef.current.stepAt(direction, { x: event.clientX, y: event.clientY });
      }
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const shortcut = zoomShortcutKey(event);
      if (shortcut === undefined || zoomSurfaceFor(event) !== surface) return;
      event.preventDefault();
      event.stopPropagation();
      if (shortcut === 'reset') actionsRef.current.reset();
      else actionsRef.current.step(shortcut === 'in' ? 1 : -1);
    };
    surface.addEventListener('pointerenter', enter);
    surface.addEventListener('pointerleave', leave);
    surface.addEventListener('wheel', wheel, { passive: false });
    globalThis.addEventListener('keydown', keyDown, { capture: true });
    return () => {
      surface.removeEventListener('pointerenter', enter);
      surface.removeEventListener('pointerleave', leave);
      surface.removeEventListener('wheel', wheel);
      globalThis.removeEventListener('keydown', keyDown, { capture: true });
      unmarkZoomSurface(surface);
    };
  }, [surface]);

  return useCallback((element: HTMLElement | null) => setSurface(element), []);
}
