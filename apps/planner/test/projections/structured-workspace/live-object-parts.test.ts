import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { loadSurfaceNOCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadNemesisFieldsCheckpoint } from '@run-planner/test-fixtures/underworld';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';
import type {
  WorkspaceLiveItem,
  WorkspaceRoomLive,
} from '@planner/projections/structured-workspace';

const g = createBiomeAddress('Underworld', 'G');
const o = createBiomeAddress('Surface', 'O');
const lockedHost = createOccurrenceAddress(g, createOccurrenceId('golden-g-b1-e1'));
const ship = createOccurrenceId('surface-o-combat04');

function withArcana(project: ProjectDocument, arcanaKeys: readonly string[]): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: { kind: 'route', routeKey: project.route.routeKey },
    arcanaKeys,
  });
}

/** The golden route's due F and G Boss Judgment draws, so the run reaches G and the Fields. */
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

/** A door-reroll card holder whose G room's Door 2 is locked. */
function lockedDoorProject(): ProjectDocument {
  return withGoldenJudgments(
    applyProjectCommand(withArcana(loadUnderworldFGCheckpoint(), ['DoorReroll']), catalog, {
      kind: 'ReplaceLockedExit',
      occurrence: lockedHost,
      exitKey: 'exit2',
      locked: true,
    }),
  );
}

/** A door-reroll card holder reaching O, its first ship wheel offering `offerCount` offers. */
function shipProject(offerCount: 1 | 2): ProjectDocument {
  let project = withArcana(loadSurfaceNOCheckpoint(), ['DoorReroll']);
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceJudgmentArcana',
    judgment: {
      kind: 'judgmentArcana',
      routeKey: 'Surface',
      biomeKey: 'N',
      occurrenceId: createOccurrenceId('surface-n-preboss:boss'),
      phaseKey: 'Encounter',
    },
    arcanaKeys: ['ScreenReroll', 'TradeOff', 'StartingGold', 'HealthRegen', 'BonusDodge'],
  });
  if (offerCount === 1) return project;
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceRewardWheelOfferCount',
    wheel: createRewardWheelAddress(o, ship, 'wheel1'),
    offerCount,
  });
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceRewardWheelOffer',
    offer: createRewardWheelOfferAddress(o, ship, 'wheel1', 'offer2'),
    value: { rewardType: 'RoomMoneyDrop' },
  });
}

function roomOf(project: ProjectDocument, biomeKey: string, occurrenceId: string) {
  const projected = projectStructuredWorkspaceFixture(project);
  const room = requireWorkspaceBiome(projected.workspace, biomeKey).nodes.find(
    (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === occurrenceId,
  );
  if (room?.kind !== 'occurrenceWorkbench' || room.room.roomActions?.live === undefined)
    throw new Error(`${occurrenceId} has no live row`);
  return { projected, actions: room.room.roomActions, live: room.room.roomActions.live };
}

/** Each thing a gap adds with its picks: label, what it stands for, each pick and its refusal. */
function adds(live: WorkspaceRoomLive, index: number, items: readonly WorkspaceLiveItem[]) {
  const menu = live.menuAt({ kind: 'gap', index }).load();
  return items.map((item) => [
    item.label,
    item.stands,
    (menu?.items.get(item.key) ?? []).map((entry) =>
      entry.disabled === undefined ? [entry.label] : [entry.label, entry.disabled],
    ),
  ]);
}

/** Each door's or offer's press at a gap: its owner, the reward it rolls away, its spend. */
function presses(live: WorkspaceRoomLive, index: number, items: readonly WorkspaceLiveItem[]) {
  const menu = live.menuAt({ kind: 'gap', index }).load();
  return items.flatMap((item) =>
    (menu?.items.get(item.key) ?? []).flatMap((entry) =>
      entry.take.kind === 'rerollPress'
        ? [[item.label, entry.rolls?.rewardType, entry.rerollSpend]]
        : [],
    ),
  );
}

const door = (exitKey: string) => ({ kind: 'door', exitKey });
const waitsOnUnlock = { reason: 'Unlock this door first.', inline: true };

describe('live door and wheel offer chips', () => {
  it("lists each door's unlock and reroll on its own chip, a locked door's reroll waiting", () => {
    const { live } = roomOf(lockedDoorProject(), 'G', lockedHost.occurrenceId);
    expect(adds(live, live.frontier, live.adds)).toEqual([
      ['Door 1', door('exit1'), [['Reroll']]],
      ['Door 2', door('exit2'), [['Unlock'], ['Reroll', waitsOnUnlock]]],
    ]);
  });

  it('frees a door to reroll after its unlock and keeps it waiting in a gap before', () => {
    const before = roomOf(lockedDoorProject(), 'G', lockedHost.occurrenceId).live;
    const unlock = before
      .menuAt({ kind: 'gap', index: before.frontier })
      .load()
      ?.items.get(before.adds[1]!.key)?.[0]?.take;
    if (unlock?.kind !== 'staged') throw new Error('the unlock is not staged');
    const unlocked = unlock.commands.reduce(
      (project, command) => applyProjectCommand(project, catalog, command),
      lockedDoorProject(),
    );
    const { live } = roomOf(unlocked, 'G', lockedHost.occurrenceId);
    expect(adds(live, live.frontier, live.adds)).toEqual([
      ['Door 1', door('exit1'), [['Reroll']]],
      ['Door 2', door('exit2'), [['Reroll']]],
    ]);
    const gap = live.gaps.find((candidate) => candidate.index === before.frontier)!;
    expect(adds(live, gap.index, gap.adds)).toEqual([
      ['Door 1', door('exit1'), [['Reroll']]],
      ['Door 2', door('exit2'), [['Reroll', waitsOnUnlock]]],
    ]);
  });

  it("binds a door chip's reroll to its door and gap", () => {
    const { projected, live } = roomOf(lockedDoorProject(), 'G', lockedHost.occurrenceId);
    const take = live
      .menuAt({ kind: 'gap', index: live.frontier })
      .load()
      ?.items.get(live.adds[0]!.key)?.[0]?.take;
    if (take?.kind !== 'rerollPress' || take.target === undefined)
      throw new Error('the reroll names no door');
    const interaction = projected.workspace.interactions.roomRerolls.get(take.interactionKey)!;
    expect(interaction.pressIntent(take.target, take.index)?.command).toMatchObject({
      kind: 'InsertReroll',
      occurrence: lockedHost,
      target: { kind: 'door', exitKey: 'exit1', occurrenceId: 'golden-g-b2-e1' },
      index: live.frontier,
    });
    expect(take.target).toBe(
      semanticAddressKey(createIncomingRewardAddress(g, createOccurrenceId('golden-g-b2-e1'))),
    );
  });

  it("lists a door into a Fields room by its cages' rerolls", () => {
    const fields = withGoldenJudgments(withArcana(loadNemesisFieldsCheckpoint(), ['DoorReroll']));
    const { live } = roomOf(fields, 'H', 'golden-h-intro');
    expect(adds(live, live.frontier, live.adds)).toEqual([
      ['Door 1', door('exit1'), [['Reroll cage 1'], ['Reroll cage 2']]],
    ]);
  });

  it("lists a one-offer wheel's offer on its own chip", () => {
    const { live } = roomOf(shipProject(1), 'O', ship);
    const gap = live.gaps.find((candidate) => candidate.index === 0)!;
    expect(adds(live, 0, gap.adds)).toEqual([
      ['Offer', { kind: 'wheelOffer', wheelKey: 'wheel1', offerKey: 'offer1' }, [['Reroll']]],
    ]);
  });

  it("lists a two-offer wheel's offers on their own chips, by side", () => {
    const { live } = roomOf(shipProject(2), 'O', ship);
    const gap = live.gaps.find((candidate) => candidate.index === 0)!;
    expect(adds(live, 0, gap.adds)).toEqual([
      [
        'L Offer',
        { kind: 'wheelOffer', wheelKey: 'wheel1', offerKey: 'offer1', side: 'L' },
        [['Reroll']],
      ],
      [
        'R Offer',
        { kind: 'wheelOffer', wheelKey: 'wheel1', offerKey: 'offer2', side: 'R' },
        [['Reroll']],
      ],
    ]);
  });

  it('pictures each press with the reward it rolls away there and its spend', () => {
    const { live } = roomOf(lockedDoorProject(), 'G', lockedHost.occurrenceId);
    expect(presses(live, live.frontier, live.adds)).toEqual([
      ['Door 1', 'MetaCurrencyBigDrop', { cost: 1, held: 10 }],
      ['Door 2', 'MetaCardPointsCommonBigDrop', { cost: 1, held: 10 }],
    ]);
  });

  it('rolls away the reward an earlier press left, at the gaps after it only', async () => {
    const before = roomOf(lockedDoorProject(), 'G', lockedHost.occurrenceId);
    const take = before.live
      .menuAt({ kind: 'gap', index: before.live.frontier })
      .load()
      ?.items.get(before.live.adds[0]!.key)?.[0]?.take;
    if (take?.kind !== 'rerollPress' || take.target === undefined)
      throw new Error('the reroll names no door');
    const pressed = before.projected.workspace.interactions.roomRerolls
      .get(take.interactionKey)!
      .pressIntent(take.target, take.index)!.command;
    if (pressed.kind !== 'InsertReroll') throw new Error('expected a room press');
    // The press placed with the first reward its own picker offers.
    const unset = applyProjectCommand(lockedDoorProject(), catalog, pressed);
    const list = projectStructuredWorkspaceFixture(unset).workspace.interactions.roomRerolls.get(
      take.interactionKey,
    )!;
    const resolver = list.rowReward(take.rowKey!);
    const reward = resolver
      .model(await resolver.load(), 'type')
      .sections.flatMap((section) => section.items)
      .find((item) => !item.disabled && item.value.payload === undefined)!.value;
    const { live } = roomOf(
      applyProjectCommand(lockedDoorProject(), catalog, { ...pressed, reward }),
      'G',
      lockedHost.occurrenceId,
    );
    expect(presses(live, live.frontier, live.adds)).toEqual([
      ['Door 1', reward.rewardType, { cost: 1, held: 9 }],
      ['Door 2', 'MetaCardPointsCommonBigDrop', { cost: 1, held: 9 }],
    ]);
    const gap = live.gaps.find((candidate) => candidate.index === before.live.frontier)!;
    expect(presses(live, gap.index, gap.adds)).toEqual([
      ['Door 1', 'MetaCurrencyBigDrop', { cost: 1, held: 10 }],
      ['Door 2', 'MetaCardPointsCommonBigDrop', { cost: 1, held: 10 }],
    ]);
  });

  it("lists each wheel offer's press with the offer it rolls away", () => {
    const { live } = roomOf(shipProject(2), 'O', ship);
    const gap = live.gaps.find((candidate) => candidate.index === 0)!;
    expect(presses(live, 0, gap.adds)).toEqual([
      ['L Offer', 'MaxHealthDrop', { cost: 1, held: 10 }],
      ['R Offer', 'RoomMoneyDrop', { cost: 1, held: 10 }],
    ]);
  });

  it("gives the map's door marks the same door actions as the live row", () => {
    const { live } = roomOf(lockedDoorProject(), 'G', lockedHost.occurrenceId);
    const menu = live.menuAt({ kind: 'moment', index: live.frontier }).load();
    expect(
      live.items.flatMap((item) =>
        item.stands === undefined
          ? []
          : [
              [
                item.stands,
                item.verbs.map((verb) =>
                  verb.refused === undefined ? [verb.label] : [verb.label, verb.refused],
                ),
                (menu?.items.get(item.key) ?? []).map((entry) => entry.label),
              ],
            ],
      ),
    ).toEqual([
      [door('exit1'), [['Reroll']], ['Reroll']],
      [door('exit2'), [['Unlock'], ['Reroll', 'Unlock this door first.']], ['Unlock', 'Reroll']],
    ]);
  });

  it("gives a wheel offer's map mark its own press", () => {
    const { live } = roomOf(shipProject(2), 'O', ship);
    const gap = live.gaps.find((candidate) => candidate.index === 0)!;
    const menu = live.menuAt({ kind: 'moment', index: 0 }).load();
    expect(
      gap.items.flatMap((item) =>
        item.stands?.kind !== 'wheelOffer'
          ? []
          : [[item.stands.offerKey, (menu?.items.get(item.key) ?? []).map((entry) => entry.label)]],
      ),
    ).toEqual([
      ['offer1', ['Reroll']],
      ['offer2', ['Reroll']],
    ]);
  });
});
