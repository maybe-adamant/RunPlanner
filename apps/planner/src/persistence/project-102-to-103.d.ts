import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { LegacyTimedOutcome } from '@run-planner/engine/project-migration';

export const SOURCE_SCHEMA_VERSION: 102;
export const OUTPUT_SCHEMA_VERSION: 103;
export const CATALOG_VERSION: string;
export function liftProjectDocument(value: unknown, catalog?: Catalog): unknown;
export function migrateProjectDocument(
  value: unknown,
  context: {
    readonly catalog: Catalog;
    readonly legacyTimedOutcomes?: readonly LegacyTimedOutcome[];
  },
): unknown;

export function dropRouteExcludedObjects(document: unknown, catalog: Catalog): unknown;
export function dropUnhostedResourcePlacements(document: unknown): unknown;
export function dropAutomaticRewardRows(document: unknown, catalog: Catalog): unknown;
export function dropUnduplicableSeaStarDuplicates(document: unknown, catalog: Catalog): unknown;
