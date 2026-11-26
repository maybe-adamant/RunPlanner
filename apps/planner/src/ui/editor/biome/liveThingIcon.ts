import type {
  WorkspaceLiveObjectKind,
  WorkspaceLiveVerb,
} from '@planner/projections/structured-workspace';
import type { ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { foughtEncounterIcon } from '@planner/ui/artwork/encounterArtwork';
import { npcPortrait } from '@planner/ui/artwork/npcs/npcArtwork';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { offerIcon, rewardIcon, type RewardLook } from '@planner/ui/artwork/rewardIcon';
import {
  challengeSwitchIcon,
  erisIcon,
  fountainIcon,
  roomActionIcon,
  roomObjectIcon,
  wellItemIcon,
} from '@planner/ui/artwork/roomArtwork';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { unknownArtwork } from '@planner/ui/artwork/unknownArtwork';

type Face = Omit<WorkspaceLiveVerb, 'key' | 'label' | 'action'>;

/**
 * What a pickup or verb shows: its reward, the NPC's portrait, its trait, its object, or `?`
 * for a made pickup whose reward is not known yet.
 */
export function faceIcon(
  face: Face,
  biomeKey: string,
  look: RewardLook = 'symbol',
): ArtworkSource | undefined {
  if (face.reward !== undefined)
    return face.reward.itemKey === undefined
      ? offerIcon(face.reward.offer, look)
      : wellItemIcon(face.reward.itemKey);
  const portrait = npcPortrait(face.npcKey);
  if (portrait !== undefined) return portrait;
  if (face.traitKey !== undefined) return traitIcon(face.traitKey);
  const encounter = foughtEncounterIcon(face.encounterKey);
  if (encounter !== undefined) return encounter;
  // A door, cage or wheel offer reroll uses the reroll die.
  if (face.reference?.kind === 'reroll') return rerollDieArtwork;
  if (face.reference === undefined) return undefined;
  // A made pickup whose reward is not known yet is unknown, never its source's picture.
  return (
    roomActionIcon(face.reference, biomeKey, face.sourceFamily, face.challengeSwitchKind) ??
    (face.sourceFamily === undefined ? undefined : unknownArtwork)
  );
}

/** A live thing's icon, on its chip or its map spot: a pickup's own, or its object's. */
export function liveThingIcon(
  item: Face & { readonly object?: WorkspaceLiveObjectKind | undefined },
  biomeKey: string,
  look: RewardLook = 'symbol',
): ArtworkSource | undefined {
  switch (item.object) {
    case undefined:
      return faceIcon(item, biomeKey, look);
    case 'worldShop':
      return rewardIcon('Shop');
    case 'contractPedestal':
      // Its map mark carries the item standing on it; its live chip is the pedestal itself.
      return item.reward === undefined
        ? traitIcon('InfernalContractBoon')
        : faceIcon(item, biomeKey, look);
    case 'hermesShrine':
    case 'stygianWell':
    case 'purgingPool':
    case 'keepsakeRack':
    case 'lockedDoors':
      return roomObjectIcon(item.object);
    case 'fountain':
      return fountainIcon(biomeKey);
    case 'eris':
      return erisIcon;
    case 'challengeSwitch':
      return item.challengeSwitchKind === undefined
        ? undefined
        : challengeSwitchIcon(item.challengeSwitchKind);
    case 'doorRerolls':
      return rerollDieArtwork;
    case 'fieldsCage':
      return roomObjectIcon('doorLock');
    case 'rewardWheel':
      return roomObjectIcon('rewardWheel');
    case 'encounterContact':
    case 'gorgon':
      return faceIcon(item, biomeKey, look);
  }
}
