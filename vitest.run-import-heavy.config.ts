import { defineConfig, mergeConfig } from 'vitest/config';

import { sharedVitestConfig } from './vitest.shared';

const runImportHeavyTestFiles = 'packages/run-import/test/heavy/**/*.test.ts';

// Whole-run imports outlast the shared watchdog under a loaded gate machine.
export const runImportHeavyTimeoutMs = 600_000;

export default mergeConfig(
  sharedVitestConfig,
  defineConfig({
    test: {
      include: [runImportHeavyTestFiles],
      testTimeout: runImportHeavyTimeoutMs,
      hookTimeout: runImportHeavyTimeoutMs,
    },
  }),
);
