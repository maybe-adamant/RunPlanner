import type { WorkspaceRoomActionRow } from '@planner/projections/structured-workspace';
import { useFindingAnchor } from '@planner/ui/feedback/useFindingTarget';

/** Where navigation lands for a finding on the pickup a row takes, when no row control edits it. */
export function RoomActionEntryAnchor({ row }: { readonly row: WorkspaceRoomActionRow }) {
  const findingAnchor = useFindingAnchor();
  const control = row.rewardPayload?.control;
  if (control?.owner.kind !== 'acquisitionEntry' || control.offerEditVisibility !== 'hidden')
    return null;
  return (
    <div
      className="acquisition-entry-anchor"
      {...findingAnchor(control.owner.address)}
      tabIndex={-1}
    />
  );
}
