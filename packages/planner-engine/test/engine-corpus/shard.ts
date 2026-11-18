import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, it } from 'vitest';

import { equivalenceCorpus, type EquivalenceEntry } from '../equivalence/corpus';
import {
  expectChainEndComposesPreboss,
  expectPrefixComposesCompleteBiomes,
} from '../support/history-composition-paths';
import { expectIncrementalFoldMatchesSinglePass } from '../support/history-incremental-fold';
import { emptyUpstreamEditCounts, type UpstreamEditCounts } from '../support/upstream-edit-counts';
import { expectUpstreamPrecedence } from '../support/upstream-precedence';
import { ENGINE_CORPUS_SHARDS, engineCorpusEditsDirectory } from './lane';

/** The engine-wide walk and history witnesses over one equivalence corpus entry. */
function describeEngineCorpusEntry(entry: EquivalenceEntry, applied: UpstreamEditCounts): void {
  describe(entry.name, () => {
    it('edits inside or after a room leave its upstream walk unchanged', () =>
      expectUpstreamPrecedence(entry, applied));
    it('a queried history fold equals a single pass at every point', () =>
      expectIncrementalFoldMatchesSinglePass(entry));
    it('a complete biome composes the same events as a prefix', () =>
      expectPrefixComposesCompleteBiomes(entry));
    it('a plan ending inside the completion chain composes the Preboss as the complete path', () =>
      expectChainEndComposesPreboss(entry));
  });
}

/**
 * Every corpus entry of this shard; the upstream precedence edits it applied are recorded
 * for the lane's floors, which `summary.ts` checks once every shard has run.
 */
export function engineCorpusShard(shard: number): void {
  const applied = emptyUpstreamEditCounts();
  afterAll(() => {
    mkdirSync(engineCorpusEditsDirectory, { recursive: true });
    writeFileSync(join(engineCorpusEditsDirectory, `${shard}.json`), JSON.stringify(applied));
  });
  equivalenceCorpus()
    .filter((_, index) => index % ENGINE_CORPUS_SHARDS === shard)
    .forEach((entry) => describeEngineCorpusEntry(entry, applied));
}
