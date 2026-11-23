import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createExitSelectionAddress,
  createInfernalContractPedestalAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  semanticAddressKey,
  type BiomeAddress,
  type OccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { loadUnderworldZagreusContractCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { goldenFBiome, goldenGBiome } from '@run-planner/test-fixtures/underworld';
import { presentFinding } from '@planner/projections/evaluationProjection';
import { replaceTestPlacedItem } from '@run-planner/test-fixtures/shared';
import { projectStructuredWorkspaceFixture } from '@planner-test/fixtures/structuredWorkspace';

const shopId = createOccurrenceId('zagreus-contract-preboss-shop');
const peerId = createOccurrenceId('zagreus-contract-preboss-peer');
const shopPedestal = createInfernalContractPedestalAddress(goldenGBiome, shopId);
const peerPedestal = createInfernalContractPedestalAddress(goldenGBiome, peerId);

function pedestalEntry(biome: BiomeAddress, occurrenceId: OccurrenceId) {
  return createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(
      createOccurrenceAddress(biome, occurrenceId),
      'infernalContractPedestal',
    ),
    'infernalContractReward',
  );
}

/** The checkpoint with its boon-form Preboss door entered instead of the Shop form. */
function boonForm(): ProjectDocument {
  return applyProjectCommand(loadUnderworldZagreusContractCheckpoint(), catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(goldenGBiome, {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId('zagreus-contract-return'),
    }),
    value: { kind: 'normal', exitKey: 'exit2' },
  });
}

function room(projected: ReturnType<typeof projectStructuredWorkspaceFixture>, id: OccurrenceId) {
  const node = projected.workspace.route.biomes
    .flatMap((biome) => biome.nodes)
    .find(
      (candidate) => candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === id,
    );
  if (node?.kind !== 'occurrenceWorkbench') throw new Error(`missing occurrence ${id}`);
  return node.room;
}

function pedestalFeature(summary: ReturnType<typeof room>) {
  return summary.workbench.features.find((feature) => feature.kind === 'infernalContractPedestal');
}

function livePedestal(summary: ReturnType<typeof room>) {
  return summary.roomActions?.live?.items.find((item) => item.object === 'contractPedestal');
}

function collectRow(summary: ReturnType<typeof room>) {
  return summary.roomActions?.rows.find(
    (row) => row.reference.kind === 'interactInfernalContractPedestal',
  );
}

describe('Contract pedestal editor', () => {
  it('edits the boon-form pedestal item through its engine candidates and collects it', async () => {
    let project = boonForm();
    const missing = projectStructuredWorkspaceFixture(project);
    const finding = missing.evaluation.findings.find(
      (candidate) =>
        candidate.code === 'rewardMissing' &&
        semanticAddressKey(candidate.origin) === semanticAddressKey(peerPedestal),
    );
    expect(finding).toBeDefined();
    expect(presentFinding(finding!).title).toBe('Choose the Pedestal item');
    expect(missing.workspace.focusByOwner.get(semanticAddressKey(peerPedestal))).toMatchObject({
      roomTab: 'overview',
    });
    const feature = pedestalFeature(room(missing, peerId));
    if (feature?.kind !== 'infernalContractPedestal') throw new Error('pedestal missing');
    expect(feature.rewardControl.offer).toBeNull();
    // The missing item stops the room's Overview, so the Pedestal is not live.
    expect(livePedestal(room(missing, peerId))).toBeUndefined();

    const picker = missing.workspace.interactions.shopOffers.get(semanticAddressKey(peerPedestal));
    if (picker === undefined) throw new Error('pedestal item picker missing');
    const model = await picker.load();
    const items = model.sections.flatMap((section) => section.items);
    const doublePom = items.find(
      (item) => item.value?.optionKey === 'StackUpgradeBig' && item.state === 'possible',
    );
    if (doublePom?.value == null) throw new Error('Double Pom is not offered');
    const choose = picker.intentFor(doublePom.value);
    expect(choose.command).toEqual({
      kind: 'ReplaceInfernalContractPedestalOption',
      pedestal: peerPedestal,
      value: doublePom.value,
    });
    project = applyProjectCommand(project, catalog, choose.command);

    const chosen = projectStructuredWorkspaceFixture(project);
    // Its map mark is the item standing on it; its live chip stays the Pedestal.
    const map = room(chosen, peerId).roomActions?.live?.map.load();
    const mark = (map?.end ?? map?.moments.at(-1))?.things.find(
      (thing) => thing.object === 'contractPedestal',
    );
    expect(mark?.label).toBe('Double Pom');
    expect(mark?.reward?.offer.rewardType).toBe('StackUpgradeBig');
    expect(livePedestal(room(chosen, peerId))?.reward).toBeUndefined();
    const verb = livePedestal(room(chosen, peerId))?.verbs[0];
    if (verb?.action.kind !== 'apply') throw new Error('pedestal pick up missing');
    expect(verb.action.intent.commands).toEqual([
      {
        kind: 'SetInfernalContractPedestalCollected',
        pedestal: peerPedestal,
        collected: true,
      },
    ]);
    project = applyProjectCommand(project, catalog, verb.action.intent.commands[0]!);

    const collected = projectStructuredWorkspaceFixture(project);
    expect(
      collected.evaluation.findings.filter(
        (candidate) =>
          semanticAddressKey(candidate.origin) === semanticAddressKey(peerPedestal) ||
          semanticAddressKey(candidate.origin) ===
            semanticAddressKey(pedestalEntry(goldenGBiome, peerId)),
      ),
    ).toEqual([]);
    const row = collectRow(room(collected, peerId));
    expect(row?.label).toBe('Collect Double Pom');
    expect(livePedestal(room(collected, peerId))).toBeUndefined();
  });

  it('edits the Shop-form pedestal beside, not inside, the Shop inventory', () => {
    const projected = projectStructuredWorkspaceFixture(loadUnderworldZagreusContractCheckpoint());
    const summary = room(projected, shopId);
    if (summary.roomLocal.kind !== 'shop') throw new Error('expected the Shop form');
    expect(summary.roomLocal.offers.map((offer) => offer.key)).not.toContain(
      'infernalContractReward',
    );
    const feature = pedestalFeature(summary);
    if (feature?.kind !== 'infernalContractPedestal') throw new Error('pedestal missing');
    expect(feature.rewardControl.offer).toEqual({ rewardType: 'StackUpgrade' });
    // The Pedestal is the row's icon; its label names the item.
    expect(collectRow(summary)?.label).toBe('Collect Pom');
    expect(collectRow(summary)?.purchaseRemoval?.command).toEqual({
      kind: 'SetInfernalContractPedestalCollected',
      pedestal: shopPedestal,
      collected: false,
    });
  });

  it('resolves a collected Mystery item on the Timeline', () => {
    // The restocked Pedestal's Mystery item is taken again.
    let project = replaceTestPlacedItem(loadUnderworldZagreusContractCheckpoint(), {
      kind: 'ReplaceInfernalContractPedestalOffer',
      pedestal: shopPedestal,
      value: { rewardType: 'BlindBoxLoot' },
    });
    const entry = pedestalEntry(goldenGBiome, shopId);
    const resolving = projectStructuredWorkspaceFixture(project);
    expect(resolving.evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'rewardMissing', origin: entry }),
    );
    expect(resolving.workspace.focusByOwner.get(semanticAddressKey(entry))).toMatchObject({
      roomTab: 'actions',
    });
    const row = collectRow(room(resolving, shopId));
    expect(row?.label).toBe('Collect Mystery Boon');
    // Its god is named on the row and changed in the row's verb menu, not an inline picker.
    expect(row?.rewardPayload?.mysteryGod).toEqual({});
    expect(row?.rewardPayload?.control.owner).toEqual({ kind: 'acquisitionEntry', address: entry });
    const source = resolving.workspace.interactions.rewards.get(semanticAddressKey(entry));
    if (source === undefined) throw new Error('Mystery source picker missing');
    project = applyProjectCommand(
      project,
      catalog,
      source.intentFor({
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
      }).command,
    );
    const resolved = projectStructuredWorkspaceFixture(project);
    expect(resolved.evaluation.findings).not.toContainEqual(
      expect.objectContaining({ origin: entry }),
    );
  });

  it('hides a dormant pedestal and keeps one collected without the Contract repairable', () => {
    const fPreboss = createOccurrenceId('golden-f-preboss-shop');
    const pedestal = createInfernalContractPedestalAddress(goldenFBiome, fPreboss);
    let project = applyProjectCommand(loadUnderworldZagreusContractCheckpoint(), catalog, {
      kind: 'ReplaceInfernalContractPedestalOffer',
      pedestal,
      value: { rewardType: 'StackUpgrade' },
    });
    const dormant = projectStructuredWorkspaceFixture(project);
    expect(pedestalFeature(room(dormant, fPreboss))).toBeUndefined();
    expect(dormant.workspace.interactions.shopOffers.has(semanticAddressKey(pedestal))).toBe(false);

    project = applyProjectCommand(project, catalog, {
      kind: 'SetInfernalContractPedestalCollected',
      pedestal,
      collected: true,
    });
    const stale = projectStructuredWorkspaceFixture(project);
    const entry = pedestalEntry(goldenFBiome, fPreboss);
    const finding = stale.evaluation.findings.find(
      (candidate) =>
        candidate.code === 'rewardSourceUnavailable' &&
        semanticAddressKey(candidate.origin) === semanticAddressKey(entry),
    );
    expect(finding).toBeDefined();
    expect(presentFinding(finding!).title).toBe('No Pedestal without Champion of Elysium');
    const feature = pedestalFeature(room(stale, fPreboss));
    if (feature?.kind !== 'infernalContractPedestal') throw new Error('stale pedestal missing');
    expect(feature.collect.address).toEqual(entry);
    // The finding is repaired by deleting the Collect row.
    expect(presentFinding(finding!).description).toBe(
      'Remove the Collect row, or take Champion of Elysium earlier.',
    );
    const row = collectRow(room(stale, fPreboss));
    expect(stale.workspace.focusByOwner.get(semanticAddressKey(entry))).toMatchObject({
      roomTab: 'actions',
      focusAddress: row?.address,
    });
    if (row?.purchaseRemoval === undefined) throw new Error('stale collect row missing');
    project = applyProjectCommand(project, catalog, row.purchaseRemoval.command);
    const repaired = projectStructuredWorkspaceFixture(project);
    expect(repaired.evaluation.findings).not.toContainEqual(
      expect.objectContaining({ origin: entry }),
    );
    expect(pedestalFeature(room(repaired, fPreboss))).toBeUndefined();
  });
});
