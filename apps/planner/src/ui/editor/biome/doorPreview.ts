import type { DoorPreview } from '@run-planner/engine/simulation';

import type { ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { clockworkCountdownArtwork } from '@planner/ui/artwork/clockwork/clockworkCountdownArtwork';
import { doorArrowArtwork } from '@planner/ui/artwork/door-arrows/doorArrowArtwork';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';

/** What a door's preview draws: art, or its destination room standing in. */
export type DoorPreviewArt =
  | { readonly kind: 'art'; readonly icons: readonly (ArtworkSource | undefined)[] }
  | { readonly kind: 'room' };

export const roomStandIn: DoorPreviewArt = { kind: 'room' };

/**
 * A door's preview as art. `rewards` are the door's reward icons, drawn for a
 * rewards preview; a reward its room forces stands in for them, and a door
 * whose rewards are not set yet shows its room.
 */
export function doorPreviewArt(
  preview: DoorPreview,
  rewards: readonly (ArtworkSource | undefined)[],
): DoorPreviewArt {
  switch (preview.kind) {
    case 'rewards':
      if (preview.forcedRewardType !== undefined)
        return { kind: 'art', icons: [rewardIcon(preview.forcedRewardType)] };
      return rewards.length === 0 ? roomStandIn : { kind: 'art', icons: rewards };
    case 'story':
      return { kind: 'art', icons: [rewardIcon('Story')] };
    case 'countdown':
      return {
        kind: 'art',
        icons: [clockworkCountdownArtwork[String(preview.remaining)] ?? undefined],
      };
    case 'arrow':
      return { kind: 'art', icons: [doorArrowArtwork[preview.direction]] };
    case 'standIn':
      return roomStandIn;
  }
}

/** Why the game would not show this preview, where it differs from what the game draws. */
export function doorPreviewHidden(
  preview: DoorPreview | undefined,
): 'enshrouded' | 'hiddenInGame' | undefined {
  if (preview === undefined) return undefined;
  if ('enshrouded' in preview && preview.enshrouded === true) return 'enshrouded';
  // A stand-in is hidden by definition: the game draws nothing there.
  return preview.hiddenInGame && preview.kind !== 'standIn' ? 'hiddenInGame' : undefined;
}
