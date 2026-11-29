import type { ReactNode } from 'react';

import type {
  WorkspaceInteractionCatalog,
  WorkspaceRoomActionRow,
  WorkspaceRoomLive,
} from '@planner/projections/structured-workspace';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { useAppDispatch } from '@planner/state/store';
import type { ArtRoom } from '@planner/ui/artwork/roomArtwork';
import { hintProps } from '@planner/ui/controls/hint';
import { actionRowElement, focusActionRow } from './placedRow';
import { useTimelineVerbApplied } from './timelineMapStage';
import { VerbPicker } from './VerbPicker';

/** What a created pickup's chip needs to reopen the decision that made it. */
export interface MadeBy {
  readonly madeBy: NonNullable<WorkspaceRoomActionRow['madeBy']>;
  readonly announce: (message: string) => void;
  readonly artRoom: ArtRoom;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The room's live product, absent where the walk does not reach it. */
  readonly live?: WorkspaceRoomLive | undefined;
}

/**
 * A created pickup's own chip, hinting the source that made it where one stands between it and
 * its creator's action: it reopens the creator's decision at the
 * step that made the pickup, or, where no step did or the creator is in another room, focuses the
 * creator's row.
 */
export function MadeByChip({
  announce,
  artRoom,
  children,
  className,
  interactions,
  label,
  live,
  madeBy,
}: MadeBy & {
  readonly children: ReactNode;
  readonly className: string;
  /** The pickup's own name. */
  readonly label: string;
}) {
  const dispatch = useAppDispatch();
  const rowKey = madeBy.rowKey;
  const edited = useTimelineVerbApplied({ kind: 'row', rowKey: rowKey ?? '' });
  const chip = (onClick?: (target: HTMLElement) => void) => (
    <button
      {...hintProps(
        madeBy.source === undefined ? undefined : `Made by ${madeBy.source}`,
        undefined,
        label,
      )}
      aria-label={label}
      className={`${className} timeline-made-by`}
      {...(onClick === undefined ? {} : { onClick: (event) => onClick(event.currentTarget) })}
      type="button"
    >
      {children}
    </button>
  );
  if (rowKey === undefined || live === undefined || madeBy.stage === undefined)
    return chip((target) => {
      const row = rowKey === undefined ? null : actionRowElement(target, rowKey);
      if (row !== null) focusActionRow(row);
      else dispatch(semanticOwnerFocused(madeBy.owner));
    });
  return (
    <VerbPicker
      announce={announce}
      applied={(applied) => `${madeBy.label}: ${applied}.`}
      artRoom={artRoom}
      interactions={interactions}
      label={madeBy.label}
      menu={live.menuAt({ kind: 'row', rowKey })}
      rowKey={rowKey}
      {...(edited === undefined ? {} : { onApplied: edited })}
      {...(madeBy.stage === 'result' ? { result: true as const } : {})}
    >
      {chip()}
    </VerbPicker>
  );
}
