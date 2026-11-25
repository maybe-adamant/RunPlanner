import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { chaosArtwork } from '@planner/ui/artwork/chaos/chaosArtwork';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { roomObjectIcon } from '@planner/ui/artwork/roomArtwork';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { doorModifierName, doorModifiers, type DoorChip, type DoorModifier } from './doorSummary';

function modifierIcon(modifier: DoorModifier) {
  switch (modifier) {
    case 'hiddenInGame':
      return <ActionIcon name="hidden" />;
    case 'locked':
      return (
        <img
          alt=""
          className="door-modifier-icon"
          draggable={false}
          src={roomObjectIcon('doorLock')}
        />
      );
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
 * The one mark on a door's top right corner: its first modifier. The door's
 * own name lists every modifier it has.
 */
export function DoorModifierMark({ chip }: { readonly chip: DoorChip }) {
  const shown = doorModifiers(chip)[0];
  if (shown === undefined) return null;
  return (
    <span aria-hidden="true" className="door-modifier" data-modifier={shown}>
      {modifierIcon(shown)}
    </span>
  );
}

/** Each of a door's modifiers side by side, each named, where there is room for them all. */
export function DoorModifierMarks({ modifiers }: { readonly modifiers: readonly DoorModifier[] }) {
  if (modifiers.length === 0) return null;
  return (
    <span className="door-modifiers">
      {modifiers.map((modifier) => (
        <span
          aria-label={doorModifierName[modifier]}
          className="door-modifier"
          data-modifier={modifier}
          key={modifier}
          role="img"
        >
          {modifierIcon(modifier)}
        </span>
      ))}
    </span>
  );
}
