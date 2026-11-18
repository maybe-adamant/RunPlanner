import type { ResolvedRoutePosition } from '../../authored-project/route-context';
import { pressFightOf } from '../../authored-project/room-actions/event-graph';
import type { BiomeTransitionCounterReset, Catalog } from '../../catalog-schema';
import {
  createBiomeAddress,
  semanticAddressKey,
  type BiomeAddress,
} from '../../authored-project/addresses';
import { prepareChallengeSwitchEncounter } from '../encounters/challenge-switch';
import { prepareUnlockExitEncounter } from '../encounters/unlock-exit';
import { executeRoomLifecycle, type RoomLifecycleEvent } from '../lifecycle';
import { prepareRoomEncounterPhases, type EncounterAuthoringRoom } from '../encounters/preparation';
import {
  encounterResolutionContext,
  resolveMaterializedEncounterPhase,
  resolveMaterializedEncounterPhases,
} from '../encounters/resolve';
import type { CanonicalFixedRoomLink } from '../materialization';
import { createHistoryFold, type HistoryFold } from './fold';
import { projectRoomPreparationCheckpoint, projectRouteEncounterKeyCounts } from './facts';
import {
  createRoomLifecycleInput,
  lacksEnteredStoreProvenance,
  type CanonicalLifecycleRoom,
} from './lifecycleInput';
import type {
  CanonicalBiomeHistory,
  HistoryCounters,
  HistoryEvent,
  HistoryStateView,
  BiomeHistoryPrefix,
  ReachedHistoryRoomAction,
  RoomDepartureDestination,
} from './model';
import type { ResolvedEncounterPhase } from '../encounters/model';
import { assessFigLeafSkip } from '../encounters/fig-leaf';
import { targetRewardGenerationCheckpoint } from '../encounters/generation-preparation';
import { resolveEntryRoom } from '../../authored-project/room-state/entry-resolution';
import { assessAetosAppearance } from '../encounters/aetos';

export interface FigLeafLifecycleState {
  readonly remainingUses: number;
  readonly activatedThisBiome: boolean;
}

type EnvelopeHistoryEvent = Extract<
  HistoryEvent,
  | { readonly kind: 'biomeCompleted' }
  | { readonly kind: 'biomeCounterReset' }
  | { readonly kind: 'biomeStarted' }
>;
type SegmentHistoryEvent = Exclude<HistoryEvent, EnvelopeHistoryEvent>;
type HistoryEventData<Event extends HistoryEvent = HistoryEvent> = Event extends HistoryEvent
  ? Omit<Event, 'sequence'>
  : never;
type SegmentHistoryEventData = HistoryEventData<SegmentHistoryEvent>;

/**
 * The composer at a room's start, before the room's own lifecycle, outside any
 * open encounter: everything a composition needs to continue from there.
 */
export interface CompositionRoomStart {
  /** The room whose lifecycle starts here, by its semantic key. */
  readonly roomKey: string;
  /** The composer's next decision. */
  readonly decisionIndex: number;
  /** How many events, and how many reached room actions, precede the room. */
  readonly eventCount: number;
  readonly reachedCount: number;
  readonly figLeafState?: {
    readonly remainingUses: number;
    readonly activatedThisBiome: boolean;
    readonly biomeStart: boolean;
  };
}

/** A composition to continue from one of an earlier composition's room starts. */
export interface CompositionResume {
  readonly start: CompositionRoomStart;
  /** The earlier composition's events, reached actions, views and room starts. */
  readonly events: readonly HistoryEvent[];
  readonly reachedActions: readonly ReachedHistoryRoomAction[];
  readonly views: Readonly<Record<number, HistoryStateView>>;
  readonly roomStarts: readonly CompositionRoomStart[];
}

interface EventBuilder {
  readonly events: HistoryEvent[];
  /** Each room start the composer passed, in order. */
  readonly roomStarts: CompositionRoomStart[];
  /** Where a resumed composition continues; absent for one from the biome's start. */
  readonly resumedAt?: CompositionRoomStart;
  /** The stream folded as it grows, so a query never refolds it. */
  readonly fold: HistoryFold;
  readonly reachedActions: ReachedHistoryRoomAction[];
  readonly sequenceBase: number;
  readonly validateEncounterResolution: boolean;
  readonly pendingSpellDrop: boolean;
  readonly allSpellInvested: boolean;
  readonly effectiveShadowRank: number;
  readonly routePosition: ResolvedRoutePosition;
  readonly figLeafState?: {
    remainingUses: number;
    activatedThisBiome: boolean;
    biomeStart: boolean;
  };
}

export interface HistorySegmentWriter {
  append(event: SegmentHistoryEventData): void;
  /** Where this composition continues an earlier one; absent from the biome's start. */
  readonly resumedAt?: Pick<CompositionRoomStart, 'roomKey' | 'decisionIndex'>;
  /** Records that the composer is about to compose `room`'s lifecycle, its next decision `decisionIndex`. */
  markRoomStart(decisionIndex: number, room: CanonicalLifecycleRoom): void;
  /** The sequence the next appended event takes. */
  nextSequence(): number;
  /** Records room actions the lifecycle walk reached, in walk order. */
  reach(actions: readonly ReachedHistoryRoomAction[]): void;
  current(): HistoryStateView;
  rewardGeneration(origin: CanonicalLifecycleRoom['origin']): HistoryStateView | undefined;
  /** The room's entry view once it is entered. */
  roomEntry(origin: CanonicalLifecycleRoom['origin']): HistoryStateView | undefined;
  readonly validatesEncounterResolution: boolean;
  readonly pendingSpellDrop: boolean;
  readonly allSpellInvested: boolean;
  readonly effectiveShadowRank: number;
  readonly routePosition: ResolvedRoutePosition;
  resolveFigLeafEncounterPhases(
    room: CanonicalLifecycleRoom,
    phases: readonly ResolvedEncounterPhase[],
  ): readonly ResolvedEncounterPhase[];
}

export type EncounterValidatedBiomeHistory =
  | {
      readonly kind: 'complete';
      readonly history: CanonicalBiomeHistory;
      /** The room actions the walk reached, placed in that history. */
      readonly reachedActions: readonly ReachedHistoryRoomAction[];
      readonly roomStarts: readonly CompositionRoomStart[];
    }
  | {
      readonly kind: 'rewardBlocked';
      readonly history: BiomeHistoryPrefix;
      readonly blockedAt: import('../../authored-project/addresses').SemanticAddress;
      readonly blockedDeadline?: import('../lifecycle/model').RequiredActionDeadline;
    };

/** A prefix history and the room action, when present, at which its lifecycle stopped. */
export interface EncounterValidatedBiomeHistoryPrefix {
  readonly history: BiomeHistoryPrefix;
  /** The room actions the walk reached, placed in that history. */
  readonly reachedActions: readonly ReachedHistoryRoomAction[];
  readonly roomStarts: readonly CompositionRoomStart[];
  readonly blockedAt?: import('../../authored-project/addresses').SemanticAddress;
  /** Set when the block is a required action left unplaced. */
  readonly blockedDeadline?: import('../lifecycle/model').RequiredActionDeadline;
}

/** Stops composition at an unauthored lifecycle producer or unplaced required
 * room action; the caller publishes the block over the pre-stop prefix. */
class RewardAuthorshipBlocked extends Error {
  constructor(
    readonly blockedAt: import('../../authored-project/addresses').SemanticAddress,
    readonly blockedDeadline?: import('../lifecycle/model').RequiredActionDeadline,
  ) {
    super('reward authorship blocks room lifecycle');
    this.name = 'RewardAuthorshipBlocked';
  }
}

export interface RoomLifecycleCompositionOptions {
  readonly prepare?: (events: readonly RoomLifecycleEvent[]) => void;
  readonly beforeEvent?: (writer: HistorySegmentWriter, event: RoomLifecycleEvent) => void;
  readonly afterEvent?: (writer: HistorySegmentWriter, event: RoomLifecycleEvent) => void;
  readonly outgoing?: (writer: HistorySegmentWriter, parent: CanonicalLifecycleRoom) => void;
  readonly stopAfterOutgoing?: boolean;
  /** Continue only through this real post-outgoing lifecycle point, then stop traversal. */
  readonly continueThroughAcquisitionPoint?: string;
  /**
   * A frontier room without an explicit acquisition-point operation may still
   * own post-outgoing Room Actions. Retain those actions without committing or
   * exiting the room, which still depends on the unresolved door selection.
   */
  readonly continueThroughPostOutgoingActions?: boolean;
  /** The persistent Hub departs after its fountain use; its caller appends each departure. */
  readonly deferDeparture?: boolean;
  /** Where this room's first exit leads; ordinarily a room not visited before. */
  readonly departureDestination?: RoomDepartureDestination;
  /** The plan's end room: it opens only its authored doors, if any, and does not depart. */
  readonly planEnd?: boolean;
}

interface BiomeHistoryEnvelopeOptions<
  Entry,
  Predecessor,
  CompletionPredecessor extends CanonicalLifecycleRoom,
> {
  readonly catalog: Catalog;
  readonly routeKey: string;
  readonly routePosition: ResolvedRoutePosition;
  readonly biomeKey: string;
  readonly initialCounters: HistoryCounters;
  readonly seed?: HistoryStateView;
  readonly validateEncounterResolution?: boolean;
  readonly figLeafState?: FigLeafLifecycleState;
  readonly pendingSpellDrop?: boolean;
  readonly allSpellInvested?: boolean;
  readonly effectiveShadowRank?: number;
  /** Continue an earlier composition of this biome from one of its room starts. */
  readonly resume?: CompositionResume;
  readonly fixedRoomLinks: readonly CanonicalFixedRoomLink[];
  readonly transitionEffects: readonly BiomeTransitionCounterReset[];
  readonly composeEntry: (writer: HistorySegmentWriter) => Entry;
  readonly composeBody: (writer: HistorySegmentWriter, entry: Entry) => Predecessor;
  readonly composeCompletionPredecessor: (
    writer: HistorySegmentWriter,
    predecessor: Predecessor,
  ) => CompletionPredecessor;
  readonly fail: (detail: string) => never;
}

/** A composition's builder: empty from the seed, or an earlier one's state at a room start. */
function createEventBuilder({
  seed,
  validateEncounterResolution,
  pendingSpellDrop,
  allSpellInvested,
  effectiveShadowRank,
  routePosition,
  figLeafState,
  resume,
}: {
  readonly seed: HistoryStateView | undefined;
  readonly validateEncounterResolution: boolean;
  readonly pendingSpellDrop: boolean;
  readonly allSpellInvested: boolean;
  readonly effectiveShadowRank: number;
  readonly routePosition: ResolvedRoutePosition;
  readonly figLeafState: FigLeafLifecycleState | undefined;
  readonly resume: CompositionResume | undefined;
}): EventBuilder {
  const start = resume?.start;
  const events = resume === undefined ? [] : resume.events.slice(0, start!.eventCount);
  const figLeaf =
    start !== undefined
      ? start.figLeafState
      : figLeafState === undefined
        ? undefined
        : { ...figLeafState, biomeStart: true };
  return {
    events,
    roomStarts:
      resume === undefined
        ? []
        : resume.roomStarts.filter((earlier) => earlier.eventCount < start!.eventCount),
    ...(start === undefined ? {} : { resumedAt: start }),
    fold: createHistoryFold(
      seed,
      resume === undefined ? undefined : { events, views: resume.views },
    ),
    reachedActions: resume === undefined ? [] : resume.reachedActions.slice(0, start!.reachedCount),
    sequenceBase: seed?.sequence ?? 0,
    validateEncounterResolution,
    pendingSpellDrop,
    allSpellInvested,
    effectiveShadowRank,
    routePosition,
    ...(figLeaf === undefined ? {} : { figLeafState: { ...figLeaf } }),
  };
}

function appendEnvelope(
  builder: EventBuilder,
  event: HistoryEventData<EnvelopeHistoryEvent>,
): void {
  const appended = Object.freeze({
    ...event,
    sequence: builder.sequenceBase + builder.events.length + 1,
  }) as EnvelopeHistoryEvent;
  builder.events.push(appended);
  builder.fold.append(appended);
}

function segmentWriter(builder: EventBuilder): HistorySegmentWriter {
  return Object.freeze({
    ...(builder.resumedAt === undefined ? {} : { resumedAt: builder.resumedAt }),
    markRoomStart(decisionIndex: number, room: CanonicalLifecycleRoom): void {
      const figLeaf = builder.figLeafState;
      builder.roomStarts.push(
        Object.freeze({
          roomKey: semanticAddressKey(room.origin),
          decisionIndex,
          eventCount: builder.events.length,
          reachedCount: builder.reachedActions.length,
          ...(figLeaf === undefined ? {} : { figLeafState: Object.freeze({ ...figLeaf }) }),
        }),
      );
    },
    append(event: SegmentHistoryEventData): void {
      const appended = Object.freeze({
        ...event,
        sequence: builder.sequenceBase + builder.events.length + 1,
      }) as SegmentHistoryEvent;
      builder.events.push(appended);
      builder.fold.append(appended);
    },
    nextSequence(): number {
      return builder.sequenceBase + builder.events.length + 1;
    },
    reach(actions: readonly ReachedHistoryRoomAction[]): void {
      builder.reachedActions.push(...actions);
    },
    current(): HistoryStateView {
      return builder.fold.current();
    },
    rewardGeneration(origin: CanonicalLifecycleRoom['origin']): HistoryStateView | undefined {
      return targetRewardGenerationCheckpoint(builder.fold.enteredRooms(), origin);
    },
    roomEntry(origin: CanonicalLifecycleRoom['origin']): HistoryStateView | undefined {
      const key = semanticAddressKey(origin);
      return builder.fold.enteredRooms().find((room) => semanticAddressKey(room.origin) === key)
        ?.entry;
    },
    validatesEncounterResolution: builder.validateEncounterResolution,
    pendingSpellDrop: builder.pendingSpellDrop,
    allSpellInvested: builder.allSpellInvested,
    effectiveShadowRank: builder.effectiveShadowRank,
    routePosition: builder.routePosition,
    resolveFigLeafEncounterPhases(
      _room: CanonicalLifecycleRoom,
      phases: readonly ResolvedEncounterPhase[],
    ) {
      const state = builder.figLeafState;
      if (state === undefined) {
        return builder.validateEncounterResolution
          ? Object.freeze(
              phases.map((phase) =>
                phase.figLeafSkip ? Object.freeze({ ...phase, figLeafSkip: false }) : phase,
              ),
            )
          : phases;
      }
      let selected = false;
      const envelopeBlocked = phases.some((candidate) => candidate.blocksFigLeaf);
      const resolved = phases.map((phase, index) => {
        const assessment = assessFigLeafSkip({
          selected: phase.figLeafSkip,
          canEncounterSkip: phase.canEncounterSkip,
          biomeStart: state.biomeStart,
          blockedByEnvelope: envelopeBlocked,
          nonLeadingCascadePhase: phase.skipEndEncounterEffects === true && index !== 0,
          remainingUses: state.remainingUses,
          activatedThisBiome: state.activatedThisBiome,
          selectionAlreadyResolved: selected,
        });
        if (assessment.legal) {
          selected = true;
          state.remainingUses -= 1;
          state.activatedThisBiome = true;
        }
        return Object.freeze({ ...phase, figLeafSkip: assessment.legal });
      });
      state.biomeStart = false;
      return Object.freeze(resolved);
    },
  });
}

function appendLifecycleEvent(
  writer: HistorySegmentWriter,
  event: RoomLifecycleEvent,
  fail: (detail: string) => never,
): void {
  const { sequence: localSequence, ...data } = event;
  if (localSequence <= 0) {
    fail('room fragment has an invalid local sequence');
  }
  writer.append(data);
}

export function appendStandaloneRoomCreated(
  writer: HistorySegmentWriter,
  room: CanonicalLifecycleRoom,
  source: 'biomeEntry' | 'layoutCompletion',
): void {
  writer.append({
    kind: 'roomCreated',
    origin: room.origin,
    gameName: room.gameName,
    encounterEnvelopeKey: room.encounterEnvelopeKey,
    source,
    picked: true,
  });
}

export function appendRoomLifecycle(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  room: CanonicalLifecycleRoom,
  fail: (detail: string) => never,
  options: RoomLifecycleCompositionOptions = {},
): void {
  if (!room.entered) {
    fail(`unentered room cannot execute a lifecycle`);
  }
  if ('unresolvedIncomingReward' in room && room.unresolvedIncomingReward !== undefined) {
    throw new RewardAuthorshipBlocked(room.unresolvedIncomingReward.origin);
  }
  const authoringRoom: EncounterAuthoringRoom | undefined =
    room.kind === 'authored' ? room : undefined;
  const beforeEncounterPreparation = writer.validatesEncounterResolution
    ? writer.current()
    : undefined;
  const encounterPreparation =
    writer.validatesEncounterResolution && authoringRoom !== undefined
      ? prepareRoomEncounterPhases(
          catalog,
          authoringRoom,
          writer.routePosition,
          projectRoomPreparationCheckpoint(beforeEncounterPreparation!),
          {
            pendingSpellDrop: writer.pendingSpellDrop,
            allSpellInvested: writer.allSpellInvested,
            effectiveShadowRank: writer.effectiveShadowRank,
            ...(authoringRoom.incomingReward?.offer.rewardType === 'Devotion'
              ? { rewardGeneration: writer.rewardGeneration(authoringRoom.origin) }
              : {}),
          },
        )
      : undefined;
  const rawDeclaration = catalog.rooms.byKey[room.gameName];
  if (rawDeclaration === undefined) fail(`unknown canonical room ${room.gameName}`);
  const declaration = resolveEntryRoom(
    catalog,
    rawDeclaration,
    writer.routePosition,
    room.kind === 'authored' && room.entry,
  ).declaration;
  const encounterPhases =
    encounterPreparation?.recordedPhases ??
    (() => {
      const routeKey = writer.routePosition.routeKey;
      const context =
        room.kind === 'authored'
          ? encounterResolutionContext(room, declaration, routeKey)
          : Object.freeze({ kind: 'noReward' as const, routeKey });
      const phases = room.encounterPhases.map((phase) =>
        resolveMaterializedEncounterPhase(catalog, declaration, phase, context),
      );
      // Only depth-dependent identities need the fold in the unvalidated history pass.
      if (phases.every((phase) => phase !== undefined)) return Object.freeze(phases);
      return resolveMaterializedEncounterPhases(catalog, declaration, room.encounterPhases, {
        ...context,
        reached: Object.freeze({
          biomeEncounterDepth: writer.current().ledgers.counters.biomeEncounterDepth,
          routeEncounterKeyCounts: projectRouteEncounterKeyCounts(writer.current(), routeKey),
        }),
      });
    })();
  const effectiveEncounterPhases = writer.resolveFigLeafEncounterPhases(room, encounterPhases);
  const fragment = executeRoomLifecycle(
    catalog,
    createRoomLifecycleInput(catalog, room, effectiveEncounterPhases, declaration),
  );
  options.prepare?.(fragment.events);
  let projectedOutgoing = false;
  let reachedOutgoing = false;
  // Where each of the room's events landed in biome history, by local sequence: the
  // first sequence its step took (its hooks included) and the event's own.
  const placed = new Map<number, number>();
  const appended = new Map<number, number>();
  let stopped = true;
  try {
    stopped = composeLifecycleEvents() === 'stopped';
  } finally {
    // An action is reached before its next event; one the composed history cuts off is not.
    writer.reach(
      fragment.reachedActions.flatMap((action): ReachedHistoryRoomAction[] => {
        const sequence = placed.get(action.sequence);
        if (sequence !== undefined && action.through === undefined)
          return [
            Object.freeze({
              room: room.origin,
              actionKey: action.actionKey,
              sequence,
              boundary: 'after' as const,
            }),
          ];
        if (sequence !== undefined) {
          // Its last own event the composed history holds; one cut off before any is not reached.
          let through: number | undefined;
          for (let own = action.through!; own >= action.sequence && through === undefined; own--)
            through = appended.get(own);
          return through === undefined
            ? []
            : [
                Object.freeze({
                  room: room.origin,
                  actionKey: action.actionKey,
                  sequence,
                  boundary: 'before' as const,
                  through,
                }),
              ];
        }
        return !stopped && action.sequence > fragment.events.length
          ? [
              Object.freeze({
                room: room.origin,
                actionKey: action.actionKey,
                sequence: writer.nextSequence() - 1,
                boundary: 'after' as const,
              }),
            ]
          : [];
      }),
    );
  }
  if (stopped) return;
  if (fragment.blockedAt !== undefined) {
    throw new RewardAuthorshipBlocked(fragment.blockedAt, fragment.blockedDeadline);
  }
  if (options.stopAfterOutgoing && !reachedOutgoing) {
    fail(`${room.gameName} has no outgoing checkpoint for prefix composition`);
  }
  if (options.planEnd !== true && (options.outgoing !== undefined) !== projectedOutgoing) {
    fail(`${room.gameName} canonical outgoing projection does not match its lifecycle`);
  }

  /** Appends the room's events; `stopped` when a prefix stop ends the room early. */
  function composeLifecycleEvents(): 'stopped' | 'done' {
    // Whether an earlier fight of the biome placed Aetos, read as each phase starts: its
    // outcome follows with no other fight between.
    const aetosPlacedBefore = new Map<string, boolean>();
    for (const sourceEvent of fragment.events) {
      placed.set(sourceEvent.sequence, writer.nextSequence());
      const startedPhase =
        sourceEvent.kind === 'encounterStarted'
          ? effectiveEncounterPhases.find((candidate) => candidate.slotKey === sourceEvent.phaseKey)
          : undefined;
      if (
        sourceEvent.kind === 'encounterStarted' &&
        (startedPhase?.aetosWaves !== undefined || startedPhase?.aetosWave !== undefined)
      )
        aetosPlacedBefore.set(
          sourceEvent.phaseKey,
          writer
            .current()
            .ledgers.encounterCompletions.some(
              (entry) =>
                entry.origin.routeKey === room.origin.routeKey &&
                entry.origin.biomeKey === room.origin.biomeKey &&
                entry.aetosWave !== undefined,
            ),
        );
      const event =
        sourceEvent.kind === 'encounterCompleted'
          ? (() => {
              const phase = effectiveEncounterPhases.find(
                (candidate) => candidate.slotKey === sourceEvent.phaseKey,
              );
              // A press fight hosts no Aetos.
              if (
                phase === undefined ||
                (phase.aetosWaves === undefined && phase.aetosWave === undefined)
              )
                return sourceEvent;
              return Object.freeze({
                ...sourceEvent,
                aetos: assessAetosAppearance(
                  phase,
                  declaration.structuralTags.includes('Outdoor'),
                  sourceEvent.execution === 'skippedByFigLeaf',
                  aetosPlacedBefore.get(sourceEvent.phaseKey) === true,
                ),
              });
            })()
          : (sourceEvent.kind === 'encounterRecorded' || sourceEvent.kind === 'encounterStarted') &&
              room.kind === 'authored'
            ? withPressFightComposition(catalog, room, writer, sourceEvent, fail)
            : sourceEvent;
      if (
        options.stopAfterOutgoing &&
        options.continueThroughPostOutgoingActions === true &&
        event.kind === 'roomCommitted'
      ) {
        return 'stopped';
      }
      options.beforeEvent?.(writer, event);
      appendLifecycleEvent(writer, event, fail);
      appended.set(sourceEvent.sequence, writer.nextSequence() - 1);
      if (
        event.kind === 'roomExited' &&
        options.deferDeparture !== true &&
        options.planEnd !== true
      )
        writer.append({
          kind: 'roomDeparted',
          origin: room.origin,
          destination: options.departureDestination ?? 'newRoom',
        });
      options.afterEvent?.(writer, event);
      if (
        event.kind === 'outgoingGenerationCheckpoint' &&
        options.planEnd === true &&
        options.outgoing === undefined
      ) {
        reachedOutgoing = true;
        writer.append({ kind: 'emptyOutgoingGenerationCompleted', origin: room.origin });
      } else if (event.kind === 'outgoingGenerationCheckpoint') {
        reachedOutgoing = true;
        if ((options.outgoing === undefined && !options.stopAfterOutgoing) || projectedOutgoing) {
          fail(`${room.gameName} has no unique canonical outgoing projection`);
        }
        options.outgoing?.(writer, room);
        projectedOutgoing = options.outgoing !== undefined;
        if (
          options.stopAfterOutgoing &&
          options.continueThroughAcquisitionPoint === undefined &&
          options.continueThroughPostOutgoingActions !== true
        ) {
          return 'stopped';
        }
      }
      if (
        options.stopAfterOutgoing &&
        event.kind === 'acquisitionPointReached' &&
        event.point === options.continueThroughAcquisitionPoint
      ) {
        return 'stopped';
      }
    }
    return 'done';
  }
}

/**
 * A press fight's composition, generated where its script says: at the room's
 * entry view for a switch (RoomLogic.lua:4983-4992), at the press for a locked
 * door (`AttemptUseDoor`). The room's own phases come prepared.
 */
function withPressFightComposition(
  catalog: Catalog,
  room: Extract<CanonicalLifecycleRoom, { readonly kind: 'authored' }>,
  writer: HistorySegmentWriter,
  event: Extract<RoomLifecycleEvent, { readonly kind: 'encounterRecorded' | 'encounterStarted' }>,
  fail: (detail: string) => never,
): RoomLifecycleEvent {
  const fight = pressFightOf(room.roomActionRoster.eventGraph, event.phaseKey);
  if (fight === undefined) return event;
  const view =
    fight.script.generatedAt === 'entry' ? writer.roomEntry(room.origin) : writer.current();
  if (view === undefined) fail(`${room.gameName} pressed ${event.phaseKey} before entry`);
  const prepared =
    fight.press.kind === 'unlockExit'
      ? prepareUnlockExitEncounter(catalog, room, writer.routePosition, fight.press, view)
      : prepareChallengeSwitchEncounter(catalog, room, writer.routePosition, view);
  const customization = prepared?.phase.generatedCustomization;
  return Object.freeze({
    ...event,
    pressFight: true as const,
    ...(customization === undefined ? {} : { generatedCustomization: customization }),
  });
}

interface BiomeHistoryPrefixOptions {
  readonly routeKey: string;
  readonly routePosition: ResolvedRoutePosition;
  readonly biomeKey: string;
  readonly initialCounters: HistoryCounters;
  readonly seed?: HistoryStateView;
  readonly validateEncounterResolution?: boolean;
  readonly figLeafState?: FigLeafLifecycleState;
  readonly pendingSpellDrop?: boolean;
  readonly allSpellInvested?: boolean;
  readonly effectiveShadowRank?: number;
  /** Continue an earlier composition of this biome from one of its room starts. */
  readonly resume?: CompositionResume;
  readonly compose: (writer: HistorySegmentWriter) => void;
}

function composeBiomeHistoryPrefixResult({
  routeKey,
  routePosition,
  biomeKey,
  initialCounters,
  seed,
  validateEncounterResolution = false,
  figLeafState,
  pendingSpellDrop = false,
  allSpellInvested = false,
  effectiveShadowRank = 0,
  resume,
  compose,
}: BiomeHistoryPrefixOptions): EncounterValidatedBiomeHistoryPrefix {
  const builder = createEventBuilder({
    seed,
    validateEncounterResolution,
    pendingSpellDrop,
    allSpellInvested,
    effectiveShadowRank,
    routePosition,
    figLeafState,
    resume,
  });
  if (resume === undefined)
    appendEnvelope(builder, {
      kind: 'biomeStarted',
      origin: createBiomeAddress(routeKey, biomeKey),
      counters: Object.freeze({ ...initialCounters }),
    });
  try {
    compose(segmentWriter(builder));
  } catch (error) {
    if (!(error instanceof RewardAuthorshipBlocked)) throw error;
    return Object.freeze({
      history: builder.fold.prefix(),
      reachedActions: Object.freeze([...builder.reachedActions]),
      roomStarts: Object.freeze([...builder.roomStarts]),
      blockedAt: error.blockedAt,
      ...(error.blockedDeadline === undefined ? {} : { blockedDeadline: error.blockedDeadline }),
    });
  }
  return Object.freeze({
    history: builder.fold.prefix(),
    reachedActions: Object.freeze([...builder.reachedActions]),
    roomStarts: Object.freeze([...builder.roomStarts]),
  });
}

export function composeBiomeHistoryPrefix({
  routeKey,
  routePosition,
  biomeKey,
  initialCounters,
  seed,
  compose,
}: Omit<BiomeHistoryPrefixOptions, 'validateEncounterResolution'>): BiomeHistoryPrefix {
  return composeBiomeHistoryPrefixResult({
    routeKey,
    routePosition,
    biomeKey,
    initialCounters,
    ...(seed === undefined ? {} : { seed }),
    validateEncounterResolution: false,
    compose,
  }).history;
}

export function composeBiomeHistoryPrefixWithEncounterValidation(
  options: Omit<BiomeHistoryPrefixOptions, 'validateEncounterResolution'>,
): EncounterValidatedBiomeHistoryPrefix {
  return composeBiomeHistoryPrefixResult({
    ...options,
    validateEncounterResolution: true,
  });
}

/** The final biome's last room ends the run without a native LeaveRoom. */
export function biomeExitDestination(
  routePosition: ResolvedRoutePosition,
): RoomDepartureDestination {
  return routePosition.isLast ? 'runEnd' : 'biomeExit';
}

export function appendFixedRoomLinks(
  writer: HistorySegmentWriter,
  catalog: Catalog,
  biome: BiomeAddress,
  predecessor: CanonicalLifecycleRoom,
  fixedRoomLinks: readonly CanonicalFixedRoomLink[],
  exitDestination: RoomDepartureDestination,
  fail: (detail: string) => never,
): void {
  if (
    predecessor.origin.routeKey !== biome.routeKey ||
    predecessor.origin.biomeKey !== biome.biomeKey ||
    !predecessor.entered
  ) {
    fail('completion composer did not return the entered Preboss for this biome');
  }
  if (predecessor.kind !== 'authored') fail('fixed completion links require an authored Preboss');
  let source = predecessor;
  for (const [index, link] of fixedRoomLinks.entries()) {
    if (link.source.occurrenceId !== source.origin.occurrenceId) {
      fail('fixed completion link does not follow its predecessor');
    }
    // An unresolved boss door terminates the composed prefix at the Preboss,
    // exactly where the completeness verdict terminates. Folding on would hit
    // the provenance invariant, which every consumer that composes a prefix
    // without first consulting completeness — resource authoring, notably —
    // would surface as a hard error instead of the repairable
    // `batchRewardStoreMissing` finding the boss-door contract promises.
    const targetDeclaration = catalog.rooms.byKey[link.target.gameName];
    if (
      targetDeclaration !== undefined &&
      lacksEnteredStoreProvenance(link.target, targetDeclaration)
    ) {
      return;
    }
    appendStandaloneRoomCreated(writer, link.target, 'layoutCompletion');
    appendRoomLifecycle(writer, catalog, link.target, fail, {
      departureDestination: index === fixedRoomLinks.length - 1 ? exitDestination : 'newRoom',
    });
    source = link.target;
  }
}

function composeBiomeHistoryEnvelopeResult<
  Entry,
  Predecessor,
  CompletionPredecessor extends CanonicalLifecycleRoom,
>({
  catalog,
  routeKey,
  routePosition,
  biomeKey,
  initialCounters,
  seed,
  validateEncounterResolution = false,
  figLeafState,
  pendingSpellDrop = false,
  allSpellInvested = false,
  effectiveShadowRank = 0,
  resume,
  fixedRoomLinks,
  transitionEffects,
  composeEntry,
  composeBody,
  composeCompletionPredecessor,
  fail,
}: BiomeHistoryEnvelopeOptions<
  Entry,
  Predecessor,
  CompletionPredecessor
>): EncounterValidatedBiomeHistory {
  const biome = createBiomeAddress(routeKey, biomeKey);
  const builder = createEventBuilder({
    seed,
    validateEncounterResolution,
    pendingSpellDrop,
    allSpellInvested,
    effectiveShadowRank,
    routePosition,
    figLeafState,
    resume,
  });
  const writer = segmentWriter(builder);
  if (resume === undefined)
    appendEnvelope(builder, {
      kind: 'biomeStarted',
      origin: biome,
      counters: Object.freeze({ ...initialCounters }),
    });
  try {
    const entry = composeEntry(writer);
    const predecessor = composeBody(writer, entry);
    const completionPredecessor = composeCompletionPredecessor(writer, predecessor);
    if (fixedRoomLinks.length === 0) fail(`${biomeKey} completes without its fixed rooms`);
    appendFixedRoomLinks(
      writer,
      catalog,
      biome,
      completionPredecessor,
      fixedRoomLinks,
      biomeExitDestination(routePosition),
      fail,
    );
    appendEnvelope(builder, { kind: 'biomeCompleted', origin: biome });
    for (const effect of transitionEffects) {
      appendEnvelope(builder, {
        kind: 'biomeCounterReset',
        origin: biome,
        axis: effect.axis,
        value: 0,
      });
    }
  } catch (error) {
    if (error instanceof RewardAuthorshipBlocked) {
      return Object.freeze({
        kind: 'rewardBlocked',
        history: builder.fold.prefix(),
        blockedAt: error.blockedAt,
        ...(error.blockedDeadline === undefined ? {} : { blockedDeadline: error.blockedDeadline }),
      });
    }
    throw error;
  }
  return Object.freeze({
    kind: 'complete',
    history: builder.fold.complete(),
    reachedActions: Object.freeze([...builder.reachedActions]),
    roomStarts: Object.freeze([...builder.roomStarts]),
  });
}

export function composeBiomeHistoryEnvelope<
  Entry,
  Predecessor,
  CompletionPredecessor extends CanonicalLifecycleRoom,
>(
  options: Omit<
    BiomeHistoryEnvelopeOptions<Entry, Predecessor, CompletionPredecessor>,
    'validateEncounterResolution'
  >,
): CanonicalBiomeHistory {
  const result = composeBiomeHistoryEnvelopeResult({
    ...options,
    validateEncounterResolution: false,
  });
  if (result.kind !== 'complete') {
    throw new Error('ordinary biome composition unexpectedly encountered encounter validation');
  }
  return result.history;
}

export function composeBiomeHistoryEnvelopeWithEncounterValidation<
  Entry,
  Predecessor,
  CompletionPredecessor extends CanonicalLifecycleRoom,
>(
  options: Omit<
    BiomeHistoryEnvelopeOptions<Entry, Predecessor, CompletionPredecessor>,
    'validateEncounterResolution'
  >,
): EncounterValidatedBiomeHistory {
  return composeBiomeHistoryEnvelopeResult({
    ...options,
    validateEncounterResolution: true,
  });
}
