import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { ProjectDocument } from '@run-planner/engine/authored-project';
import { projectFromRunRecord, RunImportWalk, type RunImport } from '../../src/import';
import type { RoomSearchOptions } from '../../src/room-moves';
import type { RunRecord } from '../../src/run-record';

/** One authored edit into a record room the walk's turn had already passed. */
export interface LateEdit {
  readonly turn: number;
  /** The last record room visiting the edited occurrence, or the source of an offered door. */
  readonly roomIndex: number;
  readonly occurrenceId: string;
  readonly command: string;
}

const serialized = new WeakMap<object, string>();
const serialize = (part: object) => {
  let text = serialized.get(part);
  if (text === undefined) serialized.set(part, (text = JSON.stringify(part)));
  return text;
};

/**
 * Each occurrence and source-keyed decision of a project, serialized, by the
 * occurrence it belongs to; settlement may rebuild an unchanged part.
 */
function ownedParts(project: ProjectDocument): Map<string, string[]> {
  const parts = new Map<string, string[]>();
  const add = (occurrenceId: string, part: object) =>
    parts.set(occurrenceId, [...(parts.get(occurrenceId) ?? []), serialize(part)]);
  for (const biome of project.route.biomes) {
    for (const occurrence of biome.topology?.occurrences ?? [])
      add(occurrence.occurrenceId, occurrence);
    for (const decision of biome.topology?.decisions ?? [])
      if ('sourceOccurrenceId' in decision) add(decision.sourceOccurrenceId, decision);
  }
  return parts;
}

/**
 * Imports a record observing every kept, non-probe edit: an edit that changes
 * an occurrence (or a decision its source owns) whose record visits all lie
 * before the walk's turn is late.
 */
export function importObservingLateEdits(
  catalog: Catalog,
  record: RunRecord,
  options?: RoomSearchOptions,
): { readonly imported: RunImport; readonly late: readonly LateEdit[] } {
  const proto = RunImportWalk.prototype as unknown as {
    apply: (this: RunImportWalk, command: { readonly kind: string }) => boolean;
    collectRequired: (this: RunImportWalk, occurrence: unknown) => boolean;
    probe: <Result>(this: RunImportWalk, run: () => Result) => Result;
  };
  const { apply, collectRequired, probe } = proto;
  const late: LateEdit[] = [];
  let probing = 0;
  proto.probe = function <Result>(this: RunImportWalk, run: () => Result): Result {
    probing += 1;
    try {
      return probe.call(this, run) as Result;
    } finally {
      probing -= 1;
    }
  };
  const observe = (walk: RunImportWalk, kind: string, edit: () => boolean) => {
    const before = probing === 0 ? ownedParts(walk.assembly.project) : undefined;
    const applied = edit();
    if (!applied || before === undefined) return applied;
    const turn = walk.turn;
    for (const [occurrenceId, parts] of ownedParts(walk.assembly.project)) {
      const previous = before.get(occurrenceId);
      if (
        previous !== undefined &&
        previous.length === parts.length &&
        parts.every((part, index) => part === previous[index])
      )
        continue;
      const visits = walk.occurrences.visitsOf(occurrenceId);
      const roomIndex =
        visits.length > 0
          ? visits[visits.length - 1]!
          : walk.occurrences.offeredDoor(occurrenceId)?.roomIndex;
      if (roomIndex !== undefined && roomIndex < turn)
        late.push({ turn, roomIndex, occurrenceId, command: kind });
    }
    return applied;
  };
  proto.apply = function (this: RunImportWalk, command) {
    return observe(this, command.kind, () => apply.call(this, command));
  };
  proto.collectRequired = function (this: RunImportWalk, occurrence) {
    return observe(this, 'collectRequired', () => collectRequired.call(this, occurrence));
  };
  try {
    return { imported: projectFromRunRecord(catalog, record, options), late };
  } finally {
    proto.apply = apply;
    proto.collectRequired = collectRequired;
    proto.probe = probe;
  }
}
