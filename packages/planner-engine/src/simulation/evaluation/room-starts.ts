import type {
  AuthoredBiomePlan,
  NextRoomDecision,
  OccurrenceId,
} from '../../authored-project/model';
import type { CompositionResume, CompositionRoomStart } from '../history/composition';
import type {
  BiomeHistoryPrefix,
  CanonicalBiomeHistory,
  ReachedHistoryRoomAction,
} from '../history/model';
import type { RewardWalkResume, RewardWalkRoomStarts } from '../rewards/biome/publication';

/**
 * A biome walk at each room start it reached, cut before the room's own
 * lifecycle and outside any open encounter: the composer's state there and
 * the reward walk's state there, with the plan the walk was made from. Under
 * upstream precedence a walk of a plan identical up to a room's start reaches
 * that start in this same state, so it may continue from it.
 */
export interface BiomeRoomStarts {
  readonly plan: AuthoredBiomePlan;
  readonly starts: readonly CompositionRoomStart[];
  /** The composed (uncut) history the starts index into, and its reached room actions. */
  readonly history: CanonicalBiomeHistory | BiomeHistoryPrefix;
  readonly reachedActions: readonly ReachedHistoryRoomAction[];
  readonly walks: RewardWalkRoomStarts;
}

/** Where a biome walk continues an earlier one. */
export interface BiomeResume {
  readonly composition: CompositionResume;
  readonly rewards: RewardWalkResume;
}

/** The sequence of a room start's first event in its history. */
export function roomStartSequence(
  history: CanonicalBiomeHistory | BiomeHistoryPrefix,
  start: CompositionRoomStart,
): number {
  return history.biomeStart.sequence + start.eventCount;
}

/** The walk's room starts, kept where the reward walk reached them. */
export function biomeRoomStarts(
  plan: AuthoredBiomePlan,
  composed: {
    readonly history: CanonicalBiomeHistory | BiomeHistoryPrefix;
    readonly reachedActions: readonly ReachedHistoryRoomAction[];
    readonly roomStarts: readonly CompositionRoomStart[];
  },
  walks: RewardWalkRoomStarts | undefined,
): BiomeRoomStarts | undefined {
  if (walks === undefined) return undefined;
  const starts = composed.roomStarts.filter((start) =>
    walks.bySequence.has(roomStartSequence(composed.history, start)),
  );
  if (starts.length === 0) return undefined;
  return Object.freeze({
    plan,
    starts: Object.freeze(starts),
    history: composed.history,
    reachedActions: composed.reachedActions,
    walks,
  });
}

/**
 * The room starts a later walk may continue from: those up to where the walk
 * published, since a block publishes the walk through its own position and a
 * walk continued past it could not.
 */
export function startsWithinPublished(
  starts: BiomeRoomStarts,
  published: CanonicalBiomeHistory | BiomeHistoryPrefix,
): BiomeRoomStarts | undefined {
  const through = (published.events.at(-1)?.sequence ?? 0) + 1;
  const kept = starts.starts.filter((start) => roomStartSequence(starts.history, start) <= through);
  if (kept.length === starts.starts.length) return starts;
  return kept.length === 0 ? undefined : Object.freeze({ ...starts, starts: Object.freeze(kept) });
}

/**
 * The latest room start of `previous` whose upstream `plan` leaves identical:
 * every room entered before it, the decisions those rooms own, the rooms
 * their doors created, and the biome's own state. Undefined means a fresh walk.
 */
export function resumeBiomeWalk(
  previous: BiomeRoomStarts,
  plan: AuthoredBiomePlan,
): BiomeResume | undefined {
  const before = previous.plan;
  if (
    !sameAuthored(before.state, plan.state) ||
    !sameAuthored(before.echoKeepsakeReplayResults, plan.echoKeepsakeReplayResults) ||
    before.topology === null ||
    plan.topology === null ||
    before.topology.startOccurrenceId !== plan.topology.startOccurrenceId
  )
    return undefined;
  const beforeOccurrences = new Map(
    before.topology.occurrences.map((occurrence) => [occurrence.occurrenceId, occurrence]),
  );
  const occurrences = new Map(
    plan.topology.occurrences.map((occurrence) => [occurrence.occurrenceId, occurrence]),
  );
  const beforeDecisions = decisionsBySource(before.topology.decisions);
  const decisions = decisionsBySource(plan.topology.decisions);
  const events = previous.history.events;
  for (const start of [...previous.starts].reverse()) {
    const sequence = roomStartSequence(previous.history, start);
    const walk = previous.walks.bySequence.get(sequence);
    if (walk === undefined) continue;
    const entered = new Set<OccurrenceId>();
    const created = new Set<OccurrenceId>();
    // A door the plan does not take is judged where it is created, content and all.
    const unpicked = new Set<OccurrenceId>();
    let hubEntered = false;
    for (const event of events) {
      if (event.sequence >= sequence) break;
      if (event.kind === 'roomEntered' || event.kind === 'roomRestored') {
        if (event.origin.kind === 'occurrence') entered.add(event.origin.occurrenceId);
        else hubEntered = true;
      } else if (event.kind === 'roomCreated' && event.origin.kind === 'occurrence')
        ('picked' in event && event.picked === false ? unpicked : created).add(
          event.origin.occurrenceId,
        );
    }
    const upstreamIdentical =
      [...entered].every((id) => sameAuthored(beforeOccurrences.get(id), occurrences.get(id))) &&
      [...created].every(
        (id) =>
          entered.has(id) || beforeOccurrences.get(id)?.gameName === occurrences.get(id)?.gameName,
      ) &&
      [...unpicked].every(
        (id) => entered.has(id) || sameAuthored(beforeOccurrences.get(id), occurrences.get(id)),
      ) &&
      [...beforeDecisions.keys(), ...decisions.keys()].every(
        (source) =>
          !ownedUpstream(source, entered, hubEntered) ||
          sameAuthored(beforeDecisions.get(source), decisions.get(source)),
      ) &&
      before.topology.fixedRoomLinks.every(
        (link) =>
          !entered.has(link.sourceOccurrenceId) ||
          plan.topology!.fixedRoomLinks.some((candidate) => sameAuthored(candidate, link)),
      );
    if (!upstreamIdentical) continue;
    return Object.freeze({
      composition: Object.freeze({
        start,
        events,
        reachedActions: previous.reachedActions,
        views: previous.history.viewsBySequence,
        roomStarts: previous.starts,
      }),
      rewards: Object.freeze({
        start: sequence,
        received: walk.received,
        emissions: previous.walks.emissions.slice(0, walk.emissionCount),
      }),
    });
  }
  return undefined;
}

/**
 * Whether two authored values are the same. Commands rebuild a biome's plan,
 * so an unchanged occurrence or decision is equal rather than identical.
 */
function sameAuthored(left: unknown, right: unknown): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

/** Each decision by the room or Hub that owns it, as `occurrence:<id>`, `hub:<key>` or `local:<id>:<group>`. */
function decisionsBySource(
  decisions: readonly NextRoomDecision[],
): ReadonlyMap<string, NextRoomDecision> {
  return new Map<string, NextRoomDecision>(
    decisions.map((decision): readonly [string, NextRoomDecision] => {
      switch (decision.kind) {
        case 'exit':
          return [
            decision.source.kind === 'occurrence'
              ? `occurrence:${decision.source.occurrenceId}`
              : `hub:${decision.source.decisionKey}`,
            decision,
          ] as const;
        case 'hub':
          return [`hubDecision:${decision.source.occurrenceId}`, decision] as const;
        case 'localVisit':
          return [`local:${decision.sourceOccurrenceId}:${decision.groupKey}`, decision] as const;
      }
    }),
  );
}

/** Whether a decision belongs to a room the walk entered before the start. */
function ownedUpstream(
  source: string,
  entered: ReadonlySet<OccurrenceId>,
  hubEntered: boolean,
): boolean {
  const [kind, id] = source.split(':') as [string, OccurrenceId];
  return kind === 'hub' ? hubEntered : entered.has(id);
}
