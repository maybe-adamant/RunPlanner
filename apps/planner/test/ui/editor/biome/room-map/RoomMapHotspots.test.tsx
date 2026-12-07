// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createEncounterPhaseAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRouteStartKeepsakeSelectionAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import {
  createCompleteFGProject,
  createGoldenFGHIProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenGBiome,
} from '@run-planner/test-fixtures/underworld';
import { loadSurfaceNOPQProject, pOccurrenceId } from '@run-planner/test-fixtures/surface';
import {
  loadNemesisFieldsCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
  loadUnderworldZagreusContractCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadSurfaceNOPQCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { renderOccurrenceWorkbench, renderWorkspace } from '@planner-test/support/biome-workbench';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import {
  occurrenceById,
  openRoomTab,
  reachedAnomalyProject,
} from '@planner-test/support/occurrence-workbench';
import { liveRow, saveStaged, takeLive } from '@planner-test/support/live-row';
import { withoutRoomActionOrder } from '@planner-test/support/gallery/galleryCase';

afterEach(() => cleanup());

type User = ReturnType<typeof renderOccurrenceWorkbench>['user'];

const map = () =>
  screen
    .getAllByRole('region')
    .find((region) => region.getAttribute('aria-label')?.endsWith(' map'))!;
const hotspot = (name: string | RegExp) => within(map()).getByRole('button', { name });
const strip = () => screen.getByRole('slider', { name: 'Moment' });
const caption = () => strip().getAttribute('aria-valuetext');
/** The strip's moments as its marks key them. */
const momentKeys = (): string[] =>
  [...strip().parentElement!.querySelectorAll<HTMLElement>('[data-moment]')].map(
    (mark) => mark.dataset.moment!,
  );

/** Steps the moment rail until its caption names the wanted moment. */
async function selectMoment(user: User, wanted: string): Promise<void> {
  strip().focus();
  for (let step = 0; step < 40; step += 1) {
    if (caption() === wanted) return;
    await user.keyboard('{ArrowRight}');
  }
  throw new Error(`no moment ${wanted}`);
}

/** The marks the map draws: each name, and whether it shows its reward face. */
const marks = () =>
  [
    ...map().querySelectorAll<HTMLElement>('.room-map-door, .room-map-point[data-point="live"]'),
  ].map(
    (mark) =>
      `${mark.getAttribute('aria-label')}${mark.querySelector('.room-map-door-face') === null ? '' : ' [face]'}`,
  );

/** The marks circled as interactable at the moment shown. */
const circled = () =>
  [...map().querySelectorAll<HTMLElement>('[data-interactable]')].map((mark) =>
    mark.getAttribute('aria-label'),
  );
const keyNames = () =>
  within(map())
    .getAllByRole('listitem')
    .map((item) => item.textContent);

const timelineRows = () => [
  ...screen
    .getByRole('list', { name: 'Room timeline' })
    .querySelectorAll<HTMLElement>(':scope > li'),
];

/** The room's Timeline in the biome workspace, whose rooms carry their doors. */
async function roomTimeline(
  project: ProjectDocument,
  biome: typeof goldenFBiome,
  occurrenceId: string,
): Promise<User> {
  const view = renderWorkspace(project, 'Underworld', biome.biomeKey);
  act(() => {
    view.application.store.dispatch(
      semanticOwnerFocused(createOccurrenceAddress(biome, createOccurrenceId(occurrenceId))),
    );
  });
  await view.user.click(screen.getByRole('tab', { name: 'Room Timeline' }));
  return view.user;
}

describe('room map hotspots', () => {
  it("opens a thing's Timeline verbs on its spot and selects the row an edit places", async () => {
    const view = renderOccurrenceWorkbench(
      withoutRoomActionOrder(
        loadUnderworldWorldShopTravelDealCheckpoint(),
        'F',
        'golden-f-preboss-shop',
      ),
      'Underworld',
      'F',
      occurrenceById('golden-f-preboss-shop'),
    );
    openRoomTab('Room Timeline');
    expect(caption()).toBe('Now');
    await view.user.click(hotspot('Max Health'));
    // The shop item lists only its own purchase, as the Timeline's World Shop does for it.
    const picker = screen.getByRole('dialog', { name: 'Max Health' });
    // It reads as its verb and the item's picture, named in full.
    const [buy, ...others] = within(picker).getAllByRole('option');
    expect(others).toEqual([]);
    expect(buy!.getAttribute('aria-label')).toBe('Buy Max Health');
    expect(buy!.querySelector('.contextual-picker-item-label')?.textContent).toBe('Buy');
    expect(buy!.getAttribute('data-hint')).toBe('Max Health');
    await view.user.click(within(picker).getByRole('option', { name: 'Buy Max Health' }));
    // The purchase is the whole edit: the restock is its own decision. It selects its row.
    await waitFor(() => expect(caption()).toBe('After: Buy Max Health'));
    expect(
      screen.getByRole('region', { name: 'Room Timeline' }).querySelector('[aria-expanded="true"]'),
    ).toBeNull();
  });

  it('moves on one moment from a frontier pick on the Timeline, and stays on a repair', async () => {
    const view = renderOccurrenceWorkbench(
      withoutRoomActionOrder(
        loadUnderworldWorldShopTravelDealCheckpoint(),
        'F',
        'golden-f-preboss-shop',
      ),
      'Underworld',
      'F',
      occurrenceById('golden-f-preboss-shop'),
    );
    openRoomTab('Room Timeline');
    // The live row stands at the frontier: its pick lands on the row it places.
    await takeLive(view.user, 'World Shop', 'Buy Max Health');
    await waitFor(() => expect(caption()).toBe('After: Buy Max Health'));
    // A boon bought before it, from the map, is a repair: the moment stays through its dialog.
    const keys = momentKeys();
    strip().focus();
    await view.user.keyboard('{ArrowLeft}{ArrowLeft}');
    const earlier = caption();
    expect(earlier).not.toBe('After: Buy Max Health');
    await view.user.click(hotspot('Apollo'));
    await view.user.click(screen.getByRole('option', { name: 'Buy Apollo' }));
    await saveStaged(view.user);
    await waitFor(() => expect(momentKeys()).not.toEqual(keys));
    expect(caption()).toBe(earlier);
  });

  it('opens another shop item’s purchase at a purchase’s moment', async () => {
    const view = renderOccurrenceWorkbench(
      loadUnderworldWorldShopTravelDealCheckpoint(),
      'Underworld',
      'F',
      occurrenceById('golden-f-preboss-shop'),
    );
    openRoomTab('Room Timeline');
    await selectMoment(view.user, 'After: Buy Max Health');
    await view.user.click(hotspot('Apollo'));
    const picker = screen.getByRole('dialog', { name: 'Apollo' });
    expect(
      within(picker)
        .getAllByRole('option')
        .map((option) => option.getAttribute('aria-label')),
    ).toEqual(['Buy Apollo']);
  });

  it('opens a door, under the batch rules, only at Doors opened', async () => {
    const user = await roomTimeline(createGoldenFGHIProject(), goldenFBiome, 'golden-f-b5-e1');
    await selectMoment(user, 'At: Room entered');
    expect(within(map()).queryAllByRole('button', { name: /^Door / })).toHaveLength(0);
    await selectMoment(user, 'At: Doors opened');
    await user.click(hotspot(/^Door 1/));
    const popover = screen.getByRole('dialog', { name: 'Door 1' });
    expect(within(popover).getByText('Reward Pool')).toBeTruthy();
    expect(within(popover).getAllByRole('article')).toHaveLength(1);
    expect(popover.querySelector('[data-map-pointed]')).toBeNull();
  });

  it('opens a fight’s choices from its foes’ mark, drawn once the fight is on', async () => {
    // A Nemesis fight with the Gorgon's condition at its encounter and her bet at its Combat.
    const occurrenceId = goldenFOccurrenceId(5, 1);
    const phase = createEncounterPhaseAddress(
      goldenFBiome,
      { kind: 'occurrence', occurrenceId },
      'Encounter',
    );
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'SelectEncounter',
      phase,
      encounterKey: 'NemesisCombatF',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'AthenaEncounterKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceGorgonDeathDefianceCondition',
      phase,
      value: true,
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'F',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Timeline');
    const label = catalog.encounterDefinitions.byKey.NemesisCombatF!.label;
    // Her encounter begins before its Combat starts: no fight is on yet.
    await selectMoment(view.user, 'At: Encounter started');
    expect(within(map()).queryByLabelText(label)).toBeNull();
    await selectMoment(view.user, 'At: Combat started');
    await view.user.click(hotspot(label));
    const popover = screen.getByRole('dialog', { name: label });
    expect(within(popover).getByRole('button', { name: 'No Death Defiance' })).toBeTruthy();
    expect(within(popover).getByRole('button', { name: /^Outcome/ })).toBeTruthy();
    // Only how the fight went: its Fig Leaf skip stays at its Combat's own controls.
    expect(within(popover).queryByRole('button', { name: 'Fig Leaf skip' })).toBeNull();
    // An Underworld fight never fields Aetos.
    expect(within(popover).queryByRole('button', { name: /^Aetos appearance/ })).toBeNull();
  });

  it('opens a fight’s Aetos appearance from its foes’ mark, only where it can field Aetos', async () => {
    const occurrenceId = pOccurrenceId('P_Combat03', 1, 1);
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOPQProject(),
      'Surface',
      'P',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Timeline');
    // Its pre-combat wave never fields Aetos, so its mark opens nothing.
    await selectMoment(view.user, 'At: Encounter started · Pre-combat');
    expect(map().querySelector<HTMLElement>('[data-foe]')!.tagName).toBe('SPAN');
    await selectMoment(view.user, 'At: Encounter started · Follow-up');
    const mark = map().querySelector<HTMLElement>('[data-foe]')!;
    expect(mark.tagName).toBe('BUTTON');
    await view.user.click(mark);
    const popover = screen.getByRole('dialog', { name: mark.getAttribute('aria-label')! });
    expect(within(popover).getByRole('button', { name: /^Aetos appearance: / }).textContent).toBe(
      'No',
    );
  });

  it('opens an Anomaly’s capture from its foes’ mark', async () => {
    const { occurrenceId, project } = reachedAnomalyProject();
    const view = renderOccurrenceWorkbench(
      project,
      'Underworld',
      'G',
      occurrenceById(occurrenceId),
    );
    openRoomTab('Room Timeline');
    await selectMoment(view.user, 'At: Combat started');
    const mark = map().querySelector<HTMLElement>('[data-foe]')!;
    expect(mark.tagName).toBe('BUTTON');
    await view.user.click(mark);
    const popover = screen.getByRole('dialog', { name: mark.getAttribute('aria-label')! });
    // Whether it was cleared is asked: unanswered, the outcome shows its empty face.
    expect(within(popover).getByRole('button', { name: /^Anomaly outcome/ }).textContent).toBe(
      'Outcome',
    );
  });

  it('draws a fight with no choices of its own as its foes’ picture, opening nothing', async () => {
    const view = renderOccurrenceWorkbench(
      createGoldenFGHIProject(),
      'Underworld',
      'F',
      occurrenceById('golden-f-b10-e1'),
    );
    openRoomTab('Room Timeline');
    await selectMoment(view.user, 'At: Encounter started');
    const mark = map().querySelector<HTMLElement>('[data-foe]')!;
    expect(mark.getAttribute('role')).toBe('img');
    expect(mark.tagName).toBe('SPAN');
  });

  it('draws the live row as the moment it stands under', async () => {
    await roomTimeline(loadUnderworldZagreusContractCheckpoint(), goldenGBiome, 'golden-g-b5-e1');
    const live = timelineRows().find((row) => row.classList.contains('timeline-live-row'))!;
    fireEvent.pointerDown(live);
    const fromLive = { caption: caption(), marks: marks() };
    const doorsOpened = timelineRows().find((row) => row.textContent?.includes('Doors opened'))!;
    fireEvent.pointerDown(doorsOpened);
    expect(fromLive).toEqual({ caption: 'At: Doors opened', marks: marks() });
    expect(
      fromLive.marks.some((mark) => mark.startsWith('Door 1') && mark.endsWith('[face]')),
    ).toBe(true);
  });

  it('circles exactly what the live row offers now, never a door', () => {
    renderOccurrenceWorkbench(
      withoutRoomActionOrder(loadNemesisFieldsCheckpoint(), 'H', 'golden-h-combat05', 4),
      'Underworld',
      'H',
      occurrenceById('golden-h-combat05'),
    );
    openRoomTab('Room Timeline');
    const offered = within(liveRow())
      .getAllByRole('button')
      .map((chip) => chip.getAttribute('aria-label'));
    expect(offered.length).toBeGreaterThan(0);
    expect(circled().sort()).toEqual(offered.sort());
    expect(map().querySelector('.room-map-door[data-interactable]')).toBeNull();
    expect(keyNames()).toContain('Interactable');
    // The Overview's map stands before anything is done: nothing circled, no key entry.
    openRoomTab('Room Overview');
    expect(circled()).toEqual([]);
    expect(keyNames()).not.toContain('Interactable');
  });

  it('circles at an earlier moment the thing its next row acts on, and only then', async () => {
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOPQCheckpoint(),
      'Surface',
      'N',
      occurrenceById('surface-n-combat05'),
    );
    openRoomTab('Room Timeline');
    // Left with every row done: nothing stands to be done, side doors included.
    expect(circled()).toEqual([]);
    expect(keyNames()).not.toContain('Interactable');
    await selectMoment(view.user, 'At: Encounter ended');
    expect(circled()).toEqual(['Hermes']);
    expect(keyNames()).toContain('Interactable');
  });
});
