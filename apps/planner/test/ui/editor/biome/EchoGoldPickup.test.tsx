// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createShopOfferAddress,
  createRoomActionAddress,
  createTraitOfferAddress,
  roomActionKey,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { authorLegalTraitOffers } from '@run-planner/test-fixtures/shared';
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { slotRow } from '@planner-test/support/timeline-rows';
import { liveChip, saveStaged, takeLive, takeMysteryBox } from '@planner-test/support/live-row';
import {
  createEchoGoldHPrebossProject,
  createEchoGoldIAnvilDuplicateProject,
  echoGoldIDuplicateAnvilResult,
  echoGoldIPrebossShopId,
  goldenIBiome,
} from '@run-planner/test-fixtures/underworld';
import {
  renderOccurrenceWorkbench,
  workspaceProjection,
} from '@planner-test/support/biome-workbench';
import {
  occurrenceById,
  openRoomTab,
  pickRoomObjectAction,
} from '@planner-test/support/occurrence-workbench';
import {
  authoredProjectCommandDispatched,
  authoredProjectUndoRequested,
  authoredProjectRedoRequested,
} from '@planner/state/projectWorkspaceSlice';
import { findingSelected } from '@planner/state/editorSessionSlice';
import { nextRepairSelection } from '@planner/projections/evaluationProjection';

afterEach(cleanup);

const biome = { kind: 'biome' as const, routeKey: 'Underworld', biomeKey: 'H' };
const shopId = createOccurrenceId('golden-h-preboss-shop');
const site = createAcquisitionSiteAddress(createOccurrenceAddress(biome, shopId), 'roomExit');
const gold = createAcquisitionEntryAddress(site, 'echoDoubleShopReward');
const shopOffer = createShopOfferAddress(biome, shopId, 'Boon');

const goldActionKey = roomActionKey({
  kind: 'interactAcquisitionEntry',
  siteKey: 'roomExit',
  entryKey: 'echoDoubleShopReward',
});

function queryGoldRow(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `li[data-room-action-key="${CSS.escape(goldActionKey)}"]`,
  );
}

function goldRow() {
  const row = queryGoldRow();
  if (row === null) throw new Error('Gold pickup row missing');
  return within(row);
}

it('keeps a stale Gold pickup removable after its triggering purchase is cleared', async () => {
  const minor = createShopOfferAddress(biome, shopId, 'Minor');
  let project = applyProjectCommand(createEchoGoldHPrebossProject(), catalog, {
    kind: 'ReplaceShopPurchaseParticipation',
    offer: minor,
    purchased: true,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'PlaceEchoGoldPickup',
    entry: createAcquisitionEntryAddress(site, 'echoDoubleShopReward'),
    sourceOfferKey: 'Minor',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceShopPurchaseParticipation',
    offer: minor,
    purchased: false,
  });
  const view = renderOccurrenceWorkbench(project, 'Underworld', 'H', occurrenceById(shopId));
  expect(
    workspaceProjection(view.application).focusByOwner.get(semanticAddressKey(gold)),
  ).toMatchObject({ focusAddress: { kind: 'roomAction' } });
  openRoomTab('Room Timeline');
  await view.user.click(goldRow().getByRole('button', { name: /Remove .* from timeline/ }));
  expect(queryGoldRow()).toBeNull();
  expect(
    view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.some((finding) =>
        semanticAddressKey(finding.origin).includes('echoDoubleShopReward'),
      ),
  ).toBe(false);
});

it('buys the Gold Gold Gold source without placing its Gold, through one Undo and Redo', async () => {
  const project = createEchoGoldHPrebossProject();
  const view = renderOccurrenceWorkbench(project, 'Underworld', 'H', occurrenceById(shopId));
  openRoomTab('Room Timeline');
  // The Boon in slot 1 triggers Gold Gold Gold.
  await pickRoomObjectAction(view.user, 'World Shop', 'Buy Apollo');
  // The purchase is saved with the boon's offer it opens, as one edit.
  await saveStaged(view.user);
  const history = view.application.store.getState().projectWorkspace.history!;
  expect(history.past).toHaveLength(1);
  // The Gold arrives on the ground; picking it up is the owner's own row.
  const shopOrder = history.present.route.biomes
    .find((candidate) => candidate.biomeKey === 'H')
    ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === shopId)
    ?.roomActions.order.map(roomActionKey);
  expect(shopOrder).toContain(roomActionKey({ kind: 'interactShopOffer', offerKey: 'Boon' }));
  expect(shopOrder).not.toContain(goldActionKey);
  act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
  expect(view.application.store.getState().projectWorkspace.history!.present).toBe(project);
  act(() => view.application.store.dispatch(authoredProjectRedoRequested()));
  expect(view.application.store.getState().projectWorkspace.history!.present).toBe(history.present);
});

it('restores an imported missing duplicated Boon and exposes its fresh trait editor on the Timeline', async () => {
  const project = authorLegalTraitOffers(
    applyProjectCommand(createEchoGoldHPrebossProject(), catalog, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer: shopOffer,
      purchased: true,
    }),
  );
  const view = renderOccurrenceWorkbench(project, 'Underworld', 'H', occurrenceById(shopId));
  const findings = () =>
    view.application.store.getState().projectWorkspace.assembly!.evaluation.findings;
  expect(findings()).toContainEqual(
    expect.objectContaining({ code: 'echoGoldPickupPlacementRequired', origin: gold }),
  );
  const workspace = workspaceProjection(view.application);
  expect(workspace.focusByOwner.get(semanticAddressKey(gold))).toMatchObject({
    focusAddress: { kind: 'roomAction' },
  });
  expect(
    workspace.interactions.traitOffers.has(
      semanticAddressKey(createTraitOfferAddress(gold, 'source')),
    ),
  ).toBe(false);
  expect(screen.queryByText(/^Gold Gold Gold duplicate of/)).toBeNull();
  openRoomTab('Room Timeline');
  expect(queryGoldRow()).toBeNull();
  await takeLive(view.user, /^Gold Gold Gold duplicate/, 'Collect');
  expect(findings().some((finding) => finding.code === 'echoGoldPickupPlacementRequired')).toBe(
    false,
  );
  const trait = workspaceProjection(view.application).interactions.traitOffers.get(
    semanticAddressKey(createTraitOfferAddress(gold, 'source')),
  );
  const draft = trait?.traitOfferStartingOutcome?.();
  if (trait === undefined || draft === undefined)
    throw new Error('placed Gold Boon has no supported starting draft');
  act(() =>
    view.application.store.dispatch(
      authoredProjectCommandDispatched(trait.intentFor(draft).command),
    ),
  );
  expect(
    findings().some((finding) =>
      semanticAddressKey(finding.origin).includes('echoDoubleShopReward'),
    ),
  ).toBe(false);
  act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
  expect(
    workspaceProjection(view.application).interactions.traitOffers.has(
      semanticAddressKey(createTraitOfferAddress(gold, 'source')),
    ),
  ).toBe(true);
});

it('leaves a Gold Mystery Boon optional and authors its hidden source with its placement', async () => {
  let project = applyProjectCommand(createEchoGoldHPrebossProject(), catalog, {
    kind: 'ReplaceShopOffer',
    offer: shopOffer,
    value: { rewardType: 'BlindBoxLoot' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceShopPurchaseParticipation',
    offer: shopOffer,
    purchased: true,
  });
  const view = renderOccurrenceWorkbench(project, 'Underworld', 'H', occurrenceById(shopId));
  const settleTrait = (entryKey: string) => {
    const trait = workspaceProjection(view.application).interactions.traitOffers.get(
      semanticAddressKey(
        createTraitOfferAddress(createAcquisitionEntryAddress(site, entryKey), 'hiddenSource'),
      ),
    );
    const draft = trait?.traitOfferStartingOutcome?.();
    if (trait === undefined || draft === undefined)
      throw new Error(`${entryKey} has no supported trait draft`);
    act(() =>
      view.application.store.dispatch(
        authoredProjectCommandDispatched(trait.intentFor(draft).command),
      ),
    );
  };
  const selectGod = async (row: ReturnType<typeof within>) => {
    await view.user.click(row.getByRole('button', { name: 'Reward' }));
    const option = within(await screen.findByRole('listbox'))
      .getAllByRole('option')
      .find((candidate) => candidate.getAttribute('aria-disabled') !== 'true');
    if (option === undefined) throw new Error('Mystery Boon has no eligible god');
    await view.user.click(option);
  };
  openRoomTab('Room Timeline');
  const purchase = slotRow(1);
  expect(within(purchase).getByRole('img', { name: 'Mystery Boon' })).toBeTruthy();
  await selectGod(within(purchase));
  settleTrait('Boon');
  const findings = () =>
    view.application.store.getState().projectWorkspace.assembly!.evaluation.findings;
  expect(
    findings().some((finding) =>
      semanticAddressKey(finding.origin).includes('echoDoubleShopReward'),
    ),
  ).toBe(false);
  // The optional Gold pickup waits on the live row, with no reward editor, until taken; taking
  // it picks its god and that god's offer with it.
  expect(queryGoldRow()).toBeNull();
  await takeMysteryBox(view.user, /^Gold Gold Gold duplicate/, 'Collect');
  expect(
    findings().some((finding) =>
      semanticAddressKey(finding.origin).includes('echoDoubleShopReward'),
    ),
  ).toBe(false);
  await view.user.click(goldRow().getByRole('button', { name: /Remove .* from timeline/ }));
  // Removed, it waits on the live row again and its reward editor leaves with the row.
  expect(queryGoldRow()).toBeNull();
  expect(liveChip(/^Gold Gold Gold duplicate/)).toBeTruthy();
  expect(
    workspaceProjection(view.application).interactions.traitOffers.has(
      semanticAddressKey(createTraitOfferAddress(gold, 'hiddenSource')),
    ),
  ).toBe(false);
  expect(
    findings().some((finding) =>
      semanticAddressKey(finding.origin).includes('echoDoubleShopReward'),
    ),
  ).toBe(false);
  act(() => view.application.store.dispatch(authoredProjectUndoRequested()));
  expect(
    workspaceProjection(view.application).interactions.traitOffers.has(
      semanticAddressKey(createTraitOfferAddress(gold, 'hiddenSource')),
    ),
  ).toBe(true);
});

it('repairs a retained consumable when its Gold source changes to a Mystery Boon', async () => {
  let project = createEchoGoldHPrebossProject();
  const shop = project.route.biomes
    .find((entry) => entry.biomeKey === 'H')!
    .topology!.occurrences.find((entry) => entry.occurrenceId === shopId)!;
  if (shop.state.kind !== 'shop') throw new Error('H preboss shop missing');
  const payload = shop.state.shop!.offers.Boon!.reward!.offer.payload;
  if (payload?.kind !== 'BoonSource') throw new Error('Shop boon source missing');
  const minor = createShopOfferAddress(biome, shopId, 'Minor');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceShopPurchaseParticipation',
    offer: minor,
    purchased: true,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'PlaceEchoGoldPickup',
    entry: createAcquisitionEntryAddress(site, 'echoDoubleShopReward'),
    sourceOfferKey: 'Minor',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceShopPurchaseParticipation',
    offer: minor,
    purchased: false,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceShopOffer',
    offer: shopOffer,
    value: { rewardType: 'BlindBoxLoot' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceShopPurchaseParticipation',
    offer: shopOffer,
    purchased: true,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceAcquisitionEntryOffer',
    entry: createAcquisitionEntryAddress(site, 'Boon'),
    value: { rewardType: 'BlindBoxLoot', payload },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'MoveRoomAction',
    action: createRoomActionAddress(
      biome,
      shopId,
      roomActionKey({ kind: 'interactShopOffer', offerKey: 'Boon' }),
    ),
    toIndex: 0,
  });
  project = authorLegalTraitOffers(project);
  const view = renderOccurrenceWorkbench(project, 'Underworld', 'H', occurrenceById(shopId));
  expect(
    view.application.store.getState().projectWorkspace.assembly!.evaluation.findings,
  ).toContainEqual(expect.objectContaining({ code: 'rewardSourceUnavailable', origin: gold }));
  openRoomTab('Room Timeline');
  await view.user.click(goldRow().getByRole('button', { name: 'Reward' }));
  await view.user.click(
    within(await screen.findByRole('listbox')).getByRole('option', { name: 'Mystery Boon' }),
  );
  const god = within(await screen.findByRole('listbox'))
    .getAllByRole('option')
    .find((option) => option.getAttribute('aria-disabled') !== 'true');
  if (god === undefined) throw new Error('Retained Gold has no legal Mystery Boon source');
  await view.user.click(god);
  expect(
    workspaceProjection(view.application).interactions.traitOffers.has(
      semanticAddressKey(createTraitOfferAddress(gold, 'hiddenSource')),
    ),
  ).toBe(true);
});

it('authors the Anvil result of a Gold duplicate at its timeline row and lands its finding there', async () => {
  const duplicateAnvil = createAcquisitionRoleAddress(
    createAcquisitionEntryAddress(
      createAcquisitionSiteAddress(
        createOccurrenceAddress(goldenIBiome, echoGoldIPrebossShopId),
        'roomExit',
      ),
      'echoDoubleShopReward',
    ),
    'self',
  );
  const view = renderOccurrenceWorkbench(
    createEchoGoldIAnvilDuplicateProject(),
    'Underworld',
    'I',
    occurrenceById(echoGoldIPrebossShopId),
  );
  openRoomTab('Room Timeline');
  const launcher = goldRow().getByRole('button', { name: /^Edit Anvil/ });
  expect(launcher.getAttribute('data-has-findings')).toBe('true');
  expect((launcher as HTMLButtonElement).disabled).toBe(false);

  const assembly = view.application.store.getState().projectWorkspace.assembly!;
  const issue = assembly.evaluation.issue;
  if (issue === undefined) throw new Error('missing duplicate Anvil result has no issue');
  expect(issue.owner).toEqual(duplicateAnvil);
  act(() =>
    view.application.store.dispatch(
      findingSelected(
        nextRepairSelection(issue, workspaceProjection(view.application).focusByOwner),
      ),
    ),
  );
  expect(document.activeElement).toBe(launcher);

  await view.user.click(launcher);
  const label = (traitKey: string) => catalog.traits.byKey[traitKey]?.label ?? traitKey;
  const choose = async (picker: string, traitKey: string) => {
    await view.user.click(screen.getByRole('button', { name: picker }));
    await view.user.click(screen.getByRole('option', { name: label(traitKey) }));
  };
  await choose('Removed Hammer', echoGoldIDuplicateAnvilResult.removedTraitKey);
  await choose('Added Hammer 1', echoGoldIDuplicateAnvilResult.addedTraitKeys[0]);
  await choose('Added Hammer 2', echoGoldIDuplicateAnvilResult.addedTraitKeys[1]);
  await view.user.click(screen.getByRole('button', { name: 'Save Anvil result' }));
  expect(
    workspaceProjection(view.application).interactions.acquisitionConversions.get(
      semanticAddressKey(duplicateAnvil),
    )?.anvil?.value,
  ).toEqual(echoGoldIDuplicateAnvilResult);
  expect(
    view.application.store
      .getState()
      .projectWorkspace.assembly!.evaluation.findings.some((finding) =>
        semanticAddressKey(finding.origin).includes('echoDoubleShopReward'),
      ),
  ).toBe(false);
});
