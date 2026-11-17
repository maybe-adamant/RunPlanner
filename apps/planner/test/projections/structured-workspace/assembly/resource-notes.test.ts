import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createOccurrenceId,
  createRouteAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { describe, expect, it } from 'vitest';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';
import { projectResourcePlacementNote } from '@planner/projections/structured-workspace/assembly/resource-notes';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';

const fPreboss = createOccurrenceId('golden-f-preboss-shop');
const fBoss = createOccurrenceId('golden-f-preboss-shop:boss');

function place(
  project: ProjectDocument,
  family: 'Pickaxe' | 'Shovel',
  occurrenceId: string,
): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceResourcePlacement',
    route: createRouteAddress('Underworld'),
    family,
    value: { biomeKey: 'F', occurrenceId: createOccurrenceId(occurrenceId) },
  });
}

function fRoomResources(
  projected: ReturnType<typeof projectStructuredWorkspaceFixture>,
  occurrenceId: string,
) {
  const node = requireWorkspaceBiome(projected.workspace, 'F').nodes.find(
    (candidate) =>
      candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
  );
  if (node?.kind !== 'occurrenceWorkbench') throw new Error(`${occurrenceId} is not projected`);
  return node.room.resources ?? [];
}

describe('resource placement notes', () => {
  it('names the previous run a last-run condition relies on, and nothing without one', () => {
    const condition = {
      kind: 'lastRun',
      family: 'Shovel',
      realm: 'Underworld',
      enteredRoomKey: 'F_PreBoss01',
      resourceKey: 'PlantFNightshadeSeed',
    } as const;
    expect(
      projectResourcePlacementNote(catalog, 'Shovel', 'Earth', {
        legal: true,
        refusals: [],
        condition,
      }),
    ).toEqual({
      title: 'Earth here depends on your previous Underworld run',
      description: "It must have reached the Preboss room without gaining this biome's seed.",
    });
    expect(
      projectResourcePlacementNote(catalog, 'Pickaxe', undefined, {
        legal: true,
        refusals: [],
        condition: { ...condition, family: 'Pickaxe', resourceKey: 'OreFSilver' },
      }),
    ).toEqual({
      title: 'Mining here depends on your previous Underworld run',
      description: "It must have reached the Preboss room without gaining this biome's ore.",
    });
    expect(
      projectResourcePlacementNote(catalog, 'Shovel', 'Earth', { legal: true, refusals: [] }),
    ).toBeUndefined();
    expect(projectResourcePlacementNote(catalog, 'Shovel', 'Earth', undefined)).toBeUndefined();
  });

  it('marks only the placement that holds on the previous run, in its room and the route index', () => {
    const projected = projectStructuredWorkspaceFixture(
      place(place(createCompleteFGProject(), 'Pickaxe', fPreboss), 'Shovel', fBoss),
    );
    const shovel = fRoomResources(projected, fBoss).find(
      (resource) => resource.family === 'Shovel',
    );
    expect(shovel?.action).toBe('remove');
    expect(shovel?.note?.title).toMatch(/depends on your previous Underworld run$/);
    expect(
      fRoomResources(projected, fPreboss).find((resource) => resource.family === 'Pickaxe')?.note,
    ).toBeUndefined();
    // Unplaced families in the boss room carry no note.
    expect(
      fRoomResources(projected, fBoss).filter((resource) => resource.note !== undefined),
    ).toEqual([shovel]);

    const indexed = projected.workspace.route.resources;
    expect(indexed.find((resource) => resource.family === 'Shovel')?.placement?.note).toEqual(
      shovel?.note,
    );
    expect(
      indexed.find((resource) => resource.family === 'Pickaxe')?.placement?.note,
    ).toBeUndefined();
  });
});
