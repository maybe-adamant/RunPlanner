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

/**
 * A JSON path into a plan, as property names and array indexes, naming a biome
 * by its key and an occurrence by its id so that a settlement removing
 * earlier entries leaves it pointing at the same holder.
 */
export type PlanPath = readonly (string | number)[];

/** The stable step into one array entry: a biome or occurrence by its identity. */
function entryStep(parent: string | number | undefined, entry: unknown, index: number) {
  const record = entry as Record<string, unknown> | null;
  if (parent === 'biomes' && typeof record?.biomeKey === 'string')
    return `biome:${record.biomeKey}`;
  if (parent === 'occurrences' && typeof record?.occurrenceId === 'string')
    return `occurrence:${record.occurrenceId}`;
  return index;
}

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
    if (Array.isArray(node))
      return node.map((entry, index) =>
        lift(entry, [...path, entryStep(path.at(-1), entry, index)]),
      );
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
}

/**
 * Writes each outcome a plan saved before schema 104 held on its source at
 * the room where that source's cycle now lands and holds no value yet, as the
 * edit authoring it there would. A written outcome can let the walk reach the
 * next landing, so it repeats until no further outcome lands. It may run
 * again with the same outcomes after a settlement moved a landing: an outcome
 * already where its cycle lands is left as it is.
 */
export function placeTimedOutcomesAtLandings(options: {
  readonly catalog: Catalog;
  readonly project: ProjectDocument;
  readonly outcomes: readonly SourceTimedOutcome[];
}): TimedOutcomePlacement {
  const { catalog } = options;
  let project = options.project;
  if (options.outcomes.length === 0) return Object.freeze({ project, placed: 0 });
  let assembly = simulateProjectAssembly(catalog, project);
  const refused = new Set<SourceTimedOutcome>();
  let placed = 0;
  for (;;) {
    const next = nextPlacement(catalog, assembly, options.outcomes, refused);
    if (next === undefined) break;
    try {
      project = applyProjectCommand(project, catalog, next.command);
    } catch (error) {
      if (!(error instanceof ProjectCommandContractError)) throw error;
      refused.add(next.outcome);
      continue;
    }
    assembly = simulateProjectAssembly(catalog, project, assembly);
    placed += 1;
  }
  return Object.freeze({ project, placed });
}

/** The first landing still without its outcome whose source held one for that cycle. */
function nextPlacement(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  outcomes: readonly SourceTimedOutcome[],
  refused: ReadonlySet<SourceTimedOutcome>,
): { readonly outcome: SourceTimedOutcome; readonly command: ProjectCommand } | undefined {
  const holders = holderKeys(catalog, assembly);
  const pathKey = (path: PlanPath | undefined) => (path === undefined ? '' : JSON.stringify(path));
  const heldFor = (kind: SourceTimedOutcome['kind'], source: string, cycle: number) =>
    outcomes.find(
      (outcome) =>
        !refused.has(outcome) &&
        outcome.kind === kind &&
        outcome.cycle === cycle &&
        pathKey(outcome.holder) === pathKey(holders.get(source)),
    );
  for (const biome of assembly.evaluation.route.biomes) {
    if (!('rewards' in biome)) continue;
    for (const landing of biome.rewards.steadyGrowthOutcomes) {
      if (landing.targetTraitKey !== undefined) continue;
      const outcome = heldFor('steadyGrowth', landing.address.source, landing.cycle);
      if (outcome?.kind === 'steadyGrowth')
        return { outcome, command: steadyGrowthCommand(landing.address, outcome.targetTraitKey) };
    }
    for (const landing of biome.rewards.transcendentEmbryoOutcomes) {
      if (landing.value !== undefined) continue;
      const outcome = heldFor('transcendentEmbryo', landing.address.source, landing.cycle);
      if (outcome?.kind === 'transcendentEmbryo')
        return { outcome, command: embryoCommand(landing.address, outcome.blessing) };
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
  route.biomes.forEach((plan) => {
    const biome = createBiomeAddress(route.routeKey, plan.biomeKey);
    const biomeStep = `biome:${plan.biomeKey}`;
    holders.set(semanticAddressKey(createEchoKeepsakeReplayAddress(biome)), [
      'route',
      'biomes',
      biomeStep,
      'echoKeepsakeReplayResults',
    ]);
    plan.topology?.occurrences.forEach((occurrence) => {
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
          biomeStep,
          'topology',
          'occurrences',
          `occurrence:${occurrence.occurrenceId}`,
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

/** The stable path of `target` by identity within `root`. */
function pathOf(root: unknown, target: unknown, path: PlanPath = []): PlanPath | undefined {
  if (root === target) return path;
  if (root === null || typeof root !== 'object') return undefined;
  for (const [key, entry] of Object.entries(root)) {
    const step = Array.isArray(root) ? entryStep(path.at(-1), entry, Number(key)) : key;
    const found = pathOf(entry, target, [...path, step]);
    if (found !== undefined) return found;
  }
  return undefined;
}
