import { encodeProjectDocument, parseProjectDocument } from '@run-planner/engine/authored-project';
import {
  dropAutomaticRewardRows,
  dropRouteExcludedObjects,
  dropUnduplicableSeaStarDuplicates,
  dropUnhostedResourcePlacements,
  liftDevotionPairs,
  liftSourceTimedOutcomes,
  placeTimedOutcomesAtLandings,
  recoverLegacyTimedOutcomes,
  settleProjectFills,
  settleProjectUpgrade,
  stampRoomActionItemContent,
  standShrinesOffLostAnchors,
} from '@run-planner/engine/project-migration';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';

export const SOURCE_SCHEMA_VERSION = 104;
export const OUTPUT_SCHEMA_VERSION = 105;
export const CATALOG_VERSION = '0.55.0-anvil-of-fates';
/** Schema 104 closed at revision 11; a later one comes from an unknown build. */
const FINAL_SOURCE_SCHEMA_REVISION = 11;
/** From this 103 revision every reached stock slot and position is stored. */
const BLANKS_FILLED_REVISION = 2;
/** From these 103 revisions a plan holds no route-excluded Well or Pool, and no unhosted Fishing. */
const ROUTE_EXCLUDED_OBJECTS_DROPPED_REVISION = 3;
const UNHOSTED_RESOURCES_DROPPED_REVISION = 5;
/** Placement, recovery and upgrade settlement alternate at most this many times. */
const MAX_PASSES = 4;

function record(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${label} must be an object`);
  return value;
}

/**
 * The version lift: a Trial's gods become one unordered pair and its pickups
 * take their structural roles (see the engine's `liftDevotionPairs`). A plan
 * lifted from before 104 still holds its Steady Growth targets and Embryo
 * blessings on their sources by cycle; they leave the plan here and are
 * returned beside it for placement at their landing rooms.
 */
export function liftProjectDocument(value) {
  const source = record(value, 'project document');
  if (source.schemaVersion !== SOURCE_SCHEMA_VERSION)
    throw new Error(
      `schema 104 -> 105 migration expects schema 104, received ${String(source.schemaVersion)}`,
    );
  if (source.catalogVersion !== CATALOG_VERSION)
    throw new Error(
      `schema 104 -> 105 migration expects catalog ${CATALOG_VERSION}, received ${String(source.catalogVersion)}`,
    );
  const revision = source.schemaRevision ?? 0;
  if (!Number.isInteger(revision) || revision > FINAL_SOURCE_SCHEMA_REVISION)
    throw new Error(
      `Project schema 104.${String(revision)} is newer than schema 104's final revision ${FINAL_SOURCE_SCHEMA_REVISION}.`,
    );
  const copy = JSON.parse(JSON.stringify(source));
  delete copy.schemaRevision;
  const paired = liftDevotionPairs({ ...copy, schemaVersion: OUTPUT_SCHEMA_VERSION });
  return liftSourceTimedOutcomes(paired);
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

/**
 * Schema 105: a Trial stores its gods as a pair, and its Timeline, not its
 * payload, says which it takes. Every pick and outcome a 104 plan held stays.
 *
 * A plan saved before 104 also gets the work the 103 -> 104 step did while
 * 104 was current, which that step can no longer do since it cannot decode
 * its own result: each Steady Growth target and Transcendent Embryo blessing
 * moves to the room where its cycle lands, evaluating the plan as each placed
 * outcome lets the walk reach the next, and a cycle no landing reaches had no
 * effect and is not kept. A plan saved before 103 also has its pre-99 timed
 * outcomes recovered and is upgrade-settled, alternating with placement, and
 * its Trial rows, which the 102 -> 103 step could not stamp, stamped; one
 * saved before 103.2 has its reached blanks filled. State no plan can hold any
 * more goes before anything is evaluated.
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
  if (savedVersion >= SOURCE_SCHEMA_VERSION) return lifted.document;
  // The 103 revision the plan was saved at; a plan saved earlier has every 103 change to make.
  const savedRevision = savedVersion < 103 ? 0 : (saved?.schemaRevision ?? 0);
  const outcomes = lifted.outcomes;
  let legacy = savedVersion < 103 ? legacyTimedOutcomes : [];
  const possible = withoutImpossibleState(lifted.document, catalog, savedRevision);
  // The 105.1 load step's Shrine release, here since this step decodes the plan first.
  const released = standShrinesOffLostAnchors(
    savedVersion < 103 ? stampRoomActionItemContent(possible, catalog) : possible,
    catalog,
  );
  let project;
  try {
    project = parseProjectDocument(JSON.stringify(released), catalog);
  } catch (error) {
    if (outcomes.length === 0) return possible;
    throw new Error(
      `schema 104 -> 105 migration cannot place the plan's timed outcomes: ${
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
  if (savedVersion < 103) {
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

/** The raw plan without the state its saved 103 revision could still hold and no plan may. */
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
/** From 105.1 no Shrine stands on an anchor its room no longer lists; the loader releases it in an earlier plan. */
export { standShrinesOffLostAnchors } from '@run-planner/engine/project-migration';
