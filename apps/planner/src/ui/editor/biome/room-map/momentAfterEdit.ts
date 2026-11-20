import type { RoomMoment } from '@planner/projections/timelineSequence';
import { timelineMomentKey } from '@planner/projections/timelineSequence';

/**
 * Where an edit was made: a gap (a new action goes in after the moment that ends there) or a
 * placed row (its verb replaced in place). `moment` names the strip moment the gap was opened
 * from, where one was selected.
 */
export type TimelineEditPosition =
  | { readonly kind: 'gap'; readonly index: number; readonly moment?: string }
  | { readonly kind: 'row'; readonly rowKey: string };

/** One edit as it was made: the moments before it, where it was made, and whether at the frontier. */
export interface MomentEdit {
  readonly before: readonly RoomMoment[];
  readonly at: TimelineEditPosition;
  /** Made at the walk's frontier, where the plan currently ends. */
  readonly frontier: boolean;
}

/** The moment an edit was made at, among the moments before it. */
export function editedMoment(
  before: readonly RoomMoment[],
  at: TimelineEditPosition,
): string | undefined {
  if (at.kind === 'row') {
    const key = timelineMomentKey.action(at.rowKey);
    return (
      before.find((moment) => moment.key === key)?.key ??
      before.find((moment) => moment.row === at.rowKey)?.key
    );
  }
  const selected = before.find((moment) => moment.key === at.moment);
  if (selected?.gap === at.index) return selected.key;
  // The gap opens after the last moment that ends at it.
  return (
    before.findLast((moment) => moment.gap === at.index)?.key ??
    before.findLast((moment) => moment.gap !== undefined && moment.gap <= at.index)?.key
  );
}

/**
 * The nearest moment at or before `key` in `before` that `after` still has; with none, the first
 * moment `after` has.
 */
export function survivingMoment(
  before: readonly RoomMoment[],
  key: string,
  after: readonly RoomMoment[],
): string | undefined {
  const kept = new Set(after.map((moment) => moment.key));
  if (kept.has(key)) return key;
  const index = before.findIndex((moment) => moment.key === key);
  for (let earlier = index - 1; earlier >= 0; earlier -= 1) {
    const candidate = before[earlier]!.key;
    if (kept.has(candidate)) return candidate;
  }
  return after[0]?.key;
}

/**
 * The moment selected once an edit's rebuild lands: the edited moment, found again by its key
 * (or the nearest earlier one that survives). It moves on one moment only when the edit was made
 * at the frontier and the moment right after it is new; a repair earlier in the room stays.
 */
export function momentAfterEdit(
  edit: MomentEdit,
  after: readonly RoomMoment[],
): string | undefined {
  const edited = editedMoment(edit.before, edit.at);
  const resolved =
    edited === undefined ? after.at(0)?.key : survivingMoment(edit.before, edited, after);
  if (resolved === undefined || !edit.frontier) return resolved;
  const known = new Set(edit.before.map((moment) => moment.key));
  const next = after[after.findIndex((moment) => moment.key === resolved) + 1];
  return next !== undefined && !known.has(next.key) ? next.key : resolved;
}
