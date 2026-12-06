import type { WorkspaceRerollSpend } from '@planner/projections/structured-workspace';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';

/**
 * A reroll whose cost rises with each use, as the game shows it: the die, the rerolls held and
 * the cost. Its host says it in words, through `rerollSpendDescription`.
 */
export function RerollSpend({ spend }: { readonly spend: WorkspaceRerollSpend }) {
  return (
    <span aria-hidden="true" className="reroll-spend">
      <img alt="" src={rerollDieArtwork} />
      {spend.held === undefined ? null : <span>{`· ${spend.held}`}</span>}
      <span>{`(−${spend.cost})`}</span>
    </span>
  );
}
