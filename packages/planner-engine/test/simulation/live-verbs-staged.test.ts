import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  roomActionKey,
  semanticAddressKey,
  type AcquisitionRoleAddress,
  type FountainRarityOutcomeAddress,
  type LevelResolutionAddress,
  type NemesisRandomEventAddress,
  type OccurrenceAddress,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionAddress,
  type TraitOfferAddress,
} from '@run-planner/engine/authored-project';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  createPreparedProjectCandidateSession,
  findingsAddedSince,
  levelResolutionCandidateForProjectEvaluationAssembly,
  nemesisRandomEventCandidateSupportForProjectEvaluationAssembly,
  rerollSurfaceForProjectEvaluationAssembly,
  settleProjectEdits,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { checkpointRegistry } from '@run-planner/test-fixtures/checkpoints/registry';
import { loadUnderworldFGCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  liveRoomForProjectEvaluationAssembly,
  liveVerbsAtPositionForProjectEvaluationAssembly,
  type LiveStagedChoice,
  type LiveStagedPicker,
  type LiveVerb,
} from '../../src/simulation/evaluation/live-room';
import { roomOrder, throughBiome } from '../support/live-room';
import { evaluate, settleEdit } from '../support/live-verbs';
import { supportedRerollRewards, withArcana } from '../support/rerolls';

interface Found {
  readonly before: ProjectEvaluationAssembly;
  readonly room: OccurrenceAddress;
  readonly verb: LiveVerb;
  readonly choice: LiveStagedChoice;
}

/** A plan's room taken back to its entry, and the frontier verb its picker stages. */
function stagedVerb(id: string, picker: LiveStagedPicker, verbKind: LiveVerb['verb']): Found {
  const project = checkpointRegistry.find(({ entry }) => entry.id === id)!.load();
  for (const biome of project.route.biomes)
    for (const occurrence of biome.topology?.occurrences ?? []) {
      const room = createOccurrenceAddress(
        createBiomeAddress(project.route.routeKey, biome.biomeKey),
        occurrence.occurrenceId,
      );
      const reset =
        occurrence.roomActions.order.length === 0
          ? project
          : applyProjectCommand(project, catalog, {
              kind: 'ResetRoomActionsAfter',
              occurrence: room,
              afterActionKey: null,
            });
      const before = evaluate(reset);
      const live = liveRoomForProjectEvaluationAssembly(catalog, before, room);
      if (live === undefined) continue;
      const verb = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
        kind: 'gap',
        occurrence: room,
        index: live.frontier,
      })
        ?.items.flatMap((item) => item.verbs)
        .find(
          (candidate) =>
            candidate.verb === verbKind &&
            candidate.choice?.timing === 'staged' &&
            candidate.choice.picker === picker,
        );
      if (verb !== undefined)
        return { before, room, verb, choice: verb.choice as LiveStagedChoice };
    }
  throw new Error(`no staged ${picker} on ${verbKind} in ${id}`);
}

/**
 * The staged edit's contract: the stage is the edit's own prefix, taking the
 * verb with the picker's value is the two edits in one, and discarding the
 * stage leaves the plan as it was.
 */
function witness(
  found: Found,
  options: (staged: ProjectEvaluationAssembly) => unknown,
  value: (staged: ProjectEvaluationAssembly) => ProjectCommand,
) {
  const { before, verb, choice } = found;
  const original = JSON.stringify(before.project);
  const staged = settleEdit(before, verb.commands!).assembly;
  // The popup's options, read at the owner on the stage, as on a placed row.
  expect(options(staged)).toBeDefined();
  // What the stage adds is what the popup shows beside its value; it never blocks Save.
  const added = findingsAddedSince(before.evaluation.findings, staged.evaluation.findings);
  expect(Array.isArray(added)).toBe(true);
  const pick = value(staged);
  const saved = settleProjectEdits({
    catalog,
    before,
    commands: [...verb.commands!, pick],
    evaluate,
  });
  expect(saved.kind).toBe('settled');
  const twoEdits = settleEdit(settleEdit(before, verb.commands!).assembly, [pick]);
  expect(saved.kind === 'settled' && saved.assembly.project).toEqual(twoEdits.assembly.project);
  // The stage is what Save settles first.
  expect(settleEdit(before, verb.commands!).assembly.project).toEqual(staged.project);
  // Cancel: the published plan never changed.
  expect(JSON.stringify(before.project)).toBe(original);
  expect(semanticAddressKey(choice.owner)).toBeDefined();
}

/**
 * A trait offer's command as the dialog saves it: its giver's starting outcome
 * where the offer opens fresh, else another pick of the screen it holds.
 */
function traitOfferPick(
  staged: ProjectEvaluationAssembly,
  owner: TraitOfferAddress,
): ProjectCommand {
  const session = createPreparedProjectCandidateSession(catalog, staged);
  for (const giver of catalog.traitGivers.values) {
    let outcome;
    try {
      outcome = session.traitOfferStartingOutcome(owner, giver.key);
    } catch {
      continue;
    }
    if (outcome === undefined) continue;
    const command: ProjectCommand =
      owner.owner.kind === 'gorgonPhase' && outcome.kind === 'traits'
        ? {
            kind: 'ReplaceGorgonAthenaOffer',
            trait: owner,
            value: {
              traitKeys: outcome.options.map((option) => option.traitKey) as unknown as readonly [
                string,
                string,
                string,
              ],
              selectedOptionKey: outcome.selectedOptionKey ?? 'option1',
            },
          }
        : { kind: 'ReplaceTraitOffer', trait: owner, value: outcome };
    try {
      applyProjectCommand(staged.project, catalog, command);
      return command;
    } catch {
      continue;
    }
  }
  // A story screen holds its own fixed offer: another pick of it.
  if (owner.owner.kind === 'encounterPhase') {
    const phase = owner.owner;
    const held = staged.project.route.biomes
      .find((biome) => biome.biomeKey === phase.biomeKey)
      ?.topology?.occurrences.find(
        (occurrence) =>
          phase.owner.kind === 'occurrence' && occurrence.occurrenceId === phase.owner.occurrenceId,
      )?.encounters.traitOffersByPhase?.[phase.phaseKey];
    const story = held === undefined ? undefined : Object.values(held)[0];
    if (story?.kind === 'traits')
      return { kind: 'ReplaceTraitSelection', trait: owner, selectedOptionKey: 'option2' };
  }
  throw new Error('no trait offer pick');
}

describe('staged results, read where the verb’s own edit leaves them', () => {
  it.each([
    ['surface-n-entry-frontier', 'pickUp'],
    ['underworld-fg', 'talkTo'],
    ['underworld-gorgon-athena', 'talkTo'],
  ] as const)('stages a trait offer: %s %s', (id, verbKind) => {
    const found = stagedVerb(id, 'traitOffer', verbKind);
    const owner = found.choice.owner as TraitOfferAddress;
    witness(
      found,
      (staged) => traitOfferPick(staged, owner),
      (staged) => traitOfferPick(staged, owner),
    );
  });

  it('stages an Anvil of Fates result and a Path of Stars screen', () => {
    const anvil = stagedVerb('surface-anvil', 'anvilResult', 'buy');
    const anvilOwner = anvil.choice.owner as AcquisitionRoleAddress;
    witness(
      anvil,
      (staged) =>
        acquisitionConversionCandidateForProjectEvaluationAssembly(staged, anvilOwner)?.anvil,
      () => ({ kind: 'ReplaceAnvilResult', acquisition: anvilOwner, value: null }),
    );
    const path = stagedVerb('surface-ordinary-hex-path', 'hexActivation', 'pickUp');
    const pathOwner = path.choice.owner as AcquisitionRoleAddress;
    witness(
      path,
      (staged) =>
        acquisitionConversionCandidateForProjectEvaluationAssembly(staged, pathOwner)
          ?.hexActivation,
      () => ({
        kind: 'ReplaceHexActivation',
        acquisition: pathOwner,
        value: { selectedNodeKeys: [] },
      }),
    );
  });

  it('stages a Pom’s level resolution', () => {
    const found = stagedVerb('dream-h-artificer-echo', 'levelResolution', 'pickUp');
    const owner = found.choice.owner as LevelResolutionAddress;
    const target = (staged: ProjectEvaluationAssembly) =>
      levelResolutionCandidateForProjectEvaluationAssembly(staged, owner)?.surface
        .eligibleTargetTraitKeys[0];
    witness(found, target, (staged) => ({
      kind: 'ReplaceLevelResolution',
      levelResolution: owner,
      value: { kind: 'random', targetTraitKey: target(staged)! },
    }));
  });

  it('stages the fountain’s rarity target as a choice list', () => {
    const found = stagedVerb('underworld-fg', 'fountainRarity', 'use');
    const owner = found.choice.owner as FountainRarityOutcomeAddress;
    witness(
      found,
      (staged) => {
        const result = createPreparedProjectCandidateSession(catalog, staged).evaluate({
          kind: 'fountainRarityOutcome',
          outcome: owner,
          targetTraitKey: null,
        });
        return result.kind === 'fountainRarityOutcome' ? result : undefined;
      },
      () => ({ kind: 'ReplaceFountainRarityTarget', outcome: owner, targetTraitKey: null }),
    );
  });

  it('stages a Nemesis event’s family and response', () => {
    const found = stagedVerb('nemesis-f-trait-trade', 'nemesisEvent', 'talkTo');
    const owner = found.choice.owner as NemesisRandomEventAddress;
    witness(
      found,
      (staged) => nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(staged, owner),
      () => ({ kind: 'SelectNemesisRandomEventFamily', event: owner, family: 'freeItem' }),
    );
  });

  it('stages a door press, then reads its result on the staged press', () => {
    const doorRoom = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('golden-f-b2-e1'),
    );
    const before = evaluate(
      withArcana(throughBiome(loadUnderworldFGCheckpoint(), 'F'), ['DoorReroll']),
    );
    const live = liveRoomForProjectEvaluationAssembly(catalog, before, doorRoom)!;
    const press = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
      kind: 'gap',
      occurrence: doorRoom,
      index: roomOrder(before.project, doorRoom).length,
    })!
      .items.flatMap((item) => item.verbs)
      .find((verb) => verb.choice?.picker === 'rerollPress')!;
    expect(live.frontier).toBeGreaterThanOrEqual(0);
    if (press.choice?.picker !== 'rerollPress') throw new Error('expected a press');
    const result = press.choice.result!;
    expect(result).toMatchObject({ picker: 'rerollResult', timing: 'staged' });
    const target = rerollSurfaceForProjectEvaluationAssembly(
      before,
      press.choice.surface,
    )!.targets.find((candidate) => candidate.unavailable === undefined)!.target;
    if (target.kind === 'hubSlot') throw new Error('a door press');
    const insert: ProjectCommand = {
      kind: 'InsertReroll',
      occurrence: doorRoom,
      target,
      index: roomOrder(before.project, doorRoom).length,
    };
    const owner = result.owner as RoomActionAddress;
    const rewards = (staged: ProjectEvaluationAssembly) =>
      supportedRerollRewards(staged.project, owner, ['Boon', 'RoomMoneyDrop', 'MaxHealthDrop']);
    witness(
      { before, room: doorRoom, verb: { ...press, commands: [insert] }, choice: result },
      (staged) => rewards(staged)[0],
      (staged) => ({ kind: 'ReplaceRerollReward', action: owner, reward: rewards(staged)[0]! }),
    );
  });
});

describe('replacing a staged result in place', () => {
  it('redraws a standing press’s result, resetting the rerolled reward it replaced', () => {
    const doorRoom = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'F'),
      createOccurrenceId('golden-f-b2-e1'),
    );
    let project: ProjectDocument = withArcana(throughBiome(loadUnderworldFGCheckpoint(), 'F'), [
      'DoorReroll',
    ]);
    const before0 = evaluate(project);
    const surface = { kind: 'doors' as const, occurrence: doorRoom };
    const target = rerollSurfaceForProjectEvaluationAssembly(before0, surface)!.targets.find(
      (candidate) => candidate.unavailable === undefined && candidate.target.kind === 'door',
    )!.target;
    if (target.kind === 'hubSlot') throw new Error('a door press');
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertReroll',
      occurrence: doorRoom,
      target,
      index: roomOrder(project, doorRoom).length,
    });
    const pressRow = roomOrder(project, doorRoom).at(-1)!;
    const pressAction = createRoomActionAddress(
      createBiomeAddress(doorRoom.routeKey, doorRoom.biomeKey),
      doorRoom.occurrenceId,
      roomActionKey(pressRow),
    );
    const [first, second] = supportedRerollRewards(project, pressAction, [
      'Boon',
      'RoomMoneyDrop',
      'MaxHealthDrop',
    ]);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRerollReward',
      action: pressAction,
      reward: first!,
    });
    const before = evaluate(project);
    // The press row offers its own result staged on the plan as it stands.
    const standing = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
      kind: 'row',
      action: pressAction,
    })!
      .items.flatMap((item) => item.verbs)
      .find((verb) => verb.standing === true)!;
    expect(standing.commands).toEqual([]);
    expect(standing.choice).toMatchObject({ picker: 'rerollResult', timing: 'staged' });
    expect(semanticAddressKey((standing.choice as LiveStagedChoice).owner)).toBe(
      semanticAddressKey(pressAction),
    );
    const order = roomOrder(before.project, doorRoom);
    const redrawn = settleEdit(before, [
      { kind: 'ReplaceRerollReward', action: pressAction, reward: second! },
    ]);
    expect(roomOrder(redrawn.assembly.project, doorRoom)).toEqual(order);
    // The rerolled door now offers the new draw; outcomes authored on the old one reset with it
    // (rerolls.test.ts owns that matrix).
    const current = rerollSurfaceForProjectEvaluationAssembly(
      redrawn.assembly,
      surface,
    )!.targets.find(
      (candidate) => JSON.stringify(candidate.target) === JSON.stringify(target),
    )?.current;
    expect(current).toEqual(second);
  });

  it('changes a Nemesis event’s family, its result’s pickup going with the old result', () => {
    const found = stagedVerb('nemesis-f-trait-trade', 'nemesisEvent', 'talkTo');
    const owner = found.choice.owner as NemesisRandomEventAddress;
    // Placed, the contact's row offers its event staged on the plan as it stands.
    const placed = settleEdit(found.before, found.verb.commands!).assembly;
    const contact = found.verb.reference!;
    const row = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, placed, {
      kind: 'row',
      action: createRoomActionAddress(
        createBiomeAddress(found.room.routeKey, found.room.biomeKey),
        found.room.occurrenceId,
        roomActionKey(contact),
      ),
    })!
      .items.flatMap((item) => item.verbs)
      .find((verb) => verb.standing === true)!;
    expect(row.choice).toMatchObject({ picker: 'nemesisEvent', timing: 'staged' });
    const resultRows = (assembly: ProjectEvaluationAssembly) =>
      roomOrder(assembly.project, found.room).filter(
        (reference) =>
          reference.kind === 'interactAcquisitionEntry' &&
          reference.siteKey.startsWith('nemesisGenerated:'),
      );
    // With her result picked up, another family is another source: its pickup goes, silently.
    const live = liveRoomForProjectEvaluationAssembly(catalog, placed, found.room)!;
    const result = live.gaps[live.frontier]!.items.find(
      (item) =>
        item.kind === 'pickup' &&
        item.reference.kind === 'interactAcquisitionEntry' &&
        item.reference.siteKey.startsWith('nemesisGenerated:'),
    );
    const taken =
      result === undefined
        ? placed
        : settleEdit(
            placed,
            result.verbs.find((verb) => verb.commands !== undefined)?.commands ?? [],
          ).assembly;
    expect(resultRows(taken)).toHaveLength(1);
    const changed = settleEdit(taken, [
      { kind: 'SelectNemesisRandomEventFamily', event: owner, family: 'freeItem' },
    ]);
    expect(resultRows(changed.assembly)).toEqual([]);
    expect(changed.removedStaleActions).toBeUndefined();
  });
});
