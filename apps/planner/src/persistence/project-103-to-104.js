import { encodeProjectDocument, parseProjectDocument } from '@run-planner/engine/authored-project';
import {
  dropAutomaticRewardRows,
  dropRouteExcludedObjects,
  dropUnduplicableSeaStarDuplicates,
  dropUnhostedResourcePlacements,
  liftSourceTimedOutcomes,
  placeTimedOutcomesAtLandings,
  recoverLegacyTimedOutcomes,
  settleProjectFills,
  settleProjectUpgrade,
} from '@run-planner/engine/project-migration';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';

export const SOURCE_SCHEMA_VERSION = 103;
export const OUTPUT_SCHEMA_VERSION = 104;
export const CATALOG_VERSION = '0.55.0-anvil-of-fates';
/** Schema 103 closed at revision 5; a later one comes from an unknown build. */
const FINAL_SOURCE_SCHEMA_REVISION = 5;
/** From this 103 revision every reached stock slot and position is stored. */
const BLANKS_FILLED_REVISION = 2;
/** Placement, recovery and upgrade settlement alternate at most this many times. */
const MAX_PASSES = 4;

function record(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${label} must be an object`);
  return value;
}

/**
 * The version lift: each Steady Growth target and Transcendent Embryo blessing
 * leaves the source that held it by cycle, returned beside the plan for
 * placement at its landing room.
 */
export function liftProjectDocument(value) {
  const source = record(value, 'project document');
  if (source.schemaVersion !== SOURCE_SCHEMA_VERSION)
    throw new Error(
      `schema 103 -> 104 migration expects schema 103, received ${String(source.schemaVersion)}`,
    );
  if (source.catalogVersion !== CATALOG_VERSION)
    throw new Error(
      `schema 103 -> 104 migration expects catalog ${CATALOG_VERSION}, received ${String(source.catalogVersion)}`,
    );
  const revision = source.schemaRevision ?? 0;
  if (!Number.isInteger(revision) || revision > FINAL_SOURCE_SCHEMA_REVISION)
    throw new Error(
      `Project schema 103.${String(revision)} is newer than schema 103's final revision ${FINAL_SOURCE_SCHEMA_REVISION}.`,
    );
  const copy = JSON.parse(JSON.stringify(source));
  delete copy.schemaRevision;
  const lifted = liftSourceTimedOutcomes({ ...copy, schemaVersion: OUTPUT_SCHEMA_VERSION });
  return { document: lifted.document, outcomes: lifted.outcomes, revision };
}

/** `run` on the plan, or undefined when it throws or faults. */
function attempt(run) {
  try {
    return run();
  } catch {
    return undefined;
  }
}

function settled(settle, project, catalog) {
  return attempt(() => {
    const result = settle({
      catalog,
      project,
      evaluate: (document) => simulateProjectAssembly(catalog, document),
    });
    return result.fault === undefined ? result.assembly.project : undefined;
  });
}

/** From these 103 revisions a plan holds no route-excluded Well or Pool, and no unhosted Fishing. */
const ROUTE_EXCLUDED_OBJECTS_DROPPED_REVISION = 3;
const UNHOSTED_RESOURCES_DROPPED_REVISION = 5;

/**
 * Schema 104: each Steady Growth target and Transcendent Embryo blessing moves
 * from its source, keyed by cycle, to the room where that cycle now lands. A
 * cycle that lands nowhere had no effect and is not kept.
 *
 * Once 104 is current the 102 -> 103 step keeps its bare lift, so this step
 * also does what that step did for a plan saved before 103: the pre-99
 * timed-outcome recovery and the upgrade settlement, alternating with
 * placement while settlement lets more land; a settlement that moves a
 * landing removes the outcome there, and placement puts it where it now lands.
 * State no plan can hold any more goes before anything is evaluated, and a
 * plan saved before 103.2 has its reached blanks filled.
 *
 * A plan whose sources hold no timed outcome and that does not decode keeps
 * the bare lift, for the loader to reject. One whose sources hold some cannot
 * keep them, so it fails here, as does an evaluation that throws while they
 * are placed.
 */
export function migrateProjectDocument(value, context) {
  return migrateProjectDocumentRecoveredBy(value, context, recoverLegacyTimedOutcomes);
}

/** The transform with its pre-99 timed-outcome recovery supplied. */
export function migrateProjectDocumentRecoveredBy(value, context, recoverLegacy) {
  const { catalog, legacyTimedOutcomes = [], saved } = context;
  const lifted = liftProjectDocument(value);
  const savedVersion = saved?.schemaVersion ?? SOURCE_SCHEMA_VERSION;
  const savedRevision = savedVersion < SOURCE_SCHEMA_VERSION ? 0 : lifted.revision;
  const outcomes = lifted.outcomes;
  let legacy = savedVersion < SOURCE_SCHEMA_VERSION ? legacyTimedOutcomes : [];
  const possible = withoutImpossibleState(lifted.document, catalog, savedRevision);
  let project;
  try {
    project = parseProjectDocument(JSON.stringify(possible), catalog);
  } catch (error) {
    if (outcomes.length === 0) return possible;
    throw new Error(
      `schema 103 -> 104 migration cannot place the plan's timed outcomes: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error },
    );
  }
  const place = () => {
    const placement = placeTimedOutcomesAtLandings({ catalog, project, outcomes });
    project = placement.project;
    return placement.placed;
  };
  const recover = () => {
    if (legacy.length === 0) return 0;
    const recovery = attempt(() => recoverLegacy({ catalog, project, outcomes: legacy }));
    if (recovery === undefined || recovery.fault !== undefined) return 0;
    project = recovery.project;
    legacy = recovery.dropped
      .filter(({ reason }) => reason === 'unlanded')
      .map(({ legacy: outcome }) => outcome);
    return recovery.recovered.length;
  };
  place();
  if (savedVersion < SOURCE_SCHEMA_VERSION) {
    recover();
    for (let pass = 0; pass < MAX_PASSES; pass += 1) {
      const upgraded = settled(settleProjectUpgrade, project, catalog);
      if (upgraded === undefined) break;
      const changed = upgraded !== project;
      project = upgraded;
      if (place() + recover() === 0 && !changed) break;
    }
  }
  if (savedRevision < BLANKS_FILLED_REVISION) {
    const filled = settled(settleProjectFills, project, catalog);
    if (filled !== undefined) {
      project = filled;
      place();
    }
  }
  return JSON.parse(encodeProjectDocument(project));
}

/** The raw plan without the state its saved revision could still hold and no plan may. */
function withoutImpossibleState(document, catalog, revision) {
  const objects =
    revision < ROUTE_EXCLUDED_OBJECTS_DROPPED_REVISION
      ? dropRouteExcludedObjects(document, catalog)
      : document;
  const resources =
    revision < UNHOSTED_RESOURCES_DROPPED_REVISION
      ? dropUnhostedResourcePlacements(objects)
      : objects;
  return dropUnduplicableSeaStarDuplicates(dropAutomaticRewardRows(resources, catalog), catalog);
}

/** From 104.1 a boss-area tool target needs its previous-run flag; the loader adds it to an earlier plan. */
export { forcePlacedToolPointsByPreviousRuns } from '@run-planner/engine/project-migration';
