import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  roomActionKey,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { projectFromRunRecord, RunImportWalk } from '../src/import';
import { chooseRoomSequence, roomSearchEntries, searchRoomMoves } from '../src/room-moves';
import type { RunRecord } from '../src/run-record';
import { fixture, occurrence, throughRoom, withoutShrinePlay } from './support/run-import';

/** A walk standing on `project` at a room's turn, its record's occurrences bound as the import binds them. */
function walkOn(record: RunRecord, project: ProjectDocument, roomIndex: number): RunImportWalk {
  const walk = new RunImportWalk(catalog, record, simulateProjectAssembly(catalog, project), []);
  walk.occurrences.bindEngineOccurrences(project);
  walk.standAt(roomIndex);
  return walk;
}

/** The project with an occurrence's rows of the given kinds removed: the room as if not yet played. */
function without(
  project: ProjectDocument,
  biomeKey: string,
  occurrenceId: string,
  kinds: readonly RoomActionReference['kind'][],
): ProjectDocument {
  const biome = createBiomeAddress(project.route.routeKey, biomeKey);
  return occurrence(project, occurrenceId)
    .roomActions.order.filter((action) => kinds.includes(action.kind))
    .reduce(
      (document, action) =>
        applyProjectCommand(
          document,
          catalog,
          // A Well purchase is taken back by its own command.
          action.kind === 'purchaseStygianWellOffer'
            ? {
                kind: 'SetStygianWellPurchase',
                occurrence: createOccurrenceAddress(biome, createOccurrenceId(occurrenceId)),
                generationKey: action.generationKey,
                purchased: false,
              }
            : {
                kind: 'RemoveRoomAction',
                action: createRoomActionAddress(
                  biome,
                  createOccurrenceId(occurrenceId),
                  roomActionKey(action),
                ),
              },
        ),
      project,
    );
}

describe('the room search over a real room', () => {
  // The abandoned Underworld capture through H_PostBoss01, judged by I_Intro's entry save.
  const record = throughRoom(fixture('underworld-933-abandoned'), 32);
  let project: ProjectDocument;
  beforeAll(() => {
    project = projectFromRunRecord(catalog, record).project;
  });

  it('drops a state another order of the same moves reached, guessing no order', () => {
    // H_PostBoss01 (room 32) before its fountain and rack uses and its Well purchase: without
    // stamps to order them, the orders reach one state, and the later ones are dropped. They
    // permute independent actions to one outcome, so no order is guessed.
    const entered = without(project, 'H', postbossOf(project), [
      'useFountain',
      'interactKeepsakeRack',
      'purchaseStygianWellOffer',
    ]);
    const search = searchRoomMoves(walkOn(record, entered, 32).context, 32, { stampOrder: false });
    expect(search.repeated).toBeGreaterThan(0);
    expect(search.reordered.size).toBe(0);
    expect(search.leaves.some((leaf) => leaf.accepted && leaf.counted)).toBe(true);
    const room = createOccurrenceAddress(
      createBiomeAddress('Underworld', 'H'),
      createOccurrenceId(postbossOf(project)),
    );
    expect(
      roomSearchEntries(room, search, chooseRoomSequence(search.leaves)).filter(
        (entry) => entry.area === 'roomActionOrder',
      ),
    ).toEqual([]);
  });

  it('judges each order of the same moves when repeated states are kept', () => {
    // The second pass of a room no first order fits: the later order is judged too.
    const entered = without(project, 'H', postbossOf(project), [
      'useFountain',
      'interactKeepsakeRack',
      'purchaseStygianWellOffer',
    ]);
    const search = searchRoomMoves(walkOn(record, entered, 32).context, 32, {
      stampOrder: false,
      dedupe: false,
    });
    expect(search.repeated).toBe(0);
    const orders = search.leaves
      .filter((leaf) => leaf.accepted && leaf.counted)
      .map((leaf) => leaf.steps.flatMap((step) => (step.op === 'apply' ? [step.label] : [])));
    expect(new Set(orders.map((order) => JSON.stringify(order))).size).toBeGreaterThan(1);
  });

  it('stops at its node guard and says so', () => {
    const entered = without(project, 'H', postbossOf(project), [
      'useFountain',
      'interactKeepsakeRack',
      'purchaseStygianWellOffer',
    ]);
    expect(searchRoomMoves(walkOn(record, entered, 32).context, 32, { limit: 1 })).toMatchObject({
      nodes: 1,
      capped: true,
    });
  });

  it('reports a room whose search reached the budget, and the import goes on past it', () => {
    const searched: number[] = [];
    const imported = projectFromRunRecord(catalog, throughRoom(fixture('underworld-1049'), 12), {
      limit: 6,
      onRoomSearch: (roomIndex) => searched.push(roomIndex),
    });
    const capped = imported.report.entries.filter((entry) => entry.reason === 'searchCapped');
    // F_PostBoss01 (room 13) also plays its fountain, rack and two Well purchases.
    expect(capped.map((entry) => [entry.area, entry.record?.roomIndex])).toEqual([
      ['roomActionOrder', 8],
      ['roomActionOrder', 13],
    ]);
    expect(imported.kind).toBe('complete');
    expect(searched).toEqual([...Array(14).keys()]);
    expect(imported.report.rooms?.[8]).toMatchObject({ verdict: 'accepted' });
  });

  it("judges the pickups a sequence takes against the room's recorded uses", () => {
    // G_Combat09 (room 21) before its reward is picked up: the record used it. Had it not, the
    // required pickup is still taken, and the sequence no longer does what the record counts.
    const entered = without(project, 'G', 'G-r21', ['interactIncomingReward']);
    const taken = searchRoomMoves(walkOn(record, entered, 21).context, 21);
    expect(taken.leaves[0]).toMatchObject({ accepted: true, counted: true, uncounted: [] });
    const unused: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 21
          ? {
              ...room,
              uses: Object.fromEntries(
                Object.entries(room.uses).filter(([name]) => name !== 'MaxManaDrop'),
              ),
            }
          : room,
      ),
    };
    const overused = searchRoomMoves(walkOn(unused, entered, 21).context, 21);
    expect(overused.leaves.every((leaf) => !leaf.counted)).toBe(true);
    expect(overused.leaves[0]?.uncounted).toEqual([{ area: 'reward', count: 1 }]);
  });
});

/** The Postboss occurrence H's Boss links to. */
function postbossOf(project: ProjectDocument): string {
  const biome = project.route.biomes.find((entry) => entry.biomeKey === 'H');
  const found = biome?.topology?.occurrences.find((entry) => entry.gameName === 'H_PostBoss01');
  if (found === undefined) throw new Error('missing H_PostBoss01');
  return found.occurrenceId;
}

describe("the room search over a Hermes Shrine's purchases", () => {
  // The Surface capture's O_Reprieve01 (room 24): its first item bought delayed, its third
  // bought and rushed, a Hermes boon delivered in the room.
  const record = throughRoom(fixture('surface'), 24);
  let project: ProjectDocument;
  beforeAll(() => {
    project = projectFromRunRecord(catalog, record).project;
  });

  it('drops a state another order of the same purchases reached', () => {
    const shrine = record.rooms[24]!.name;
    const occurrenceId = project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((candidate) => candidate.gameName === shrine)!.occurrenceId;
    const entered = withoutShrinePlay(project, occurrenceId);
    // Without stamps to order them, buying the third item before or after the first reaches
    // one state: the second order is dropped, whichever purchase came first. (The room's
    // conversion stands from the walk, so no play counts it.)
    const search = searchRoomMoves(walkOn(record, entered, 24).context, 24, { stampOrder: false });
    expect(search.repeated).toBeGreaterThan(0);
    // Each state the room can be left in is judged once.
    const judged = search.leaves.map((leaf) => leaf.visible);
    expect(new Set(judged).size).toBe(judged.length);
    expect(search.leaves.some((leaf) => leaf.accepted)).toBe(true);
  });
});
