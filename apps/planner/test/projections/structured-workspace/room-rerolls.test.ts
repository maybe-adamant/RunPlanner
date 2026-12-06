import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  rerollResult,
  semanticAddressKey,
  type HubRerollAddress,
  type ProjectDocument,
  type RoomActionAddress,
} from '@run-planner/engine/authored-project';
import { loadSurfaceNQuickBuckCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadNemesisFieldsCheckpoint } from '@run-planner/test-fixtures/underworld';
import { replaceTestPlacedItem } from '@run-planner/test-fixtures/shared';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import {
  requireWorkspaceBiome,
  projectStructuredWorkspaceFixture,
} from '@planner-test/fixtures/structuredWorkspace';
import {
  findingControlKey,
  type WorkspaceNode,
  type WorkspaceRewardOfferResolver,
} from '@planner/projections/structured-workspace';

const f = createBiomeAddress('Underworld', 'F');
const source = createOccurrenceId('golden-f-b2-e1');
const doorTo = createOccurrenceId('golden-f-b3-e1');
const door2To = createOccurrenceId('golden-f-b3-e2');

type Projected = ReturnType<typeof projectStructuredWorkspaceFixture>;

function withArcana(project: ProjectDocument, arcanaKeys: readonly string[]): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: { kind: 'route', routeKey: project.route.routeKey },
    arcanaKeys,
  });
}

/** The golden route's due F and G Boss Judgment draws, so the run reaches the Fields. */
function withGoldenJudgments(project: ProjectDocument): ProjectDocument {
  let next = project;
  for (const [biomeKey, arcanaKeys] of [
    ['F', ['ScreenReroll', 'StartingGold', 'HealthRegen', 'BonusDodge', 'TradeOff']],
    ['G', ['LowManaDamageBonus', 'CastCount', 'SorceryRegenUpgrade', 'CastBuff', 'BonusHealth']],
  ] as const)
    next = applyProjectCommand(next, catalog, {
      kind: 'ReplaceJudgmentArcana',
      judgment: {
        kind: 'judgmentArcana',
        routeKey: 'Underworld',
        biomeKey,
        occurrenceId: createOccurrenceId(`golden-${biomeKey.toLowerCase()}-preboss-shop:boss`),
        phaseKey: 'Encounter',
      },
      arcanaKeys,
    });
  return next;
}

function batchOf(projected: Projected, biomeKey: string, occurrenceId: string) {
  const node = requireWorkspaceBiome(projected.workspace, biomeKey).nodes.find(
    (candidate): candidate is Extract<WorkspaceNode, { readonly kind: 'ordinaryBatch' }> =>
      candidate.kind === 'ordinaryBatch' &&
      candidate.source.kind === 'occurrence' &&
      candidate.source.occurrenceId === occurrenceId,
  );
  if (node === undefined) throw new Error(`${occurrenceId} has no projected doors`);
  return node;
}

function rerollsOf(projected: Projected, biomeKey = 'F', occurrenceId: string = source) {
  const rerolls = batchOf(projected, biomeKey, occurrenceId).rerolls;
  if (rerolls === undefined) throw new Error(`${occurrenceId} has no Rerolls list`);
  const interaction = projected.workspace.interactions.roomRerolls.get(rerolls.interactionKey);
  if (interaction === undefined) throw new Error(`${occurrenceId} Rerolls list is unbound`);
  return { rerolls, interaction };
}

/** The rewards a resolver's picker offers as possible at its type step. */
async function possibleRewards(resolver: WorkspaceRewardOfferResolver) {
  const model = resolver.model(await resolver.load(), 'type');
  return model.sections
    .flatMap((section) => section.items)
    .filter((item) => !item.disabled)
    .map((item) => item.value);
}

/**
 * The bound list's command appending a press, its drawn result replaced by the first reward
 * (after `skip`) that the placed row's picker offers.
 */
async function appendCommand(project: ProjectDocument, targetKey: string, skip = 0) {
  const { interaction } = rerollsOf(projectStructuredWorkspaceFixture(project));
  const placed = interaction.pressIntent(targetKey)!.command;
  const after = rerollsOf(
    projectStructuredWorkspaceFixture(applyProjectCommand(project, catalog, placed)),
  );
  const rewards = (
    await possibleRewards(after.interaction.rowReward(after.rerolls.rows.at(-1)!.key))
  ).filter((reward) => reward.payload === undefined);
  return { ...placed, reward: rewards[skip] as ResolvedRewardOffer };
}

/** Appends a press through the bound list, with the first reward its picker offers. */
async function append(project: ProjectDocument, targetKey: string, skip = 0) {
  return applyProjectCommand(project, catalog, await appendCommand(project, targetKey, skip));
}

/** A room press's action address. */
function roomAction(address: RoomActionAddress | HubRerollAddress): RoomActionAddress {
  if (address.kind !== 'roomAction') throw new Error('a room press has a room action address');
  return address;
}

const doorKey = (occurrenceId: typeof doorTo) =>
  semanticAddressKey(createIncomingRewardAddress(f, occurrenceId));

describe('Room door rerolls', () => {
  const base = withArcana(loadUnderworldFGCheckpoint(), ['DoorReroll']);

  it('appears for a card holder with the pool and the engine targets', async () => {
    const projected = projectStructuredWorkspaceFixture(base);
    const { rerolls, interaction } = rerollsOf(projected);
    expect(rerolls).toMatchObject({ poolRemaining: 3, rows: [] });
    expect(rerolls.appendLocked).toBeUndefined();
    const targets = interaction.targets(undefined).sections.flatMap((section) => section.items);
    expect(targets.map((item) => [item.label, item.disabled])).toEqual([
      ['Door 1', false],
      ['Door 2', false],
    ]);
    // A press is placed with a drawn reward other than its door's first draw.
    const pressed = interaction.pressIntent(doorKey(doorTo))!.command;
    expect(pressed).toMatchObject({
      kind: 'InsertReroll',
      occurrence: createOccurrenceAddress(f, source),
      target: { kind: 'door', exitKey: 'exit1', occurrenceId: doorTo },
      index: base.route.biomes[0]!.topology!.occurrences.find(
        (occurrence) => occurrence.occurrenceId === source,
      )!.roomActions.order.length,
    });
    expect(pressed.reward).not.toEqual({ rewardType: 'MaxHealthDrop' });
  });

  it('is absent without the card and without presses', () => {
    expect(
      batchOf(projectStructuredWorkspaceFixture(loadUnderworldFGCheckpoint()), 'F', source).rerolls,
    ).toBeUndefined();
  });

  it("offers another press beside the press's own way at its map moment", async () => {
    const once = await append(base, doorKey(door2To));
    const room = requireWorkspaceBiome(
      projectStructuredWorkspaceFixture(once).workspace,
      'F',
    ).nodes.find(
      (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === source,
    );
    if (room?.kind !== 'occurrenceWorkbench') throw new Error('missing the room');
    const actions = room.room.roomActions!;
    const live = actions.live!;
    const press = actions.rows.find((row) => row.reference.kind === 'reroll')!;
    const menuTakes = (position: Parameters<typeof live.menuAt>[0]) =>
      [...(live.menuAt(position).load()?.items.values() ?? [])].flatMap((entries) =>
        entries.map((entry) => [entry.acts, entry.take.kind]),
      );
    const fresh = [undefined, 'rerollPress'];
    // Between rows, each door lists its own press.
    expect(menuTakes({ kind: 'gap', index: live.frontier })).toEqual([fresh, fresh]);
    // Each door's new press, and the press's own way.
    expect(menuTakes({ kind: 'moment', index: live.frontier, rowKey: press.key })).toEqual([
      fresh,
      fresh,
      [press.key, 'staged'],
    ]);
  });

  it('offers a press at an earlier gap after Doors open, placed at that gap', () => {
    const project = withArcana(loadSurfaceNQuickBuckCheckpoint(), ['DoorReroll']);
    const opening = createOccurrenceId('surface-n-opening');
    const projected = projectStructuredWorkspaceFixture(project);
    const room = requireWorkspaceBiome(projected.workspace, 'N').nodes.find(
      (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === opening,
    );
    if (room?.kind !== 'occurrenceWorkbench') throw new Error('missing the room');
    const live = room.room.roomActions!.live!;
    const press = [...(live.menuAt({ kind: 'gap', index: 1 }).load()?.items.values() ?? [])]
      .flat()
      .map((entry) => entry.take)
      .find((take) => take.kind === 'rerollPress');
    expect(press).toMatchObject({ kind: 'rerollPress', index: 1 });
    if (press?.kind !== 'rerollPress') throw new Error('no press at the gap');
    const interaction = projected.workspace.interactions.roomRerolls.get(press.interactionKey)!;
    const target = interaction
      .targets(undefined)
      .sections.flatMap((section) => section.items)
      .find((item) => !item.disabled)!.value;
    expect(interaction.pressIntent(target, press.index)?.command).toMatchObject({
      kind: 'InsertReroll',
      index: 1,
    });
  });

  it('lists a locked door as waiting on its unlock in a press before it', () => {
    const g = createBiomeAddress('Underworld', 'G');
    const host = createOccurrenceAddress(g, createOccurrenceId('golden-g-b1-e1'));
    const project = withGoldenJudgments(
      applyProjectCommand(base, catalog, {
        kind: 'ReplaceLockedExit',
        occurrence: host,
        exitKey: 'exit2',
        locked: true,
      }),
    );
    const projected = projectStructuredWorkspaceFixture(project);
    const room = requireWorkspaceBiome(projected.workspace, 'G').nodes.find(
      (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === host.occurrenceId,
    );
    if (room?.kind !== 'occurrenceWorkbench') throw new Error('missing the room');
    const live = room.room.roomActions!.live!;
    // The locked door's own press names it as waiting on its unlock.
    const press = [
      ...(live.menuAt({ kind: 'moment', index: live.frontier }).load()?.items.values() ?? []),
    ]
      .flat()
      .map((entry) => entry.take)
      .find((take) => take.kind === 'rerollPress' && take.locked !== undefined);
    if (press?.kind !== 'rerollPress') throw new Error('no press at the frontier');
    const interaction = projected.workspace.interactions.roomRerolls.get(press.interactionKey)!;
    expect(
      interaction
        .targets(undefined, press.locked)
        .sections.flatMap((section) => section.items)
        .map((item) => [item.label, item.disabled, item.explanations ?? null]),
    ).toEqual([
      ['Door 1', false, null],
      ['Door 2', true, ['Unlock this door first.']],
    ]);
  });

  it('lists presses in order, labels each door first to final and edits a row', async () => {
    const twice = await append(await append(base, doorKey(door2To)), doorKey(doorTo), 1);
    const projected = projectStructuredWorkspaceFixture(twice);
    const { rerolls, interaction } = rerollsOf(projected);
    expect(rerolls.poolRemaining).toBe(1);
    expect(rerolls.rows.map((row) => row.targetLabel)).toEqual(['Door 2', 'Door 1']);
    const [first, second] = rerolls.rows;
    const doors = batchOf(projected, 'F', source).targets;
    expect(doors.map((door) => door.door.offerRewardSurface.rewards[0]?.rerolledSummary)).toEqual([
      expect.any(String),
      expect.any(String),
    ]);
    // A press's findings route to its own Timeline row.
    expect(projected.workspace.focusByOwner.get(semanticAddressKey(first!.address))).toMatchObject({
      roomTab: 'actions',
    });
    expect(
      projected.workspace.focusByOwner.get(semanticAddressKey(first!.address))?.timelineDoors,
    ).toBeUndefined();
    // Each press names its door, the reward it replaces and every door once it lands.
    const [door1, door2] = doors;
    expect(first!.doors).toMatchObject({
      doorLabel: 'Door 2',
      before: door2!.door.offerRewardSurface.rewards[0]!.offer,
      after: [
        { exitKey: door1!.exitKey, rewards: [door1!.door.offerRewardSurface.rewards[0]!.offer] },
        { exitKey: door2!.exitKey, rewards: [first!.reward] },
      ],
    });
    expect(second!.doors).toMatchObject({
      doorLabel: 'Door 1',
      before: door1!.door.offerRewardSurface.rewards[0]!.offer,
      after: [
        { exitKey: door1!.exitKey, rewards: [second!.reward] },
        { exitKey: door2!.exitKey, rewards: [first!.reward] },
      ],
    });
    // The Timeline row names its door and new reward.
    const room = requireWorkspaceBiome(projected.workspace, 'F').nodes.find(
      (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === source,
    );
    const labels =
      room?.kind === 'occurrenceWorkbench'
        ? room.room.roomActions?.rows
            .filter((row) => row.reference.kind === 'reroll')
            .map((row) => row.label)
        : undefined;
    expect(labels).toEqual([
      expect.stringMatching(/^Reroll Door 2 → \S/),
      expect.stringMatching(/^Reroll Door 1 → \S/),
    ]);
    expect(interaction.replaceRewardIntent(second!.key, { rewardType: 'MaxManaDrop' })).toEqual({
      command: {
        kind: 'ReplaceRerollReward',
        action: second!.address,
        reward: { rewardType: 'MaxManaDrop' },
      },
    });
    expect(interaction.removeIntent(first!.key)).toEqual({
      command: { kind: 'RemoveRoomAction', action: first!.address },
    });
    expect((await possibleRewards(interaction.rowReward(second!.key))).length).toBeGreaterThan(0);
  });

  it("names a rerolled door's final reward in the next room's header and the rail", async () => {
    const projected = projectStructuredWorkspaceFixture(await append(base, doorKey(doorTo), 1));
    const biome = requireWorkspaceBiome(projected.workspace, 'F');
    const next = biome.nodes.find(
      (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === doorTo,
    );
    expect(
      next?.kind === 'occurrenceWorkbench'
        ? next.incomingDoor?.offerRewardSurface.rewards[0]
        : undefined,
    ).toMatchObject({
      offer: { rewardType: 'MaxHealthDrop' },
      rerolledOffer: { rewardType: 'StackUpgrade' },
    });
    const decision = biome.rail.find(
      (entry) =>
        entry.kind === 'node' &&
        (entry.node.kind === 'ordinaryBatch' || entry.node.kind === 'mixedBatch') &&
        entry.node.source.kind === 'occurrence' &&
        entry.node.source.occurrenceId === source,
    );
    expect(decision?.kind === 'node' ? decision.selectedTarget?.reward : undefined).toMatchObject({
      offer: { rewardType: 'StackUpgrade' },
    });
  });

  it('sends a misplaced press to its Timeline row, where it moves', async () => {
    const project = await append(base, doorKey(door2To));
    const [press] = rerollsOf(projectStructuredWorkspaceFixture(project)).rerolls.rows;
    const moved = applyProjectCommand(project, catalog, {
      kind: 'MoveRoomAction',
      action: roomAction(press!.address),
      toIndex: 0,
    });
    const projected = projectStructuredWorkspaceFixture(moved);
    expect(
      projected.evaluation.findings.some(
        (finding) =>
          finding.code === 'roomActionOrderUnavailable' &&
          semanticAddressKey(finding.origin) === semanticAddressKey(press!.address),
      ),
    ).toBe(true);
    expect(projected.workspace.focusByOwner.get(semanticAddressKey(press!.address))).toMatchObject({
      roomTab: 'actions',
    });
  });

  it('locks the next press at an empty pool and keeps rows after the card is removed', async () => {
    let project = base;
    for (const [target, skip] of [
      [door2To, 0],
      [doorTo, 1],
      [door2To, 2],
    ] as const)
      project = await append(project, doorKey(target), skip);
    expect(rerollsOf(projectStructuredWorkspaceFixture(project)).rerolls).toMatchObject({
      poolRemaining: 0,
      appendLocked: 'poolEmpty',
    });
    const removed = projectStructuredWorkspaceFixture(withArcana(project, []));
    const { rerolls } = rerollsOf(removed);
    expect(rerolls.rows).toHaveLength(3);
    expect(rerolls.appendLocked).toBeDefined();
    // The refused press is repaired by its Remove.
    const refused = removed.evaluation.findings.find(
      (finding) => finding.code === 'rerollUnavailable',
    );
    expect(refused?.origin).toEqual(rerolls.rows[0]!.address);
    expect(
      removed.workspace.findingsByRepairTarget.has(
        findingControlKey(rerolls.rows[0]!.address, 'delete'),
      ),
    ).toBe(true);
  });

  it('names a Fields cage by its door and cage', () => {
    const fields = withGoldenJudgments(withArcana(loadNemesisFieldsCheckpoint(), ['DoorReroll']));
    const projected = projectStructuredWorkspaceFixture(fields);
    const { interaction } = rerollsOf(projected, 'H', 'golden-h-intro');
    expect(
      interaction
        .targets(undefined)
        .sections.flatMap((section) => section.items)
        .map((item) => item.label),
    ).toContain('Door 1 Cage 1');
  });

  it("collects a rerolled door's final reward with its own details", async () => {
    // Door 1 rerolled into a Pom: the next room collects the Pom and resolves it.
    const project = replaceTestPlacedItem(
      base,
      await appendCommand(base, doorKey(doorTo), 1),
      createOccurrenceAddress(f, doorTo),
    );
    const reroll = project.route.biomes[0]!.topology!.occurrences.find(
      (occurrence) => occurrence.occurrenceId === source,
    )!.roomActions.order.find((action) => action.kind === 'reroll');
    expect(
      reroll?.kind === 'reroll' &&
        rerollResult(
          project.route.biomes[0]!.topology!,
          createIncomingRewardAddress(f, doorTo),
          reroll.rerollId,
        ),
    ).toEqual({ rewardType: 'StackUpgrade' });
    const projected = projectStructuredWorkspaceFixture(project);
    const next = requireWorkspaceBiome(projected.workspace, 'F').nodes.find(
      (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === doorTo,
    );
    const collect =
      next?.kind === 'occurrenceWorkbench'
        ? next.room.roomActions?.rows.find((row) => row.reference.kind === 'interactIncomingReward')
        : undefined;
    expect(collect?.label).toMatch(/Pom/);
    expect(collect?.rewardPayload?.control).toMatchObject({
      offer: { rewardType: 'MaxHealthDrop' },
      rerolledOffer: { rewardType: 'StackUpgrade' },
    });
    expect(collect?.rewardPayload?.control.levelResolutions?.length).toBeGreaterThan(0);
  });
});
