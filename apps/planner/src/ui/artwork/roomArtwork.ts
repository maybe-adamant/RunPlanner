import type {
  AcquisitionEntrySourceFamily,
  RoomActionReference,
} from '@run-planner/engine/authored-project';
import type { ChallengeSwitchKind, ResourceFamily } from '@run-planner/engine/catalog-schema';

import { biomeArtwork } from './biomes/biomeArtwork';
import { doorArtwork } from './doors/doorArtwork';
import { elementArtwork } from './elements/elementArtwork';
import { fountainArtwork, roomFountainArtwork } from './fountains/fountainArtwork';
import { hubFountainArtwork } from './hub-fountains/hubFountainArtwork';
import { rewardIcon } from './rewardIcon';
import { traitIcon } from './traitArtwork';
import { roomObjectArtwork } from './room-objects/roomObjectArtwork';
import { npcArtwork } from './npcs/npcArtwork';
import { gatheringToolArtwork } from './tools/gatheringToolArtwork';
import { wellArtwork } from './well/wellArtwork';

export type RoomObjectKey =
  | 'stygianWell'
  | 'purgingPool'
  | 'hermesShrine'
  | 'keepsakeRack'
  | 'infernalTrove'
  | 'moonMonument'
  | 'unseenSigil'
  | 'lockedDoors'
  | 'doorLock'
  | 'rewardWheel';

/** An in-world room object's icon. */
export function roomObjectIcon(key: RoomObjectKey): string | undefined {
  return roomObjectArtwork[key] ?? undefined;
}

const challengeSwitchObjects: Readonly<Record<ChallengeSwitchKind, RoomObjectKey>> = Object.freeze({
  perfectClear: 'unseenSigil',
  time: 'infernalTrove',
  elite: 'moonMonument',
});

/** A challenge switch kind's in-world icon. */
export function challengeSwitchIcon(kind: ChallengeSwitchKind): string | undefined {
  return roomObjectIcon(challengeSwitchObjects[kind]);
}

/** A biome's fountain icon; Ephyra's rooms use its Hub fountain. Undefined without a fountain. */
export function fountainIcon(biomeKey: string): string | undefined {
  return fountainArtwork[biomeKey] ?? hubFountainArtwork[biomeKey] ?? undefined;
}

/** The room a thing's art stands in: its biome, and its game room where that has its own art. */
export interface ArtRoom {
  readonly biomeKey: string;
  readonly gameName: string;
}

/** A room's fountain icon: its own fountain where it places one, else its biome's. */
export function roomFountainIcon(artRoom: ArtRoom): string | undefined {
  return roomFountainArtwork[artRoom.gameName] ?? fountainIcon(artRoom.biomeKey);
}

/** Each biome's ordinary exit door. */
const biomeExitDoors: Readonly<Record<string, string>> = Object.freeze({
  F: 'ErebusExitDoor',
  G: 'OceanusExitDoor',
  H: 'FieldsExitDoor',
  I: 'CWTartarusExitDoor',
  N: 'EphyraExitDoor',
  O: 'ShipsExitDoor',
  P: 'OlympusIndoorExitDoor',
  Q: 'TyphonExitDoor',
});

/** A biome's ordinary exit door icon. */
export function exitDoorIcon(biomeKey: string): string | undefined {
  const door = biomeExitDoors[biomeKey];
  return door === undefined ? undefined : (doorArtwork[door] ?? undefined);
}

/** A Hub fountain's icon by its biome key. */
export function hubFountainIcon(biomeKey: string): string | undefined {
  return hubFountainArtwork[biomeKey] ?? undefined;
}

/** A gathering tool's icon by resource family. */
export function gatheringToolIcon(family: ResourceFamily): string | undefined {
  return gatheringToolArtwork[family] ?? undefined;
}

/** An element's icon. */
export function elementIcon(element: string | undefined): string | undefined {
  return element === undefined ? undefined : (elementArtwork[element] ?? undefined);
}

/** Eris's portrait; her keepsake, the Discordant Bell, stands only for the keepsake. */
export const erisIcon: string | undefined = npcArtwork.Eris ?? undefined;

/** The object or NPC a room action uses; undefined for actions without one. */
export function roomActionIcon(
  reference: RoomActionReference,
  artRoom: ArtRoom,
  sourceFamily?: AcquisitionEntrySourceFamily,
  challengeSwitchKind?: ChallengeSwitchKind,
): string | undefined {
  switch (reference.kind) {
    case 'interactShopOffer':
      return rewardIcon('Shop');
    case 'interactInfernalContractPedestal':
      return traitIcon('InfernalContractBoon');
    case 'interactAcquisitionEntry':
      // The World Shop's Travel Deal refill is bought like its offers.
      return sourceFamily?.kind === 'shopTravelDealRefill' ? rewardIcon('Shop') : undefined;
    case 'purchaseStygianWellOffer':
    case 'rerollStygianWell':
      return roomObjectIcon('stygianWell');
    case 'purchaseHermesShrineOffer':
    case 'rushHermesShrineOffer':
      return roomObjectIcon('hermesShrine');
    case 'sellPurgingPoolTrait':
    case 'rerollPurgingPool':
      return roomObjectIcon('purgingPool');
    case 'interactKeepsakeRack':
      return roomObjectIcon('keepsakeRack');
    case 'interactChallengeSwitch':
      return challengeSwitchKind === undefined
        ? undefined
        : challengeSwitchIcon(challengeSwitchKind);
    case 'useFountain':
      return roomFountainIcon(artRoom);
    case 'interactEris':
      return erisIcon;
    case 'chooseRewardWheel':
      return roomObjectIcon('rewardWheel');
    case 'unlockExit':
      return exitDoorIcon(artRoom.biomeKey);
    default:
      return undefined;
  }
}

/** The icon of what produces a family's pickups: its trait, or the NPC who gives them. */
export function sourceFamilyIcon(
  family: AcquisitionEntrySourceFamily | undefined,
  challengeSwitchKind?: ChallengeSwitchKind,
): string | undefined {
  switch (family?.kind) {
    case 'challengeSwitch':
      return challengeSwitchKind === undefined
        ? undefined
        : challengeSwitchIcon(challengeSwitchKind);
    case 'hermesShrineDelivery':
      return roomObjectIcon('hermesShrine');
    case 'trait':
      return traitIcon(family.traitKey);
    case 'seaStar':
      return traitIcon('DoubleRewardBoon');
    case 'artificer':
      return traitIcon('MetaToRunMetaUpgrade');
    case 'echo':
      return npcArtwork.Echo ?? undefined;
    case 'nemesisEvent':
      return npcArtwork.Nemesis ?? undefined;
    case 'erisGift':
      return erisIcon;
    case 'heraclesBounty':
      return npcArtwork.Heracles ?? undefined;
    default:
      return undefined;
  }
}

/** A biome's icon by catalog biome key. */
export function biomeIcon(biomeKey: string): string | undefined {
  return biomeArtwork[biomeKey] ?? undefined;
}

/** A Stygian Well item's own icon; an item without artwork shows the Well itself. */
export function wellItemIcon(itemKey: string): string | undefined {
  return wellArtwork[itemKey] ?? roomObjectIcon('stygianWell');
}
