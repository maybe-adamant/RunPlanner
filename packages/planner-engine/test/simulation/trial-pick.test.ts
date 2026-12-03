import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it } from 'vitest';
import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createTraitOfferAddress,
  occurrenceTrialPick,
  roomActionDomainForOccurrence,
  roomActionKey,
  scheduleRequiredRoomActions,
  semanticAddressKey,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  collectRequiredItems,
  createPreparedProjectCandidateSession,
  liveRoomForProjectEvaluationAssembly,
  liveRoomMapForProjectEvaluationAssembly,
  roomActionPhrasesForProjectEvaluationAssembly,
  settleProjectEdits,
  simulateProjectAssembly,
  type LivePickup,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { loadSurfaceNOCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';

import {
  activeRoomActionRoster,
  authoredRoom,
} from '../../src/simulation/evaluation/evaluated-room';
import type { CanonicalAuthoredRoom } from '../../src/simulation/materialization';
import {
  spawnIncomingRewardAtEncounterCompletion,
  spawnIncomingRewardAtEntry,
} from '../../src/simulation/rewards/biome/offer-lifecycle/spawned-trait-offers';
import { initializeTestRewardBranchForRoute } from '../support/arcana-fear';

/**
 * A Trial's door fixes its pair; entering spawns both gods' loot, taking one
 * starts the fight and destroys the other, and the god not taken spawns afresh
 * after combat. The checkpoint's Trial pairs Ares (taken) with Hephaestus.
 */
const oBiome = createBiomeAddress('Surface', 'O');
const devotionId = createOccurrenceId('surface-o-devotion');
const room = createOccurrenceAddress(oBiome, devotionId);
const reward = createIncomingRewardAddress(oBiome, devotionId);

const pickup = (acquisitionRole: string, producerPoint: string): RoomActionReference => ({
  kind: 'interactIncomingReward',
  producerPoint,
  acquisitionRole,
});
const lootA = pickup('lootA', 'beforeCombat');
const lootB = pickup('lootB', 'beforeCombat');
const actionOf = (reference: RoomActionReference) =>
  createRoomActionAddress(oBiome, devotionId, roomActionKey(reference));

const evaluate = (project: ProjectDocument) => simulateProjectAssembly(catalog, project);

function devotionRoom(project: ProjectDocument) {
  const plan = project.route.biomes.find((biome) => biome.biomeKey === 'O')!;
  const occurrence = plan.topology!.occurrences.find(
    (candidate) => candidate.occurrenceId === devotionId,
  )!;
  return { topology: plan.topology!, occurrence };
}

function pickOf(project: ProjectDocument) {
  const { topology, occurrence } = devotionRoom(project);
  return occurrenceTrialPick(catalog, oBiome, topology, occurrence);
}

function findingCodesAt(assembly: ProjectEvaluationAssembly, owner: string) {
  return assembly.evaluation.findings
    .filter((finding) => semanticAddressKey(finding.origin) === owner)
    .map((finding) => finding.code);
}

const remove = (project: ProjectDocument, reference: RoomActionReference) =>
  applyProjectCommand(project, catalog, { kind: 'RemoveRoomAction', action: actionOf(reference) });
const insert = (project: ProjectDocument, reference: RoomActionReference, index: number) =>
  applyProjectCommand(project, catalog, {
    kind: 'InsertRoomAction',
    action: actionOf(reference),
    reference,
    index,
  });

/** The room's history roles, in walk order. */
function advancedRoles(assembly: ProjectEvaluationAssembly): readonly string[] {
  const biome = assembly.evaluation.route.biomes.find((candidate) => candidate.biomeKey === 'O');
  const events = biome !== undefined && 'history' in biome ? biome.history.events : [];
  return events.flatMap((event) =>
    event.kind === 'producerRoleAdvanced' &&
    event.origin.kind === 'occurrence' &&
    event.origin.occurrenceId === devotionId
      ? [event.role]
      : [],
  );
}

describe('a Trial takes the god its Timeline places', () => {
  it('chooses the taken god and spurns the other, as a derived product of the Timeline', () => {
    const project = loadSurfaceNOCheckpoint();
    expect(pickOf(project)).toEqual({
      chosen: { acquisitionRole: 'lootA', god: 'AresUpgrade' },
      spurned: { acquisitionRole: 'remainingGod', god: 'HephaestusUpgrade' },
    });
    // The walk advances only the god taken at the gate, then the god that remains.
    expect(advancedRoles(evaluate(project))).toEqual(['lootA', 'remainingGod']);
  });

  it('judges a candidate pair by the god its room takes, not the one it leaves on entry', () => {
    const assembly = evaluate(loadSurfaceNOCheckpoint());
    const { occurrence } = devotionRoom(assembly.project);
    const state = occurrence.state;
    if (!('reward' in state) || state.reward === null)
      throw new Error('Trial room lost its reward');
    const session = createPreparedProjectCandidateSession(catalog, assembly);
    // The authored pair stays supported: the untaken god's screen is never opened.
    expect(session.evaluate({ kind: 'incomingReward', reward, value: state.reward.offer })).toEqual(
      {
        kind: 'incomingReward',
        result: { findings: [], supported: true },
      },
    );
  });

  it('places neither god on the owner’s behalf', () => {
    const project = remove(loadSurfaceNOCheckpoint(), lootA);
    expect(pickOf(project)).toBeUndefined();
    const assembly = evaluate(project);
    // The walk stops at the unplaced entry pickups like any required pickup.
    expect(assembly.evaluation.issue?.reasons[0]).toMatchObject({
      code: 'roomActionPlacementRequired',
    });
    // Neither the default schedule nor Collect all required picks a god.
    const { occurrence } = devotionRoom(project);
    const domain = roomActionDomainForOccurrence(project, catalog, oBiome, devotionId)!.domain;
    expect(
      scheduleRequiredRoomActions({
        catalog,
        domain,
        order: occurrence.roomActions.order,
        requiredKeys: new Set([roomActionKey(lootA), roomActionKey(lootB)]),
      }),
    ).toEqual(occurrence.roomActions.order);
    const collected = collectRequiredItems({
      catalog,
      before: assembly,
      occurrence: room,
      evaluate,
    });
    expect(
      collected.commands.filter(
        (command) =>
          command.kind === 'InsertRoomAction' &&
          command.reference.kind === 'interactIncomingReward' &&
          command.reference.producerPoint === 'beforeCombat',
      ),
    ).toEqual([]);
    expect(collected.stop).toBe('blocked');
  });

  it('holds a second god placed after the taken one past its deadline: taking one starts the fight', () => {
    const assembly = evaluate(insert(loadSurfaceNOCheckpoint(), lootB, 1));
    expect(findingCodesAt(assembly, semanticAddressKey(actionOf(lootB)))).toContain(
      'roomActionOrderUnavailable',
    );
    expect(advancedRoles(assembly)).toEqual(['lootA']);
  });

  it('keeps the remaining screen through a change of pick, held for the wrong god with its finding', () => {
    const before = loadSurfaceNOCheckpoint();
    const held = devotionRoom(before).occurrence.state;
    if (held.kind !== 'fixed' && held.kind !== 'counted')
      throw new Error('Trial room lost its reward');
    const remainingScreen = held.reward?.traitOffersByAcquisitionRole.remainingGod;
    if (remainingScreen === undefined || remainingScreen === null)
      throw new Error('Trial room lost its after-combat screen');
    // Take Hephaestus on entry instead, with the screen his loot shows.
    let project = insert(remove(before, lootA), lootB, 0);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(reward, 'lootB'),
      value: remainingScreen,
    });
    expect(pickOf(project)).toEqual({
      chosen: { acquisitionRole: 'lootB', god: 'HephaestusUpgrade' },
      spurned: { acquisitionRole: 'remainingGod', god: 'AresUpgrade' },
    });
    const after = devotionRoom(project).occurrence.state;
    expect(
      after.kind === 'fixed' || after.kind === 'counted'
        ? after.reward?.traitOffersByAcquisitionRole.remainingGod
        : undefined,
    ).toEqual(remainingScreen);
    const assembly = evaluate(project);
    expect(
      findingCodesAt(assembly, semanticAddressKey(createTraitOfferAddress(reward, 'remainingGod'))),
    ).toEqual(['traitOfferGiverChanged']);
    // The fight starts on Hephaestus; the walk stops at the screen held for him after it.
    expect(advancedRoles(assembly)).toEqual(['lootB']);
  });
});

/** The room's entry pickups live at a gap, by role. */
function entryPickups(assembly: ProjectEvaluationAssembly, gap: number) {
  const live = liveRoomForProjectEvaluationAssembly(catalog, assembly, room)!;
  return new Map(
    live.gaps[gap]!.items.flatMap((item) =>
      item.kind === 'pickup' &&
      item.reference.kind === 'interactIncomingReward' &&
      item.reference.producerPoint === 'beforeCombat'
        ? [[item.reference.acquisitionRole, item] as const]
        : [],
    ),
  );
}

const settle = (
  before: ProjectEvaluationAssembly,
  commands: Parameters<typeof settleProjectEdits>[0]['commands'],
) => {
  const settled = settleProjectEdits({
    catalog,
    before,
    commands,
    evaluate: (project, previous) => simulateProjectAssembly(catalog, project, previous),
  });
  if (settled.kind !== 'settled') throw new Error(`edit not settled: ${settled.kind}`);
  return settled.assembly;
};

const orderKeys = (project: ProjectDocument) =>
  devotionRoom(project).occurrence.roomActions.order.map(roomActionKey);

describe('a Trial’s entry pickups before and after its pick', () => {
  it('lets either god be taken before the pick, in the same window, with no blocker', () => {
    const assembly = evaluate(remove(loadSurfaceNOCheckpoint(), lootA));
    const roster = activeRoomActionRoster(assembly, room, authoredRoom(assembly, room)!);
    const window = (reference: RoomActionReference) =>
      roster.proposals
        .filter(
          (proposal) =>
            proposal.kind === 'insert' &&
            roomActionKey(proposal.reference) === roomActionKey(reference),
        )
        .map((proposal) => ({
          index: proposal.toIndex,
          authorable: proposal.structurallyAuthorable,
          blockers: proposal.structurallyAuthorable ? proposal.blockers : [],
        }));
    expect(window(lootB)).toEqual(window(lootA));
    expect(window(lootB).filter((at) => at.authorable)).toEqual([
      { index: 0, authorable: true, blockers: [] },
    ]);

    const pickups = entryPickups(assembly, 0);
    const take = (role: string) =>
      pickups.get(role)!.verbs.filter((verb) => verb.verb === 'collect');
    for (const role of ['lootA', 'lootB']) {
      expect(take(role)).toHaveLength(1);
      // Taking that god places its row at the gap and is the room's pick.
      const taken = settle(assembly, take(role)[0]!.commands!);
      expect(orderKeys(taken.project)[0]).toBe(roomActionKey(pickup(role, 'beforeCombat')));
      expect(pickOf(taken.project)?.chosen.acquisitionRole).toBe(role);
    }
  });

  it('names no god for the one that remains until the Timeline takes one', () => {
    const remainingRow = roomActionKey(pickup('remainingGod', 'afterCombat'));
    const before = evaluate(remove(loadSurfaceNOCheckpoint(), lootA));
    expect(
      roomActionPhrasesForProjectEvaluationAssembly(catalog, before, room)?.rows.get(remainingRow)
        ?.subject,
    ).toEqual({ kind: 'reward', rewardType: 'Devotion' });
    const after = evaluate(loadSurfaceNOCheckpoint());
    expect(
      roomActionPhrasesForProjectEvaluationAssembly(catalog, after, room)?.rows.get(remainingRow)
        ?.subject,
    ).toEqual({ kind: 'reward', rewardType: 'Devotion', source: 'HephaestusUpgrade' });
  });

  it('changes the pick by deleting the taken row, then taking the other god', () => {
    const before = evaluate(loadSurfaceNOCheckpoint());
    const held = devotionRoom(before.project).occurrence.state;
    const remainingScreen =
      held.kind === 'fixed' || held.kind === 'counted'
        ? held.reward?.traitOffersByAcquisitionRole.remainingGod
        : undefined;
    if (remainingScreen === undefined || remainingScreen === null)
      throw new Error('Trial room lost its after-combat screen');
    // The taken row leaves through the ordinary delete, with nothing in its way.
    const removal = activeRoomActionRoster(
      before,
      room,
      authoredRoom(before, room)!,
    ).proposals.find(
      (proposal) =>
        proposal.kind === 'remove' && roomActionKey(proposal.reference) === roomActionKey(lootA),
    );
    expect(removal).toMatchObject({ structurallyAuthorable: true, blockers: [] });
    const unpicked = settle(before, [{ kind: 'RemoveRoomAction', action: actionOf(lootA) }]);
    expect(pickOf(unpicked.project)).toBeUndefined();

    // Both gods stand again in one window, each with its own Collect.
    const roster = activeRoomActionRoster(unpicked, room, authoredRoom(unpicked, room)!);
    const window = (reference: RoomActionReference) =>
      roster.proposals
        .filter(
          (proposal) =>
            proposal.kind === 'insert' &&
            roomActionKey(proposal.reference) === roomActionKey(reference),
        )
        .map((proposal) => [proposal.toIndex, proposal.structurallyAuthorable]);
    expect(window(lootB)).toEqual(window(lootA));
    const pickups = entryPickups(unpicked, 0);
    const collect = (role: string) =>
      pickups.get(role)!.verbs.filter((verb) => verb.verb === 'collect');
    expect(collect('lootA')).toHaveLength(1);
    expect(collect('lootB')).toHaveLength(1);

    // Taking Hephaestus makes him the pick; the kept screen was held for him as the god left.
    const switched = settle(unpicked, [
      ...collect('lootB')[0]!.commands!,
      {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(reward, 'lootB'),
        value: remainingScreen,
      },
    ]);
    expect(orderKeys(switched.project)).toEqual([
      roomActionKey(lootB),
      roomActionKey(pickup('remainingGod', 'afterCombat')),
    ]);
    expect(pickOf(switched.project)?.chosen).toEqual({
      acquisitionRole: 'lootB',
      god: 'HephaestusUpgrade',
    });
    expect(
      findingCodesAt(switched, semanticAddressKey(createTraitOfferAddress(reward, 'remainingGod'))),
    ).toEqual(['traitOfferGiverChanged']);
  });

  it('drops the god not taken from the room at the pick', () => {
    const assembly = evaluate(loadSurfaceNOCheckpoint());
    // Live at the taken row's gap, gone after it.
    expect([...entryPickups(assembly, 0).keys()]).toEqual(['lootA', 'lootB']);
    expect([...entryPickups(assembly, 1).keys()]).toEqual([]);
    const live = liveRoomForProjectEvaluationAssembly(catalog, assembly, room)!;
    expect(
      (live.leftBehind ?? []).filter(
        (item: LivePickup) => item.reference.kind === 'interactIncomingReward',
      ),
    ).toEqual([]);
  });
});

describe('a Trial’s gods on the room map', () => {
  const godsAt = (assembly: ProjectEvaluationAssembly) => {
    const map = liveRoomMapForProjectEvaluationAssembly(
      catalog,
      assembly,
      liveRoomForProjectEvaluationAssembly(catalog, assembly, room)!,
    )!;
    return map.moments.map((moment) => ({
      entry: moment.entry.kind === 'event' ? moment.entry.key : 'row',
      gods: Object.fromEntries(
        moment.things.flatMap((thing) =>
          thing.item.kind === 'pickup' &&
          thing.item.reference.kind === 'interactIncomingReward' &&
          thing.item.reference.producerPoint === 'beforeCombat'
            ? [[thing.item.reference.acquisitionRole, thing.spot] as const]
            : [],
        ),
      ),
    }));
  };

  it('stands each god at its own offset from the reward point', () => {
    // StartDevotionTest gives lootA at (-85, 35) and lootB at (85, -35) (EncounterLogic.lua:1686, 1692).
    const [entered] = godsAt(evaluate(remove(loadSurfaceNOCheckpoint(), lootA)));
    const { lootA: a, lootB: b } = entered!.gods;
    expect(b!.x - a!.x).toBeCloseTo(170);
    expect(b!.y - a!.y).toBeCloseTo(-70);
  });

  it('shows both gods until the pick, then neither: one is taken, the other destroyed', () => {
    const moments = godsAt(evaluate(loadSurfaceNOCheckpoint()));
    expect(moments.map((moment) => [moment.entry, Object.keys(moment.gods)])).toEqual([
      ['roomEntered', ['lootA', 'lootB']],
      ['encounterBegun:Encounter', ['lootA', 'lootB']],
      ['row', []],
      ['encounterStarted:Encounter', []],
      ['encounterEnd:Encounter', []],
      ['row', []],
      ['doorsOpened', []],
    ]);
  });
});

describe('a Trial’s entry spawn', () => {
  it('gives both gods’ loot on entry, each spending a keepsake that forces its god', () => {
    const offer = {
      rewardType: 'Devotion',
      payload: { kind: 'DevotionPair' as const, gods: ['ApolloUpgrade', 'ZeusUpgrade'] as const },
    };
    const seeded = initializeTestRewardBranchForRoute(
      undefined,
      undefined,
      catalog,
      'ForceZeusBoonKeepsake',
    );
    const before = seeded.state.keepsakes.olympianSources[0]?.remainingForceUses ?? 0;
    expect(before).toBeGreaterThan(0);
    const trialRoom = {
      incomingReward: {
        origin: reward,
        kind: 'resolved',
        producerKind: 'countedChoice',
        producerLifecycleKey: 'RoomReward',
        offer,
        // The room takes Apollo; Zeus's loot is given all the same.
        takenPairRole: 'lootA',
        traitOffersByAcquisitionRole: { lootA: null, lootB: null, remainingGod: null },
      },
    } as unknown as CanonicalAuthoredRoom;
    const entered = spawnIncomingRewardAtEntry(catalog, trialRoom, seeded, 1);
    expect(entered.state.keepsakes.olympianSources[0]?.remainingForceUses).toBe(before - 1);
    // Both entry loots lie unopened in the room; the god that remains is not spawned yet.
    const pending = Object.keys(Object.values(entered.state.pendingTraitOffers)[0] ?? {});
    expect(pending).toEqual([
      semanticAddressKey(createTraitOfferAddress(reward, 'lootA')),
      semanticAddressKey(createTraitOfferAddress(reward, 'lootB')),
    ]);
  });

  it('spends the untaken god’s keepsake again as it respawns after combat, the taken god’s only on entry', () => {
    // Every GiveLoot spends each matching force use (RoomLogic.lua:2063-2068); the
    // remaining god's respawn is a GiveLoot (RewardLogic.lua:396), the taken god has none.
    const trialRoom = {
      incomingReward: {
        origin: reward,
        kind: 'resolved',
        producerKind: 'countedChoice',
        producerLifecycleKey: 'RoomReward',
        offer: {
          rewardType: 'Devotion',
          payload: { kind: 'DevotionPair', gods: ['ApolloUpgrade', 'ZeusUpgrade'] },
        },
        takenPairRole: 'lootA',
        traitOffersByAcquisitionRole: { lootA: null, lootB: null, remainingGod: null },
      },
    } as unknown as CanonicalAuthoredRoom;
    const usesAt = (keepsakeKey: string) => {
      const seeded = initializeTestRewardBranchForRoute(undefined, undefined, catalog, keepsakeKey);
      const uses = (branch: typeof seeded) =>
        branch.state.keepsakes.olympianSources[0]?.remainingForceUses;
      // A live use at each contact shows which contacts spend one.
      const rearmed = (branch: typeof seeded): typeof seeded => ({
        ...branch,
        state: {
          ...branch.state,
          keepsakes: {
            ...branch.state.keepsakes,
            olympianSources: branch.state.keepsakes.olympianSources.map((source) => ({
              ...source,
              remainingForceUses: 1 as const,
            })),
          },
        },
      });
      const entered = spawnIncomingRewardAtEntry(catalog, trialRoom, seeded, 1);
      const respawned = spawnIncomingRewardAtEncounterCompletion(
        catalog,
        trialRoom,
        [],
        rearmed(entered),
        2,
      );
      return [uses(seeded), uses(entered), uses(respawned)];
    };
    // Zeus, not taken: spent on entry and again by his respawn.
    expect(usesAt('ForceZeusBoonKeepsake')).toEqual([1, 0, 0]);
    // Apollo, taken: spent on entry only.
    expect(usesAt('ForceApolloBoonKeepsake')).toEqual([1, 0, 1]);
  });
});
