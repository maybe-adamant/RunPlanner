import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { RecordOccurrences } from './occurrences';
import type { RecordView, RoomView } from './room-view';
import type {
  RunRecordSpell,
  RunRecordTraitAcquisition,
  RunRecordTraitScreen,
} from './run-record/model';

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
    if (!this.readable(index))
      throw new RangeError(`record room ${index} is outside turn ${this.turn()}'s room fence`);
    return this.view.room(index);
  }

  /** The occurrence's record visits the turn reads whole, oldest first. */
  visits(occurrenceId: string): readonly RoomView[] {
    return this.occurrences
      .visitsOf(occurrenceId)
      .filter((index) => this.readable(index))
      .map((index) => this.view.room(index));
  }

  /**
   * The documented pairs. A Hub board stay reads the main room it sends to,
   * its exit, whole: the board's question is where to go next. A Hub main
   * room's stay reads its side rooms and its return whole, from the board
   * that sent it to the board it returns to: where to go next lives on the
   * main room's occurrence, so its side rooms answer its questions.
   */
  private readable(index: number): boolean {
    const turn = this.turn();
    if (index === turn) return true;
    const biomeKey = this.occurrences.biomeOfRoom[turn]!;
    if (this.occurrences.biomeOfRoom[index] !== biomeKey) return false;
    const boards = this.occurrences.boardVisits(biomeKey);
    if (boards.includes(turn)) return index === turn + 1 && this.mainRoom(index);
    const sentFrom = boards.filter((board) => board < turn).at(-1);
    if (sentFrom === undefined || !this.mainRoom(sentFrom + 1)) return false;
    const returnsTo = boards.find((board) => board > turn) ?? Infinity;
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
   * A Hub's first board stay: its doors hold each main room's first reward
   * draw, which a later stay's press redraws.
   */
  firstBoardStay(biomeKey: string): RoomView | undefined {
    const first = this.occurrences.boardVisits(biomeKey)[0];
    return first === undefined ? undefined : this.view.room(first);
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

  /**
   * A Hub main room entered from a board stay, and that board: the engine
   * asks every open slot's reward at the Hub's first board stay, while the
   * record names it on the room as entered, from whichever stay entered it.
   */
  hubMainRoomEntry(enteredIndex: number): {
    readonly room: RoomView;
    readonly board: RoomView;
  } {
    return { room: this.view.room(enteredIndex), board: this.view.room(enteredIndex - 1) };
  }

  /**
   * The traits a biome start's record room acquired, for the keepsake an Echo
   * replays there: the engine asks what the replayed keepsake granted before
   * the walk reaches that room, and the record shows the grant only in it.
   */
  echoReplayTraits(roomIndex: number): readonly RunRecordTraitAcquisition[] {
    return this.view.room(roomIndex).room.traits.acquired;
  }
}
