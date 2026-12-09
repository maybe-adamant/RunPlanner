import {
  createBiomeAddress,
  createExitSelectionAddress,
  createOccurrenceId,
  createRouteAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { describe, expect, it } from 'vitest';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';
import { settleTestEdit } from '@run-planner/test-fixtures/shared';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';

const leftRoom = createOccurrenceId('golden-f-b3-e1');
const takenRoom = createOccurrenceId('golden-f-b3-e2');

function takeExit(project: ProjectDocument, exitKey: string): ProjectDocument {
  return settleTestEdit(project, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(createBiomeAddress('Underworld', 'F'), {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId('golden-f-b2-e1'),
    }),
    value: { kind: 'normal', exitKey },
  });
}

function roomPickaxe(project: ProjectDocument, occurrenceId: string) {
  const node = requireWorkspaceBiome(
    projectStructuredWorkspaceFixture(project).workspace,
    'F',
  ).nodes.find(
    (candidate) =>
      candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
  );
  if (node?.kind !== 'occurrenceWorkbench') throw new Error(`${occurrenceId} is not projected`);
  return node.room.resources?.find((resource) => resource.family === 'Pickaxe');
}

describe('a resource placed behind a door the route no longer takes', () => {
  const placed = settleTestEdit(createCompleteFGProject(), {
    kind: 'ReplaceResourcePlacement',
    route: createRouteAddress('Underworld'),
    family: 'Pickaxe',
    value: { biomeKey: 'F', occurrenceId: leftRoom },
  });
  const switched = takeExit(placed, 'exit2');

  it('is indexed as off the route until that door is taken again', () => {
    const indexed = (project: ProjectDocument) =>
      projectStructuredWorkspaceFixture(project).workspace.route.resources.find(
        (resource) => resource.family === 'Pickaxe',
      )?.placement;
    expect(indexed(switched)).toMatchObject({ occurrenceId: leftRoom, offRoute: true });
    expect(indexed(takeExit(switched, 'exit1'))).toMatchObject({ occurrenceId: leftRoom });
    expect(indexed(takeExit(switched, 'exit1'))?.offRoute).toBeUndefined();
  });

  it('can move to the room the route takes and stays removable where it is', () => {
    expect(roomPickaxe(switched, takenRoom)).toMatchObject({ action: 'move', legal: true });
    expect(roomPickaxe(switched, leftRoom)).toMatchObject({ action: 'remove' });
  });
});
