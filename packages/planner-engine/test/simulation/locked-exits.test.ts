import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createExitSelectionAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  roomActionKey,
  semanticAddressKey,
  type AuthoredEncounterCustomization,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  goldLedgerForProjectEvaluationAssembly,
  roomObjectInteractionsForProjectEvaluationAssembly,
  simulateProject,
  simulateProjectAssembly,
  unlockExitEncounterSupportForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { loadUnderworldFGHICheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  assembleExecutionProduct,
  compileExecutionPlan,
  decodeExecutionPlan,
  encodeExecutionPlan,
} from '../../src/execution-plan';
import { checkedGoldFights } from '../support/gold-fights';

let cached: ProjectDocument | undefined;
const golden = () => (cached ??= loadUnderworldFGHICheckpoint());

// G_Combat01: exit1 leads on, exit2 can lock. G_Story01 cannot lock.
const HOST = 'golden-g-b1-e1';
const g = (project: ProjectDocument) => createBiomeAddress(project.route.routeKey, 'G');
const host = (project: ProjectDocument, occurrenceId = HOST) =>
  createOccurrenceAddress(g(project), createOccurrenceId(occurrenceId));

function occurrence(project: ProjectDocument, occurrenceId = HOST) {
  return project.route.biomes
    .find((plan) => plan.biomeKey === 'G')!
    .topology!.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)!;
}

const press = (exitKey: string): RoomActionReference =>
  Object.freeze({ kind: 'unlockExit' as const, exitKey });

function apply(project: ProjectDocument, command: ProjectCommand): ProjectDocument {
  return applyProjectCommand(project, catalog, command);
}

function lock(project: ProjectDocument, exitKey = 'exit2', locked = true) {
  return apply(project, { kind: 'ReplaceLockedExit', occurrence: host(project), exitKey, locked });
}

function pressAt(project: ProjectDocument, exitKey = 'exit2', index?: number) {
  const reference = press(exitKey);
  return apply(project, {
    kind: 'InsertRoomAction',
    action: createRoomActionAddress(g(project), createOccurrenceId(HOST), roomActionKey(reference)),
    reference,
    index: index ?? occurrence(project).roomActions.order.length,
  });
}

function gBiome(project: ProjectDocument) {
  const biome = simulateProject(catalog, project).route.biomes.find(
    (candidate) => candidate.biomeKey === 'G',
  );
  if (biome === undefined || !('history' in biome)) throw new Error('G was not evaluated');
  return biome;
}

describe('Oceanus locked door authoring', () => {
  it('locks a later door and opens it again with its press', () => {
    const locked = lock(golden());
    expect(occurrence(locked).lockedExits).toEqual(['exit2']);
    const pressed = pressAt(locked);
    expect(occurrence(pressed).roomActions.order.at(-1)).toEqual(press('exit2'));
    const opened = lock(pressed, 'exit2', false);
    expect(occurrence(opened).lockedExits).toBeUndefined();
    expect(occurrence(opened).roomActions.order).toEqual(occurrence(golden()).roomActions.order);
    expect(lock(locked)).toBe(locked);
  });

  it('refuses the first door, a room that cannot lock and a switch room', () => {
    expect(() => lock(golden(), 'exit1')).toThrow(/first door never locks/);
    expect(() =>
      apply(golden(), {
        kind: 'ReplaceLockedExit',
        occurrence: host(golden(), 'golden-g-b3-e1'),
        exitKey: 'exit2',
        locked: true,
      }),
    ).toThrow(/cannot lock its doors/);
    expect(() => lock(golden(), 'exit3')).toThrow(/not a door of G_Combat01/);
    const switched = apply(golden(), {
      kind: 'ReplaceChallengeSwitch',
      occurrence: host(golden()),
      variantKey: 'TimeChallengeSwitch_Money',
    });
    expect(() => lock(switched)).toThrow(/challenge switch never locks/);
    expect(() =>
      apply(lock(golden()), {
        kind: 'ReplaceChallengeSwitch',
        occurrence: host(golden()),
        variantKey: 'TimeChallengeSwitch_Money',
      }),
    ).toThrow(/locked doors never holds a challenge switch/);
  });

  it('refuses a press of a door that is not locked', () => {
    expect(() => pressAt(golden())).toThrow(/not active/);
  });

  it('restores a missing room reward anywhere before a press, never after it', () => {
    const pressed = pressAt(lock(golden()));
    const order = occurrence(pressed).roomActions.order;
    // The room reward's own acquisition, after its source pickup.
    const reward = order.find(
      (reference) =>
        reference.kind === 'interactIncomingReward' && reference.acquisitionRole === 'self',
    )!;
    const without = order.filter((reference) => reference !== reward);
    const missing = decodeProjectDocument(
      {
        ...pressed,
        route: {
          ...pressed.route,
          biomes: pressed.route.biomes.map((plan) =>
            plan.biomeKey !== 'G' || plan.topology === null
              ? plan
              : {
                  ...plan,
                  topology: {
                    ...plan.topology,
                    occurrences: plan.topology.occurrences.map((candidate) =>
                      candidate.occurrenceId === HOST
                        ? { ...candidate, roomActions: { order: without } }
                        : candidate,
                    ),
                  },
                },
          ),
        },
      },
      catalog,
    );
    const restore = (index: number) =>
      apply(missing, {
        kind: 'InsertRoomAction',
        action: createRoomActionAddress(
          g(missing),
          createOccurrenceId(HOST),
          roomActionKey(reward),
        ),
        reference: reward,
        index,
      });
    expect(occurrence(restore(order.indexOf(reward))).roomActions.order).toEqual(order);
    expect(occurrence(restore(0)).roomActions.order).toEqual([reward, ...without]);
    expect(() => restore(without.length)).toThrow(
      /is not a legal position for .*unlockExit.* must follow the last required action/,
    );
  });

  it('round-trips locks and a press, and refuses a press without its lock', () => {
    const encoded = encodeProjectDocument(pressAt(lock(golden())));
    expect(encodeProjectDocument(decodeProjectDocument(JSON.parse(encoded), catalog))).toBe(
      encoded,
    );
    const raw = JSON.parse(encoded) as ProjectDocument;
    const rawHost = raw.route.biomes
      .find((plan) => plan.biomeKey === 'G')!
      .topology!.occurrences.find((candidate) => candidate.occurrenceId === HOST)!;
    delete (rawHost as { lockedExits?: unknown }).lockedExits;
    expect(() => decodeProjectDocument(raw, catalog)).toThrow(/presses a door that is not locked/);
    (rawHost as { lockedExits?: unknown }).lockedExits = ['exit1'];
    expect(() => decodeProjectDocument(raw, catalog)).toThrow(/first door never locks/);
  });
});

describe('Oceanus locked door fight', () => {
  const pressAddress = (project: ProjectDocument) =>
    createRoomActionAddress(g(project), createOccurrenceId(HOST), roomActionKey(press('exit2')));
  const customize = (project: ProjectDocument, value: AuthoredEncounterCustomization | null) =>
    apply(project, {
      kind: 'ReplaceLockedExitCustomization',
      occurrence: host(project),
      exitKey: 'exit2',
      decisionKey: 'generatedComposition',
      value,
    });
  const fightOf = (project: ProjectDocument) =>
    occurrence(project).encounters.customizationByLockedExit?.['exit2'];

  it('authors a locked door’s fight before its press, and keeps it on the door', () => {
    const locked = lock(golden());
    // Unpressed, the fight is prepared where the press would append.
    const capability = unlockExitEncounterSupportForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, locked),
      pressAddress(locked),
    );
    expect(capability).toMatchObject({ waveCount: { min: 1, max: 1 } });
    const value = capability!.initialize()!;
    const customized = customize(locked, value);
    expect(fightOf(customized)).toEqual({ generatedComposition: value });
    expect(occurrence(customized).roomActions.order).toEqual(occurrence(locked).roomActions.order);
    const product = roomObjectInteractionsForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, customized),
      host(customized),
    )?.lockedDoors?.unlocks?.[0];
    expect(product?.place).toBeDefined();
    expect(product?.encounter?.customization[0]).toMatchObject({
      key: 'generatedComposition',
      value,
      reset: {
        kind: 'ReplaceLockedExitCustomization',
        exitKey: 'exit2',
        decisionKey: 'generatedComposition',
        value: null,
      },
    });
    // Pressing reads the door's fight; removing the press keeps it.
    const pressed = pressAt(customized);
    expect(occurrence(pressed).roomActions.order.at(-1)).toEqual(press('exit2'));
    expect(fightOf(pressed)).toEqual({ generatedComposition: value });
    const removed = apply(pressed, { kind: 'RemoveRoomAction', action: pressAddress(pressed) });
    expect(fightOf(removed)).toEqual({ generatedComposition: value });
    // Opening the door ends it as an item: its fight goes.
    const opened = lock(pressed, 'exit2', false);
    expect(occurrence(opened).encounters.customizationByLockedExit).toBeUndefined();
    expect(occurrence(opened).encounters).toEqual(occurrence(golden()).encounters);
    // Null restores the native roll.
    expect(customize(customized, null)).toEqual(locked);
    expect(customize(locked, null)).toBe(locked);
  });

  it('refuses the fight of a door that is not locked', () => {
    expect(() => customize(golden(), { kind: 'generated' })).toThrow(/exit2 is not locked/);
  });

  it('round-trips a door’s fight and closes it over the locked doors', () => {
    const locked = lock(golden());
    const value = unlockExitEncounterSupportForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, locked),
      pressAddress(locked),
    )!.initialize()!;
    const encoded = encodeProjectDocument(customize(locked, value));
    expect(encodeProjectDocument(decodeProjectDocument(JSON.parse(encoded), catalog))).toBe(
      encoded,
    );
    const rawHost = (document: ProjectDocument) =>
      document.route.biomes
        .find((plan) => plan.biomeKey === 'G')!
        .topology!.occurrences.find((candidate) => candidate.occurrenceId === HOST)! as unknown as {
        lockedExits?: unknown;
        encounters: { customizationByLockedExit?: Record<string, unknown> };
        roomActions: { order: unknown[] };
      };
    const unlocked = JSON.parse(encoded) as ProjectDocument;
    delete rawHost(unlocked).lockedExits;
    expect(() => decodeProjectDocument(unlocked, catalog)).toThrow(
      /customizes the fight of a door that is not locked/,
    );
    const empty = JSON.parse(encoded) as ProjectDocument;
    rawHost(empty).encounters.customizationByLockedExit = { exit2: {} };
    expect(() => decodeProjectDocument(empty, catalog)).toThrow(/must not be empty/);
    const undeclared = JSON.parse(encoded) as ProjectDocument;
    rawHost(undeclared).encounters.customizationByLockedExit = { exit2: { other: value } };
    expect(() => decodeProjectDocument(undeclared, catalog)).toThrow(
      /not a declared decision of the locked door's fight/,
    );
    // The press no longer carries the fight.
    const onRow = JSON.parse(encodeProjectDocument(pressAt(locked))) as ProjectDocument;
    rawHost(onRow).roomActions.order.push({
      ...press('exit2'),
      customization: { generatedComposition: value },
    });
    rawHost(onRow).roomActions.order.splice(-2, 1);
    expect(() => decodeProjectDocument(onRow, catalog)).toThrow(/customization/);
  });
});

describe('Oceanus locked door simulation', () => {
  it('fights the door at its press: counted depth, its own gold, no record or end', () => {
    const locked = lock(golden());
    const pressed = pressAt(locked);
    expect(simulateProject(catalog, pressed).status).toBe('valid');
    const ledgers = gBiome(pressed).history.ledgers;
    const fight = (entries: readonly { readonly encounterKey: string }[]) =>
      entries.filter((entry) => entry.encounterKey === 'GeneratedG_ExtraDoor').length;
    // StartEncounter and its completion, never RecordEncounter.
    expect([
      fight(ledgers.encounterRecords),
      fight(ledgers.encounterStarts),
      fight(ledgers.encounterCompletions),
    ]).toEqual([0, 1, 1]);
    expect(
      ledgers.counters.routeEncounterDepth -
        gBiome(locked).history.ledgers.counters.routeEncounterDepth,
    ).toBe(1);
    expect(
      gBiome(pressed).history.events.filter(
        (event) =>
          event.kind === 'encounterEndEffectsApplied' &&
          event.origin.kind === 'occurrence' &&
          event.origin.occurrenceId === HOST,
      ),
    ).toHaveLength(1);
    const enemyGold = (project: ProjectDocument) => {
      const room = goldLedgerForProjectEvaluationAssembly(
        catalog,
        simulateProjectAssembly(catalog, project),
      ).roomAt(host(project));
      if (room.availability !== 'available') throw new Error(`room is ${room.reason}`);
      return room.room.gains.filter((gain) => gain.kind === 'enemyGold');
    };
    const paid = enemyGold(pressed).filter((gain) => gain.owner?.kind === 'roomAction');
    expect(paid).toHaveLength(1);
    expect(paid[0]?.amount?.mean).toBeGreaterThan(0);
    expect(enemyGold(locked)).toHaveLength(enemyGold(pressed).length - 1);
  });

  it('sums a locked door’s fight gold at its press, beside the room’s own encounter', () => {
    const pressed = pressAt(lock(golden()));
    const room = goldLedgerForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, pressed),
    ).roomAt(host(pressed));
    if (room.availability !== 'available') throw new Error(`room is ${room.reason}`);
    const pressRow = createRoomActionAddress(
      g(pressed),
      createOccurrenceId(HOST),
      roomActionKey(press('exit2')),
    );
    expect(checkedGoldFights(room.room)).toEqual(
      new Map([
        [
          semanticAddressKey(
            createEncounterPhaseAddress(
              g(pressed),
              { kind: 'occurrence', occurrenceId: createOccurrenceId(HOST) },
              'Encounter',
            ),
          ),
          ['enemies'],
        ],
        [semanticAddressKey(pressRow), ['enemies']],
      ]),
    );
  });

  it('raises the encounter depth only rooms after the press read', () => {
    const depths = (project: ProjectDocument) =>
      gBiome(project).history.rooms.map((room) => [
        room.origin.kind === 'occurrence' ? room.origin.occurrenceId : room.origin.kind,
        room.preparation.ledgers.counters.biomeEncounterDepth,
      ]);
    const base = depths(lock(golden()));
    const pressed = depths(pressAt(lock(golden())));
    const index = base.findIndex(([id]) => id === HOST);
    expect(pressed.slice(0, index + 1)).toEqual(base.slice(0, index + 1));
    expect(pressed[index + 1]![1]).toBe((base[index + 1]![1] as number) + 1);
  });

  it('needs the doors open and the room reward taken before a press', () => {
    const early = pressAt(lock(golden()), 'exit2', 0);
    const result = simulateProject(catalog, early);
    expect(result.findings.map((finding) => finding.code)).toContain('roomActionOrderUnavailable');
  });

  it('rerolls a locked door only after its press', () => {
    const order = (project: ProjectDocument) =>
      simulateProjectAssembly(catalog, project).evaluation;
    const locked = lock(golden());
    const target = occurrence(locked);
    const decision = locked.route.biomes
      .find((plan) => plan.biomeKey === 'G')!
      .topology!.decisions.find(
        (candidate) =>
          candidate.kind === 'exit' &&
          candidate.source.kind === 'occurrence' &&
          candidate.source.occurrenceId === HOST,
      )!;
    if (decision.kind !== 'exit') throw new Error('no exit');
    const door = decision.normal.targets.find((candidate) => candidate.exitKey === 'exit2')!;
    const reroll = apply(locked, {
      kind: 'InsertReroll',
      occurrence: host(locked),
      target: { kind: 'door', exitKey: 'exit2', occurrenceId: door.occurrenceId },
      reward: { rewardType: 'RoomMoneyDrop' },
      index: target.roomActions.order.length,
    } as ProjectCommand);
    const rerollFindings = (project: ProjectDocument) =>
      order(project).findings.filter(
        (finding) =>
          finding.code === 'roomActionOrderUnavailable' &&
          finding.origin.kind === 'roomAction' &&
          finding.origin.actionKey.includes('reroll'),
      );
    expect(rerollFindings(reroll)).toHaveLength(1);
    // The published press goes before the door's reroll, which its fight opens.
    const place = roomObjectInteractionsForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, reroll),
      host(reroll),
    )?.lockedDoors?.unlocks?.[0]?.place;
    expect(place?.index).toBe(target.roomActions.order.length);
    const pressedFirst = apply(reroll, place!);
    expect(rerollFindings(pressedFirst)).toEqual([]);
  });

  it('reports leaving through a door still locked at the exit selection', () => {
    const locked = lock(golden());
    const selected = apply(locked, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(g(locked), {
        kind: 'occurrence',
        occurrenceId: createOccurrenceId(HOST),
      }),
      value: { kind: 'normal', exitKey: 'exit2' },
    });
    const result = simulateProject(catalog, selected);
    expect(result.status).toBe('invalid');
    const finding = result.findings.find((candidate) => candidate.code === 'lockedExitSelected');
    // The room's Timeline settles; the blocked exit is the route's one issue.
    expect(result.route.issue?.reasons[0]).toMatchObject({ code: 'lockedExitSelected' });
    expect(finding).toMatchObject({
      origin: { kind: 'exitSelection' },
      evidence: { exitKey: 'exit2' },
    });
    const pressed = pressAt(selected);
    expect(
      simulateProject(catalog, pressed).findings.some(
        (candidate) => candidate.code === 'lockedExitSelected',
      ),
    ).toBe(false);
  });

  it('publishes each lockable door, its press and the doors still locked at leave', () => {
    const lockedDoors = (project: ProjectDocument, occurrenceId = HOST) =>
      roomObjectInteractionsForProjectEvaluationAssembly(
        simulateProjectAssembly(catalog, project),
        host(project, occurrenceId),
      )?.lockedDoors;
    expect(lockedDoors(golden())).toMatchObject({
      doors: [
        {
          exitKey: 'exit2',
          locked: false,
          command: { kind: 'ReplaceLockedExit', exitKey: 'exit2', locked: true },
        },
      ],
      lockedAtLeave: [],
      unlocks: [],
    });
    expect(lockedDoors(golden(), 'golden-g-b3-e1')).toBeUndefined();
    const locked = lock(golden());
    expect(lockedDoors(locked)).toMatchObject({
      doors: [{ exitKey: 'exit2', locked: true, command: { locked: false } }],
      lockedAtLeave: ['exit2'],
      unlocks: [
        {
          exitKey: 'exit2',
          place: {
            kind: 'InsertRoomAction',
            reference: { kind: 'unlockExit', exitKey: 'exit2' },
            index: occurrence(locked).roomActions.order.length,
          },
        },
      ],
    });
    const pressed = lockedDoors(pressAt(locked));
    expect(pressed?.lockedAtLeave).toEqual([]);
    expect(pressed?.unlocks?.[0]?.place).toBeUndefined();
    expect(pressed?.unlocks?.[0]?.encounter).toMatchObject({
      selectedEncounterDefinitionKey: 'GeneratedG_ExtraDoor',
      customization: [{ key: 'generatedComposition', valueSupported: true }],
    });
  });

  it('offers no challenge switch in a room observed with locked doors', () => {
    const switchAt = (project: ProjectDocument) =>
      roomObjectInteractionsForProjectEvaluationAssembly(
        simulateProjectAssembly(catalog, project),
        host(project, 'golden-g-b4-e1'),
      )?.challengeSwitch;
    const locked = apply(golden(), {
      kind: 'ReplaceLockedExit',
      occurrence: host(golden(), 'golden-g-b4-e1'),
      exitKey: 'exit2',
      locked: true,
    });
    const product = switchAt(locked);
    expect(product?.sharedIssues[0]).toEqual({ reason: 'lockedDoors' });
    expect(product?.kinds.every((kind) => kind.observe === undefined)).toBe(true);
    expect(switchAt(golden())?.sharedIssues[0]).not.toEqual({ reason: 'lockedDoors' });
  });

  it('publishes the locks, each pressed door’s fight and its guide row', () => {
    const pressed = pressAt(lock(golden()));
    const assembly = simulateProjectAssembly(catalog, pressed);
    expect(assembly.evaluation.route.summary.eligibleForExecutionPlan).toBe(true);
    const plan = compileExecutionPlan({ product: assembleExecutionProduct({ assembly, catalog }) });
    expect(decodeExecutionPlan(JSON.parse(encodeExecutionPlan(plan)))).toEqual(plan);
    const published = plan.occurrences.find((candidate) => candidate.id === HOST)!;
    expect(published.overview.lockedExits).toEqual([
      { exitKey: 'exit2', unlock: { encounterKey: 'GeneratedG_ExtraDoor' } },
    ]);
    expect(
      published.roomGuide.map(({ verb, subject, qualifiers }) => ({ verb, subject, qualifiers })),
    ).toContainEqual({ verb: 'unlock', subject: { kind: 'door', index: 2 }, qualifiers: {} });
    // A locked door never pressed publishes its lock alone.
    const lockedOnly = compileExecutionPlan({
      product: assembleExecutionProduct({
        assembly: simulateProjectAssembly(catalog, lock(golden())),
        catalog,
      }),
    });
    expect(
      lockedOnly.occurrences.find((candidate) => candidate.id === HOST)!.overview.lockedExits,
    ).toEqual([{ exitKey: 'exit2' }]);
  });
});
