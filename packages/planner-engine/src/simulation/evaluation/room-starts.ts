import type {
  AuthoredBiomePlan,
  AuthoredRewardState,
  AuthoredRoomState,
  FixedRoomLink,
  NextRoomDecision,
  OccurrenceId,
  RerolledRewardState,
  RoomOccurrence,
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
  // A start cut right after the last published event is still inside it: nothing past it ran.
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
          entered.has(id) ||
          sameAuthored(
            creationContent(beforeOccurrences.get(id)),
            creationContent(occurrences.get(id)),
          ),
      ) &&
      [...unpicked].every(
        (id) => entered.has(id) || sameAuthored(beforeOccurrences.get(id), occurrences.get(id)),
      ) &&
      [...new Set([...beforeDecisions.keys(), ...decisions.keys()])].every((key) => {
        const owned = beforeDecisions.get(key) ?? decisions.get(key)!;
        return (
          !ownedUpstream(owned.owner, entered, hubEntered) ||
          sameAuthored(beforeDecisions.get(key)?.decision, decisions.get(key)?.decision)
        );
      }) &&
      sameAuthored(
        linksLeaving(before.topology.fixedRoomLinks, entered),
        linksLeaving(plan.topology.fixedRoomLinks, entered),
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
 * What a taken door's creation and the presses on it read of the room it
 * leads to, before the room is entered: everything but what only the room's
 * own lifecycle reads. The room's reward offers are drawn when its door is
 * created; the choices made on them (trait offers, dispositions, an
 * item's results) are read where the room is played, as are its own rows,
 * encounters, layout, features and in-room draws (Shop stock, Ship wheels,
 * Fields optional rewards). Anything not named here is compared. Each name
 * holds only while the engine reads it in the room: the engine draws Shop
 * stock at entry (the game at `LeaveRoom`, before the entry save), and a field
 * the engine starts reading at creation must leave the list.
 */
function creationContent(occurrence: RoomOccurrence | undefined): unknown {
  if (occurrence === undefined) return undefined;
  return {
    ...without(occurrence, PLAYED_IN_ROOM),
    state: stateCreationContent(occurrence.state),
    ...(occurrence.rerolledIncomingReward === undefined
      ? {}
      : // A rerolled door's generation reads no acquisition; the room acquires it.
        { rerolledIncomingReward: redrawContent(occurrence.rerolledIncomingReward) }),
  };
}

/** A room's parts read only where the room itself is played. */
const PLAYED_IN_ROOM: readonly (keyof RoomOccurrence)[] = [
  'roomActions',
  'encounters',
  'layout',
  'keepsakeRack',
  'eris',
  'challengeSwitch',
  'lockedExits',
  'fountainRarityResult',
  'steadyGrowthOutcomes',
  'transcendentEmbryoOutcomes',
  'purgingPool',
  'hermesShrine',
  'stygianWell',
  'infernalContractPedestal',
  'phantomExit',
  'additionalExits',
  'acquisitionSites',
];

function stateCreationContent(state: AuthoredRoomState): unknown {
  switch (state.kind) {
    case 'none':
      return state;
    case 'fixed':
    case 'counted':
    case 'ephyraCombat':
    case 'freeReward':
    case 'anomaly':
      return { ...state, reward: offerOf(state.reward) };
    case 'fieldsCombat':
      return {
        ...without(state, ['optionalRewards', 'spatial']),
        cages: mapValues(state.cages, offerOf),
        ...(state.rerolledCages === undefined
          ? {}
          : { rerolledCages: mapValues(state.rerolledCages, redrawContent) }),
      };
    case 'shipCombat':
      return without(state, ['wheels']);
    case 'shop':
      return without(state, ['shop']);
  }
}

function offerOf(reward: AuthoredRewardState | null) {
  return reward === null ? null : reward.offer;
}

function redrawContent(rerolled: RerolledRewardState) {
  return { results: rerolled.results, pressId: rerolled.pressId };
}

function without<Value extends object>(
  value: Value,
  keys: readonly (keyof Value)[],
): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => !keys.includes(key as keyof Value)),
  );
}

function mapValues<Value, Result>(
  record: Readonly<Record<string, Value>>,
  map: (value: Value) => Result,
): Readonly<Record<string, Result>> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, map(value)]));
}

/**
 * Whether two authored values are the same. Commands rebuild a biome's plan,
 * so an unchanged occurrence or decision is equal rather than identical.
 */
function sameAuthored(left: unknown, right: unknown): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

/** The room or Hub that owns a decision. */
type DecisionOwner =
  { readonly kind: 'occurrence'; readonly occurrenceId: OccurrenceId } | { readonly kind: 'hub' };

/** Each decision with the room or Hub that owns it, by a key naming owner and decision. */
function decisionsBySource(
  decisions: readonly NextRoomDecision[],
): ReadonlyMap<string, { readonly owner: DecisionOwner; readonly decision: NextRoomDecision }> {
  return new Map(
    decisions.map((decision) => {
      const [key, owner]: readonly [string, DecisionOwner] =
        decision.kind === 'exit'
          ? decision.source.kind === 'occurrence'
            ? [
                JSON.stringify(['exit', decision.source.occurrenceId]),
                { kind: 'occurrence', occurrenceId: decision.source.occurrenceId },
              ]
            : [JSON.stringify(['hubExit', decision.source.decisionKey]), { kind: 'hub' }]
          : decision.kind === 'hub'
            ? [
                JSON.stringify(['hub', decision.source.occurrenceId]),
                { kind: 'occurrence', occurrenceId: decision.source.occurrenceId },
              ]
            : [
                JSON.stringify(['localVisit', decision.sourceOccurrenceId, decision.groupKey]),
                { kind: 'occurrence', occurrenceId: decision.sourceOccurrenceId },
              ];
      return [key, Object.freeze({ owner, decision })] as const;
    }),
  );
}

/** Whether a decision belongs to a room the walk entered before the start. */
function ownedUpstream(
  owner: DecisionOwner,
  entered: ReadonlySet<OccurrenceId>,
  hubEntered: boolean,
): boolean {
  return owner.kind === 'hub' ? hubEntered : entered.has(owner.occurrenceId);
}

/** The fixed links leaving entered rooms, in one order, so an added link also differs. */
function linksLeaving(
  links: readonly FixedRoomLink[],
  entered: ReadonlySet<OccurrenceId>,
): readonly string[] {
  return links
    .filter((link) => entered.has(link.sourceOccurrenceId))
    .map((link) => JSON.stringify(link))
    .sort();
}
