import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createRouteStartKeepsakeSelectionAddress,
  createTraitOfferAddress,
  roomActionKey,
  semanticAddressKey,
  type OccurrenceAddress,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  findingsAddedSince,
  settleProjectEdits,
  simulateProjectAssembly,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { checkpointRegistry } from '@run-planner/test-fixtures/checkpoints/registry';
import { loadSurfaceNCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { loadUnderworldFGHCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { nBiome, nOccurrenceId } from '@run-planner/test-fixtures/surface';
import { replaceTestPlacedItem, supportedTraitOffer } from '@run-planner/test-fixtures/shared';
import { artificerReplacementOffers } from '../../src/authored-project/acquisition/artificer';
import {
  liveRoomForProjectEvaluationAssembly,
  liveVerbsAtPositionForProjectEvaluationAssembly,
  type LiveVerb,
} from '../../src/simulation/evaluation/live-room';
import { withArcana, withJudgment } from '../support/rerolls';

const evaluate = (project: ProjectDocument) => simulateProjectAssembly(catalog, project);

/** Settles a verb's whole edit as the application's history does. */
function commit(before: ProjectEvaluationAssembly, commands: readonly ProjectCommand[]) {
  const settled = settleProjectEdits({ catalog, before, commands, evaluate });
  if (settled.kind !== 'settled') throw new Error('the edit was refused');
  return settled.assembly;
}

/** Removes a placed pickup row, so its pickup lies live again. */
function unplace(project: ProjectDocument, room: OccurrenceAddress, row: RoomActionReference) {
  return applyProjectCommand(project, catalog, {
    kind: 'RemoveRoomAction',
    action: createRoomActionAddress(
      createBiomeAddress(room.routeKey, room.biomeKey),
      room.occurrenceId,
      roomActionKey(row),
    ),
  });
}

function verbAt(
  assembly: ProjectEvaluationAssembly,
  room: OccurrenceAddress,
  index: number,
  row: RoomActionReference,
  verb: LiveVerb['verb'],
): LiveVerb {
  const found = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, assembly, {
    kind: 'gap',
    occurrence: room,
    index,
  })
    ?.items.filter(
      (item) => item.kind === 'pickup' && roomActionKey(item.reference) === roomActionKey(row),
    )
    .flatMap((item) => item.verbs)
    .find((candidate) => candidate.verb === verb);
  if (found === undefined) throw new Error(`no ${verb} at gap ${index}`);
  return found;
}

/** Sea Star from the pre-Hub's Poseidon boon. */
function withSeaStar(project: ProjectDocument): ProjectDocument {
  const boon = (id: ReturnType<typeof nOccurrenceId>): ProjectCommand => ({
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(nBiome, id),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
  });
  let current = replaceTestPlacedItem(project, boon(nOccurrenceId('prehub')));
  current = replaceTestPlacedItem(current, boon(nOccurrenceId('combat10')));
  const trait = createTraitOfferAddress(
    createIncomingRewardAddress(nBiome, nOccurrenceId('prehub')),
    'source',
  );
  const value = supportedTraitOffer(current, trait, 'Poseidon', 'DoubleRewardBoon');
  if (value === undefined) throw new Error('no supported Sea Star offer');
  return applyProjectCommand(current, catalog, { kind: 'ReplaceTraitOffer', trait, value });
}

describe('verbs at a position, settled with their results', () => {
  it('offers a plain pickup with and without Sea Star’s copy, each as its whole edit', () => {
    const room = createOccurrenceAddress(nBiome, nOccurrenceId('combat11-sideDoor1'));
    const pickup = {
      kind: 'interactIncomingReward',
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'self',
    } as const;
    const before = evaluate(unplace(withSeaStar(loadSurfaceNCheckpoint()), room, pickup));
    const frontier = liveRoomForProjectEvaluationAssembly(catalog, before, room)!.frontier;
    // The rebuilt live room keeps the copy a picker on the placed row.
    const rebuilt = liveRoomForProjectEvaluationAssembly(catalog, before, room)!
      .gaps[frontier]!.items.flatMap((item) => item.verbs)
      .find((verb) => verb.verb === 'pickUp' && verb.acquisition !== undefined);
    expect(rebuilt?.choice).toEqual({ picker: 'seaStar', timing: 'after' });

    const verb = verbAt(before, room, frontier, pickup, 'pickUp');
    expect(verb.commands).toBeUndefined();
    if (verb.choice?.picker !== 'seaStar' || verb.choice.timing !== 'before')
      throw new Error('expected Sea Star picks');
    const [plain, copied] = verb.choice.values;
    expect(plain!.procced).toBe(false);
    expect(plain!.commands.map((command) => command.kind)).toEqual(['InsertRoomAction']);
    expect(copied!.procced).toBe(true);
    expect(copied!.commands.slice(0, -1)).toEqual(plain!.commands);
    expect(copied!.commands.at(-1)).toEqual({
      kind: 'ReplaceSeaStarResult',
      acquisition: verb.acquisition,
      procced: true,
    });

    // The committed row supports the copy it was offered, and the copy lies live to be taken.
    const placed = commit(before, copied!.commands);
    expect(
      acquisitionConversionCandidateForProjectEvaluationAssembly(placed, verb.acquisition!)
        ?.seaStarAssessment?.supported,
    ).toBe(true);
    expect(placed.evaluation.findings.map((finding) => finding.code)).toEqual([
      'roomActionPlacementRequired',
    ]);
  });

  it('offers Sea Star’s copy on taking as is a pickup authored to be converted', () => {
    // The pickup is authored to be transformed: taken as is instead, Sea Star may copy it,
    // as the placed normal row is judged.
    const room = createOccurrenceAddress(nBiome, nOccurrenceId('combat11-sideDoor1'));
    const pickup = {
      kind: 'interactIncomingReward',
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'self',
    } as const;
    const converted = applyProjectCommand(
      unplace(withSeaStar(loadSurfaceNCheckpoint()), room, pickup),
      catalog,
      {
        kind: 'ReplaceAcquisitionDisposition',
        acquisition: createAcquisitionRoleAddress(
          createIncomingRewardAddress(nBiome, room.occurrenceId),
          'self',
        ),
        value: { kind: 'timePiece' },
      },
    );
    const before = evaluate(converted);
    const frontier = liveRoomForProjectEvaluationAssembly(catalog, before, room)!.frontier;
    const verb = verbAt(before, room, frontier, pickup, 'pickUp');
    if (verb.choice?.picker !== 'seaStar' || verb.choice.timing !== 'before')
      throw new Error('expected Sea Star picks');
    const copied = verb.choice.values.find((value) => value.procced)!;
    expect(copied.commands.map((command) => command.kind)).toEqual([
      'InsertRoomAction',
      'ReplaceAcquisitionDisposition',
      'ReplaceSeaStarResult',
    ]);
    const placed = commit(before, copied.commands);
    expect(
      acquisitionConversionCandidateForProjectEvaluationAssembly(placed, verb.acquisition!)
        ?.seaStarAssessment?.supported,
    ).toBe(true);
    expect(
      findingsAddedSince(before.evaluation.findings, placed.evaluation.findings).map(
        (finding) => finding.code,
      ),
    ).toEqual(['roomActionPlacementRequired']);
  });

  it('offers a transform into each reward the replacement may take, as its whole edit', () => {
    // Ashes in this Fields room's second optional slot, with Time Piece and the Artificer.
    const h = createBiomeAddress('Underworld', 'H');
    const fields = createOccurrenceAddress(h, createOccurrenceId('golden-h-combat02'));
    const keepsake = applyProjectCommand(loadUnderworldFGHCheckpoint(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    const project = applyProjectCommand(
      withJudgment(
        withJudgment(
          withArcana(keepsake, ['MetaToRunUpgrade']),
          'F',
          'golden-f-preboss-shop:boss',
          ['ChanneledCast', 'StartingGold', 'HealthRegen', 'BonusDodge', 'SprintShield'],
        ),
        'G',
        'golden-g-preboss-shop:boss',
        ['LowManaDamageBonus', 'CastCount', 'MagicCrit', 'CastBuff', 'BonusHealth'],
      ),
      catalog,
      {
        kind: 'ReplaceLocalReward',
        reward: createLocalRewardAddress(h, fields.occurrenceId, 'optionalRewards', 'optional2'),
        value: { rewardType: 'MetaCardPointsCommonDrop' },
      },
    );
    const ashes = {
      kind: 'interactLocalReward',
      groupKey: 'optionalRewards',
      slotKey: 'optional2',
    } as const;
    const before = evaluate(project);
    // Gap 2 lies between the two cages, inside the room's Timeline.
    const verb = verbAt(before, fields, 2, ashes, 'transform');
    expect(verb.commands).toBeUndefined();
    if (verb.choice?.picker !== 'artificerReplacement' || verb.choice.timing !== 'before')
      throw new Error('expected Artificer picks');
    const picks = verb.choice.values;
    expect(picks.map((pick) => pick.offer)).toEqual(artificerReplacementOffers(catalog));
    for (const pick of picks)
      expect(pick.commands.map((command) => command.kind)).toEqual([
        'InsertRoomAction',
        'ReplaceAcquisitionDisposition',
        'ReplaceAcquisitionEntryOffer',
      ]);

    // Each pick carries the replacement's own verdict, unsupported ones still shown.
    expect(picks.every((pick) => pick.supported !== undefined)).toBe(true);
    const roleKey = semanticAddressKey(verb.acquisition!);
    const added = (placed: ProjectEvaluationAssembly) =>
      findingsAddedSince(before.evaluation.findings, placed.evaluation.findings);

    // A supported pick commits clean: only the replacement's own pickup waits to be placed.
    const pick = picks.find((candidate) => candidate.offer.rewardType === 'MaxHealthDrop')!;
    expect(pick.supported).toBe(true);
    const placed = commit(before, pick.commands);
    expect(added(placed).map((finding) => finding.code)).toEqual(['roomActionPlacementRequired']);
    const capability = acquisitionConversionCandidateForProjectEvaluationAssembly(
      placed,
      verb.acquisition!,
    );
    expect(capability?.artificerAssessment?.supported).toBe(true);
    const replacement = capability?.artificerReplacementAddress;
    expect(replacement).toBeDefined();
    const entry = pick.commands.at(-1);
    expect(entry?.kind === 'ReplaceAcquisitionEntryOffer' && semanticAddressKey(entry.entry)).toBe(
      semanticAddressKey(replacement!),
    );
    // Its own options are the ones offered before the add.
    expect(capability?.artificerReplacementOptions?.map((option) => option.offer)).toEqual(
      picks.map((candidate) => candidate.offer),
    );

    // An excluded pick says why, and committing it raises the replacement's finding on the role.
    const excluded = picks.find((candidate) => candidate.offer.rewardType === 'MaxManaDrop')!;
    expect(excluded.supported).toBe(false);
    expect(excluded.exclusions).toEqual([
      { kind: 'entriesSpent', rewardType: 'MaxManaDrop', storeKey: 'RunProgress' },
    ]);
    const refused = added(commit(before, excluded.commands));
    expect(refused).toHaveLength(1);
    expect(refused[0]!.code).toBe('artificerReplacementUnavailable');
    expect(semanticAddressKey(refused[0]!.origin)).toBe(roleKey);
    expect(refused[0]!.evidence).toMatchObject({ replacement: excluded.offer });
  });

  it('publishes nothing at the frontier of a room the walk stopped in on another block', () => {
    // This P room's walk stops on a Steady Growth outcome its rows cannot answer: a reward
    // placed there may lie past the stop, where its row's conversions are never judged.
    const project = checkpointRegistry
      .find(({ entry }) => entry.id === 'surface-p-steady-growth-shrine-frontier')!
      .load();
    const room = createOccurrenceAddress(
      createBiomeAddress('Surface', 'P'),
      createOccurrenceId('59213773-32f1-4ccc-87a4-4eaf95e43b54'),
    );
    const before = evaluate(
      unplace(project, room, {
        kind: 'interactIncomingReward',
        producerPoint: 'roomRewardPickup',
        acquisitionRole: 'self',
      }),
    );
    const live = liveRoomForProjectEvaluationAssembly(catalog, before, room)!;
    expect(live.blocked).toEqual({ kind: 'stop' });
    expect(
      liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
        kind: 'gap',
        occurrence: room,
        index: live.frontier,
      }),
    ).toBeUndefined();

    // A stopped room with an earlier gap still offers that gap, which the walk passed.
    const stopped = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('golden-f-b5-e1'),
    );
    const held = evaluate(
      checkpointRegistry.find(({ entry }) => entry.id === 'nemesis-f-pom-sea-star')!.load(),
    );
    const stoppedLive = liveRoomForProjectEvaluationAssembly(catalog, held, stopped)!;
    expect(stoppedLive.blocked).toEqual({ kind: 'stop' });
    expect(stoppedLive.frontier).toBeGreaterThan(0);
    const at = (index: number) =>
      liveVerbsAtPositionForProjectEvaluationAssembly(catalog, held, {
        kind: 'gap',
        occurrence: stopped,
        index,
      });
    expect(at(stoppedLive.frontier)).toBeUndefined();
    expect(at(stoppedLive.frontier - 1)).toEqual(stoppedLive.gaps[stoppedLive.frontier - 1]);
  });

  it('publishes nothing past the walk’s frontier', () => {
    const room = createOccurrenceAddress(nBiome, nOccurrenceId('combat11-sideDoor1'));
    const before = evaluate(loadSurfaceNCheckpoint());
    const live = liveRoomForProjectEvaluationAssembly(catalog, before, room)!;
    expect(
      liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
        kind: 'gap',
        occurrence: room,
        index: live.frontier + 1,
      }),
    ).toBeUndefined();
  });
});
