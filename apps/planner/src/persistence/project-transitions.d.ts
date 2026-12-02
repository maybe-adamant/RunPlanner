import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { LegacyTimedOutcome } from '@run-planner/engine/project-migration';

/**
 * What a step may know beyond the document: its plan name before 98, the
 * catalog it opens against, the timed outcomes a save before 99 held and the
 * schema and revision the plan was saved at.
 */
export interface ProjectTransitionContext {
  readonly name?: string;
  readonly catalog: Catalog;
  readonly legacyTimedOutcomes?: readonly LegacyTimedOutcome[];
  readonly saved?: { readonly schemaVersion: number; readonly schemaRevision?: number };
}

export interface ProjectTransitionStep {
  readonly SOURCE_SCHEMA_VERSION: number;
  readonly OUTPUT_SCHEMA_VERSION: number;
  readonly CATALOG_VERSION: string;
  migrateProjectDocument(value: unknown, context: ProjectTransitionContext): unknown;
}

export const PROJECT_TRANSITION_STEPS: readonly ProjectTransitionStep[];
