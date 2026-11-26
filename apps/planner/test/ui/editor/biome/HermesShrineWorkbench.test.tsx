// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createRewardWheelOfferAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  hermesShrineDeliveryEntryKey,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createTraitOfferAddress,
  roomActionKey,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it } from 'vitest';

import { createApplication } from '@planner/composition/createApplication';
import { candidateSupport } from '@planner/projections/candidates/candidateProjection';
import { projectRouteHermesShrineIndex } from '@planner/projections/routeRoomFeatureIndex';
import {
  authoredProjectCommandDispatched,
  authoredProjectReplaced,
  authoredProjectRedoRequested,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import type {
  WorkspaceBiome,
  WorkspaceOccurrenceWorkbenchNode,
} from '@planner/projections/structured-workspace';
import {
  loadSurfaceNOProject,
  loadSurfaceNOPQProject,
  nBiome,
  nLocalOccurrenceId,
  nOccurrenceId,
  oBiome,
  oOccurrenceIds,
  pBiome,
  pOccurrenceIds,
  qBiome,
  qOccurrenceIds,
  withFourthBoardGodBeforeCombat05,
} from '@run-planner/test-fixtures/surface';
import { loadSurfaceNShrineSideRoomDeliveryCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  authorLegalTraitOffers,
  collectTestRequiredItems,
  purchaseTestHermesShrineOffer,
  replaceTestPlacedItem,
  supportedTraitOffer,
  withItemContent,
} from '@run-planner/test-fixtures/shared';
import {
  renderOccurrenceWorkbench,
  workspaceBiome,
  workspaceProjection,
} from '@planner-test/support/biome-workbench';
import { RouteShrinesPanel } from '@planner/ui/shell/RouteShrinesPanel';
import {
  changeMysteryGod,
  liveChip,
  takeLive,
  takeMysteryBox,
} from '@planner-test/support/live-row';
import { pickRoomObjectAction } from '@planner-test/support/occurrence-workbench';
import {
  findTimelineRow,
  queryTimelineRow,
  timelineRow,
} from '@planner-test/support/timeline-rows';

afterEach(cleanup);

function occurrence(
  occurrenceId: string,
): (biome: WorkspaceBiome) => WorkspaceOccurrenceWorkbenchNode | undefined {
  return (biome) =>
    biome.nodes.find(
      (node): node is WorkspaceOccurrenceWorkbenchNode =>
        node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === occurrenceId,
    );
}

function completeOrdinaryShrine(project = loadSurfaceNOProject()): ProjectDocument {
  const owner = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
  let next = applyProjectCommand(project, catalog, {
    kind: 'SetHermesShrinePresence',
    occurrence: owner,
    present: true,
  });
  for (const [slotKey, rewardType] of [
    ['first', 'HealBigDrop'],
    ['secondLeft', 'ShopHermesUpgrade'],
    ['secondRight', 'TalentDrop'],
  ] as const) {
    next = applyProjectCommand(next, catalog, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: owner,
      slotKey,
      value: { rewardType },
    });
  }
  return next;
}

function openOverview(): void {
  fireEvent.click(screen.getByRole('tab', { name: 'Room Overview' }));
}

describe('Hermes Shrine workbench', () => {
  it('adds an eligible ordinary Shrine, exposes all inventory, and undoes the semantic edit', async () => {
    const application = createApplication();
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOProject(),
      'Surface',
      'O',
      occurrence(oOccurrenceIds.combat07),
      application,
    );
    openOverview();
    const toggle = () => screen.getByRole('button', { name: 'Hermes Shrine' });
    expect((toggle() as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole('checkbox', { name: /Interact.*Hermes Shrine/i })).toBeNull();

    await view.user.click(toggle());
    expect(
      screen.getAllByRole('button', { name: /^Hermes Shrine Offer [123] Item$/ }),
    ).toHaveLength(3);
    // Each offer's slot number is a corner badge on its own item chip.
    const slots = screen.getByRole('group', { name: 'Hermes Shrine slots' });
    expect(
      [...slots.querySelectorAll('.numbered-slot-chip')].map((chip) => [
        chip.querySelector('button')?.getAttribute('aria-label'),
        chip.querySelector(':scope > .corner-badge')?.textContent,
      ]),
    ).toEqual([1, 2, 3].map((slot) => [`Hermes Shrine Offer ${slot} Item`, String(slot)]));
    expect(
      occurrence(oOccurrenceIds.combat07)(
        workspaceBiome(application, 'Surface', 'O'),
      )?.room.workbench.features.find((feature) => feature.kind === 'hermesShrine'),
    ).toMatchObject({ presence: { kind: 'optionalPresent' } });

    act(() => application.store.dispatch(authoredProjectUndoRequested()));
    await waitFor(() =>
      expect(screen.queryAllByRole('button', { name: /^Hermes Shrine Offer/ })).toHaveLength(0),
    );
    act(() => application.store.dispatch(authoredProjectRedoRequested()));
    await waitFor(() =>
      expect(
        screen.getAllByRole('button', { name: /^Hermes Shrine Offer [123] Item$/ }),
      ).toHaveLength(3),
    );
  });

  it('projects purchase detail and attaches rushed pickup resolution under its rush row', async () => {
    const application = createApplication();
    const view = renderOccurrenceWorkbench(
      completeOrdinaryShrine(),
      'Surface',
      'O',
      occurrence(oOccurrenceIds.combat07),
      application,
    );
    openOverview();
    expect(
      screen.getAllByRole('button', { name: /^Hermes Shrine Offer [123] Item$/ }),
    ).toHaveLength(3);
    expect(screen.queryByText(/^HealBigDrop$/)).toBeNull();
    const delay = screen.getByRole('button', { name: 'Hermes Shrine Offer 1 delivery delay' });
    // The overview holds inventory and each item's delay; buying lives on the timeline.
    expect(screen.queryByRole('checkbox', { name: /^(Rush|Purchased)/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hermes Shrine Travel Deal Item' })).toBeNull();
    expect(delay).toHaveProperty('disabled', false);
    await view.user.click(delay);
    await view.user.click(
      within(await screen.findByRole('listbox')).getByRole('option', { name: /^8\b/ }),
    );
    expect(
      screen.getByRole('button', { name: 'Hermes Shrine Offer 1 delivery delay' }).textContent,
    ).toContain('8');
    fireEvent.click(screen.getByRole('tab', { name: 'Phase 1 Timeline' }));
    // A bought item is rushed with a second pick, its own row.
    await pickRoomObjectAction(view.user, 'Hermes Shrine', 'Buy Big Heal');
    await pickRoomObjectAction(view.user, 'Hermes Shrine', 'Rush Big Heal');
    const purchaseRow = timelineRow('Buy Big Heal');
    const rushRow = timelineRow('Rush Big Heal');
    // The slot is a badge on the row icon; the row's accessible text keeps it.
    expect(purchaseRow.textContent).toContain('slot 1');
    expect(rushRow.textContent).toContain('slot 1');
    // Each row deletes its own act; no inner Rush checkbox.
    for (const row of [purchaseRow, rushRow]) {
      expect(within(row).queryByRole('checkbox')).toBeNull();
      expect(within(row).getByRole('button', { name: /^Remove .* from timeline$/ })).toHaveProperty(
        'disabled',
        false,
      );
    }

    const room = occurrence(oOccurrenceIds.combat07)(
      workspaceBiome(application, 'Surface', 'O'),
    )?.room;
    const deliveryRow = room?.roomActions?.rows.find(
      (row) =>
        row.reference.kind === 'interactAcquisitionEntry' &&
        row.reference.siteKey === 'hermesShrineDelivery' &&
        row.reference.entryKey ===
          hermesShrineDeliveryEntryKey(
            createOccurrenceAddress(createBiomeAddress('Surface', 'O'), oOccurrenceIds.combat07),
            'initial:first',
          ),
    );
    expect(deliveryRow?.label).toBe('Collect Big Heal');
    expect(deliveryRow?.labelParts?.origin).toBe('Delivered from the Hermes Shrine');
    expect(deliveryRow?.rewardPayload?.control.offer).toMatchObject({ rewardType: 'HealBigDrop' });
    // A rushed item is optional loot left on the ground: picked up, removed and re-added.
    expect(deliveryRow).toMatchObject({ participation: 'optional', rank: null });
    fireEvent.click(screen.getByRole('tab', { name: 'Phase 1 Timeline' }));
    await takeLive(view.user, 'Big Heal', 'Collect');
    const deliveryTimelineRow = await findTimelineRow('Collect Big Heal');
    expect(within(deliveryTimelineRow).queryByText('required')).toBeNull();
    const remove = within(deliveryTimelineRow).getByRole('button', {
      name: 'Remove Collect Big Heal from timeline',
    });
    expect(remove).toHaveProperty('disabled', false);
    await view.user.click(remove);
    // The removed item lies on the ground again and is picked up from the live row.
    await takeLive(view.user, 'Big Heal', 'Collect');
    await waitFor(() => expect(timelineRow('Collect Big Heal')).toBeTruthy());
    const present = application.store.getState().projectWorkspace.history!.present;
    expect(
      present.route.biomes
        .find((biome) => biome.biomeKey === 'O')
        ?.topology?.occurrences.find(
          (candidate) => candidate.occurrenceId === oOccurrenceIds.combat07,
        )?.roomActions.order,
    ).toContainEqual(
      withItemContent(present, createOccurrenceAddress(oBiome, oOccurrenceIds.combat07), {
        kind: 'rushHermesShrineOffer',
        generationKey: 'initial:first',
      }),
    );
  });

  it('authors Mystery Boon identity in inventory and its god only at rushed acquisition', async () => {
    const application = createApplication();
    const postbossId = createOccurrenceId('surface-n-preboss:postboss');
    const view = renderOccurrenceWorkbench(
      loadSurfaceNOProject(),
      'Surface',
      'N',
      occurrence(postbossId),
      application,
    );
    const owner = createOccurrenceAddress(nBiome, postbossId);
    const currentOccurrence = () =>
      application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === postbossId);

    openOverview();
    await view.user.click(screen.getByRole('button', { name: 'Hermes Shrine Offer 3 Item' }));
    await view.user.click(within(await screen.findByRole('listbox')).getByText('Mystery Boon'));
    expect(currentOccurrence()?.hermesShrine?.offerBySlot.secondRight).toEqual({
      rewardType: 'BlindBoxLoot',
      delay: 2,
    });
    expect(currentOccurrence()?.acquisitionSites?.hermesShrineDelivery).toBeUndefined();
    expect(screen.queryByText('Eventual God')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
    await pickRoomObjectAction(view.user, 'Hermes Shrine', 'Buy Mystery Boon');
    await pickRoomObjectAction(view.user, 'Hermes Shrine', 'Rush Mystery Boon');
    // The rushed item is picked up from the live row at its god, with that god's offer.
    await takeMysteryBox(view.user, 'Mystery Boon', 'Collect', 'Apollo');
    const entryKey = hermesShrineDeliveryEntryKey(owner, 'initial:secondRight');
    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(owner, 'hermesShrineDelivery'),
      entryKey,
    );
    const sourceInteraction = workspaceProjection(application).interactions.rewards.get(
      semanticAddressKey(entry),
    );
    if (sourceInteraction === undefined)
      throw new Error('rushed Mystery Boon source editor is missing');
    const sourceDomain = await sourceInteraction.load();
    const sourceModel = sourceInteraction.model(sourceDomain, 'source', {
      rewardType: 'BlindBoxLoot',
    });
    expect(
      sourceModel.sections
        .flatMap((section) => section.items)
        .find((item) => item.label === 'Apollo'),
    ).toMatchObject({ state: 'possible', disabled: false });

    // The placed delivery resolves to another god in place: the same box, its row kept.
    const deliveryRow = await findTimelineRow('Collect Mystery Boon');
    if (deliveryRow === null) throw new Error('rushed Mystery delivery row is missing');
    await changeMysteryGod(view.user, deliveryRow, 'Zeus');

    await waitFor(() =>
      expect(
        currentOccurrence()?.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey]
          ?.offer,
      ).toEqual({
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
      }),
    );
    expect(
      currentOccurrence()?.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey]
        ?.traitOffersByAcquisitionRole.hiddenSource,
    ).toMatchObject({ giverKey: 'Zeus' });

    const resolvedDeliveryRow = timelineRow(/^Collect Mystery Boon/);
    expect(within(resolvedDeliveryRow).queryByText('Collect Mystery Boon · Zeus')).toBeNull();
    // The god stands in the label after the Mystery Boon; decisions follow it.
    const label = resolvedDeliveryRow.querySelector<HTMLElement>(
      ':scope > [data-timeline-cell="sentence"] > [data-timeline-cell="label"]',
    );
    const inlineEditors = resolvedDeliveryRow.querySelector<HTMLElement>(
      ':scope > [data-timeline-cell="sentence"] > [data-timeline-cell="editors"]',
    );
    if (label === null || inlineEditors === null)
      throw new Error('Mystery Boon label or inline editors are missing');
    expect(within(label).getByRole('img', { name: 'Mystery Boon' })).toBeTruthy();
    const sourcePicker = within(label).getByRole('button', { name: 'Mystery Boon god: Zeus' });
    // Its god changes only through the row's verb menu.
    expect(within(resolvedDeliveryRow).queryByRole('button', { name: 'Reward' })).toBeNull();
    expect(within(inlineEditors).getByRole('button', { name: /Trait/ })).toBeTruthy();
    const handle = resolvedDeliveryRow.querySelector<HTMLElement>(
      ':scope > [data-timeline-cell="handle"]',
    );
    const ordering = resolvedDeliveryRow.querySelector<HTMLElement>(
      ':scope > [data-timeline-cell="actions"]',
    );
    if (handle === null || ordering === null) throw new Error('row handle or actions missing');
    expect(
      within(handle).getByRole('button', { name: /^Reorder Collect Mystery Boon/ }),
    ).toBeTruthy();
    expect(
      within(ordering).getByRole('button', {
        name: /^Remove Collect Mystery Boon.* from timeline$/,
      }),
    ).toBeTruthy();
    expect(ordering.contains(sourcePicker)).toBe(false);
    const hiddenSource = workspaceProjection(application).interactions.traitOffers.get(
      semanticAddressKey(createTraitOfferAddress(entry, 'hiddenSource')),
    );
    const hiddenSourceDraft = hiddenSource?.traitOfferStartingOutcome?.();
    if (hiddenSource === undefined)
      throw new Error('rushed Mystery Boon hidden-source editor is missing');
    if (hiddenSourceDraft === undefined)
      throw new Error('rushed Mystery Boon hidden-source draft is missing');
    expect(candidateSupport(hiddenSource.load(hiddenSourceDraft)[0])).toBe('possible');
    act(() =>
      application.store.dispatch(
        authoredProjectCommandDispatched(hiddenSource.intentFor(hiddenSourceDraft).command),
      ),
    );
    expect(
      currentOccurrence()?.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey]
        ?.traitOffersByAcquisitionRole.hiddenSource,
    ).toEqual(hiddenSourceDraft);
    await waitFor(() =>
      expect(within(inlineEditors).getByRole('button', { name: /Edit Trait/ })).toBeTruthy(),
    );
    expect(() => workspaceProjection(application)).not.toThrow();
  });

  it('keeps an unplaced delayed Mystery delivery placement-only until its host action exists', async () => {
    const source = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    const host = createOccurrenceAddress(oBiome, oOccurrenceIds.devotion);
    const entryKey = hermesShrineDeliveryEntryKey(source, 'initial:secondRight');
    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(host, 'hermesShrineDelivery'),
      entryKey,
    );
    let project = completeOrdinaryShrine();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: source,
      slotKey: 'secondRight',
      value: { rewardType: 'BlindBoxLoot' },
    });
    project = purchaseTestHermesShrineOffer(project, catalog, source, 'initial:secondRight', {
      delay: 3,
      rushed: false,
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrence(oOccurrenceIds.devotion),
    );
    fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
    await takeMysteryBox(view.user, 'Mystery Boon', 'Collect', 'Apollo');
    const placedDeliveryRow = await findTimelineRow('Collect Mystery Boon');
    if (placedDeliveryRow === null) throw new Error('placed Mystery delivery row is missing');

    const sourceInteraction = workspaceProjection(view.application).interactions.rewards.get(
      semanticAddressKey(entry),
    );
    if (sourceInteraction === undefined)
      throw new Error('placed delayed Mystery Boon source editor is missing');
    const sourceDomain = await sourceInteraction.load();
    const sourceModel = sourceInteraction.model(sourceDomain, 'source', {
      rewardType: 'BlindBoxLoot',
    });
    expect(
      sourceModel.sections
        .flatMap((section) => section.items)
        .find((item) => item.label === 'Apollo'),
    ).toMatchObject({ state: 'possible', disabled: false });

    // The placed countdown delivery resolves to another god at its host, its row kept.
    await changeMysteryGod(view.user, placedDeliveryRow, 'Hera');
    expect(
      within(timelineRow(/^Collect Mystery Boon/)).getByRole('button', {
        name: 'Mystery Boon god: Hera',
      }),
    ).toBeTruthy();
    const hiddenSource = workspaceProjection(view.application).interactions.traitOffers.get(
      semanticAddressKey(createTraitOfferAddress(entry, 'hiddenSource')),
    );
    const hiddenSourceDraft = hiddenSource?.traitOfferStartingOutcome?.();
    if (hiddenSource === undefined || hiddenSourceDraft === undefined)
      throw new Error('placed delayed Mystery Boon trait editor is missing');
    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched(hiddenSource.intentFor(hiddenSourceDraft).command),
      ),
    );
    expect(() => workspaceProjection(view.application)).not.toThrow();
  });

  it('repairs a Mystery delivery flushed at the fourth-biome Preboss through its own timeline controls', async () => {
    const source = createOccurrenceAddress(
      pBiome,
      createOccurrenceId(`${pOccurrenceIds.prebossShop}:postboss`),
    );
    const host = createOccurrenceAddress(qBiome, qOccurrenceIds.preboss);
    const entryKey = hermesShrineDeliveryEntryKey(source, 'initial:secondRight');
    let project = loadSurfaceNOPQProject();
    for (const [slotKey, rewardType] of [
      ['first', 'HealBigDrop'],
      ['secondLeft', 'MaxHealthDrop'],
      ['secondRight', 'BlindBoxLoot'],
    ] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceHermesShrineOffer',
        occurrence: source,
        slotKey,
        value: { rewardType },
      });
    }
    project = purchaseTestHermesShrineOffer(project, catalog, source, 'initial:secondRight', {
      delay: 8,
      rushed: false,
    });
    const view = renderOccurrenceWorkbench(project, 'Surface', 'Q', occurrence(host.occurrenceId));
    fireEvent.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    await takeMysteryBox(view.user, 'Mystery Boon', 'Collect', 'Apollo');
    const placed = view.application.store.getState().projectWorkspace.history!.present;
    act(() =>
      view.application.store.dispatch(
        authoredProjectReplaced(
          decodeProjectDocument(JSON.parse(encodeProjectDocument(placed)), catalog),
        ),
      ),
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Room Timeline' }));
    const delivery = timelineRow('Collect Mystery Boon');
    if (delivery === null) throw new Error('flushed Mystery delivery row is missing');
    // The flushed delivery resolves to another god on its own row, which stays placed.
    await changeMysteryGod(view.user, delivery, 'Zeus');
    expect(
      within(timelineRow('Collect Mystery Boon')).getByRole('button', { name: /Trait/ }),
    ).toHaveProperty('disabled', false);
    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(host, 'hermesShrineDelivery'),
      entryKey,
    );
    const traitEditor = workspaceProjection(view.application).interactions.traitOffers.get(
      semanticAddressKey(createTraitOfferAddress(entry, 'hiddenSource')),
    );
    const draft = traitEditor?.traitOfferStartingOutcome?.();
    if (traitEditor === undefined || draft === undefined)
      throw new Error('flushed Mystery delivery trait editor is missing');
    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched(traitEditor.intentFor(draft).command),
      ),
    );

    const settled = view.application.store.getState().projectWorkspace;
    if (settled.kind !== 'openProject')
      throw new Error('project was closed during delivery repair');
    const reward = settled.history.present.route.biomes
      .find((biome) => biome.biomeKey === 'Q')
      ?.topology?.occurrences.find((room) => room.occurrenceId === host.occurrenceId)
      ?.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey];
    expect(reward?.offer).toEqual({
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
    });
    expect(reward?.traitOffersByAcquisitionRole.hiddenSource).toMatchObject({ kind: 'traits' });
    expect(settled.assembly.evaluation.status).toBe('valid');
    expect(
      within(timelineRow('Collect Mystery Boon')).getByRole('button', { name: /Edit Trait/ }),
    ).toBeTruthy();
  });

  it('keeps a reloaded Mystery delivery repairable after its earlier God leaves the pool', async () => {
    const source = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    const hostId = oOccurrenceIds.devotion;
    const host = createOccurrenceAddress(oBiome, hostId);
    const entryKey = hermesShrineDeliveryEntryKey(source, 'initial:secondRight');
    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(host, 'hermesShrineDelivery'),
      entryKey,
    );
    let project = completeOrdinaryShrine();
    const fourthGodReward = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat04,
      'wheel1',
      'offer1',
    );
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceRewardWheelOffer',
      offer: fourthGodReward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' } },
    });
    const fourthGodTrait = createTraitOfferAddress(fourthGodReward, 'source');
    const fourthGodOffer = supportedTraitOffer(project, fourthGodTrait, 'Aphrodite');
    if (fourthGodOffer === undefined) throw new Error('fourth God reward has no Aphrodite offer');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: fourthGodTrait,
      value: fourthGodOffer,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: source,
      slotKey: 'secondRight',
      value: { rewardType: 'BlindBoxLoot' },
    });
    project = purchaseTestHermesShrineOffer(project, catalog, source, 'initial:secondRight', {
      delay: 3,
      rushed: false,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'PlaceHermesShrineDelivery',
      entry,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry,
      value: {
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' },
      },
    });
    const mysteryTrait = createTraitOfferAddress(entry, 'hiddenSource');
    const aphroditeMysteryOffer = supportedTraitOffer(project, mysteryTrait, 'Aphrodite');
    if (aphroditeMysteryOffer === undefined)
      throw new Error('delayed Mystery Boon has no Aphrodite trait offer');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: mysteryTrait,
      value: aphroditeMysteryOffer,
    });

    project = decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog);
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceRewardWheelOffer',
      offer: fourthGodReward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
    });
    const earlierTrait = createTraitOfferAddress(fourthGodReward, 'source');
    const zeusOffer = supportedTraitOffer(project, earlierTrait, 'Zeus');
    if (zeusOffer === undefined) throw new Error('replacement wheel has no Zeus trait offer');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: earlierTrait,
      value: zeusOffer,
    });

    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(project));
    const interaction = workspaceProjection(application).interactions.rewards.get(
      semanticAddressKey(entry),
    );
    if (interaction === undefined) throw new Error('reloaded Mystery delivery editor is missing');
    const domain = await interaction.load();
    const model = interaction.model(domain, 'source', {
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' },
    });
    expect(
      model.sections.flatMap((section) => section.items).find((item) => item.label === 'Aphrodite'),
    ).toMatchObject({ state: 'impossible', disabled: true });
    expect(
      model.sections.flatMap((section) => section.items).find((item) => item.label === 'Zeus'),
    ).toMatchObject({ state: 'possible', disabled: false });

    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrence(hostId),
      application,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
    const delivery = timelineRow(/^Collect Mystery Boon/);
    if (delivery === null) throw new Error('reloaded Mystery delivery row is missing');
    await changeMysteryGod(view.user, delivery, 'Zeus');
    const hostRoom = () =>
      application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'O')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === hostId);
    await waitFor(() =>
      expect(
        hostRoom()?.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey]?.offer,
      ).toMatchObject({
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
      }),
    );
    // The reloaded row recorded the box with its earlier god; another god keeps it placed.
    expect(hostRoom()?.roomActions.order).toContainEqual(
      expect.objectContaining({ kind: 'interactAcquisitionEntry', entryKey }),
    );
  });

  it('places a matured delayed delivery from its required host timeline row', async () => {
    const source = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    let project = completeOrdinaryShrine();
    project = purchaseTestHermesShrineOffer(project, catalog, source, 'initial:first', {
      delay: 3,
      rushed: false,
    });
    const application = createApplication();
    const hostId = oOccurrenceIds.devotion;
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrence(hostId),
      application,
    );

    await view.user.click(screen.getByRole('tab', { name: /Timeline$/ }));
    await takeLive(view.user, 'Big Heal', 'Collect');
    await waitFor(() => expect(timelineRow('Collect Big Heal')).toBeTruthy());
    const present = application.store.getState().projectWorkspace.history!.present;
    const host = present.route?.biomes
      .find((biome) => biome.biomeKey === 'O')
      ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === hostId);
    const entryKey = hermesShrineDeliveryEntryKey(source, 'initial:first');
    expect(host?.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey]).toMatchObject({
      offer: { rewardType: 'HealBigDrop' },
    });
    expect(host?.roomActions.order).toContainEqual(
      withItemContent(present, createOccurrenceAddress(oBiome, hostId), {
        kind: 'interactAcquisitionEntry',
        siteKey: 'hermesShrineDelivery',
        entryKey,
      }),
    );
  });

  it('leads a delayed delivery to its purchase in the Shrine’s room', async () => {
    const source = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    let project = completeOrdinaryShrine();
    project = purchaseTestHermesShrineOffer(project, catalog, source, 'initial:first', {
      delay: 3,
      rushed: false,
    });
    const application = createApplication();
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrence(oOccurrenceIds.devotion),
      application,
    );
    await view.user.click(screen.getByRole('tab', { name: /Timeline$/ }));
    await takeLive(view.user, 'Big Heal', 'Collect');
    // The delivery's own chip leads to its purchase, which made it itself: no hint.
    const chip = await waitFor(() => {
      const found = timelineRow('Collect Big Heal').querySelector<HTMLElement>('.timeline-made-by');
      expect(found).not.toBeNull();
      expect(found!.hasAttribute('data-hint')).toBe(false);
      return found!;
    });
    await view.user.click(chip);
    expect(application.store.getState().editorSession.focusedSemanticOwner).toEqual(
      createRoomActionAddress(
        oBiome,
        oOccurrenceIds.combat07,
        roomActionKey({ kind: 'purchaseHermesShrineOffer', generationKey: 'initial:first' }),
      ),
    );
  });

  it('keeps a visited N side-room Shrine source and its empty later delivery host distinct', async () => {
    const sourceId = nLocalOccurrenceId('combat11', 'sideDoor1');
    const hostId = nOccurrenceId('combat09');
    const source = createOccurrenceAddress(nBiome, sourceId);
    const host = createOccurrenceAddress(nBiome, hostId);
    const entryKey = hermesShrineDeliveryEntryKey(source, 'initial:secondLeft');
    const entry = createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(host, 'hermesShrineDelivery'),
      entryKey,
    );
    const application = createApplication();
    const view = renderOccurrenceWorkbench(
      loadSurfaceNShrineSideRoomDeliveryCheckpoint(),
      'Surface',
      'N',
      occurrence(hostId),
      application,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
    expect(liveChip('Max Health')).toBeTruthy();
    expect(
      application.store
        .getState()
        .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'N')
        ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === hostId)
        ?.acquisitionSites?.hermesShrineDelivery,
    ).toBeUndefined();

    const before = workspaceProjection(application);
    const sourceDestination = before.focusByOwner.get(semanticAddressKey(source));
    if (sourceDestination === undefined)
      throw new Error('side-room Shrine source destination is missing');
    const sourceNode = before.route.biomes
      .find((biome) => biome.biomeKey === 'N')
      ?.nodes.find(
        (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === sourceId,
      );
    if (sourceNode === undefined) throw new Error('side-room Shrine source node is missing');
    expect(sourceDestination).toMatchObject({
      ownerAddress: source,
      nodeKey: sourceNode.key,
      inspectorSubject: { kind: 'node', nodeKey: sourceNode.key },
    });
    await takeLive(view.user, 'Max Health', 'Collect');
    await waitFor(() =>
      expect(
        application.store
          .getState()
          .projectWorkspace.history!.present.route?.biomes.find((biome) => biome.biomeKey === 'N')
          ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === hostId)
          ?.acquisitionSites?.hermesShrineDelivery?.pickupEntries?.[entryKey],
      ).toBeDefined(),
    );

    const hostDestination = workspaceProjection(application).focusByOwner.get(
      semanticAddressKey(entry),
    );
    const hostNode = workspaceProjection(application)
      .route?.biomes.find((biome) => biome.biomeKey === 'N')
      ?.nodes.find(
        (node) => node.kind === 'occurrenceWorkbench' && node.room.occurrenceId === hostId,
      );
    if (hostNode === undefined) throw new Error('Shrine delivery host node is missing');
    expect(sourceDestination.nodeKey).not.toBe(hostDestination?.nodeKey);
    expect(hostDestination).toMatchObject({
      ownerAddress: entry,
      nodeKey: hostNode.key,
      inspectorSubject: { kind: 'node', nodeKey: hostNode.key },
    });
  });

  it('keeps forced Shrine inventory visible and non-removable', () => {
    const postbossId = `surface-o-preboss:postboss`;
    renderOccurrenceWorkbench(loadSurfaceNOProject(), 'Surface', 'O', occurrence(postbossId));
    openOverview();
    // An always-present Shrine is shown, with nothing to toggle.
    expect(screen.queryByRole('button', { name: 'Hermes Shrine' })).toBeNull();
    expect(screen.getByRole('img', { name: 'Hermes Shrine' })).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: /^Hermes Shrine Offer [123] Item$/ }),
    ).toHaveLength(3);
  });

  it('offers no spot in a Shrine host without anchors', () => {
    renderOccurrenceWorkbench(
      loadSurfaceNOProject(),
      'Surface',
      'O',
      occurrence(oOccurrenceIds.combat01),
    );
    openOverview();
    expect(screen.queryByRole('button', { name: 'Empty spot' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Objects' })).toBeNull();
  });

  it('keeps a refill purchased without Travel Deal removable on its own row', async () => {
    const owner = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
    let project = completeOrdinaryShrine();
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceHermesShrineTravelDealRefill',
      occurrence: owner,
      value: { rewardType: 'ArmorBoost' },
    });
    project = purchaseTestHermesShrineOffer(project, catalog, owner, 'travelDealRefill', {
      delay: 4,
      rushed: false,
    });
    const view = renderOccurrenceWorkbench(
      project,
      'Surface',
      'O',
      occurrence(oOccurrenceIds.combat07),
    );
    const shrine = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes.find((biome) => biome.biomeKey === 'O')!
        .topology!.occurrences.find((room) => room.occurrenceId === oOccurrenceIds.combat07)!;
    openOverview();
    expect(screen.queryByRole('button', { name: 'Hermes Shrine Travel Deal Item' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Phase 1 Timeline' }));
    expect(screen.queryByRole('listitem', { name: 'Restock' })).toBeNull();
    const refillRow = () => timelineRow(/Travel Deal Offer$/);
    expect(within(refillRow()).queryByRole('checkbox')).toBeNull();

    const remove = within(refillRow()).getByRole('button', { name: /^Remove .* from timeline$/ });
    expect(remove).toHaveProperty('disabled', false);
    await view.user.click(remove);
    expect(shrine().hermesShrine?.travelDealRefill).toEqual({
      offer: { rewardType: 'ArmorBoost', delay: 4 },
    });
    expect(queryTimelineRow(/Travel Deal Offer$/)).toBeNull();
  });

  it('authors the refill on the source rush row only while Travel Deal applies', async () => {
    const postbossId = createOccurrenceId('surface-n-preboss:postboss');
    const owner = createOccurrenceAddress(nBiome, postbossId);
    let project = withFourthBoardGodBeforeCombat05(loadSurfaceNOProject());
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-combat05')),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'AresUpgrade' } },
    });
    const hermes = createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-combat09'));
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward: hermes,
      value: { rewardType: 'HermesUpgrade' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(hermes, 'self'),
      value: {
        kind: 'traits',
        giverKey: 'Hermes',
        options: [
          { traitKey: 'RestockBoon', rarity: 'Epic' },
          { traitKey: 'HermesWeaponBoon', rarity: 'Rare' },
          { traitKey: 'SprintShieldBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    project = collectTestRequiredItems(project);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceHermesShrineTravelDealRefill',
      occurrence: owner,
      value: { rewardType: 'ArmorBoost' },
    });
    project = purchaseTestHermesShrineOffer(project, catalog, owner, 'initial:first', {
      delay: 2,
      rushed: true,
    });
    project = authorLegalTraitOffers({
      ...project,
      route: { ...project.route, biomes: project.route.biomes.slice(0, 1) },
    });
    const view = renderOccurrenceWorkbench(project, 'Surface', 'N', occurrence(postbossId));
    const shrine = () =>
      view.application.store
        .getState()
        .projectWorkspace.history!.present.route.biomes[0]!.topology!.occurrences.find(
          (room) => room.occurrenceId === postbossId,
        )!;
    const stockedRefill = shrine().hermesShrine?.travelDealRefill?.offer;
    openOverview();
    expect(screen.queryByRole('button', { name: 'Hermes Shrine Travel Deal Item' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Timeline$/ }));
    // The refill's source is the rush of the first rushed initial purchase.
    const sourceRow = () => timelineRow(/^Rush /);
    expect(sourceRow().textContent).toContain('slot 1');
    const travelDealLine = () => screen.getByRole('listitem', { name: 'Restock' });
    const line = travelDealLine();
    expect(line.previousElementSibling).toBe(sourceRow());
    expect(within(line).getByRole('img', { name: 'Travel Deal' })).toBeTruthy();
    expect(
      within(line).getByRole('button', { name: 'Hermes Shrine Travel Deal Item' }),
    ).toBeTruthy();
    // The Travel Deal item's delay belongs to the item; buying it is its own action.
    expect(
      within(line).getByRole('button', { name: 'Hermes Shrine Travel Deal delivery delay' }),
    ).toHaveProperty('disabled', false);
    expect(within(line).queryByRole('checkbox')).toBeNull();

    await pickRoomObjectAction(view.user, 'Hermes Shrine', /^Buy .*Travel Deal$/);
    expect(shrine().roomActions.order).toContainEqual(
      expect.objectContaining({ generationKey: 'travelDealRefill' }),
    );
    const refillRow = timelineRow(/Travel Deal Offer$/);
    await view.user.click(
      within(refillRow).getByRole('button', { name: /^Remove .* from timeline$/ }),
    );
    expect(shrine().roomActions.order).not.toContainEqual(
      expect.objectContaining({ generationKey: 'travelDealRefill' }),
    );

    // Without the source's rush Travel Deal does not apply.
    const sourceAction = within(sourceRow())
      .getByRole('button', { name: /^Reorder / })
      .getAttribute('aria-label')!
      .slice('Reorder '.length);
    await view.user.click(
      within(sourceRow()).getByRole('button', { name: /^Remove .* from timeline$/ }),
    );
    expect(screen.queryByRole('listitem', { name: 'Restock' })).toBeNull();
    expect(stockedRefill?.rewardType).toBe('ArmorBoost');
    expect(shrine().hermesShrine?.travelDealRefill?.offer).toEqual(stockedRefill);
    // The rush is the whole edit; the item Travel Deal refills is its own decision on its line.
    await pickRoomObjectAction(view.user, 'Hermes Shrine', sourceAction);
    expect(document.querySelector('.contextual-picker-popover')).toBeNull();
    await waitFor(() => expect(travelDealLine().previousElementSibling).toBe(sourceRow()));
    expect(
      within(travelDealLine()).getByRole('button', { name: 'Hermes Shrine Travel Deal Item' }),
    ).toBeTruthy();
  });

  it('indexes only present Shrines and navigates to their owning room', async () => {
    const application = createApplication();
    application.store.dispatch(authoredProjectReplaced(completeOrdinaryShrine()));
    const route = workspaceProjection(application).route;
    if (route === undefined) throw new Error('Surface route is missing');
    const user = userEvent.setup();
    render(
      <Provider store={application.store}>
        <RouteShrinesPanel rows={projectRouteHermesShrineIndex(route)} />
      </Provider>,
    );

    const inspect = screen.getAllByRole('button', { name: 'Inspect Shrine' });
    expect(inspect).toHaveLength(3);
    expect(screen.queryByText('HealBigDrop')).toBeNull();
    await user.click(inspect[1]!);
    expect(application.store.getState().editorSession.activePanel).toEqual({
      kind: 'biome',
      biomeKey: 'O',
    });
    expect(application.store.getState().editorSession.focusedSemanticOwner).toMatchObject({
      kind: 'occurrence',
      occurrenceId: oOccurrenceIds.combat07,
    });
  });
});
