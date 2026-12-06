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

  it('offers between rows and at Next only chips whose picker lists something new', () => {
    const { live } = roomActions(
      authorLegalTraitOffers(loadUnderworldFStygianWellCheckpoint()),
      createOccurrenceId('golden-f-preboss-shop:postboss'),
    );
    const offered = (index: number, items: typeof live.adds) => {
      const menu = live.menuAt({ kind: 'gap', index }).load();
      return items.map((item) => ({
        thing: item.label,
        chip: item.verbs.map((verb) => verb.label),
        picker: (menu?.items.get(item.key) ?? []).map((entry) => entry.label),
      }));
    };
    const gaps = [
      ...live.gaps.map((gap) => offered(gap.index, gap.adds)),
      offered(live.frontier, live.adds),
    ];
    for (const gap of gaps) for (const item of gap) expect(item.picker).not.toEqual([]);
    // The Keepsake Rack, Well items and Travel Deal already placed are moved by dragging alone.
    const pool = {
      thing: 'Pool of Purging',
      chip: ['Sell Nova Strike', 'Sell Heaven Flourish', 'Sell Engagement Ring'],
      picker: ['Sell Nova Strike', 'Sell Heaven Flourish', 'Sell Engagement Ring'],
    };
    const well = {
      thing: 'Stygian Well',
      chip: ['Buy Splintered Shield'],
      picker: ['Buy Splintered Shield'],
    };
    expect(gaps).toEqual([
      [],
      [well, pool],
      [well, pool],
      [well, pool],
      [well, pool],
      [pool, well],
    ]);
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
