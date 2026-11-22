/** A room event as its Timeline marker draws it on the spine. */
export type TimelineEventName =
  | 'roomEntered'
  | 'encounterBegun'
  | 'encounterStarted'
  | 'combatEnded'
  | 'encounterEnd'
  | 'bossDefeated'
  | 'wheelsOpen'
  | 'doorsOpened'
  | 'returned';

export function TimelineEventIcon({ name }: { readonly name: TimelineEventName }) {
  const content = (() => {
    switch (name) {
      case 'roomEntered':
        return (
          <>
            <path d="M9.5 2.5h4v11h-4" />
            <path d="M2.5 8h7.5M7 5l3 3-3 3" />
          </>
        );
      case 'encounterBegun':
        return (
          <>
            <circle cx="8" cy="8" r="6" />
            <path d="M8 4.75v3.75M8 11.25h.01" />
          </>
        );
      case 'encounterStarted':
        return (
          <>
            <path d="M2.5 2.5l8 8M13.5 2.5l-8 8" />
            <path d="M8.5 12.5l4-4M3.5 8.5l4 4M11.5 11.5l2 2M4.5 11.5l-2 2" />
          </>
        );
      // Crossed blades lowered: the fight is over while the encounter still waits.
      case 'combatEnded':
        return (
          <>
            <path d="M2.5 2.5l8 8M13.5 2.5l-8 8" />
            <path d="M2.5 13.5h11" />
          </>
        );
      case 'encounterEnd':
        return (
          <>
            <circle cx="8" cy="8" r="6" />
            <path d="m5.25 8.1 1.9 1.9 3.6-3.7" />
          </>
        );
      case 'bossDefeated':
        return <path d="M2.5 13.5h11M3.2 11 2.2 4.5l3.3 2.6L8 2.5l2.5 4.6 3.3-2.6-1 6.5z" />;
      case 'wheelsOpen':
        return (
          <>
            <circle cx="8" cy="8" r="4.75" />
            <circle cx="8" cy="8" r="1.3" />
            <path d="M8 2v4.7M8 9.3V14M2 8h4.7M9.3 8H14M4.6 4.6l2.5 2.5M11.4 4.6 8.9 7.1M4.6 11.4l2.5-2.5M11.4 11.4 8.9 8.9" />
          </>
        );
      case 'doorsOpened':
        return <path d="M2 13.5h12M3.5 13.5V7a4.5 4.5 0 0 1 9 0v6.5M8 13.5v-5" />;
      case 'returned':
        return (
          <>
            <path d="M13 2.5V6a4 4 0 0 1-4 4H3" />
            <path d="M6 7l-3 3 3 3" />
          </>
        );
    }
  })();
  // Every glyph fills the same 2–14 box so the events read at one size beside item faces.
  return (
    <svg aria-hidden="true" className="action-icon timeline-event-icon" viewBox="0 0 16 16">
      {content}
    </svg>
  );
}
