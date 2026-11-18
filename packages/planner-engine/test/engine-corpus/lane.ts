import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

export const ENGINE_CORPUS_SHARDS = 8;

/** Uncommitted per-shard counts of the upstream precedence edits applied in the last lane run. */
export const engineCorpusEditsDirectory = join(
  repositoryRoot,
  'node_modules',
  '.cache',
  'run-planner-engine-corpus',
  'edits',
);
