import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createOccurrenceId,
  createRouteAddress,
} from '@run-planner/engine/authored-project';
import { describe, expect, it } from 'vitest';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';

describe('a boss-area resource host refused without its previous-run flag', () => {
  it('names the flag that would allow it, in the lock and nowhere else', () => {
    const projected = projectStructuredWorkspaceFixture(
      applyProjectCommand(createCompleteFGProject(), catalog, {
        kind: 'ReplaceResourcePlacement',
        route: createRouteAddress('Underworld'),
        family: 'Pickaxe',
        value: { biomeKey: 'F', occurrenceId: createOccurrenceId('golden-f-preboss-shop') },
      }),
    );
    const node = requireWorkspaceBiome(projected.workspace, 'F').nodes.find(
      (candidate) =>
        candidate.kind === 'occurrenceWorkbench' &&
        candidate.room.occurrenceId === 'golden-f-preboss-shop:boss',
    );
    if (node?.kind !== 'occurrenceWorkbench') throw new Error('the F boss is not projected');
    const lock = node.room.resources?.find((resource) => resource.family === 'Shovel')?.lock;
    expect(lock).toMatchObject({ reason: 'refused' });
    expect(lock?.reason === 'refused' ? lock.sentences.at(-1) : undefined).toBe(
      'Turn on Erebus Shovel in Previous runs to allow it.',
    );
  });
});
