import type { Catalog } from '../catalog-schema';
import {
  createBiomeAddress,
  createEchoKeepsakeReplayAddress,
  createOccurrenceAddress,
  createPostbossKeepsakeSelectionAddress,
  createRouteStartKeepsakeSelectionAddress,
  semanticAddressKey,
  type SteadyGrowthOutcomeAddress,
  type TranscendentEmbryoOutcomeAddress,
} from '../authored-project/addresses';
import { applyProjectCommand } from '../authored-project/commands/dispatch';
import { ProjectCommandContractError } from '../authored-project/commands/contract';
import type { ProjectCommand } from '../authored-project/commands/types';
import { authoredTraitOfferAt } from '../authored-project/commands/trait-offer';
import type { ProjectDocument } from '../authored-project/model';
import type { AuthoredTranscendentEmbryoOutcome } from '../authored-project/traits/state';
import type { ProjectEvaluationAssembly } from '../simulation/evaluation/evaluation-products';
import { simulateProjectAssembly } from '../simulation/evaluation/project';

/** A JSON path into a plan, as property names and array indexes. */
export type PlanPath = readonly (string | number)[];

/**
 * A Steady Growth target or Transcendent Embryo blessing as a plan saved
 * before schema 104 held it: on its source, by cycle. `holder` is the path of
 * the trait offer or keepsake equip results that held it.
 */
export type SourceTimedOutcome = { readonly holder: PlanPath; readonly cycle: number } & (
  | { readonly kind: 'steadyGrowth'; readonly targetTraitKey: string }
  | { readonly kind: 'transcendentEmbryo'; readonly blessing: AuthoredTranscendentEmbryoOutcome }
);

/**
 * The raw plan without the outcomes its sources held, and those outcomes.
 * Only trait offers held `steadyGrowthTargets` and only keepsake equip
 * results held `transcendentEmbryoTransformations`, so the fields name them.
 */
export function liftSourceTimedOutcomes(value: unknown): {
  readonly document: unknown;
  readonly outcomes: readonly SourceTimedOutcome[];
} {
  const outcomes: SourceTimedOutcome[] = [];
  const lift = (node: unknown, path: PlanPath): unknown => {
    if (Array.isArray(node)) return node.map((entry, index) => lift(entry, [...path, index]));
    if (node === null || typeof node !== 'object') return node;
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(node)) {
      if (key === 'steadyGrowthTargets' || key === 'transcendentEmbryoTransformations') {
        for (const [cycle, held] of Object.entries(entry as Record<string, unknown>))
          outcomes.push(
            key === 'steadyGrowthTargets'
              ? {
                  kind: 'steadyGrowth',
                  holder: path,
                  cycle: Number(cycle),
                  targetTraitKey: held as string,
                }
              : {
                  kind: 'transcendentEmbryo',
                  holder: path,
                  cycle: Number(cycle),
                  blessing: held as AuthoredTranscendentEmbryoOutcome,
                },
          );
        continue;
      }
      result[key] = lift(entry, [...path, key]);
    }
    return result;
  };
  return { document: lift(value, []), outcomes: Object.freeze(outcomes) };
}

export interface TimedOutcomePlacement {
  readonly project: ProjectDocument;
  readonly placed: number;
  /** The outcomes no landing in the plan reached: under the old model they had no effect. */
  readonly unlanded: readonly SourceTimedOutcome[];
}

/**
 * Writes each outcome a plan saved before schema 104 held on its source at
 * the room where that source's cycle now lands, as the edit authoring it
 * there would. A written outcome can let the walk reach the next landing, so
 * it repeats until no further outcome lands. Plan positions are unchanged, so
 * a holder's path names the same source in the decoded plan.
 */
export function placeTimedOutcomesAtLandings(options: {
  readonly catalog: Catalog;
  readonly project: ProjectDocument;
  readonly outcomes: readonly SourceTimedOutcome[];
}): TimedOutcomePlacement {
  const { catalog } = options;
  let project = options.project;
  let assembly = simulateProjectAssembly(catalog, project);
  const pending = [...options.outcomes];
  let placed = 0;
  for (;;) {
    const next = nextPlacement(catalog, assembly, pending);
    if (next === undefined) break;
    pending.splice(next.index, 1);
    let edited: ProjectDocument;
    try {
      edited = applyProjectCommand(project, catalog, next.command);
    } catch (error) {
      if (error instanceof ProjectCommandContractError) continue;
      throw error;
    }
    project = edited;
    assembly = simulateProjectAssembly(catalog, project, assembly);
    placed += 1;
  }
  return Object.freeze({ project, placed, unlanded: Object.freeze(pending) });
}

/** The first landing still without its outcome whose source held one for that cycle. */
function nextPlacement(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  pending: readonly SourceTimedOutcome[],
): { readonly index: number; readonly command: ProjectCommand } | undefined {
  const holders = holderKeys(catalog, assembly);
  const pathKey = (path: PlanPath | undefined) => (path === undefined ? '' : JSON.stringify(path));
  for (const biome of assembly.evaluation.route.biomes) {
    if (!('rewards' in biome)) continue;
    for (const landing of biome.rewards.steadyGrowthOutcomes) {
      if (landing.targetTraitKey !== undefined) continue;
      const holder = pathKey(holders.get(landing.address.source));
      const index = pending.findIndex(
        (outcome) =>
          outcome.kind === 'steadyGrowth' &&
          outcome.cycle === landing.cycle &&
          pathKey(outcome.holder) === holder,
      );
      const outcome = pending[index];
      if (outcome?.kind === 'steadyGrowth')
        return {
          index,
          command: steadyGrowthCommand(landing.address, outcome.targetTraitKey),
        };
    }
    for (const landing of biome.rewards.transcendentEmbryoOutcomes) {
      if (landing.value !== undefined) continue;
      const holder = pathKey(holders.get(landing.address.source));
      const index = pending.findIndex(
        (outcome) =>
          outcome.kind === 'transcendentEmbryo' &&
          outcome.cycle === landing.cycle &&
          pathKey(outcome.holder) === holder,
      );
      const outcome = pending[index];
      if (outcome?.kind === 'transcendentEmbryo')
        return { index, command: embryoCommand(landing.address, outcome.blessing) };
    }
  }
  return undefined;
}

function steadyGrowthCommand(
  outcome: SteadyGrowthOutcomeAddress,
  targetTraitKey: string,
): ProjectCommand {
  return { kind: 'ReplaceSteadyGrowthTarget', outcome, targetTraitKey };
}

function embryoCommand(
  outcome: TranscendentEmbryoOutcomeAddress,
  value: AuthoredTranscendentEmbryoOutcome,
): ProjectCommand {
  return { kind: 'ReplaceTranscendentEmbryoTransformation', outcome, value };
}

/** Each timed-outcome source's key, by where its holder sits in the plan. */
function holderKeys(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
): ReadonlyMap<string, PlanPath> {
  const project = assembly.project;
  const route = project.route;
  const holders = new Map<string, PlanPath>([
    [
      semanticAddressKey(createRouteStartKeepsakeSelectionAddress(route.routeKey)),
      ['route', 'loadout', 'keepsakeEquipResults'],
    ],
  ]);
  route.biomes.forEach((plan, biomeIndex) => {
    const biome = createBiomeAddress(route.routeKey, plan.biomeKey);
    holders.set(semanticAddressKey(createEchoKeepsakeReplayAddress(biome)), [
      'route',
      'biomes',
      biomeIndex,
      'echoKeepsakeReplayResults',
    ]);
    plan.topology?.occurrences.forEach((occurrence, occurrenceIndex) => {
      if (occurrence.keepsakeRack === undefined) return;
      holders.set(
        semanticAddressKey(
          createPostbossKeepsakeSelectionAddress(
            createOccurrenceAddress(biome, occurrence.occurrenceId),
          ),
        ),
        [
          'route',
          'biomes',
          biomeIndex,
          'topology',
          'occurrences',
          occurrenceIndex,
          'keepsakeRack',
          'equipResults',
        ],
      );
    });
  });
  for (const biome of assembly.evaluation.route.biomes) {
    if (!('rewards' in biome)) continue;
    for (const selected of biome.rewards.selectedTraitOffers) {
      const key = semanticAddressKey(selected.address);
      if (holders.has(key)) continue;
      const offer = authoredTraitOfferAt(project, catalog, selected.address) ?? selected.offer;
      const path = pathOf(project, offer);
      if (path !== undefined) holders.set(key, path);
    }
  }
  return holders;
}

/** The path of `target` by identity within `root`. */
function pathOf(root: unknown, target: unknown, path: PlanPath = []): PlanPath | undefined {
  if (root === target) return path;
  if (root === null || typeof root !== 'object') return undefined;
  for (const [key, entry] of Object.entries(root)) {
    const found = pathOf(entry, target, [...path, Array.isArray(root) ? Number(key) : key]);
    if (found !== undefined) return found;
  }
  return undefined;
}
