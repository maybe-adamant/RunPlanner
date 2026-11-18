import { expect } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { draftProject } from '../../src';
import { DRAFT_CORPUS_SPEC_COUNT, draftCorpusEntry } from '../draft-corpus/corpus';
import { settledEdits } from './settled-edits';

/**
 * Drafts that replace a door's reward after its room has been entered: the reward is drawn
 * when the door is created, so the edit settles from before that room. Seed 8 is the draft
 * the first resume check failed on.
 */
export const settledResumeDrafts = [
  ['D2 medium Hammer Artemis prefix 2', 8],
  ['D2 medium Hammer Artemis prefix 2', 2],
] as const;

function entryNamed(name: string) {
  for (let index = 0; index < DRAFT_CORPUS_SPEC_COUNT; index += 1) {
    const entry = draftCorpusEntry(index);
    if (entry.name === name) return entry;
  }
  throw new Error(`no corpus entry ${name}`);
}

/** Every edit the draft settles equals a fresh walk; the file mocks authoring with the check. */
export function expectSettledEditsEqualFreshWalks(name: string, seed: number): void {
  settledEdits.differing.length = 0;
  settledEdits.settled = 0;
  const entry = entryNamed(name);
  expect(draftProject(catalog, entry.base, entry.spec, seed).kind).toBe('drafted');
  expect(settledEdits.settled).toBeGreaterThan(100);
  expect(settledEdits.differing).toEqual([]);
}
