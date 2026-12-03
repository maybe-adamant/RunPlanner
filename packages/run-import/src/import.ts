import { recordedPreviousRuns } from './previous-runs';
import {
  assessPublicDreamItinerary,
  createBiomeAddress,
  createLocalVisitOrderAddress,
  createOccurrenceAddress,
  createProjectDocument,
  createRouteAddress,
  createRouteStartKeepsakeSelectionAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type PreviousRuns,
  type ProjectCommand,
  type ProjectDocument,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import { createAuthoringSession, type AuthoringSession } from '@run-planner/engine/authoring';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  collectRequiredItems,
  type ProjectCandidateSession,
  findingsAddedSince,
  planEndAvailability,
  type ProjectEvaluationAssembly,
  simulateProjectAssembly,
  type SemanticFinding,
  type SettlementFault,
} from '@run-planner/engine/simulation';
import type { RunRecord } from './run-record/model';
import { RecordView, type RoomView, type RunFacts } from './room-view';
import { DocumentedReads, RoomFenceViolation } from './documented-reads';
import { answerNemesis, answerNemesisBet } from './nemesis';
import { answerByAcceptance } from './open-questions';
import { occurrenceIdOf, RecordOccurrences, recordHubBoard } from './occurrences';
import type {
  RunImportArea,
  RunImportEnd,
  RunImportReason,
  RunImportReport,
  RunImportReportEntry,
  RunImportRoomAcceptance,
  RunImportStop,
} from './report';
import { answerHub, importPhantomExits, importSideRoomVisits } from './hub';
import { answerTopology } from './topology';
import { answerReward, importTrialPick } from './rewards';
import { answerLevelResolution, answerSteadyGrowth, answerTraitOffer } from './trait-offers';
import { answerArcanaGrant } from './arcana';
import {
  answerCarrierChild,
  importMaxHealthRolls,
  unansweredMaxHealthRolls,
  type MaxHealthRollQuestion,
} from './carrier-children';
import { reportUnplacedDispositions } from './dispositions';
import { answerRequiredPlacement } from './actions';
import { backfillMenace } from './encounters';
import { answerCommerce, importCommerce } from './commerce';
import {
  answerFeatures,
  importFeatures,
  importKeepsakeRacks,
  recordedHexTree,
  reportDenialBans,
} from './features';
import { answerFields, importFieldsPoints, importFieldsRooms } from './fields';
import { answerWheels, importWheels } from './wheels';
import { composeRoom, type RoomSearchOptions } from './room-moves';
import { areaOfFinding, areaOfOwner, isQuestionFinding } from './areas';
import { readOverview } from './overview';
import { importChallengeSwitches, reportUndecidedSwitch } from './challenge-switches';
import { importLockedDoors } from './locked-doors';
import { routeKeyForRecord } from './vocabulary';
import {
  compareEntrySaves,
  entrySaves,
  entrySnapshot,
  mismatchEntries,
  type EntrySaves,
} from './conformance';
import { judgeRoom, judgeRooms } from './acceptance';
import {
  importRerolls,
  unplacedStoreScreenRerolls,
  unreachedRerolls,
  unsupportedScreenRerolls,
} from './rerolls';

/**
 * A complete import settles every question; a stopped one ends its plan before
 * the question nothing could settle. Either way the report lists every value
 * the record did not answer exactly, the stop included.
 */
export type RunImport =
  | {
      readonly kind: 'complete';
      readonly project: ProjectDocument;
      readonly report: RunImportReport;
    }
  | {
      readonly kind: 'stopped';
      readonly project: ProjectDocument;
      readonly report: RunImportReport;
      readonly stop: RunImportStop;
    };

/** Rooms the assessment has entered; an earlier stop shrinks them. */
const enteredRoomCount = (assembly: ProjectEvaluationAssembly) =>
  assembly.evaluation.route.biomes.reduce(
    (count, biome) => count + ('history' in biome ? biome.history.rooms.length : 0),
    0,
  );

/** The record fact that a room search composed an occurrence. */
const composedKey = (occurrenceId: string) => `roomComposed:${occurrenceId}`;

/** The record fact that a room search finished composing an occurrence. */
const solvedKey = (occurrenceId: string) => `roomSolved:${occurrenceId}`;

/** Choices one question may take; one it keeps surviving cannot be settled. */
const MAX_CHOICES_PER_ISSUE = 3;

/**
 * How a question was answered: itself, or another of its room's first while it
 * waits; `waits` when it waits on the walk and no other question was answered.
 * One still waiting when it is settled is reported `notInRecord`: the record
 * did not answer it, unlike an answer the record contradicts, which is refused.
 */
export type RunImportAnswer = false | 'answered' | 'another' | 'waits';

/** What each area's answerer borrows from the import walk. */
export interface RunImportContext {
  readonly catalog: Catalog;
  /** The run-level facts every room may read. */
  readonly runFacts: RunFacts;
  /**
   * The facts of a record room the turn reads whole: its own room, or one of
   * the documented pair (`DocumentedReads`); any other room throws.
   */
  readonly roomOf: (roomIndex: number) => RoomView;
  /** The facts of the record room whose turn it is. */
  readonly turnRoom: () => RoomView;
  /**
   * The facts of each of an occurrence's record visits the turn reads whole,
   * oldest first. A Hub main room's later visits in the same stay, its side
   * rooms' returns, are among them: its room search composes all of them.
   */
  readonly visitRooms: (occurrenceId: string) => readonly RoomView[];
  /** The named reads past the turn's own room, its exit and the documented pair. */
  readonly documented: DocumentedReads;
  readonly occurrences: RecordOccurrences;
  readonly assembly: () => ProjectEvaluationAssembly;
  readonly candidates: () => ProjectCandidateSession;
  /** Applies one command through edit settlement; false when it is refused or changes nothing. */
  readonly apply: (command: ProjectCommand) => boolean;
  /**
   * Collects every required item live in an entered room through the engine's
   * collection, as playing forward would; false when it placed nothing.
   */
  readonly collectRequired: (occurrence: OccurrenceAddress) => boolean;
  /**
   * Answers one question from the record, as the walk would: `another` when its
   * answer waits on the walk and another of its room's questions was answered
   * instead, so it is asked again; `waits` when it waits and nothing else was
   * answered; false when the record does not answer it.
   */
  readonly answer: (reason: SemanticFinding) => RunImportAnswer;
  /** Applies one command unless it is refused or adds a finding other than missing input. */
  readonly applyValid: (command: ProjectCommand) => boolean;
  /** Runs several applications as one, kept only when they succeed and stay valid as `applyValid`. */
  readonly transaction: (run: () => boolean) => boolean;
  /**
   * Runs `run` against the plan and then undoes all of it, its authorship,
   * report entries, used record facts, claimed kills, occurrence bindings and
   * withdrawn retractions included, returning its result.
   */
  readonly probe: <Result>(run: () => Result) => Result;
  /**
   * Answers from the record each question the plan asks inside the
   * occurrences `owns` names, as the walk would, until one is not answered;
   * inside `probe` it completes a candidate authoring of a room so the room
   * can be judged.
   */
  readonly settleQuestions: (owns: (occurrenceId: string) => boolean) => void;
  /**
   * Authors the turn's optional record facts the route never asks for, as the
   * walk does before each question and a room search between its moves.
   */
  readonly sweep: () => void;
  /** The record room whose turn it is: only its facts are read and its questions answered. */
  readonly turn: () => number;
  /** Whether the turn's record room is a visit of the occurrence. */
  readonly inTurn: (occurrenceId: string) => boolean;
  /** Whether the occurrence's room search has composed it. */
  readonly composed: (occurrenceId: string) => boolean;
  /** Whether evaluation has entered the occurrence. */
  readonly entered: (occurrenceId: string) => boolean;
  /** Whether an entered occurrence of the turn changed, or was entered, since the previous sweep. */
  readonly pending: (occurrenceId: string) => boolean;
  readonly note: (entry: RunImportReportEntry) => void;
  /** Record facts already authored, so each is used once: screens, encounter phases. */
  readonly used: Set<string>;
  /** Picked max-health rolls waiting for their room's next entry save, by offer and row. */
  readonly maxHealthRolls: Map<string, MaxHealthRollQuestion>;
  /**
   * Judges a record room at its next entry save against the plan as it
   * stands; inside `probe`, it tests a candidate authoring of the room.
   */
  readonly acceptance: (roomIndex: number) => RunImportRoomAcceptance;
  /** Marks that the record answered the current question but the engine refused the value. */
  readonly refuse: () => void;
  /**
   * Marks that the current question's answer waits on the walk: the engine
   * judges it only where the walk reaches its owner, past the room's other questions.
   */
  readonly wait: () => void;
  /** Ends the walk at a record fact no answer can explain; the plan stops before it. */
  readonly halt: (stop: RunImportStop) => void;
  /**
   * Registers how to withdraw optional authorship whose finding only a later
   * stop reveals; the withdrawal is reported as refused under `entry`.
   */
  readonly retractable: (
    owners: readonly SemanticAddress[],
    undo: ProjectCommand,
    entry: RunImportReportEntry,
  ) => void;
}

/**
 * How an import runs: its room searches' options, who hears of each search pass, and the
 * route's previous-run flags when the caller knows them better than the record's history,
 * such as a steered run whose plan set them. The engine's command validates them as given.
 */
export type RunImportOptions = RoomSearchOptions & { readonly previousRuns?: PreviousRuns };

/**
 * Imports an observed run as an ordinary plan. The walk follows the route's
 * assessment issue: each question is answered from the record and validated
 * by the engine; what the record cannot answer, or the engine refuses, takes
 * the engine-legal answer the room's next entry save accepts and is reported,
 * and without one the plan stops before it. A record without entry saves is
 * refused whole.
 */
export function projectFromRunRecord(
  catalog: Catalog,
  record: RunRecord,
  options: RunImportOptions = {},
): RunImport {
  const entries: RunImportReportEntry[] = [];
  const finish = (
    project: ProjectDocument,
    stop: RunImportStop | undefined,
    rooms: readonly RunImportRoomAcceptance[],
    end?: RunImportEnd,
  ): RunImport => {
    if (stop !== undefined)
      entries.push({
        area: stop.area,
        reason: 'stopped',
        ...(stop.address === undefined ? {} : { address: stop.address }),
        ...(stop.record === undefined ? {} : { record: stop.record }),
      });
    const report = Object.freeze({
      entries: Object.freeze(entries.map((entry) => Object.freeze(entry))),
      ...(end === undefined ? {} : { end: Object.freeze(end) }),
      rooms: Object.freeze(rooms.map((room) => Object.freeze(room))),
    });
    return Object.freeze(
      stop === undefined
        ? { kind: 'complete' as const, project, report }
        : { kind: 'stopped' as const, project, report, stop: Object.freeze(stop) },
    );
  };
  // An older recorder wrote no entry saves, and only they judge a room: such a record imports
  // nothing until the run's saves rebuild it.
  if (record.rooms.some((room) => room.entry === undefined)) {
    entries.push({ area: 'route', reason: 'recordPredatesEntrySaves' });
    return Object.freeze({
      kind: 'stopped' as const,
      project: createProjectDocument(catalog, {
        projectId: `run-${record.run.runCount}`,
        routeKey: catalog.routes.values[0]!.key,
      }),
      report: Object.freeze({
        entries: Object.freeze(entries.map((entry) => Object.freeze(entry))),
        rooms: Object.freeze(
          record.rooms.map((_, roomIndex) =>
            Object.freeze({ roomIndex, verdict: 'unchecked' as const, reason: 'stopped' as const }),
          ),
        ),
      }),
      stop: Object.freeze({ area: 'route' as const, code: 'recordPredatesEntrySaves' }),
    });
  }
  const routeKey = routeKeyForRecord(catalog, record);
  const itinerary = routeKey === undefined ? undefined : recordItinerary(catalog, routeKey, record);
  if (routeKey === undefined || itinerary === undefined)
    return finish(
      createProjectDocument(catalog, {
        projectId: `run-${record.run.runCount}`,
        routeKey: catalog.routes.values[0]!.key,
      }),
      { area: record.route.dream ? 'dream' : 'route', code: 'unsupportedRoute' },
      record.rooms.map((_, roomIndex) => ({ roomIndex, verdict: 'unchecked', reason: 'stopped' })),
    );
  const project = createProjectDocument(catalog, {
    projectId: `run-${record.run.runCount}`,
    routeKey,
    ...(catalog.routes.byKey[routeKey]!.dreamItinerary === undefined
      ? {}
      : { itineraryBiomeKeys: itinerary }),
    configuredBiomeCount: Math.min(record.route.biomes.length, itinerary.length),
  });
  const walk = new RunImportWalk(
    catalog,
    record,
    simulateProjectAssembly(catalog, project),
    entries,
    options,
  );
  walk.importLoadout();
  entries.push(...unsupportedScreenRerolls(catalog, record.rooms));
  const walked = walk.run();
  walk.reportUnusedScreens(walked);
  // A run that died or was abandoned in its last room never settled that room,
  // so a question there or past it is no stop: the plan ends before the room.
  const lastRoom = record.outcome.kind === 'victory' ? undefined : record.rooms.length - 1;
  const answered =
    walked !== undefined &&
    lastRoom !== undefined &&
    (walked.record?.roomIndex ?? record.rooms.length) >= lastRoom
      ? undefined
      : walked;
  walk.reportUnreachedRerolls();
  entries.push(...unansweredMaxHealthRolls(walk.context));
  // A stop past the record's rooms leaves every room judged where the plan reached it.
  const answeredThrough =
    answered === undefined
      ? record.rooms.length
      : (answered.record?.roomIndex ?? record.rooms.length);
  // The run state after a room whose next entry save differs is unknown, so the plan ends there.
  const mismatched = walk
    .finalAcceptance(answeredThrough)
    .find((room): room is JudgedRoom => room.verdict === 'mismatch');
  const stop = mismatched === undefined ? answered : entryMismatchStop(mismatched);
  const throughRoom = mismatched === undefined ? answeredThrough : mismatched.roomIndex + 1;
  entries.push(
    ...mismatchEntries(
      compareEntrySaves(catalog, record, walk.occurrences, walk.assembly, throughRoom),
    ),
  );
  // Every room is judged on the plan the walk built. A death or abandonment,
  // or an entry mismatch, then ends the plan after its last settled room
  // before it; a question the walk could not settle leaves the plan open there.
  const rooms = walk.finalAcceptance(throughRoom);
  const cause =
    mismatched !== undefined
      ? ('entryMismatch' as const)
      : answered !== undefined || record.outcome.kind === 'victory'
        ? undefined
        : record.outcome.kind;
  const endRoom =
    cause === undefined
      ? undefined
      : walk.endPlanBefore(
          mismatched !== undefined ? mismatched.roomIndex : record.rooms.length - 1,
        );
  return finish(
    walk.assembly.project,
    stop,
    rooms,
    cause === undefined || endRoom === undefined
      ? undefined
      : { cause, record: { roomIndex: endRoom, visit: 0 } },
  );
}

type JudgedRoom = Extract<RunImportRoomAcceptance, { readonly introduced: unknown }>;

/** The stop at a room whose next entry save the plan's state differs from. */
function entryMismatchStop(room: JudgedRoom): RunImportStop {
  const differences = [...room.introduced, ...room.carried];
  return {
    area: differences[0]!.area,
    code: 'entryMismatch',
    record: { roomIndex: room.roomIndex, visit: 0 },
    families: [...new Set(differences.map((difference) => difference.family))],
  };
}

/**
 * The route's biomes: its preset, or for a Dream run the biomes it visited,
 * filled to the itinerary's length with the first legal choices, which stay
 * unconfigured. Undefined when the visited biomes are no legal itinerary.
 */
function recordItinerary(
  catalog: Catalog,
  routeKey: string,
  record: RunRecord,
): readonly string[] | undefined {
  const route = catalog.routes.byKey[routeKey]!;
  if (route.dreamItinerary === undefined) return route.biomeKeys;
  const itinerary = [...record.route.biomes];
  for (;;) {
    const assessment = assessPublicDreamItinerary(catalog, itinerary);
    if (assessment.issues.length > 0) return undefined;
    if (assessment.complete) return itinerary;
    const next = assessment.nextChoices.find((choice) => choice.legal);
    if (next === undefined) return undefined;
    itinerary.push(next.biomeKey);
  }
}

export class RunImportWalk {
  private readonly authoring: AuthoringSession;
  private refusedAnswer = false;
  private waitingAnswer = false;
  private halted: RunImportStop | undefined;
  private readonly retractions = new Map<
    string,
    { readonly undo: ProjectCommand; readonly entry: RunImportReportEntry }
  >();
  readonly occurrences: RecordOccurrences;
  readonly context: RunImportContext;
  private readonly saves: EntrySaves;
  private readonly view: RecordView;
  /** Each room's verdict when the walk first reached its next entry save, in room order. */
  private readonly reached: RunImportRoomAcceptance[] = [];

  constructor(
    readonly catalog: Catalog,
    readonly record: RunRecord,
    start: ProjectEvaluationAssembly,
    private readonly entries: RunImportReportEntry[],
    private readonly options: RunImportOptions = {},
  ) {
    this.authoring = createAuthoringSession(catalog, start);
    this.occurrences = new RecordOccurrences(catalog, record);
    this.saves = entrySaves(record);
    this.view = new RecordView(record);
    const documented = new DocumentedReads(
      catalog,
      this.view,
      this.occurrences,
      () => this.turnRoom,
    );
    this.context = {
      catalog,
      runFacts: this.view.run,
      roomOf: (roomIndex) => documented.room(roomIndex),
      turnRoom: () => this.view.room(this.turnRoom),
      visitRooms: (occurrenceId) => documented.visits(occurrenceId),
      documented,
      occurrences: this.occurrences,
      assembly: () => this.assembly,
      candidates: () => this.authoring.candidates(),
      apply: (command) => this.apply(command),
      collectRequired: (occurrence) => this.collectRequired(occurrence),
      answer: (reason) => this.answerInOrder(reason, new Set()),
      applyValid: (command) => this.transaction(() => this.apply(command)),
      transaction: (run) => this.transaction(run),
      probe: (run) => this.probe(run),
      settleQuestions: (owns) => this.settleQuestions(owns),
      sweep: () => this.sweep(),
      turn: () => this.turnRoom,
      inTurn: (occurrenceId) => this.occurrences.visitsOf(occurrenceId).includes(this.turnRoom),
      composed: (occurrenceId) => this.context.used.has(solvedKey(occurrenceId)),
      entered: (occurrenceId) => this.enteredOccurrences().has(occurrenceId),
      pending: (occurrenceId) =>
        this.dirty.has(occurrenceId) &&
        this.enteredOccurrences().has(occurrenceId) &&
        this.occurrences.visitsOf(occurrenceId).includes(this.turnRoom),
      note: (entry) => this.entries.push(entry),
      used: new Set(),
      maxHealthRolls: new Map(),
      acceptance: (roomIndex) => this.judge(roomIndex),
      refuse: () => {
        this.refusedAnswer = true;
      },
      wait: () => {
        this.waitingAnswer = true;
      },
      halt: (stop) => {
        this.halted ??= stop;
      },
      retractable: (owners, undo, entry) => {
        for (const owner of owners)
          this.retractions.set(semanticAddressKey(owner), { undo, entry });
      },
    };
  }

  get assembly(): ProjectEvaluationAssembly {
    return this.authoring.current();
  }

  private judge(roomIndex: number): RunImportRoomAcceptance {
    return judgeRoom(
      this.catalog,
      this.record,
      this.saves,
      this.occurrences,
      this.assembly,
      roomIndex,
    );
  }

  /**
   * Accepts, in room order, each room whose own turn has composed it and whose
   * next entry save the plan now reaches, keeping its verdict at that moment.
   * Before its turn a room holds nothing of its optional authorship, such as
   * a shop's purchases.
   */
  private acceptReachedRooms(): void {
    for (
      let roomIndex = this.reached.length;
      roomIndex <= this.turnRoom && roomIndex < this.view.run.roomCount;
      roomIndex += 1
    ) {
      const acceptance = this.judge(roomIndex);
      if (acceptance.verdict === 'unchecked' && acceptance.reason === 'unreached') return;
      this.reached.push(acceptance);
    }
  }

  /**
   * Every room judged against the final plan, through `throughRoom`. A room
   * whose verdict later authoring changed also names the one it was accepted with.
   */
  finalAcceptance(throughRoom: number): readonly RunImportRoomAcceptance[] {
    return judgeRooms(
      this.catalog,
      this.record,
      this.saves,
      this.occurrences,
      this.assembly,
      throughRoom,
    ).map((room) => {
      const reached = this.reached[room.roomIndex];
      return room.verdict !== 'unchecked' &&
        reached !== undefined &&
        reached.verdict !== 'unchecked' &&
        reached.verdict !== room.verdict
        ? { ...room, whenReached: reached.verdict }
        : room;
    });
  }

  private dirty = new Set<string>();
  private readonly seen = new Map<string, unknown>();
  private seenBindings = -1;
  private seenTurn = -1;

  /** Occurrences whose authored state changed, or that were entered or rebound, since the last sweep. */
  private markDirty(): void {
    const entered = this.enteredOccurrences();
    // A new turn reads its room afresh, as does a change of the record's bindings.
    const rebound =
      this.occurrences.bindings !== this.seenBindings || this.turnRoom !== this.seenTurn;
    this.seenBindings = this.occurrences.bindings;
    this.seenTurn = this.turnRoom;
    const dirty = new Set<string>();
    for (const biome of this.assembly.project.route.biomes)
      for (const occurrence of biome.topology?.occurrences ?? []) {
        const id = occurrence.occurrenceId;
        const marker = entered.has(id) ? occurrence : undefined;
        if (rebound || this.seen.get(id) !== marker) dirty.add(id);
        this.seen.set(id, marker);
      }
    this.dirty = dirty;
  }

  private enteredCache:
    { assembly: ProjectEvaluationAssembly; ids: ReadonlySet<string> } | undefined;

  private enteredOccurrences(assembly = this.assembly): ReadonlySet<string> {
    if (this.enteredCache?.assembly === assembly) return this.enteredCache.ids;
    const ids = new Set<string>();
    for (const biome of assembly.evaluation.route.biomes)
      if ('history' in biome)
        for (const room of biome.history.rooms)
          if (room.origin.kind === 'occurrence') ids.add(room.origin.occurrenceId);
    if (assembly === this.assembly) this.enteredCache = { assembly, ids };
    return ids;
  }

  /**
   * Keeps what `run` applied unless it adds a finding the walk cannot answer
   * as a question. Settling the current stop may reveal the next one, but only
   * in a room the walk had not yet entered.
   */
  transaction(run: () => boolean): boolean {
    const before = this.assembly;
    const mark = this.entries.length;
    if (!run()) return this.rollback(before, mark);
    const ownerKey = (finding: SemanticFinding) => semanticAddressKey(finding.origin);
    const stop = new Set(before.evaluation.issue?.reasons.map(ownerKey) ?? []);
    const enteredBefore = this.enteredOccurrences(before);
    const added = () =>
      findingsAddedSince(before.evaluation.findings, this.assembly.evaluation.findings).filter(
        (finding) => !isQuestionFinding(finding),
      );
    const inEnteredRoom = (finding: SemanticFinding) => {
      const occurrenceId = occurrenceIdOf(finding.origin);
      return occurrenceId === undefined || enteredBefore.has(occurrenceId);
    };
    // Revealing a stop in an entered room is only acceptable where it withdraws
    // optional authorship that was registered as retractable.
    const withdrawn: string[] = [];
    for (const finding of added().filter(inEnteredRoom)) {
      const retraction = this.retractions.get(ownerKey(finding));
      if (retraction === undefined) continue;
      if (!this.apply(retraction.undo)) return this.rollback(before, mark);
      withdrawn.push(ownerKey(finding));
    }
    const remaining = added();
    if (
      remaining.length === 0 ||
      (stop.size > 0 &&
        !remaining.some(inEnteredRoom) &&
        this.assembly.evaluation.findings.every((finding) => !stop.has(ownerKey(finding))) &&
        enteredRoomCount(this.assembly) >= enteredRoomCount(before))
    ) {
      for (const key of withdrawn) {
        this.entries.push({ ...this.retractions.get(key)!.entry, reason: 'refused' });
        this.retractions.delete(key);
      }
      return true;
    }
    return this.rollback(before, mark);
  }

  probe<Result>(run: () => Result): Result {
    const restore = this.savepoint();
    try {
      return this.authoring.probe(run);
    } finally {
      restore();
    }
  }

  /**
   * Restores, when called, the walk's own state besides the plan: report
   * entries, retractions, used record facts, claimed kills, occurrence bindings
   * and what it last swept.
   */
  private savepoint(): () => void {
    const entries = this.entries.length;
    const retractions = new Map(this.retractions);
    const refusedAnswer = this.refusedAnswer;
    const waitingAnswer = this.waitingAnswer;
    const halted = this.halted;
    const used = new Set(this.context.used);
    const maxHealthRolls = new Map(this.context.maxHealthRolls);
    const restoreBindings = this.occurrences.savepoint();
    const dirty = this.dirty;
    const seen = new Map(this.seen);
    const seenBindings = this.seenBindings;
    const seenTurn = this.seenTurn;
    return () => {
      this.entries.length = entries;
      this.retractions.clear();
      for (const [key, retraction] of retractions) this.retractions.set(key, retraction);
      this.refusedAnswer = refusedAnswer;
      this.waitingAnswer = waitingAnswer;
      this.halted = halted;
      this.context.used.clear();
      for (const key of used) this.context.used.add(key);
      this.context.maxHealthRolls.clear();
      for (const [key, roll] of maxHealthRolls) this.context.maxHealthRolls.set(key, roll);
      restoreBindings();
      this.dirty = dirty;
      this.seen.clear();
      for (const [key, marker] of seen) this.seen.set(key, marker);
      this.seenBindings = seenBindings;
      this.seenTurn = seenTurn;
    };
  }

  /** The record room whose turn it is; the walk enters the next room only through it. */
  private turnRoom = 0;

  /** The record room whose turn it is. */
  get turn(): number {
    return this.turnRoom;
  }

  /**
   * Composes the turn's record room by its room search once the walk has
   * entered it, on the occurrence's first visit; each room is composed once.
   */
  private composeTurn(): void {
    const roomIndex = this.turnRoom;
    const occurrenceId = this.occurrences.occurrenceOf(roomIndex);
    if (
      this.occurrences.visitsOf(occurrenceId)[0] !== roomIndex ||
      !this.enteredOccurrences().has(occurrenceId) ||
      this.context.used.has(composedKey(occurrenceId))
    )
      return;
    this.context.used.add(composedKey(occurrenceId));
    composeRoom(this.context, roomIndex, this.options);
    this.context.used.add(solvedKey(occurrenceId));
  }

  /**
   * The turn's record readings, until they author nothing more: optional
   * authorship the route never asks for, read for the turn's room alone.
   */
  private sweep(): void {
    for (let before; before !== this.assembly;) {
      before = this.assembly;
      this.occurrences.bindEngineOccurrences(this.assembly.project);
      this.markDirty();
      // Stage 1: the entered room's entry-save facts, before anything of it is played, and
      // each phase as the walk reaches it.
      readOverview(this.context);
      // A room's lock fights precede its rerolls, whose draws read the depth they raise.
      importLockedDoors(this.context);
      // A bracket's rerolls rewrite its draws before the entered room's pickup is answered.
      importRerolls(this.context);
      // The Trial's god is taken before its room's search plays anything after it.
      importTrialPick(this.context);
      importSideRoomVisits(this.context);
      importPhantomExits(this.context);
      importKeepsakeRacks(this.context);
      importCommerce(this.context);
      // A switch's claim pickups are authored before the room's Sea Star duplicates are placed.
      importChallengeSwitches(this.context);
      importFeatures(this.context);
      importWheels(this.context);
      importFieldsRooms(this.context);
      importFieldsPoints(this.context);
      importMaxHealthRolls(this.context);
    }
  }

  /** Stands the walk at a record room's turn without reading it: the room its context reads. */
  standAt(roomIndex: number): void {
    this.turnRoom = roomIndex;
  }

  /** Runs the passes of one record room's turn alone, as the walk does on reaching it. */
  sweepRoom(roomIndex: number): void {
    this.turnRoom = roomIndex;
    this.sweep();
  }

  /**
   * The record room a question belongs to: the visit of its occurrence that is
   * the turn's, else the next visit after the turn, else the last before it. A
   * room the walk has not entered is a door the walk's room offers, whose
   * questions, such as its reward, are that room's: the turn's, as is a
   * question no occurrence owns. A keepsake an Echo replays at a biome's
   * start is that start's: its grant shows only in that room's record.
   */
  private questionRoom(reason: SemanticFinding): number {
    const board = hubBoardOrigin(reason);
    if (board !== undefined)
      return (
        recordHubBoard(this.assembly.project, this.occurrences, board.biomeKey, board.hubKey) ??
        this.turnRoom
      );
    const origin = reason.origin;
    if (
      origin.kind === 'keepsakeEquipResult' &&
      'kind' in origin.selection &&
      origin.selection.kind === 'echoKeepsakeReplay'
    ) {
      const start = this.occurrences.biomeOfRoom.indexOf(origin.selection.biomeKey);
      return start < 0 ? this.turnRoom : start;
    }
    const occurrenceId = occurrenceIdOf(reason.origin);
    if (occurrenceId === undefined || !this.enteredOccurrences().has(occurrenceId))
      return this.turnRoom;
    const visits = this.occurrences.visitsOf(occurrenceId);
    if (visits.length === 0) return this.turnRoom;
    if (visits.includes(this.turnRoom)) return this.turnRoom;
    return visits.find((visit) => visit > this.turnRoom) ?? visits[visits.length - 1]!;
  }

  /** Whether the walk reached the turn's next record room, or the record has none. */
  private nextReached(): boolean {
    const next = this.turnRoom + 1;
    return (
      next >= this.view.run.roomCount ||
      this.enteredOccurrences().has(this.occurrences.occurrenceOf(next)) ||
      entrySnapshot(this.assembly, this.occurrences, next) !== undefined
    );
  }

  private settleQuestions(owns: (occurrenceId: string) => boolean): void {
    const asked = new Set<string>();
    for (;;) {
      const reason = this.assembly.evaluation.issue?.reasons[0];
      const occurrenceId = reason === undefined ? undefined : occurrenceIdOf(reason.origin);
      if (
        reason === undefined ||
        !isQuestionFinding(reason) ||
        occurrenceId === undefined ||
        !owns(occurrenceId)
      )
        return;
      // Each question is answered once; one that survives its answer stays open.
      const key = `${reason.code} ${semanticAddressKey(reason.origin)}`;
      if (asked.has(key)) return;
      const answered = this.answerInOrder(reason, asked, (other) => {
        const otherId = occurrenceIdOf(other.origin);
        return otherId !== undefined && owns(otherId);
      });
      if (answered === false || answered === 'waits') return;
      if (answered === 'answered') asked.add(key);
    }
  }

  /**
   * Answers a question from the record; when its answer waits on the walk,
   * another of its room's open questions `owns` admits and `answered` has not
   * taken, so the walk can reach it and it is asked again.
   */
  private answerInOrder(
    reason: SemanticFinding,
    answered: Set<string>,
    owns: (other: SemanticFinding) => boolean = () => true,
  ): RunImportAnswer {
    this.refusedAnswer = false;
    this.waitingAnswer = false;
    if (this.answer(reason)) return 'answered';
    if (!this.waitingAnswer) return false;
    const another = this.answerAnother(reason, answered, owns);
    this.refusedAnswer = false;
    this.waitingAnswer = true;
    return another ? 'another' : 'waits';
  }

  /**
   * Answers the first other open question of a waiting question's room the
   * record answers, in the walk's order, so the walk can reach the waiting one;
   * false when none is answered. An unanswered one leaves no trace and is asked
   * again in its turn.
   */
  private answerAnother(
    waiting: SemanticFinding,
    answered: Set<string>,
    owns: (other: SemanticFinding) => boolean,
  ): boolean {
    const room = this.questionRoom(waiting);
    for (const other of this.assembly.evaluation.issue?.reasons ?? []) {
      const key = `${other.code} ${semanticAddressKey(other.origin)}`;
      if (
        other === waiting ||
        answered.has(key) ||
        !isQuestionFinding(other) ||
        !owns(other) ||
        this.questionRoom(other) !== room
      )
        continue;
      const before = this.assembly;
      const restore = this.savepoint();
      this.refusedAnswer = false;
      this.waitingAnswer = false;
      if (this.answer(other)) {
        answered.add(key);
        return true;
      }
      this.authoring.restore(before);
      restore();
    }
    return false;
  }

  /** Restores `before`, dropping the faults of applications made since `mark`. */
  private rollback(before: ProjectEvaluationAssembly, mark: number): false {
    this.authoring.restore(before);
    const kept = this.entries.slice(mark).filter((entry) => entry.reason !== 'engineFault');
    this.entries.length = mark;
    this.entries.push(...kept);
    return false;
  }

  /**
   * Ends the plan after the latest record room before `before` the engine can
   * end it at: settled, valid and on the path. Returns that room, if any.
   */
  endPlanBefore(before: number): number | undefined {
    const route = createRouteAddress(this.assembly.project.route.routeKey);
    for (let roomIndex = before - 1; roomIndex >= this.occurrences.prologue; roomIndex -= 1) {
      const room = createOccurrenceAddress(
        createBiomeAddress(route.routeKey, this.occurrences.biomeOfRoom[roomIndex]!),
        this.occurrences.occurrenceOf(roomIndex),
      );
      if (
        this.transaction(
          () =>
            this.keepSettledSideRooms(room.biomeKey, room.occurrenceId, before) &&
            planEndAvailability(this.catalog, this.assembly, room).available &&
            this.apply({
              kind: 'ReplacePlanEnd',
              route,
              planEnd: { biomeKey: room.biomeKey, occurrenceId: room.occurrenceId },
            }),
        )
      )
        return roomIndex;
    }
    return undefined;
  }

  /**
   * An end at a Hub main room ends its whole visit, side rooms included, so the
   * visit keeps only the side rooms recorded before `before`: the last fully
   * settled room is the main room, never a side room the run did not settle.
   */
  private keepSettledSideRooms(biomeKey: string, occurrenceId: string, before: number): boolean {
    const routeKey = this.assembly.project.route.routeKey;
    const topology = this.assembly.project.route.biomes.find(
      (biome) => biome.biomeKey === biomeKey,
    )?.topology;
    for (const decision of topology?.decisions ?? []) {
      if (decision.kind !== 'localVisit' || decision.sourceOccurrenceId !== occurrenceId) continue;
      const settled = decision.visitOrder.filter((sideId) => {
        const first = this.occurrences.visitsOf(sideId)[0];
        return first !== undefined && first < before;
      });
      if (settled.length === decision.visitOrder.length) continue;
      if (
        !this.apply({
          kind: 'ReplaceLocalVisitOrder',
          order: createLocalVisitOrderAddress(
            createBiomeAddress(routeKey, biomeKey),
            decision.sourceOccurrenceId,
            decision.groupKey,
          ),
          occurrenceIds: settled,
        })
      )
        return false;
    }
    return true;
  }

  /** Settles one command; false when it is refused or changes nothing. A settlement fault is reported and the command kept. */
  apply(command: ProjectCommand): boolean {
    return this.settle(command) === 'applied';
  }

  /** Settles one command, telling a command that changes nothing from one the engine refuses. */
  private settle(command: ProjectCommand): 'applied' | 'unchanged' | 'refused' {
    const outcome = this.authoring.apply(command);
    if (outcome.kind === 'refused')
      return outcome.refusal.kind === 'unchanged' ? 'unchanged' : 'refused';
    if (outcome.fault !== undefined) this.reportFault(outcome.fault);
    return 'applied';
  }

  private collectRequired(occurrence: OccurrenceAddress): boolean {
    const collected = collectRequiredItems({
      catalog: this.catalog,
      before: this.assembly,
      occurrence,
      evaluate: (project, previous) => simulateProjectAssembly(this.catalog, project, previous),
    });
    if (collected.commands.length === 0) return false;
    this.authoring.restore(collected.assembly);
    if (collected.fault !== undefined) this.reportFault(collected.fault);
    return true;
  }

  private reportFault(fault: SettlementFault): void {
    this.report(areaOfOwner(fault.owner), 'engineFault', fault.owner);
  }

  private report(
    area: RunImportArea,
    reason: RunImportReason,
    address?: SemanticAddress,
    applied?: ProjectCommand,
  ): void {
    const record = address === undefined ? undefined : this.occurrences.locationOf(address);
    this.entries.push({
      area,
      reason,
      ...(address === undefined ? {} : { address }),
      ...(applied === undefined ? {} : { applied }),
      ...(record === undefined ? {} : { record }),
    });
  }

  /**
   * Recorded trait screens no answer consumed, in rooms before any stop: the
   * plan holds none of their picks.
   */
  reportUnusedScreens(stop: RunImportStop | undefined): void {
    const end = Math.min(stop?.record?.roomIndex ?? Infinity, this.view.run.roomCount);
    for (let roomIndex = 0; roomIndex < end; roomIndex += 1)
      for (const position of this.view.room(roomIndex).room.traitScreens.keys())
        if (!this.context.used.has(`screen:${roomIndex}:${position}`))
          this.entries.push({
            area: 'traitOffer',
            reason: 'unsupportedArea',
            record: { roomIndex, visit: 0 },
          });
  }

  /** Door rerolls in rooms whose bracket the walk never closed, and Well or Pool rerolls no screen took. */
  reportUnreachedRerolls(): void {
    this.entries.push(
      ...unreachedRerolls(this.context, this.view.everyRoom()),
      ...unplacedStoreScreenRerolls(this.context, this.view.everyRoom()),
    );
  }

  /**
   * Weapon, aspect, familiar, starting keepsake, Arcana and Fear, each validated by its command.
   * A fresh-profile route fixes all of them, so the record authors none. A refused weapon and
   * aspect stops the plan before its first room: no room is played on the route's default kit.
   */
  importLoadout(): void {
    const { loadout } = this.view.run;
    const route = createRouteAddress(this.assembly.project.route.routeKey);
    if (this.catalog.routes.byKey[route.routeKey]!.initialProfile.kind === 'freshFile') return;
    // A command the plan already satisfies, such as the route's default kit, changes nothing.
    const tryApply = (command: ProjectCommand) => {
      if (this.settle(command) !== 'refused') return true;
      this.report('loadout', 'refused', route, command);
      return false;
    };
    const { weapon: weaponKey } = loadout;
    const aspectKey = loadout.aspect?.name;
    if (weaponKey === undefined || aspectKey === undefined)
      this.report('loadout', 'notInRecord', route);
    else if (!tryApply({ kind: 'ReplaceRouteLoadout', route, weaponKey, aspectKey })) {
      this.halted = {
        area: 'loadout',
        code: 'refused',
        address: route,
        record: { roomIndex: 0, visit: 0 },
      };
      return;
    }
    // Aspect of Selene's Hex tree is rolled at run start, so the run-start Spell holds it.
    if (this.assembly.project.route.loadout.aspectHexTree !== undefined) {
      const { spell } = loadout;
      const value =
        spell === undefined
          ? undefined
          : recordedHexTree(this.catalog, 'SpellMoonBeamTrait', spell);
      if (value === undefined) this.report('pathOfStars', 'notInRecord', route);
      else tryApply({ kind: 'ReplaceAspectHexTree', route, value });
    }
    if (loadout.familiar !== undefined)
      tryApply({ kind: 'ReplaceFamiliar', route, familiarKey: loadout.familiar.name });
    if (loadout.keepsake !== undefined)
      tryApply({
        kind: 'ReplaceStartingKeepsake',
        selection: createRouteStartKeepsakeSelectionAddress(route.routeKey),
        keepsakeKey: loadout.keepsake.name,
      });
    tryApply({
      kind: 'ReplaceManualArcanaSelection',
      route,
      arcanaKeys: loadout.arcana
        .map((card) => card.name)
        .filter((key) => this.catalog.arcanaCards.byKey[key]?.activation.kind === 'manual'),
    });
    for (const [vowKey, rank] of Object.entries(loadout.vows))
      if (rank !== (this.assembly.project.route.loadout.fearRanks[vowKey] ?? 0))
        tryApply({ kind: 'ReplaceFearVowRank', route, vowKey, rank });
    // A record from before history was kept leaves every previous-run flag off.
    const { history } = this.view.run;
    const previousRuns =
      this.options.previousRuns ??
      (history === undefined
        ? undefined
        : recordedPreviousRuns(this.catalog, this.assembly.project.route, history));
    if (previousRuns === undefined) this.report('previousRuns', 'notInRecord', route);
    else tryApply({ kind: 'ReplacePreviousRuns', route, previousRuns });
  }

  /**
   * Plays the record room by room. Each turn reads its room's facts, composes
   * the room by its search and answers its questions; the walk enters the next
   * room only through the turn's solved room, and a later room's question waits
   * for that room's turn. Each question, by code and owner, is answered from
   * the record once and chosen by acceptance a bounded number of times, so the
   * walk is bounded by the plan's distinct questions.
   */
  run(): RunImportStop | undefined {
    let stepStart = this.mark();
    try {
      return this.walkTurns(() => {
        stepStart = this.mark();
      });
    } catch (error) {
      if (!(error instanceof RoomFenceViolation)) throw error;
      stepStart();
      return this.fenceStop();
    }
  }

  /** Restores, when called, the plan and the walk's own state as they are now. */
  private mark(): () => void {
    const before = this.assembly;
    const restore = this.savepoint();
    return () => {
      this.authoring.restore(before);
      restore();
    };
  }

  /**
   * The stop for a turn step that would read a room past the turn's room
   * fence: an importer gap, reported at the turn's question and room.
   */
  private fenceStop(): RunImportStop {
    const reason = this.assembly.evaluation.issue?.reasons[0];
    const visit = this.occurrences
      .visitsOf(this.occurrences.occurrenceOf(this.turnRoom))
      .indexOf(this.turnRoom);
    const record = { roomIndex: this.turnRoom, visit: Math.max(visit, 0) };
    const area = reason === undefined ? 'other' : areaOfFinding(reason);
    const address = reason === undefined ? {} : { address: reason.origin };
    this.entries.push({ area, reason: 'unsupportedArea', ...address, record });
    return { area, code: reason?.code ?? 'roomFence', ...address, record };
  }

  private walkTurns(stepStarts: () => void): RunImportStop | undefined {
    const answered = new Set<string>();
    const refused = new Set<string>();
    const choiceCounts = new Map<string, number>();
    const last = this.view.run.roomCount - 1;
    this.turnRoom = 0;
    for (;;) {
      // A step that would read a room past the turn's fence is undone to here.
      stepStarts();
      this.sweep();
      this.composeTurn();
      this.sweep();
      this.acceptReachedRooms();
      if (this.halted !== undefined) {
        this.endTurn();
        if (this.halted.record !== undefined)
          reportUnplacedDispositions(
            this.context,
            this.view.everyRoom(),
            this.halted.record.roomIndex,
          );
        return this.halted;
      }
      const issue = this.assembly.evaluation.issue;
      if (issue === undefined) {
        // Stage 4: the turn's room is solved once the walk leaves it.
        this.endTurn();
        if (this.turnRoom < last) {
          this.turnRoom += 1;
          continue;
        }
        reportUnplacedDispositions(this.context, this.view.everyRoom());
        reportDenialBans(this.context, this.view.everyRoom());
        return undefined;
      }
      const reason = issue.reasons[0]!;
      const room = this.questionRoom(reason);
      // The turn ends once the walk entered the next room and asks a later room's question;
      // a Hub board's question is asked only once the walk reached its stay.
      if (
        room > this.turnRoom &&
        this.turnRoom < last &&
        (room > this.turnRoom + 1 || hubBoardOrigin(reason) !== undefined || this.nextReached())
      ) {
        this.endTurn();
        this.turnRoom += 1;
        continue;
      }
      const retraction = this.retractions.get(semanticAddressKey(reason.origin));
      if (retraction !== undefined && !isQuestionFinding(reason)) {
        this.retractions.delete(semanticAddressKey(reason.origin));
        this.entries.push({ ...retraction.entry, reason: 'refused' });
        if (this.apply(retraction.undo)) continue;
        // The withdrawal itself was refused: the invalid authorship stays and is reported again.
        this.entries.push({ ...retraction.entry, reason: 'refused', applied: retraction.undo });
      }
      const key = `${reason.code} ${semanticAddressKey(reason.origin)}`;
      if (!answered.has(key)) {
        const answer = this.answerInOrder(reason, answered);
        // An answer that waits on the walk is asked again once another of its room's questions is answered.
        if (answer === 'another') continue;
        answered.add(key);
        if (answer === 'answered') continue;
        if (this.refusedAnswer) refused.add(key);
      } else if (!choiceCounts.has(key)) {
        // The record's answer applied, but the question survived it.
        refused.add(key);
      }
      const chosen = (choiceCounts.get(key) ?? 0) + 1;
      choiceCounts.set(key, chosen);
      if (
        chosen <= MAX_CHOICES_PER_ISSUE &&
        this.chooseByAcceptance(reason, refused.has(key) ? 'refused' : 'notInRecord')
      )
        continue;
      this.endTurn();
      const record = this.occurrences.locationOf(reason.origin);
      if (record !== undefined)
        reportUnplacedDispositions(this.context, this.view.everyRoom(), record.roomIndex);
      return {
        area: areaOfFinding(reason),
        code: reason.code,
        address: reason.origin,
        ...(record === undefined ? {} : { record }),
      };
    }
  }

  /**
   * Stage 4 for the turn's room, which the walk is leaving or stops in: its
   * Menace conversions, and a recorded press no way of which was reached.
   */
  private endTurn(): void {
    backfillMenace(this.context, this.turnRoom);
    reportUndecidedSwitch(this.context, this.turnRoom);
  }

  /**
   * Answers a question from the record. An answer that would read past the
   * turn's room fence is undone and reported, and the question stays unanswered.
   */
  private answer(reason: SemanticFinding): boolean {
    const before = this.assembly;
    const restore = this.savepoint();
    try {
      return this.answerFromRecord(reason);
    } catch (error) {
      if (!(error instanceof RoomFenceViolation)) throw error;
      this.authoring.restore(before);
      restore();
      const record = this.occurrences.locationOf(reason.origin);
      this.entries.push({
        area: areaOfFinding(reason),
        reason: 'unsupportedArea',
        address: reason.origin,
        ...(record === undefined ? {} : { record }),
      });
      return false;
    }
  }

  private answerFromRecord(reason: SemanticFinding): boolean {
    return (
      answerHub(this.context, reason) ||
      answerCommerce(this.context, reason) ||
      answerFeatures(this.context, reason) ||
      answerWheels(this.context, reason) ||
      answerFields(this.context, reason) ||
      answerNemesisBet(this.context, reason) ||
      answerNemesis(this.context, reason) ||
      answerArcanaGrant(this.context, reason) ||
      answerTopology(this.context, reason) ||
      answerReward(this.context, reason) ||
      answerRequiredPlacement(this.context, reason) ||
      answerTraitOffer(this.context, reason) ||
      answerCarrierChild(this.context, reason) ||
      answerLevelResolution(this.context, reason) ||
      answerSteadyGrowth(this.context, reason)
    );
  }

  /**
   * A question the record cannot answer takes the engine-legal answer its
   * room's next entry save accepts; without one it stays open.
   */
  private chooseByAcceptance(reason: SemanticFinding, fallback: RunImportReason): boolean {
    const answer = answerByAcceptance(this.context, reason);
    if (answer === undefined) return false;
    const area = areaOfFinding(reason);
    const record = this.occurrences.locationOf(reason.origin);
    // Other accepted answers leave run states the record cannot tell apart.
    for (const command of answer.commands)
      this.entries.push({
        area,
        reason: fallback,
        address: reason.origin,
        applied: command,
        ...(answer.alternatives.length === 0 ? {} : { alternatives: answer.alternatives }),
        ...(record === undefined ? {} : { record }),
      });
    return true;
  }
}

/** A Hub board's own question's owner: its open set, its next visit or its fountain use. */
function hubBoardOrigin(
  reason: SemanticFinding,
):
  | Extract<SemanticAddress, { readonly kind: 'hubOpenSet' | 'hubVisit' | 'hubFountain' }>
  | undefined {
  const origin = reason.origin;
  return origin.kind === 'hubOpenSet' || origin.kind === 'hubVisit' || origin.kind === 'hubFountain'
    ? origin
    : undefined;
}
