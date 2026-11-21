import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createGorgonPhaseAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createRouteStartKeepsakeSelectionAddress,
  createTraitOfferAddress,
  roomActionKey,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { loadUnderworldFGHCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import type { WorkspaceLiveItem } from '@planner/projections/structured-workspace';
import { projectStructuredWorkspaceFixture } from '@planner-test/fixtures/structuredWorkspace';

const hBiome = createBiomeAddress('Underworld', 'H');
const occurrenceId = createOccurrenceId('golden-h-combat02');
const occurrence = createOccurrenceAddress(hBiome, occurrenceId);

/** The two-cage Fields room as entered, with none of its actions taken. */
function atEntry(): ProjectDocument {
  return applyProjectCommand(loadUnderworldFGHCheckpoint(), catalog, {
    kind: 'ResetRoomActionsAfter',
    occurrence,
    afterActionKey: null,
  });
}

function roomActions(project: ProjectDocument) {
  const { workspace } = projectStructuredWorkspaceFixture(project);
  const node = workspace.route.biomes
    .flatMap((biome) => biome.nodes)
    .find(
      (candidate) =>
        candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
    );
  if (node?.kind !== 'occurrenceWorkbench') throw new Error('missing the Fields room');
  const actions = node.room.roomActions;
  if (actions?.live === undefined) throw new Error('missing the live row');
  return {
    rows: actions.rows,
    live: actions.live,
    timeline: actions.timeline,
    findings: workspace.findingsByRepairTarget,
  };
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

describe('a stop the live row answers', () => {
  const cage2 = createEncounterPhaseAddress(hBiome, { kind: 'occurrence', occurrenceId }, 'Cage02');
  const unlockCage1 = roomActionKey({ kind: 'completeFieldsCage', phaseKey: 'Cage01' });
  const talk = roomActionKey({ kind: 'interactGorgon', phaseKey: 'Cage02' });
  /** Athena appears at the second cage, unlocked first; her talk is unplaced before Unlock C1. */
  const athenaUnplaced = () => {
    let project = applyProjectCommand(loadUnderworldFGHCheckpoint(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'AthenaEncounterKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase: cage2,
      value: true,
    });
    return applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonAthenaOffer',
      trait: createTraitOfferAddress(createGorgonPhaseAddress(cage2), 'gorgonAthena'),
      value: {
        traitKeys: [
          'InvulnerabilityDashBoon',
          'RetaliateInvulnerabilityBoon',
          'FocusLastStandBoon',
        ],
        selectedOptionKey: 'option1',
      },
    });
  };

  it('offers only the talk, which carries the waiting row’s finding, and keeps that row unreached', () => {
    const { rows, live, timeline, findings } = roomActions(athenaUnplaced());
    // Only the talk is doable there: the cage held shut behind it is not on the live row.
    expect(live.items.map((item) => item.verbs.map((verb) => verb.acts))).toEqual([[talk]]);
    expect(live.items.some((item) => item.locked === true)).toBe(false);
    // Unlock C1's finding marks the talk's chip and leads to it.
    const talkRow = rows.find((row) => row.key === talk)!;
    const marked = findings.get(`${semanticAddressKey(talkRow.address)}#place`) ?? [];
    expect(marked).toEqual([
      expect.objectContaining({
        code: 'roomActionOrderUnavailable',
        origin: createRoomActionAddress(hBiome, occurrenceId, unlockCage1),
      }),
    ]);
    expect(live.items[0]!.findingOwners.map(semanticAddressKey)).toContain(
      semanticAddressKey(talkRow.address),
    );
    // Unlock C1 waits under Not reached yet.
    const reachedRows = timeline.entries.flatMap((entry) =>
      entry.kind === 'action' ? [entry.actionKey] : [],
    );
    expect(reachedRows).not.toContain(unlockCage1);
    expect(
      (timeline.notReached ?? []).flatMap((entry) =>
        entry.kind === 'action' ? [entry.actionKey] : [],
      ),
    ).toContain(unlockCage1);
  });

  it('offers on the map at the frontier only the talk, the cage behind it drawn locked', () => {
    const { live } = roomActions(athenaUnplaced());
    const map = live.map.load()!;
    const atFrontier = map.end ?? map.moments.at(-1)!;
    const liveKeys = new Set(live.items.map((item) => item.key));
    // A mark opens a verb picker at the frontier only for a thing the live row offers.
    const offered = atFrontier.things.filter(
      (thing) => thing.verbs !== undefined && liveKeys.has(thing.verbs.item),
    );
    expect(offered.map((thing) => thing.object)).toEqual(['gorgon']);
    const cage1 = atFrontier.things.find(
      (thing) =>
        thing.locked === true &&
        thing.verbs?.rows.includes(
          roomActionKey({ kind: 'interactLocalReward', groupKey: 'cages', slotKey: 'cage1' }),
        ) === true,
    );
    expect(cage1).toBeDefined();
    expect(liveKeys.has(cage1!.verbs!.item)).toBe(false);
  });

  it('reaches the row once the talk is placed, its finding gone', () => {
    const { live } = roomActions(athenaUnplaced());
    const verb = live.items[0]!.verbs[0]!;
    if (verb.action.kind !== 'apply') throw new Error('the talk applies its commands');
    const placed = verb.action.intent.commands.reduce(
      (project, command) => applyProjectCommand(project, catalog, command),
      athenaUnplaced(),
    );
    const after = roomActions(placed);
    expect(
      after.timeline.entries.flatMap((entry) => (entry.kind === 'action' ? [entry.actionKey] : [])),
    ).toContain(unlockCage1);
    expect(
      [...after.findings.values()]
        .flat()
        .filter((finding) => finding.code === 'roomActionOrderUnavailable'),
    ).toEqual([]);
  });
});
