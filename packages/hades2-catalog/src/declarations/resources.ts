import type {
  ForcedResourceFamily,
  ResourcePointForceBranch,
  ResourcePointSupport,
} from '@run-planner/engine/catalog-schema';

export const resourceFamilies = ['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const;
export type ResourceFamily = (typeof resourceFamilies)[number];

/** HarvestLogic.lua:528, 663, 820, 1181: the tool each family's point passes to GrantElementFromTool. */
export const resourceElementTools = {
  Pickaxe: 'ToolPickaxe2',
  Exorcism: 'ToolExorcismBook2',
  Shovel: 'ToolShovel2',
  Fishing: 'ToolFishingRod2',
} as const satisfies Readonly<Record<ResourceFamily, string>>;

type ResourceProfile = 'normal' | 'h' | 'n' | 'chaos';

const baseRules = Object.freeze({
  Pickaxe: Object.freeze({
    grantedTraitKey: 'FireEssence',
    element: 'Fire',
    sameFamilyLookback: 4,
    crossFamilyLookback: Object.freeze({ Pickaxe: 0, Exorcism: 1, Shovel: 1, Fishing: 1 }),
  }),
  Exorcism: Object.freeze({
    grantedTraitKey: 'AirEssence',
    element: 'Air',
    sameFamilyLookback: 6,
    crossFamilyLookback: Object.freeze({ Pickaxe: 1, Exorcism: 0, Shovel: 1, Fishing: 1 }),
  }),
  Shovel: Object.freeze({
    grantedTraitKey: 'EarthEssence',
    element: 'Earth',
    sameFamilyLookback: 4,
    crossFamilyLookback: Object.freeze({ Pickaxe: 1, Exorcism: 1, Shovel: 0, Fishing: 1 }),
  }),
  Fishing: Object.freeze({
    grantedTraitKey: 'WaterEssence',
    element: 'Water',
    sameFamilyLookback: 5,
    crossFamilyLookback: Object.freeze({ Pickaxe: 1, Exorcism: 1, Shovel: 1, Fishing: 0 }),
  }),
});
const nLookbacks = { Pickaxe: 12, Exorcism: 16, Shovel: 12, Fishing: 14 } as const;

interface ResourcePointOptions {
  readonly ignoresBiomeLimit?: boolean;
  /** `ResourcePointsIgnoredByBiomeRequirements`: the room stays in RoomHistory, but its points never count toward later rooms' spacing or biome limit. */
  readonly ignoredByLaterRooms?: boolean;
  /**
   * Families whose point in this room has no spacing terms of its own: the room overrides their
   * requirements without SumPrevRooms. Later rooms' own rules still count a point placed here.
   */
  readonly unspacedFamilies?: readonly ResourceFamily[];
  readonly forcedPoints?: Readonly<
    Partial<Record<ForcedResourceFamily, readonly ResourcePointForceBranch[]>>
  >;
}

type ForcedPoints = NonNullable<ResourcePointOptions['forcedPoints']>;

/**
 * `NoFamiliarShovelPointFoundThisBiome` / `NoFamiliarPickaxePointFoundThisBiome`
 * (RequirementsData.lua:2548-2567): Hound forces a Shovel point and Raven a
 * Pickaxe point while none of that family was seen this biome.
 */
export const familiarForcedPoints: ForcedPoints = Object.freeze({
  Shovel: Object.freeze([Object.freeze({ kind: 'familiar', familiarKey: 'HoundFamiliar' })]),
  Pickaxe: Object.freeze([Object.freeze({ kind: 'familiar', familiarKey: 'RavenFamiliar' })]),
});

/**
 * The boss-area force branch: the tool is unlocked, the realm's last run entered
 * `enteredRoomKey` and gained none of the biome's seed (Shovel) or ore (Pickaxe),
 * and neither has this run.
 */
export function lastRunForcedPoints(
  realm: 'Underworld' | 'Surface',
  enteredRoomKey: string,
  resources: { readonly seed: string; readonly ore: string },
): ForcedPoints {
  const branch = (resourceKey: string): ResourcePointForceBranch =>
    Object.freeze({ kind: 'lastRun', realm, enteredRoomKey, resourceKey });
  return Object.freeze({
    Shovel: Object.freeze([branch(resources.seed)]),
    Pickaxe: Object.freeze([branch(resources.ore)]),
  });
}

/** An `OrRequirements` of the familiar branch and the last-run branch. */
export function familiarOrLastRunForcedPoints(lastRun: ForcedPoints): ForcedPoints {
  return Object.freeze({
    Shovel: Object.freeze([...familiarForcedPoints.Shovel!, ...lastRun.Shovel!]),
    Pickaxe: Object.freeze([...familiarForcedPoints.Pickaxe!, ...lastRun.Pickaxe!]),
  });
}

const noLookback = Object.freeze({ Pickaxe: 0, Exorcism: 0, Shovel: 0, Fishing: 0 });

function support(
  profile: ResourceProfile,
  families: readonly ResourceFamily[],
  options: ResourcePointOptions = {},
  excludedRouteKeys: readonly string[] = ['Dream'],
): ResourcePointSupport {
  const rules = Object.freeze(
    Object.fromEntries(
      resourceFamilies.map((family) => {
        const base = baseRules[family];
        const unspaced = profile === 'chaos' || options.unspacedFamilies?.includes(family) === true;
        const sameFamilyLookback = unspaced
          ? 0
          : profile === 'h'
            ? 2
            : profile === 'n'
              ? nLookbacks[family]
              : base.sameFamilyLookback;
        const crossFamilyLookback = unspaced
          ? noLookback
          : profile === 'n'
            ? Object.fromEntries(resourceFamilies.map((other) => [other, other === family ? 0 : 3]))
            : base.crossFamilyLookback;
        return [
          family,
          Object.freeze({
            ...base,
            sameFamilyLookback,
            crossFamilyLookback: Object.freeze(crossFamilyLookback),
          }),
        ];
      }),
    ),
  ) as ResourcePointSupport['rules'];
  return Object.freeze({
    families: Object.freeze([...families]),
    capacity: profile === 'chaos' ? 'allTools' : 'simpleComplex',
    excludedRouteKeys: Object.freeze([...excludedRouteKeys]),
    rules,
    ...(options.ignoresBiomeLimit ? { ignoresBiomeLimit: true } : {}),
    ...(options.ignoredByLaterRooms ? { ignoredByLaterRooms: true } : {}),
    ...(options.forcedPoints === undefined ? {} : { forcedPoints: options.forcedPoints }),
  });
}

export const normalResourcePointSupport = (
  families: readonly ResourceFamily[],
  options?: ResourcePointOptions,
) => support('normal', families, options);
// Tool resource points need a completed run and the tools incantation.
const underworldExcludedRouteKeys = ['Dream', 'FreshFile'] as const;
/** Normal spacing on an F, G or I room, which a fresh profile's first attempt also visits. */
export const underworldResourcePointSupport = (
  families: readonly ResourceFamily[],
  options?: ResourcePointOptions,
) => support('normal', families, options, underworldExcludedRouteKeys);
export const hResourcePointSupport = (
  families: readonly ResourceFamily[],
  options?: ResourcePointOptions,
) => support('h', families, options, underworldExcludedRouteKeys);
export const nResourcePointSupport = (
  families: readonly ResourceFamily[],
  options?: ResourcePointOptions,
) => support('n', families, options);
export const chaosResourcePointSupport = (
  families: readonly ResourceFamily[],
  options?: ResourcePointOptions,
) => support('chaos', families, options);
