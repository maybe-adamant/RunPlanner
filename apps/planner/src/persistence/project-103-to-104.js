export const SOURCE_SCHEMA_VERSION = 103;
export const OUTPUT_SCHEMA_VERSION = 104;
export const CATALOG_VERSION = '0.55.0-anvil-of-fates';
/** Schema 103 closed at revision 5; a later one comes from an unknown build. */
const FINAL_SOURCE_SCHEMA_REVISION = 5;

function record(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${label} must be an object`);
  return value;
}

/**
 * The version lift alone. Schema 104 moves each Steady Growth target and
 * Transcendent Embryo blessing from its source, keyed by cycle, to the room
 * where that cycle lands; once 105 is current the 104 -> 105 step does that
 * work, with the timed-outcome recovery, upgrade settlement and fills this
 * step ran for older plans, reading the schema the plan was saved at. The
 * lifted plan keeps its cycles on their sources for it.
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
  return { ...copy, schemaVersion: OUTPUT_SCHEMA_VERSION };
}

export function migrateProjectDocument(value) {
  return liftProjectDocument(value);
}
