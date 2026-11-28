import {
  DOOR_PREVIEW_GUIDE_ICON_KEYS,
  ROOM_OBJECT_KEYS,
  STYGIAN_WELL_SHOP_PROFILE_KEY,
  type Catalog,
  type GuideIcon,
  type GuideIconCatalog,
} from '@run-planner/engine/catalog-schema';

import { requireInteger, requirePositiveInteger } from './common';
import { fail } from './errors';

// A GUI package texture name: backslash-separated segments, without an extension.
const TEXTURE_PATH = /^[A-Za-z0-9_]+(\\[A-Za-z0-9_]+)*$/;

type GuideNamed = Pick<
  Catalog,
  'rewards' | 'requiredRewardDrops' | 'traitGivers' | 'npcs' | 'keepsakes' | 'challengeSwitches'
>;

/** Every subject the room guide can name declares its icon, or none, exactly once. */
export function normalizeGuideIcons(raw: GuideIconCatalog, named: GuideNamed): GuideIconCatalog {
  const wellItems = named.rewards.shops.byKey[STYGIAN_WELL_SHOP_PROFILE_KEY];
  if (wellItems === undefined) fail('guideIcons.stygianWellItems', 'has no Stygian Well shop');
  const icons: GuideIconCatalog = Object.freeze({
    rewardTypes: family(
      raw.rewardTypes,
      named.rewards.rewardTypes.values.map((rewardType) => rewardType.gameName),
      'guideIcons.rewardTypes',
    ),
    requiredRewardDrops: family(
      raw.requiredRewardDrops,
      named.requiredRewardDrops.values.map((drop) => drop.key),
      'guideIcons.requiredRewardDrops',
    ),
    stygianWellItems: family(
      raw.stygianWellItems,
      wellItems.groups.values.flatMap((group) => group.options.values.map((option) => option.key)),
      'guideIcons.stygianWellItems',
    ),
    sellableTraits: family(
      raw.sellableTraits,
      named.traitGivers.values
        .filter((giver) => giver.shopAwareGodTrait)
        .flatMap((giver) => giver.traitKeys),
      'guideIcons.sellableTraits',
    ),
    npcs: family(
      raw.npcs,
      named.npcs.values.map((npc) => npc.key),
      'guideIcons.npcs',
    ),
    keepsakes: family(
      raw.keepsakes,
      named.keepsakes.values.map((keepsake) => keepsake.key),
      'guideIcons.keepsakes',
    ),
    roomObjects: family(raw.roomObjects, ROOM_OBJECT_KEYS, 'guideIcons.roomObjects'),
    challengeSwitchKinds: family(
      raw.challengeSwitchKinds,
      named.challengeSwitches.kinds.values.map((kind) => kind.key),
      'guideIcons.challengeSwitchKinds',
    ),
    doorPreviews: family(raw.doorPreviews, DOOR_PREVIEW_GUIDE_ICON_KEYS, 'guideIcons.doorPreviews'),
  });
  // The plan names an icon by its texture's last segment, so that segment names one icon.
  const bySegment = new Map<string, GuideIcon>();
  for (const [familyKey, byKey] of Object.entries(icons))
    for (const [key, icon] of Object.entries(byKey as Readonly<Record<string, GuideIcon | null>>)) {
      if (icon === null) continue;
      const segment = icon.texture.slice(icon.texture.lastIndexOf('\\') + 1);
      const held = bySegment.get(segment);
      if (
        held !== undefined &&
        (held.texture !== icon.texture ||
          held.visibleHeight !== icon.visibleHeight ||
          held.visibleWidth !== icon.visibleWidth ||
          held.padLeft !== icon.padLeft ||
          held.padRight !== icon.padRight)
      )
        fail(`guideIcons.${familyKey}.${key}`, `shares texture name ${segment} with another icon`);
      bySegment.set(segment, icon);
    }
  return icons;
}

function family<K extends string>(
  raw: Readonly<Record<K, GuideIcon | null>>,
  keys: readonly K[],
  path: string,
): Readonly<Record<K, GuideIcon | null>> {
  const expected = new Set(keys);
  for (const key of Object.keys(raw))
    if (!expected.has(key as K)) fail(`${path}.${key}`, 'is not a subject the room guide names');
  return Object.freeze(
    Object.fromEntries(
      [...expected].map((key) => {
        const icon = raw[key];
        if (icon === undefined) fail(`${path}.${key}`, 'must declare its icon or null');
        return [key, icon === null ? null : guideIcon(icon, `${path}.${key}`)];
      }),
    ),
  ) as Readonly<Record<K, GuideIcon | null>>;
}

function guideIcon(icon: GuideIcon, path: string): GuideIcon {
  if (typeof icon.texture !== 'string' || !TEXTURE_PATH.test(icon.texture))
    fail(`${path}.texture`, 'must be a GUI texture path');
  const visibleWidth = requirePositiveInteger(icon.visibleWidth, `${path}.visibleWidth`);
  const padLeft = requireInteger(icon.padLeft, `${path}.padLeft`);
  const padRight = requireInteger(icon.padRight, `${path}.padRight`);
  if (padLeft + visibleWidth + padRight < 1) fail(path, 'must have a frame at least 1 pixel wide');
  return Object.freeze({
    texture: icon.texture,
    visibleHeight: requirePositiveInteger(icon.visibleHeight, `${path}.visibleHeight`),
    visibleWidth,
    padLeft,
    padRight,
  });
}

// A mark is one or two printable ASCII characters drawn after the icon.
const GUIDE_MARK = /^[!-~]{1,2}$/;

/** The marks that tell reward variants sharing their base item's icon apart. */
export function normalizeRewardTypeGuideMarks(
  raw: Readonly<Record<string, string>>,
  rewards: Catalog['rewards'],
): Readonly<Record<string, string>> {
  for (const [rewardType, mark] of Object.entries(raw)) {
    const path = `rewardTypeGuideMarks.${rewardType}`;
    if (rewards.rewardTypes.byKey[rewardType] === undefined) fail(path, 'is not a reward type');
    if (typeof mark !== 'string' || !GUIDE_MARK.test(mark))
      fail(path, 'must be one or two printable ASCII characters');
  }
  return Object.freeze({ ...raw });
}
