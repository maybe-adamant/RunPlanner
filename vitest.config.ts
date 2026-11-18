import { defineConfig, mergeConfig } from 'vitest/config';

import { sharedVitestConfig } from './vitest.shared';

const performanceTestFile = 'apps/planner/test/product-loops/UnifiedBiomePerformance.test.ts';
const equivalenceTestFile = 'packages/planner-engine/test/equivalence/equivalence.test.ts';
const engineCorpusTestFiles = 'packages/planner-engine/test/engine-corpus/**/*.test.ts';
const draftCorpusTestFiles = 'packages/draft/test/draft-corpus/**/*.test.ts';
const runImportHeavyTestFiles = 'packages/run-import/test/heavy/**/*.test.ts';
const correctnessTestInclude = ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.{ts,tsx}'];

export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: {
      include: correctnessTestInclude,
      exclude: [
        performanceTestFile,
        equivalenceTestFile,
        engineCorpusTestFiles,
        draftCorpusTestFiles,
        runImportHeavyTestFiles,
      ],
    },
  }),
);
