import { afterAll, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createRoomActionAddress,
  createRouteAddress,
  roomActionKey,
  semanticAddressKey,
  type OccurrenceAddress,
  ProjectCommandContractError,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionReference,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import {
  locallyValidRewardOffers,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
  type ProjectEvaluation,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import type { Catalog, ResourceFamily } from '@run-planner/engine/catalog-schema';

import { equivalenceCorpus } from '../equivalence/corpus';
import { assemblyProducts } from '../equivalence/digest';

/**
 * Upstream precedence: the walk up to a room's start is decided by the plan
 * before that room. Each edit made inside or after a room must leave every
 * walked product before that room's preparation identical, which is what a
 * resume from the room's start relies on.
 */

/** The project with `command` applied, or undefined where the command authority refuses it. */
function commanded(
  catalog: Catalog,
  project: ProjectDocument,
  command: ProjectCommand,
): ProjectDocument | undefined {
  try {
    return applyProjectCommand(project, catalog, command);
  } catch (error) {
    if (error instanceof ProjectCommandContractError) return undefined;
    throw error;
  }
}

/** Removes the last authored action of each room, as the user's removal command does. */
function withoutLastActions(
  catalog: Catalog,
  project: ProjectDocument,
  biomeKey: string,
  occurrenceIds: Iterable<string>,
): ProjectDocument | undefined {
  let current: ProjectDocument | undefined = project;
  const biome = createBiomeAddress(project.route.routeKey, biomeKey);
  for (const occurrenceId of occurrenceIds) {
    const occurrence: RoomOccurrence | undefined = current?.route.biomes
      .find((plan) => plan.biomeKey === biomeKey)
      ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
    const last: RoomActionReference | undefined = occurrence?.roomActions.order.at(-1);
    if (current === undefined || occurrence === undefined || last === undefined) continue;
    current =
      commanded(catalog, current, {
        kind: 'RemoveRoomAction',
        action: createRoomActionAddress(biome, occurrence.occurrenceId, roomActionKey(last)),
      }) ?? current;
  }
  return current === project ? undefined : current;
}

interface WalkedRoom {
  readonly biomeIndex: number;
  readonly origin: OccurrenceAddress;
  /** The sequence of the room's first preparation: its start. */
  readonly start: number;
  /** The occurrences of its biome first entered after it. */
  readonly later: ReadonlySet<string>;
  /** How the room's door was created: a Hub board or side-room door is created long before a visit enters it. */
  readonly createdAs: string | undefined;
  /** The sequence of the room's door creation, which draws its reward and Fields cages. */
  readonly createdAt: number | undefined;
}

/** Each occurrence the walk entered, at its first preparation, in walk order. */
function walkedRooms(evaluation: ProjectEvaluation): readonly WalkedRoom[] {
  return evaluation.route.biomes.flatMap((biome, biomeIndex) => {
    if (!('history' in biome)) return [];
    const prepared = new Map<string, { origin: OccurrenceAddress; start: number }>();
    for (const event of biome.history.events)
      if (
        event.kind === 'roomPrepared' &&
        event.origin.kind === 'occurrence' &&
        !prepared.has(event.origin.occurrenceId)
      )
        prepared.set(event.origin.occurrenceId, { origin: event.origin, start: event.sequence });
    const entered = new Set(
      biome.history.ledgers.roomAppearances.flatMap((appearance) =>
        appearance.origin.kind === 'occurrence' && appearance.origin.biomeKey === biome.biomeKey
          ? [appearance.origin.occurrenceId as string]
          : [],
      ),
    );
    const created = new Map(
      biome.history.events.flatMap((event) =>
        event.kind === 'roomCreated' && event.origin.kind === 'occurrence'
          ? [[event.origin.occurrenceId as string, event] as const]
          : [],
      ),
    );
    const rooms = [...prepared.values()].filter(({ origin }) => entered.has(origin.occurrenceId));
    return rooms.map(({ origin, start }, index) =>
      Object.freeze({
        biomeIndex,
        origin,
        start,
        later: new Set(rooms.slice(index + 1).map((room) => room.origin.occurrenceId as string)),
        createdAs: created.get(origin.occurrenceId)?.source,
        createdAt: created.get(origin.occurrenceId)?.sequence,
      }),
    );
  });
}

/** Everything the walk published before `room`'s start, comparable by value. */
function upstreamOf(evaluation: ProjectEvaluation, room: WalkedRoom): unknown {
  const biomes = evaluation.route.biomes;
  const biome = biomes[room.biomeIndex];
  if (biome === undefined || !('history' in biome)) return 'room biome not walked';
  return {
    earlierBiomes: biomes.slice(0, room.biomeIndex).map((earlier) => ({
      status: [earlier.authoring, earlier.validity],
      findings: earlier.findings,
      events: 'history' in earlier ? earlier.history.events : [],
      snapshots: 'rewards' in earlier ? earlier.rewards.runStateSnapshots : [],
    })),
    events: biome.history.events.filter((event) => event.sequence < room.start),
    // The walk still reaches the room's start: no finding before it stops the walk sooner.
    start: biome.history.events.find((event) => event.sequence === room.start),
    stoppedBefore:
      biome.history.events.at(-1)!.sequence < room.start ? (biome.issue ?? 'no issue') : 'reached',
    // The biome's findings that sit before the room's start: a walk that reaches the start
    // holds none, since only the first blocking region's findings are kept.
    findingsBefore: biome.history.events.at(-1)!.sequence < room.start ? biome.findings : [],
    snapshots:
      'rewards' in biome
        ? biome.rewards.runStateSnapshots.filter(
            (snapshot) => snapshot.historySequence < room.start,
          )
        : [],
  };
}

/** A resource family the room hosts that the plan has not placed. */
function hostedUnplaced(
  catalog: Catalog,
  project: ProjectDocument,
  origin: OccurrenceAddress,
): ResourceFamily | undefined {
  const gameName = project.route.biomes
    .find((plan) => plan.biomeKey === origin.biomeKey)
    ?.topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === origin.occurrenceId,
    )?.gameName;
  return catalog.rooms.byKey[gameName ?? '']?.resourcePointSupport.families.find(
    (family) => project.route.resourcePlacements[family] === null,
  );
}

/** Each drawn reward offer of a biome's rooms: their own and each Fields cage's. */
function biomeOffers(project: ProjectDocument, biomeKey: string): readonly ResolvedRewardOffer[] {
  return (
    project.route.biomes.find((plan) => plan.biomeKey === biomeKey)?.topology?.occurrences ?? []
  ).flatMap((occurrence) => {
    const state = occurrence.state;
    if (state.kind === 'fieldsCombat')
      return Object.values(state.cages).flatMap((cage) => (cage === null ? [] : [cage.offer]));
    return 'reward' in state && state.reward !== null ? [state.reward.offer] : [];
  });
}

/**
 * The room's door reward, or its first Fields cage, replaced by another offer of a
 * type its biome draws that the candidate query finds legal there: a stale draw
 * would then differ only where the walk reads it, not in a finding.
 */
function withOtherDoorOffer(
  catalog: Catalog,
  base: ProjectEvaluationAssembly,
  origin: OccurrenceAddress,
  kind: 'incomingReward' | 'cageOffer',
): ProjectDocument | undefined {
  const project = base.project;
  const occurrence = project.route.biomes
    .find((plan) => plan.biomeKey === origin.biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === origin.occurrenceId);
  const state = occurrence?.state;
  if (state === undefined) return undefined;
  const biome = createBiomeAddress(project.route.routeKey, origin.biomeKey);
  let current: ResolvedRewardOffer;
  let replace: (value: ResolvedRewardOffer) => ProjectCommand;
  let legal: (value: ResolvedRewardOffer) => boolean;
  const session = createPreparedProjectCandidateSession(catalog, base);
  const admitted = (evaluation: { readonly kind: string; readonly result?: unknown }) => {
    const result = evaluation.result as
      { readonly supported?: boolean; readonly findings?: readonly unknown[] } | undefined;
    return result?.supported === true && result.findings?.length === 0;
  };
  if (kind === 'cageOffer') {
    if (state.kind !== 'fieldsCombat') return undefined;
    const [slotKey, cage] = Object.entries(state.cages).find(([, cage]) => cage !== null) ?? [];
    if (slotKey === undefined || cage === undefined || cage === null) return undefined;
    const reward = createLocalRewardAddress(biome, origin.occurrenceId, 'cages', slotKey);
    current = cage.offer;
    replace = (value) => ({ kind: 'ReplaceLocalReward', reward, value });
    legal = (value) => admitted(session.evaluate({ kind: 'localReward', reward, value }));
  } else {
    if (!('reward' in state) || state.reward === null) return undefined;
    const reward = createIncomingRewardAddress(biome, origin.occurrenceId);
    current = state.reward.offer;
    replace = (value) => ({ kind: 'ReplaceIncomingReward', reward, value });
    legal = (value) => admitted(session.evaluate({ kind: 'incomingReward', reward, value }));
  }
  const types = new Set(biomeOffers(project, origin.biomeKey).map((offer) => offer.rewardType));
  const tried = new Set([JSON.stringify(current)]);
  for (const type of types)
    for (const offer of locallyValidRewardOffers(catalog.rewards, type)) {
      const key = JSON.stringify(offer);
      if (tried.has(key)) continue;
      tried.add(key);
      if (!legal(offer)) continue;
      const edited = commanded(catalog, project, replace(offer));
      if (edited !== undefined && edited !== project) return edited;
    }
  return undefined;
}

/** Simulation, execution plan and candidate digests of an assembly, without their trees. */
function resumedProducts(catalog: Catalog, assembly: ProjectEvaluationAssembly) {
  const products = assemblyProducts(catalog, assembly);
  return [products.simulation.digest, products.plan.digest, products.candidates.digest];
}

/**
 * A command changing each timed outcome that lands in `room`: a held one is
 * cleared, a missing one written.
 */
function timedOutcomeEdits(evaluation: ProjectEvaluation, room: WalkedRoom): ProjectCommand[] {
  const biome = evaluation.route.biomes[room.biomeIndex];
  if (biome === undefined || !('rewards' in biome)) return [];
  const here = semanticAddressKey(room.origin);
  return [
    ...biome.rewards.steadyGrowthOutcomes
      .filter((outcome) => semanticAddressKey(outcome.owner) === here)
      .map((outcome): ProjectCommand => ({
        kind: 'ReplaceSteadyGrowthTarget',
        outcome: outcome.address,
        targetTraitKey: outcome.targetTraitKey === undefined ? outcome.sourceTraitKey : null,
      })),
    ...biome.rewards.transcendentEmbryoOutcomes
      .filter((outcome) => semanticAddressKey(outcome.owner) === here)
      .map((outcome): ProjectCommand => ({
        kind: 'ReplaceTranscendentEmbryoTransformation',
        outcome: outcome.address,
        value:
          outcome.value === undefined
            ? { blessingKey: 'ChaosElementalBlessing', blessingValues: {} }
            : null,
      })),
  ];
}

/** Deterministic sample for the heavier edits: the first and last rooms and every third between. */
function isSampled(index: number, count: number): boolean {
  return index % 3 === 0 || index === count - 1;
}

const corpus = equivalenceCorpus();
const LATER_BOARD_FLOOR = 100;
const LATER_SIDE_FLOOR = 70;
const OWN_REWARD_FLOOR = 400;
const OWN_CAGE_FLOOR = 20;

type EditKind =
  | 'ownAction'
  | 'laterActions'
  | 'resourceTarget'
  | 'planEnd'
  | 'laterBoardTarget'
  | 'laterSideTarget'
  | 'timedOutcome'
  | 'ownIncomingReward'
  | 'ownCageOffer';
const appliedByKind: Record<EditKind, number> = {
  ownAction: 0,
  laterActions: 0,
  resourceTarget: 0,
  planEnd: 0,
  laterBoardTarget: 0,
  laterSideTarget: 0,
  timedOutcome: 0,
  ownIncomingReward: 0,
  ownCageOffer: 0,
};

describe('upstream precedence', () => {
  afterAll(() => {
    // Every kind of edit is exercised across the corpus, not only refused.
    expect(appliedByKind.ownAction).toBeGreaterThan(700);
    expect(appliedByKind.laterActions).toBeGreaterThan(700);
    expect(appliedByKind.resourceTarget).toBeGreaterThan(800);
    expect(appliedByKind.planEnd).toBeGreaterThan(2600);
    expect(appliedByKind.laterBoardTarget).toBeGreaterThan(LATER_BOARD_FLOOR);
    expect(appliedByKind.laterSideTarget).toBeGreaterThan(LATER_SIDE_FLOOR);
    // The scheduled checkpoint lands seven Steady Growth and four Embryo intervals.
    expect(appliedByKind.timedOutcome).toBeGreaterThanOrEqual(11);
    expect(appliedByKind.ownIncomingReward).toBeGreaterThan(OWN_REWARD_FLOOR);
    expect(appliedByKind.ownCageOffer).toBeGreaterThan(OWN_CAGE_FLOOR);
  });

  it.each(corpus.map((entry) => [entry.name, entry] as const))(
    '%s: edits inside or after a room leave its upstream walk unchanged',
    (_, entry) => {
      const project = entry.project();
      const base = simulateProjectAssembly(entry.catalog, project);
      const fresh = base.evaluation;
      const rooms = walkedRooms(fresh);
      /**
       * The edited plan as settlement evaluates it, continuing the base walk from a room
       * start, checked against a fresh walk on the room's biome and the route's findings;
       * earlier biomes are the base's own, which `upstreamOf` already holds. The sampled
       * own-action edit compares the whole products, candidates and plan included.
       */
      const evaluated = (
        edited: ProjectDocument,
        room: WalkedRoom,
        label: string,
        products = false,
      ) => {
        const resumed = simulateProjectAssembly(entry.catalog, edited, base);
        const scratch = simulateProjectAssembly(entry.catalog, edited);
        if (products)
          expect(resumedProducts(entry.catalog, resumed), `${label} resumed`).toEqual(
            resumedProducts(entry.catalog, scratch),
          );
        else {
          // Later biomes walk from this biome's products, which the comparison holds.
          const from = ({ route, ...evaluation }: ProjectEvaluation) => ({
            ...evaluation,
            biome: route.biomes[room.biomeIndex],
          });
          // Serialized first; the deep comparison only describes a difference.
          if (JSON.stringify(from(resumed.evaluation)) !== JSON.stringify(from(scratch.evaluation)))
            expect(from(resumed.evaluation), `${label} resumed`).toEqual(from(scratch.evaluation));
        }
        return resumed.evaluation;
      };
      const route = createRouteAddress(project.route.routeKey);
      for (const [index, room] of rooms.entries()) {
        const biomeKey = room.origin.biomeKey;
        const planEnd: readonly [EditKind, () => ProjectDocument | undefined] = [
          'planEnd',
          () =>
            commanded(entry.catalog, project, {
              kind: 'ReplacePlanEnd',
              route,
              planEnd: { biomeKey, occurrenceId: room.origin.occurrenceId },
            }),
        ];
        // An unplaced family only: moving a placed target would edit the room it leaves.
        const hosted = hostedUnplaced(entry.catalog, project, room.origin);
        // The plan end is the cheap edit every room takes; the sample takes them all.
        const edits: readonly (readonly [EditKind, () => ProjectDocument | undefined])[] =
          isSampled(index, rooms.length)
            ? [
                [
                  'ownAction',
                  () =>
                    withoutLastActions(entry.catalog, project, biomeKey, [
                      room.origin.occurrenceId,
                    ]),
                ],
                [
                  'laterActions',
                  () => withoutLastActions(entry.catalog, project, biomeKey, room.later),
                ],
                [
                  'resourceTarget',
                  () =>
                    hosted === undefined
                      ? undefined
                      : commanded(entry.catalog, project, {
                          kind: 'ReplaceResourcePlacement',
                          route,
                          family: hosted,
                          value: { biomeKey, occurrenceId: room.origin.occurrenceId },
                        }),
                ],
                planEnd,
              ]
            : [planEnd];
        // Each timed outcome landing in the room, written or changed there: it reaches nothing earlier.
        const timedOutcomes: readonly (readonly [EditKind, () => ProjectDocument | undefined])[] =
          timedOutcomeEdits(fresh, room).map(
            (command) =>
              ['timedOutcome', () => commanded(entry.catalog, project, command)] as const,
          );
        const expected = upstreamOf(fresh, room);
        for (const [kind, edit] of [...edits, ...timedOutcomes]) {
          const edited = edit();
          if (edited === undefined) continue;
          appliedByKind[kind] += 1;
          const label = `${semanticAddressKey(room.origin)} with ${kind}`;
          // The whole products, candidates and plan included, for the sampled own-action edit.
          const evaluation = evaluated(edited, room, label, kind === 'ownAction');
          expect(upstreamOf(evaluation, room), label).toEqual(expected);
        }
        if (!isSampled(index, rooms.length)) continue;
        // The room's door reward and its Fields cages are drawn when its door is created,
        // before its start: the edit settles from an earlier start, and everything before
        // the door's creation stays.
        const creation =
          room.createdAt === undefined ? undefined : { ...room, start: room.createdAt };
        for (const kind of ['ownIncomingReward', 'ownCageOffer'] as const) {
          const edited = withOtherDoorOffer(
            entry.catalog,
            base,
            room.origin,
            kind === 'ownIncomingReward' ? 'incomingReward' : 'cageOffer',
          );
          if (edited === undefined) continue;
          appliedByKind[kind] += 1;
          const label = `${semanticAddressKey(room.origin)} with ${kind}`;
          const evaluation = evaluated(edited, room, label);
          if (creation !== undefined)
            expect(upstreamOf(evaluation, creation), label).toEqual(upstreamOf(fresh, creation));
        }
        // A target on a Hub board or side room a later visit enters, alone and with the
        // plan ending here: neither may move anything before this room's start.
        for (const [kind, createdAs] of [
          ['laterBoardTarget', 'hubTarget'],
          ['laterSideTarget', 'localVisit'],
        ] as const) {
          const host = rooms
            .slice(index + 1)
            .find(
              (later) =>
                later.biomeIndex === room.biomeIndex &&
                later.createdAs === createdAs &&
                hostedUnplaced(entry.catalog, project, later.origin) !== undefined,
            );
          if (host === undefined) continue;
          const targeted = commanded(entry.catalog, project, {
            kind: 'ReplaceResourcePlacement',
            route,
            family: hostedUnplaced(entry.catalog, project, host.origin)!,
            value: { biomeKey, occurrenceId: host.origin.occurrenceId },
          });
          if (targeted === undefined) continue;
          const ended = commanded(entry.catalog, targeted, {
            kind: 'ReplacePlanEnd',
            route,
            planEnd: { biomeKey, occurrenceId: room.origin.occurrenceId },
          });
          appliedByKind[kind] += 1;
          for (const [label, edited] of [
            ['alone', targeted],
            ['with the plan ending here', ended],
          ] as const) {
            if (edited === undefined) continue;
            const message = `${semanticAddressKey(room.origin)} with ${kind} on ${host.origin.occurrenceId} ${label}`;
            expect(upstreamOf(evaluated(edited, room, message), room), message).toEqual(expected);
          }
        }
      }
    },
  );
});
