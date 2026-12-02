import { recordedEntryStates, type RecordedEntryState } from './conformance';
import type {
  RunRecord,
  RunRecordHistory,
  RunRecordIdentity,
  RunRecordLoadout,
  RunRecordOutcome,
  RunRecordRoom,
  RunRecordRoute,
} from './run-record/model';

/**
 * What leaving a room observes of the next one: the room it entered, its
 * reward, its Fields cages and the entry save written on the way in.
 */
export interface RoomExit {
  readonly name: string;
  readonly reward: RunRecordRoom['reward'];
  readonly fields: RunRecordRoom['fields'];
  readonly entry: RunRecordRoom['entry'];
  /** The next room's entry save with the record's deltas folded in. */
  readonly entryState: RecordedEntryState;
}

/** The facts one record room is solved from: its own record room, its entry state and its exit observation. */
export interface RoomView {
  readonly index: number;
  readonly room: RunRecordRoom;
  /** The room's own entry save with the record's deltas folded in. */
  readonly entryState: RecordedEntryState;
  /** Absent for the record's last room. */
  readonly exit: RoomExit | undefined;
}

/** The run-level facts every room may read: fixed before the first room or by the run's end. */
export interface RunFacts {
  readonly identity: RunRecordIdentity;
  readonly route: RunRecordRoute;
  readonly outcome: RunRecordOutcome;
  readonly loadout: RunRecordLoadout;
  readonly history: RunRecordHistory | undefined;
  readonly roomCount: number;
}

/** A record read room by room, each room through its own facts. */
export class RecordView {
  readonly run: RunFacts;
  private readonly entryStates: readonly RecordedEntryState[];
  private readonly views = new Map<number, RoomView>();

  constructor(private readonly record: RunRecord) {
    this.entryStates = recordedEntryStates(record);
    this.run = Object.freeze({
      identity: record.run,
      route: record.route,
      outcome: record.outcome,
      loadout: record.loadout,
      history: record.history,
      roomCount: record.rooms.length,
    });
  }

  /** The facts of one record room, for the walk; answerers read rooms through `DocumentedReads`. */
  room(index: number): RoomView {
    const cached = this.views.get(index);
    if (cached !== undefined) return cached;
    const room = this.record.rooms[index];
    if (room === undefined) throw new RangeError(`no record room ${index}`);
    const next = this.record.rooms[index + 1];
    const facts: RoomView = Object.freeze({
      index,
      room,
      entryState: this.entryStates[index]!,
      exit:
        next === undefined
          ? undefined
          : Object.freeze({
              name: next.name,
              reward: next.reward,
              fields: next.fields,
              entry: next.entry,
              entryState: this.entryStates[index + 1]!,
            }),
    });
    this.views.set(index, facts);
    return facts;
  }

  /** Every record room's facts, in order: the walk's end-of-run reports read them all. */
  everyRoom(): readonly RoomView[] {
    return this.record.rooms.map((_room, index) => this.room(index));
  }
}
