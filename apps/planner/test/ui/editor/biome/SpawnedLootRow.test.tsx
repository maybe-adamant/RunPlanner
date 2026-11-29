// @vitest-environment jsdom

import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createEncounterPhaseAddress,
  createExitSelectionAddress,
  createLocalRewardAddress,
  createNemesisRandomEventAddress,
  createOccurrenceId,
  createTraitOfferAddress,
  type AuthoredNemesisRandomEventOutcome,
} from '@run-planner/engine/authored-project';
import type { WorkspaceOccurrenceWorkbenchNode } from '@planner/projections/structured-workspace';
import {
  loadSurfaceScheduledLifecycleCheckpoint,
  loadSurfaceShrineTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/surface';
import {
  loadNemesisPomSeaStarCheckpoint,
  loadUnderworldFGHCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  authorLegalPomResolutions,
  collectTestRequiredItems,
  settleTestEdit,
} from '@run-planner/test-fixtures/shared';
import {
  createGoldenFGHIProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenHBiome,
  replaceNemesisRandomEventInteraction,
} from '@run-planner/test-fixtures/underworld';
import { offerIcon, rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { pickupSourceBadgeIcon } from '@planner/ui/artwork/sourceBadgeArtwork';
import { renderOccurrenceWorkbench, workspaceBiome } from '@planner-test/support/biome-workbench';
import { takeLive } from '@planner-test/support/live-row';
import { occurrenceById, openRoomTab } from '@planner-test/support/occurrence-workbench';

afterEach(cleanup);

const combat03 = 'surface-p-1-1-p_combat03';

function render() {
  const view = renderOccurrenceWorkbench(
    loadSurfaceScheduledLifecycleCheckpoint(),
    'Surface',
    'P',
    occurrenceById(combat03),
  );
  openRoomTab('Room Timeline');
  return view;
}

function spawnedItems(): HTMLButtonElement[] {
  return within(screen.getByRole('listitem', { name: 'Spawned' })).getAllByRole('button');
}

function roomActions(view: ReturnType<typeof render>) {
  const node = workspaceBiome(view.application, 'Surface', 'P').nodes.find(
    (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
      candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === combat03,
  );
  return node!.room.roomActions!;
}

describe('spawn notice items', () => {
  it('focuses the Timeline row of a placed item', async () => {
    const view = render();
    const reward = roomActions(view).rows.find(
      (row) => row.reference.kind === 'interactIncomingReward' && !row.stale,
    )!;
    await view.user.click(spawnedItems()[0]!);
    expect(document.activeElement?.getAttribute('data-room-action-key')).toBe(reward.key);
  });

  it('picks a placed Pom Slice’s target in the same picker and takes both as one edit', async () => {
    const view = render();
    expect(
      within(screen.getByRole('listitem', { name: 'Spawned' })).getByRole('group', {
        name: 'Supply Chain',
      }),
    ).toBeTruthy();
    const before = view.application.store.getState().projectWorkspace.history!.past.length;
    await takeLive(view.user, /^Pom Slice/, 'Collect');
    // The target continues in the picker; no Pom dialog opens.
    const target = (await screen.findAllByRole('option')).find(
      (option) => option.getAttribute('aria-disabled') !== 'true',
    );
    if (target === undefined) throw new Error('the Pom Slice has no target to pick');
    expect(view.application.store.getState().editorSession.levelResolutionDialogTarget).toBeNull();
    await view.user.click(target);
    await waitFor(() =>
      expect(view.application.store.getState().projectWorkspace.history!.past).toHaveLength(
        before + 1,
      ),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    const poms = [
      ...view.application
        .selectStructuredWorkspace(view.application.store.getState())!
        .interactions.levelResolutions.values(),
    ];
    expect(
      poms.some((pom) => pom.value.kind === 'random' && pom.value.targetTraitKey !== null),
    ).toBe(true);
  });
});

describe('converted and copied loot', () => {
  it('focuses a Sea Star copy’s collect from its chip on the copied pickup’s row', async () => {
    const view = renderOccurrenceWorkbench(
      // Its Pom chosen, the walk collects it and Sea Star copies it.
      authorLegalPomResolutions(loadNemesisPomSeaStarCheckpoint()),
      'Underworld',
      'F',
      occurrenceById('golden-f-b5-e1'),
    );
    openRoomTab('Room Timeline');
    const node = workspaceBiome(view.application, 'Underworld', 'F').nodes.find(
      (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
        candidate.kind === 'occurrenceWorkbench' &&
        candidate.room.occurrenceId === 'golden-f-b5-e1',
    )!;
    const actions = node.room.roomActions!;
    const original = actions.rows.find((row) => row.sourceFamily?.kind === 'nemesisEvent')!;
    const copy = actions.rows.find((row) => row.sourceFamily?.kind === 'seaStar')!;
    const originalRow = document.querySelector<HTMLElement>(
      `[data-room-action-key="${CSS.escape(original.key)}"]`,
    )!;
    // The copy ends the row: the Pom, then its target, then Sea Star's copy.
    const editors = originalRow.querySelector<HTMLElement>('[data-timeline-cell="editors"]')!;
    const controls = within(editors).getAllByRole('button');
    expect(controls.length).toBeGreaterThan(1);
    expect(controls.at(-1)!.getAttribute('aria-label')).toMatch(/^Sea Star copy of \S/);
    await view.user.click(within(originalRow).getByRole('button', { name: /^Sea Star copy of / }));
    expect(document.activeElement?.getAttribute('data-room-action-key')).toBe(copy.key);
  });
});

function actionRow(key: string): HTMLElement {
  return document.querySelector<HTMLElement>(`[data-room-action-key="${CSS.escape(key)}"]`)!;
}

function sourceBadge(element: Element): string | null | undefined {
  return element.querySelector('.timeline-source-badge')?.getAttribute('src');
}

describe('source badges', () => {
  it('marks Supply Chain drops with their source and leaves the room reward bare', async () => {
    const view = render();
    const drops = () =>
      roomActions(view).rows.filter(
        (row) => row.sourceFamily?.kind === 'trait' && !row.stale && row.rank !== null,
      );
    await view.user.click(spawnedItems().at(-1)!);
    await waitFor(() => expect(drops().length).toBeGreaterThan(0));
    const drop = drops()[0]!;
    const badge = pickupSourceBadgeIcon(drop.sourceFamily);
    expect(badge).toBeDefined();
    expect(sourceBadge(actionRow(drop.key))).toBe(badge);
    const group = within(screen.getByRole('listitem', { name: 'Spawned' })).getByRole('group', {
      name: 'Supply Chain',
    });
    for (const chip of within(group).getAllByRole('button')) expect(sourceBadge(chip)).toBe(badge);
    const reward = roomActions(view).rows.find(
      (row) => row.reference.kind === 'interactIncomingReward' && !row.stale,
    )!;
    expect(sourceBadge(actionRow(reward.key))).toBeUndefined();
    expect(sourceBadge(spawnedItems()[0]!)).toBeUndefined();
  });

  it('marks a Sea Star copy’s collect with Sea Star, not the copy chip', () => {
    const view = renderOccurrenceWorkbench(
      // Its Pom chosen, the walk collects it and Sea Star copies it.
      authorLegalPomResolutions(loadNemesisPomSeaStarCheckpoint()),
      'Underworld',
      'F',
      occurrenceById('golden-f-b5-e1'),
    );
    openRoomTab('Room Timeline');
    const node = workspaceBiome(view.application, 'Underworld', 'F').nodes.find(
      (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
        candidate.kind === 'occurrenceWorkbench' &&
        candidate.room.occurrenceId === 'golden-f-b5-e1',
    )!;
    const actions = node.room.roomActions!;
    const original = actions.rows.find((row) => row.sourceFamily?.kind === 'nemesisEvent')!;
    const copy = actions.rows.find((row) => row.sourceFamily?.kind === 'seaStar')!;
    expect(pickupSourceBadgeIcon({ kind: 'seaStar' })).toBeDefined();
    expect(sourceBadge(actionRow(copy.key))).toBe(pickupSourceBadgeIcon({ kind: 'seaStar' }));
    const copyChip = within(actionRow(original.key)).getByRole('button', {
      name: /^Sea Star copy of /,
    });
    expect(sourceBadge(copyChip)).toBeUndefined();
  });
});

describe('Nemesis results', () => {
  const room = goldenFOccurrenceId(5, 1);
  const phase = createEncounterPhaseAddress(
    goldenFBiome,
    { kind: 'occurrence', occurrenceId: room },
    'Encounter',
  );

  /** Every spawn chip's item icon and source badge. */
  function renderedChips(value: AuthoredNemesisRandomEventOutcome, rewardType: string) {
    // Nemesis is met before her item spawns.
    const project = collectTestRequiredItems(
      replaceNemesisRandomEventInteraction(
        applyProjectCommand(createGoldenFGHIProject(), catalog, {
          kind: 'SelectEncounter',
          phase,
          encounterKey: 'NemesisRandomEvent',
        }),
        createNemesisRandomEventAddress(phase),
        value,
        { rewardType },
      ),
    );
    renderOccurrenceWorkbench(project, 'Underworld', 'F', occurrenceById(room));
    openRoomTab('Room Timeline');
    return [...document.querySelectorAll<HTMLElement>('[data-spawned-loot] .timeline-chip')].map(
      (chip) => [
        chip.querySelector('img:not(.corner-badge)')?.getAttribute('src'),
        sourceBadge(chip),
      ],
    );
  }

  const nemesis = pickupSourceBadgeIcon({ kind: 'nemesisEvent' });

  it.each([
    [{ kind: 'damageContest', result: 'success' }, 'MaxHealthDrop', 'MaxHealthDrop'],
    [{ kind: 'damageContest', result: 'failure' }, 'MaxHealthDrop', 'RoomRewardConsolationPrize'],
    [{ kind: 'damageTrade', response: 'accept' }, 'RoomMoneyDrop', 'RoomMoneyDrop'],
    [{ kind: 'freeItem' }, 'ArmorBoost', 'ArmorBoost'],
  ] as const)('shows the item %j spawns with the Nemesis badge', (value, offered, spawned) => {
    expect(nemesis).toBeDefined();
    expect(renderedChips(value, offered)).toEqual([[rewardIcon(spawned), nemesis]]);
  });
});

describe('Echo replays', () => {
  const bridge = createOccurrenceId('golden-h-bridge01');
  const combat09 = createOccurrenceId('golden-h-combat09');

  /** Echo's Reward Reward Reward taken on the H bridge, the earlier rewards set or not. */
  function renderReplay(earlierRewardsSet: boolean) {
    let project = settleTestEdit(createGoldenFGHIProject(), {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenHBiome, {
        kind: 'occurrence',
        occurrenceId: combat09,
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    project = settleTestEdit(project, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createEncounterPhaseAddress(
          goldenHBiome,
          { kind: 'occurrence', occurrenceId: bridge },
          'Encounter',
        ),
        'selection',
      ),
      value: {
        kind: 'traits',
        giverKey: 'Echo',
        options: [
          { traitKey: 'EchoLastReward' },
          { traitKey: 'DiminishingDodgeBoon' },
          { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: [],
      },
    });
    if (earlierRewardsSet) {
      project = settleTestEdit(project, {
        kind: 'ReplaceLocalReward',
        reward: createLocalRewardAddress(
          goldenHBiome,
          createOccurrenceId('golden-h-combat03'),
          'cages',
          'cage1',
        ),
        value: { rewardType: 'WeaponUpgrade' },
      });
      project = settleTestEdit(project, {
        kind: 'ReplaceLocalReward',
        reward: createLocalRewardAddress(goldenHBiome, combat09, 'cages', 'cage2'),
        value: { rewardType: 'MaxHealthDrop' },
      });
      project = collectTestRequiredItems(project);
    }
    const view = renderOccurrenceWorkbench(project, 'Underworld', 'H', occurrenceById(bridge));
    openRoomTab('Room Timeline');
    const replay = workspaceBiome(view.application, 'Underworld', 'H')
      .nodes.find(
        (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
          candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === bridge,
      )!
      .room.roomActions!.rows.find((row) => row.sourceFamily?.kind === 'echo')!;
    const chip = document.querySelector<HTMLElement>(
      '[data-spawned-loot="action"] .spawned-loot-group .timeline-chip',
    )!;
    return { replay, chip };
  }

  const itemIcon = (chip: Element) =>
    chip.querySelector('img:not(.corner-badge)')?.getAttribute('src');

  it('pictures the replayed reward its Collect row shows, badged by the Echo trait', () => {
    const { replay, chip } = renderReplay(true);
    const reward = replay.labelParts?.reward;
    expect(reward).toBeDefined();
    expect(itemIcon(chip)).toBe(offerIcon(reward!.offer));
    expect(sourceBadge(chip)).toBe(pickupSourceBadgeIcon(replay.sourceFamily));
  });

  it('shows an unknown replay as unknown, never as Echo', () => {
    const { replay, chip } = renderReplay(false);
    expect(replay.labelParts?.reward).toBeUndefined();
    expect(itemIcon(chip)).toBeUndefined();
    expect(chip.querySelector('.timeline-chip-unknown')).not.toBeNull();
    expect(sourceBadge(chip)).toBe(pickupSourceBadgeIcon(replay.sourceFamily));
  });

  it('shows the unknown replay waiting to be collected as unknown on its Next chip and map mark', async () => {
    const { replay } = renderReplay(false);
    const badge = pickupSourceBadgeIcon(replay.sourceFamily);
    const next = [...document.querySelectorAll<HTMLElement>('.live-chip')].find(
      (candidate) => sourceBadge(candidate) === badge,
    )!;
    expect(next.querySelector('.artwork-unknown')).not.toBeNull();
    expect(itemIcon(next)).toBeUndefined();
    const name = next.getAttribute('aria-label')!;
    await waitFor(() =>
      expect(
        document.querySelector(`.room-map-point[data-point='live'][aria-label='${name}']`),
      ).not.toBeNull(),
    );
    const mark = document.querySelector(
      `.room-map-point[data-point='live'][aria-label='${name}']`,
    )!;
    expect(mark.querySelector('.artwork-unknown')).not.toBeNull();
    expect(mark.querySelector('img')).toBeNull();
  });
});

describe('Hermes Shrine rows', () => {
  const postboss = 'surface-n-preboss:postboss';

  function renderPostboss() {
    const view = renderOccurrenceWorkbench(
      loadSurfaceShrineTravelDealCheckpoint(),
      'Surface',
      'N',
      occurrenceById(postboss),
    );
    openRoomTab('Room Timeline');
    const node = workspaceBiome(view.application, 'Surface', 'N').nodes.find(
      (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
        candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === postboss,
    )!;
    return node.room.roomActions!.rows;
  }

  it('marks a delivered item with the Shrine', () => {
    const rows = renderPostboss();
    const delivery = rows.find((row) => row.sourceFamily?.kind === 'hermesShrineDelivery')!;
    expect(pickupSourceBadgeIcon(delivery.sourceFamily)).toBeDefined();
    expect(sourceBadge(actionRow(delivery.key))).toBe(
      pickupSourceBadgeIcon({ kind: 'hermesShrineDelivery' }),
    );
  });

  it('leads a purchase with the Shrine carrying its slot or Travel Deal mark, then the item', () => {
    const rows = renderPostboss();
    const rush = rows.find((row) => row.slot !== undefined && !row.stale)!;
    const rushLabel = actionRow(rush.key).querySelector('[data-timeline-cell="label"]')!;
    const store = rushLabel.querySelector('.timeline-row-icon')!;
    expect(store.querySelector('.timeline-slot-badge')?.textContent).toBe(String(rush.slot));
    const item = rushLabel.querySelector('.row-reward-icon')!;
    expect(store.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(item.querySelector('.timeline-slot-badge, .timeline-source-badge')).toBeNull();

    const refill = rows.find((row) => row.travelDeal === true && !row.stale)!;
    const refillLabel = actionRow(refill.key).querySelector('[data-timeline-cell="label"]')!;
    const refillStore = refillLabel.querySelector('.timeline-row-icon')!;
    expect(refillStore.querySelector('.timeline-travel-deal-badge')).not.toBeNull();
    expect(refillStore.querySelector('span.timeline-slot-badge')).toBeNull();
    const refillItem = refillLabel.querySelector('.row-reward-icon')!;
    expect(
      refillItem.querySelector('.timeline-travel-deal-badge, .timeline-source-badge'),
    ).toBeNull();
  });
});

describe('locked loot', () => {
  function renderRoom(
    project: Parameters<typeof renderOccurrenceWorkbench>[0],
    routeKey: string,
    biomeKey: string,
    occurrenceId: string,
  ) {
    const view = renderOccurrenceWorkbench(
      project,
      routeKey,
      biomeKey,
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Timeline');
    const node = workspaceBiome(view.application, routeKey, biomeKey).nodes.find(
      (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
        candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
    )!;
    return { view, actions: node.room.roomActions! };
  }
  const spawnRows = (kind: 'moment' | 'unlocks') => [
    ...document.querySelectorAll<HTMLElement>(`[data-spawned-loot="${kind}"]`),
  ];
  const chips = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('.timeline-chip')];
  // A locked chip says so in its name; the lock badge itself is only drawn.
  const chipLocks = (row: HTMLElement) =>
    chips(row).map((chip) => chip.getAttribute('aria-label')?.endsWith(', locked') ?? false);

  it('locks Fields cage rewards on entry and frees each at its cage fight’s end', async () => {
    const { view, actions } = renderRoom(
      loadUnderworldFGHCheckpoint(),
      'Underworld',
      'H',
      'golden-h-combat02',
    );
    const [entry] = spawnRows('moment');
    // Two cages, then two optional rewards that are takeable at once.
    expect(chipLocks(entry!)).toEqual([true, true, false, false]);
    const unlocks = spawnRows('unlocks');
    expect(unlocks.map((row) => chips(row).length)).toEqual([1, 1]);
    for (const row of unlocks) expect(chipLocks(row)).toEqual([false]);
    const cage = actions.rows.find(
      (row) => row.reference.kind === 'interactLocalReward' && row.reference.slotKey === 'cage2',
    )!;
    // Spawned and Unlocks rows are notices hanging under their cause; the collect they lead to
    // is an action with its handle.
    const handleCell = (row: HTMLElement) => row.querySelector('[data-timeline-cell="handle"]')!;
    for (const row of [entry!, ...unlocks]) {
      expect(row.classList).toContain('timeline-row-notice');
      expect(row.hasAttribute('data-timeline-hook')).toBe(true);
      expect(handleCell(row).querySelector('[data-reorder-handle]')).toBeNull();
    }
    expect(actionRow(cage.key).classList).not.toContain('timeline-row-notice');
    expect(handleCell(actionRow(cage.key)).querySelector('[data-reorder-handle]')).not.toBeNull();
    await view.user.click(chips(unlocks[0]!)[0]!);
    expect(document.activeElement?.getAttribute('data-room-action-key')).toBe(cage.key);
  });

  it('locks an H miniboss reward at its encounter start until the encounter ends', async () => {
    const { view, actions } = renderRoom(
      loadUnderworldFGHCheckpoint(),
      'Underworld',
      'H',
      'golden-h-miniboss01',
    );
    expect(spawnRows('moment').map(chipLocks)).toEqual([[true]]);
    const [unlock] = spawnRows('unlocks');
    const reward = actions.rows.find(
      (row) => row.reference.kind === 'interactIncomingReward' && !row.stale,
    )!;
    await view.user.click(chips(unlock!)[0]!);
    expect(document.activeElement?.getAttribute('data-room-action-key')).toBe(reward.key);
  });
});
