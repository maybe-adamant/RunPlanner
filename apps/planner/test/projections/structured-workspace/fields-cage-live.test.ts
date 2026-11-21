import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { loadUnderworldFGHCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import type { WorkspaceLiveItem } from '@planner/projections/structured-workspace';
import { projectStructuredWorkspaceFixture } from '@planner-test/fixtures/structuredWorkspace';

const occurrenceId = createOccurrenceId('golden-h-combat02');
const occurrence = createOccurrenceAddress(createBiomeAddress('Underworld', 'H'), occurrenceId);

/** The two-cage Fields room as entered, with none of its actions taken. */
function atEntry(): ProjectDocument {
  return applyProjectCommand(loadUnderworldFGHCheckpoint(), catalog, {
    kind: 'ResetRoomActionsAfter',
    occurrence,
    afterActionKey: null,
  });
}

function roomActions(project: ProjectDocument) {
  const node = projectStructuredWorkspaceFixture(project)
    .workspace.route.biomes.flatMap((biome) => biome.nodes)
    .find(
      (candidate) =>
        candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
    );
  if (node?.kind !== 'occurrenceWorkbench') throw new Error('missing the Fields room');
  const actions = node.room.roomActions;
  if (actions?.live === undefined) throw new Error('missing the live row');
  return { rows: actions.rows, live: actions.live };
}

const unlockRows = (rows: ReturnType<typeof roomActions>['rows']) =>
  rows.filter((row) => row.reference.kind === 'completeFieldsCage').map((row) => row.key);

const unlockOf = (item: WorkspaceLiveItem) => item.verbs.find((verb) => verb.label === 'Unlock');

describe('a Fields cage on the live row', () => {
  it('is one chip per cage at entry: its locked reward, offering the cage’s Unlock and findings', () => {
    const { rows, live } = roomActions(atEntry());
    const cages = unlockRows(rows);
    expect(cages).toHaveLength(2);
    expect(live.items.some((item) => item.object === 'fieldsCage')).toBe(false);
    const caged = live.items.filter((item) => item.locked === true);
    expect(caged).toHaveLength(2);
    const menu = live.menuAt({ kind: 'gap', index: live.frontier }).load();
    for (const item of caged) {
      expect(unlockOf(item)).toBeDefined();
      expect(menu?.items.get(item.key)?.map((entry) => entry.label)).toContain('Unlock');
      expect(item.findingOwners.some((owner) => cages.includes(owner.actionKey))).toBe(true);
    }
  });

  it('continues as the same chip once unlocked, offering Collect', () => {
    const { live } = roomActions(atEntry());
    const chip = live.items.find((item) => item.locked === true)!;
    const unlock = unlockOf(chip)!;
    if (unlock.action.kind !== 'apply') throw new Error('Unlock applies its commands');
    const unlocked = unlock.action.intent.commands.reduce(
      (project, command) => applyProjectCommand(project, catalog, command),
      atEntry(),
    );
    const after = roomActions(unlocked).live;
    const same = after.items.find((item) => item.key === chip.key);
    expect(same?.locked).toBeUndefined();
    expect(same?.verbs.map((verb) => verb.label)).toContain('Collect');
  });

  it('is one target per cage on the map, opening the cage’s unlock', () => {
    const { rows, live } = roomActions(atEntry());
    const cages = unlockRows(rows);
    const entry = live.map.load()?.moments[0];
    expect(entry).toBeDefined();
    expect(entry!.things.some((thing) => thing.object === 'fieldsCage')).toBe(false);
    const caged = entry!.things.filter((thing) => thing.locked === true);
    expect(caged).toHaveLength(2);
    const keys = new Set(live.items.filter((item) => item.locked === true).map((item) => item.key));
    for (const thing of caged) {
      expect(keys.has(thing.verbs!.item)).toBe(true);
      expect(thing.verbs!.rows.some((row) => cages.includes(row))).toBe(true);
    }
  });
});
