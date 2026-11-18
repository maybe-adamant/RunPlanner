import type { Catalog } from '../../catalog-schema';
import type { ProjectDocument, RoomOccurrence } from '../model';
import {
  normalizeAuthoredTranscendentEmbryoOutcome,
  type AuthoredTranscendentEmbryoOutcome,
} from '../traits/state';
import { failCommand, locateBiome, requireOccurrence } from './contract';
import { updateOccurrence } from './occurrence/mutation';
import type { SteadyGrowthCommand, TranscendentEmbryoTransformationCommand } from './types';

/**
 * Writes or clears one source's timed outcome at its landing room. Where the
 * source lands is the walk's judgment, so any room may hold one.
 */
export function applyTimedOutcomeCommand(
  document: ProjectDocument,
  catalog: Catalog,
  command: SteadyGrowthCommand | TranscendentEmbryoTransformationCommand,
): ProjectDocument {
  const located = locateBiome(document, catalog, command);
  const occurrence = requireOccurrence(located.plan, command.outcome.owner.occurrenceId, command);
  const source = command.outcome.source;
  if (command.kind === 'ReplaceSteadyGrowthTarget') {
    const target = command.targetTraitKey;
    if (target !== null && catalog.traits.byKey[target] === undefined)
      failCommand(command, `unknown trait ${target}`);
    const targets = withEntry(occurrence.steadyGrowthOutcomes, source, target);
    if (targets === occurrence.steadyGrowthOutcomes) return document;
    return updateOccurrence(
      document,
      located,
      withField(occurrence, 'steadyGrowthOutcomes', targets),
    );
  }
  let value = command.value;
  if (value !== null) {
    try {
      value = normalizeAuthoredTranscendentEmbryoOutcome(catalog, value);
    } catch (error) {
      failCommand(
        command,
        error instanceof Error ? error.message : 'transformation has invalid blessing values',
      );
    }
    if (
      catalog.chaos.blessings.byKey[value.blessingKey]?.operands.length !== 0 &&
      Object.keys(value.blessingValues).length === 0
    )
      failCommand(command, 'transformation must provide complete blessing values');
  }
  const blessings = withEntry(occurrence.transcendentEmbryoOutcomes, source, value);
  if (blessings === occurrence.transcendentEmbryoOutcomes) return document;
  return updateOccurrence(
    document,
    located,
    withField(occurrence, 'transcendentEmbryoOutcomes', blessings),
  );
}

/**
 * The document without any outcome of `source`: what a command that removes
 * the source (another pick that no longer gives Steady Growth, another rack
 * keepsake) does to the outcomes the source owned in every room.
 */
export function withoutTimedOutcomesOf(
  document: ProjectDocument,
  field: 'steadyGrowthOutcomes' | 'transcendentEmbryoOutcomes',
  source: string,
): ProjectDocument {
  let changed = false;
  const biomes = document.route.biomes.map((plan) => {
    if (plan.topology === null) return plan;
    let biomeChanged = false;
    const occurrences = plan.topology.occurrences.map((occurrence) => {
      const outcomes: Readonly<Record<string, unknown>> | undefined = occurrence[field];
      if (outcomes === undefined || !Object.hasOwn(outcomes, source)) return occurrence;
      biomeChanged = true;
      const { [source]: _removed, ...rest } = outcomes;
      void _removed;
      return withField(
        occurrence,
        field,
        (Object.keys(rest).length === 0
          ? undefined
          : Object.freeze(rest)) as RoomOccurrence[typeof field],
      );
    });
    if (!biomeChanged) return plan;
    changed = true;
    return Object.freeze({
      ...plan,
      topology: Object.freeze({ ...plan.topology, occurrences: Object.freeze(occurrences) }),
    });
  });
  return changed
    ? Object.freeze({
        ...document,
        route: Object.freeze({ ...document.route, biomes: Object.freeze(biomes) }),
      })
    : document;
}

function withEntry<Value extends string | AuthoredTranscendentEmbryoOutcome>(
  current: Readonly<Record<string, Value>> | undefined,
  source: string,
  value: Value | null,
): Readonly<Record<string, Value>> | undefined {
  if (value === null) {
    if (current === undefined || !Object.hasOwn(current, source)) return current;
    const { [source]: _removed, ...rest } = current;
    void _removed;
    return Object.keys(rest).length === 0 ? undefined : Object.freeze(rest);
  }
  if (current !== undefined && JSON.stringify(current[source]) === JSON.stringify(value))
    return current;
  return Object.freeze({ ...current, [source]: Object.freeze(value) as Value });
}

function withField<Field extends 'steadyGrowthOutcomes' | 'transcendentEmbryoOutcomes'>(
  occurrence: RoomOccurrence,
  field: Field,
  value: RoomOccurrence[Field],
): RoomOccurrence {
  const { [field]: _prior, ...rest } = occurrence;
  void _prior;
  return Object.freeze(value === undefined ? rest : { ...rest, [field]: value }) as RoomOccurrence;
}
