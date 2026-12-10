import type {
  BiomeLayout,
  Catalog,
  HubDecisionDescriptor,
  NormalDecisionProgressionDescriptor,
  RewardStorePolicy,
  RoomDeclaration,
  RoomExit,
} from '../../catalog-schema';
import type { TargetAddress } from '../addresses';
import { createInitialExitDecision } from '../batchState';
import type {
  AuthoredAdditionalExit,
  BiomeTopology,
  FixedRoomLink,
  ExitDecision,
  ExitDecisionSource,
  ExitTargetReference,
  HubAction,
  HubDecision,
  OccurrenceId,
  RoomOccurrence,
} from '../model';
import { sameExitDecisionSource } from './source-identity';

/** The selected spine resolves occurrence-owned additional continuations. */
type AdditionalExitTopology = {
  readonly occurrences: readonly Pick<RoomOccurrence, 'occurrenceId' | 'additionalExits'>[];
};

export type SelectedSpineTopology = Pick<BiomeTopology, 'startOccurrenceId' | 'decisions'> &
  Partial<AdditionalExitTopology>;

/**
 * Static command eligibility for one authored ordinary normal-door target.
 *
 * This deliberately does not inspect simulation coverage, requirements, or
 * candidate availability. It answers only whether the persisted topology and
 * declarations can accept `CreateTarget`; an incomplete retained prefix can
 * therefore remain authorable even when it has no evaluated candidate result.
 */
export type OrdinaryTargetAuthoringEligibility =
  | { readonly kind: 'authorable'; readonly room: RoomDeclaration }
  | {
      readonly kind: 'unavailable';
      readonly stageKey?: string;
      readonly reason:
        | 'batchBound'
        | 'duplicateRetainPeer'
        | 'missingBatch'
        | 'notGenerated'
        | 'notOrdinaryRoom'
        | 'sourceIsHub'
        | 'stage'
        | 'targetAlreadyAuthored'
        | 'targetBound'
        | 'targetIsNotDeclared'
        | 'takeoverBatch'
        | 'takeoverRoom'
        | 'unknownOrNonHostRoom';
    };

/** The authored ordinary-batch capacity before a new empty envelope is added. */
export type OrdinaryBatchCreationEligibility =
  | { readonly kind: 'withinOrdinaryBatchLimit' }
  | { readonly kind: 'ordinaryBatchLimitReached' }
  | { readonly kind: 'notGenerated' };

/**
 * One declaration-owned physical exit resolved for an authored decision
 * source. The semantic kind keeps linked and completed-Hub endpoints from
 * being flattened into ordinary batch doors by application projections.
 */
export interface DeclaredPhysicalExit {
  readonly behavior: RoomExit['behavior'];
  readonly compatibilityPolicyKey: string;
  readonly exitKey: string;
  readonly index: number;
  readonly kind: 'normal' | 'completedHub';
  readonly type: string;
  /** Native door `AllowReroll`. */
  readonly allowReroll: boolean;
  readonly preview: RoomExit['preview'];
}

/**
 * Resolves the one shared normal-decision policy supplied by a layout. Hub
 * layouts carry a bounded entry policy; they do not create a second broad
 * normal-progression family for every consumer to special-case.
 */
export function normalDecisionProgressionForLayout(
  layout: BiomeLayout,
): NormalDecisionProgressionDescriptor | undefined {
  return layout.progression.kind === 'generated'
    ? layout.progression
    : layout.progression.kind === 'hub'
      ? layout.progression.entry
      : undefined;
}

/**
 * The single authority for what an authored boss-door store may name. The boss
 * door is an ordinary door, so it shares the biome's ordinary policy unless the
 * completion descriptor overrides it — which only Q does, because its ordinary
 * doors carry no store while its boss door still rolls. The command surface and
 * the decoder both read this, so a hand-edited document and the UI are bounded
 * by exactly the same set.
 */
export function bossDoorRewardStorePolicyForLayout(
  layout: BiomeLayout,
): RewardStorePolicy | undefined {
  const declared = layout.completion.bossRewardStorePolicy;
  if (declared !== undefined) return declared;
  return normalDecisionProgressionForLayout(layout)?.rewardStorePolicy;
}

/** The keys an authored boss-door store may name, empty when the door never rolls. */
export function bossDoorRewardStoreKeysForLayout(layout: BiomeLayout): readonly string[] {
  const policy = bossDoorRewardStorePolicyForLayout(layout);
  return policy?.kind === 'authoredBaseStore' ? policy.storeKeys : Object.freeze([]);
}

/**
 * Whether the door into this Boss takes an authored store: a Boss that resolves
 * its entered store from the chosen offer does, while a pinned Boss declares
 * `fixed` and a storeless one `none`. The decoder applies it before a topology
 * exists; `doorRewardStoreForSource` applies it to the linked door.
 */
export function bossDeclarationTakesAuthoredRewardStore(bossRoom: RoomDeclaration): boolean {
  return bossRoom.enteredRewardStoreHistory.kind === 'resolvedOffer';
}

/**
 * The authored store one door batch rolls: an ordinary batch's, or a linked
 * door's into a Boss that takes one (the door into a Postboss never rolls). Its
 * selection is absent while unresolved. The command, completeness, the reward
 * walk and candidates read this one product, so they agree on which doors take
 * a store and which keys each may name; the write lands on the batch or on the
 * fixed link.
 */
export type DoorRewardStore = {
  readonly selected?: string;
  readonly storeKeys: readonly string[];
} & (
  | { readonly kind: 'batch'; readonly decision: ExitDecision }
  | { readonly kind: 'linkedDoor'; readonly door: LinkedDoor; readonly bossRoom: RoomDeclaration }
);

export function doorRewardStoreForSource(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: Pick<BiomeTopology, 'decisions' | 'fixedRoomLinks' | 'occurrences'>,
  source: ExitDecisionSource,
): DoorRewardStore | undefined {
  if (source.kind === 'occurrence') {
    const linked = bossDoorLinkForSource(catalog, topology, source.occurrenceId);
    if (linked !== undefined) {
      if (!bossDeclarationTakesAuthoredRewardStore(linked.bossRoom)) return undefined;
      return Object.freeze({
        kind: 'linkedDoor' as const,
        door: linked.link,
        bossRoom: linked.bossRoom,
        ...(linked.link.rewardStoreKey === undefined
          ? {}
          : { selected: linked.link.rewardStoreKey }),
        storeKeys: bossDoorRewardStoreKeysForLayout(layout),
      });
    }
  }
  const decision = exitDecisionForSource(topology, source);
  if (decision?.normal.kind !== 'batch' || decision.normal.rewardStore.kind !== 'authoredBaseStore')
    return undefined;
  const progression = normalDecisionProgressionForLayout(layout);
  const sourceOccurrence =
    source.kind === 'occurrence'
      ? topology.occurrences.find((occurrence) => occurrence.occurrenceId === source.occurrenceId)
      : undefined;
  const sourceRoom =
    sourceOccurrence === undefined ? undefined : catalog.rooms.byKey[sourceOccurrence.gameName];
  const sourceRoomTemplateKey =
    sourceRoom?.mode.kind === 'authored' ? sourceRoom.mode.templateKey : undefined;
  const policy =
    progression !== undefined && sourceRoomTemplateKey !== undefined
      ? (progression.rewardStoreOverrides.find(
          (override) => override.sourceRoomTemplateKey === sourceRoomTemplateKey,
        )?.policy ?? progression.rewardStorePolicy)
      : undefined;
  const selected = decision.normal.rewardStore.baseRewardStoreKey;
  return Object.freeze({
    kind: 'batch' as const,
    decision,
    ...(selected === null ? {} : { selected }),
    storeKeys: policy?.kind === 'authoredBaseStore' ? policy.storeKeys : Object.freeze([]),
  });
}

/** One Preboss -> Boss linked door and the Boss declaration behind it. */
export interface BossDoorRewardStoreLink {
  readonly bossRoom: RoomDeclaration;
  readonly link: LinkedDoor;
}

/**
 * This room's linked door into a Boss and the Boss declaration behind it,
 * whatever that declaration says about stores. Fixed room links also carry
 * Boss -> PostBoss, so the target must declare itself a Boss room.
 */
export function bossDoorLinkForSource(
  catalog: Catalog,
  topology: Pick<BiomeTopology, 'fixedRoomLinks' | 'occurrences'>,
  sourceOccurrenceId: OccurrenceId,
): BossDoorRewardStoreLink | undefined {
  const link = linkedDoorForSource(topology, sourceOccurrenceId);
  if (link === undefined) return undefined;
  const boss = topology.occurrences.find(
    (occurrence) => occurrence.occurrenceId === link.targetOccurrenceId,
  );
  const bossRoom = boss === undefined ? undefined : catalog.rooms.byKey[boss.gameName];
  return bossRoom === undefined || bossRoom.kind !== 'Boss'
    ? undefined
    : Object.freeze({ bossRoom, link });
}

function physicalExit(
  kind: DeclaredPhysicalExit['kind'],
  exitKey: string,
  exit: RoomExit,
): DeclaredPhysicalExit {
  return Object.freeze({
    behavior: exit.behavior,
    compatibilityPolicyKey: exit.compatibilityPolicyKey,
    exitKey,
    index: exit.index,
    kind,
    type: exit.type,
    allowReroll: exit.allowReroll,
    preview: exit.preview,
  });
}

/** Closed route detours admitted as sources of a host-biome continuation. */
export function isHostRouteDetourRoom(room: RoomDeclaration): boolean {
  return (
    room.mode.kind === 'authored' &&
    (room.mode.templateKey === 'Anomaly' ||
      room.mode.templateKey === 'ContractBoss' ||
      room.mode.templateKey === 'Chaos')
  );
}

/**
 * Anomaly and the Zagreus contract own one automatic host continuation.
 * Chaos deliberately does not participate: its map-declared visible exits
 * form an ordinary player-selected batch.
 */
export function automaticHostContinuationExitForDetourRoom(
  room: RoomDeclaration,
): DeclaredPhysicalExit | undefined {
  if (
    room.mode.kind !== 'authored' ||
    (room.mode.templateKey !== 'Anomaly' && room.mode.templateKey !== 'ContractBoss')
  ) {
    return undefined;
  }
  const exit = room.exits[0];
  if (
    room.exits.length !== 1 ||
    exit === undefined ||
    exit.index !== 1 ||
    exit.behavior.kind !== 'automaticHostContinuation'
  ) {
    return undefined;
  }
  return physicalExit('normal', physicalExitKey(1), exit);
}

/** The stable key of a declared physical door, by its one-based declared index. */
export function physicalExitKey(index: number): string {
  return `exit${index}`;
}

/**
 * Resolves declared physical exits from a source room already known by the
 * caller. The codec uses this without reconstructing an N-specific key from
 * raw topology; the topology wrapper below performs the room lookup for
 * command and projection callers.
 */
export function declaredPhysicalExitsForSourceRoom(
  layout: BiomeLayout,
  startOccurrenceId: OccurrenceId,
  source: ExitDecisionSource,
  sourceRoom: RoomDeclaration | undefined,
): readonly DeclaredPhysicalExit[] | undefined {
  if (source.kind === 'hubDecision') {
    if (layout.progression.kind !== 'hub' || source.decisionKey !== layout.progression.hubKey) {
      return undefined;
    }
    const completed = layout.progression.completedExit;
    return Object.freeze([physicalExit('completedHub', completed.exitKey, completed.physicalExit)]);
  }
  if (sourceRoom === undefined) return undefined;
  if (sourceRoom.roomSetKey !== layout.biomeKey) {
    if (!isHostRouteDetourRoom(sourceRoom)) return undefined;
    if (sourceRoom.mode.kind === 'authored' && sourceRoom.mode.templateKey === 'Chaos') {
      return Object.freeze(
        sourceRoom.exits.map((exit) => physicalExit('normal', physicalExitKey(exit.index), exit)),
      );
    }
    const continuation = automaticHostContinuationExitForDetourRoom(sourceRoom);
    return continuation === undefined ? undefined : Object.freeze([continuation]);
  }
  if (layout.progression.kind === 'hub') {
    // The current bounded Hub data has one normal entry decision. Every later
    // occurrence source is the declaration-owned terminal envelope, which has
    // no ordinary physical target. Eligibility is evaluated separately.
    if (source.occurrenceId !== startOccurrenceId) return Object.freeze([]);
    const sourceExit = sourceRoom.exits[0];
    if (sourceRoom.exits.length !== 1 || sourceExit === undefined) return undefined;
    return Object.freeze([physicalExit('normal', layout.progression.entry.exitKey, sourceExit)]);
  }
  return Object.freeze(
    sourceRoom.exits.map((exit) => physicalExit('normal', physicalExitKey(exit.index), exit)),
  );
}

/**
 * Resolves ordered, declaration-owned physical exits for one structural
 * source. This is shared by commands and projections so neither needs to
 * reconstruct linked or completed-Hub physical metadata from layout pieces.
 */
export function declaredPhysicalExits(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
  source: ExitDecisionSource,
): readonly DeclaredPhysicalExit[] | undefined {
  const occurrence =
    source.kind === 'occurrence'
      ? topology.occurrences.find((candidate) => candidate.occurrenceId === source.occurrenceId)
      : undefined;
  const room = occurrence === undefined ? undefined : catalog.rooms.byKey[occurrence.gameName];
  if (room !== undefined && room.mode.kind !== 'authored') return undefined;
  return declaredPhysicalExitsForSourceRoom(layout, topology.startOccurrenceId, source, room);
}

/**
 * Resolves the declaration-owned physical exits for one structural source.
 * Command execution and application interaction adapters share this authority
 * so a capacity repair never has to infer exit width from rendered targets.
 */
export function declaredPhysicalExitKeys(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
  source: ExitDecisionSource,
): readonly string[] | undefined {
  const exits = declaredPhysicalExits(catalog, layout, topology, source);
  return exits === undefined ? undefined : Object.freeze(exits.map((exit) => exit.exitKey));
}

/**
 * A generated source replacement can retain an already-authored target whose
 * current source declaration no longer exposes that physical door. The codec
 * and materializer share this biome-local structural vocabulary so they can
 * preserve only declaration-owned normal `exitN` keys while rejecting an
 * invented persisted key. Bounded Hub exits deliberately do not participate.
 */
export function possibleGeneratedNormalExitKeys(
  catalog: Catalog,
  layout: BiomeLayout,
): readonly string[] {
  if (layout.progression.kind !== 'generated') return Object.freeze([]);
  return Object.freeze([
    ...new Set(
      Object.values(catalog.rooms.byKey)
        .filter((room) => room.roomSetKey === layout.biomeKey && room.mode.kind === 'authored')
        .flatMap((room) => room.exits.map((exit) => physicalExitKey(exit.index))),
    ),
  ]);
}

/** True when a takeover Preboss owns this batch's doors. */
export function batchTakesOverNormalDoors(
  catalog: Catalog,
  topology: BiomeTopology,
  decision: ExitDecision,
): boolean {
  return takeoverPrebossDeclarationForBatch(catalog, topology, decision) !== undefined;
}

/** The takeover Preboss declaration that owns this batch's doors, if any. */
export function takeoverPrebossDeclarationForBatch(
  catalog: Catalog,
  topology: BiomeTopology,
  decision: ExitDecision,
): RoomDeclaration | undefined {
  for (const target of decision.normal.targets) {
    const occurrence = topology.occurrences.find(
      (candidate) => candidate.occurrenceId === target.occurrenceId,
    );
    const room = occurrence === undefined ? undefined : catalog.rooms.byKey[occurrence.gameName];
    if (room?.prebossBatchPolicy?.kind === 'takeOverNormalDoors') return room;
  }
  return undefined;
}

/** A Preboss without remaining offers takes over a single door only. */
export function takeoverPrebossFillsDeclaredExits(
  room: RoomDeclaration,
  declaredExitCount: number,
): boolean {
  return (
    room.prebossBatchPolicy?.kind === 'takeOverNormalDoors' &&
    (room.prebossBatchPolicy.remainingOffers.kind !== 'none' || declaredExitCount <= 1)
  );
}

function realizedOrdinaryBatchCount(catalog: Catalog, topology: BiomeTopology): number {
  return topology.decisions.filter(
    (decision): decision is ExitDecision =>
      decision.kind === 'exit' &&
      decision.normal.kind === 'batch' &&
      decision.normal.targets.length > 0 &&
      !batchTakesOverNormalDoors(catalog, topology, decision),
  ).length;
}

function realizedOrdinaryTargetCount(catalog: Catalog, topology: BiomeTopology): number {
  return topology.decisions.reduce(
    (count, decision) =>
      decision.kind === 'exit' &&
      decision.normal.kind === 'batch' &&
      !batchTakesOverNormalDoors(catalog, topology, decision)
        ? count + decision.normal.targets.length
        : count,
    0,
  );
}

/**
 * Centralizes structural batch capacity. Generated progression remains open
 * so evaluated room candidates decide its frontier; only bounded Hub entry can
 * reach the structural limit.
 */
export function ordinaryBatchCreationEligibility(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
): OrdinaryBatchCreationEligibility {
  const progression = normalDecisionProgressionForLayout(layout);
  if (progression === undefined) return Object.freeze({ kind: 'notGenerated' });
  if (layout.progression.kind === 'generated') {
    return Object.freeze({ kind: 'withinOrdinaryBatchLimit' });
  }
  const ordinaryBatchLimit = ordinaryProgressionBatchLimit(layout);
  if (ordinaryBatchLimit === undefined) return Object.freeze({ kind: 'notGenerated' });
  return realizedOrdinaryBatchCount(catalog, topology) >= ordinaryBatchLimit
    ? Object.freeze({ kind: 'ordinaryBatchLimitReached' })
    : Object.freeze({ kind: 'withinOrdinaryBatchLimit' });
}

/**
 * Determines whether an authored room can be created at one exact normal
 * target without relying on evaluated reachability. Commands and editor
 * projections share this policy so a retained or incomplete prefix cannot
 * make a structurally invalid target look authorable, or hide a valid one.
 *
 * Batch reward-store and Fields setup are intentionally outside this query:
 * they are local editable leaves owned by the decision assembly.
 */
export function ordinaryTargetAuthoringEligibility(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
  target: TargetAddress,
  gameName: string,
): OrdinaryTargetAuthoringEligibility {
  const progression = normalDecisionProgressionForLayout(layout);
  if (progression === undefined) {
    return Object.freeze({ kind: 'unavailable', reason: 'notGenerated' });
  }
  if (target.source.kind === 'hubDecision') {
    return Object.freeze({ kind: 'unavailable', reason: 'sourceIsHub' });
  }
  const decision = exitDecisionForSource(topology, target.source);
  if (decision?.normal.kind !== 'batch') {
    return Object.freeze({ kind: 'unavailable', reason: 'missingBatch' });
  }
  if (decision.source.kind !== 'occurrence') {
    return Object.freeze({ kind: 'unavailable', reason: 'sourceIsHub' });
  }
  if (batchTakesOverNormalDoors(catalog, topology, decision)) {
    return Object.freeze({ kind: 'unavailable', reason: 'takeoverBatch' });
  }
  const exits = declaredPhysicalExits(catalog, layout, topology, target.source);
  if (!exits?.some((exit) => exit.kind === 'normal' && exit.exitKey === target.exitKey)) {
    return Object.freeze({ kind: 'unavailable', reason: 'targetIsNotDeclared' });
  }
  if (decision.normal.targets.some((candidate) => candidate.exitKey === target.exitKey)) {
    return Object.freeze({ kind: 'unavailable', reason: 'targetAlreadyAuthored' });
  }
  const room = catalog.rooms.byKey[gameName];
  if (room === undefined || room.roomSetKey !== layout.biomeKey || room.mode.kind !== 'authored') {
    return Object.freeze({ kind: 'unavailable', reason: 'unknownOrNonHostRoom' });
  }
  if (
    room.kind === 'Boss' ||
    room.kind === 'Intro' ||
    room.kind === 'Opening' ||
    room.kind === 'PostBoss'
  ) {
    return Object.freeze({ kind: 'unavailable', reason: 'notOrdinaryRoom' });
  }
  if (room.prebossBatchPolicy?.kind === 'takeOverNormalDoors') {
    return Object.freeze({ kind: 'unavailable', reason: 'takeoverRoom' });
  }
  if (
    room.prebossBatchPolicy?.kind === 'retainNormalPeers' &&
    decision.normal.targets.some(
      (candidate) =>
        topology.occurrences.find(
          (occurrence) => occurrence.occurrenceId === candidate.occurrenceId,
        )?.gameName === room.gameName,
    )
  ) {
    return Object.freeze({ kind: 'unavailable', reason: 'duplicateRetainPeer' });
  }
  const batchEligibility = ordinaryBatchCreationEligibility(catalog, layout, topology);
  if (
    batchEligibility.kind !== 'withinOrdinaryBatchLimit' &&
    decision.normal.targets.length === 0
  ) {
    return Object.freeze({ kind: 'unavailable', reason: 'batchBound' });
  }
  if (
    'bounds' in progression &&
    realizedOrdinaryTargetCount(catalog, topology) >= progression.bounds.maxTargets
  ) {
    return Object.freeze({ kind: 'unavailable', reason: 'targetBound' });
  }
  if (progression.progressionPolicy.kind === 'staged') {
    const batchIndex = selectedOrdinaryBatchIndex(topology, decision.source.occurrenceId);
    const stage =
      batchIndex === undefined ? undefined : progression.progressionPolicy.stages[batchIndex];
    if (stage === undefined || !stage.roomGameNames.includes(room.gameName)) {
      return Object.freeze({ kind: 'unavailable', reason: 'stage', stageKey: stage?.key ?? '?' });
    }
  }
  // PreHub is not a generic ordinary room. The catalog compiler permits it
  // only in the bounded Hub entry stage; keeping the check here defends the
  // command boundary if a future declaration accidentally weakens that
  // compiler contract.
  if (room.kind === 'PreHub' && layout.progression.kind !== 'hub') {
    return Object.freeze({ kind: 'unavailable', reason: 'notOrdinaryRoom' });
  }
  return Object.freeze({ kind: 'authorable', room });
}

/**
 * Evaluates the first ordinary target at a visible, uncommitted outgoing
 * frontier. The engine constructs and appends its own exact initial envelope
 * for the query; application projections never fabricate topology in order to
 * ask whether the atomic `InitializeExitDecision` target edit can succeed.
 */
export function uncommittedOrdinaryTargetAuthoringEligibility(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
  target: TargetAddress,
  gameName: string,
): OrdinaryTargetAuthoringEligibility {
  const progression = normalDecisionProgressionForLayout(layout);
  if (progression === undefined) {
    return Object.freeze({ kind: 'unavailable', reason: 'notGenerated' });
  }
  if (target.source.kind === 'hubDecision') {
    return Object.freeze({ kind: 'unavailable', reason: 'sourceIsHub' });
  }
  const source = target.source;
  if (exitDecisionForSource(topology, target.source) !== undefined) {
    return ordinaryTargetAuthoringEligibility(catalog, layout, topology, target, gameName);
  }
  const occurrence = topology.occurrences.find(
    (candidate) => candidate.occurrenceId === source.occurrenceId,
  );
  const sourceRoom =
    occurrence === undefined ? undefined : catalog.rooms.byKey[occurrence.gameName];
  if (sourceRoom === undefined || sourceRoom.mode.kind !== 'authored') {
    return Object.freeze({ kind: 'unavailable', reason: 'unknownOrNonHostRoom' });
  }
  const decision = createInitialExitDecision(progression, source, sourceRoom.mode.templateKey);
  const provisionalTopology = Object.freeze({
    ...topology,
    decisions: Object.freeze([...topology.decisions, decision]),
  });
  return ordinaryTargetAuthoringEligibility(catalog, layout, provisionalTopology, target, gameName);
}

/**
 * Rooms whose `CreateTarget` can succeed at one physical target, authored or
 * still uncommitted, without consulting evaluation coverage.
 */
export function ordinaryTargetGameNames(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: BiomeTopology,
  target: TargetAddress,
  persistence: 'authored' | 'uncommitted',
): readonly string[] {
  const eligibility =
    persistence === 'authored'
      ? ordinaryTargetAuthoringEligibility
      : uncommittedOrdinaryTargetAuthoringEligibility;
  return Object.freeze(
    catalog.rooms.values.flatMap((room) =>
      eligibility(catalog, layout, topology, target, room.gameName).kind === 'authorable'
        ? [room.gameName]
        : [],
    ),
  );
}

/** The biome's Preboss rooms that take over a whole normal-door batch. */
export function takeoverPrebossGameNames(catalog: Catalog, biomeKey: string): readonly string[] {
  return Object.freeze(
    catalog.rooms.values
      .filter(
        (room) =>
          room.roomSetKey === biomeKey && room.prebossBatchPolicy?.kind === 'takeOverNormalDoors',
      )
      .map((room) => room.gameName),
  );
}

/** Returns the optional authored exit decision owned by one exact source. */
export function exitDecisionForSource(
  topology: Pick<BiomeTopology, 'decisions'>,
  source: ExitDecisionSource,
): ExitDecision | undefined {
  return topology.decisions.find(
    (decision): decision is ExitDecision =>
      decision.kind === 'exit' && sameExitDecisionSource(decision.source, source),
  );
}

/**
 * The one door a fixed link opens from its source room, as the game's
 * `LinkedRoom`: a Preboss to its Boss, a Boss to its Postboss. Readers follow
 * it beside the source's exit decision; the saved link stays the write target.
 */
export interface LinkedDoor {
  readonly sourceOccurrenceId: OccurrenceId;
  readonly targetOccurrenceId: OccurrenceId;
  /** The authored store the door rolls; absent while unresolved or where it never rolls. */
  readonly rewardStoreKey?: string;
}

const linkedDoorsByLinks = new WeakMap<
  readonly FixedRoomLink[],
  ReadonlyMap<OccurrenceId, LinkedDoor>
>();

/** Returns the linked door leaving one exact source, if a fixed link leaves it. */
export function linkedDoorForSource(
  topology: Pick<BiomeTopology, 'fixedRoomLinks'>,
  sourceOccurrenceId: OccurrenceId,
): LinkedDoor | undefined {
  let doors = linkedDoorsByLinks.get(topology.fixedRoomLinks);
  if (doors === undefined) {
    const bySource = new Map<OccurrenceId, LinkedDoor>();
    for (const link of topology.fixedRoomLinks) {
      if (bySource.has(link.sourceOccurrenceId)) continue;
      bySource.set(
        link.sourceOccurrenceId,
        Object.freeze({
          sourceOccurrenceId: link.sourceOccurrenceId,
          targetOccurrenceId: link.targetOccurrenceId,
          ...(link.rewardStoreKey === undefined ? {} : { rewardStoreKey: link.rewardStoreKey }),
        }),
      );
    }
    doors = bySource;
    linkedDoorsByLinks.set(topology.fixedRoomLinks, doors);
  }
  return doors.get(sourceOccurrenceId);
}

/** Resolves the selected physical exit key without repairing incomplete state. */
export function selectedExitKey(decision: ExitDecision): string | undefined {
  if (decision.selection.kind === 'derived') return decision.normal.targets[0]?.exitKey;
  return decision.selection.kind === 'normal' ? decision.selection.exitKey : undefined;
}

/** Resolves the selected authored target without repairing incomplete state. */
export function selectedExitTarget(decision: ExitDecision): ExitTargetReference | undefined {
  const selected = selectedExitKey(decision);
  return decision.normal.targets.find((target) => target.exitKey === selected);
}

function exitIndex(exitKey: string): number {
  const match = /^exit(\d+)$/.exec(exitKey);
  return match === null ? 1 : Number(match[1]);
}

/** A batch's normal targets in door order. */
export function orderedTargets(
  targets: readonly ExitTargetReference[],
): readonly ExitTargetReference[] {
  return Object.freeze(
    [...targets].sort(
      (left, right) =>
        exitIndex(left.exitKey) - exitIndex(right.exitKey) ||
        left.exitKey.localeCompare(right.exitKey),
    ),
  );
}

/** Resolves an explicitly selected sibling continuation without normalizing it. */
export function additionalExitsForDecision(
  topology: AdditionalExitTopology,
  decision: ExitDecision,
): readonly AuthoredAdditionalExit[] {
  if (decision.source.kind !== 'occurrence') return Object.freeze([]);
  const sourceOccurrenceId = decision.source.occurrenceId;
  return (
    topology.occurrences.find((occurrence) => occurrence.occurrenceId === sourceOccurrenceId)
      ?.additionalExits ?? Object.freeze([])
  );
}

export function selectedAdditionalExit(
  decision: ExitDecision,
  additionalExits: readonly AuthoredAdditionalExit[] = Object.freeze([]),
): AuthoredAdditionalExit | undefined {
  const selection = decision.selection;
  if (selection.kind !== 'additional') return undefined;
  return additionalExits.find((exit) => exit.key === selection.additionalExitKey);
}

export type SelectedExitContinuation =
  | { readonly kind: 'normal'; readonly target: ExitTargetReference }
  | { readonly kind: 'additional'; readonly exit: AuthoredAdditionalExit };

/**
 * Resolves the selected topology edge across both normal and closed
 * additional continuations. Consumers that specifically need a normal door
 * should keep using `selectedExitTarget`.
 */
export function selectedExitContinuation(
  decision: ExitDecision,
  additionalExits: readonly AuthoredAdditionalExit[] = Object.freeze([]),
): SelectedExitContinuation | undefined {
  const target = selectedExitTarget(decision);
  if (target !== undefined) return Object.freeze({ kind: 'normal', target });
  const exit = selectedAdditionalExit(decision, additionalExits);
  return exit === undefined ? undefined : Object.freeze({ kind: 'additional', exit });
}

/**
 * Decision-array order is serialization detail. Ordinary-batch ordinals
 * follow the selected spine from the start, including bounded Hub entry.
 */
export function selectedOrdinaryBatchIndex(
  topology: SelectedSpineTopology,
  sourceOccurrenceId: OccurrenceId,
): number | undefined {
  let currentOccurrenceId = topology.startOccurrenceId;
  let batchIndex = 0;
  const traversedSources = new Set<OccurrenceId>();
  while (!traversedSources.has(currentOccurrenceId)) {
    traversedSources.add(currentOccurrenceId);
    // A completion frontier has no decision yet, but it still has a stable
    // ordinary-batch ordinal on the selected spine. Checking before lookup
    // keeps staged target validation unchanged while allowing shared command
    // and projection authorities to recognize the declared next stage.
    if (currentOccurrenceId === sourceOccurrenceId) return batchIndex;
    const decision = exitDecisionForSource(topology, {
      kind: 'occurrence',
      occurrenceId: currentOccurrenceId,
    });
    if (decision === undefined) return undefined;
    const additionalExits =
      topology.occurrences === undefined
        ? undefined
        : additionalExitsForDecision({ occurrences: topology.occurrences }, decision);
    const continuation = selectedExitContinuation(decision, additionalExits);
    if (continuation === undefined) return undefined;
    batchIndex += 1;
    currentOccurrenceId =
      continuation.kind === 'normal'
        ? continuation.target.occurrenceId
        : continuation.exit.occurrenceId;
  }
  return undefined;
}

/**
 * The bounded Hub entry owns its terminal ordinary ordinal directly.
 * Generated layouts have no structural terminal ordinal: evaluated room
 * eligibility and force decide when generated progression closes.
 */
export function ordinaryProgressionBatchLimit(layout: BiomeLayout): number | undefined {
  const progression = normalDecisionProgressionForLayout(layout);
  return layout.progression.kind === 'hub' && progression?.progressionPolicy.kind === 'staged'
    ? progression.progressionPolicy.stages.length
    : undefined;
}

export interface HubTerminalTakeoverForSource {
  readonly kind: 'hubTakeover';
  readonly hubKey: string;
  readonly room: RoomDeclaration;
  readonly force: 'required';
}

/**
 * The completed-Hub Preboss handoff is structurally available only after the
 * persisted board satisfies the declaration's open-set bound and room-visit
 * count, counting visits up to the first one repeating an earlier visit, where
 * the walk stops. This deliberately does not inspect fountain placement,
 * reward or generation validity: those remain editable without hiding the
 * handoff.
 */
export type HubDecisionHandoffReadiness =
  | { readonly kind: 'missing' }
  | {
      readonly kind: 'openSetIncomplete';
      readonly actualCount: number;
      readonly minimumCount: number;
      readonly maximumCount: number;
    }
  | {
      readonly kind: 'visitOrderIncomplete';
      readonly actualCount: number;
      readonly requiredCount: number;
    }
  | { readonly kind: 'ready' };

/**
 * Whether a Hub's board and visits let the run leave through its completed-Hub
 * exit. The exit always exists; this gates reaching it, not authoring it.
 */
export function hubDecisionHandoffReadiness(
  descriptor: HubDecisionDescriptor,
  decision: HubDecision | undefined,
): HubDecisionHandoffReadiness {
  if (decision === undefined || decision.hubKey !== descriptor.hubKey) {
    return Object.freeze({ kind: 'missing' });
  }
  if (
    decision.openTargets.length < descriptor.openCount.min ||
    decision.openTargets.length > descriptor.openCount.max
  ) {
    return Object.freeze({
      kind: 'openSetIncomplete',
      actualCount: decision.openTargets.length,
      minimumCount: descriptor.openCount.min,
      maximumCount: descriptor.openCount.max,
    });
  }
  const visits = visitsBeforeRepeat(hubVisitSlotKeys(decision));
  if (visits.length !== descriptor.requiredVisits) {
    return Object.freeze({
      kind: 'visitOrderIncomplete',
      actualCount: visits.length,
      requiredCount: descriptor.requiredVisits,
    });
  }
  return Object.freeze({ kind: 'ready' });
}

/**
 * Zero-based index of the first visit repeating an earlier one, or undefined.
 * A stored order may hold such a repeat left by an earlier edit; it is a
 * finding of that later visit and the walk stops before it.
 */
export function firstRepeatedVisitIndex<T>(visits: readonly T[]): number | undefined {
  const seen = new Set<T>();
  for (const [index, visit] of visits.entries()) {
    if (seen.has(visit)) return index;
    seen.add(visit);
  }
  return undefined;
}

/** The visits the walk reaches: those before the first repeat. */
export function visitsBeforeRepeat<T>(visits: readonly T[]): readonly T[] {
  const repeat = firstRepeatedVisitIndex(visits);
  return repeat === undefined ? visits : Object.freeze(visits.slice(0, repeat));
}

/**
 * Zero-based index of the first visit a proposed order changes or adds that
 * enters a room visited before it, adding a visit to that room, or undefined.
 * Each visit chooses among rooms not visited before it; a repeat the proposal
 * only keeps or moves was left by an earlier edit and stays a finding.
 */
export function newlyRepeatedVisitIndex<T>(
  current: readonly T[],
  proposed: readonly T[],
): number | undefined {
  const count = (list: readonly T[], visit: T) => list.filter((entry) => entry === visit).length;
  for (const [index, visit] of proposed.entries()) {
    if (index < current.length && current[index] === visit) continue;
    if (proposed.slice(0, index).includes(visit) && count(proposed, visit) > count(current, visit))
      return index;
  }
  return undefined;
}

/** Room-only view of the Hub action order; visit ordinals count room visits only. */
export function hubVisitSlotKeys(decision: Pick<HubDecision, 'actions'>): readonly string[] {
  return Object.freeze(
    decision.actions.flatMap((action) => (action.kind === 'roomVisit' ? [action.hubSlotKey] : [])),
  );
}

/** Exact structural shape of one Hub action. */
export function isHubAction(value: unknown): value is HubAction {
  if (value === null || typeof value !== 'object') return false;
  const action = value as Readonly<Record<string, unknown>>;
  const keys = Object.keys(action);
  if (action.kind === 'useFountain') return keys.length === 1;
  if (action.kind === 'reroll')
    return (
      typeof action.rerollId === 'string' &&
      typeof action.hubSlotKey === 'string' &&
      keys.length === 3
    );
  return action.kind === 'roomVisit' && typeof action.hubSlotKey === 'string' && keys.length === 2;
}

/**
 * Why a proposed action order cannot replace a Hub's: reordering keeps every
 * reroll exactly, since rerolls are added and removed only by their own
 * commands, and a visit the proposal changes or adds cannot enter a room
 * visited before it. Undefined when the order may replace it.
 */
export type HubActionOrderRefusal = 'rerollsChanged' | 'alreadyVisited';

export function hubActionOrderRefusal(
  decision: Pick<HubDecision, 'actions'>,
  actions: readonly HubAction[],
): HubActionOrderRefusal | undefined {
  const rerolls = (list: readonly HubAction[]) =>
    JSON.stringify(
      list
        .flatMap((action) => (action.kind === 'reroll' ? [action] : []))
        .sort((left, right) => left.rerollId.localeCompare(right.rerollId)),
    );
  if (rerolls(actions) !== rerolls(decision.actions)) return 'rerollsChanged';
  return newlyRepeatedVisitIndex(hubVisitSlotKeys(decision), hubVisitSlotKeys({ actions })) ===
    undefined
    ? undefined
    : 'alreadyVisited';
}

/** Room visits completed before the Hub fountain use, or undefined while it is unplaced. */
export function hubFountainPrecedingVisitCount(
  decision: Pick<HubDecision, 'actions'>,
): number | undefined {
  const index = decision.actions.findIndex((action) => action.kind === 'useFountain');
  return index < 0
    ? undefined
    : decision.actions.slice(0, index).filter((action) => action.kind === 'roomVisit').length;
}

/**
 * Terminal selection is represented by one exact, no-choice persisted batch
 * envelope. Its shape is shared by Hub replacement, codec closure, and
 * candidate evaluation; callers must still establish the declaration-owned
 * terminal source separately.
 */
export function isExactTerminalTakeoverEnvelope(decision: ExitDecision): boolean {
  return (
    decision.normal.rewardStore.kind === 'none' &&
    decision.normal.batchState === null &&
    decision.normal.targets.length === 0 &&
    decision.selection.kind === 'unresolved'
  );
}

/**
 * Resolves the closed Hub terminal only at the selected-spine ordinal after
 * its bounded normal entry. This is structural authority, not an evaluated
 * requirement result: commands preserve invalid-but-representable authored
 * state while candidate evaluation applies the terminal's depth requirement.
 */
export function hubTerminalTakeoverForSource(
  catalog: Catalog,
  layout: BiomeLayout,
  topology: SelectedSpineTopology,
  source: ExitDecisionSource,
): HubTerminalTakeoverForSource | undefined {
  if (layout.progression.kind !== 'hub' || source.kind !== 'occurrence') return undefined;
  const additionalSource = topology.occurrences
    ?.flatMap((occurrence) => occurrence.additionalExits)
    .find((exit) => exit.occurrenceId === source.occurrenceId);
  if (additionalSource !== undefined && additionalSource.kind !== 'chaos') return undefined;
  const terminalOrdinal = ordinaryProgressionBatchLimit(layout);
  if (
    terminalOrdinal === undefined ||
    selectedOrdinaryBatchIndex(topology, source.occurrenceId) !== terminalOrdinal
  ) {
    return undefined;
  }
  const room = catalog.rooms.byKey[layout.progression.terminal.roomGameName];
  if (room === undefined) return undefined;
  return Object.freeze({
    kind: 'hubTakeover',
    hubKey: layout.progression.hubKey,
    room,
    force: layout.progression.terminal.force,
  });
}

/** Structurally entered occurrence identities, independent of evaluation reach. */
export function structurallyActiveOccurrenceIds(
  topology: BiomeTopology,
): ReadonlySet<OccurrenceId> {
  const active = new Set<OccurrenceId>([topology.startOccurrenceId]);
  const activeHubDecisions = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const decision of topology.decisions) {
      if (decision.kind === 'localVisit') {
        if (!active.has(decision.sourceOccurrenceId)) continue;
        for (const occurrenceId of decision.visitOrder) {
          const target = Object.values(decision.targetsBySlot).find(
            (candidate) => candidate.occurrenceId === occurrenceId,
          );
          if (target?.generation !== 'generated' || active.has(occurrenceId)) continue;
          active.add(occurrenceId);
          changed = true;
        }
        continue;
      }
      if (decision.kind === 'hub') {
        if (!active.has(decision.source.occurrenceId)) continue;
        if (!activeHubDecisions.has(decision.hubKey)) {
          activeHubDecisions.add(decision.hubKey);
          changed = true;
        }
        const bySlot = new Map(decision.openTargets.map((target) => [target.hubSlotKey, target]));
        for (const slotKey of hubVisitSlotKeys(decision)) {
          const target = bySlot.get(slotKey);
          if (target === undefined || active.has(target.occurrenceId)) continue;
          active.add(target.occurrenceId);
          changed = true;
        }
        continue;
      }
      const sourceActive =
        decision.source.kind === 'occurrence'
          ? active.has(decision.source.occurrenceId)
          : activeHubDecisions.has(decision.source.decisionKey);
      if (!sourceActive) continue;
      const continuation = selectedExitContinuation(
        decision,
        additionalExitsForDecision(topology, decision),
      );
      const occurrenceId =
        continuation?.kind === 'normal'
          ? continuation.target.occurrenceId
          : continuation?.kind === 'additional'
            ? continuation.exit.occurrenceId
            : undefined;
      if (occurrenceId !== undefined && !active.has(occurrenceId)) {
        active.add(occurrenceId);
        changed = true;
      }
    }
    for (const occurrenceId of [...active]) {
      const door = linkedDoorForSource(topology, occurrenceId);
      if (door === undefined || active.has(door.targetOccurrenceId)) continue;
      active.add(door.targetOccurrenceId);
      changed = true;
    }
  }
  return active;
}
