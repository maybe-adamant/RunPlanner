import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { ProjectDocument } from '@run-planner/engine/authored-project';
import type {
  LegacyTimedOutcome,
  LegacyTimedOutcomeRecovery,
  SourceTimedOutcome,
} from '@run-planner/engine/project-migration';

export const SOURCE_SCHEMA_VERSION: 104;
export const OUTPUT_SCHEMA_VERSION: 105;
export const CATALOG_VERSION: string;
export function liftProjectDocument(value: unknown): {
  readonly document: unknown;
  readonly outcomes: readonly SourceTimedOutcome[];
};
export function migrateProjectDocument(
  value: unknown,
  context: {
    readonly catalog: Catalog;
    readonly legacyTimedOutcomes?: readonly LegacyTimedOutcome[];
    /** The schema the plan was saved at, before any step ran. */
    readonly saved?: { readonly schemaVersion: number; readonly schemaRevision?: number };
  },
): unknown;
export function migrateProjectDocumentRecoveredBy(
  value: unknown,
  context: {
    readonly catalog: Catalog;
    readonly legacyTimedOutcomes?: readonly LegacyTimedOutcome[];
    readonly saved?: { readonly schemaVersion: number; readonly schemaRevision?: number };
  },
  recover: (options: {
    readonly catalog: Catalog;
    readonly project: ProjectDocument;
    readonly outcomes: readonly LegacyTimedOutcome[];
  }) => LegacyTimedOutcomeRecovery,
): unknown;
export function forcePlacedToolPointsByPreviousRuns(document: unknown, catalog: Catalog): unknown;
export function standShrinesOffLostAnchors(document: unknown, catalog: Catalog): unknown;
