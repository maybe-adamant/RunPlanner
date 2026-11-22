import {
  createBiomeAddress,
  createRoomActionAddress,
  type RoomActionAddress,
  type SteadyGrowthOutcomeAddress,
  type TranscendentEmbryoOutcomeAddress,
  type OccurrenceAddress,
} from '../../authored-project/addresses';
import type { RoomActionReference } from '../../authored-project/model';
import {
  cagePhase,
  nextWheelsOpen,
  roomActionOpeningPoint,
  roomEventActive,
  roomEventPlaces,
  roomEventPointPasses,
  scopeRoomEventGraph,
  type RoomEvent,
  type RoomEventGraph,
  type RoomEventGraphPhase,
  type RoomEventPoint,
} from '../../authored-project/room-actions/event-graph';
import { roomActionKey } from '../../authored-project/room-actions/state';
import { semanticAddressKey } from '../../authored-project/addresses';
import { doorsReadyAfterRank } from '../../authored-project/room-actions/order-assessment';
import { isWheelContact, type RoomActionRoster, type RoomActionRow } from './model';

/** A Timeline boundary: one event of the room's graph. */
export type RoomLifecycleBoundary = RoomEvent;

export type RoomLifecycleTimelineEntry =
  | {
      readonly kind: 'boundary';
      readonly boundary: RoomLifecycleBoundary;
      /** The ranked action position at which the seam is rendered. */
      readonly rank: number;
      readonly placement: 'before' | 'after';
      /**
       * The placed row whose verb starts this encounter marker (a cage's Unlock, a gate
       * pickup, a wheel's choice, a press), which the marker stands right after. Absent
       * where the marker follows the event before it, or its row is unplaced or ranked
       * where the marker cannot follow it.
       */
      readonly trigger?: RoomActionAddress;
      /**
       * Its phase's fight is over here as the Timeline shows it, where the fight's gold
       * settles: Combat ended where it stands apart, else the encounter's end, else
       * Boss defeated.
       */
      readonly fightOver?: true;
    }
  | {
      readonly kind: 'action';
      readonly action: RoomActionRow;
      readonly rank: number;
      /** Engine-owned phase grouping for multi-encounter room workbenches. */
      readonly phaseKey?: string;
    }
  | {
      readonly kind: 'automaticEffect';
      readonly effect: 'steadyGrowth' | 'transcendentEmbryo';
      readonly address: SteadyGrowthOutcomeAddress | TranscendentEmbryoOutcomeAddress;
      readonly boundary: Extract<RoomLifecycleBoundary, { readonly kind: 'encounterEnd' }>;
      readonly rank: number;
      readonly phaseKey: string;
    };

type RoomLifecycleBoundaryEntry = Extract<
  RoomLifecycleTimelineEntry,
  { readonly kind: 'boundary' }
>;

export interface RoomLifecycleTimeline {
  readonly owner: OccurrenceAddress;
  readonly graph: RoomEventGraph;
  readonly entries: readonly RoomLifecycleTimelineEntry[];
  readonly boundaries: readonly RoomLifecycleBoundary[];
  /** The doors open after this many ranked rows: the slot of Doors open. */
  readonly doorsAfterRank: number;
  /** Retained unranked/stale action rows remain available to a repair surface. */
  readonly repairRows: readonly RoomActionRow[];
}

export interface RoomLifecycleTimelineInput {
  readonly owner: OccurrenceAddress;
  readonly roomActionRoster: RoomActionRoster;
}

function appendAutomaticTimelineEffects(
  timeline: RoomLifecycleTimeline,
  effects: readonly Extract<RoomLifecycleTimelineEntry, { readonly kind: 'automaticEffect' }>[],
): RoomLifecycleTimeline {
  if (effects.length === 0) return timeline;
  type AutomaticEffect = Extract<RoomLifecycleTimelineEntry, { readonly kind: 'automaticEffect' }>;
  const byPhase = new Map<string, AutomaticEffect[]>();
  const allEffects = [
    ...timeline.entries.filter(
      (entry): entry is AutomaticEffect => entry.kind === 'automaticEffect',
    ),
    ...effects,
  ];
  for (const effect of allEffects)
    byPhase.set(effect.phaseKey, [...(byPhase.get(effect.phaseKey) ?? []), effect]);
  const order = (effect: AutomaticEffect) => (effect.effect === 'steadyGrowth' ? 0 : 1);
  const phaseEffects = (phaseKey: string) =>
    (byPhase.get(phaseKey) ?? []).sort((left, right) => order(left) - order(right));
  const entries: RoomLifecycleTimelineEntry[] = [];
  for (const entry of timeline.entries) {
    if (entry.kind === 'automaticEffect') continue;
    entries.push(entry);
    if (entry.kind === 'boundary' && entry.boundary.kind === 'encounterEnd')
      entries.push(...phaseEffects(entry.boundary.phaseKey));
  }
  return Object.freeze({ ...timeline, entries: Object.freeze(entries) });
}

/** A reached automatic outcome at the encounter end where its cycle landed. */
export interface LandedTimelineOutcome<Address> {
  readonly address: Address;
  readonly owner: OccurrenceAddress;
  readonly phaseKey: string;
}

/**
 * Add reached Steady Growth checkpoints to the engine-owned room timeline,
 * right after their phase's Encounter ended. Consumers render that engine order.
 */
export function appendSteadyGrowthTimelineEffects(
  timeline: RoomLifecycleTimeline,
  outcomes: readonly LandedTimelineOutcome<SteadyGrowthOutcomeAddress>[],
): RoomLifecycleTimeline {
  const owned = outcomes.filter(
    (outcome) => semanticAddressKey(outcome.owner) === semanticAddressKey(timeline.owner),
  );
  if (owned.length === 0) return timeline;
  const effects = owned.flatMap((outcome) => {
    const boundary = timeline.entries.find(
      (entry) =>
        entry.kind === 'boundary' &&
        entry.boundary.kind === 'encounterEnd' &&
        entry.boundary.phaseKey === outcome.phaseKey,
    );
    return boundary?.kind === 'boundary' && boundary.boundary.kind === 'encounterEnd'
      ? [
          Object.freeze({
            kind: 'automaticEffect' as const,
            effect: 'steadyGrowth' as const,
            address: outcome.address,
            boundary: boundary.boundary,
            phaseKey: outcome.phaseKey,
            rank: boundary.rank,
          }),
        ]
      : [];
  });
  return appendAutomaticTimelineEffects(timeline, effects);
}

/**
 * Add reached Transcendent Embryo checkpoints at their owning phase's end
 * effects. The checkpoint is automatic and remains outside the room
 * action order, just like Steady Growth.
 */
export function appendTranscendentEmbryoTimelineEffects(
  timeline: RoomLifecycleTimeline,
  outcomes: readonly LandedTimelineOutcome<TranscendentEmbryoOutcomeAddress>[],
): RoomLifecycleTimeline {
  const owned = outcomes.filter(
    (outcome) => semanticAddressKey(outcome.owner) === semanticAddressKey(timeline.owner),
  );
  if (owned.length === 0) return timeline;
  const effects = owned.flatMap((outcome) => {
    const boundary = timeline.entries.find(
      (entry) =>
        entry.kind === 'boundary' &&
        entry.boundary.kind === 'encounterEnd' &&
        entry.boundary.phaseKey === outcome.phaseKey,
    );
    return boundary?.kind === 'boundary' && boundary.boundary.kind === 'encounterEnd'
      ? [
          Object.freeze({
            kind: 'automaticEffect' as const,
            effect: 'transcendentEmbryo' as const,
            address: outcome.address,
            boundary: boundary.boundary,
            phaseKey: outcome.phaseKey,
            rank: boundary.rank,
          }),
        ]
      : [];
  });
  return appendAutomaticTimelineEffects(timeline, effects);
}

function actionRank(roster: RoomActionRoster, reference: RoomActionReference): number | undefined {
  const key = roomActionKey(reference);
  return roster.rows.find((candidate) => candidate.key === key)?.rank ?? undefined;
}

function firstRank(
  rows: readonly RoomActionRow[],
  predicate: (row: RoomActionRow) => boolean,
): number | undefined {
  return rows.find(predicate)?.rank ?? undefined;
}

function lastRank(
  rows: readonly RoomActionRow[],
  predicate: (row: RoomActionRow) => boolean,
): number | undefined {
  const matches = rows.filter(predicate);
  return matches.length === 0 ? undefined : (matches[matches.length - 1]!.rank ?? undefined);
}

function boundaryEntry(
  point: RoomLifecycleBoundary,
  rank: number,
  placement: 'before' | 'after',
  trigger?: RoomActionAddress,
): RoomLifecycleBoundaryEntry {
  return Object.freeze({
    kind: 'boundary',
    boundary: point,
    rank,
    placement,
    ...(trigger === undefined ? {} : { trigger }),
  });
}

/** The graph's events that stand on the Timeline: every event with a marker. */
function timelineEvents(graph: RoomEventGraph): readonly RoomEvent[] {
  return graph.events.filter((event) => !('markers' in event) || event.markers !== 'none');
}

function boundarySlot(entry: RoomLifecycleBoundaryEntry): number {
  return Math.max(0, entry.placement === 'before' ? entry.rank - 1 : entry.rank);
}

/**
 * Populate one profile-owned lifecycle skeleton with the occurrence's exact
 * authored action rows. Ranks choose inter-action slots; they never create or
 * reorder lifecycle points.
 */
export function assembleRoomLifecycleTimeline(
  input: RoomLifecycleTimelineInput,
): RoomLifecycleTimeline {
  const { roomActionRoster: roster } = input;
  const structure = roster.eventGraph;
  const entries: RoomLifecycleTimelineEntry[] = [];
  const rankedRows = roster.rows
    .filter((row) => row.rank !== null && !row.stale)
    .sort((left, right) => left.rank! - right.rank!);
  const finalRank = rankedRows.reduce((rank, row) => Math.max(rank, row.rank!), 0);
  const phaseByKey = new Map(structure.phases.map((phase) => [phase.phaseKey, phase]));
  const rowByRank = new Map(rankedRows.map((row) => [row.rank!, row]));
  const biome = createBiomeAddress(input.owner.routeKey, input.owner.biomeKey);
  /** A marker its placed trigger row starts stands right after that row. */
  const triggered = (
    point: RoomLifecycleBoundary,
    trigger: RoomActionReference,
    rank: number,
  ): RoomLifecycleBoundaryEntry => {
    const key = roomActionKey(trigger);
    return boundaryEntry(
      point,
      rank,
      'after',
      rowByRank.get(rank)?.key === key
        ? createRoomActionAddress(biome, input.owner.occurrenceId, key)
        : undefined,
    );
  };
  const finalPhaseKey = structure.phases.at(-1)?.phaseKey;
  const combatEndedPhaseKeys = new Set(
    structure.events.flatMap((event) => (event.kind === 'combatEnded' ? [event.phaseKey] : [])),
  );

  /** The row whose press or cage begins a phase's encounter, when a row does. */
  const beginningRow = (phaseKey: string): RoomActionReference | undefined => {
    const begun = structure.events.find(
      (event) => event.kind === 'encounterBegun' && event.phaseKey === phaseKey,
    );
    return begun?.kind === 'encounterBegun' && begun.trigger.kind === 'action'
      ? begun.trigger.action
      : undefined;
  };

  const wheelRow = ({ contact }: RoomActionRow): string | undefined =>
    isWheelContact(contact) ? contact.wheelKey : undefined;
  // Only a delivery or clocked drop spawns at end effects; the walk names which, so its
  // row stands with the room's last phase and never places a Wheels open.
  const endEffectsRow = (row: RoomActionRow, phaseKey: string): boolean =>
    row.bounds.spawn.kind === 'endEffects' && phaseKey === finalPhaseKey;

  const rowsForPhase = (phase: RoomEventGraphPhase): readonly RoomActionRow[] =>
    rankedRows.filter((row) => {
      if (phase.rewardWheelKey !== undefined) return wheelRow(row) === phase.rewardWheelKey;
      if (cagePhase(structure, phase.phaseKey))
        return (
          (row.bounds.spawn.kind === 'encounterEnd' &&
            row.bounds.spawn.phaseKey === phase.phaseKey) ||
          endEffectsRow(row, phase.phaseKey)
        );
      return (
        row.contact.kind === 'beforeCombat' ||
        (row.contact.kind === 'afterCombat' && phase.phaseKey === finalPhaseKey) ||
        endEffectsRow(row, phase.phaseKey)
      );
    });

  const firstPostCombatRankForPhase = (phase: RoomEventGraphPhase): number | undefined => {
    const phaseRows = rowsForPhase(phase);
    return phase.rewardWheelKey === undefined
      ? firstRank(
          phaseRows,
          (row) => row.contact.kind === 'afterCombat' || endEffectsRow(row, phase.phaseKey),
        )
      : firstRank(phaseRows, (row) => row.contact.kind === 'afterWheelPhase');
  };

  const place = roomEventPlaces(structure);
  const opening = (row: RoomActionRow) => place(roomActionOpeningPoint(row.bounds));

  // The slot of the last boundary placed; boundaries follow the structure's order.
  let precedingSlot = 0;

  /**
   * Where the fight an unplaced cage or wheel choice starts would start: after
   * the executable rows of its window the walk reaches before it, from the
   * last boundary placed, up to the first row of a later window or one it
   * cannot take. Undefined while a required action due by then is missing,
   * since the walk stops there first.
   */
  const unplacedStartRank = (start: RoomActionReference, fromSlot: number): number | undefined => {
    const startRow = roster.rows.find((row) => row.key === roomActionKey(start));
    if (startRow === undefined) return undefined;
    const ordinal = opening(startRow);
    if (
      roster.rows.some(
        (row) =>
          row.rank === null &&
          row.participation === 'required' &&
          !row.stale &&
          roomEventPointPasses(place, roomActionOpeningPoint(startRow.bounds), row.bounds.deadline),
      )
    )
      return undefined;
    let rank: number | undefined;
    for (const row of rankedRows) {
      if (row.rank! <= fromSlot) continue;
      if (!row.executable || opening(row) > ordinal) break;
      rank = row.rank!;
    }
    return rank;
  };

  /** Combat: after its gate row, or after the rows that precede an automatic start. */
  const desiredCombat = (
    point: Extract<RoomLifecycleBoundary, { readonly kind: 'encounterStarted' }>,
    begun: Extract<RoomLifecycleBoundary, { readonly kind: 'encounterBegun' }> | undefined,
  ): RoomLifecycleBoundaryEntry => {
    // A cage's or press's row begins its fight, and a wheel's choice or a gate pickup starts it.
    const start =
      (begun?.trigger.kind === 'action' ? begun.trigger.action : undefined) ??
      (point.trigger.kind === 'action' ? point.trigger.action : undefined);
    if (start !== undefined) {
      const placed = actionRank(roster, start);
      if (placed !== undefined) return triggered(point, start, placed);
      const unplaced = unplacedStartRank(start, precedingSlot);
      return unplaced === undefined
        ? boundaryEntry(point, 0, 'before')
        : boundaryEntry(point, unplaced, 'after');
    }
    const lastPreCombatRank = lastRank(rankedRows, (row) => row.contact.kind === 'beforeCombat');
    return lastPreCombatRank === undefined
      ? boundaryEntry(point, 0, 'before')
      : boundaryEntry(point, lastPreCombatRank, 'after');
  };

  /** Where a phase's fight is over: before its first post-combat row, or after its last row. */
  const combatOver = (
    point: Extract<RoomLifecycleBoundary, { readonly kind: 'combatEnded' | 'encounterEnd' }>,
  ): RoomLifecycleBoundaryEntry => {
    // A fight its row begins ends with that row.
    const begunBy = beginningRow(point.phaseKey);
    if (begunBy !== undefined)
      return boundaryEntry(point, actionRank(roster, begunBy) ?? 0, 'after');
    const phase = phaseByKey.get(point.phaseKey);
    if (phase === undefined) throw new Error(`unknown lifecycle phase ${point.phaseKey}`);
    const phaseRows = rowsForPhase(phase);
    const firstPostCombatRank = firstPostCombatRankForPhase(phase);
    const rank =
      firstPostCombatRank ??
      actionRank(
        roster,
        phase.rewardWheelKey === undefined
          ? Object.freeze({ kind: 'interactEncounter', phaseKey: phase.phaseKey })
          : Object.freeze({
              kind: 'chooseRewardWheel',
              wheelKey: phase.rewardWheelKey,
            }),
      ) ??
      lastRank(phaseRows, () => true) ??
      0;
    return boundaryEntry(point, rank, firstPostCombatRank === undefined ? 'after' : 'before');
  };

  const desiredBoundary = (point: RoomLifecycleBoundary): RoomLifecycleBoundaryEntry => {
    switch (point.kind) {
      case 'roomEntered':
        return boundaryEntry(point, 0, 'before');
      case 'encounterBegun': {
        // An encounter no gate separates from its Combat stands where its Combat does.
        const combat = structure.events.find(
          (event): event is Extract<RoomLifecycleBoundary, { readonly kind: 'encounterStarted' }> =>
            event.kind === 'encounterStarted' && event.phaseKey === point.phaseKey,
        );
        if (combat?.trigger.kind === 'automatic') {
          const at = desiredCombat(combat, point);
          return boundaryEntry(point, at.rank, at.placement, at.trigger);
        }
        // A cage's row begins it; otherwise it begins with what came before (room
        // entry, Wheels open, the previous phase's end).
        if (point.trigger.kind === 'action') {
          const placed = actionRank(roster, point.trigger.action);
          if (placed !== undefined) return triggered(point, point.trigger.action, placed);
          const unplaced = unplacedStartRank(point.trigger.action, precedingSlot);
          if (unplaced !== undefined) return boundaryEntry(point, unplaced, 'after');
        }
        return boundaryEntry(point, 0, 'before');
      }
      case 'encounterStarted':
        return desiredCombat(
          point,
          structure.events.find(
            (event): event is Extract<RoomLifecycleBoundary, { readonly kind: 'encounterBegun' }> =>
              event.kind === 'encounterBegun' && event.phaseKey === point.phaseKey,
          ),
        );
      case 'bossDefeated': {
        const phase = phaseByKey.get(point.phaseKey);
        if (phase === undefined) throw new Error(`unknown lifecycle phase ${point.phaseKey}`);
        const firstPostCombatRank = firstPostCombatRankForPhase(phase);
        return boundaryEntry(
          point,
          firstPostCombatRank ?? lastRank(rowsForPhase(phase), () => true) ?? 0,
          firstPostCombatRank === undefined ? 'after' : 'before',
        );
      }
      // An encounter that waits for the room to be ready ends after the required rows its
      // fight spawned; until then its Combat ended stands where its end would.
      case 'encounterEnd':
        if (combatEndedPhaseKeys.has(point.phaseKey))
          return boundaryEntry(
            point,
            lastRank(
              rankedRows,
              (row) =>
                row.participation === 'required' &&
                row.bounds.spawn.kind === 'combatEnded' &&
                row.bounds.spawn.phaseKey === point.phaseKey,
            ) ?? 0,
            'after',
          );
        return combatOver(point);
      case 'combatEnded':
        return combatOver(point);
      // The next wheels roll right after the previous phase's end effects; a first
      // phase's wheels open with the room.
      case 'wheelsOpen': {
        if (point.afterPhaseKey === undefined) return boundaryEntry(point, 0, 'after');
        const openedOrdinal = place(
          Object.freeze({ kind: 'endEffects' as const, phaseKey: point.afterPhaseKey }),
        );
        return boundaryEntry(
          point,
          lastRank(
            rankedRows,
            (row) =>
              row.participation === 'required' &&
              row.bounds.spawn.kind !== 'endEffects' &&
              opening(row) < openedOrdinal,
          ) ?? 0,
          'after',
        );
      }
      // The doors open right after the row that makes the exits ready: the last
      // required one before them, once every encounter has ended.
      case 'doorsOpened':
        return boundaryEntry(point, doorsReadyAfterRank(roster.rows).afterRank, 'after');
    }
  };

  // Where each phase's fight is over on the Timeline: the first of these its graph shows.
  const fightOverKeys = new Map<string, string>();
  for (const kind of ['combatEnded', 'encounterEnd', 'bossDefeated'] as const)
    for (const event of timelineEvents(structure))
      if (event.kind === kind && !fightOverKeys.has(event.phaseKey))
        fightOverKeys.set(event.phaseKey, event.key);
  const withFightOver = (entry: RoomLifecycleBoundaryEntry): RoomLifecycleBoundaryEntry =>
    'phaseKey' in entry.boundary &&
    fightOverKeys.get(entry.boundary.phaseKey) === entry.boundary.key
      ? Object.freeze({ ...entry, fightOver: true as const })
      : entry;

  // A Nemesis random event's events carry no marker, so they hold no Timeline position.
  const boundaryEntries = timelineEvents(structure).map((point) => {
    const desired = desiredBoundary(point);
    const desiredSlot = boundarySlot(desired);
    const slot = Math.max(precedingSlot, desiredSlot);
    precedingSlot = slot;
    return Object.freeze({
      entry: withFightOver(
        slot === desiredSlot
          ? desired
          : // Moved forward past contradictory ranks, it no longer follows its trigger row.
            boundaryEntry(desired.boundary, slot, 'after'),
      ),
      slot,
    });
  });
  const boundaryBySlot = new Map<number, RoomLifecycleBoundaryEntry[]>();
  for (const { entry, slot } of boundaryEntries) {
    const at = boundaryBySlot.get(slot) ?? [];
    at.push(entry);
    boundaryBySlot.set(slot, at);
  }
  const finalSlot = Math.max(finalRank, ...boundaryEntries.map(({ slot }) => slot));
  for (let slot = 0; slot <= finalSlot; slot += 1) {
    entries.push(...(boundaryBySlot.get(slot) ?? []));
    const row = rowByRank.get(slot + 1);
    if (row !== undefined) {
      const phaseKey =
        // A wheel's rerolls, choice and spoils stand in its phase's encounter.
        (wheelRow(row) === undefined ? undefined : row.contact.phaseKey) ??
        ('phaseKey' in row.reference ? row.reference.phaseKey : undefined);
      entries.push(
        Object.freeze({
          kind: 'action',
          action: row,
          rank: row.rank!,
          ...(phaseKey === undefined ? {} : { phaseKey }),
        }),
      );
    }
  }

  return Object.freeze({
    owner: input.owner,
    graph: structure,
    entries: Object.freeze(entries),
    boundaries: Object.freeze(boundaryEntries.map(({ entry }) => entry.boundary)),
    doorsAfterRank:
      boundaryEntries.find(({ entry }) => entry.boundary.kind === 'doorsOpened')?.slot ?? 0,
    repairRows: Object.freeze(roster.rows.filter((row) => row.rank === null || row.stale)),
  });
}

/** Whether a scoped phase prefix keeps a Timeline entry: one of a dormant phase never plays. */
export function roomLifecycleEntryActive(
  scopedGraph: RoomEventGraph,
  entry: RoomLifecycleTimeline['entries'][number],
): boolean {
  switch (entry.kind) {
    case 'boundary':
      return roomEventActive(scopedGraph, entry.boundary);
    case 'action':
      return (
        entry.phaseKey === undefined || scopedGraph.activeEncounterSlotKeys.includes(entry.phaseKey)
      );
    case 'automaticEffect':
      return scopedGraph.activeEncounterSlotKeys.includes(entry.phaseKey);
  }
}

/** Apply an engine-assessed active phase prefix without reconstructing the graph in a consumer. */
export function scopeRoomLifecycleTimeline(
  timeline: RoomLifecycleTimeline,
  activePhaseKeys: readonly string[],
): RoomLifecycleTimeline {
  const graph = scopeRoomEventGraph(timeline.graph, activePhaseKeys);
  if (graph === timeline.graph) return timeline;
  const entries = timeline.entries.filter((entry) => roomLifecycleEntryActive(graph, entry));
  return Object.freeze({
    owner: timeline.owner,
    graph,
    entries: Object.freeze(entries),
    boundaries: Object.freeze(
      timeline.boundaries.filter((boundary) => roomEventActive(graph, boundary)),
    ),
    doorsAfterRank: timeline.doorsAfterRank,
    repairRows: timeline.repairRows,
  });
}

/**
 * The Timeline entry at which a room event point has happened: its own
 * boundary (a fight is over at its encounter's end where no Combat ended stands apart), a gate at its encounter's begin (at the event before it for an
 * encounter that begins on its own, such as a Ship phase's Wheels open), end effects at the Wheels open they open or else at the encounter's
 * end, the exits being ready at Doors open, and leaving past every entry. A
 * point the Timeline shows no marker for (a row-placed phase's) is no later
 * than room entry.
 */
export function roomLifecycleEntryOfPoint(
  timeline: Pick<RoomLifecycleTimeline, 'entries' | 'graph'>,
  point: RoomEventPoint,
): number {
  const { entries, graph } = timeline;
  const boundaryIndex = (matches: (boundary: RoomLifecycleBoundary) => boolean) =>
    entries.findIndex((candidate) => candidate.kind === 'boundary' && matches(candidate.boundary));
  const ofPhase = (kind: RoomLifecycleBoundary['kind'], phaseKey: string) =>
    boundaryIndex(
      (boundary) =>
        boundary.kind === kind && 'phaseKey' in boundary && boundary.phaseKey === phaseKey,
    );
  const wheelOpens = (wheelKey: string) =>
    boundaryIndex((boundary) => boundary.kind === 'wheelsOpen' && boundary.wheelKey === wheelKey);
  const encounterEnd = (phaseKey: string) => {
    const end = ofPhase('encounterEnd', phaseKey);
    return end >= 0 ? end : ofPhase('bossDefeated', phaseKey);
  };
  let index: number;
  switch (point.kind) {
    case 'roomEntered':
      index = boundaryIndex((boundary) => boundary.kind === 'roomEntered');
      break;
    case 'wheelsOpen':
      index = wheelOpens(point.wheelKey);
      break;
    case 'gate': {
      const begun = ofPhase('encounterBegun', point.phaseKey);
      const entry = entries[begun];
      // An encounter that begins on its own begins as the event before it happens.
      index =
        entry?.kind === 'boundary' &&
        entry.boundary.kind === 'encounterBegun' &&
        entry.boundary.trigger.kind === 'automatic'
          ? entries.findLastIndex(
              (candidate, candidateIndex) =>
                candidateIndex < begun && candidate.kind === 'boundary',
            )
          : begun;
      break;
    }
    case 'encounterStarted':
      index = ofPhase('encounterStarted', point.phaseKey);
      break;
    case 'combatEnded': {
      const over = ofPhase('combatEnded', point.phaseKey);
      index = over >= 0 ? over : encounterEnd(point.phaseKey);
      break;
    }
    case 'encounterEnd':
      index = encounterEnd(point.phaseKey);
      break;
    case 'endEffects': {
      const next = nextWheelsOpen(graph, point.phaseKey);
      index = next === undefined ? encounterEnd(point.phaseKey) : wheelOpens(next.wheelKey);
      break;
    }
    case 'doorsOpened':
    case 'exitsReady':
      index = boundaryIndex((boundary) => boundary.kind === 'doorsOpened');
      break;
    case 'leave':
      return entries.length;
  }
  return Math.max(0, index);
}
