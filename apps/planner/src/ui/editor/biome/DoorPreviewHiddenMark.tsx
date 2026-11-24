import type { DoorPreview } from '@run-planner/engine/simulation';

import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { chaosArtwork } from '@planner/ui/artwork/chaos/chaosArtwork';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { doorPreviewHidden } from './doorPreview';

/** The small mark on a preview the game hides: the Enshrouded curse, or a struck-out eye. */
export function DoorPreviewHiddenMark({ preview }: { readonly preview: DoorPreview | undefined }) {
  const hidden = doorPreviewHidden(preview);
  if (hidden === undefined) return null;
  return hidden === 'enshrouded' ? (
    <span className="door-preview-hidden" data-enshrouded {...hintProps('Hidden by Enshrouded')}>
      <ArtworkIcon
        className="door-preview-hidden-icon"
        source={chaosArtwork.ChaosHiddenRoomRewardCurse ?? undefined}
      />
    </span>
  ) : (
    <span className="door-preview-hidden" data-hidden-in-game {...hintProps('Hidden in game')}>
      <ActionIcon name="hidden" />
    </span>
  );
}
