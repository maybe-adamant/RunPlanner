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

/** The room guide's icon of each drop: its resource art; heights count pixels above 25% alpha. */
export const requiredRewardDropGuideIcons = {
  MixerFBossDrop: { texture: 'Items\\Resources\\Boss\\MixerFBoss', visibleHeight: 193 },
  MixerGBossDrop: { texture: 'Items\\Resources\\Boss\\MixerGBoss', visibleHeight: 218 },
  MixerHBossDrop: { texture: 'Items\\Resources\\Boss\\MixerHBoss', visibleHeight: 204 },
  MixerIBossDrop: { texture: 'Items\\Resources\\Boss\\MixerIBoss', visibleHeight: 198 },
  MixerNBossDrop: { texture: 'Items\\Resources\\Boss\\MixerNBoss', visibleHeight: 197 },
  MixerOBossDrop: { texture: 'Items\\Resources\\Boss\\MixerOBoss', visibleHeight: 196 },
  MixerPBossDrop: { texture: 'Items\\Resources\\Boss\\MixerPBoss', visibleHeight: 195 },
  MixerQBossDrop: { texture: 'Items\\Resources\\Boss\\MixerQBoss', visibleHeight: 198 },
  GemPointsBigDrop: { texture: 'Items\\Resources\\Other\\GemPoints', visibleHeight: 176 },
  DreamPointsDrop: {
    texture: 'Items\\Resources\\Other\\DreamPoints\\DreamPoints0005',
    visibleHeight: 102,
  },
} as const satisfies GuideIconCatalog['requiredRewardDrops'];
