import { createContext, useState } from 'react';

/**
 * A popover whose pickers (the doors table's, a door mark's) open inline under their field, in
 * the same popover, never as a second popover over it. It holds each open one's close, so its
 * Escape drops the open flow before the popover, and the layer an open list hangs in.
 */
export interface InlinePickerHost {
  readonly open: Set<() => void>;
  /** The layer over the popover's rows; null until it mounts. */
  readonly layer: HTMLElement | null;
}

export const InlinePickersContext = createContext<InlinePickerHost | undefined>(undefined);

/** A popover's open flows, and its Escape handler: an open flow closes first. */
export function useInlinePickerHost(): {
  readonly open: Set<() => void>;
  readonly onEscapeKeyDown: (event: globalThis.KeyboardEvent) => void;
} {
  const [open] = useState(() => new Set<() => void>());
  return {
    open,
    onEscapeKeyDown: (event) => {
      const close = [...open].at(-1);
      if (close === undefined) return;
      event.preventDefault();
      close();
    },
  };
}
