import {
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

import { InlinePickersContext } from './inlinePickers';

/**
 * A popover's rows, which scroll in its body, and the layer over them where an open list hangs:
 * the list never takes room among the rows, so neither they nor the popover move.
 */
export function InlinePickerBody({
  children,
  open,
}: {
  readonly children: ReactNode;
  readonly open: Set<() => void>;
}) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const host = useMemo(() => ({ open, layer }), [open, layer]);
  return (
    <>
      <div className="inline-picker-body">
        <InlinePickersContext.Provider value={host}>{children}</InlinePickersContext.Provider>
      </div>
      <div className="inline-picker-layer" ref={setLayer} />
    </>
  );
}

/** The window edge a list keeps clear of, and its gap from its field, in CSS pixels. */
const edge = 12;
const gap = 6;
/** The room below its field a list needs before it opens above where there is more room. */
const roomBelow = 240;

/**
 * Hangs the list in its layer under its field, or above it where the window has more room there,
 * its height bounded by that room. Only the list's own style changes, so nothing observed resizes.
 */
function placeList(list: HTMLElement, layer: HTMLElement, field: Element): void {
  const frame = layer.getBoundingClientRect();
  // The popover's zoom: screen pixels per CSS pixel of the layer.
  const scale = layer.offsetWidth > 0 ? frame.width / layer.offsetWidth : 1;
  const at = field.getBoundingClientRect();
  const below = globalThis.innerHeight - at.bottom - (edge + gap) * scale;
  const above = at.top - (edge + gap) * scale;
  const down = below >= roomBelow * scale || below >= above;
  const { style } = list;
  style.top = down ? `${(at.bottom - frame.top) / scale + gap}px` : '';
  style.bottom = down ? '' : `${(frame.bottom - at.top) / scale + gap}px`;
  style.maxHeight = `${Math.max(down ? below : above, 0) / scale}px`;
  style.left = `${(at.left - frame.left) / scale}px`;
  // Kept within the window's right edge, then its left.
  const over = Math.max(
    list.getBoundingClientRect().right - (globalThis.innerWidth - edge * scale),
    0,
  );
  const left = Math.max(at.left - over, edge * scale);
  style.left = `${(left - frame.left) / scale}px`;
}

/**
 * An open inline list, hung in its popover's layer under its field. Tab leaves it as it would
 * leave the control that opened it.
 */
export function InlinePickerList({
  children,
  field,
  id,
  label,
  trigger,
}: {
  readonly children: ReactNode;
  /** The field the list hangs under. */
  readonly field: () => Element | null;
  readonly id: string;
  readonly label: string;
  /** The control that opened the list. */
  readonly trigger: () => Element | null;
}) {
  const layer = useContext(InlinePickersContext)?.layer ?? null;
  const list = useRef<HTMLDivElement>(null);
  const anchor = useRef(field);
  useLayoutEffect(() => {
    anchor.current = field;
  });
  // Placed on every render, which may move its field, and as the window or the rows scroll.
  useLayoutEffect(() => {
    const at = field();
    if (list.current !== null && layer !== null && at !== null) placeList(list.current, layer, at);
  });
  useLayoutEffect(() => {
    if (layer === null) return;
    const place = (event: Event) => {
      const element = list.current;
      const at = anchor.current();
      if (element === null || at === null) return;
      if (event.target instanceof Node && element.contains(event.target)) return;
      placeList(element, layer, at);
    };
    globalThis.addEventListener('resize', place);
    globalThis.addEventListener('scroll', place, true);
    return () => {
      globalThis.removeEventListener('resize', place);
      globalThis.removeEventListener('scroll', place, true);
    };
  }, [layer]);
  if (layer === null) return null;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const control = trigger();
    if (!(control instanceof HTMLElement)) return;
    // From the opening control, Tab goes on to the next field; Shift+Tab stops at it.
    if (event.shiftKey) event.preventDefault();
    control.focus();
  };
  return createPortal(
    <div
      aria-label={label}
      className="contextual-picker-popover contextual-picker-inline"
      id={id}
      onKeyDown={onKeyDown}
      ref={list}
      role="dialog"
    >
      {children}
    </div>,
    layer,
  );
}
