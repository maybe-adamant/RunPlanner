import * as Popover from '@radix-ui/react-popover';
import type { ReactElement, ReactNode } from 'react';
import { CopiedControlsScope } from '@planner/ui/feedback/useFindingTarget';
import { InlinePickersContext, useInlinePickerHost } from '../inlinePickers';
import { RoomMapPointedValue } from './roomMapHighlight';

/**
 * A way out's or wheel offer's row under its shared rules, or a fight's choices, opened from
 * its mark on the map.
 */
export function RoomMapDoorEditor({
  children,
  label,
  trigger,
}: {
  /** The door's row, as the Doors opened editor holds it. */
  readonly children: ReactNode;
  readonly label: string;
  readonly trigger: ReactElement;
}) {
  const inline = useInlinePickerHost();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          aria-label={label}
          onEscapeKeyDown={inline.onEscapeKeyDown}
          className="doors-moment-popover"
          collisionPadding={12}
          // Focus lands on the popover itself, so no first control shows its hint unasked.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
          }}
          side="bottom"
          sideOffset={8}
        >
          {/* Opened from its own mark, its row needs no mark of the pointed point. */}
          <RoomMapPointedValue.Provider value={undefined}>
            <CopiedControlsScope suffix="--map-door">
              <InlinePickersContext.Provider value={inline.host}>
                {children}
              </InlinePickersContext.Provider>
            </CopiedControlsScope>
          </RoomMapPointedValue.Provider>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
