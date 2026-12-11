import iconAnomalyAsphodel from './assets/AnomalyAsphodel.webp';
import iconAnomalyMystery from './assets/AnomalyMystery.webp';
import iconChaosGate from './assets/ChaosGate.webp';
import iconEphyraDoor from './assets/EphyraDoor.webp';
import iconEphyraSubRoomDoor from './assets/EphyraSubRoomDoor.webp';
import iconErebusDoor from './assets/ErebusDoor.webp';
import iconFieldsDoor from './assets/FieldsDoor.webp';
import iconOceanusDoor from './assets/OceanusDoor.webp';
import iconOlympusIndoorDoor from './assets/OlympusIndoorDoor.webp';
import iconShipsDoor from './assets/ShipsDoor.webp';
import iconTartarusDoor from './assets/TartarusDoor.webp';
import iconTyphonDoor from './assets/TyphonDoor.webp';
import iconZagContract from './assets/ZagContract.webp';

/** Exit door icons by catalog exit type key; `null` marks a key with no icon yet. */
export const doorArtwork: Readonly<Record<string, string | null>> = {
  ErebusExitDoor: iconErebusDoor,
  ErebusExitDoor_FBoss: iconErebusDoor,
  PostBossDoor: iconErebusDoor,
  OceanusExitDoor: iconOceanusDoor,
  OlympusOutdoorExitDoor: null,
  OlympusIndoorExitDoor: iconOlympusIndoorDoor,
  TyphonExitDoor: iconTyphonDoor,
  FortressMainDoor: null,
  FieldsExitDoor: iconFieldsDoor,
  FieldsBossExitDoor: iconFieldsDoor,
  H_PostBossDoor: iconFieldsDoor,
  ShipsExitDoor: iconShipsDoor,
  ShipsPostBossDoor: iconShipsDoor,
  CWTartarusExitDoor: iconTartarusDoor,
  ChronosBossDoor: iconTartarusDoor,
  ChronosBossExitDoor: iconTartarusDoor,
  N_OpeningDoor: null,
  EphyraExitDoor: iconEphyraDoor,
  EphyraExitDoorReturn: null,
  EphyraExitDoorReturnNE: null,
  EphyraExitBossDoor: null,
  N_SubRoomDoor: iconEphyraSubRoomDoor,
  N_SubRoomDoorReturn: null,
  AnomalyAutoExitDoor: null,
  ZagContract: iconZagContract,
  ChaosExitDoor: iconChaosGate,
  SecretExitDoor: null,
};

/** Icons that can stand for an Anomaly: the run history's mystery biome, or an Asphodel crop. */
const anomalyArtwork = {
  mystery: iconAnomalyMystery,
  asphodel: iconAnomalyAsphodel,
} as const;

/** The icon of turning a door into an Anomaly. */
export const anomalyIcon: string = anomalyArtwork.mystery;

/**
 * How a door chip draws its door, by catalog exit type key: an upright archway,
 * a portal sitting on the floor, the Fields tree, or a special door's own art.
 * A type it does not list draws no door.
 */
export type DoorKind = 'upright' | 'sitting' | 'fields' | 'chaos' | 'contract' | 'anomaly';

const doorKinds: Readonly<Record<string, DoorKind>> = {
  ErebusExitDoor: 'upright',
  ErebusExitDoor_FBoss: 'upright',
  PostBossDoor: 'upright',
  CWTartarusExitDoor: 'upright',
  ChronosBossDoor: 'upright',
  ChronosBossExitDoor: 'upright',
  OlympusIndoorExitDoor: 'upright',
  ShipsExitDoor: 'upright',
  ShipsPostBossDoor: 'upright',
  TyphonExitDoor: 'upright',
  FortressMainDoor: 'upright',
  N_OpeningDoor: 'upright',
  EphyraExitDoor: 'upright',
  EphyraExitDoorReturn: 'upright',
  EphyraExitDoorReturnNE: 'upright',
  EphyraExitBossDoor: 'upright',
  N_SubRoomDoor: 'upright',
  N_SubRoomDoorReturn: 'upright',
  OceanusExitDoor: 'sitting',
  OlympusOutdoorExitDoor: 'sitting',
  FieldsExitDoor: 'fields',
  FieldsBossExitDoor: 'fields',
  H_PostBossDoor: 'fields',
  ChaosExitDoor: 'chaos',
  SecretExitDoor: 'chaos',
  ZagContract: 'contract',
  AnomalyAutoExitDoor: 'anomaly',
};

/** A door's kind by its catalog exit type; none for a type drawn without a door. */
export function doorKind(exitType: string | undefined): DoorKind | undefined {
  return exitType === undefined ? undefined : doorKinds[exitType];
}
