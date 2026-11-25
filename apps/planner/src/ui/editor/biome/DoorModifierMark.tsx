import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { chaosArtwork } from '@planner/ui/artwork/chaos/chaosArtwork';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { lockIcon } from '@planner/ui/controls/lockIcon';
import { doorModifierName, doorModifiers, type DoorChip, type DoorModifier } from './doorSummary';

function modifierIcon(modifier: DoorModifier) {
  switch (modifier) {
    case 'hiddenInGame':
      return <ActionIcon name="hidden" />;
    case 'locked':
      return <img alt="" className="door-modifier-icon" draggable={false} src={lockIcon} />;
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

/** One modifier in the shared shell; `named` where nothing around it names it. */
export function DoorModifierBadge({
  modifier,
  named = false,
}: {
  readonly modifier: DoorModifier;
  readonly named?: boolean;
}) {
  return (
    <span
      {...(named
        ? { 'aria-label': doorModifierName[modifier], role: 'img' }
        : { 'aria-hidden': true })}
      className="door-modifier"
      data-modifier={modifier}
    >
      {modifierIcon(modifier)}
    </span>
  );
}

/**
 * The one mark on a door's top right corner: its first modifier. The door's
 * own name lists every modifier it has.
 */
export function DoorModifierMark({ chip }: { readonly chip: DoorChip }) {
  const shown = doorModifiers(chip)[0];
  return shown === undefined ? null : <DoorModifierBadge modifier={shown} />;
}
