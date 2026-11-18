import { defineConfig, mergeConfig } from 'vitest/config';

import { sharedVitestConfig } from './vitest.shared';

const engineCorpusTestFiles = 'packages/planner-engine/test/engine-corpus/**/*.test.ts';

export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: {
      include: [engineCorpusTestFiles],
      globalSetup: ['./packages/planner-engine/test/engine-corpus/summary.ts'],
    },
  }),
);
