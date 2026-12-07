import type {
  WorkspaceLiveObjectKind,
  WorkspaceLiveVerb,
} from '@planner/projections/structured-workspace';
import type { ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { npcPortrait } from '@planner/ui/artwork/npcs/npcArtwork';
import { offerIcon, rewardIcon, type RewardLook } from '@planner/ui/artwork/rewardIcon';
import {
  challengeSwitchIcon,
  erisIcon,
  roomActionIcon,
  roomFountainIcon,
  roomObjectIcon,
  wellItemIcon,
  type ArtRoom,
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
  artRoom: ArtRoom,
  look: RewardLook = 'symbol',
): ArtworkSource | undefined {
  const result = verbResultIcon(face, look);
  if (result !== undefined) return result;
  if (face.reference === undefined) return undefined;
  // A made pickup whose reward is not known yet is unknown, never its source's picture.
  return (
    roomActionIcon(face.reference, artRoom, face.sourceFamily, face.challengeSwitchKind) ??
    (face.sourceFamily === undefined ? undefined : unknownArtwork)
  );
}

/**
 * What a verb takes, buys, sells or talks to, shown after its word: its reward, its trait or the
 * NPC's portrait. A verb on an object alone shows nothing more, the object naming its list.
 */
export function verbResultIcon(face: Face, look: RewardLook = 'symbol'): ArtworkSource | undefined {
  if (face.reward !== undefined)
    return face.reward.itemKey === undefined
      ? offerIcon(face.reward.offer, look)
      : wellItemIcon(face.reward.itemKey);
  return (
    npcPortrait(face.npcKey) ?? (face.traitKey === undefined ? undefined : traitIcon(face.traitKey))
  );
}

/** A live thing's icon, on its chip or its map spot: a pickup's own, or its object's. */
export function liveThingIcon(
  item: Face & { readonly object?: WorkspaceLiveObjectKind | undefined },
  artRoom: ArtRoom,
  look: RewardLook = 'symbol',
): ArtworkSource | undefined {
  switch (item.object) {
    case undefined:
      return faceIcon(item, artRoom, look);
    case 'worldShop':
      return rewardIcon('Shop');
    case 'contractPedestal':
      // Its map mark carries the item standing on it; its live chip is the pedestal itself.
      return item.reward === undefined
        ? traitIcon('InfernalContractBoon')
        : faceIcon(item, artRoom, look);
    case 'hermesShrine':
    case 'stygianWell':
    case 'purgingPool':
    case 'keepsakeRack':
    case 'lockedDoors':
      return roomObjectIcon(item.object);
    case 'fountain':
      return roomFountainIcon(artRoom);
    case 'eris':
      return erisIcon;
    case 'challengeSwitch':
      return item.challengeSwitchKind === undefined
        ? undefined
        : challengeSwitchIcon(item.challengeSwitchKind);
    case 'doorRerolls':
      // Each door its presses act on stands for it.
      return undefined;
    case 'fieldsCage':
      return roomObjectIcon('doorLock');
    case 'rewardWheel':
      return roomObjectIcon('rewardWheel');
    case 'encounterContact':
    case 'gorgon':
      return faceIcon(item, artRoom, look);
  }
}
