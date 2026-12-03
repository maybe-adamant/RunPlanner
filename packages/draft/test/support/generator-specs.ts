import { catalog } from '@run-planner/hades2-catalog';
import {
  createDefaultRouteLoadout,
  createProjectDocument,
} from '@run-planner/engine/authored-project';
import type { DraftSpec } from '../../src';
import { draftBasket } from './draft-basket';

/** The routes, specs and plan readers the generator tests share. */
const { startingReward: _startingReward, ...defaultLoadout } = createDefaultRouteLoadout(catalog);
void _startingReward;
/** The default route loadout without its starting reward, which each draft picks. */
export const loadout = defaultLoadout;

export const underworld = {
  base: createProjectDocument(catalog, {
    projectId: 'u',
    routeKey: 'Underworld',
    configuredBiomeCount: 4,
  }),
  spec: {
    loadout,
    world: {
      godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
      storyNpcByBiome: { F: 'Arachne', G: 'Narcissus', H: 'Echo', I: 'Hades' },
      fieldNpcsByBiome: { F: ['Artemis'], I: ['Nemesis'] },
    },
    basketByGiver: draftBasket(['ZeusWeaponBoon', 'ApolloCastBoon']),
    rackKeepsakeKeys: ['DoorHealReserveKeepsake', null, 'BossPreDamageKeepsake'],
  } satisfies DraftSpec,
};
export const surface = {
  base: createProjectDocument(catalog, {
    projectId: 's',
    routeKey: 'Surface',
    configuredBiomeCount: 4,
  }),
  spec: {
    loadout,
    world: {
      godKeys: ['Zeus', 'Hera', 'Demeter', 'Ares'],
      storyNpcByBiome: { N: 'Medea', O: 'Circe', P: 'Dionysus' },
      fieldNpcsByBiome: { N: ['Heracles'], O: ['Icarus'], P: ['Athena'] },
    },
    basketByGiver: draftBasket(['HeraCastBoon']),
    rackKeepsakeKeys: ['DoorHealReserveKeepsake', null, null],
  } satisfies DraftSpec,
};
export const dream = {
  base: createProjectDocument(catalog, {
    projectId: 'd',
    routeKey: 'Dream',
    itineraryBiomeKeys: ['H', 'F', 'N', 'I'],
    configuredBiomeCount: 4,
  }),
  spec: {
    loadout,
    world: {
      godKeys: ['Zeus', 'Apollo', 'Poseidon', 'Hestia'],
      storyNpcByBiome: { H: 'Echo', F: 'Arachne', N: 'Medea', I: 'Hades' },
      fieldNpcsByBiome: { F: ['Artemis'], N: ['Heracles'] },
    },
    basketByGiver: draftBasket(['ZeusWeaponBoon']),
    rackKeepsakeKeys: [null, 'DoorHealReserveKeepsake', null],
  } satisfies DraftSpec,
};
/** Seeds whose filler walks witness each spending rule. */
export const FILLER_SEED = 16;
/** A Greedy walk under the Vow of Debt that takes back filler. */
export const TAKE_BACK_SEED = 9;
/** A seed whose Greedy walk buys a filler kind the ranking leaves out. */
export const UNRANKED_FILLER_SEED = 13;

/** A route planned to its first biomes only. */
export const planned = (routeKey: string, configuredBiomeCount: number) =>
  createProjectDocument(catalog, { projectId: 'planned', routeKey, configuredBiomeCount });

/** The selected trait of every authored Echo choice screen. */
export function echoSelections(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(echoSelections);
  if (typeof value !== 'object' || value === null) return [];
  const record = value as Record<string, unknown>;
  const options = record.options as readonly { readonly traitKey: string }[] | undefined;
  const selected = /^option(\d)$/.exec(String(record.selectedOptionKey))?.[1];
  const own =
    record.giverKey === 'Echo' && options !== undefined && selected !== undefined
      ? [options[Number(selected) - 1]!.traitKey]
      : [];
  return [...own, ...Object.values(record).flatMap(echoSelections)];
}

/** Every authored trait screen's rows, each with whether it is the selected row. */
export function traitScreenRows(value: unknown): { traitKey: string; selected: boolean }[] {
  if (Array.isArray(value)) return value.flatMap(traitScreenRows);
  if (typeof value !== 'object' || value === null) return [];
  const record = value as Record<string, unknown>;
  const options = record.options as readonly { readonly traitKey: string }[] | undefined;
  const selected = /^option(\d)$/.exec(String(record.selectedOptionKey))?.[1];
  const own =
    typeof record.giverKey === 'string' && Array.isArray(options) && selected !== undefined
      ? options.map((option, index) => ({
          traitKey: option.traitKey,
          selected: index === Number(selected) - 1,
        }))
      : [];
  return [...own, ...Object.values(record).flatMap(traitScreenRows)];
}

export const deathDefianceDependent = (traitKey: string) =>
  catalog.traits.byKey[traitKey]?.offerDependsOnDeathDefiance === true;
