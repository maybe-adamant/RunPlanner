import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';

import type { RewardPickerStep } from '@planner/projections/rewards/rewardPicker';
import type { WorkspaceRewardOfferResolver } from '@planner/projections/structured-workspace';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';

/** A picker row shows its reward type, or the Boon or Trial god the row picks. */
export function pickerRowIcon(
  offer: ResolvedRewardOffer,
  step: RewardPickerStep | undefined,
): string | undefined {
  const payload = offer.payload;
  if (payload === undefined || step === 'type') return rewardIcon(offer.rewardType);
  if (payload.kind === 'BoonSource') return rewardIcon(payload.source);
  return rewardIcon(step === 'secondGod' ? payload.gods[1] : payload.gods[0]);
}

/**
 * What picking a value at a reward picker's step does: commits the offer, or continues with a
 * Boon's god or a Trial's two gods in the order picked. `shopItem` resolves a Shop item at acquisition.
 */
export function rewardPickerNext(
  step: RewardPickerStep,
  value: ResolvedRewardOffer,
  shopItem?: Pick<WorkspaceRewardOfferResolver, 'resolvesAtAcquisition'>,
):
  | { readonly kind: 'commit'; readonly offer: ResolvedRewardOffer }
  | { readonly kind: 'advance'; readonly step: RewardPickerStep } {
  switch (step) {
    case 'type':
      if (shopItem?.resolvesAtAcquisition(value) === true)
        return { kind: 'commit', offer: Object.freeze({ rewardType: value.rewardType }) };
      if (value.payload === undefined) return { kind: 'commit', offer: value };
      return { kind: 'advance', step: value.payload.kind === 'BoonSource' ? 'source' : 'firstGod' };
    case 'source':
    case 'secondGod':
      return { kind: 'commit', offer: value };
    case 'firstGod':
      return { kind: 'advance', step: 'secondGod' };
  }
}
