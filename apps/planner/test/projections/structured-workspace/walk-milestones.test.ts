import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  roomActionKey,
  type ProjectCommand,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { underworldCheckpointArtifacts } from '@run-planner/test-fixtures/checkpoints/underworld';
import { createUnderworldFWellCheckpoint } from '@run-planner/test-fixtures/underworld';
import { settleTestEdit } from '@run-planner/test-fixtures/shared';
import type { WorkspaceLiveItem } from '@planner/projections/structured-workspace';
import { projectStructuredWorkspaceFixture } from '@planner-test/fixtures/structuredWorkspace';

const fields = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'H'),
  createOccurrenceId('golden-h-combat05'),
);
const postboss = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'F'),
  createOccurrenceId('golden-f-preboss-shop:postboss'),
);

/** A three-cage Fields room holding a Well, as entered with every row deleted. */
function fieldsWithoutRows(): ProjectDocument {
  return [
    { kind: 'AddStygianWell' as const, occurrence: fields },
    { kind: 'ResetRoomActionsAfter' as const, occurrence: fields, afterActionKey: null },
  ].reduce<ProjectDocument>(
    (project, command) => settleTestEdit(project, command),
    underworldCheckpointArtifacts['underworld-generated-composition'].load(),
  );
}

function roomActions(project: ProjectDocument, occurrenceId: string) {
  const { workspace } = projectStructuredWorkspaceFixture(project);
  const node = workspace.route.biomes
    .flatMap((biome) => biome.nodes)
    .find(
      (candidate) =>
        candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
    );
  if (node?.kind !== 'occurrenceWorkbench') throw new Error(`missing ${occurrenceId}`);
  const actions = node.room.roomActions;
  const live = actions?.live;
  if (actions === undefined || live === undefined) throw new Error('missing the live row');
  return { ...actions, live };
}

const objects = (items: readonly WorkspaceLiveItem[]) => items.flatMap((item) => item.object ?? []);

/** The unreached milestones in Timeline order, by their event key. */
const milestones = (actions: ReturnType<typeof roomActions>) =>
  (actions.timeline.notReached ?? []).flatMap((entry) =>
    entry.kind === 'milestone' ? [entry.boundary.boundary.key] : [],
  );

/** Takes the live verb named `label` on the thing it acts on, as the live row applies it. */
function take(project: ProjectDocument, item: WorkspaceLiveItem, label: string): ProjectDocument {
  const verb = item.verbs.find((candidate) => candidate.label === label);
  if (verb?.action.kind !== 'apply') throw new Error(`${item.label} offers no ${label}`);
  return verb.action.intent.commands.reduce<ProjectDocument>(
    (current, command) => settleTestEdit(current, command as ProjectCommand),
    project,
  );
}

describe('a Fields room with every row deleted', () => {
  it('offers nothing the doors opening enables, on the live row or the map', () => {
    const actions = roomActions(fieldsWithoutRows(), fields.occurrenceId);
    expect(objects(actions.live.items)).not.toContain('stygianWell');
    // Only the cages' Unlocks and the free optional rewards can be done at entry.
    expect(actions.live.items.every((item) => item.verbs.length > 0)).toBe(true);
    const moments = actions.live.map.load()?.moments ?? [];
    expect(moments.length).toBeGreaterThan(0);
    for (const moment of moments)
      expect(moment.things.some((thing) => thing.object === 'stygianWell')).toBe(false);
  });

  it('lists its unreached encounters and Doors open under its stop, in order', () => {
    const actions = roomActions(fieldsWithoutRows(), fields.occurrenceId);
    // The stop shows: the walk stands at room entry, everything after it waits.
    expect(actions.timeline.entries.some((entry) => entry.kind === 'boundary')).toBe(true);
    expect(
      actions.timeline.entries.flatMap((entry) =>
        entry.kind === 'boundary' ? [entry.boundary.kind] : [],
      ),
    ).toEqual(['roomEntered']);
    expect(milestones(actions)).toEqual([
      'encounterStarted:Cage01',
      'encounterEnd:Cage01',
      'encounterStarted:Cage02',
      'encounterEnd:Cage02',
      'encounterStarted:Cage03',
      'encounterEnd:Cage03',
      'doorsOpened',
    ]);
  });

  it('reveals each cage’s milestones as its Unlock row is placed', () => {
    const empty = fieldsWithoutRows();
    const cage = roomActions(empty, fields.occurrenceId).live.items.find(
      (item) =>
        item.locked === true &&
        item.verbs.some(
          (verb) => verb.acts === roomActionKey({ kind: 'completeFieldsCage', phaseKey: 'Cage01' }),
        ),
    )!;
    const one = roomActions(take(empty, cage, 'Unlock'), fields.occurrenceId);
    expect(
      one.timeline.entries.flatMap((entry) =>
        entry.kind === 'boundary' ? [entry.boundary.key] : [],
      ),
    ).toEqual(['roomEntered', 'encounterStarted:Cage01', 'encounterEnd:Cage01']);
    expect(milestones(one)).toEqual([
      'encounterStarted:Cage02',
      'encounterEnd:Cage02',
      'encounterStarted:Cage03',
      'encounterEnd:Cage03',
      'doorsOpened',
    ]);
    expect(objects(one.live.items)).not.toContain('stygianWell');
  });
});

describe('a Stygian Well', () => {
  /** The F Postboss with its fountain, which opens its doors, not taken yet. */
  const beforeDoors = () =>
    settleTestEdit(createUnderworldFWellCheckpoint(), {
      kind: 'ResetRoomActionsAfter',
      occurrence: postboss,
      afterActionKey: null,
    });

  it('is offered only once the walk reaches Doors open', () => {
    const before = roomActions(beforeDoors(), postboss.occurrenceId);
    expect(objects(before.live.items)).not.toContain('stygianWell');
    expect(milestones(before)).toEqual(['doorsOpened']);
    const fountain = before.live.items.find((item) => item.object === 'fountain')!;
    const after = roomActions(take(beforeDoors(), fountain, 'Use Fountain'), postboss.occurrenceId);
    expect(objects(after.live.items)).toContain('stygianWell');
    expect(after.timeline.notReached).toBeUndefined();
  });

  it('cannot be dragged above the fountain its doors wait on while that is not placed', () => {
    // The fountain taken, the rack and a Well item after it, then the fountain unplaced again.
    const opened = take(
      beforeDoors(),
      roomActions(beforeDoors(), postboss.occurrenceId).live.items.find(
        (item) => item.object === 'fountain',
      )!,
      'Use Fountain',
    );
    const rack = roomActions(opened, postboss.occurrenceId).live.items.find(
      (item) => item.object === 'keepsakeRack',
    )!;
    const racked = take(opened, rack, rack.verbs[0]!.label);
    const well = roomActions(racked, postboss.occurrenceId).live.items.find(
      (item) => item.object === 'stygianWell',
    )!;
    const both = take(racked, well, well.verbs[0]!.label);
    const fountainRow = roomActions(both, postboss.occurrenceId).rows.find(
      (row) => row.reference.kind === 'useFountain',
    )!;
    const unplaced = applyProjectCommand(both, catalog, {
      kind: 'RemoveRoomAction',
      action: fountainRow.address,
    });
    const actions = roomActions(unplaced, postboss.occurrenceId);
    const purchase = actions.rows.find(
      (row) => row.reference.kind === 'purchaseStygianWellOffer' && row.rank !== null,
    )!;
    const earlier = actions.proposals.filter(
      (proposal) =>
        proposal.kind === 'move' &&
        roomActionKey(proposal.reference) === purchase.key &&
        (proposal.anchorIndex ?? 0) < purchase.rank! - 1,
    );
    expect(purchase.rank).toBeGreaterThan(1);
    expect(earlier.length).toBeGreaterThan(0);
    // The roster alone would take each move; the walk has not reached the Well's doors.
    for (const proposal of earlier) {
      expect(proposal.structurallyAuthorable).toBe(false);
      expect(proposal.unreached).toBe(true);
    }
  });
});
