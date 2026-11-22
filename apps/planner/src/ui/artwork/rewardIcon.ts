import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';

import type { ArtworkSource } from './ArtworkIcon';
import { rewardArtwork, rewardWorldArtwork } from './rewards/rewardArtwork';
import { wellArtwork } from './well/wellArtwork';

/**
 * How a reward is drawn: `symbol` wherever it is listed, `world` where it
 * stands in the room on the map, a god boon as its orb.
 */
export type RewardLook = 'symbol' | 'world';

const worldArtwork: ReadonlySet<string> = new Set(Object.values(rewardWorldArtwork));

/** Whether an icon is a reward's world look, which is its own backing on the map. */
export function isWorldArtwork(source: ArtworkSource | undefined): boolean {
  return typeof source === 'string' && worldArtwork.has(source);
}

/** A reward type's icon; undefined renders a blank slot. */
export function rewardIcon(rewardType: string, look: RewardLook = 'symbol'): string | undefined {
  return (
    (look === 'world' ? rewardWorldArtwork[rewardType] : undefined) ??
    rewardArtwork[rewardType] ??
    undefined
  );
}

/** A resolved offer shows its Boon's god, its Trial's two gods, or its reward type. */
export function offerIcon(
  offer: ResolvedRewardOffer,
  look: RewardLook = 'symbol',
): ArtworkSource | undefined {
  const payload = offer.payload;
  // A Mystery Box's god stays hidden until it is opened, so the box shows as itself.
  if (offer.rewardType === 'BlindBoxLoot') return rewardIcon(offer.rewardType);
  if (payload?.kind === 'BoonSource') return rewardIcon(payload.source, look);
  if (payload?.kind === 'DevotionPair')
    return [rewardIcon(payload.chosenSource), rewardIcon(payload.spurnedSource)];
  return rewardIcon(offer.rewardType, look);
}

/** A shop item shows its Well item icon, else the offer it sells. */
export function shopItemIcon(
  optionKey: string,
  offer: ResolvedRewardOffer,
  look: RewardLook = 'symbol',
): ArtworkSource | undefined {
  return wellArtwork[optionKey] ?? offerIcon(offer, look);
}
