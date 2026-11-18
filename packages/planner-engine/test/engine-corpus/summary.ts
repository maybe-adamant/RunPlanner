import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import {
  corpusUpstreamEditFloors,
  emptyUpstreamEditCounts,
  upstreamEditShortfalls,
  type UpstreamEditCounts,
} from '../support/upstream-edit-counts';
import { ENGINE_CORPUS_SHARDS, engineCorpusEditsDirectory } from './lane';

/**
 * Clears the last run's counts, then checks the upstream precedence floors over
 * the whole corpus once every shard has recorded its edits.
 */
export default function setup(): () => void {
  rmSync(engineCorpusEditsDirectory, { recursive: true, force: true });
  return () => {
    const files = existsSync(engineCorpusEditsDirectory)
      ? readdirSync(engineCorpusEditsDirectory)
      : [];
    if (files.length < ENGINE_CORPUS_SHARDS) {
      console.log(
        `\nUpstream precedence floors not checked: ${files.length} of ${ENGINE_CORPUS_SHARDS} shards ran`,
      );
      return;
    }
    const applied = emptyUpstreamEditCounts();
    for (const file of files) {
      const shard = JSON.parse(
        readFileSync(join(engineCorpusEditsDirectory, file), 'utf8'),
      ) as UpstreamEditCounts;
      for (const kind of Object.keys(applied) as (keyof UpstreamEditCounts)[])
        applied[kind] += shard[kind];
    }
    console.log(`\nUpstream precedence edits applied: ${JSON.stringify(applied)}`);
    const shortfalls = upstreamEditShortfalls(applied, corpusUpstreamEditFloors);
    if (shortfalls.length > 0)
      throw new Error(`Upstream precedence edits below their floors:\n${shortfalls.join('\n')}`);
  };
}
