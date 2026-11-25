import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { chaosArtwork } from '@planner/ui/artwork/chaos/chaosArtwork';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { roomObjectIcon } from '@planner/ui/artwork/roomArtwork';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { doorModifierName, doorModifiers, type DoorChip, type DoorModifier } from './doorSummary';

function modifierIcon(modifier: DoorModifier) {
  switch (modifier) {
    case 'hiddenInGame':
      return <ActionIcon name="hidden" />;
    case 'locked':
      return <img alt="Locked" className="door-modifier-icon" src={roomObjectIcon('doorLock')} />;
    case 'enshrouded':
      return (
        <ArtworkIcon
          className="door-modifier-icon"
          source={chaosArtwork.ChaosHiddenRoomRewardCurse ?? undefined}
        />
      );
    case 'rerolled':
      return <img alt="" className="door-modifier-icon" draggable={false} src={rerollDieArtwork} />;
  }
}

/**
 * The one mark on a door's top right corner: its first modifier. A hidden
 * preview's mark names on hover every modifier the door has.
 */
export function DoorModifierMark({ chip }: { readonly chip: DoorChip }) {
  const modifiers = doorModifiers(chip);
  const shown = modifiers[0];
  if (shown === undefined) return null;
  const hidden = modifiers.some(
    (modifier) => modifier === 'hiddenInGame' || modifier === 'enshrouded',
  );
  return (
    <span
      className="door-modifier"
      data-modifier={shown}
      {...hintProps(
        hidden ? modifiers.map((modifier) => doorModifierName[modifier]).join(' · ') : undefined,
      )}
    >
      {modifierIcon(shown)}
    </span>
  );
}
