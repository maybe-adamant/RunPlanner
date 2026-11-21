import { beforeAll, describe, expect, it, vi } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { RunImport } from '../src/import';
import type { ComposedRoom } from './support/composed-rooms';
import { importObservingLateEdits, type LateEdit } from './support/late-edits';
import {
  enteredRooms,
  fixture,
  mismatchLines,
  occurrence,
  withNemesisBet,
} from './support/run-import';

const composed = vi.hoisted((): ComposedRoom[] => []);
vi.mock('../src/room-moves', async (original) =>
  (await import('./support/composed-rooms')).observeComposedRooms(await original(), composed),
);

describe('run import of an Underworld victory with a Pickaxe beside an Exorcism in F_Story01', () => {
  // The capture predates the recorded kill race of G_Combat14's Nemesis combat, so the test states it.
  const record = withNemesisBet(fixture('underworld-1020'), 20, 'win');
  let imported: RunImport;
  let late: readonly LateEdit[];
  beforeAll(() => {
    ({ imported, late } = importObservingLateEdits(catalog, record));
  });

  it('completes with every room accepted and nothing refused', () => {
    expect(record.rooms[4]!.name).toBe('F_Combat19');
    expect(record.rooms[5]!.name).toBe('F_Story01');
    expect(imported.kind).toBe('complete');
    expect(enteredRooms(imported.project)).toEqual(record.rooms.map((room) => room.name));
    expect(mismatchLines(imported.report)).toEqual([]);
    expect(late).toEqual([]);
    expect(
      imported.report.entries.filter(
        (entry) => entry.reason === 'refused' || entry.reason === 'stopped',
      ),
    ).toEqual([]);
    const rooms = imported.report.rooms!;
    const last = record.rooms.length - 1;
    expect(rooms.slice(0, last).map((room) => [room.roomIndex, room.verdict])).toEqual(
      record.rooms.slice(0, last).map((_, roomIndex) => [roomIndex, 'accepted']),
    );
    expect(rooms[last]).toMatchObject({ verdict: 'unchecked', reason: 'lastRoom' });
  });

  it('composes every room as the play its search judged', () => {
    expect(composed.filter((room) => !room.judged)).toEqual([]);
    // H_Combat08's Athena is read at its first cage the engine admits, Cage01: collecting the
    // room then takes her talk before the second cage; its three optional rewards are recorded uses.
    const room = occurrence(imported.project, 'H-r26');
    expect(room.encounters.gorgonResultByPhase['Cage01']).toMatchObject({
      athenaTriggerConditionMet: true,
    });
    expect(
      room.roomActions.order.filter((reference) => reference.kind === 'interactLocalReward'),
    ).toMatchObject([
      { slotKey: 'cage1' },
      { slotKey: 'cage2' },
      { slotKey: 'optional1' },
      { slotKey: 'optional2' },
      { slotKey: 'optional3' },
    ]);
  });

  it('places the Story room Pickaxe the room after the Exorcism', () => {
    expect(imported.project.route.resourcePlacements).toMatchObject({
      Exorcism: { biomeKey: 'F', occurrenceId: 'F-r4' },
      Pickaxe: { biomeKey: 'F', occurrenceId: 'F-r5' },
    });
  });
});
