import type { ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { OnionArtworkIcon } from '@planner/ui/controls/OnionMark';
import { doorChipOnion, type DoorChip } from './doorSummary';

/**
 * A door preview's icons, the game's Onion on the reward the Vow of Forfeit
 * would take, once per door as the game draws it. A preview drawing one icon
 * in place of the door's rewards, such as a wheel offer, carries it there.
 */
export function DoorPreviewIcons({
  chip,
  className,
  icons,
}: {
  readonly chip: DoorChip;
  readonly className: string;
  readonly icons: readonly (ArtworkSource | undefined)[];
}) {
  const onionAt = !doorChipOnion(chip)
    ? -1
    : // The preview draws the door's own rewards, or one icon standing in for them.
      icons === chip.rewards
      ? (chip.onionReward ?? -1)
      : icons.length === 1
        ? 0
        : -1;
  return (
    <>
      {icons.map((icon, index) => (
        <OnionArtworkIcon
          className={className}
          key={index}
          onion={index === onionAt}
          source={icon}
        />
      ))}
    </>
  );
}
