import * as Popover from '@radix-ui/react-popover';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type {
  WorkspaceInteractionCatalog,
  WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { IconToggleLock } from '@planner/ui/controls/IconToggle';
import { CopiedControlsScope } from '@planner/ui/feedback/useFindingTarget';
import { liveThingIcon } from '../liveThingIcon';
import { MomentControlList, MomentControlView } from '../MomentControlView';
import { TimelineEventIcon } from '../TimelineEventIcon';

/** A moment's face: the room event it marks, or the thing its action takes or uses. */
function MomentTickFace({
  biomeKey,
  moment,
}: {
  readonly biomeKey: string;
  readonly moment: RoomMoment;
}) {
  if (moment.event !== undefined)
    return (
      <span className="moment-rail-milestone">
        <TimelineEventIcon name={moment.event} />
      </span>
    );
  if (moment.end === true) return <span className="moment-rail-end" />;
  const icon =
    moment.wheel !== undefined
      ? liveThingIcon({ object: 'rewardWheel' }, biomeKey)
      : moment.face === undefined
        ? undefined
        : liveThingIcon(moment.face, biomeKey);
  const badge = moment.face?.place?.badge;
  return (
    <span className="moment-rail-face-art">
      {icon === undefined ? (
        <span className="moment-rail-plain" />
      ) : (
        <ArtworkIcon className="artwork-label-icon" source={icon} />
      )}
      {badge === undefined ? null : (
        <span aria-hidden="true" className="corner-badge timeline-chip-badge">
          {badge}
        </span>
      )}
      {/* Unlocking and using a thing show the thing itself, so the verb marks its face. */}
      {moment.verb === 'Unlock' ? (
        <IconToggleLock />
      ) : moment.verb === 'Use' ? (
        <span aria-hidden="true" className="corner-badge corner-badge-top moment-rail-use" />
      ) : null}
    </span>
  );
}

/**
 * The room's Timeline moments under its map as a scrollable rail: each tick is the moment's
 * face, lifecycle moments with nothing to decide stand narrow, and under each tick its
 * choices are the same controls its Timeline line holds, shown as chips. Phase and cage
 * groups band under the ticks; the caption names the moment the map shows.
 */
export function RoomMomentRail({
  announcement,
  interactions,
  moments,
  onSelect,
  room,
  selected,
}: {
  readonly announcement?: ReactNode;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly moments: readonly RoomMoment[];
  readonly onSelect: (key: string) => void;
  readonly room: WorkspaceRoomSummary;
  /** The moment the map shows; none while the map shows the room as planned. */
  readonly selected: string | undefined;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | undefined>(undefined);
  const [edges, setEdges] = useState({ start: true, end: true });
  const selectedIndex = moments.findIndex((moment) => moment.key === selected);
  const current = selectedIndex < 0 ? undefined : moments[selectedIndex];

  const measure = (): void => {
    const track = trackRef.current;
    if (track === null) return;
    const start = track.scrollLeft <= 1;
    const end = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
    setEdges((shown) => (shown.start === start && shown.end === end ? shown : { start, end }));
  };
  // The selected tick stays in view: one outside the shown span is brought to its middle.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track === null) return;
    const tick = [...track.querySelectorAll<HTMLElement>('[data-moment]')].find(
      (candidate) => candidate.dataset.moment === selected,
    );
    if (tick !== undefined) {
      const margin = 24;
      const left = tick.offsetLeft;
      const right = left + tick.offsetWidth;
      if (left - margin < track.scrollLeft || right + margin > track.scrollLeft + track.clientWidth)
        track.scrollTo?.({
          left: left - (track.clientWidth - tick.offsetWidth) / 2,
          behavior: drag.current === undefined ? 'smooth' : 'auto',
        });
    }
    measure();
  }, [selected, moments.length]);
  // A vertical wheel scrolls the rail sideways until it reaches an end.
  useEffect(() => {
    const track = trackRef.current;
    if (track === null) return undefined;
    const onWheel = (event: WheelEvent): void => {
      const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : 0;
      if (delta === 0) return;
      const max = track.scrollWidth - track.clientWidth;
      if ((delta < 0 && track.scrollLeft <= 0) || (delta > 0 && track.scrollLeft >= max)) return;
      event.preventDefault();
      track.scrollLeft += delta;
    };
    track.addEventListener('wheel', onWheel, { passive: false });
    return () => track.removeEventListener('wheel', onWheel);
  }, []);

  const step = (offset: number): void => {
    if (moments.length === 0) return;
    const from = selectedIndex < 0 ? (offset > 0 ? -1 : moments.length) : selectedIndex;
    const next = moments[Math.min(moments.length - 1, Math.max(0, from + offset))];
    if (next !== undefined) onSelect(next.key);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.target !== event.currentTarget) return;
    const offset =
      event.key === 'ArrowLeft'
        ? -1
        : event.key === 'ArrowRight'
          ? 1
          : event.key === 'Home'
            ? -moments.length
            : event.key === 'End'
              ? moments.length
              : 0;
    if (offset === 0) return;
    event.preventDefault();
    step(offset);
  };
  // Dragging the track scrolls it; a drag never selects the tick it ends on.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || trackRef.current === null) return;
    drag.current = { x: event.clientX, left: trackRef.current.scrollLeft, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const state = drag.current;
    const track = trackRef.current;
    if (state === undefined || track === null) return;
    const dx = event.clientX - state.x;
    if (!state.moved && Math.abs(dx) < 5) return;
    if (!state.moved) track.setPointerCapture(event.pointerId);
    state.moved = true;
    track.scrollLeft = state.left - dx;
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>): void => {
    if (drag.current?.moved === true) {
      const stop = (click: MouseEvent): void => {
        click.stopPropagation();
        click.preventDefault();
      };
      globalThis.addEventListener('click', stop, { capture: true, once: true });
      globalThis.setTimeout(() => globalThis.removeEventListener('click', stop, true), 0);
      trackRef.current?.releasePointerCapture(event.pointerId);
    }
    drag.current = undefined;
  };

  // Consecutive moments of one group share a band.
  const bands: { key: string; label: string; from: number; span: number }[] = [];
  moments.forEach((moment, index) => {
    const last = bands.at(-1);
    if (moment.group === undefined) return;
    if (last !== undefined && last.key === moment.group.key && last.from + last.span === index)
      last.span += 1;
    else bands.push({ key: moment.group.key, label: moment.group.label, from: index, span: 1 });
  });
  if (moments.length === 0) return null;
  return (
    <div className="moment-rail">
      <div
        className="moment-rail-frame"
        data-scroll-end={edges.end ? '' : undefined}
        data-scroll-start={edges.start ? '' : undefined}
      >
        <div
          // One stepper over the moments: the selected moment is its value, told in caption wording.
          aria-label="Moment"
          aria-valuemax={moments.length}
          aria-valuemin={0}
          aria-valuenow={selectedIndex + 1}
          aria-valuetext={current === undefined ? 'Now' : current.caption}
          className="moment-rail-track"
          onKeyDown={onKeyDown}
          onPointerCancel={endDrag}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onScroll={measure}
          ref={trackRef}
          role="slider"
          tabIndex={0}
        >
          <div
            className="moment-rail-ticks"
            style={{ gridTemplateColumns: `repeat(${moments.length}, minmax(max-content, 1fr))` }}
          >
            {moments.map((moment, index) => {
              const [first, ...rest] = moment.controls;
              const isSelected = moment.key === selected;
              return (
                <div
                  className="moment-rail-tick"
                  data-decided={first === undefined ? undefined : ''}
                  data-kind={moment.kind}
                  data-moment={moment.key}
                  data-selected={isSelected ? '' : undefined}
                  key={moment.key}
                  style={{ gridColumn: index + 1 }}
                >
                  <button
                    aria-label={moment.caption}
                    aria-pressed={isSelected}
                    className="moment-rail-face"
                    onClick={() => onSelect(moment.key)}
                    tabIndex={-1}
                    type="button"
                  >
                    <MomentTickFace biomeKey={room.address.biomeKey} moment={moment} />
                  </button>
                  <span aria-hidden="true" className="moment-rail-node" />
                  {first === undefined ? null : (
                    <div
                      aria-label={moment.caption}
                      className="moment-rail-chips"
                      // A chip edits its own value and also selects its moment.
                      onClickCapture={() => {
                        if (!isSelected) onSelect(moment.key);
                      }}
                      role="group"
                    >
                      <CopiedControlsScope suffix="--rail">
                        <MomentControlView
                          control={first}
                          interactions={interactions}
                          presentation="chip"
                          room={room}
                        />
                      </CopiedControlsScope>
                      {rest.length === 0 ? null : (
                        <Popover.Root>
                          <Popover.Trigger asChild>
                            <button
                              aria-label={`${rest.length} more`}
                              className="moment-rail-more"
                              type="button"
                            >
                              +{rest.length}
                            </button>
                          </Popover.Trigger>
                          <Popover.Portal>
                            <Popover.Content
                              align="center"
                              aria-label={moment.caption}
                              className="contextual-picker-popover moment-rail-popover"
                              collisionPadding={12}
                              sideOffset={6}
                            >
                              <CopiedControlsScope suffix="--rail-more">
                                <div className="moment-controls">
                                  <MomentControlList
                                    controls={moment.controls}
                                    interactions={interactions}
                                    presentation="mark"
                                    room={room}
                                  />
                                </div>
                              </CopiedControlsScope>
                            </Popover.Content>
                          </Popover.Portal>
                        </Popover.Root>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {bands.map((band) => (
              <span
                aria-hidden="true"
                className="moment-rail-band"
                key={`${band.key}:${band.from}`}
                style={{ gridColumn: `${band.from + 1} / span ${band.span}` }}
              >
                {band.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="moment-rail-caption-row">
        <p
          aria-live="polite"
          className="moment-rail-caption"
          data-selected={current === undefined ? undefined : ''}
        >
          {current === undefined ? 'Now' : current.caption}
        </p>
        {announcement}
      </div>
    </div>
  );
}
