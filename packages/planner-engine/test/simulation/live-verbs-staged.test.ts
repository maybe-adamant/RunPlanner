import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createShopOfferAddress,
  createRouteStartKeepsakeSelectionAddress,
  projectCommandAuthoringAddresses,
  roomActionKey,
  semanticAddressKey,
  type AcquisitionRoleAddress,
  type FountainRarityOutcomeAddress,
  type KeepsakeSelectionAddress,
  type LevelResolutionAddress,
  type NemesisRandomEventAddress,
  type OccurrenceAddress,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionAddress,
  type RoomFeatureAddress,
  type StygianWellGenerationKey,
  type SemanticAddress,
  type ShopOfferAddress,
  type TraitOfferAddress,
  createTraitOfferAddress,
} from '@run-planner/engine/authored-project';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  settleProjectEdit,
  createPreparedProjectCandidateSession,
  findingsAddedSince,
  levelResolutionCandidateForProjectEvaluationAssembly,
  purgingPoolCandidateForProjectEvaluationAssembly,
  roomObjectInteractionsForProjectEvaluationAssembly,
  stygianWellCandidateForProjectEvaluationAssembly,
  unlockExitEncounterSupportForProjectEvaluationAssembly,
  nemesisRandomEventCandidateSupportForProjectEvaluationAssembly,
  rerollSurfaceForProjectEvaluationAssembly,
  settleProjectEdits,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { checkpointRegistry } from '@run-planner/test-fixtures/checkpoints/registry';
import {
  loadUnderworldFGCheckpoint,
  loadUnderworldFGHICheckpoint,
  loadUnderworldFStygianWellCheckpoint,
  loadUnderworldTwistScyllaCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  authorTestTraitsAndRequiredItems,
  purchaseTestHermesShrineOffer,
} from '@run-planner/test-fixtures/shared';
import { loadSurfaceNOProject } from '@run-planner/test-fixtures/surface';
import {
  createCompleteFGProject,
  createGoldenFGHIProject,
  createFMidshopUnresolvedBlindBoxBeforePomProject,
  fMidshopPomShopId,
  goldenFBiome,
  goldenFOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import {
  liveRoomForProjectEvaluationAssembly,
  liveVerbsAtPositionForProjectEvaluationAssembly,
  type LiveStagedChoice,
  type LiveStagedPicker,
  type LiveVerb,
} from '../../src/simulation/evaluation/live-room';
import { roomOrder, throughBiome } from '../support/live-room';
import { evaluate, settleEdit } from '../support/live-verbs';
import { supportedRerollRewards, withArcana, withJudgment } from '../support/rerolls';

interface Found {
  readonly before: ProjectEvaluationAssembly;
  readonly room: OccurrenceAddress;
  readonly verb: LiveVerb;
  readonly choice: LiveStagedChoice;
}

function checkpoint(id: string): ProjectDocument {
  return checkpointRegistry.find(({ entry }) => entry.id === id)!.load();
}

/** Golden F with its Reprieve fountain reached while the Phial is held. */
function phialReprieveProject(): ProjectDocument {
  const project = applyProjectCommand(createCompleteFGProject(), catalog, {
    kind: 'ReplaceOccurrenceRoom',
    occurrence: createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(5, 1)),
    gameName: 'F_Reprieve01',
  });
  return authorTestTraitsAndRequiredItems(
    applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'FountainRarityKeepsake',
    }),
  );
}

/** A plan's room taken back to its entry, and the frontier verb its picker stages. */
function stagedVerb(
  plan: string | ProjectDocument,
  picker: LiveStagedPicker,
  verbKind: LiveVerb['verb'],
): Found {
  const project = typeof plan === 'string' ? checkpoint(plan) : plan;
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
  throw new Error(`no staged ${picker} on ${verbKind}`);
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

/** The room a room feature belongs to. */
function featureRoom(feature: RoomFeatureAddress): OccurrenceAddress {
  return createOccurrenceAddress(
    createBiomeAddress(feature.routeKey, feature.biomeKey),
    feature.occurrenceId,
  );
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
    case 'stygianWellRoll':
      return {
        kind: 'ReplaceStygianWellRollOffer',
        action: owner,
        slotKey: 'healing',
        itemKey: 'x',
      };
    case 'purgingPoolRoll':
      return { kind: 'ReplacePurgingPoolRollSlot', action: owner, slotKey: 'left', traitKey: 'x' };
    case 'stygianWellTwist': {
      const twist = owner as RoomFeatureAddress & {
        readonly target: { readonly generationKey: StygianWellGenerationKey };
      };
      return {
        kind: 'ReplaceStygianWellTwistResult',
        occurrence: featureRoom(twist),
        generationKey: twist.target.generationKey,
        itemKey: null,
      };
    }
    case 'travelDealRefill':
      return (owner as SemanticAddress).kind === 'shopOffer'
        ? {
            kind: 'ReplaceShopOfferOption',
            offer: owner,
            value: { optionKey: 'x', offer: { rewardType: 'x' } },
          }
        : {
            kind: 'ReplaceHermesShrineTravelDealRefill',
            occurrence: featureRoom(owner as RoomFeatureAddress),
            value: { rewardType: 'x' },
          };
    case 'keepsake':
      return { kind: 'ReplacePostbossKeepsake', selection: owner, keepsakeKey: null };
    case 'unlockExitFight':
      return {
        kind: 'ReplaceLockedExitCustomization',
        occurrence: featureRoom(owner as RoomFeatureAddress),
        exitKey: 'exit2',
        decisionKey: 'generatedComposition',
        value: null,
      };
    case 'challengeSwitchOutcome':
      return {
        kind: 'ReplaceChallengeSwitchOutcome',
        occurrence: featureRoom(owner as RoomFeatureAddress),
        outcome: 'left',
        nectarDropped: false,
      };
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
    const found = stagedVerb(phialReprieveProject(), 'fountainRarity', 'use');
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

  it('takes a fountain the Phial wants no target from by its own edit', () => {
    const project = checkpoint('dream-mixed-handoff');
    const biome = project.route.biomes.find(({ biomeKey }) => biomeKey === 'Q')!;
    const occurrence = biome.topology!.occurrences.find(
      ({ occurrenceId }) => occurrenceId === 'dream-q-preboss:postboss',
    )!;
    expect(occurrence.gameName).toBe('Dream_PostBoss01');
    const room = createOccurrenceAddress(
      createBiomeAddress(project.route.routeKey, biome.biomeKey),
      occurrence.occurrenceId,
    );
    const before = evaluate(
      applyProjectCommand(project, catalog, {
        kind: 'ResetRoomActionsAfter',
        occurrence: room,
        afterActionKey: null,
      }),
    );
    const live = liveRoomForProjectEvaluationAssembly(catalog, before, room)!;
    const use = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
      kind: 'gap',
      occurrence: room,
      index: live.frontier,
    })!
      .items.flatMap((item) => item.verbs)
      .find((verb) => verb.verb === 'use' && verb.reference?.kind === 'useFountain')!;
    expect(use.choice).toBeUndefined();
    const taken = settleEdit(before, use.commands!).assembly;
    expect(findingsAddedSince(before.evaluation.findings, taken.evaluation.findings)).toEqual([]);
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
    const plans: readonly (readonly [string, ProjectDocument])[] = [
      ...ids.map((id) => [id, checkpoint(id)] as const),
      ['phial-reprieve', phialReprieveProject()],
    ];
    const seen = new Map<LiveStagedPicker, number>();
    for (const [id, project] of plans) {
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

describe('a row’s own result as a step of its verb', () => {
  /** The F Postboss with the screen-reroll card held, so its Well and Pool can reroll. */
  const postboss = createOccurrenceAddress(goldenFBiome, 'golden-f-preboss-shop:postboss' as never);
  const rerollingPostboss = () =>
    withJudgment(
      withArcana(loadUnderworldFStygianWellCheckpoint(), ['DoorReroll']),
      'F',
      'golden-f-preboss-shop:boss',
      ['ScreenReroll', 'StartingGold', 'HealthRegen', 'BonusDodge', 'TradeOff'],
    );
  /** The verb the room's frontier stages its result on, the room as the plan stands. */
  const atFrontier = (
    project: ProjectDocument,
    room: OccurrenceAddress,
    picker: LiveStagedPicker,
  ) => {
    const before = evaluate(project);
    const live = liveRoomForProjectEvaluationAssembly(catalog, before, room)!;
    const verb = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
      kind: 'gap',
      occurrence: room,
      index: live.frontier,
    })!
      .items.flatMap((item) => item.verbs)
      .find(
        (candidate) => candidate.choice?.timing === 'staged' && candidate.choice.picker === picker,
      );
    if (verb === undefined) throw new Error(`no staged ${picker}`);
    return { before, room, verb, choice: verb.choice as LiveStagedChoice };
  };

  it('stages a Well reroll’s restocked list with the drawn list as its default', () => {
    const found = atFrontier(rerollingPostboss(), postboss, 'stygianWellRoll');
    const owner = found.choice.owner as RoomActionAddress;
    expect(found.choice.defaulted).toBe(true);
    const rerollId = (found.verb.reference as { readonly rerollId: string }).rerollId;
    const roll = (staged: ProjectEvaluationAssembly) =>
      stygianWellCandidateForProjectEvaluationAssembly(staged, found.room)?.rolls[rerollId];
    // The staged reroll is stocked as it first settles: its default is a whole list.
    const staged = settleEdit(found.before, found.verb.commands!).assembly;
    expect(Object.keys(roll(staged)?.candidateItemKeysBySlot ?? {}).length).toBeGreaterThan(0);
    witness(found, roll, (at) => ({
      kind: 'ReplaceStygianWellRollOffer',
      action: owner,
      slotKey: 'healing',
      itemKey: roll(at)!.candidateItemKeysBySlot.healing![0]!,
    }));
  });

  it('stages a Fateful Twist’s item with the drawn item as its default', () => {
    // The F Postboss taken back to its first two rows, its Fateful Twist still unbought.
    const project = loadUnderworldTwistScyllaCheckpoint();
    const order = project.route.biomes
      .find(({ biomeKey }) => biomeKey === 'F')!
      .topology!.occurrences.find(({ occurrenceId }) => occurrenceId === postboss.occurrenceId)!
      .roomActions.order;
    const found = atFrontier(
      applyProjectCommand(project, catalog, {
        kind: 'ResetRoomActionsAfter',
        occurrence: postboss,
        afterActionKey: roomActionKey(order[1]!),
      }),
      postboss,
      'stygianWellTwist',
    );
    expect(found.choice.defaulted).toBe(true);
    const owner = found.choice.owner as RoomFeatureAddress & {
      readonly target: { readonly generationKey: StygianWellGenerationKey };
    };
    const twist = (staged: ProjectEvaluationAssembly) =>
      stygianWellCandidateForProjectEvaluationAssembly(staged, found.room)
        ?.twistCandidateItemKeysByGeneration[owner.target.generationKey];
    witness(found, twist, (at) => ({
      kind: 'ReplaceStygianWellTwistResult',
      occurrence: found.room,
      generationKey: owner.target.generationKey,
      itemKey: twist(at)!.at(-1)!,
    }));
  });

  it('stages a pressed switch’s outcome with its claim as the default', () => {
    const switchRoom = createOccurrenceAddress(goldenFBiome, 'golden-f-b5-e1' as never);
    const found = atFrontier(
      applyProjectCommand(createGoldenFGHIProject(), catalog, {
        kind: 'ReplaceChallengeSwitch',
        occurrence: switchRoom,
        variantKey: 'PerfectClearChallengeSwitch_Pom',
      }),
      switchRoom,
      'challengeSwitchOutcome',
    );
    expect(found.choice.defaulted).toBe(true);
    const outcome = (staged: ProjectEvaluationAssembly) =>
      roomObjectInteractionsForProjectEvaluationAssembly(staged, found.room)?.challengeSwitch
        ?.outcome;
    witness(found, outcome, (at) => outcome(at)!.choices.at(-1)!.command);
  });

  it('asks the item Travel Deal restocks at the purchase that restocks it', () => {
    // The F World Shop with nothing bought yet: the first purchase restocks its slot.
    const shop = createOccurrenceAddress(goldenFBiome, 'golden-f-preboss-shop' as never);
    const found = atFrontier(
      applyProjectCommand(
        throughBiome(loadUnderworldWorldShopTravelDealCheckpoint(), 'F'),
        catalog,
        { kind: 'ResetRoomActionsAfter', occurrence: shop, afterActionKey: null },
      ),
      shop,
      'travelDealRefill',
    );
    // A bought boon asks its own offer first, its restock after it (below).
    expect(found.verb.reference).toMatchObject({ offerKey: 'MajorNonBoon' });
    // Asked: the item the purchase stocks is no default.
    expect(found.choice.defaulted).toBeUndefined();
    expect(found.choice.owner.kind).toBe('shopOffer');
    const refill = (staged: ProjectEvaluationAssembly) =>
      roomObjectInteractionsForProjectEvaluationAssembly(staged, shop)?.worldShop?.travelDealRefill;
    const staged = settleEdit(found.before, found.verb.commands!).assembly;
    expect(refill(staged)?.rewardType).not.toBeNull();
    witness(found, refill, (at) => ({
      kind: 'ReplaceShopOfferOption',
      offer: found.choice.owner as ShopOfferAddress,
      value: {
        optionKey: refill(at)!.optionKey!,
        offer: { rewardType: refill(at)!.rewardType! },
      },
    }));
  });

  it('takes a first-bought boon with its offer, then the item Travel Deal restocks, as one edit', () => {
    const shop = createOccurrenceAddress(goldenFBiome, 'golden-f-preboss-shop' as never);
    const found = atFrontier(
      applyProjectCommand(
        throughBiome(loadUnderworldWorldShopTravelDealCheckpoint(), 'F'),
        catalog,
        { kind: 'ResetRoomActionsAfter', occurrence: shop, afterActionKey: null },
      ),
      shop,
      'traitOffer',
    );
    expect(found.verb.reference).toMatchObject({ offerKey: 'Boon' });
    const restock = found.choice.then!;
    expect(restock).toMatchObject({ picker: 'travelDealRefill', timing: 'staged' });
    expect(restock.defaulted).toBeUndefined();
    // The offer picked where the purchase leaves it, the restock read where both leave it.
    const offered = settleEdit(found.before, found.verb.commands!).assembly;
    const offer = traitOfferPick(offered, found.choice.owner as TraitOfferAddress);
    const picked = settleEdit(offered, [offer]).assembly;
    const refill = roomObjectInteractionsForProjectEvaluationAssembly(picked, shop)?.worldShop
      ?.travelDealRefill;
    expect(refill?.rewardType).not.toBeNull();
    const restocked: ProjectCommand = {
      kind: 'ReplaceShopOfferOption',
      offer: restock.owner as ShopOfferAddress,
      value: { optionKey: refill!.optionKey!, offer: { rewardType: refill!.rewardType! } },
    };
    expect(pickEditsOwner(restocked, picked.project, restock.owner)).toBe(true);
    const commands = [...found.verb.commands!, offer, restocked];
    const saved = settleProjectEdits({ catalog, before: found.before, commands, evaluate });
    if (saved.kind !== 'settled') throw new Error('Save was refused');
    expect(saved.assembly.project).toEqual(settleEdit(picked, [restocked]).assembly.project);
    // Reopened, the standing purchase is at the item it restocked, now its default.
    const row = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, saved.assembly, {
      kind: 'row',
      action: createRoomActionAddress(
        goldenFBiome,
        shop.occurrenceId,
        roomActionKey(found.verb.reference!),
      ),
    })!.items.flatMap((item) => item.verbs);
    expect(row.find((verb) => verb.standing === true)!.choice).toEqual({
      picker: 'travelDealRefill',
      timing: 'staged',
      owner: restock.owner,
      defaulted: true,
    });
  });

  it('asks the item Travel Deal restocks after a first-bought Mystery Box’s god and boon offer', () => {
    const shop = createOccurrenceAddress(goldenFBiome, 'golden-f-preboss-shop' as never);
    let project = applyProjectCommand(
      throughBiome(loadUnderworldWorldShopTravelDealCheckpoint(), 'F'),
      catalog,
      { kind: 'ResetRoomActionsAfter', occurrence: shop, afterActionKey: null },
    );
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShopOfferOption',
      offer: createShopOfferAddress(goldenFBiome, shop.occurrenceId, 'Boon'),
      value: { optionKey: 'BlindBoxLoot', offer: { rewardType: 'BlindBoxLoot' } },
    });
    const before = evaluate(project);
    const live = liveRoomForProjectEvaluationAssembly(catalog, before, shop)!;
    const box = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
      kind: 'gap',
      occurrence: shop,
      index: live.frontier,
    })!
      .items.flatMap((item) => item.verbs)
      .find(
        (verb) =>
          verb.reference?.kind === 'interactShopOffer' && verb.reference.offerKey === 'Boon',
      )!;
    const choice = box.choice!;
    if (choice.picker !== 'mysterySource') throw new Error('no Mystery Box god step');
    expect(choice.values.length).toBeGreaterThan(0);
    for (const value of choice.values)
      expect(value.result).toMatchObject({
        picker: 'traitOffer',
        then: { picker: 'travelDealRefill', timing: 'staged' },
      });
  });

  it('reopens a first-bought item that opens nothing at the item Travel Deal restocked', () => {
    const shop = createOccurrenceAddress(goldenFBiome, 'golden-f-preboss-shop' as never);
    const found = atFrontier(
      applyProjectCommand(
        throughBiome(loadUnderworldWorldShopTravelDealCheckpoint(), 'F'),
        catalog,
        { kind: 'ResetRoomActionsAfter', occurrence: shop, afterActionKey: null },
      ),
      shop,
      'travelDealRefill',
    );
    expect(found.choice.then).toBeUndefined();
    const staged = settleEdit(found.before, found.verb.commands!).assembly;
    const refill = roomObjectInteractionsForProjectEvaluationAssembly(staged, shop)?.worldShop
      ?.travelDealRefill;
    const bought = settleEdit(staged, [
      {
        kind: 'ReplaceShopOfferOption',
        offer: found.choice.owner as ShopOfferAddress,
        value: { optionKey: refill!.optionKey!, offer: { rewardType: refill!.rewardType! } },
      },
    ]).assembly;
    const standing = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, bought, {
      kind: 'row',
      action: createRoomActionAddress(
        goldenFBiome,
        shop.occurrenceId,
        roomActionKey(found.verb.reference!),
      ),
    })!
      .items.flatMap((item) => item.verbs)
      .find((verb) => verb.standing === true)!;
    expect(standing.choice).toEqual({
      picker: 'travelDealRefill',
      timing: 'staged',
      owner: found.choice.owner,
      defaulted: true,
    });
  });

  it('stages the keepsake a rack swaps in, keeping the held one by default', () => {
    // The F Postboss taken back to its first row, its rack not yet used.
    const project = loadUnderworldFGCheckpoint();
    const order = project.route.biomes
      .find(({ biomeKey }) => biomeKey === 'F')!
      .topology!.occurrences.find(({ occurrenceId }) => occurrenceId === postboss.occurrenceId)!
      .roomActions.order;
    const found = atFrontier(
      applyProjectCommand(project, catalog, {
        kind: 'ResetRoomActionsAfter',
        occurrence: postboss,
        afterActionKey: roomActionKey(order[0]!),
      }),
      postboss,
      'keepsake',
    );
    expect(found.choice.defaulted).toBe(true);
    const selection = found.choice.owner as Extract<
      KeepsakeSelectionAddress,
      { readonly owner: OccurrenceAddress }
    >;
    const keepsakes = (staged: ProjectEvaluationAssembly) => {
      const result = createPreparedProjectCandidateSession(catalog, staged).evaluate({
        kind: 'keepsakeSelection',
        selection,
      });
      return result.kind === 'keepsakeSelection' ? result.result : undefined;
    };
    witness(found, keepsakes, (at) => ({
      kind: 'ReplacePostbossKeepsake',
      selection,
      keepsakeKey:
        keepsakes(at)!.options.find(
          (option) => option.selectedPossible && option.equipResult === undefined,
        )?.key ?? null,
    }));
  });

  it('stages the fight a locked door’s press starts, drawn by default', () => {
    // An Oceanus room with its second door locked, its press not yet placed.
    const host = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'G'),
      'golden-g-b1-e1' as never,
    );
    const found = atFrontier(
      applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
        kind: 'ReplaceLockedExit',
        occurrence: host,
        exitKey: 'exit2',
        locked: true,
      }),
      host,
      'unlockExitFight',
    );
    expect(found.choice.defaulted).toBe(true);
    const press = createRoomActionAddress(
      createBiomeAddress('Underworld', 'G'),
      host.occurrenceId,
      roomActionKey(found.verb.reference!),
    );
    const fight = (staged: ProjectEvaluationAssembly) =>
      unlockExitEncounterSupportForProjectEvaluationAssembly(staged, press)?.waveCount;
    witness(found, fight, (at) => ({
      kind: 'ReplaceLockedExitCustomization',
      occurrence: host,
      exitKey: 'exit2',
      decisionKey: 'generatedComposition',
      value: unlockExitEncounterSupportForProjectEvaluationAssembly(at, press)!.initialize()!,
    }));
  });

  it('stages a Pool reroll’s restocked list with the drawn list as its default', () => {
    const found = atFrontier(rerollingPostboss(), postboss, 'purgingPoolRoll');
    const owner = found.choice.owner as RoomActionAddress;
    expect(found.choice.defaulted).toBe(true);
    const rerollId = (found.verb.reference as { readonly rerollId: string }).rerollId;
    const roll = (staged: ProjectEvaluationAssembly) =>
      purgingPoolCandidateForProjectEvaluationAssembly(staged, found.room)?.rolls[rerollId];
    witness(found, roll, (at) => ({
      kind: 'ReplacePurgingPoolRollSlot',
      action: owner,
      slotKey: 'left',
      traitKey: roll(at)!.candidateTraitKeysBySlot.left![0]!,
    }));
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

describe('a Mystery Box', () => {
  /** A room taken back to its entry, and the frontier verb that opens its Mystery Box. */
  function mysteryVerb(project: ProjectDocument, room: OccurrenceAddress, reset = true) {
    const before = evaluate(
      reset
        ? applyProjectCommand(project, catalog, {
            kind: 'ResetRoomActionsAfter',
            occurrence: room,
            afterActionKey: null,
          })
        : project,
    );
    const live = liveRoomForProjectEvaluationAssembly(catalog, before, room)!;
    const verb = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
      kind: 'gap',
      occurrence: room,
      index: live.frontier,
    })
      ?.items.flatMap((item) => item.verbs)
      .find((candidate) => candidate.choice?.picker === 'mysterySource');
    if (verb?.choice?.picker !== 'mysterySource') throw new Error('no Mystery Box verb');
    return { before, verb, choice: verb.choice };
  }

  function pedestal() {
    const project = checkpointRegistry
      .find(({ entry }) => entry.id === 'underworld-f-trait-order-checks')!
      .load();
    const biome = project.route.biomes.find((candidate) => candidate.biomeKey === 'F')!;
    const occurrence = biome.topology!.occurrences.find(
      (candidate) => candidate.infernalContractPedestal?.optionKey === 'BlindBoxLoot',
    )!;
    return mysteryVerb(
      project,
      createOccurrenceAddress(
        createBiomeAddress(project.route.routeKey, 'F'),
        occurrence.occurrenceId,
      ),
    );
  }

  function shop() {
    return mysteryVerb(
      createFMidshopUnresolvedBlindBoxBeforePomProject(),
      createOccurrenceAddress(goldenFBiome, fMidshopPomShopId),
    );
  }

  /** A Hermes Shrine box bought and rushed, whose delivery names its item only once placed. */
  function rushedDelivery() {
    const room = createOccurrenceAddress(
      createBiomeAddress('Surface', 'N'),
      createOccurrenceId('surface-n-preboss:postboss'),
    );
    let project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: room,
      slotKey: 'secondRight',
      value: { rewardType: 'BlindBoxLoot' },
    });
    project = purchaseTestHermesShrineOffer(project, catalog, room, 'initial:secondRight', {
      delay: 2,
      rushed: true,
    });
    return mysteryVerb(project, room, false);
  }

  it.each([
    ['collecting the Contract pedestal’s box', pedestal],
    ['buying a World Shop box', shop],
    ['collecting a rushed Hermes Shrine box', rushedDelivery],
  ] as const)('%s: the god with the verb, then its boon offer, as one edit', (_label, load) => {
    const { before, verb, choice } = load();
    expect(verb.commands).toBeUndefined();
    const gods = catalog.rewards.payloadDomains.byKey.BoonSource;
    expect(choice.values.map((value) => value.offer.payload)).toEqual(
      (gods?.kind === 'oneOf' ? gods.values : []).map((source) => ({
        kind: 'BoonSource',
        source,
      })),
    );
    // Every god's commands are the verb's edit, then the source the pick edits.
    const [verbCommands] = choice.values.map((value) => value.commands.slice(0, -1));
    for (const value of choice.values) {
      expect(value.current).toBeUndefined();
      expect(value.commands.slice(0, -1)).toEqual(verbCommands);
      expect(value.commands.at(-1)).toEqual({
        kind: 'ReplaceAcquisitionEntryOffer',
        entry: choice.owner,
        value: value.offer,
      });
    }
    // Each verdict is the candidate the reward picker reads where the verb's edit leaves it.
    const taken = settleEdit(before, verbCommands!).assembly;
    expect(pickEditsOwner(choice.values[0]!.commands.at(-1)!, taken.project, choice.owner)).toBe(
      true,
    );
    const session = createPreparedProjectCandidateSession(catalog, taken);
    for (const value of choice.values) {
      const verdict = session.evaluate({
        kind: 'acquisitionEntryOffer',
        entry: choice.owner,
        value: value.offer,
      });
      expect(value.supported).toBe(
        verdict.kind === 'acquisitionEntryOffer' ? verdict.result.supported : undefined,
      );
    }
    // The chosen god's boon offer stages on the god's edit and saves as the separate edits.
    const god = choice.values.find((value) => value.supported === true)!;
    const owner = god.result.owner as TraitOfferAddress;
    expect(owner).toEqual(createTraitOfferAddress(choice.owner, 'hiddenSource'));
    const { saved } = witness(
      {
        before,
        room: choice.owner.site.owner as OccurrenceAddress,
        verb: { ...verb, commands: god.commands },
        choice: god.result,
      },
      (staged) => traitOfferPick(staged, owner),
      (staged) => traitOfferPick(staged, owner),
    );
    const source = god.offer.payload?.kind === 'BoonSource' ? god.offer.payload.source : '';
    const held = saved.project.route.biomes
      .find((biome) => biome.biomeKey === choice.owner.biomeKey)
      ?.topology?.occurrences.find(
        (occurrence) =>
          choice.owner.site.owner.kind === 'occurrence' &&
          occurrence.occurrenceId === choice.owner.site.owner.occurrenceId,
      )?.acquisitionSites?.[choice.owner.site.pointKey]?.pickupEntries?.[choice.owner.entryKey];
    expect(held?.offer).toEqual(god.offer);
    expect(held?.traitOffersByAcquisitionRole.hiddenSource).toMatchObject({
      giverKey: catalog.rewards.rewardTypes.byKey[source]?.label,
    });

    // The placed row offers its gods again, its own current, each replacing it in place.
    const row = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, saved, {
      kind: 'row',
      action: createRoomActionAddress(
        createBiomeAddress(choice.owner.routeKey, choice.owner.biomeKey),
        (choice.owner.site.owner as OccurrenceAddress).occurrenceId,
        roomActionKey(verb.reference!),
      ),
    })
      ?.items.flatMap((item) => item.verbs)
      .find((candidate) => candidate.choice?.picker === 'mysterySource');
    if (row?.choice?.picker !== 'mysterySource') throw new Error('no standing Mystery Box');
    expect(row.standing).toBe(true);
    const current = row.choice.values.filter((value) => value.current === true);
    expect(current.map((value) => value.offer)).toEqual([god.offer]);
    expect(current[0]!.commands).toEqual([]);
    const other = row.choice.values.find((value) => value.current === undefined)!;
    expect(other.commands).toEqual([
      { kind: 'ReplaceAcquisitionEntryOffer', entry: choice.owner, value: other.offer },
    ]);
    // Another god opens the same box: the row stays in place, nothing announced.
    const room = choice.owner.site.owner as OccurrenceAddress;
    const changed = settleEdit(saved, other.commands);
    expect(changed.removedStaleActions).toBeUndefined();
    expect(roomOrder(changed.assembly.project, room).map(roomActionKey)).toEqual(
      roomOrder(saved.project, room).map(roomActionKey),
    );
  });
});
