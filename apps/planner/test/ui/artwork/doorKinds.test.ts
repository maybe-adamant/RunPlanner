import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { doorKind } from '@planner/ui/artwork/doors/doorArtwork';

describe('door chip kinds', () => {
  it('draws each catalog door type as its kind; a Boss chain door looks like its biome’s door', () => {
    expect(
      Object.fromEntries(
        catalog.exitTypes.values.map((exitType) => [exitType.key, doorKind(exitType.key) ?? null]),
      ),
    ).toEqual({
      ErebusExitDoor: 'upright',
      ErebusExitDoor_FBoss: 'upright',
      PostBossDoor: 'upright',
      OceanusExitDoor: 'sitting',
      OlympusOutdoorExitDoor: 'sitting',
      OlympusIndoorExitDoor: 'upright',
      TyphonExitDoor: 'upright',
      FortressMainDoor: 'upright',
      FieldsExitDoor: 'fields',
      FieldsBossExitDoor: 'fields',
      H_PostBossDoor: 'fields',
      ShipsExitDoor: 'upright',
      ShipsPostBossDoor: 'upright',
      CWTartarusExitDoor: 'upright',
      ChronosBossDoor: 'upright',
      ChronosBossExitDoor: 'upright',
      N_OpeningDoor: 'upright',
      EphyraExitDoor: 'upright',
      EphyraExitDoorReturn: 'upright',
      EphyraExitDoorReturnNE: 'upright',
      EphyraExitBossDoor: 'upright',
      N_SubRoomDoor: 'upright',
      N_SubRoomDoorReturn: 'upright',
      AnomalyAutoExitDoor: 'anomaly',
      ZagContract: 'contract',
      ChaosExitDoor: 'chaos',
      SecretExitDoor: 'chaos',
    });
  });
});
