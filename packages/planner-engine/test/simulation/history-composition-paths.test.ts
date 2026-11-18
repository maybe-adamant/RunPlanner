import { describe, it } from 'vitest';

import { engineCorpusSample } from '../engine-corpus/sample';
import {
  expectChainEndComposesPreboss,
  expectPrefixComposesCompleteBiomes,
} from '../support/history-composition-paths';

// The engine corpus lane runs the same witnesses over the whole equivalence corpus.
describe('history composition paths', () => {
  const sample = engineCorpusSample().map((entry) => [entry.name, entry] as const);

  it.each(sample)('%s: a complete biome composes the same events as a prefix', (_, entry) =>
    expectPrefixComposesCompleteBiomes(entry),
  );

  it.each(sample)(
    '%s: a plan ending inside the completion chain composes the Preboss as the complete path',
    (_, entry) => expectChainEndComposesPreboss(entry),
  );
});
