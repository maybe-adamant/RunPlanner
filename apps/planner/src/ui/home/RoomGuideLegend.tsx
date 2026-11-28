import * as Popover from '@radix-ui/react-popover';
import { useId } from 'react';

interface LegendEntry {
  readonly key: string;
  readonly text: string;
  /** The in-game colour group the key is drawn in. */
  readonly group?: 'item' | 'commerce' | 'path' | 'interact' | 'reroll';
}

// In the game window's Guide tab order and wording.
const SECTIONS: readonly { readonly heading: string; readonly entries: readonly LegendEntry[] }[] =
  [
    {
      heading: 'Marks after an icon',
      entries: [
        { key: 'x2', text: 'Big variant' },
        { key: 'x3', text: 'Triple variant' },
        { key: '+', text: 'Gleaming Stars, or a boosted boon' },
        { key: '-', text: 'Faint Stars, or a Small, Tiny or Minor variant' },
      ],
    },
    {
      heading: 'Doors',
      entries: [
        { key: '#23', text: 'Ephyra room number' },
        { key: '!', text: 'Miniboss' },
        { key: 'Top Left', text: 'The door’s place in the room, as on the room map' },
        { key: 'Go back', text: 'Return to the room you came from' },
      ],
    },
    {
      heading: 'Colours',
      entries: [
        { key: 'Item', text: 'Collect, Transform, Goldify', group: 'item' },
        { key: 'Commerce', text: 'Buy, Rush, Sell', group: 'commerce' },
        { key: 'Path', text: 'Go, Choose', group: 'path' },
        {
          key: 'Interact',
          text: 'Talk to, Use, Equip, Unlock, challenge switch outcomes',
          group: 'interact',
        },
        { key: 'Reroll', text: 'Reroll', group: 'reroll' },
      ],
    },
  ];

/** The in-game room guide's marks, door words and colours, opened from an "i" button. */
export function RoomGuideLegend() {
  const headingId = useId();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button aria-label="Room guide legend" className="timeline-legend-trigger" type="button">
          i
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          aria-labelledby={headingId}
          className="timeline-legend room-guide-legend"
          collisionPadding={12}
          sideOffset={6}
        >
          <h3 id={headingId}>Room guide</h3>
          {SECTIONS.map((section) => (
            <section aria-label={section.heading} key={section.heading}>
              <h4>{section.heading}</h4>
              <dl>
                {section.entries.map((entry) => (
                  <div key={entry.key}>
                    <dt data-guide-group={entry.group}>{entry.key}</dt>
                    <dd>{entry.text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
