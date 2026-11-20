import type { WorkspaceRoomActionRow } from '@planner/projections/structured-workspace';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { useAppDispatch } from '@planner/state/store';
import { actionRowElement, focusActionRow } from './placedRow';

/**
 * The link from a created pickup's row to the row that made it: in the same room it focuses
 * that row, which selects its moment; elsewhere it navigates to it.
 */
export function MadeByLink({
  madeBy,
}: {
  readonly madeBy: NonNullable<WorkspaceRoomActionRow['madeBy']>;
}) {
  const dispatch = useAppDispatch();
  return (
    <button
      className="timeline-made-by"
      onClick={(event) => {
        const row =
          madeBy.rowKey === undefined ? null : actionRowElement(event.currentTarget, madeBy.rowKey);
        if (row !== null) focusActionRow(row);
        else dispatch(semanticOwnerFocused(madeBy.owner));
      }}
      type="button"
    >
      Made by {madeBy.label}
    </button>
  );
}
