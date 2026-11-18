import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  semanticAddressKey,
  type AuthoredTranscendentEmbryoOutcome,
  type EchoKeepsakeReplayAddress,
  type KeepsakeSelectionAddress,
  type OccurrenceAddress,
  type ProjectDocument,
  type TraitOfferAddress,
  type SteadyGrowthOutcomeAddress,
  type TranscendentEmbryoOutcomeAddress,
} from '../../src/authored-project';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
} from '../../src/simulation';
import { transcendentEmbryoBlessingValues } from '../../src/simulation/keepsakes/trait-effects';

function rewards(project: ProjectDocument) {
  return simulateProjectAssembly(catalog, project).evaluation.route.biomes.flatMap((biome) =>
    'rewards' in biome && biome.rewards !== undefined ? [biome.rewards] : [],
  );
}

/** The Steady Growth outcome that lands at this encounter end. */
export function landedSteadyGrowthOutcome(
  project: ProjectDocument,
  owner: OccurrenceAddress,
  phaseKey: string,
): SteadyGrowthOutcomeAddress {
  const outcome = rewards(project)
    .flatMap((biome) => biome.steadyGrowthOutcomes)
    .find(
      (candidate) =>
        semanticAddressKey(candidate.owner) === semanticAddressKey(owner) &&
        candidate.phaseKey === phaseKey,
    );
  if (outcome === undefined)
    throw new Error(`no Steady Growth lands at ${semanticAddressKey(owner)} ${phaseKey}`);
  return outcome.address;
}

/** The Transcendent Embryo outcome that lands at this encounter end. */
export function landedTranscendentEmbryoOutcome(
  project: ProjectDocument,
  owner: OccurrenceAddress,
  phaseKey: string,
): TranscendentEmbryoOutcomeAddress {
  const outcome = rewards(project)
    .flatMap((biome) => biome.transcendentEmbryoOutcomes)
    .find(
      (candidate) =>
        semanticAddressKey(candidate.owner) === semanticAddressKey(owner) &&
        candidate.phaseKey === phaseKey,
    );
  if (outcome === undefined)
    throw new Error(`no Transcendent Embryo lands at ${semanticAddressKey(owner)} ${phaseKey}`);
  return outcome.address;
}

/** Where a Steady Growth source's `cycle` lands in the evaluated plan. */
export function steadyGrowthLanding(
  project: ProjectDocument,
  source: TraitOfferAddress,
  cycle: number,
): SteadyGrowthOutcomeAddress {
  const key = semanticAddressKey(source);
  const outcome = rewards(project)
    .flatMap((biome) => biome.steadyGrowthOutcomes)
    .find((candidate) => candidate.address.source === key && candidate.cycle === cycle);
  if (outcome === undefined)
    throw new Error(`Steady Growth cycle ${cycle} of ${key} lands nowhere`);
  return outcome.address;
}

/** Where a Transcendent Embryo source's `cycle` lands in the evaluated plan. */
export function transcendentEmbryoLanding(
  project: ProjectDocument,
  source: KeepsakeSelectionAddress | EchoKeepsakeReplayAddress,
  cycle: number,
): TranscendentEmbryoOutcomeAddress {
  const key = semanticAddressKey(source);
  const outcome = rewards(project)
    .flatMap((biome) => biome.transcendentEmbryoOutcomes)
    .find((candidate) => candidate.address.source === key && candidate.cycle === cycle);
  if (outcome === undefined) throw new Error(`Embryo cycle ${cycle} of ${key} lands nowhere`);
  return outcome.address;
}

/**
 * The plan after a timing shift, with each Steady Growth or Embryo landing it
 * moved repaired as an author would: an outcome left where its source no
 * longer lands is cleared, and a new landing takes its first eligible value.
 */
export function repairShiftedTimedOutcomes(project: ProjectDocument): ProjectDocument {
  let current = project;
  for (let repairs = 0; repairs < 16; repairs += 1) {
    const assembly = simulateProjectAssembly(catalog, current);
    const finding = assembly.evaluation.findings.find((candidate) =>
      [
        'steadyGrowthOutcomeMissing',
        'steadyGrowthOutcomeUnlanded',
        'transcendentEmbryoOutcomeMissing',
        'transcendentEmbryoOutcomeUnlanded',
      ].includes(candidate.code),
    );
    if (finding === undefined) return current;
    const origin = finding.origin;
    const session = createPreparedProjectCandidateSession(catalog, assembly);
    if (origin.kind === 'steadyGrowthOutcome') {
      let target: string | null = null;
      if (finding.code === 'steadyGrowthOutcomeMissing') {
        const candidate = session.evaluate({
          kind: 'steadyGrowthOutcome',
          outcome: origin,
          targetTraitKey: undefined,
        });
        if (candidate.kind !== 'steadyGrowthOutcome') return current;
        target = candidate.result.eligibleTargetKeys[0] ?? null;
        if (target === null) return current;
      }
      current = applyProjectCommand(current, catalog, {
        kind: 'ReplaceSteadyGrowthTarget',
        outcome: origin,
        targetTraitKey: target,
      });
    } else if (origin.kind === 'transcendentEmbryoOutcome') {
      let value: AuthoredTranscendentEmbryoOutcome | null = null;
      if (finding.code === 'transcendentEmbryoOutcomeMissing') {
        const candidate = session.evaluate({
          kind: 'transcendentEmbryoOutcome',
          outcome: origin,
          value: undefined,
        });
        const blessingKey =
          candidate.kind === 'transcendentEmbryoOutcome'
            ? candidate.result.eligibleBlessingKeys[0]
            : undefined;
        if (candidate.kind !== 'transcendentEmbryoOutcome' || blessingKey === undefined)
          return current;
        value = {
          blessingKey,
          blessingValues: transcendentEmbryoBlessingValues(
            catalog,
            blessingKey,
            candidate.result.rarity,
          ),
        };
      }
      current = applyProjectCommand(current, catalog, {
        kind: 'ReplaceTranscendentEmbryoTransformation',
        outcome: origin,
        value,
      });
    } else return current;
  }
  return current;
}
