import { afterAll, describe, expect, it } from 'vitest';

import { engineCorpusSample, sampleUpstreamEditFloors } from '../engine-corpus/sample';
import { emptyUpstreamEditCounts, upstreamEditShortfalls } from '../support/upstream-edit-counts';
import { expectUpstreamPrecedence } from '../support/upstream-precedence';

// The engine corpus lane runs the same witness over the whole equivalence corpus.
describe('upstream precedence', () => {
  const applied = emptyUpstreamEditCounts();
  afterAll(() => expect(upstreamEditShortfalls(applied, sampleUpstreamEditFloors)).toEqual([]));

  it.each(engineCorpusSample().map((entry) => [entry.name, entry] as const))(
    '%s: edits inside or after a room leave its upstream walk unchanged',
    (_, entry) => expectUpstreamPrecedence(entry, applied),
  );
});
