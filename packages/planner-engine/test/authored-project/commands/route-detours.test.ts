import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  applyProjectHistoryCommand,
  createAdditionalExitAddress,
  createBatchRewardStoreAddress,
  createInitialExitDecision,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectHistory,
  createRoomActionAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  createTargetAddress,
  redoProjectHistory,
  roomActionKey,
  undoProjectHistory,
  normalDecisionProgressionForLayout,
  type ProjectCommand,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';

import { createNormalDispositionByAcquisitionRole } from '../../../src/authored-project/acquisition/reward-state';

import {
  fBiome,
  fProject,
  gBiome,
  gProject,
  nBiome,
  nProject,
} from '../support/configured-projects';
import {
  createCompleteFGProject,
  goldenGBiome,
  goldenGOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import { withItemContent } from '@run-planner/test-fixtures/shared';

function biomeTopology(
  project: ReturnType<typeof fProject>,
  routeKey: 'Underworld',
  biomeKey: 'F' | 'G',
) {
  const topology = project.route.biomes.find((biome) => biome.biomeKey === biomeKey)?.topology;
  if (topology === null || topology === undefined) throw new Error(`missing ${biomeKey} topology`);
  return topology;
}

function fSelectedMidshop() {
  const opening = createOccurrenceId('detour-f-opening');
  const shop = createOccurrenceId('detour-f-shop');
  const source = { kind: 'occurrence' as const, occurrenceId: opening };
  let project = applyProjectCommand(fProject(), catalog, {
    kind: 'CreateStart',
    biome: fBiome,
    occurrenceId: opening,
    gameName: 'F_Opening01',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision: createExitDecisionAddress(fBiome, source),
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceBatchRewardStore',
    rewardStore: createBatchRewardStoreAddress(fBiome, source),
    storeKey: 'RunProgress',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(fBiome, source, 'exit1'),
    occurrenceId: shop,
    gameName: 'F_Shop01',
  });
  return { project, shop };
}

describe('authored-project route detour commands', () => {
  it('takes a normal G target over as Anomaly, retains its offer and identity, and reverts exactly', () => {
    const intro = createOccurrenceId('detour-g-intro');
    const target = createOccurrenceId('detour-g-target');
    const returned = createOccurrenceId('detour-g-anomaly-return');
    const returnedPeer = createOccurrenceId('detour-g-anomaly-return-peer');
    const source = { kind: 'occurrence' as const, occurrenceId: intro };
    let project = applyProjectCommand(gProject(), catalog, {
      kind: 'CreateStart',
      biome: gBiome,
      occurrenceId: intro,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, source),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, source),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, source, 'exit1'),
      occurrenceId: target,
      gameName: 'G_Combat01',
    });
    const targetSource = { kind: 'occurrence' as const, occurrenceId: target };
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, targetSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, targetSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, targetSource, 'exit1'),
      occurrenceId: returned,
      gameName: 'G_Shop01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, targetSource, 'exit2'),
      occurrenceId: returnedPeer,
      gameName: 'G_Combat03',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(gBiome, targetSource),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    const switched = applyProjectCommand(project, catalog, {
      kind: 'SwitchTargetToAnomaly',
      target: createTargetAddress(gBiome, source, 'exit1'),
    });
    const anomaly = biomeTopology(switched, 'Underworld', 'G').occurrences.find(
      (occurrence) => occurrence.occurrenceId === target,
    );
    expect(anomaly).toMatchObject({
      occurrenceId: target,
      gameName: 'B_Combat01',
      anomalyReplacement: { replacedRoomGameName: 'G_Combat01' },
      // Whether its capture is cleared is asked.
      state: { kind: 'anomaly', success: null },
    });
    const anomalyOutgoing = biomeTopology(switched, 'Underworld', 'G').decisions.find(
      (decision) =>
        decision.kind === 'exit' &&
        decision.source.kind === 'occurrence' &&
        decision.source.occurrenceId === target,
    );
    expect(anomalyOutgoing).toMatchObject({
      normal: { targets: [{ exitKey: 'exit1', occurrenceId: returned }] },
      selection: { kind: 'derived' },
    });
    expect(
      biomeTopology(switched, 'Underworld', 'G').occurrences.some(
        (occurrence) => occurrence.occurrenceId === returned,
      ),
    ).toBe(true);
    expect(
      biomeTopology(switched, 'Underworld', 'G').occurrences.find(
        (occurrence) => occurrence.occurrenceId === returned,
      )?.state,
    ).toMatchObject({ kind: 'shop', shop: expect.any(Object) });
    expect(
      biomeTopology(switched, 'Underworld', 'G').occurrences.some(
        (occurrence) => occurrence.occurrenceId === returnedPeer,
      ),
    ).toBe(false);

    const edited = applyProjectCommand(switched, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(gBiome, target),
      value: {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          gods: ['AphroditeUpgrade', 'ApolloUpgrade'] as const,
        },
      },
    });
    expect(() =>
      applyProjectCommand(edited, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(gBiome, target),
        value: { rewardType: 'InfernalContractBoon' },
      }),
    ).toThrow(/InfernalContractBoon is filtered from this room/);

    const encoded = JSON.parse(encodeProjectDocument(switched)) as {
      route: {
        biomes: Array<{
          topology?: {
            occurrences: Array<{ occurrenceId: string; state: Record<string, unknown> }>;
          };
        }>;
      };
    };
    const encodedAnomaly = encoded.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((occurrence) => occurrence.occurrenceId === target);
    if (encodedAnomaly === undefined) throw new Error('encoded Anomaly occurrence is missing');
    const infernalContractOffer = { rewardType: 'InfernalContractBoon' } as const;
    encodedAnomaly.state.reward = {
      offer: infernalContractOffer,
      dispositionByAcquisitionRole: createNormalDispositionByAcquisitionRole(
        catalog,
        infernalContractOffer,
      ),
      traitOffersByAcquisitionRole: {},
    };
    expect(() => decodeProjectDocument(encoded, catalog)).toThrow(
      /InfernalContractBoon is filtered from this room/,
    );

    const remapped = applyProjectCommand(edited, catalog, {
      kind: 'ReplaceAnomalyMap',
      occurrence: createOccurrenceAddress(gBiome, target),
      gameName: 'B_Combat05',
    });
    const failed = applyProjectCommand(remapped, catalog, {
      kind: 'ReplaceAnomalySuccess',
      occurrence: createOccurrenceAddress(gBiome, target),
      success: false,
    });
    // The door's original room changes while the Anomaly, its map, reward and outcome stay.
    const originalChanged = applyProjectCommand(failed, catalog, {
      kind: 'ReplaceAnomalyReplacedRoom',
      occurrence: createOccurrenceAddress(gBiome, target),
      gameName: 'G_Combat06',
    });
    const failedOccurrence = biomeTopology(failed, 'Underworld', 'G').occurrences.find(
      (occurrence) => occurrence.occurrenceId === target,
    );
    expect(
      biomeTopology(originalChanged, 'Underworld', 'G').occurrences.find(
        (occurrence) => occurrence.occurrenceId === target,
      ),
    ).toEqual({ ...failedOccurrence, anomalyReplacement: { replacedRoomGameName: 'G_Combat06' } });
    // A reward the new original room filters resets, as on any room change.
    const filtering = applyProjectCommand(failed, catalog, {
      kind: 'ReplaceAnomalyReplacedRoom',
      occurrence: createOccurrenceAddress(gBiome, target),
      gameName: 'G_Combat07',
    });
    expect(
      biomeTopology(filtering, 'Underworld', 'G').occurrences.find(
        (occurrence) => occurrence.occurrenceId === target,
      ),
    ).toMatchObject({
      gameName: 'B_Combat05',
      anomalyReplacement: { replacedRoomGameName: 'G_Combat07' },
      state: { kind: 'anomaly', reward: null, success: false },
    });
    expect(
      biomeTopology(originalChanged, 'Underworld', 'G').decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === target,
      ),
    ).toEqual(anomalyOutgoing);
    expect(() =>
      applyProjectCommand(failed, catalog, {
        kind: 'ReplaceAnomalyReplacedRoom',
        occurrence: createOccurrenceAddress(gBiome, target),
        gameName: 'G_Shop01',
      }),
    ).toThrow(/G_Shop01 is not an Anomaly-replaceable G target/);
    const reverted = applyProjectCommand(originalChanged, catalog, {
      kind: 'RevertAnomaly',
      occurrence: createOccurrenceAddress(gBiome, target),
    });
    const revertedOccurrence = biomeTopology(reverted, 'Underworld', 'G').occurrences.find(
      (occurrence) => occurrence.occurrenceId === target,
    );
    expect(revertedOccurrence).toMatchObject({
      occurrenceId: target,
      gameName: 'G_Combat06',
    });
    expect(revertedOccurrence?.state).toMatchObject({
      kind: 'counted',
      reward: {
        offer: {
          rewardType: 'Devotion',
          payload: {
            kind: 'DevotionPair',
            gods: ['AphroditeUpgrade', 'ApolloUpgrade'] as const,
          },
        },
      },
    });
    expect(
      biomeTopology(reverted, 'Underworld', 'G').decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === target,
      ),
    ).toEqual(anomalyOutgoing);
  });

  it('keeps only the room actions an Anomaly can host, and Undo restores the switch and Well', () => {
    const intro = createOccurrenceId('detour-g-object-intro');
    const target = createOccurrenceId('detour-g-object-target');
    const source = { kind: 'occurrence' as const, occurrenceId: intro };
    const host = createOccurrenceAddress(gBiome, target);
    const useSwitch = { kind: 'interactChallengeSwitch' } as const;
    const occurrenceOf = (project: ProjectDocument) =>
      biomeTopology(project, 'Underworld', 'G').occurrences.find(
        (occurrence) => occurrence.occurrenceId === target,
      )!;
    let project = applyProjectCommand(gProject(), catalog, {
      kind: 'CreateStart',
      biome: gBiome,
      occurrenceId: intro,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, source),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, source),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, source, 'exit1'),
      occurrenceId: target,
      gameName: 'G_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(gBiome, target),
      value: { rewardType: 'MaxHealthDrop' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceChallengeSwitch',
      occurrence: host,
      variantKey: 'PerfectClearChallengeSwitch_Pom',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceChallengeSwitchOutcome',
      occurrence: host,
      outcome: 'hitless',
      nectarDropped: false,
    });
    // The room's reward, the switch and its claim, each placed by its owner.
    for (const reference of [
      {
        kind: 'interactIncomingReward',
        producerPoint: 'roomRewardPickup',
        acquisitionRole: 'self',
      },
      useSwitch,
      { kind: 'interactAcquisitionEntry', siteKey: 'challengeSwitch', entryKey: 'reward' },
    ] as const)
      project = applyProjectCommand(project, catalog, {
        kind: 'InsertRoomAction',
        action: createRoomActionAddress(gBiome, target, roomActionKey(reference)),
        reference,
        index: occurrenceOf(project).roomActions.order.length,
      });
    project = applyProjectCommand(project, catalog, { kind: 'AddStygianWell', occurrence: host });
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertStygianWellReroll',
      occurrence: host,
      index: occurrenceOf(project).roomActions.order.length,
    });
    const before = occurrenceOf(project).roomActions.order;
    expect(before.map((reference) => reference.kind)).toEqual(
      expect.arrayContaining(['interactChallengeSwitch', 'rerollStygianWell']),
    );
    expect(before).toContainEqual(
      withItemContent(project, host, {
        kind: 'interactAcquisitionEntry',
        siteKey: 'challengeSwitch',
        entryKey: 'reward',
      }),
    );
    const rewardActions = before.filter((reference) => reference.kind === 'interactIncomingReward');
    expect(rewardActions).not.toHaveLength(0);

    const switched = applyProjectHistoryCommand(createProjectHistory(project), catalog, {
      kind: 'SwitchTargetToAnomaly',
      target: createTargetAddress(gBiome, source, 'exit1'),
    });
    const anomaly = occurrenceOf(switched.present);
    expect(anomaly.gameName).toBe('B_Combat01');
    expect(anomaly.challengeSwitch).toBeUndefined();
    expect(anomaly.stygianWell).toBeUndefined();
    expect(anomaly.roomActions.order).toEqual(rewardActions);
    expect(
      decodeProjectDocument(JSON.parse(encodeProjectDocument(switched.present)), catalog),
    ).toEqual(switched.present);
    expect(undoProjectHistory(switched).present).toEqual(project);

    const reverted = applyProjectCommand(switched.present, catalog, {
      kind: 'RevertAnomaly',
      occurrence: host,
    });
    expect(occurrenceOf(reverted).roomActions.order).toEqual(rewardActions);
  });

  it('drops a locked room’s doors and their presses on an Anomaly switch, and Undo restores them', () => {
    const intro = createOccurrenceId('detour-g-lock-intro');
    const target = createOccurrenceId('detour-g-lock-target');
    const source = { kind: 'occurrence' as const, occurrenceId: intro };
    const host = createOccurrenceAddress(gBiome, target);
    const unlock = { kind: 'unlockExit', exitKey: 'exit2' } as const;
    const occurrenceOf = (project: ProjectDocument) =>
      biomeTopology(project, 'Underworld', 'G').occurrences.find(
        (occurrence) => occurrence.occurrenceId === target,
      )!;
    let project = applyProjectCommand(gProject(), catalog, {
      kind: 'CreateStart',
      biome: gBiome,
      occurrenceId: intro,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, source),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, source),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, source, 'exit1'),
      occurrenceId: target,
      gameName: 'G_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceLockedExit',
      occurrence: host,
      exitKey: 'exit2',
      locked: true,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(gBiome, target, roomActionKey(unlock)),
      reference: unlock,
      index: occurrenceOf(project).roomActions.order.length,
    });
    expect(occurrenceOf(project).lockedExits).toEqual(['exit2']);
    expect(occurrenceOf(project).roomActions.order).toContainEqual(unlock);

    const switched = applyProjectHistoryCommand(createProjectHistory(project), catalog, {
      kind: 'SwitchTargetToAnomaly',
      target: createTargetAddress(gBiome, source, 'exit1'),
    });
    const anomaly = occurrenceOf(switched.present);
    expect(anomaly.lockedExits).toBeUndefined();
    expect(anomaly.roomActions.order.map((reference) => reference.kind)).not.toContain(
      'unlockExit',
    );
    expect(
      decodeProjectDocument(JSON.parse(encodeProjectDocument(switched.present)), catalog),
    ).toEqual(switched.present);
    expect(undoProjectHistory(switched).present).toEqual(project);

    const reverted = applyProjectCommand(switched.present, catalog, {
      kind: 'RevertAnomaly',
      occurrence: host,
    });
    expect(occurrenceOf(reverted).lockedExits).toBeUndefined();
    expect(
      occurrenceOf(reverted).roomActions.order.map((reference) => reference.kind),
    ).not.toContain('unlockExit');
  });

  describe('a detour beside ordinary targets', () => {
    const id = createOccurrenceId;
    const source = (occurrenceId: string) => ({
      kind: 'occurrence' as const,
      occurrenceId: id(occurrenceId),
    });
    const batch = (biome: typeof fBiome, occurrenceId: string): ProjectCommand[] => [
      { kind: 'CreateBatch', decision: createExitDecisionAddress(biome, source(occurrenceId)) },
      store(biome, occurrenceId),
    ];
    const store = (biome: typeof fBiome, occurrenceId: string): ProjectCommand => ({
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(biome, source(occurrenceId)),
      storeKey: 'RunProgress',
    });
    const target = (
      biome: typeof fBiome,
      from: string,
      exitKey: string,
      occurrenceId: string,
      gameName: string,
    ): ProjectCommand => ({
      kind: 'CreateTarget',
      target: createTargetAddress(biome, source(from), exitKey),
      occurrenceId: id(occurrenceId),
      gameName,
    });
    const replace = (
      biome: typeof fBiome,
      occurrenceId: string,
      gameName: string,
    ): ProjectCommand => ({
      kind: 'ReplaceOccurrenceRoom',
      occurrence: createOccurrenceAddress(biome, id(occurrenceId)),
      gameName,
    });
    // A lone door is the derived pick until a detour joins it; the plan states its pick.
    const pickNormal = (biome: typeof fBiome, occurrenceId: string): ProjectCommand => ({
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(biome, source(occurrenceId)),
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    const apply = (project: ProjectDocument, commands: readonly ProjectCommand[]) =>
      commands.reduce(
        (current, command) => applyProjectCommand(current, catalog, command),
        project,
      );
    // Command order decides only the order occurrences were appended in.
    const settled = (project: ProjectDocument, biomeKey: 'F' | 'G') => {
      const topology = biomeTopology(project, 'Underworld', biomeKey);
      return {
        ...topology,
        occurrences: [...topology.occurrences].sort((left, right) =>
          left.occurrenceId.localeCompare(right.occurrenceId),
        ),
      };
    };
    const occurrence = (project: ProjectDocument, biomeKey: 'F' | 'G', occurrenceId: string) =>
      biomeTopology(project, 'Underworld', biomeKey).occurrences.find(
        (candidate) => candidate.occurrenceId === id(occurrenceId),
      );

    // The game swaps each generated G door independently (ChooseNextRoomData).
    it('authors a G door beside an Anomaly sibling in either order', () => {
      const fork: ProjectCommand[] = [
        { kind: 'CreateStart', biome: gBiome, occurrenceId: id('intro') },
        ...batch(gBiome, 'intro'),
        target(gBiome, 'intro', 'exit1', 'fork', 'G_Combat01'),
        ...batch(gBiome, 'fork'),
        target(gBiome, 'fork', 'exit1', 'anomaly', 'G_Combat02'),
      ];
      const swap: ProjectCommand = {
        kind: 'SwitchTargetToAnomaly',
        target: createTargetAddress(gBiome, source('fork'), 'exit1'),
      };
      const sibling = target(gBiome, 'fork', 'exit2', 'peer', 'G_Combat03');
      const swappedFirst = apply(gProject(), [...fork, swap, sibling]);
      expect(settled(swappedFirst, 'G')).toEqual(
        settled(apply(gProject(), [...fork, sibling, swap]), 'G'),
      );
      expect(occurrence(swappedFirst, 'G', 'anomaly')).toMatchObject({
        anomalyReplacement: { replacedRoomGameName: 'G_Combat02' },
      });
      expect(
        decodeProjectDocument(JSON.parse(encodeProjectDocument(swappedFirst)), catalog),
      ).toEqual(swappedFirst);

      expect(
        occurrence(apply(swappedFirst, [replace(gBiome, 'peer', 'G_Shop01')]), 'G', 'peer'),
      ).toMatchObject({ gameName: 'G_Shop01' });
      const reverted = apply(swappedFirst, [
        { kind: 'RevertAnomaly', occurrence: createOccurrenceAddress(gBiome, id('anomaly')) },
      ]);
      expect(occurrence(reverted, 'G', 'anomaly')).toMatchObject({ gameName: 'G_Combat02' });
      expect(occurrence(reverted, 'G', 'peer')).toEqual(occurrence(swappedFirst, 'G', 'peer'));
      expect(
        occurrence(
          apply(swappedFirst, [
            {
              kind: 'RemoveExitDecision',
              decision: createExitDecisionAddress(gBiome, source('fork')),
            },
          ]),
          'G',
          'peer',
        ),
      ).toBeUndefined();

      // The rules of the chosen room still hold: one target per door, a room of G itself, and an
      // Anomaly changes only through its own commands.
      expect(() =>
        apply(swappedFirst, [target(gBiome, 'fork', 'exit2', 'other', 'G_Combat04')]),
      ).toThrow(/exit2/);
      expect(() =>
        apply(apply(gProject(), [...fork, swap]), [
          target(gBiome, 'fork', 'exit2', 'peer', 'B_Combat01'),
        ]),
      ).toThrow(/B_Combat01 belongs to Anomaly/);
      expect(() => apply(swappedFirst, [replace(gBiome, 'anomaly', 'G_Combat04')])).toThrow(
        /Anomaly commands/,
      );
    });

    it('authors a Shop door beside a Zagreus contract in either order', () => {
      const shop: ProjectCommand[] = [
        {
          kind: 'CreateStart',
          biome: fBiome,
          occurrenceId: id('opening'),
          gameName: 'F_Opening01',
        },
        ...batch(fBiome, 'opening'),
        target(fBiome, 'opening', 'exit1', 'shop', 'F_Shop01'),
      ];
      const contract: ProjectCommand = {
        kind: 'AddZagreusContract',
        additional: createAdditionalExitAddress(fBiome, id('shop'), 'zagreusContract'),
        occurrenceId: id('contract'),
      };
      const contractFirst = apply(fProject(), [
        ...shop,
        contract,
        store(fBiome, 'shop'),
        target(fBiome, 'shop', 'exit1', 'peer', 'F_Combat01'),
        pickNormal(fBiome, 'shop'),
      ]);
      expect(settled(contractFirst, 'F')).toEqual(
        settled(
          apply(fProject(), [
            ...shop,
            ...batch(fBiome, 'shop'),
            target(fBiome, 'shop', 'exit1', 'peer', 'F_Combat01'),
            contract,
            pickNormal(fBiome, 'shop'),
          ]),
          'F',
        ),
      );
      expect(
        occurrence(apply(contractFirst, [replace(fBiome, 'peer', 'F_Combat02')]), 'F', 'peer'),
      ).toMatchObject({ gameName: 'F_Combat02' });
      expect(
        occurrence(
          apply(contractFirst, [
            {
              kind: 'RemoveZagreusContract',
              additional: createAdditionalExitAddress(fBiome, id('shop'), 'zagreusContract'),
            },
          ]),
          'F',
          'peer',
        ),
      ).toEqual(occurrence(contractFirst, 'F', 'peer'));
      // The contract's own return door is an ordinary F target behind a C room.
      const returned = apply(contractFirst, [
        {
          kind: 'SetExitSelection',
          selection: createExitSelectionAddress(fBiome, source('shop')),
          value: { kind: 'additional', additionalExitKey: 'zagreusContract' },
        },
        ...batch(fBiome, 'contract'),
        target(fBiome, 'contract', 'exit1', 'return', 'F_Combat02'),
        replace(fBiome, 'return', 'F_Shop01'),
      ]);
      expect(occurrence(returned, 'F', 'return')).toMatchObject({ gameName: 'F_Shop01' });
    });

    it('authors a door beside a Chaos gate in either order', () => {
      const opening: ProjectCommand[] = [
        {
          kind: 'CreateStart',
          biome: fBiome,
          occurrenceId: id('opening'),
          gameName: 'F_Opening01',
        },
      ];
      const chaos: ProjectCommand = {
        kind: 'AddChaos',
        additional: createAdditionalExitAddress(fBiome, id('opening'), 'chaos'),
        occurrenceId: id('chaos'),
      };
      const chaosFirst = apply(fProject(), [
        ...opening,
        chaos,
        store(fBiome, 'opening'),
        target(fBiome, 'opening', 'exit1', 'peer', 'F_Combat01'),
        pickNormal(fBiome, 'opening'),
      ]);
      expect(settled(chaosFirst, 'F')).toEqual(
        settled(
          apply(fProject(), [
            ...opening,
            ...batch(fBiome, 'opening'),
            target(fBiome, 'opening', 'exit1', 'peer', 'F_Combat01'),
            chaos,
            pickNormal(fBiome, 'opening'),
          ]),
          'F',
        ),
      );
      expect(
        occurrence(apply(chaosFirst, [replace(fBiome, 'peer', 'F_Shop01')]), 'F', 'peer'),
      ).toMatchObject({ gameName: 'F_Shop01' });
      expect(
        occurrence(
          apply(chaosFirst, [
            {
              kind: 'RemoveChaos',
              additional: createAdditionalExitAddress(fBiome, id('opening'), 'chaos'),
            },
          ]),
          'F',
          'peer',
        ),
      ).toEqual(occurrence(chaosFirst, 'F', 'peer'));
      const returned = apply(chaosFirst, [
        {
          kind: 'SetExitSelection',
          selection: createExitSelectionAddress(fBiome, source('opening')),
          value: { kind: 'additional', additionalExitKey: 'chaos' },
        },
        ...batch(fBiome, 'chaos'),
        target(fBiome, 'chaos', 'exit1', 'return', 'F_Combat02'),
        target(fBiome, 'chaos', 'exit2', 'returnPeer', 'F_Shop01'),
        replace(fBiome, 'return', 'F_Combat03'),
      ]);
      expect(occurrence(returned, 'F', 'return')).toMatchObject({ gameName: 'F_Combat03' });
    });
  });

  it('gives the remaining Preboss Shop its completion chain when an Anomaly narrows a takeover', () => {
    const intro = createOccurrenceId('detour-takeover-intro');
    const target = createOccurrenceId('detour-takeover-source');
    const prebossShop = createOccurrenceId('detour-takeover-shop');
    const prebossFree = createOccurrenceId('detour-takeover-free');
    const source = { kind: 'occurrence' as const, occurrenceId: intro };
    const targetSource = { kind: 'occurrence' as const, occurrenceId: target };
    let project = applyProjectCommand(gProject(), catalog, {
      kind: 'CreateStart',
      biome: gBiome,
      occurrenceId: intro,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, source),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, source),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, source, 'exit1'),
      occurrenceId: target,
      gameName: 'G_Combat04',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTakeoverBatch',
      decision: createExitDecisionAddress(gBiome, targetSource),
      gameName: 'G_PreBoss01',
      targetOccurrenceIds: { exit1: prebossShop, exit2: prebossFree },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(gBiome, targetSource),
      value: { kind: 'normal', exitKey: 'exit2' },
    });

    const switched = applyProjectCommand(project, catalog, {
      kind: 'SwitchTargetToAnomaly',
      target: createTargetAddress(gBiome, source, 'exit1'),
    });
    const topology = biomeTopology(switched, 'Underworld', 'G');
    expect(
      topology.decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === target,
      ),
    ).toMatchObject({
      normal: { targets: [{ exitKey: 'exit1', occurrenceId: prebossShop }] },
      selection: { kind: 'derived' },
    });
    expect(topology.fixedRoomLinks).toEqual([
      { sourceOccurrenceId: prebossShop, targetOccurrenceId: `${prebossShop}:boss` },
      { sourceOccurrenceId: `${prebossShop}:boss`, targetOccurrenceId: `${prebossShop}:postboss` },
    ]);
    expect(
      topology.occurrences.some((occurrence) => occurrence.occurrenceId.startsWith(prebossFree)),
    ).toBe(false);
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(switched)), catalog)).toEqual(
      switched,
    );
  });

  it('reanchors one preserved continuation between a normal G target and an Anomaly target', () => {
    const intro = createOccurrenceId('anomaly-reanchor-intro');
    const fork = createOccurrenceId('anomaly-reanchor-fork');
    const normalTarget = createOccurrenceId('anomaly-reanchor-normal');
    const anomalyTarget = createOccurrenceId('anomaly-reanchor-target');
    const returned = createOccurrenceId('anomaly-reanchor-return');
    const returnedPeer = createOccurrenceId('anomaly-reanchor-return-peer');
    const introSource = { kind: 'occurrence' as const, occurrenceId: intro };
    let project = applyProjectCommand(gProject(), catalog, {
      kind: 'CreateStart',
      biome: gBiome,
      occurrenceId: intro,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, introSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, introSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, introSource, 'exit1'),
      occurrenceId: fork,
      gameName: 'G_Combat02',
    });
    const forkSource = { kind: 'occurrence' as const, occurrenceId: fork };
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, forkSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, forkSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, forkSource, 'exit1'),
      occurrenceId: normalTarget,
      gameName: 'G_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, forkSource, 'exit2'),
      occurrenceId: anomalyTarget,
      gameName: 'G_Combat03',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SwitchTargetToAnomaly',
      target: createTargetAddress(gBiome, forkSource, 'exit2'),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(gBiome, forkSource),
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    const normalSource = { kind: 'occurrence' as const, occurrenceId: normalTarget };
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, normalSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, normalSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, normalSource, 'exit1'),
      occurrenceId: returned,
      gameName: 'G_Combat04',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, normalSource, 'exit2'),
      occurrenceId: returnedPeer,
      gameName: 'G_Combat05',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(gBiome, normalSource),
      value: { kind: 'normal', exitKey: 'exit1' },
    });

    const onAnomaly = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(gBiome, forkSource),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    const anomalyOutgoing = biomeTopology(onAnomaly, 'Underworld', 'G').decisions.find(
      (decision) =>
        decision.kind === 'exit' &&
        decision.source.kind === 'occurrence' &&
        decision.source.occurrenceId === anomalyTarget,
    );
    expect(anomalyOutgoing).toMatchObject({
      source: { kind: 'occurrence', occurrenceId: anomalyTarget },
      normal: { targets: [{ exitKey: 'exit1', occurrenceId: returned }] },
      selection: { kind: 'derived' },
    });
    expect(
      biomeTopology(onAnomaly, 'Underworld', 'G').occurrences.some(
        (occurrence) => occurrence.occurrenceId === returned,
      ),
    ).toBe(true);
    expect(
      biomeTopology(onAnomaly, 'Underworld', 'G').occurrences.some(
        (occurrence) => occurrence.occurrenceId === returnedPeer,
      ),
    ).toBe(false);

    const restored = applyProjectCommand(onAnomaly, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(gBiome, forkSource),
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    expect(
      biomeTopology(restored, 'Underworld', 'G').decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === normalTarget,
      ),
    ).toEqual({
      ...anomalyOutgoing,
      source: { kind: 'occurrence', occurrenceId: normalTarget },
    });
  });

  it('adds the contract beside an incomplete normal envelope, preserves the normal lane, and removes its descendant return', () => {
    const { project: initial, shop } = fSelectedMidshop();
    const source = { kind: 'occurrence' as const, occurrenceId: shop };
    const additional = createAdditionalExitAddress(fBiome, source.occurrenceId, 'zagreusContract');
    const contract = createOccurrenceId('detour-contract');
    const normalTarget = createOccurrenceId('detour-contract-normal');
    const returnTarget = createOccurrenceId('detour-contract-return');
    let project = applyProjectCommand(initial, catalog, {
      kind: 'AddZagreusContract',
      additional,
      occurrenceId: contract,
    });
    let decision = biomeTopology(project, 'Underworld', 'F').decisions.find(
      (candidate) =>
        candidate.kind === 'exit' &&
        candidate.source.kind === 'occurrence' &&
        candidate.source.occurrenceId === shop,
    );
    expect(decision).toMatchObject({
      normal: { targets: [] },
      selection: { kind: 'unresolved' },
    });
    expect(
      biomeTopology(project, 'Underworld', 'F').occurrences.find(
        (occurrence) => occurrence.occurrenceId === shop,
      )?.additionalExits,
    ).toEqual([{ kind: 'zagreusContract', key: 'zagreusContract', occurrenceId: contract }]);
    // The contract room is created with no rows.
    expect(
      biomeTopology(project, 'Underworld', 'F').occurrences.find(
        (occurrence) => occurrence.occurrenceId === contract,
      )?.roomActions.order,
    ).toEqual([]);

    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, source),
      storeKey: 'RunProgress',
    });

    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, source, 'exit1'),
      occurrenceId: normalTarget,
      gameName: 'F_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'additional', additionalExitKey: 'zagreusContract' },
    });
    const contractSource = { kind: 'occurrence' as const, occurrenceId: contract };
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(fBiome, contractSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, contractSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, contractSource, 'exit1'),
      occurrenceId: returnTarget,
      gameName: 'F_Combat02',
    });

    const removeDecision = {
      kind: 'RemoveExitDecision' as const,
      decision: createExitDecisionAddress(fBiome, source),
    };
    const removedDecision = applyProjectHistoryCommand(
      createProjectHistory(project),
      catalog,
      removeDecision,
    );
    expect(
      decodeProjectDocument(JSON.parse(encodeProjectDocument(removedDecision.present)), catalog),
    ).toEqual(removedDecision.present);
    expect(undoProjectHistory(removedDecision).present).toEqual(project);
    expect(redoProjectHistory(undoProjectHistory(removedDecision)).present).toEqual(
      removedDecision.present,
    );
    const afterDecisionRemoval = biomeTopology(removedDecision.present, 'Underworld', 'F');
    expect(
      afterDecisionRemoval.occurrences.find((occurrence) => occurrence.occurrenceId === shop),
    ).toMatchObject({ additionalExits: [] });
    expect(afterDecisionRemoval.occurrences.map((occurrence) => occurrence.occurrenceId)).toEqual([
      createOccurrenceId('detour-f-opening'),
      shop,
    ]);
    expect(
      afterDecisionRemoval.decisions.filter(
        (candidate) =>
          candidate.kind === 'exit' &&
          candidate.source.kind === 'occurrence' &&
          candidate.source.occurrenceId === shop,
      ),
    ).toEqual([]);

    const history = createProjectHistory(project);
    const removed = applyProjectHistoryCommand(history, catalog, {
      kind: 'RemoveZagreusContract',
      additional,
    });
    const restored = undoProjectHistory(removed);
    const redone = redoProjectHistory(restored);
    expect(restored.present).toEqual(project);
    expect(redone.present).toEqual(removed.present);

    project = removed.present;
    const topology = biomeTopology(project, 'Underworld', 'F');
    decision = topology.decisions.find(
      (candidate) =>
        candidate.kind === 'exit' &&
        candidate.source.kind === 'occurrence' &&
        candidate.source.occurrenceId === shop,
    );
    expect(decision).toMatchObject({
      normal: { targets: [{ occurrenceId: normalTarget }] },
      selection: { kind: 'derived' },
    });
    expect(
      topology.occurrences.find((occurrence) => occurrence.occurrenceId === shop)?.additionalExits,
    ).toEqual([]);
    expect(topology.occurrences.map((occurrence) => occurrence.occurrenceId)).not.toContain(
      contract,
    );
    expect(topology.occurrences.map((occurrence) => occurrence.occurrenceId)).not.toContain(
      returnTarget,
    );
  });

  it('authors, replaces, removes, and codec-round-trips an occurrence-owned Chaos gate', () => {
    const opening = createOccurrenceId('natural-chaos-opening');
    const chaos = createOccurrenceId('natural-chaos-target');
    const additional = createAdditionalExitAddress(fBiome, opening, 'chaos');
    const started = applyProjectCommand(fProject(), catalog, {
      kind: 'CreateStart',
      biome: fBiome,
      occurrenceId: opening,
      gameName: 'F_Opening01',
    });
    const added = applyProjectHistoryCommand(createProjectHistory(started), catalog, {
      kind: 'AddChaos',
      additional,
      occurrenceId: chaos,
    });
    let project = added.present;
    const layout = catalog.biomeLayouts.byKey.F;
    if (layout === undefined) throw new Error('missing F layout');
    const progression = normalDecisionProgressionForLayout(layout);
    if (progression === undefined) throw new Error('missing F progression');
    expect(
      biomeTopology(project, 'Underworld', 'F').decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === opening,
      ),
    ).toEqual(
      createInitialExitDecision(
        progression,
        { kind: 'occurrence', occurrenceId: opening },
        'Opening',
      ),
    );
    expect(undoProjectHistory(added).present).toBe(started);
    expect(
      biomeTopology(project, 'Underworld', 'F').occurrences.find(
        (occurrence) => occurrence.occurrenceId === opening,
      )?.additionalExits,
    ).toEqual([{ kind: 'chaos', key: 'chaos', occurrenceId: chaos }]);
    expect(
      biomeTopology(project, 'Underworld', 'F').occurrences.find(
        (occurrence) => occurrence.occurrenceId === chaos,
      ),
    ).toMatchObject({ gameName: 'Chaos_01', state: { kind: 'fixed' } });

    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceChaosMap',
      occurrence: createOccurrenceAddress(fBiome, chaos),
      gameName: 'Chaos_06',
    });
    expect(
      biomeTopology(project, 'Underworld', 'F').occurrences.find(
        (occurrence) => occurrence.occurrenceId === chaos,
      )?.gameName,
    ).toBe('Chaos_06');
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
      project,
    );

    const history = createProjectHistory(project);
    const removed = applyProjectHistoryCommand(history, catalog, {
      kind: 'RemoveChaos',
      additional,
    });
    const restored = undoProjectHistory(removed);
    const redone = redoProjectHistory(restored);
    expect(restored.present).toEqual(project);
    expect(redone.present).toEqual(removed.present);
    expect(
      biomeTopology(removed.present, 'Underworld', 'F').occurrences.map(
        (occurrence) => occurrence.occurrenceId,
      ),
    ).not.toContain(chaos);
  });

  it('trims the Chaos continuation to a narrower map, keeping the picked door', () => {
    const opening = createOccurrenceId('chaos-narrow-opening');
    const chaos = createOccurrenceId('chaos-narrow-detour');
    const peer = createOccurrenceId('chaos-narrow-peer');
    const picked = createOccurrenceId('chaos-narrow-picked');
    const chaosSource = { kind: 'occurrence' as const, occurrenceId: chaos };
    let project = applyProjectCommand(fProject(), catalog, {
      kind: 'CreateStart',
      biome: fBiome,
      occurrenceId: opening,
      gameName: 'F_Opening01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'AddChaos',
      additional: createAdditionalExitAddress(fBiome, opening, 'chaos'),
      occurrenceId: chaos,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, { kind: 'occurrence', occurrenceId: opening }),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(fBiome, chaosSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, chaosSource),
      storeKey: 'RunProgress',
    });
    for (const [exitKey, occurrenceId, gameName] of [
      ['exit1', peer, 'F_Combat02'],
      ['exit2', picked, 'F_Combat03'],
    ] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'CreateTarget',
        target: createTargetAddress(fBiome, chaosSource, exitKey),
        occurrenceId,
        gameName,
      });
    }
    const narrow = (exitKey: 'exit1' | 'exit2' | undefined) =>
      biomeTopology(
        applyProjectCommand(
          exitKey === undefined
            ? project
            : applyProjectCommand(project, catalog, {
                kind: 'SetExitSelection',
                selection: createExitSelectionAddress(fBiome, chaosSource),
                value: { kind: 'normal', exitKey },
              }),
          catalog,
          {
            kind: 'ReplaceChaosMap',
            occurrence: createOccurrenceAddress(fBiome, chaos),
            gameName: 'Chaos_03',
          },
        ),
        'Underworld',
        'F',
      );
    const chaosOutgoing = (topology: ReturnType<typeof narrow>) =>
      topology.decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === chaos,
      );

    // Chaos_01 declares two doors; Chaos_03 declares one.
    const pickedSecond = narrow('exit2');
    expect(chaosOutgoing(pickedSecond)).toMatchObject({
      normal: { targets: [{ exitKey: 'exit1', occurrenceId: picked }] },
      selection: { kind: 'derived' },
    });
    expect(pickedSecond.occurrences.map((occurrence) => occurrence.occurrenceId)).not.toContain(
      peer,
    );
    const pickedFirst = narrow('exit1');
    expect(chaosOutgoing(pickedFirst)).toMatchObject({
      normal: { targets: [{ exitKey: 'exit1', occurrenceId: peer }] },
      selection: { kind: 'derived' },
    });
    expect(pickedFirst.occurrences.map((occurrence) => occurrence.occurrenceId)).not.toContain(
      picked,
    );
    // Without a pick, every door the narrower map lacks is pruned.
    expect(chaosOutgoing(biomeTopology(project, 'Underworld', 'F'))).toMatchObject({
      selection: { kind: 'unresolved' },
    });
    const unresolved = narrow(undefined);
    expect(chaosOutgoing(unresolved)).toMatchObject({
      normal: { targets: [{ exitKey: 'exit1', occurrenceId: peer }] },
      selection: { kind: 'derived' },
    });
    expect(unresolved.occurrences.map((occurrence) => occurrence.occurrenceId)).not.toContain(
      picked,
    );
  });

  it('reanchors one preserved continuation between a normal target and Chaos', () => {
    const opening = createOccurrenceId('chaos-reanchor-opening');
    const chaos = createOccurrenceId('chaos-reanchor-detour');
    const normalTarget = createOccurrenceId('chaos-reanchor-normal');
    const returned = createOccurrenceId('chaos-reanchor-return');
    const source = { kind: 'occurrence' as const, occurrenceId: opening };
    const additional = createAdditionalExitAddress(fBiome, opening, 'chaos');
    let project = applyProjectCommand(fProject(), catalog, {
      kind: 'CreateStart',
      biome: fBiome,
      occurrenceId: opening,
      gameName: 'F_Opening01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'AddChaos',
      additional,
      occurrenceId: chaos,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, source),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, source, 'exit1'),
      occurrenceId: normalTarget,
      gameName: 'F_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });
    const chaosSource = { kind: 'occurrence' as const, occurrenceId: chaos };
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(fBiome, chaosSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, chaosSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, chaosSource, 'exit1'),
      occurrenceId: returned,
      gameName: 'F_Combat02',
    });
    const chaosOutgoing = biomeTopology(project, 'Underworld', 'F').decisions.find(
      (decision) =>
        decision.kind === 'exit' &&
        decision.source.kind === 'occurrence' &&
        decision.source.occurrenceId === chaos,
    );

    const onNormal = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    expect(
      biomeTopology(onNormal, 'Underworld', 'F').decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === normalTarget,
      ),
    ).toEqual({
      ...chaosOutgoing,
      source: { kind: 'occurrence', occurrenceId: normalTarget },
    });
    expect(
      biomeTopology(onNormal, 'Underworld', 'F').decisions.some(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === chaos,
      ),
    ).toBe(false);

    const restored = applyProjectCommand(onNormal, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });
    expect(
      biomeTopology(restored, 'Underworld', 'F').decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === chaos,
      ),
    ).toEqual(chaosOutgoing);
    expect(
      biomeTopology(restored, 'Underworld', 'F').occurrences.some(
        (occurrence) => occurrence.occurrenceId === returned,
      ),
    ).toBe(true);
  });

  it('keeps a Chaos continuation picked at a door its normal sibling lacks', () => {
    const opening = createOccurrenceId('chaos-width-opening');
    const chaos = createOccurrenceId('chaos-width-detour');
    const normalTarget = createOccurrenceId('chaos-width-normal');
    const peer = createOccurrenceId('chaos-width-peer');
    const picked = createOccurrenceId('chaos-width-picked');
    const source = { kind: 'occurrence' as const, occurrenceId: opening };
    const chaosSource = { kind: 'occurrence' as const, occurrenceId: chaos };
    let project = applyProjectCommand(fProject(), catalog, {
      kind: 'CreateStart',
      biome: fBiome,
      occurrenceId: opening,
      gameName: 'F_Opening01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'AddChaos',
      additional: createAdditionalExitAddress(fBiome, opening, 'chaos'),
      occurrenceId: chaos,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, source),
      storeKey: 'RunProgress',
    });
    // F_Combat01 declares one door; the default Chaos map declares two.
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, source, 'exit1'),
      occurrenceId: normalTarget,
      gameName: 'F_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(fBiome, chaosSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, chaosSource),
      storeKey: 'RunProgress',
    });
    for (const [exitKey, occurrenceId, gameName] of [
      ['exit1', peer, 'F_Combat02'],
      ['exit2', picked, 'F_Combat03'],
    ] as const) {
      project = applyProjectCommand(project, catalog, {
        kind: 'CreateTarget',
        target: createTargetAddress(fBiome, chaosSource, exitKey),
        occurrenceId,
        gameName,
      });
    }
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, chaosSource),
      value: { kind: 'normal', exitKey: 'exit2' },
    });

    const onNormal = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'normal', exitKey: 'exit1' },
    });

    const topology = biomeTopology(onNormal, 'Underworld', 'F');
    expect(
      topology.decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === normalTarget,
      ),
    ).toMatchObject({
      normal: { targets: [{ exitKey: 'exit1', occurrenceId: picked }] },
      selection: { kind: 'derived' },
    });
    expect(topology.occurrences.map((occurrence) => occurrence.occurrenceId)).not.toContain(peer);
  });

  it('initializes a selected Chaos return after G reaches its ordinary batch bound', () => {
    const sourceId = goldenGOccurrenceId(7, 1);
    const source = { kind: 'occurrence' as const, occurrenceId: sourceId };
    const chaos = createOccurrenceId('terminal-g-natural-chaos');
    const additional = createAdditionalExitAddress(goldenGBiome, sourceId, 'chaos');
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'AddChaos',
      additional,
      occurrenceId: chaos,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(goldenGBiome, source),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });
    const decision = createExitDecisionAddress(goldenGBiome, {
      kind: 'occurrence',
      occurrenceId: chaos,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'InitializeExitDecision',
      decision,
      edit: { kind: 'rewardStore', storeKey: 'RunProgress' },
    });

    expect(
      biomeTopology(project, 'Underworld', 'G').decisions.find(
        (candidate) =>
          candidate.kind === 'exit' &&
          candidate.source.kind === 'occurrence' &&
          candidate.source.occurrenceId === chaos,
      ),
    ).toMatchObject({
      normal: {
        kind: 'batch',
        rewardStore: { kind: 'authoredBaseStore', baseRewardStoreKey: 'RunProgress' },
        targets: [],
      },
      selection: { kind: 'unresolved' },
    });
    expect(decodeProjectDocument(JSON.parse(encodeProjectDocument(project)), catalog)).toEqual(
      project,
    );
  });

  it('rejects a Chaos map outside N’s declared target domain', () => {
    const opening = createOccurrenceId('natural-chaos-n-opening');
    const chaos = createOccurrenceId('natural-chaos-n-target');
    const additional = createAdditionalExitAddress(nBiome, opening, 'chaos');
    let project = applyProjectCommand(nProject(), catalog, {
      kind: 'CreateStart',
      biome: nBiome,
      occurrenceId: opening,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'AddChaos',
      additional,
      occurrenceId: chaos,
    });
    expect(() =>
      applyProjectCommand(project, catalog, {
        kind: 'ReplaceChaosMap',
        occurrence: createOccurrenceAddress(nBiome, chaos),
        gameName: 'Chaos_01',
      }),
    ).toThrow(/outside the N Chaos map domain/);
  });

  it('removes an incompatible Chaos gate when its G source becomes an Anomaly', () => {
    const intro = createOccurrenceId('natural-chaos-anomaly-intro');
    const target = createOccurrenceId('natural-chaos-anomaly-target');
    const chaos = createOccurrenceId('natural-chaos-anomaly-target-room');
    const source = { kind: 'occurrence' as const, occurrenceId: intro };
    let project = applyProjectCommand(gProject(), catalog, {
      kind: 'CreateStart',
      biome: gBiome,
      occurrenceId: intro,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(gBiome, source),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, source),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, source, 'exit1'),
      occurrenceId: target,
      gameName: 'G_Combat01',
    });
    const additional = createAdditionalExitAddress(gBiome, target, 'chaos');
    project = applyProjectCommand(project, catalog, {
      kind: 'AddChaos',
      additional,
      occurrenceId: chaos,
    });
    const targetSource = { kind: 'occurrence' as const, occurrenceId: target };
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(gBiome, targetSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(gBiome, targetSource, 'exit1'),
      occurrenceId: createOccurrenceId('natural-chaos-anomaly-return'),
      gameName: 'G_Combat02',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(gBiome, targetSource),
      value: { kind: 'additional', additionalExitKey: 'chaos' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SwitchTargetToAnomaly',
      target: createTargetAddress(gBiome, source, 'exit1'),
    });
    const anomalyOutgoing = biomeTopology(project, 'Underworld', 'G').decisions.find(
      (decision) =>
        decision.kind === 'exit' &&
        decision.source.kind === 'occurrence' &&
        decision.source.occurrenceId === target,
    );
    expect(anomalyOutgoing?.kind === 'exit' ? anomalyOutgoing.selection : undefined).toEqual({
      kind: 'derived',
    });
    const topology = biomeTopology(project, 'Underworld', 'G');
    expect(
      topology.occurrences.find((occurrence) => occurrence.occurrenceId === target),
    ).toMatchObject({
      gameName: 'B_Combat01',
      additionalExits: [],
    });
    expect(topology.occurrences.map((occurrence) => occurrence.occurrenceId)).not.toContain(chaos);
  });

  it('reanchors one preserved continuation between a normal target and Zagreus Contract', () => {
    const { project: initial, shop } = fSelectedMidshop();
    const source = { kind: 'occurrence' as const, occurrenceId: shop };
    const additional = createAdditionalExitAddress(fBiome, source.occurrenceId, 'zagreusContract');
    const contract = createOccurrenceId('detour-switch-selected-contract');
    const normalTarget = createOccurrenceId('detour-switch-normal-target');
    const returned = createOccurrenceId('detour-switch-return-target');
    let project = applyProjectCommand(initial, catalog, {
      kind: 'AddZagreusContract',
      additional,
      occurrenceId: contract,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, source),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, source, 'exit1'),
      occurrenceId: normalTarget,
      gameName: 'F_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'additional', additionalExitKey: 'zagreusContract' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(fBiome, {
        kind: 'occurrence',
        occurrenceId: contract,
      }),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, {
        kind: 'occurrence',
        occurrenceId: contract,
      }),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, { kind: 'occurrence', occurrenceId: contract }, 'exit1'),
      occurrenceId: returned,
      gameName: 'F_Combat02',
    });
    const contractOutgoing = biomeTopology(project, 'Underworld', 'F').decisions.find(
      (decision) =>
        decision.kind === 'exit' &&
        decision.source.kind === 'occurrence' &&
        decision.source.occurrenceId === contract,
    );
    const onNormal = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    expect(
      biomeTopology(onNormal, 'Underworld', 'F').decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === normalTarget,
      ),
    ).toEqual({
      ...contractOutgoing,
      source: { kind: 'occurrence', occurrenceId: normalTarget },
    });
    const restored = applyProjectCommand(onNormal, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, source),
      value: { kind: 'additional', additionalExitKey: 'zagreusContract' },
    });
    expect(
      biomeTopology(restored, 'Underworld', 'F').decisions.find(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === contract,
      ),
    ).toEqual(contractOutgoing);
    expect(
      biomeTopology(restored, 'Underworld', 'F').occurrences.some(
        (occurrence) => occurrence.occurrenceId === returned,
      ),
    ).toBe(true);
  });

  it('closes a dead host’s source-owned contract when its normal selection re-anchors to a peer', () => {
    const opening = createOccurrenceId('detour-reanchor-opening');
    const fork = createOccurrenceId('detour-reanchor-fork');
    const shop = createOccurrenceId('detour-reanchor-shop');
    const peer = createOccurrenceId('detour-reanchor-peer');
    const contract = createOccurrenceId('detour-reanchor-contract');
    const openingSource = { kind: 'occurrence' as const, occurrenceId: opening };
    let project = applyProjectCommand(fProject(), catalog, {
      kind: 'CreateStart',
      biome: fBiome,
      occurrenceId: opening,
      gameName: 'F_Opening01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(fBiome, openingSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, openingSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, openingSource, 'exit1'),
      occurrenceId: fork,
      gameName: 'F_Combat02',
    });
    const forkSource = { kind: 'occurrence' as const, occurrenceId: fork };
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(fBiome, forkSource),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(fBiome, forkSource),
      storeKey: 'RunProgress',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, forkSource, 'exit1'),
      occurrenceId: shop,
      gameName: 'F_Shop01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(fBiome, forkSource, 'exit2'),
      occurrenceId: peer,
      gameName: 'F_Combat01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, forkSource),
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'AddZagreusContract',
      additional: createAdditionalExitAddress(fBiome, shop, 'zagreusContract'),
      occurrenceId: contract,
    });

    const reanchored = applyProjectCommand(project, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, forkSource),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    expect(
      biomeTopology(reanchored, 'Underworld', 'F').occurrences.find(
        (occurrence) => occurrence.occurrenceId === shop,
      )?.additionalExits,
    ).toEqual([]);
    expect(
      biomeTopology(reanchored, 'Underworld', 'F').occurrences.some(
        (occurrence) => occurrence.occurrenceId === contract,
      ),
    ).toBe(false);
    const restored = applyProjectCommand(reanchored, catalog, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, forkSource),
      value: { kind: 'normal', exitKey: 'exit1' },
    });
    const restoredTopology = biomeTopology(restored, 'Underworld', 'F');
    expect(
      restoredTopology.decisions.some(
        (decision) =>
          decision.kind === 'exit' &&
          decision.source.kind === 'occurrence' &&
          decision.source.occurrenceId === shop,
      ),
    ).toBe(true);
    expect(
      restoredTopology.occurrences.find((occurrence) => occurrence.occurrenceId === shop)
        ?.additionalExits,
    ).toEqual([]);
  });
});
