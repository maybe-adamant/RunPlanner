import type { RoomFeatureObjectsDeclaration } from '@run-planner/engine/catalog-schema';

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
