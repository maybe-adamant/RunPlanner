import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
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

  it('offers no move of a row past the walk’s stop between rows', () => {
    const occurrenceId = createOccurrenceId('golden-f-preboss-shop:postboss');
    const project = authorLegalTraitOffers(loadUnderworldFStygianWellCheckpoint());
    const before = roomActions(project, occurrenceId);
    const purchase = before.rows.find(
      (row) => row.rank !== null && row.reference.kind === 'purchaseStygianWellOffer',
    )!;
    // An unstocked reroll before the purchases stops the walk there.
    const stopped = applyProjectCommand(project, catalog, {
      kind: 'InsertStygianWellReroll',
      occurrence: createOccurrenceAddress(
        createBiomeAddress('Underworld', 'F'),
        createOccurrenceId(occurrenceId),
      ),
      index: purchase.rank! - 1,
    });
    const { rows, live } = roomActions(stopped, occurrenceId);
    expect(live.frontier).toBeLessThan(rows.filter((row) => row.rank !== null).length);
    const placed = new Set(rows.flatMap((row) => (row.rank === null ? [] : [row.key])));
    for (let index = 0; index <= live.frontier; index += 1) {
      const entries = [
        ...(live.menuAt({ kind: 'gap', index }).load()?.items.values() ?? []),
      ].flat();
      expect(entries.filter((entry) => entry.acts !== undefined && placed.has(entry.acts))).toEqual(
        [],
      );
    }
  });

  it('leaves a placed purchase’s own way to its row', () => {
    const occurrenceId = createOccurrenceId('golden-f-preboss-shop:postboss');
    const { rows, live } = roomActions(
      authorLegalTraitOffers(loadUnderworldFStygianWellCheckpoint()),
      occurrenceId,
    );
    const placed = new Set(rows.flatMap((row) => (row.rank === null ? [] : [row.key])));
    const entries = [
      ...(live.menuAt({ kind: 'gap', index: 2 }).load()?.items.values() ?? []),
    ].flat();
    // Between rows only what adds something new is listed, each new purchase priced.
    expect(entries.some((entry) => entry.current === true)).toBe(false);
    expect(entries.some((entry) => entry.acts !== undefined && placed.has(entry.acts))).toBe(false);
    expect(entries.some((entry) => entry.cost !== undefined)).toBe(true);
    const row = rows.find((candidate) => candidate.rank === 3)!;
    const own = [...(live.menuAt({ kind: 'row', rowKey: row.key }).load()?.items.values() ?? [])]
      .flat()
      .find((entry) => entry.current === true);
    expect(own?.label).toBe('Buy Yarn of Ariadne');
    expect(own?.cost).toBeUndefined();
  });
});
