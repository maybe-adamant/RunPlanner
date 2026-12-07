import {
  parseProjectDocument,
  PROJECT_DOCUMENT_SCHEMA_REVISION,
  PROJECT_DOCUMENT_SCHEMA_VERSION,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import { PROJECT_TRANSITION_STEPS } from './project-transitions.js';
import {
  forcePlacedToolPointsByPreviousRuns,
  standShrinesOffLostAnchors,
} from './project-104-to-105.js';
import {
  dropAutomaticRewardRows,
  dropRouteExcludedObjects,
  dropUnduplicableSeaStarDuplicates,
  dropUnhostedResourcePlacements,
} from './project-102-to-103.js';
import {
  CATALOG_VERSION as LEGACY_TIMED_OUTCOMES_CATALOG_VERSION,
  SOURCE_SCHEMA_VERSION as LEGACY_TIMED_OUTCOMES_SCHEMA_VERSION,
  readLegacyTimedOutcomes,
} from './project-98-to-99.js';

export const PROJECT_DOCUMENT_SCHEMA_SUPPORT_FLOOR = 86 as const;

/** The project schema majors this loader opens, inclusive, and the newest major's revision. */
export const LOADABLE_PROJECT_SCHEMAS = Object.freeze({
  oldest: PROJECT_DOCUMENT_SCHEMA_SUPPORT_FLOOR,
  newest: PROJECT_DOCUMENT_SCHEMA_VERSION,
  newestRevision: PROJECT_DOCUMENT_SCHEMA_REVISION,
});

export interface ProjectDocumentIdentity {
  readonly catalogVersion: string;
  readonly schemaVersion: number;
}

/** What a transition may know about the document beyond its content. */
export interface ProjectMigrationContext {
  /** The plan's name before the project carried one. */
  readonly name?: string;
  /** The timed outcomes a save before 99 held by the phase they landed at. */
  readonly legacyTimedOutcomes?: ReturnType<typeof readLegacyTimedOutcomes>;
  /** The schema and revision the plan was saved at, before any step ran. */
  readonly saved?: { readonly schemaVersion: number; readonly schemaRevision?: number };
}

export interface ProjectDocumentTransition {
  readonly source: ProjectDocumentIdentity;
  readonly target: ProjectDocumentIdentity;
  readonly migrate: (document: unknown, context: ProjectMigrationContext) => unknown;
}

export interface LoadProjectDocumentOptions {
  /** Names a document saved before projects carried a name: its file's stem, when known. */
  readonly legacyName?: string;
}

export interface ProjectMigrationProvenance {
  readonly sourceCatalogVersion: string;
  readonly sourceSchemaVersion: number;
  readonly targetCatalogVersion: string;
  readonly targetSchemaVersion: number;
}

export interface LoadedProjectDocument {
  readonly migrationProvenance: readonly ProjectMigrationProvenance[];
  readonly project: ProjectDocument;
}

/** The registered transitions, each opening against the catalog the document loads under. */
function productionTransitions(catalog: Catalog): readonly ProjectDocumentTransition[] {
  return PROJECT_TRANSITION_STEPS.map((step) =>
    Object.freeze({
      source: Object.freeze({
        catalogVersion: step.CATALOG_VERSION,
        schemaVersion: step.SOURCE_SCHEMA_VERSION,
      }),
      target: Object.freeze({
        catalogVersion: step.CATALOG_VERSION,
        schemaVersion: step.OUTPUT_SCHEMA_VERSION,
      }),
      migrate: (document: unknown, context: ProjectMigrationContext) =>
        step.migrateProjectDocument(document, { ...context, catalog }),
    }),
  );
}

const noMigrations: readonly ProjectMigrationProvenance[] = Object.freeze([]);

export function loadProjectDocument(
  json: string,
  catalog: Catalog,
  options: LoadProjectDocumentOptions = {},
): LoadedProjectDocument {
  const parsed = parseJson(json);
  const envelope = inspectEnvelope(parsed);
  if (envelope === undefined) {
    return currentProject(json, catalog);
  }

  if (envelope.schemaVersion === PROJECT_DOCUMENT_SCHEMA_VERSION) {
    const revision = (parsed as Record<string, unknown>).schemaRevision;
    if (typeof revision === 'number' && revision > PROJECT_DOCUMENT_SCHEMA_REVISION) {
      throw new Error(
        `Project schema ${envelope.schemaVersion}.${revision} is newer than supported schema ${PROJECT_DOCUMENT_SCHEMA_VERSION}.${PROJECT_DOCUMENT_SCHEMA_REVISION}.`,
      );
    }
    return currentProject(json, catalog, typeof revision === 'number' ? revision : 0);
  }

  if (envelope.schemaVersion < PROJECT_DOCUMENT_SCHEMA_SUPPORT_FLOOR) {
    throw new Error(
      `Project schema ${envelope.schemaVersion} is older than the supported schema floor ${PROJECT_DOCUMENT_SCHEMA_SUPPORT_FLOOR}.`,
    );
  }
  if (envelope.schemaVersion > PROJECT_DOCUMENT_SCHEMA_VERSION) {
    throw new Error(
      `Project schema ${envelope.schemaVersion} is newer than supported schema ${PROJECT_DOCUMENT_SCHEMA_VERSION}.`,
    );
  }

  // Each transition leaves its source major's revision behind.
  const transitions = productionTransitions(catalog);
  const savedRevision = (parsed as Record<string, unknown>).schemaRevision;
  const saved = Object.freeze({
    schemaVersion: envelope.schemaVersion,
    schemaRevision: typeof savedRevision === 'number' ? savedRevision : 0,
  });
  const context =
    options.legacyName === undefined ? { saved } : { saved, name: options.legacyName };
  // A plan saved before 99 kept its timed outcomes by the phase they landed at:
  // they are read in their schema 98 shape and recovered by the 104 -> 105 step.
  const legacyIdentity = Object.freeze({
    catalogVersion: LEGACY_TIMED_OUTCOMES_CATALOG_VERSION,
    schemaVersion: LEGACY_TIMED_OUTCOMES_SCHEMA_VERSION,
  });
  const atLegacy =
    envelope.schemaVersion < LEGACY_TIMED_OUTCOMES_SCHEMA_VERSION
      ? applyProjectDocumentTransitions({
          document: parsed,
          source: envelope,
          target: legacyIdentity,
          transitions,
          context,
        })
      : { document: parsed, migrationProvenance: noMigrations };
  const legacyTimedOutcomes =
    envelope.schemaVersion <= LEGACY_TIMED_OUTCOMES_SCHEMA_VERSION
      ? readLegacyTimedOutcomes(atLegacy.document)
      : [];
  const legacyContext =
    legacyTimedOutcomes.length === 0 ? context : { ...context, legacyTimedOutcomes };
  const migrated = applyProjectDocumentTransitions({
    document: atLegacy.document,
    source:
      envelope.schemaVersion < LEGACY_TIMED_OUTCOMES_SCHEMA_VERSION ? legacyIdentity : envelope,
    target: Object.freeze({
      catalogVersion: catalog.version,
      schemaVersion: PROJECT_DOCUMENT_SCHEMA_VERSION,
    }),
    transitions,
    context: legacyContext,
  });
  // A migrated plan lands at the major's first revision.
  const migratedJson = JSON.stringify(loadSteps(migrated.document, catalog, saved));
  if (migratedJson === undefined) {
    throw new Error('Project migration result must be JSON serializable.');
  }
  return Object.freeze({
    migrationProvenance: Object.freeze([
      ...atLegacy.migrationProvenance,
      ...migrated.migrationProvenance,
    ]),
    project: parseProjectDocument(migratedJson, catalog),
  });
}

export function applyProjectDocumentTransitions(options: {
  readonly document: unknown;
  readonly source: ProjectDocumentIdentity;
  readonly target: ProjectDocumentIdentity;
  readonly transitions: readonly ProjectDocumentTransition[];
  readonly context?: ProjectMigrationContext;
}): {
  readonly document: unknown;
  readonly migrationProvenance: readonly ProjectMigrationProvenance[];
} {
  let document = options.document;
  let currentIdentity = options.source;
  const migrationProvenance: ProjectMigrationProvenance[] = [];
  for (const transition of options.transitions) {
    if (!sameIdentity(currentIdentity, transition.source)) continue;
    document = transition.migrate(document, options.context ?? {});
    const target = inspectEnvelope(document);
    if (target === undefined || !sameIdentity(target, transition.target)) {
      throw new Error('Project migration did not produce its declared target identity.');
    }
    migrationProvenance.push(
      Object.freeze({
        sourceCatalogVersion: currentIdentity.catalogVersion,
        sourceSchemaVersion: currentIdentity.schemaVersion,
        targetCatalogVersion: target.catalogVersion,
        targetSchemaVersion: target.schemaVersion,
      }),
    );
    currentIdentity = target;
    if (sameIdentity(currentIdentity, options.target)) {
      return Object.freeze({
        document,
        migrationProvenance: Object.freeze(migrationProvenance),
      });
    }
  }

  throw new Error(
    `Project schema ${options.source.schemaVersion} with catalog ${options.source.catalogVersion} has no supported migration.`,
  );
}

/** Schema 103's revisions dropped what follows from a plan saved before them. */
const REVISION_GATED_MAJOR = 103;
// From this 103 revision a plan holds no Well or Pool its route never spawns.
const ROUTE_EXCLUDED_OBJECTS_DROPPED_REVISION = 3;
// From this 103 revision a plan places no Fishing on the Q rooms that lost it.
const UNHOSTED_RESOURCES_DROPPED_REVISION = 5;

/**
 * State no plan can hold any more, removed on every load: a Well or Pool its
 * route never spawns (from a plan before 103.3), Fishing on a Q room that lost
 * it (before 103.5) and, at any revision, a pickup row for a reward role
 * granted with no pickup and a Sea Star copy of a reward that cannot duplicate.
 */
function dropImpossibleState(
  document: unknown,
  catalog: Catalog,
  saved: { readonly schemaVersion: number; readonly schemaRevision: number },
): unknown {
  const before = (revision: number) =>
    saved.schemaVersion < REVISION_GATED_MAJOR ||
    (saved.schemaVersion === REVISION_GATED_MAJOR && saved.schemaRevision < revision);
  const objects = before(ROUTE_EXCLUDED_OBJECTS_DROPPED_REVISION)
    ? dropRouteExcludedObjects(document, catalog)
    : document;
  const resources = before(UNHOSTED_RESOURCES_DROPPED_REVISION)
    ? dropUnhostedResourcePlacements(objects)
    : objects;
  return dropUnduplicableSeaStarDuplicates(dropAutomaticRewardRows(resources, catalog), catalog);
}

// From 104.1 a boss-area tool target needs its previous-run flag.
const PREVIOUS_RUN_TOOL_FLAGS_MAJOR = 104;
const PREVIOUS_RUN_TOOL_FLAGS_REVISION = 1;
// From 105.1 P_Reprieve01 lists no anchor, so no Shrine stands on its former one.
const LOST_SHRINE_ANCHORS_MAJOR = 105;
const LOST_SHRINE_ANCHORS_REVISION = 1;

/**
 * Every load step a plan's saved schema calls for: the impossible state it
 * drops, from before 104.1 the previous-run tool flags its boss-area Shovel
 * and Pickaxe targets relied on without saying so, and from before 105.1 each
 * Shrine on an anchor its room lost released, with the sales it can no longer
 * make. That last step decodes the plan, so it runs once the others made it
 * decodable.
 */
function loadSteps(
  document: unknown,
  catalog: Catalog,
  saved: { readonly schemaVersion: number; readonly schemaRevision: number },
): unknown {
  const before = (major: number, revision: number) =>
    saved.schemaVersion < major ||
    (saved.schemaVersion === major && saved.schemaRevision < revision);
  const possible = dropImpossibleState(document, catalog, saved);
  const flagged = before(PREVIOUS_RUN_TOOL_FLAGS_MAJOR, PREVIOUS_RUN_TOOL_FLAGS_REVISION)
    ? forcePlacedToolPointsByPreviousRuns(possible, catalog)
    : possible;
  return before(LOST_SHRINE_ANCHORS_MAJOR, LOST_SHRINE_ANCHORS_REVISION)
    ? standShrinesOffLostAnchors(flagged, catalog)
    : flagged;
}

function currentProject(
  json: string,
  catalog: Catalog,
  schemaRevision = PROJECT_DOCUMENT_SCHEMA_REVISION,
): LoadedProjectDocument {
  return Object.freeze({
    migrationProvenance: noMigrations,
    project: parseProjectDocument(
      JSON.stringify(
        loadSteps(parseJson(json), catalog, {
          schemaVersion: PROJECT_DOCUMENT_SCHEMA_VERSION,
          schemaRevision,
        }),
      ),
      catalog,
    ),
  });
}

function parseJson(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    throw new Error('$: must be valid JSON');
  }
}

function inspectEnvelope(value: unknown): ProjectDocumentIdentity | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.schemaVersion !== 'number' || !Number.isInteger(record.schemaVersion)) {
    return undefined;
  }
  if (typeof record.catalogVersion !== 'string') return undefined;
  return Object.freeze({
    catalogVersion: record.catalogVersion,
    schemaVersion: record.schemaVersion,
  });
}

function sameIdentity(left: ProjectDocumentIdentity, right: ProjectDocumentIdentity): boolean {
  return left.schemaVersion === right.schemaVersion && left.catalogVersion === right.catalogVersion;
}
