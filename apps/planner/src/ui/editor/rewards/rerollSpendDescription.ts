import type { WorkspaceRerollSpend } from '@planner/projections/structured-workspace';

/** A reroll's spend said in words, where a host reads it in place of its figures. */
export function rerollSpendDescription(spend: WorkspaceRerollSpend): string {
  const cost = `costs ${spend.cost}`;
  return spend.held === undefined ? cost : `${cost}, ${spend.held} left`;
}
