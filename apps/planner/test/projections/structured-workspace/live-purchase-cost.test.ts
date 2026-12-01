import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createOccurrenceId,
  type OccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { loadUnderworldFStygianWellCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { surfaceCheckpointArtifacts } from '@run-planner/test-fixtures/checkpoints/surface';
import { underworldWorldShopTravelDealProject } from '@run-planner/test-fixtures/underworld';
import { authorLegalTraitOffers } from '@run-planner/test-fixtures/shared';
import { projectStructuredWorkspaceFixture } from '@planner-test/fixtures/structuredWorkspace';

function roomActions(project: ProjectDocument, occurrenceId: OccurrenceId) {
  const { workspace } = projectStructuredWorkspaceFixture(project);
  const node = workspace.route.biomes
    .flatMap((biome) => biome.nodes)
    .find(
      (candidate) =>
        candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
    );
  if (node?.kind !== 'occurrenceWorkbench') throw new Error(`missing ${occurrenceId}`);
  const actions = node.room.roomActions;
  if (actions?.live === undefined) throw new Error('missing the live row');
  return { rows: actions.rows, live: actions.live };
}

describe('a live purchase’s price', () => {
  it.each([
    [
      'Stygian Well',
      () => authorLegalTraitOffers(loadUnderworldFStygianWellCheckpoint()),
      'golden-f-preboss-shop:postboss',
    ],
    ['World Shop', underworldWorldShopTravelDealProject, 'golden-f-preboss-shop'],
    [
      'Hermes Shrine',
      () => surfaceCheckpointArtifacts['surface-scheduled-lifecycle'].load(),
      'surface-n-preboss:postboss',
    ],
  ] as const)(
    'on the %s’s next action is the price and chance its row shows once bought',
    (_, load, id) => {
      const occurrenceId = createOccurrenceId(id);
      const project = load();
      const { live } = roomActions(project, occurrenceId);
      const menu = live.menuAt({ kind: 'gap', index: live.frontier }).load();
      const entry = [...(menu?.items.values() ?? [])]
        .flat()
        .find((candidate) => candidate.cost !== undefined && candidate.take.kind === 'commit');
      if (entry?.take.kind !== 'commit' || entry.cost === undefined)
        throw new Error('no priced purchase is live');
      expect(entry.cost.affordability).toBeDefined();
      // The map prices the same item alike at the frontier.
      expect(live.frontierCost(entry.reference!)).toEqual(entry.cost);
      const bought = entry.take.intent.commands.reduce(
        (current, command) => applyProjectCommand(current, catalog, command),
        project,
      );
      const row = roomActions(bought, occurrenceId).rows.find(
        (candidate) => candidate.key === entry.acts,
      );
      expect(row?.rank).not.toBeNull();
      expect({ price: row?.price, affordability: row?.affordability }).toEqual(entry.cost);
    },
  );

  it('leaves a placed purchase’s own way to its row', () => {
    const occurrenceId = createOccurrenceId('golden-f-preboss-shop:postboss');
    const { live } = roomActions(
      authorLegalTraitOffers(loadUnderworldFStygianWellCheckpoint()),
      occurrenceId,
    );
    const entries = [
      ...(live.menuAt({ kind: 'gap', index: 2 }).load()?.items.values() ?? []),
    ].flat();
    const own = entries.find((entry) => entry.current === true);
    expect(own?.label).toBe('Buy Yarn of Ariadne');
    expect(own?.cost).toBeUndefined();
    expect(entries.some((entry) => entry.cost !== undefined)).toBe(true);
  });
});
