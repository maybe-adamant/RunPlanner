import {
  useContext,
  type KeyboardEvent,
  type LiHTMLAttributes,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { RowHeldContext } from './rowFlowContext';
import { TimelineMapStageContext, TimelineMomentContext } from './timelineMapStage';

/**
 * Input to a held row: a control other than the open picker's own does nothing, so the pick in
 * progress stays where it is. The picker's list, in its own layer, is outside the row.
 */
function holdInput(event: SyntheticEvent<HTMLLIElement>): void {
  const row = event.currentTarget;
  const target = event.target instanceof Node ? event.target : null;
  if (target === null || !row.contains(target)) return;
  const element = target instanceof Element ? target : target.parentElement;
  const picker = element?.closest('[data-picker-open]');
  if (picker !== null && picker !== undefined && row.contains(picker)) return;
  event.preventDefault();
  event.stopPropagation();
}

/** Keys that move focus or close the picker still do. */
function holdKey(event: KeyboardEvent<HTMLLIElement>): void {
  if (event.key !== 'Tab' && event.key !== 'Escape') holdInput(event);
}

const heldHandlers = {
  onClickCapture: holdInput,
  onPointerDownCapture: holdInput,
  onMouseDownCapture: holdInput,
  onKeyDownCapture: holdKey,
};

export type TimelineRowKind = 'action' | 'boundary' | 'continuation' | 'effect' | 'insertion';

/**
 * One Room Timeline row: handle, one sentence (its label, then its decisions),
 * money and the trash. A placement control stands in the money zone of a row
 * outside the order. Every cell stays mounted so the money
 * and trash columns align down the Timeline. A notice tells what the game did. A row
 * with a cause hangs under its cause's row.
 */
export function TimelineRow({
  kind,
  className,
  handle,
  label,
  editors,
  money,
  placement,
  removal,
  notice = false,
  gap,
  hooked = false,
  marker,
  compact = false,
  ...item
}: Omit<LiHTMLAttributes<HTMLLIElement>, 'children'> & {
  readonly kind: TimelineRowKind;
  readonly handle?: ReactNode;
  readonly label?: ReactNode;
  readonly editors?: ReactNode;
  /** Price and chance to afford, or gold gained. */
  readonly money?: ReactNode;
  readonly placement?: ReactNode;
  readonly removal?: ReactNode;
  readonly notice?: boolean;
  /** The control of the gap above this row, drawn on the spine. */
  readonly gap?: ReactNode;
  /** A room event's icon, drawn where an action has its handle. */
  readonly marker?: ReactNode;
  /** The row follows from the row above it, so it hangs under that row. */
  readonly hooked?: boolean;
  /** Shown beside the map instead: one compact line, its label then its decisions. */
  readonly compact?: boolean;
}) {
  const classes = ['timeline-row', notice ? 'timeline-row-notice' : undefined, className];
  const mapStage = useContext(TimelineMapStageContext);
  const moment = useContext(TimelineMomentContext);
  const held = useContext(RowHeldContext);
  if (compact)
    return (
      <span aria-label={item['aria-label']} className="moment-controls-row" role="group">
        {label}
        {editors}
        {placement}
      </span>
    );
  return (
    <li
      {...item}
      className={classes.filter((name) => name !== undefined).join(' ')}
      {...(mapStage === undefined ? {} : { 'data-map-stage': mapStage })}
      {...(moment === undefined ? {} : { 'data-timeline-moment': moment })}
      data-timeline-row-kind={kind}
      {...(hooked ? { 'data-timeline-hook': '' } : {})}
      {...(held ? heldHandlers : {})}
    >
      <RowHeldContext.Provider value={false}>
        {gap}
        {marker === undefined ? null : <span className="timeline-event-node">{marker}</span>}
        <span className="timeline-cell-handle" data-timeline-cell="handle">
          {handle}
        </span>
        <div className="timeline-cell-sentence" data-timeline-cell="sentence">
          <div className="timeline-cell-label" data-timeline-cell="label">
            {label}
          </div>
          <div className="timeline-cell-editors" data-timeline-cell="editors">
            {editors}
          </div>
        </div>
        <div className="timeline-cell-money" data-timeline-cell="money">
          {money}
          {placement}
        </div>
        <div className="timeline-cell-actions" data-timeline-cell="actions">
          {removal}
        </div>
      </RowHeldContext.Provider>
    </li>
  );
}
