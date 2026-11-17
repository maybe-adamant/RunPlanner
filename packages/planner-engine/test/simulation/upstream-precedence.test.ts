import { afterAll, describe, expect, it } from 'vitest';

import {
  applyProjectCommand,
  createBiomeAddress,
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
import { simulateProject, type ProjectEvaluation } from '@run-planner/engine/simulation';
import type { Catalog } from '@run-planner/engine/catalog-schema';

import { equivalenceCorpus } from '../equivalence/corpus';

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
    const rooms = [...prepared.values()].filter(({ origin }) => entered.has(origin.occurrenceId));
    return rooms.map(({ origin, start }, index) =>
      Object.freeze({
        biomeIndex,
        origin,
        start,
        later: new Set(rooms.slice(index + 1).map((room) => room.origin.occurrenceId as string)),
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
    snapshots:
      'rewards' in biome
        ? biome.rewards.runStateSnapshots.filter(
            (snapshot) => snapshot.historySequence < room.start,
          )
        : [],
  };
}

/** Deterministic sample for the heavier edits: the first and last rooms and every third between. */
function isSampled(index: number, count: number): boolean {
  return index % 3 === 0 || index === count - 1;
}

const corpus = equivalenceCorpus();

type EditKind = 'ownAction' | 'laterActions' | 'resourceTarget' | 'planEnd';
const appliedByKind: Record<EditKind, number> = {
  ownAction: 0,
  laterActions: 0,
  resourceTarget: 0,
  planEnd: 0,
};

describe('upstream precedence', () => {
  afterAll(() => {
    // Every kind of edit is exercised across the corpus, not only refused.
    expect(appliedByKind.ownAction).toBeGreaterThan(700);
    expect(appliedByKind.laterActions).toBeGreaterThan(700);
    expect(appliedByKind.resourceTarget).toBeGreaterThan(800);
    expect(appliedByKind.planEnd).toBeGreaterThan(2600);
  });

  it.each(corpus.map((entry) => [entry.name, entry] as const))(
    '%s: edits inside or after a room leave its upstream walk unchanged',
    (_, entry) => {
      const project = entry.project();
      const fresh = simulateProject(entry.catalog, project);
      const rooms = walkedRooms(fresh);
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
        const hosted = entry.catalog.rooms.byKey[
          project.route.biomes
            .find((plan) => plan.biomeKey === biomeKey)
            ?.topology?.occurrences.find(
              (occurrence) => occurrence.occurrenceId === room.origin.occurrenceId,
            )?.gameName ?? ''
        ]?.resourcePointSupport.families.find(
          (family) => project.route.resourcePlacements[family] === null,
        );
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
        const expected = upstreamOf(fresh, room);
        for (const [kind, edit] of edits) {
          const edited = edit();
          if (edited === undefined) continue;
          appliedByKind[kind] += 1;
          const evaluation = simulateProject(entry.catalog, edited);
          expect(
            upstreamOf(evaluation, room),
            `${semanticAddressKey(room.origin)} with ${kind}`,
          ).toEqual(expected);
        }
      }
    },
  );
});
