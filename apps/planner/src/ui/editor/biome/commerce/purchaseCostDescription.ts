import type { WorkspacePurchaseCost } from '@planner/projections/structured-workspace';

/** A price and its chance said as one, where a host reads them in place of their figures. */
export function purchaseCostDescription(cost: WorkspacePurchaseCost): string {
  return cost.affordability === undefined
    ? `${cost.price.label} gold`
    : `${cost.price.label} gold, ${cost.affordability.label} chance to afford`;
}
