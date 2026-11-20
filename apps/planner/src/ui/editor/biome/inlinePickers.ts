import { createContext, useState } from 'react';

/**
 * A popover whose pickers (the doors table's, a door mark's) open inline under their field, in
 * the same popover, never as a second popover over it. It holds each open one's close, so its
 * Escape drops the open flow before the popover.
 */
export interface InlinePickerHost {
  readonly open: Set<() => void>;
}

export const InlinePickersContext = createContext<InlinePickerHost | undefined>(undefined);

/** A popover's inline picker host, and its Escape handler: an open flow closes first. */
export function useInlinePickerHost(): {
  readonly host: InlinePickerHost;
  readonly onEscapeKeyDown: (event: globalThis.KeyboardEvent) => void;
} {
  const [host] = useState<InlinePickerHost>(() => ({ open: new Set() }));
  return {
    host,
    onEscapeKeyDown: (event) => {
      const close = [...host.open].at(-1);
      if (close === undefined) return;
      event.preventDefault();
      close();
    },
  };
}
