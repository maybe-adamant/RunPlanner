import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createRoomActionAddress,
  createLevelResolutionAddress,
  encodeProjectDocument,
  parseProjectDocument,
  type ProjectDocument,
  createOccurrenceAddress,
  createOccurrenceId,
  roomActionKey,
  semanticAddressKey,
  type OccurrenceAddress,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  findingsAddedSince,
  levelResolutionCandidateForProjectEvaluationAssembly,
  simulateProjectAssembly,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import {
  replaceTestPlacedItem,
  retainTestAcquisitionDisposition,
} from '@run-planner/test-fixtures/shared';
import { checkpointRegistry } from '@run-planner/test-fixtures/checkpoints/registry';
import { loadSurfaceNCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { nBiome, nOccurrenceId } from '@run-planner/test-fixtures/surface';
import { artificerReplacementOffers } from '../../src/authored-project/acquisition/artificer';
import {
  liveRoomForProjectEvaluationAssembly,
  liveVerbsAtPositionForProjectEvaluationAssembly,
  type LiveVerb,
} from '../../src/simulation/evaluation/live-room';
import {
  commit,
  evaluate,
  fieldsArtificerProject,
  fieldsAshes,
  fieldsRoom,
  shipBones,
  shipBonesCopy,
  shipNectarDelivery,
  shipRoom,
  shipRoomArtificerProject,
  shipRoomReplacement,
  shipRoomSeaStarShrineProject,
  unplace,
  withSeaStar,
} from '../support/live-verbs';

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
    // The rebuilt live room reads the copy only where the position is asked.
    const rebuilt = liveRoomForProjectEvaluationAssembly(catalog, before, room)!
      .gaps[frontier]!.items.flatMap((item) => item.verbs)
      .find((verb) => verb.verb === 'collect' && verb.acquisition !== undefined);
    expect(rebuilt?.choice).toBeUndefined();
    expect(rebuilt?.commands?.map((command) => command.kind)).toEqual(['InsertRoomAction']);

    const verb = verbAt(before, room, frontier, pickup, 'collect');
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

  it('offers a Pom with and without Sea Star’s copy, each staging its level', () => {
    const room = createOccurrenceAddress(nBiome, nOccurrenceId('combat11-sideDoor1'));
    const pickup = {
      kind: 'interactIncomingReward',
      producerPoint: 'roomRewardPickup',
      acquisitionRole: 'self',
    } as const;
    const pom = replaceTestPlacedItem(withSeaStar(loadSurfaceNCheckpoint()), {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(nBiome, nOccurrenceId('combat11-sideDoor1')),
      value: { rewardType: 'StackUpgrade' },
    });
    const before = evaluate(unplace(pom, room, pickup));
    const frontier = liveRoomForProjectEvaluationAssembly(catalog, before, room)!.frontier;
    const verb = verbAt(before, room, frontier, pickup, 'collect');
    if (verb.choice?.picker !== 'seaStar' || verb.choice.timing !== 'before')
      throw new Error('expected Sea Star picks');
    const [plain, copied] = verb.choice.values;
    const owner = createLevelResolutionAddress(
      verb.acquisition!.owner,
      verb.acquisition!.acquisitionRole,
    );
    for (const pick of [plain!, copied!])
      expect(pick.result).toEqual({ picker: 'levelResolution', timing: 'staged', owner });
    expect(copied!.commands.at(-1)).toMatchObject({ kind: 'ReplaceSeaStarResult', procced: true });

    // The level is read where the copy's edit leaves it, and Save settles both as one edit.
    const staged = commit(before, copied!.commands);
    const target = levelResolutionCandidateForProjectEvaluationAssembly(staged, owner)?.surface
      .eligibleTargetTraitKeys[0];
    expect(target).toBeDefined();
    const saved = commit(before, [
      ...copied!.commands,
      {
        kind: 'ReplaceLevelResolution',
        levelResolution: owner,
        value: { kind: 'choice', offeredTraitKeys: [target!], selectedTraitKey: target! },
      },
    ]);
    expect(
      acquisitionConversionCandidateForProjectEvaluationAssembly(saved, verb.acquisition!)
        ?.seaStarAssessment?.supported,
    ).toBe(true);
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
    // Its Boost declares no Time Piece; a saved plan may still hold it.
    const converted = retainTestAcquisitionDisposition(
      unplace(withSeaStar(loadSurfaceNCheckpoint()), room, pickup),
      catalog,
      createAcquisitionRoleAddress(createIncomingRewardAddress(nBiome, room.occurrenceId), 'self'),
      'timePiece',
    );
    const before = evaluate(converted);
    const frontier = liveRoomForProjectEvaluationAssembly(catalog, before, room)!.frontier;
    const verb = verbAt(before, room, frontier, pickup, 'collect');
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
    const fields = fieldsRoom;
    const ashes = fieldsAshes;
    const project = fieldsArtificerProject();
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

  it('opens every row of a ship room holding Sea Star and a Shrine without offering what its pickup refuses', () => {
    const project = shipRoomSeaStarShrineProject();
    const assembly = evaluate(project);
    const order =
      project.route.biomes
        .find((biome) => biome.biomeKey === shipRoom.biomeKey)
        ?.topology?.occurrences.find((room) => room.occurrenceId === shipRoom.occurrenceId)
        ?.roomActions.order ?? [];
    const verbsByOwner = new Map<string, readonly LiveVerb['verb'][]>();
    for (const reference of order) {
      const verbs =
        liveVerbsAtPositionForProjectEvaluationAssembly(catalog, assembly, {
          kind: 'row',
          action: createRoomActionAddress(
            createBiomeAddress(shipRoom.routeKey, shipRoom.biomeKey),
            shipRoom.occurrenceId,
            roomActionKey(reference),
          ),
        })?.items.flatMap((item) => item.verbs) ?? [];
      for (const verb of verbs)
        if (verb.acquisition !== undefined)
          verbsByOwner.set(semanticAddressKey(verb.acquisition), [
            ...(verbsByOwner.get(semanticAddressKey(verb.acquisition)) ?? []),
            verb.verb,
          ]);
    }
    // The Artificer converts the Bones, its Sea Star copy and the free Shrine delivery alike.
    for (const acquisition of [shipBones, shipBonesCopy, shipNectarDelivery]) {
      expect(verbsByOwner.get(semanticAddressKey(acquisition))).toContain('transform');
      expect(
        acquisitionConversionCandidateForProjectEvaluationAssembly(assembly, acquisition)
          ?.artificerAssessment,
      ).toMatchObject({ supported: true, permitted: true });
    }
  });

  it.each([
    // The copy is made before the doors open, so its replacement holds them.
    ['its Sea Star copy of the wheel Bones', shipBonesCopy, ['roomActionPlacementRequired']],
    // The rushed delivery lands once the doors are open, so its replacement is optional.
    ['a Hermes-delivered Nectar', shipNectarDelivery, []],
  ] as const)(
    'transforms %s, whose replacement takes no Sea Star nor Artificer',
    (_, source, waiting) => {
      const before = evaluate(shipRoomSeaStarShrineProject());
      const rowOf = (project: ProjectDocument) =>
        project.route.biomes
          .find((biome) => biome.biomeKey === shipRoom.biomeKey)!
          .topology!.occurrences.find((room) => room.occurrenceId === shipRoom.occurrenceId)!
          .roomActions.order.find(
            (reference) =>
              reference.kind === 'interactAcquisitionEntry' &&
              source.owner.kind === 'acquisitionEntry' &&
              reference.entryKey === source.owner.entryKey,
          )!;
      const verb = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
        kind: 'row',
        action: createRoomActionAddress(
          createBiomeAddress(shipRoom.routeKey, shipRoom.biomeKey),
          shipRoom.occurrenceId,
          roomActionKey(rowOf(before.project)),
        ),
      })
        ?.items.flatMap((item) => item.verbs)
        .find(
          (candidate) =>
            candidate.verb === 'transform' &&
            candidate.acquisition !== undefined &&
            semanticAddressKey(candidate.acquisition) === semanticAddressKey(source),
        );
      if (verb?.choice?.picker !== 'artificerReplacement' || verb.choice.timing !== 'before')
        throw new Error('expected Artificer picks');
      const pick = verb.choice.values.find((value) => value.offer.rewardType === 'MaxHealthDrop')!;
      expect(pick.supported).toBe(true);
      // The conversion leaves its room clean: at most a required replacement waits to be
      // picked up. An optional one lets the walk go on to the rooms after it.
      const converted = commit(before, pick.commands);
      expect(
        findingsAddedSince(before.evaluation.findings, converted.evaluation.findings)
          .filter((finding) => JSON.stringify(finding.origin).includes(shipRoom.occurrenceId))
          .map((finding) => finding.code),
      ).toEqual(waiting);

      // Picked up, the replacement leaves its room with no finding of its own.
      const placed = evaluate(shipRoomArtificerProject(source));
      expect(
        findingsAddedSince(before.evaluation.findings, placed.evaluation.findings).filter(
          (finding) => JSON.stringify(finding.origin).includes(shipRoom.occurrenceId),
        ),
      ).toEqual([]);
      const replacement = acquisitionConversionCandidateForProjectEvaluationAssembly(
        placed,
        shipRoomReplacement(source),
      );
      // The game carries CanDuplicate = false onto it, and its redraw store holds no meta drop.
      expect(replacement?.seaStarAssessment).toMatchObject({ permitted: false });
      expect(replacement?.artificerAssessment).toMatchObject({ permitted: false });
      expect(() =>
        applyProjectCommand(placed.project, catalog, {
          kind: 'ReplaceAcquisitionDisposition',
          acquisition: shipRoomReplacement(source),
          value: { kind: 'artificer' },
        }),
      ).toThrow(/its pickup cannot take Artificer/);
      // The converted plan saves and loads as it was.
      expect(parseProjectDocument(encodeProjectDocument(placed.project), catalog)).toEqual(
        placed.project,
      );
    },
  );

  it('settles the frontier of a room the walk stopped in on another block, its results unjudged', () => {
    // This P room's walk stops on a Steady Growth outcome its rows cannot answer: a reward
    // placed there may lie past the stop, where its row's results are never judged.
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
    const verbsOf = (gap: { readonly items: readonly { readonly verbs: readonly LiveVerb[] }[] }) =>
      gap.items.flatMap((item) => item.verbs.map((verb) => verb.verb));
    const frontier = liveVerbsAtPositionForProjectEvaluationAssembly(catalog, before, {
      kind: 'gap',
      occurrence: room,
      index: live.frontier,
    })!;
    // The same verbs as the rebuilt gap, each transform's rewards offered without a verdict.
    expect(verbsOf(frontier)).toEqual(verbsOf(live.gaps[live.frontier]!));
    for (const verb of frontier.items.flatMap((item) => item.verbs))
      if (verb.choice?.picker === 'artificerReplacement' && verb.choice.timing === 'before')
        expect(verb.choice.values.every((value) => value.supported === undefined)).toBe(true);

    // A stopped room with an earlier gap offers that gap as the rebuilt one does.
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
    expect(verbsOf(at(stoppedLive.frontier - 1)!)).toEqual(
      verbsOf(stoppedLive.gaps[stoppedLive.frontier - 1]!),
    );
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

/** The pickers a result opens as a popup editor, which ends its decision. */
const POPUPS: ReadonlySet<string> = new Set([
  'traitOffer',
  'levelResolution',
  'anvilResult',
  'hexActivation',
  'keepsake',
]);

/** Every sequence of pickers a choice may lead through, read off its shape alone. */
function pickerChains(choice: object): readonly (readonly string[])[] {
  const node = choice as Record<string, unknown>;
  const nested = (holder: Record<string, unknown>) =>
    ['result', 'then'].flatMap((key) =>
      typeof holder[key] === 'object' && holder[key] !== null
        ? pickerChains(holder[key] as object)
        : [],
    );
  const tails = [
    ...nested(node),
    ...(Array.isArray(node.values)
      ? node.values.flatMap((value) => nested(value as Record<string, unknown>))
      : []),
  ];
  const own = String(node.picker);
  return tails.length === 0 ? [[own]] : tails.map((tail) => [own, ...tail]);
}

describe('a decision’s popup', () => {
  it('ends its chain at every verb of every golden plan', () => {
    const failures: string[] = [];
    let chains = 0;
    for (const { entry, load } of checkpointRegistry.filter(
      ({ entry: candidate }) => candidate.route === 'Underworld' || candidate.route === 'Surface',
    )) {
      const project = load();
      const assembly = simulateProjectAssembly(catalog, project);
      for (const biome of project.route.biomes)
        for (const occurrence of biome.topology?.occurrences ?? []) {
          const room = createOccurrenceAddress(
            createBiomeAddress(project.route.routeKey, biome.biomeKey),
            occurrence.occurrenceId,
          );
          const live = liveRoomForProjectEvaluationAssembly(catalog, assembly, room);
          if (live === undefined) continue;
          const positions = [
            { kind: 'gap' as const, occurrence: room, index: live.frontier },
            ...occurrence.roomActions.order.slice(0, live.frontier).map((reference) => ({
              kind: 'row' as const,
              action: createRoomActionAddress(
                createBiomeAddress(project.route.routeKey, biome.biomeKey),
                occurrence.occurrenceId,
                roomActionKey(reference),
              ),
            })),
          ];
          for (const position of positions)
            for (const verb of liveVerbsAtPositionForProjectEvaluationAssembly(
              catalog,
              assembly,
              position,
            )?.items.flatMap((item) => item.verbs) ?? [])
              for (const chain of verb.choice === undefined ? [] : pickerChains(verb.choice)) {
                chains += 1;
                const popup = chain.findIndex((picker) => POPUPS.has(picker));
                if (popup >= 0 && popup < chain.length - 1)
                  failures.push(`${entry.id} ${occurrence.occurrenceId}: ${chain.join(' → ')}`);
              }
        }
    }
    expect(failures).toEqual([]);
    expect(chains).toBeGreaterThan(100);
  });
});
