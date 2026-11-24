import type { ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { OnionArtworkIcon } from '@planner/ui/controls/OnionMark';
import { doorChipOnion, type DoorChip } from './doorSummary';

/**
 * A door preview's icons, the game's Onion on the reward the Vow of Forfeit
 * would take: a door into a Fields room marks its cage, any other door its
 * preview's last icon, once per door as the game draws it.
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
    : chip.cages === true && chip.onionCage !== undefined && chip.onionCage < icons.length
      ? chip.onionCage
      : icons.length - 1;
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
