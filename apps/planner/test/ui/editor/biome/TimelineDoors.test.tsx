// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRoomActionAddress,
  createStartingRewardAddress,
  createTraitOfferAddress,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  loadSurfaceNOPQProject,
  nBiome,
  nLocalOccurrenceId,
  oBiome,
  oOccurrenceIds,
} from '@run-planner/test-fixtures/surface';
import {
  createCompleteFGProject,
  createGoldenFGHIProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenHBiome,
  goldenIBiome,
} from '@run-planner/test-fixtures/underworld';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { findingSelected, semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { semanticFindingKey } from '@planner/projections/evaluationProjection';
import { authoredProjectCommandDispatched } from '@planner/state/projectWorkspaceSlice';
import { PurchaseCost } from '@planner/ui/editor/biome/commerce/GoldAmount';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { biomeIcon } from '@planner/ui/artwork/roomArtwork';
import {
  doorsEditor,
  expandDoors,
  leaveOptionNames,
  openLeavePicker,
  renderWorkspace,
} from '@planner-test/support/biome-workbench';
import { hintOf } from '@planner-test/support/hints';
import { collectTestRequiredItems } from '@run-planner/test-fixtures/shared';

afterEach(cleanup);

const f = createBiomeAddress('Underworld', 'F');
const source = createOccurrenceId('golden-f-b2-e1');
const doorTo = createOccurrenceId('golden-f-b3-e1');

async function openTimeline(view: ReturnType<typeof renderWorkspace>) {
  act(() =>
    view.application.store.dispatch(semanticOwnerFocused(createOccurrenceAddress(f, source))),
  );
  const details = screen.getByRole('complementary', { name: 'Details' });
  await view.user.click(within(details).getByRole('tab', { name: 'Room Timeline' }));
  return details;
}

function history(view: ReturnType<typeof renderWorkspace>) {
  return view.application.store.getState().projectWorkspace.history!;
}

describe('a room’s doors on its Timeline', () => {
  it('opens its doors in one popover only when asked, until the next navigation', async () => {
    const view = renderWorkspace(loadUnderworldFGCheckpoint(), 'Underworld', 'F');
    const details = await openTimeline(view);
    const before = history(view);
    const trigger = () => within(details).getByRole('button', { name: 'Edit doors' });
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog', { name: 'Doors' })).toBeNull();
    // The marker's name and its chips are one control, with no chip a control of its own.
    expect(within(trigger()).getByText('Doors opened')).toBeTruthy();
    expect(within(details).getByLabelText('Doors opened').querySelectorAll('button')).toHaveLength(
      1,
    );

    await view.user.click(trigger());
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(within(doorsEditor()).getByRole('region', { name: 'Door details' })).toBeTruthy();

    // A visit to another room and back leaves them shut.
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(f, createOccurrenceId('golden-f-start'))),
      ),
    );
    await openTimeline(view);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    // Opening and closing is no authored edit.
    expect(history(view)).toBe(before);

    // Navigating to a door's owner opens the doors.
    act(() =>
      view.application.store.dispatch(semanticOwnerFocused(createIncomingRewardAddress(f, doorTo))),
    );
    expect(within(doorsEditor()).getByRole('region', { name: 'Door details' })).toBeTruthy();
  });

  it('marks its line with a door finding without opening, and opens on navigation to it', async () => {
    const view = renderWorkspace(loadUnderworldFGCheckpoint(), 'Underworld', 'F');
    const details = await openTimeline(view);
    const trigger = () => within(details).getByRole('button', { name: 'Edit doors' });
    expect(trigger().hasAttribute('data-has-findings')).toBe(false);

    // A door reward the bag cannot give is a finding the doors repair.
    const doorTwo = createIncomingRewardAddress(f, createOccurrenceId('golden-f-b3-e2'));
    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceIncomingReward',
          reward: doorTwo,
          value: { rewardType: 'MaxHealthDrop' },
        }),
      ),
    );
    const finding = view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.find(
        (candidate) => semanticAddressKey(candidate.origin) === semanticAddressKey(doorTwo),
      );
    if (finding === undefined) throw new Error('missing door reward finding');
    expect(trigger().hasAttribute('data-has-findings')).toBe(true);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');

    // Navigating to the finding opens them, so its target shows.
    act(() =>
      view.application.store.dispatch(
        findingSelected({ key: semanticFindingKey(finding), origin: finding.origin }),
      ),
    );
    expect(within(doorsEditor()).getByRole('region', { name: 'Door details' })).toBeTruthy();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
  });

  it('stays shut while the room’s doors are the next required input', async () => {
    const start = createOccurrenceId('timeline-doors-f-start');
    let project = createProjectDocument(catalog, {
      projectId: 'timeline-doors-frontier',
      routeKey: 'Underworld',
      configuredBiomeCount: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateStart',
      biome: f,
      occurrenceId: start,
      gameName: 'F_Opening01',
    });
    // The starting boon is settled and collected, so the room's walk reaches its doors.
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(createIncomingRewardAddress(f, start), 'source'),
      value: {
        kind: 'traits',
        giverKey: 'Apollo',
        options: [
          { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
          { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
          { traitKey: 'ApolloCastBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    project = collectTestRequiredItems(project);
    const view = renderWorkspace(project, 'Underworld', 'F');
    act(() =>
      view.application.store.dispatch(semanticOwnerFocused(createOccurrenceAddress(f, start))),
    );
    const details = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(details).getByRole('tab', { name: 'Room Timeline' }));
    expect(
      within(details).getByRole('button', { name: 'Edit doors' }).getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('picks the exit on the Leave row as one authored step', async () => {
    const view = renderWorkspace(loadUnderworldFGCheckpoint(), 'Underworld', 'F');
    const details = await openTimeline(view);
    const before = history(view).past.length;
    const options = await openLeavePicker(view.user, details);
    await view.user.click(within(options).getByRole('option', { name: /^Door 2 ·/ }));
    expect(history(view).past).toHaveLength(before + 1);
    const decision = history(view)
      .present.route.biomes.find((biome) => biome.biomeKey === 'F')!
      .topology!.decisions.find(
        (candidate) =>
          candidate.kind === 'exit' &&
          candidate.source.kind === 'occurrence' &&
          candidate.source.occurrenceId === source,
      );
    expect(decision?.kind === 'exit' ? decision.selection : undefined).toEqual({
      kind: 'normal',
      exitKey: 'exit2',
    });
    // The chosen door is the picked option.
    const names = leaveOptionNames(await openLeavePicker(view.user, details));
    expect(names.filter((name) => name.endsWith('(picked)'))).toEqual([
      expect.stringMatching(/^Door 2 · /),
    ]);
  });

  it('shows each press’s door chips as that press leaves them', async () => {
    let project = applyProjectCommand(loadUnderworldFGCheckpoint(), catalog, {
      kind: 'ReplaceManualArcanaSelection',
      route: { kind: 'route', routeKey: 'Underworld' },
      arcanaKeys: ['DoorReroll'],
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertReroll',
      occurrence: createOccurrenceAddress(f, source),
      target: { kind: 'door', exitKey: 'exit1', occurrenceId: doorTo },
      reward: { rewardType: 'RoomMoneyDrop' },
      index: project.route.biomes[0]!.topology!.occurrences.find(
        (candidate) => candidate.occurrenceId === source,
      )!.roomActions.order.length,
    });
    const press = project.route.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.occurrenceId === source,
    )!.roomActions.order.find((action) => action.kind === 'reroll');
    if (press?.kind !== 'reroll') throw new Error('Door 1 press is missing');
    const view = renderWorkspace(project, 'Underworld', 'F');
    const details = await openTimeline(view);
    const row = details.querySelector<HTMLElement>(
      `[data-room-action-key="${CSS.escape(
        createRoomActionAddress(f, source, JSON.stringify(['reroll', press.rerollId])).actionKey,
      )}"]`,
    );
    if (row === null) throw new Error('Door 1 press row is missing');
    // The row names its pressed door by the door alone: Erebus's upright door, its number.
    const [pressed] = within(within(row).getByRole('list', { name: 'Door 1' })).getAllByRole(
      'listitem',
    );
    const pressedFace = pressed!.querySelector<HTMLElement>('.door-chip-face')!;
    expect([...pressedFace.children].map((part) => part.className)).toEqual(['door-chip-door']);
    expect(pressedFace.querySelector<HTMLElement>('.door-chip-door')!.dataset.doorKind).toBe(
      'upright',
    );
    expect(pressedFace.textContent).toBe('1');
    const [doorOne] = within(within(row).getByRole('list', { name: 'Door summary' })).getAllByRole(
      'listitem',
    );
    // The press row shows Door 1 with the reward its press left: Gold.
    const gold = rewardIcon('RoomMoneyDrop');
    expect([...doorOne!.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toContain(
      gold,
    );
    // The Doors opened row keeps Door 1's first draw.
    const firstDraw = within(details)
      .getByRole('button', { name: 'Edit doors' })
      .querySelector<HTMLElement>('.timeline-door-chip')!;
    expect(
      [...firstDraw.querySelectorAll('img')].map((img) => img.getAttribute('src')),
    ).not.toContain(gold);
  });
});

describe('a fixed exit on its Leave room row', () => {
  async function leaveTrigger(
    view: ReturnType<typeof renderWorkspace>,
    room: ReturnType<typeof createOccurrenceAddress>,
  ) {
    act(() => view.application.store.dispatch(semanticOwnerFocused(room)));
    const details = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(details).getByRole('tab', { name: 'Room Timeline' }));
    return within(within(details).getByRole('listitem', { name: 'Leave room' })).getByRole(
      'button',
      { name: 'Exit door' },
    );
  }

  const sources = (element: HTMLElement) =>
    [...element.querySelectorAll('img')].map((img) => img.getAttribute('src'));

  it('shows a Postboss leading into the next biome by that biome', async () => {
    const view = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'F');
    const trigger = await leaveTrigger(
      view,
      createOccurrenceAddress(f, createOccurrenceId('golden-f-preboss-shop:postboss')),
    );
    expect(sources(trigger)).toEqual([biomeIcon('G')]);
    const options = await openLeavePicker(view.user, screen.getByRole('complementary'));
    const way = within(options).getAllByRole('option')[0]!;
    expect(way.getAttribute('aria-label')).toBe('Oceanus');
    expect(sources(way)).toEqual([biomeIcon('G')]);
  });

  it('keeps the run’s completion as words', async () => {
    const view = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'I');
    const trigger = await leaveTrigger(
      view,
      createOccurrenceAddress(goldenIBiome, createOccurrenceId('golden-i-preboss:boss')),
    );
    expect(sources(trigger)).toEqual([]);
    expect(trigger.textContent).toBe('The run is complete — congratulations.');
  });
});

describe('a room’s door notes', () => {
  const sideRoom = createOccurrenceAddress(nBiome, nLocalOccurrenceId('combat05', 'sideDoor1'));

  async function openRoom(view: ReturnType<typeof renderWorkspace>, room: typeof sideRoom) {
    act(() => view.application.store.dispatch(semanticOwnerFocused(room)));
    const details = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(details).getByRole('tab', { name: 'Room Timeline' }));
    return details;
  }

  const noteText = (marker: Element) => marker.getAttribute('aria-description');

  it('hints the hidden door’s name with its note, in no notes section', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'N');
    const doors = expandDoors(await openRoom(view, sideRoom));
    expect(screen.queryByRole('complementary', { name: 'Notes' })).toBeNull();
    const door = within(doors).getByRole('article', { name: 'Hidden return door' });
    const name = within(door).getByRole('group', { name: 'Hidden' });
    expect(noteText(name)).toBe(
      'Its room and reward are drawn when the doors first unlock, before any side door.',
    );
    expect(name.tabIndex).toBe(0);
  });

  it('hints the door table’s Reward column with the Fields cage order', async () => {
    const view = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'H');
    const details = await openRoom(
      view,
      createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-miniboss01')),
    );
    const column = within(expandDoors(details)).getByRole('group', { name: 'Reward' });
    expect(noteText(column)).toBe('Cage rewards appear bottom to top on the door');
    expect(column.tabIndex).toBe(0);
  });

  it('hints a boss door’s fixed pool with its note', async () => {
    const view = renderWorkspace(createGoldenFGHIProject(), 'Underworld', 'H');
    const details = await openRoom(
      view,
      createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-preboss-shop')),
    );
    expect(
      noteText(within(expandDoors(details)).getByRole('group', { name: 'Major Reward' })),
    ).toBe('Fixed for this boss');
  });
});

describe('a room’s last Timeline row', () => {
  it('offers a lone door as the way out, with ending the plan', async () => {
    const view = renderWorkspace(loadUnderworldFGCheckpoint(), 'Underworld', 'F');
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(f, createOccurrenceId('golden-f-start'))),
      ),
    );
    const details = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(details).getByRole('tab', { name: 'Room Timeline' }));
    expect(leaveOptionNames(await openLeavePicker(view.user, details))).toEqual([
      'Door 1 · Combat 02 (picked)',
      'End plan here',
    ]);
  });

  it('puts a Ship room’s doors and last row in its last phase only', async () => {
    const view = renderWorkspace(loadSurfaceNOPQProject(), 'Surface', 'O');
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(oBiome, oOccurrenceIds.combat07)),
      ),
    );
    const details = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(details).getByRole('tab', { name: 'Intro Timeline' }));
    expect(within(details).queryByRole('listitem', { name: 'Leave room' })).toBeNull();
    expect(within(details).getByRole('listitem', { name: 'Select wheel' })).toBeTruthy();
    await view.user.click(within(details).getByRole('tab', { name: 'Phase 1 Timeline' }));
    expect(within(details).getByLabelText('Doors opened')).toBeTruthy();
    expect(within(details).getByRole('listitem', { name: 'Leave room' })).toBeTruthy();
    expect(within(details).queryByRole('listitem', { name: 'Select wheel' })).toBeNull();
  });
});

describe('a room with no way on planned yet', () => {
  it('keeps a last row whose picker waits on the door that leads there', async () => {
    const view = renderWorkspace(createCompleteFGProject(), 'Underworld', 'F');
    // An unpicked door's room is not on the route: nothing leads on from it.
    act(() =>
      view.application.store.dispatch(
        semanticOwnerFocused(createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(2, 2))),
      ),
    );
    const details = screen.getByRole('complementary', { name: 'Details' });
    await view.user.click(within(details).getByRole('tab', { name: 'Room Timeline' }));
    const leave = within(details).getByRole('listitem', { name: 'Leave room' });
    const picker = within(leave).getByRole('button', { name: 'Exit door' });
    expect(picker).toHaveProperty('disabled', true);
    expect(hintOf(picker)).toBe('Waits on an earlier choice.');
    expect(within(details).queryByRole('button', { name: 'End plan here' })).toBeNull();
  });
});

describe('a purchase’s chance to afford', () => {
  it('tells the gold held just before the purchase on hover', () => {
    render(
      <PurchaseCost
        affordability={{ label: '>99%', tone: 'high', balanceBefore: { label: '1413 ±90' } }}
        price={{ label: '650' }}
      />,
    );
    const figure = screen.getByText('>99%').closest<HTMLElement>('.purchase-affordability');
    expect(figure?.dataset.hint).toBe('1413 ±90 gold before this purchase');
    expect(figure?.tabIndex).toBe(0);
  });
});
