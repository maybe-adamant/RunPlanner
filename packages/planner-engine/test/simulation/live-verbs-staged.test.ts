import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  projectCommandAuthoringAddresses,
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
  type SemanticAddress,
  type TraitOfferAddress,
} from '@run-planner/engine/authored-project';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  settleProjectEdit,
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

/** The verb's own edit committed command by command, then the plan evaluated afresh. */
function committedAfresh(before: ProjectEvaluationAssembly, commands: readonly ProjectCommand[]) {
  let assembly = before;
  for (const command of commands)
    assembly = settleProjectEdit({ catalog, before: assembly, command, evaluate }).assembly;
  return evaluate(assembly.project);
}

/** Whether a pick's command edits the owner the staged choice names. */
function pickEditsOwner(pick: ProjectCommand, project: ProjectDocument, owner: SemanticAddress) {
  return projectCommandAuthoringAddresses(pick, project)
    .map(semanticAddressKey)
    .includes(semanticAddressKey(owner));
}

/**
 * The staged edit's contract: its pick edits the named owner; the options the
 * picker reads on the stage are the ones it reads on the row once the verb's
 * edit is committed on its own; and taking the verb with the pick settles,
 * as the two edits do one after the other.
 */
function witness(
  found: Found,
  options: (assembly: ProjectEvaluationAssembly) => unknown,
  value: (staged: ProjectEvaluationAssembly) => ProjectCommand,
) {
  const { before, verb, choice } = found;
  const staged = settleEdit(before, verb.commands!).assembly;
  const pick = value(staged);
  expect(pickEditsOwner(pick, staged.project, choice.owner)).toBe(true);
  const read = options(staged);
  expect(read).not.toBeUndefined();
  expect(JSON.stringify(read)).toBe(
    JSON.stringify(options(committedAfresh(before, verb.commands!))),
  );
  const saved = settleProjectEdits({
    catalog,
    before,
    commands: [...verb.commands!, pick],
    evaluate,
  });
  if (saved.kind !== 'settled') throw new Error('Save was refused');
  const twoEdits = settleEdit(settleEdit(before, verb.commands!).assembly, [pick]);
  expect(saved.assembly.project).toEqual(twoEdits.assembly.project);
  return { staged, saved: saved.assembly, pick };
}

/** A command of the picker's kind, for checking which owner it edits. */
function probePick(choice: LiveStagedChoice): ProjectCommand {
  const owner = choice.owner as never;
  switch (choice.picker) {
    case 'traitOffer':
      return (owner as TraitOfferAddress).owner.kind === 'gorgonPhase'
        ? {
            kind: 'ReplaceGorgonAthenaOffer',
            trait: owner,
            value: { traitKeys: ['a', 'b', 'c'], selectedOptionKey: 'option1' },
          }
        : { kind: 'ReplaceTraitSelection', trait: owner, selectedOptionKey: 'option1' };
    case 'levelResolution':
      return {
        kind: 'ReplaceLevelResolution',
        levelResolution: owner,
        value: { kind: 'random', targetTraitKey: 'x' },
      };
    case 'anvilResult':
      return { kind: 'ReplaceAnvilResult', acquisition: owner, value: null };
    case 'hexActivation':
      return { kind: 'ReplaceHexActivation', acquisition: owner, value: { selectedNodeKeys: [] } };
    case 'fountainRarity':
      return { kind: 'ReplaceFountainRarityTarget', outcome: owner, targetTraitKey: null };
    case 'rerollResult':
      return {
        kind: 'ReplaceRerollReward',
        action: owner,
        reward: { rewardType: 'RoomMoneyDrop' },
      };
    case 'nemesisEvent':
      return { kind: 'SelectNemesisRandomEventFamily', event: owner, family: 'freeItem' };
  }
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
    const anvilOptions = (assembly: ProjectEvaluationAssembly) => {
      const capability = acquisitionConversionCandidateForProjectEvaluationAssembly(
        assembly,
        anvilOwner,
      )?.anvil;
      if (capability === undefined) return undefined;
      const removed = capability.removedTraitKeys[0] ?? null;
      const first = capability.addedTraitKeysFor(removed, [])[0]!;
      const second = capability.addedTraitKeysFor(removed, [first])[0]!;
      return { removed: capability.removedTraitKeys, result: [removed, first, second] as const };
    };
    const { saved: anvilSaved } = witness(anvil, anvilOptions, (staged) => {
      const [removedTraitKey, first, second] = anvilOptions(staged)!.result;
      return {
        kind: 'ReplaceAnvilResult',
        acquisition: anvilOwner,
        value: { kind: 'anvilOfFates', removedTraitKey, addedTraitKeys: [first, second] },
      };
    });
    expect(
      anvilSaved.evaluation.findings.filter(
        (finding) => semanticAddressKey(finding.origin) === semanticAddressKey(anvilOwner),
      ),
    ).toEqual([]);

    const path = stagedVerb('surface-ordinary-hex-path', 'hexActivation', 'pickUp');
    const pathOwner = path.choice.owner as AcquisitionRoleAddress;
    const pathOptions = (assembly: ProjectEvaluationAssembly) => {
      const capability = acquisitionConversionCandidateForProjectEvaluationAssembly(
        assembly,
        pathOwner,
      )?.hexActivation;
      return capability === undefined
        ? undefined
        : { invested: capability.investedNodeKeys, available: capability.availableNodeKeys([]) };
    };
    witness(path, pathOptions, (staged) => {
      const node = pathOptions(staged)!.available[0];
      expect(node).toBeDefined();
      return {
        kind: 'ReplaceHexActivation',
        acquisition: pathOwner,
        value: { selectedNodeKeys: [node!] },
      };
    });
  });

  it('stages Selene’s Gift as its Path of Stars screen where the aspect holds its Hex', () => {
    // The plan's aspect starts with its Hex, so the gift grants Path points; the room's
    // authored Hex offer is retained, never the staged picker.
    const gift = stagedVerb('surface-selene-hex-path', 'hexActivation', 'pickUp');
    const owner = gift.choice.owner as AcquisitionRoleAddress;
    expect(owner.kind).toBe('acquisitionRole');
    const options = (assembly: ProjectEvaluationAssembly) => {
      const capability = acquisitionConversionCandidateForProjectEvaluationAssembly(
        assembly,
        owner,
      )?.hexActivation;
      return capability === undefined
        ? undefined
        : { invested: capability.investedNodeKeys, available: capability.availableNodeKeys([]) };
    };
    witness(gift, options, (staged) => ({
      kind: 'ReplaceHexActivation',
      acquisition: owner,
      value: { selectedNodeKeys: options(staged)!.available.slice(0, 1) },
    }));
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
        return result.kind === 'fountainRarityOutcome' ? result.result : undefined;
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

  it('takes a Nemesis event with its answer, traded boon and reward as one edit', () => {
    const found = stagedVerb('nemesis-f-trait-trade', 'nemesisEvent', 'talkTo');
    const owner = found.choice.owner as NemesisRandomEventAddress;
    const family: ProjectCommand = {
      kind: 'SelectNemesisRandomEventFamily',
      event: owner,
      family: 'traitTrade',
    };
    // Her answer, boon and reward are read where the talk and her event leave them.
    const chosen = settleEdit(found.before, [...found.verb.commands!, family]).assembly;
    const support = nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(chosen, owner);
    expect(JSON.stringify(support)).toBe(
      JSON.stringify(
        nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
          committedAfresh(found.before, [...found.verb.commands!, family]),
          owner,
        ),
      ),
    );
    const traitKey = support?.assessment?.traitTradeTraitKeys[0];
    if (support === undefined || traitKey === undefined) throw new Error('no traded boon');
    const interaction: ProjectCommand = {
      kind: 'ReplaceNemesisRandomEventInteraction',
      event: owner,
      value: {
        kind: 'traitTrade',
        traitKey,
        response: support.traitTradeResponses[0]!,
        reward: { rewardType: support.traitTradeRewardType },
      },
    };
    const saved = settleEdit(found.before, [...found.verb.commands!, family, interaction]);
    const separately = settleEdit(
      settleEdit(settleEdit(found.before, found.verb.commands!).assembly, [family]).assembly,
      [interaction],
    );
    expect(saved.assembly.project).toEqual(separately.assembly.project);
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
    const { staged, saved } = witness(
      { before, room: doorRoom, verb: { ...press, commands: [insert] }, choice: result },
      rewards,
      (stage) => ({ kind: 'ReplaceRerollReward', action: owner, reward: rewards(stage)[0]! }),
    );
    // The stage adds the press's unset result, which the popup shows; Save still settles it.
    const missing = (assembly: ProjectEvaluationAssembly) =>
      findingsAddedSince(before.evaluation.findings, assembly.evaluation.findings).filter(
        (finding) =>
          finding.code === 'rerollResultMissing' &&
          semanticAddressKey(finding.origin) === semanticAddressKey(owner),
      );
    expect(missing(staged)).toHaveLength(1);
    expect(missing(saved)).toEqual([]);
  });
});

describe('staged owners', () => {
  it('names, for every staged verb of the witness plans, the owner its pick edits', () => {
    const ids = [
      'surface-n-entry-frontier',
      'underworld-fg',
      'underworld-gorgon-athena',
      'surface-anvil',
      'surface-ordinary-hex-path',
      'surface-selene-hex-path',
      'dream-h-artificer-echo',
      'nemesis-f-trait-trade',
    ];
    const seen = new Map<LiveStagedPicker, number>();
    for (const id of ids) {
      const project = checkpointRegistry.find(({ entry }) => entry.id === id)!.load();
      const assembly = evaluate(project);
      for (const biome of project.route.biomes)
        for (const occurrence of biome.topology?.occurrences ?? []) {
          const room = createOccurrenceAddress(
            createBiomeAddress(project.route.routeKey, biome.biomeKey),
            occurrence.occurrenceId,
          );
          const check = (
            at: ProjectEvaluationAssembly,
            position: Parameters<typeof liveVerbsAtPositionForProjectEvaluationAssembly>[2],
            label: string,
          ) => {
            const gap = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, at, position);
            for (const verb of gap?.items.flatMap((item) => item.verbs) ?? []) {
              const choice =
                verb.choice?.timing === 'staged'
                  ? verb.choice
                  : verb.choice?.picker === 'rerollPress'
                    ? verb.choice.result
                    : undefined;
              if (choice === undefined) continue;
              seen.set(choice.picker, (seen.get(choice.picker) ?? 0) + 1);
              expect(
                pickEditsOwner(probePick(choice), at.project, choice.owner),
                `${id} ${label} ${choice.picker}`,
              ).toBe(true);
            }
          };
          // Each placed row, at its own position.
          for (const reference of occurrence.roomActions.order)
            check(
              assembly,
              {
                kind: 'row',
                action: createRoomActionAddress(
                  createBiomeAddress(room.routeKey, room.biomeKey),
                  room.occurrenceId,
                  roomActionKey(reference),
                ),
              },
              roomActionKey(reference),
            );
          // The room taken back to its entry: every verb its frontier offers.
          if (occurrence.roomActions.order.length === 0) continue;
          const reset = evaluate(
            applyProjectCommand(project, catalog, {
              kind: 'ResetRoomActionsAfter',
              occurrence: room,
              afterActionKey: null,
            }),
          );
          const live = liveRoomForProjectEvaluationAssembly(catalog, reset, room);
          if (live !== undefined)
            check(reset, { kind: 'gap', occurrence: room, index: live.frontier }, 'frontier');
        }
    }
    // Every picker family the witness plans hold, the press's result through its target.
    expect([...seen.keys()]).toEqual(
      expect.arrayContaining([
        'anvilResult',
        'fountainRarity',
        'hexActivation',
        'levelResolution',
        'nemesisEvent',
        'traitOffer',
      ]),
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
