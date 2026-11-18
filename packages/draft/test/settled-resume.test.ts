import { describe, it, vi } from 'vitest';
import { expectSettledEditsEqualFreshWalks, settledResumeDrafts } from './support/settled-resume';

vi.mock('@run-planner/engine/authoring', async (importOriginal) =>
  (await import('./support/settled-edits')).withSettledEditCheck(await importOriginal()),
);

// The draft corpus lane checks every seed of `settledResumeDrafts`.
describe('Draft settled edits', () => {
  it.each(settledResumeDrafts.slice(0, 1))(
    '%s seed %i: every settled edit equals a fresh walk',
    expectSettledEditsEqualFreshWalks,
  );
});
