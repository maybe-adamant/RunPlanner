import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomFeatureAddress,
  semanticAddressKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { loadUnderworldFStygianWellCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';

const f = createBiomeAddress('Underworld', 'F');
const postbossId = createOccurrenceId('golden-f-preboss-shop:postboss');
const room = createOccurrenceAddress(f, postbossId);
type Projected = ReturnType<typeof projectStructuredWorkspaceFixture>;

function withArcana(project: ProjectDocument, arcanaKeys: readonly string[]): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: { kind: 'route', routeKey: project.route.routeKey },
    arcanaKeys,
  });
}

/** The F Boss Judgment draw; by default it holds the screen-reroll card. */
function withScreenRerolls(
  project: ProjectDocument,
  arcanaKeys: readonly string[] = [
    'ScreenReroll',
    'StartingGold',
    'HealthRegen',
    'BonusDodge',
    'TradeOff',
  ],
): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceJudgmentArcana',
    judgment: {
      kind: 'judgmentArcana',
      routeKey: 'Underworld',
      biomeKey: 'F',
      occurrenceId: createOccurrenceId('golden-f-preboss-shop:boss'),
      phaseKey: 'Encounter',
    },
    arcanaKeys,
  });
}

function postboss(projected: Projected) {
  for (const node of requireWorkspaceBiome(projected.workspace, 'F').nodes)
    if (node.kind === 'occurrenceWorkbench' && node.room.address.occurrenceId === postbossId)
      return node;
  throw new Error('F has no projected Postboss');
}

function apply(project: ProjectDocument, command: Parameters<typeof applyProjectCommand>[2]) {
  return applyProjectCommand(project, catalog, command);
}

const order = (project: ProjectDocument) =>
  project.route.biomes[0]!.topology!.occurrences.find(
    (occurrence) => occurrence.occurrenceId === postbossId,
  )!.roomActions.order;

describe('Stygian Well rerolls', () => {
  const base = withScreenRerolls(
    withArcana(loadUnderworldFStygianWellCheckpoint(), ['DoorReroll']),
  );

  it('pins slots on the reroll row, and buys a pinned rerolled slot', () => {
    const rerolled = apply(base, {
      kind: 'InsertStygianWellReroll',
      occurrence: room,
      index: order(base).length,
    });
    const projected = projectStructuredWorkspaceFixture(rerolled);
    const node = postboss(projected);
    const purchase = {
      kind: 'SetStygianWellPurchase' as const,
      occurrence: room,
      generationKey: 'r1:healing' as const,
      purchased: true,
    };
    // The reroll's row pins what it restocks; an unpinned slot stays native.
    const row = node.room.roomActions!.rows.find(
      (candidate) => candidate.reference.kind === 'rerollStygianWell',
    )!;
    expect(row).not.toHaveProperty('roll');
    expect(row).toMatchObject({
      label: 'Reroll Well',
      labelParts: { verb: 'Reroll', name: 'Well', object: true },
    });
    expect(row.featureRoll?.slots.map((slot) => [slot.slotKey, slot.value])).toEqual([
      ['healing', null],
    ]);
    const slot = projected.workspace.interactions.featureRollSlots.get(
      row.featureRoll!.slots[0]!.interactionKey,
    )!;
    expect(slot.intentFor('HealDropRange').command).toEqual({
      kind: 'ReplaceStygianWellRollOffer',
      action: row.address,
      slotKey: 'healing',
      itemKey: 'HealDropRange',
    });
    const bought = projectStructuredWorkspaceFixture(
      apply(apply(rerolled, slot.intentFor('HealDropRange').command), purchase),
    );
    const purchased = postboss(bought).room.roomActions!.rows.find(
      (candidate) =>
        candidate.reference.kind === 'purchaseStygianWellOffer' &&
        candidate.reference.generationKey === 'r1:healing',
    );
    expect(purchased?.label).toMatch(/^Buy .+$/);
    // The rerolled list it was bought from is told by the Timeline's order alone.
    expect(purchased).not.toHaveProperty('roll');
    expect(purchased?.purchaseRemoval?.command).toEqual({
      kind: 'SetStygianWellPurchase',
      occurrence: room,
      generationKey: 'r1:healing',
      purchased: false,
    });
  });

  it('routes a pin the roll does not restock to its slot on the reroll row', () => {
    const rerolled = apply(base, {
      kind: 'InsertStygianWellReroll',
      occurrence: room,
      index: order(base).length,
    });
    const row = postboss(projectStructuredWorkspaceFixture(rerolled)).room.roomActions!.rows.find(
      (candidate) => candidate.reference.kind === 'rerollStygianWell',
    )!;
    const pinned = apply(rerolled, {
      kind: 'ReplaceStygianWellRollOffer',
      action: row.address,
      slotKey: 'secondRight',
      itemKey: 'TemporaryBoonRarityTrait',
    });
    const projected = projectStructuredWorkspaceFixture(pinned);
    const owner = createRoomFeatureAddress(room, {
      kind: 'stygianWellOffer',
      generationKey: 'r1:secondRight',
    });
    expect(
      postboss(projected)
        .room.roomActions!.rows.find((candidate) => candidate.key === row.key)
        ?.featureRoll?.slots.map((slot) => slot.slotKey),
    ).toEqual(['healing', 'secondRight']);
    expect(projected.workspace.focusByOwner.get(semanticAddressKey(owner))).toMatchObject({
      roomTab: 'actions',
      markAddress: owner,
    });
    expect(projected.workspace.findingsByRepairTarget.get(semanticAddressKey(owner))).toEqual([
      expect.objectContaining({ code: 'rollOfferUnavailable' }),
    ]);
  });

  it('clears a pin on a slot the reroll does not restock, and offers no clear on an empty one', () => {
    const rerolled = apply(base, {
      kind: 'InsertStygianWellReroll',
      occurrence: room,
      index: order(base).length,
    });
    const rollRow = (project: ProjectDocument) => {
      const projected = projectStructuredWorkspaceFixture(project);
      const row = postboss(projected).room.roomActions!.rows.find(
        (candidate) => candidate.reference.kind === 'rerollStygianWell',
      )!;
      const slots = row.featureRoll!.slots;
      const interaction = (slotKey: string) =>
        projected.workspace.interactions.featureRollSlots.get(
          slots.find((slot) => slot.slotKey === slotKey)!.interactionKey,
        )!;
      return { projected, row, slots, interaction };
    };
    const clearItems = (picker: ReturnType<ReturnType<typeof rollRow>['interaction']>) =>
      picker
        .load()
        .sections.flatMap((section) => section.items)
        .filter((item) => item.value === null);
    const empty = rollRow(rerolled);
    expect(clearItems(empty.interaction('healing'))).toEqual([]);
    const pinned = apply(rerolled, {
      kind: 'ReplaceStygianWellRollOffer',
      action: empty.row.address,
      slotKey: 'secondRight',
      itemKey: 'TemporaryBoonRarityTrait',
    });
    const stale = rollRow(pinned);
    expect(stale.slots.find((candidate) => candidate.slotKey === 'secondRight')).toMatchObject({
      assessed: true,
      restocked: false,
    });
    const slot = stale.interaction('secondRight');
    expect(clearItems(slot)).toEqual([
      expect.objectContaining({ label: 'Clear item', disabled: false }),
    ]);
    const intent = slot.intentFor(null);
    expect(intent.command).toEqual({
      kind: 'ReplaceStygianWellRollOffer',
      action: empty.row.address,
      slotKey: 'secondRight',
      itemKey: null,
    });
    const cleared = rollRow(apply(pinned, intent.command));
    expect(cleared.slots.map((candidate) => [candidate.slotKey, candidate.value])).toEqual([
      ['healing', null],
    ]);
    const owner = createRoomFeatureAddress(room, {
      kind: 'stygianWellOffer',
      generationKey: 'r1:secondRight',
    });
    expect(cleared.projected.workspace.findingsByRepairTarget.get(semanticAddressKey(owner))).toBe(
      undefined,
    );
  });
});

describe('Pool of Purging rerolls', () => {
  it('offers no clear on a pinned slot the reroll restocks', () => {
    const base = withScreenRerolls(
      withArcana(loadUnderworldFStygianWellCheckpoint(), ['DoorReroll']),
    );
    const rerolled = apply(base, {
      kind: 'InsertPurgingPoolReroll',
      occurrence: room,
      index: order(base).length,
    });
    const projected = projectStructuredWorkspaceFixture(rerolled);
    const row = postboss(projected).room.roomActions!.rows.find(
      (candidate) => candidate.reference.kind === 'rerollPurgingPool',
    )!;
    const slot = row.featureRoll!.slots[0]!;
    const unpinned = projected.workspace.interactions.featureRollSlots.get(slot.interactionKey)!;
    const pinned = projectStructuredWorkspaceFixture(
      apply(rerolled, unpinned.intentFor(slot.candidates[0]!.key).command),
    );
    const pinnedSlot = postboss(pinned)
      .room.roomActions!.rows.find((candidate) => candidate.key === row.key)!
      .featureRoll!.slots.find((candidate) => candidate.slotKey === slot.slotKey)!;
    expect(pinnedSlot).toMatchObject({ value: slot.candidates[0]!.key, restocked: true });
    expect(
      pinned.workspace.interactions.featureRollSlots
        .get(slot.interactionKey)!
        .load()
        .sections.flatMap((section) => section.items)
        .some((item) => item.value === null),
    ).toBe(false);
  });
});
