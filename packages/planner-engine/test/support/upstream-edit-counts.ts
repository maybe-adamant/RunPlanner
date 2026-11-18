/** The upstream precedence witness counts the edits it applies, by kind. */
export type UpstreamEditKind =
  | 'ownAction'
  | 'laterActions'
  | 'resourceTarget'
  | 'planEnd'
  | 'laterBoardTarget'
  | 'laterSideTarget'
  | 'timedOutcome';
export type UpstreamEditCounts = Record<UpstreamEditKind, number>;

export function emptyUpstreamEditCounts(): UpstreamEditCounts {
  return {
    ownAction: 0,
    laterActions: 0,
    resourceTarget: 0,
    planEnd: 0,
    laterBoardTarget: 0,
    laterSideTarget: 0,
    timedOutcome: 0,
  };
}

/** The fewest edits of each kind applied, so each is exercised rather than only refused. */
export type UpstreamEditFloors = Readonly<UpstreamEditCounts>;

/** Over the whole equivalence corpus. */
export const corpusUpstreamEditFloors: UpstreamEditFloors = {
  ownAction: 701,
  laterActions: 701,
  resourceTarget: 801,
  planEnd: 2601,
  laterBoardTarget: 101,
  laterSideTarget: 71,
  // The scheduled checkpoint lands seven Steady Growth and four Embryo intervals.
  timedOutcome: 11,
};

/** Each edit kind applied fewer times than its floor, with its count. */
export function upstreamEditShortfalls(
  applied: UpstreamEditCounts,
  floors: UpstreamEditFloors,
): string[] {
  return (Object.keys(floors) as UpstreamEditKind[])
    .filter((kind) => applied[kind] < floors[kind])
    .map((kind) => `${kind}: ${applied[kind]} applied, at least ${floors[kind]} expected`);
}
