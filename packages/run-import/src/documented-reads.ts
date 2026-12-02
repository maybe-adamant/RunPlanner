import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { RecordOccurrences } from './occurrences';
import type { RecordView, RoomView } from './room-view';
import type { RunRecordDoor, RunRecordSpell, RunRecordTraitScreen } from './run-record/model';

/**
 * An answerer read a record room outside its turn's room fence: an importer
 * gap, which leaves the question unanswered.
 */
export class RoomFenceViolation extends Error {
  constructor(
    readonly roomIndex: number,
    readonly turn: number,
  ) {
    super(`record room ${roomIndex} is outside turn ${turn}'s room fence`);
    this.name = 'RoomFenceViolation';
  }
}

/**
 * The record rooms a turn reads. A room is solved from its own facts and its
 * exit observation; beyond them a turn reads only the documented pairs, the
 * named earlier reads and the named look-aheads below, each for the need its
 * comment states. The room fence architecture test admits record access only
 * here and in the walk.
 */
export class DocumentedReads {
  constructor(
    private readonly catalog: Catalog,
    private readonly view: RecordView,
    private readonly occurrences: RecordOccurrences,
    private readonly turn: () => number,
  ) {}

  /** A record room the turn reads whole: its own room or a documented pair. */
  room(index: number): RoomView {
    if (!this.readable(index)) throw new RoomFenceViolation(index, this.turn());
    return this.view.room(index);
  }

  /**
   * The occurrence's record visits the turn reads whole, oldest first. Its
   * other visits are left out, not refused: each is read in its own turn.
   */
  visits(occurrenceId: string): readonly RoomView[] {
    return this.occurrences
      .visitsOf(occurrenceId)
      .filter((index) => this.readable(index))
      .map((index) => this.view.room(index));
  }

  /**
   * The documented pairs. A Hub board stay reads the main room it sends to,
   * its exit, whole: the board's question is where to go next. A Hub main
   * room's visits read its stay whole, its side rooms and its return, from
   * the board that sent it to the board it returns to: where to go next lives
   * on the main room's occurrence, so its side rooms answer its questions. A
   * side room reads only its own room.
   */
  private readable(index: number): boolean {
    const turn = this.turn();
    if (index === turn) return true;
    const biomeKey = this.occurrences.biomeOfRoom[turn]!;
    if (this.occurrences.biomeOfRoom[index] !== biomeKey) return false;
    const boards = this.occurrences.boardVisits(biomeKey);
    if (boards.includes(turn)) return index === turn + 1 && this.mainRoom(index);
    const sentFrom = boards.filter((board) => board < turn).at(-1);
    if (
      sentFrom === undefined ||
      !this.mainRoom(sentFrom + 1) ||
      this.occurrences.occurrenceOf(turn) !== this.occurrences.occurrenceOf(sentFrom + 1)
    )
      return false;
    // A main room leaves only to its side rooms and back to its board, so a
    // stay the record ends in runs to the record's last room.
    const returnsTo = boards.find((board) => board > turn) ?? this.view.run.roomCount;
    return index > sentFrom && index < returnsTo;
  }

  /** Whether a record room is one of its Hub's main rooms. */
  private mainRoom(index: number): boolean {
    const progression =
      this.catalog.biomeLayouts.byKey[this.occurrences.biomeOfRoom[index] ?? '']?.progression;
    const name = index < this.view.run.roomCount ? this.view.room(index).room.name : undefined;
    return (
      progression?.kind === 'hub' && progression.slots.some((slot) => slot.roomGameName === name)
    );
  }

  // Named earlier reads.

  /**
   * The Spell snapshot in force before a room: the latest earlier one. The
   * record saves the slotted Spell and its Path of Stars tree only in the room
   * where either changed, and no entry save holds the tree.
   */
  spellSnapshotBefore(roomIndex: number): RunRecordSpell | undefined {
    for (let index = roomIndex - 1; index >= 0; index -= 1) {
      const spell = this.view.room(index).room.spell;
      if (spell !== undefined) return spell;
    }
    return undefined;
  }

  /**
   * The Hub board stay before a restored one: a restored stay's press starts
   * from the slot offer that stay saved, which the restored stay's own save
   * no longer shows.
   */
  previousBoardStay(roomIndex: number): RoomView | undefined {
    const boards = this.occurrences.boardVisits(this.occurrences.biomeOfRoom[roomIndex] ?? '');
    const previous = boards.filter((board) => board < roomIndex).at(-1);
    return previous === undefined ? undefined : this.view.room(previous);
  }

  /**
   * The doors of a Hub's first board stay: they hold each main room's first
   * reward draw, which a later stay's press redraws.
   */
  firstBoardDoors(biomeKey: string): readonly RunRecordDoor[] | undefined {
    const first = this.occurrences.boardVisits(biomeKey)[0];
    return first === undefined ? undefined : this.view.room(first).room.doors;
  }

  /**
   * A Hub's board stays through the turn: its one fountain may have been
   * used at any of them.
   */
  boardStaysThrough(biomeKey: string): readonly RoomView[] {
    return this.occurrences
      .boardVisits(biomeKey)
      .filter((board) => board <= this.turn())
      .map((board) => this.view.room(board));
  }

  // Named look-aheads: provisional, pending the owner's decision. Each answers
  // a question the engine asks before the later room is reached.

  /**
   * A Trial's trait screens, read when its door's reward is answered. The
   * door's reward names which god is chosen, and the engine asks it at the
   * source's door batch; the record shows the choice only as the Trial room's
   * first screen.
   */
  trialScreens(enteredIndex: number): readonly RunRecordTraitScreen[] {
    return this.view.room(enteredIndex).room.traitScreens;
  }
}
