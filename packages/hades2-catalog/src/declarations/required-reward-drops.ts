import type {
  GuideIconCatalog,
  RequiredRewardDropDeclaration,
} from '@run-planner/engine/catalog-schema';

/**
 * ConsumableData.lua boss drops and their HelpText display names. Each adds one
 * profile resource; only DreamPointsDrop ramps (`AddResourceIncreasePerBiomeCleared`,
 * applied per `CurrentRun.EnteredBiomes - 1` by InteractLogic.lua:1240).
 */
export const requiredRewardDrops = [
  drop('MixerFBossDrop', 'Cinder', 'MixerFBoss'),
  drop('MixerGBossDrop', 'Pearl', 'MixerGBoss'),
  drop('MixerHBossDrop', 'Tears', 'MixerHBoss'),
  drop('MixerIBossDrop', 'Zodiac Sand', 'MixerIBoss'),
  drop('MixerNBossDrop', 'Wool', 'MixerNBoss'),
  drop('MixerOBossDrop', 'Golden Apple', 'MixerOBoss'),
  drop('MixerPBossDrop', 'Feather', 'MixerPBoss'),
  drop('MixerQBossDrop', 'Void Lens', 'MixerQBoss'),
  drop('GemPointsBigDrop', 'Gemstones', 'GemPoints', 50),
  drop('DreamPointsDrop', 'Shiny Stars', 'DreamPoints', 1, 1),
] as const satisfies readonly RequiredRewardDropDeclaration[];

function drop(
  key: string,
  label: string,
  resourceKey: string,
  amount = 1,
  amountPerClearedBiome = 0,
): RequiredRewardDropDeclaration {
  return { key, label, resourceKey, amount, amountPerClearedBiome };
}

/** The room guide's icon of each drop: its resource art; the visible box and its padding in the frame count drawn pixels above 25% alpha. */
export const requiredRewardDropGuideIcons = {
  MixerFBossDrop: {
    texture: 'Items\\Resources\\Boss\\MixerFBoss',
    visibleHeight: 193,
    visibleWidth: 146,
    padLeft: 59,
    padRight: 68,
  },
  MixerGBossDrop: {
    texture: 'Items\\Resources\\Boss\\MixerGBoss',
    visibleHeight: 218,
    visibleWidth: 200,
    padLeft: 37,
    padRight: 36,
  },
  MixerHBossDrop: {
    texture: 'Items\\Resources\\Boss\\MixerHBoss',
    visibleHeight: 204,
    visibleWidth: 174,
    padLeft: 50,
    padRight: 49,
  },
  MixerIBossDrop: {
    texture: 'Items\\Resources\\Boss\\MixerIBoss',
    visibleHeight: 198,
    visibleWidth: 171,
    padLeft: 52,
    padRight: 50,
  },
  MixerNBossDrop: {
    texture: 'Items\\Resources\\Boss\\MixerNBoss',
    visibleHeight: 197,
    visibleWidth: 200,
    padLeft: 37,
    padRight: 36,
  },
  MixerOBossDrop: {
    texture: 'Items\\Resources\\Boss\\MixerOBoss',
    visibleHeight: 196,
    visibleWidth: 183,
    padLeft: 48,
    padRight: 42,
  },
  MixerPBossDrop: {
    texture: 'Items\\Resources\\Boss\\MixerPBoss',
    visibleHeight: 195,
    visibleWidth: 178,
    padLeft: 54,
    padRight: 41,
  },
  MixerQBossDrop: {
    texture: 'Items\\Resources\\Boss\\MixerQBoss',
    visibleHeight: 198,
    visibleWidth: 172,
    padLeft: 51,
    padRight: 50,
  },
  GemPointsBigDrop: {
    texture: 'Items\\Resources\\Other\\GemPoints',
    visibleHeight: 176,
    visibleWidth: 172,
    padLeft: 35,
    padRight: 49,
  },
  DreamPointsDrop: {
    texture: 'Items\\Resources\\Other\\DreamPoints\\DreamPoints0005',
    visibleHeight: 102,
    visibleWidth: 85,
    padLeft: 27,
    padRight: 25,
  },
} as const satisfies GuideIconCatalog['requiredRewardDrops'];
