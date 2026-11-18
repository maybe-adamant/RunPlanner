import { describe, it } from 'vitest';

import { engineCorpusSample } from '../engine-corpus/sample';
import { expectIncrementalFoldMatchesSinglePass } from '../support/history-incremental-fold';

// The engine corpus lane runs the same witness over the whole equivalence corpus.
describe('incremental history fold', () => {
  it.each(engineCorpusSample().map((entry) => [entry.name, entry] as const))(
    '%s: a queried fold equals a single pass at every point',
    (_, entry) => expectIncrementalFoldMatchesSinglePass(entry),
  );
});
