import { describe, it, vi } from 'vitest';
import { expectSettledEditsEqualFreshWalks, settledResumeDrafts } from '../support/settled-resume';

vi.mock('@run-planner/engine/authoring', async (importOriginal) =>
  (await import('../support/settled-edits')).withSettledEditCheck(await importOriginal()),
);

describe('Draft settled edits', () => {
  it.each(settledResumeDrafts)(
    '%s seed %i: every settled edit equals a fresh walk',
    expectSettledEditsEqualFreshWalks,
  );
});
