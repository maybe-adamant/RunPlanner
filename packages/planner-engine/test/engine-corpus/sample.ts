import { equivalenceCorpus, type EquivalenceEntry } from '../equivalence/corpus';
import type { UpstreamEditFloors } from '../support/upstream-edit-counts';

/**
 * The fixed sample of the equivalence corpus the everyday engine lane walks the engine
 * corpus witnesses over: one entry per route family, chosen so every upstream precedence
 * edit kind applies, a Hub board, a side room and a timed outcome included.
 */
const sampleNames = [
  'checkpoint/underworld-fgh',
  'execution/underworld-start-g-rivals-boss',
  'underworld/underworldFRerollsProject',
  'execution/underworld-f-switches',
  'underworld/createFConversionFrontierProject(GiftDrop)',
  'checkpoint/nemesis-h-fields',
  'checkpoint/surface-no',
  'checkpoint/surface-n-story-board',
  'checkpoint/surface-n-entry-frontier-resolved',
  'checkpoint/surface-p-steady-growth-shrine-frontier',
  'execution/dream-start-n-opening',
  'fresh-file/hFieldsIssues/00',
] as const;

export function engineCorpusSample(): readonly EquivalenceEntry[] {
  const corpus = equivalenceCorpus();
  return sampleNames.map((name) => {
    const entry = corpus.find((candidate) => candidate.name === name);
    if (entry === undefined) throw new Error(`no equivalence corpus entry ${name}`);
    return entry;
  });
}

/** Over the sample, every edit kind applies at least once. */
export const sampleUpstreamEditFloors: UpstreamEditFloors = {
  ownAction: 1,
  laterActions: 1,
  resourceTarget: 1,
  planEnd: 1,
  laterBoardTarget: 1,
  laterSideTarget: 1,
  timedOutcome: 1,
};
