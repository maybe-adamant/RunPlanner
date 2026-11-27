import type {
  GuideIconCatalog,
  RoomFeatureObjectsDeclaration,
  RoomObjectDeclaration,
} from '@run-planner/engine/catalog-schema';

export const roomFeatureObjects = {
  // ObstacleData.lua:3267 WellShop; StoreLogic.lua:1024 keys its rerolls by the screen's name.
  stygianWell: { objectName: 'WellShop', screenName: 'WellShop' },
  // ObstacleDataN.lua:541 SurfaceShop.
  hermesShrine: { objectName: 'SurfaceShop' },
  // ObstacleData.lua:3312 SellTraitShop, which opens the SellTraits screen.
  purgingPool: { objectName: 'SellTraitShop', screenName: 'SellTraits' },
  // ObstacleData*.lua: HealthFountain and each obstacle with InheritFrom HealthFountain.
  healthFountainObjectNames: [
    'HealthFountain',
    'HealthFountainDream01',
    'HealthFountainDream02',
    'HealthFountainDream03',
    'HealthFountainF',
    'HealthFountainH',
    'HealthFountainG',
    'HealthFountainN',
    'HealthFountainO',
    'HealthFountainP',
  ],
} as const satisfies RoomFeatureObjectsDeclaration;

// The objects a player uses, by their in-game names.
export const roomObjects = [
  { key: 'fountain', label: 'Fountain' },
  { key: 'keepsakeRack', label: 'Keepsake Rack' },
  { key: 'stygianWell', label: 'Stygian Well', shortLabel: 'Well' },
  { key: 'purgingPool', label: 'Pool of Purging', shortLabel: 'Pool' },
] as const satisfies readonly RoomObjectDeclaration[];

/**
 * The room guide's icon of each object: its Cauldron icon, badge included;
 * heights count pixels above 25% alpha. A Fountain shows none.
 */
export const roomObjectGuideIcons = {
  fountain: null,
  keepsakeRack: {
    texture: 'GUI\\Screens\\CriticalItemShop\\Icons\\cauldron_keepsakes',
    visibleHeight: 110,
  },
  stygianWell: {
    texture: 'GUI\\Screens\\CriticalItemShop\\Icons\\cauldron_well',
    visibleHeight: 109,
  },
  purgingPool: {
    texture: 'GUI\\Screens\\CriticalItemShop\\Icons\\cauldron_selltrait',
    visibleHeight: 109,
  },
} as const satisfies GuideIconCatalog['roomObjects'];
