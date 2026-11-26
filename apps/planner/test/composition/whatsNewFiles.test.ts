import { describe, expect, it } from 'vitest';

import { whatsNewFiles } from '@planner/composition/whatsNewFiles';

describe("bundled What's new files", () => {
  it('bundles the running UNRELEASED.md from the whats-new folder', () => {
    expect(
      Object.keys(whatsNewFiles).some((path) => path.endsWith('whats-new/UNRELEASED.md')),
    ).toBe(true);
  });
});
