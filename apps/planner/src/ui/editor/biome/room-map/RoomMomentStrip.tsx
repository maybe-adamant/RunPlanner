import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { TimelineEventIcon } from '../TimelineEventIcon';

/** Marks shown at once; a busier room pages through them. */
const MOMENT_STRIP_CAP = 14;

/**
 * The room's Timeline moments above its map: events as tall marks, actions as
 * ticks between them, phase and cage groups as bands under them, and the
 * moment the map shows named in the caption.
 */
export function RoomMomentStrip({
  controls,
  moments,
  onSelect,
  selected,
}: {
  /** The selected moment's own choices, beside its caption. */
  readonly controls?: ReactNode;
  readonly moments: readonly RoomMoment[];
  readonly onSelect: (key: string) => void;
  /** The moment the map shows; none while the map shows the room as planned. */
  readonly selected: string | undefined;
}) {
  const [view, setView] = useState<{ readonly start: number; readonly selected?: string }>({
    start: 0,
  });
  const selectedIndex = moments.findIndex((moment) => moment.key === selected);
  const paged = moments.length > MOMENT_STRIP_CAP;
  const lastStart = Math.max(0, moments.length - MOMENT_STRIP_CAP);
  // A new selection brings the window to it; paging leaves the selection where it is.
  if (view.selected !== selected) {
    const outside =
      selectedIndex >= 0 &&
      (selectedIndex < view.start || selectedIndex >= view.start + MOMENT_STRIP_CAP);
    setView({
      start: outside ? Math.max(0, selectedIndex - Math.floor(MOMENT_STRIP_CAP / 2)) : view.start,
      ...(selected === undefined ? {} : { selected }),
    });
  }
  const shownStart = Math.min(view.start, lastStart);
  const setStart = (start: number): void => setView({ ...view, start });
  const shown = moments.slice(shownStart, shownStart + MOMENT_STRIP_CAP);
  const step = (offset: number): void => {
    if (moments.length === 0) return;
    const from = selectedIndex < 0 ? (offset > 0 ? -1 : moments.length) : selectedIndex;
    const next = moments[Math.min(moments.length - 1, Math.max(0, from + offset))];
    if (next !== undefined) onSelect(next.key);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  // Consecutive moments of one group share a band.
  const bands: { key: string; label: string; from: number; span: number }[] = [];
  shown.forEach((moment, index) => {
    const last = bands.at(-1);
    if (moment.group === undefined) return;
    if (last !== undefined && last.key === moment.group.key && last.from + last.span === index)
      last.span += 1;
    else bands.push({ key: moment.group.key, label: moment.group.label, from: index, span: 1 });
  });
  const current = selectedIndex < 0 ? undefined : moments[selectedIndex];
  if (moments.length === 0) return null;
  return (
    <div className="moment-strip">
      <div className="moment-strip-row">
        {paged ? (
          <button
            aria-label="Earlier moments"
            className="moment-strip-page"
            disabled={shownStart === 0}
            onClick={() => setStart(Math.max(0, shownStart - MOMENT_STRIP_CAP))}
            type="button"
          >
            ‹
          </button>
        ) : null}
        <div
          // One stepper over the moments: the selected moment is its value, told in caption wording.
          aria-label="Moment"
          aria-valuemax={moments.length}
          aria-valuemin={0}
          aria-valuenow={selectedIndex + 1}
          aria-valuetext={current === undefined ? 'Now' : current.caption}
          className="moment-strip-marks"
          onKeyDown={onKeyDown}
          role="slider"
          style={{
            gridTemplateColumns: shown
              // A selected tick widens so its accent column reads in a dense strip.
              .map((moment) =>
                moment.kind !== 'action'
                  ? 'minmax(2.8rem, 1fr)'
                  : moment.key === selected
                    ? 'minmax(1.4rem, 0.6fr)'
                    : 'minmax(0.7rem, 0.4fr)',
              )
              .join(' '),
          }}
          tabIndex={0}
        >
          {shown.map((moment, index) => (
            <div
              aria-hidden="true"
              className="moment-strip-mark"
              data-kind={moment.kind}
              data-moment={moment.key}
              {...(moment.key === selected ? { 'data-selected': '' } : {})}
              key={moment.key}
              onClick={() => onSelect(moment.key)}
              style={{ gridColumn: index + 1 }}
            >
              <span className="moment-strip-line" />
              {moment.event !== undefined ? (
                <span className="moment-strip-icon">
                  <TimelineEventIcon name={moment.event} />
                </span>
              ) : moment.end === true ? (
                // The way out is drawn as the Timeline's end-of-spine square.
                <span className="moment-strip-end" />
              ) : null}
            </div>
          ))}
          {bands.map((band) => (
            <span
              aria-hidden="true"
              className="moment-strip-band"
              key={`${band.key}:${band.from}`}
              style={{ gridColumn: `${band.from + 1} / span ${band.span}` }}
            >
              {band.label}
            </span>
          ))}
        </div>
        {paged ? (
          <button
            aria-label="Later moments"
            className="moment-strip-page"
            disabled={shownStart >= lastStart}
            onClick={() => setStart(Math.min(lastStart, shownStart + MOMENT_STRIP_CAP))}
            type="button"
          >
            ›
          </button>
        ) : null}
      </div>
      <div className="moment-strip-caption-row">
        <p
          aria-live="polite"
          className="moment-strip-caption"
          data-selected={current === undefined ? undefined : ''}
        >
          <span className="moment-strip-caption-text">
            {current === undefined ? 'Now' : current.caption}
          </span>
          {paged ? (
            <span className="moment-strip-count">
              {selectedIndex < 0 ? moments.length : `${selectedIndex + 1} / ${moments.length}`}
            </span>
          ) : null}
        </p>
        {controls}
      </div>
    </div>
  );
}
