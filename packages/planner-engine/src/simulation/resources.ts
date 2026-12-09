import type { NotHostRefusal, ResourcePlacementRefusal } from './room-feature-refusals';
import type {
  Catalog,
  ForcedResourceFamily,
  ResourceFamily,
  ResourcePointForceBranch,
} from '../catalog-schema';
import {
  createBiomeAddress,
  createOccurrenceAddress,
  createRoomFeatureAddress,
  semanticAddressKey,
} from '../authored-project/addresses';
import type { SemanticFinding } from './model';
import { findingRegion, ownerRegion, type FindingRegionEntry } from './finding-regions';
import type { HistoryEvent } from './history';
import type {
  BiomeTopology,
  OccurrenceId,
  ProjectDocument,
  ResourcePlacement,
  ResourcePlacements,
} from '../authored-project/model';
import { structurallyActiveOccurrenceIds } from '../authored-project/topology/query';
import type { BiomeHistoryPrefix } from './history/model';
import type { RoomHistoryOrigin } from './lifecycle/model';
import type { ProjectEvaluation } from './evaluation/evaluation-products';
import {
  routePreviousRuns,
  toolPointForcedByPreviousRuns,
  type PreviousRuns,
} from '../authored-project/previous-runs';

const resourceKindByFamily = Object.freeze({
  Pickaxe: 'simple',
  Exorcism: 'complex',
  Shovel: 'simple',
  Fishing: 'complex',
} as const);

const resourceFamilies = ['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const;

export interface ResourcePlacementLegality {
  readonly legal: boolean;
  readonly refusals: readonly ResourcePlacementRefusal[];
}

/** One RoomHistory entry: a room's entry or a restore of it. */
export interface ResourceRoomAppearance {
  readonly biomeKey: string;
  readonly origin: RoomHistoryOrigin;
  readonly gameName: string;
  /**
   * The `BiomeDepthCache` CreateRoom read making the room, which rolled its
   * points. A target's own is required wherever its rule has a depth floor;
   * the walk reads it for its own biome's rooms only.
   */
  readonly creationBiomeDepthCache?: number;
}

export type ResourcePointDisposition = 'native' | 'suppress' | 'force';

/** Engine-owned route product for native resource points and element rolls. */
export interface ResourceExecutionPolicy {
  readonly occurrences: readonly {
    readonly occurrenceId: string;
    readonly pointDispositions: Readonly<Record<ResourceFamily, ResourcePointDisposition>>;
  }[];
}

/** What the walk of one biome decided about the resource targets it hosts. */
export interface BiomeResourceTargets {
  /** The biome's targets judged legal: each grants its element at its room's exit. */
  readonly effective: ResourcePlacements;
  /** One finding per target of the biome judged illegal, at its resource feature. */
  readonly findings: readonly SemanticFinding[];
}

/**
 * The route's resource targets over what the walk reached: each placed target
 * as the walk judged it, and every entered host a family could take instead.
 */
export interface RouteResourceTargets {
  /** The walked rooms' RoomHistory entries in order, Hub and restores included. */
  readonly appearances: readonly ResourceRoomAppearance[];
  /**
   * Each placed target on the selected route as the walk judged it at its
   * room; a host it never entered is `notHost`. An off-route target is not judged.
   */
  readonly assessmentByFamily: Readonly<
    Record<ResourceFamily, ResourcePlacementLegality | undefined>
  >;
  /** The placed families whose host is {@link offRouteResourceHosts off the selected route}. */
  readonly offRouteFamilies: readonly ResourceFamily[];
  /** Each entered host where placing the family adds no finding anywhere. */
  readonly legalTargetsByFamily: Readonly<Record<ResourceFamily, readonly ResourcePlacement[]>>;
  /**
   * Each entered host of a family it cannot take now, with every rule
   * refusing it: its own, or a later target's that it would break.
   */
  readonly refusedTargetsByFamily: Readonly<
    Record<
      ResourceFamily,
      readonly {
        readonly placement: ResourcePlacement;
        readonly refusals: readonly Exclude<ResourcePlacementRefusal, NotHostRefusal>[];
        /** The fewest previous-run tool flags, now off, that would make the host legal. */
        readonly previousRunForces?: readonly PreviousRunToolForce[];
      }[]
    >
  >;
}

/** One previous-run tool flag: the biome's boss-area point of this family. */
export interface PreviousRunToolForce {
  readonly biomeKey: string;
  readonly family: ForcedResourceFamily;
}

/**
 * Where a target's finding sits. An entered host's placement is fixed on
 * entry, so its legality belongs to the room's Overview. A host off the
 * selected route raises none, and a Hub or side room no visit enters finds
 * where its last chance closes: see {@link resourcePlacementClosingRegions}.
 */
export function resourcePlacementFindingRegions(
  event: Extract<HistoryEvent, { readonly kind: 'roomEntered' }>,
  findings: readonly SemanticFinding[],
): readonly FindingRegionEntry[] {
  return findingsAt(
    event,
    findings,
    (occurrenceId) =>
      event.origin.kind === 'occurrence' && event.origin.occurrenceId === occurrenceId,
  );
}

/**
 * A Hub or side-room host no visit entered: its finding sits where the last
 * chance to enter it closes, the Hub's departure through its completed exit
 * for a board room and its main room's return to the Hub for a side room. A
 * plan that ends first never reaches that point, so the host raises nothing.
 */
export function resourcePlacementClosingRegions(
  event: Extract<HistoryEvent, { readonly kind: 'roomDeparted' }>,
  findings: readonly SemanticFinding[],
  unenteredHosts: ReadonlySet<string>,
): readonly FindingRegionEntry[] {
  return findingsAt(event, findings, (occurrenceId) => unenteredHosts.has(occurrenceId));
}

function findingsAt(
  event: Extract<HistoryEvent, { readonly kind: 'roomEntered' | 'roomDeparted' }>,
  findings: readonly SemanticFinding[],
  hosts: (occurrenceId: string) => boolean,
): readonly FindingRegionEntry[] {
  return Object.freeze(
    findings
      .filter(
        (finding) =>
          finding.origin.kind === 'roomFeature' &&
          finding.origin.biomeKey === event.origin.biomeKey &&
          hosts(finding.origin.occurrenceId),
      )
      .map((finding) =>
        findingRegion(finding, ownerRegion(finding.origin), {
          kind: 'history',
          sequence: event.sequence,
          boundary: 'at',
        }),
      ),
  );
}

const offRouteHostsByTopology = new WeakMap<BiomeTopology, ReadonlySet<OccurrenceId>>();

/**
 * The biome's occurrences off its selected route: behind a door, Chaos gate or
 * Contract door the plan does not take. A target there is inactive, like one
 * past the plan end: kept as authored, never judged, counted by no other
 * target's rule and never published, until its door is taken again. A board
 * or side room of a Hub or main room the route enters is not off the route
 * while no visit enters it: its finding sits where its last chance closes.
 */
export function offRouteResourceHosts(topology: BiomeTopology | null): ReadonlySet<OccurrenceId> {
  if (topology === null) return new Set();
  const known = offRouteHostsByTopology.get(topology);
  if (known !== undefined) return known;
  const active = structurallyActiveOccurrenceIds(topology);
  const visitable = new Set<OccurrenceId>(
    topology.decisions.flatMap((decision) =>
      decision.kind === 'hub' && active.has(decision.source.occurrenceId)
        ? decision.openTargets.map((target) => target.occurrenceId)
        : decision.kind === 'localVisit' && active.has(decision.sourceOccurrenceId)
          ? Object.values(decision.targetsBySlot).map((target) => target.occurrenceId)
          : [],
    ),
  );
  const offRoute: ReadonlySet<OccurrenceId> = new Set(
    topology.occurrences
      .map((occurrence) => occurrence.occurrenceId)
      .filter((occurrenceId) => !active.has(occurrenceId) && !visitable.has(occurrenceId)),
  );
  offRouteHostsByTopology.set(topology, offRoute);
  return offRoute;
}

const noPlacements: ResourcePlacements = Object.freeze({
  Pickaxe: null,
  Exorcism: null,
  Shovel: null,
  Fishing: null,
});

/**
 * The walk's judgment of the targets `history`'s biome hosts on its selected
 * route. Each is judged at its room's entry against the RoomHistory before it
 * (an earlier biome's targets stand, as its complete-valid walk left them) and
 * the targets sharing its room; a target of a later room never refuses it.
 * Only a legal target becomes a physical point.
 */
export function judgeBiomeResourceTargets(
  catalog: Catalog,
  routeKey: string,
  forces: ResourcePointForces,
  placements: ResourcePlacements,
  /** The walked biome's topology, whose off-route hosts are not judged. */
  topology: BiomeTopology | null,
  history: Pick<BiomeHistoryPrefix, 'biomeKey' | 'ledgers' | 'viewsBySequence'>,
): BiomeResourceTargets {
  const offRoute = offRouteResourceHosts(topology);
  const hosted = resourceFamilies.filter((family) => {
    const placement = placements[family];
    return placement?.biomeKey === history.biomeKey && !offRoute.has(placement.occurrenceId);
  });
  if (hosted.length === 0)
    return Object.freeze({ effective: noPlacements, findings: Object.freeze([]) });
  const judged = judgeResourceTargets(
    catalog,
    routeKey,
    forces,
    placements,
    historyAppearances(history),
    hosted,
  );
  return Object.freeze({
    effective: Object.freeze(
      Object.fromEntries(
        resourceFamilies.map((family) => [
          family,
          judged[family]?.legal === true ? placements[family] : null,
        ]),
      ) as Record<ResourceFamily, ResourcePlacement | null>,
    ),
    findings: Object.freeze(
      hosted.flatMap((family) => {
        const placement = placements[family]!;
        const assessment = judged[family]!;
        if (assessment.legal) return [];
        return [
          Object.freeze({
            code: 'resourcePlacementUnavailable' as const,
            phase: 'roomGeneration' as const,
            origin: createRoomFeatureAddress(
              createOccurrenceAddress(
                createBiomeAddress(routeKey, placement.biomeKey),
                placement.occurrenceId,
              ),
              { kind: 'resource', family },
            ),
            evidence: Object.freeze({ family, refusals: assessment.refusals }),
          }),
        ];
      }),
    ),
  });
}

/** The RoomHistory entries of the walked biomes, each biome's own read from its own history. */
export function walkedResourceAppearances(
  biomes: readonly {
    readonly history: Pick<BiomeHistoryPrefix, 'biomeKey' | 'ledgers' | 'viewsBySequence'>;
  }[],
): readonly ResourceRoomAppearance[] {
  return Object.freeze(
    biomes.flatMap(({ history }) =>
      historyAppearances(history).filter((appearance) => appearance.biomeKey === history.biomeKey),
    ),
  );
}

/**
 * Every RoomHistory entry `history` holds, earlier biomes' included, with the
 * creation depth of its own biome's rooms.
 */
function historyAppearances(
  history: Pick<BiomeHistoryPrefix, 'biomeKey' | 'ledgers' | 'viewsBySequence'>,
): readonly ResourceRoomAppearance[] {
  const creationDepths = roomCreationBiomeDepths(history);
  return history.ledgers.roomAppearances.map(({ origin, gameName }) => {
    if (origin.biomeKey !== history.biomeKey)
      return Object.freeze({ biomeKey: origin.biomeKey, origin, gameName });
    const creationBiomeDepthCache = creationDepths.get(semanticAddressKey(origin));
    // A missing creation would read as no depth and pass every depth floor.
    if (creationBiomeDepthCache === undefined)
      throw new Error(`room ${semanticAddressKey(origin)} appears without its creation`);
    return Object.freeze({ biomeKey: origin.biomeKey, origin, gameName, creationBiomeDepthCache });
  });
}

/**
 * The depth cache each of the biome's rooms was created at: the history's own
 * view before its creation. A fixed link is composed after its source commits,
 * while the game creates it among the source's doors, so it reads the source's
 * entry view.
 */
function roomCreationBiomeDepths(
  history: Pick<BiomeHistoryPrefix, 'biomeKey' | 'ledgers' | 'viewsBySequence'>,
): ReadonlyMap<string, number> {
  const { roomAppearances, roomCreations } = history.ledgers;
  return new Map(
    roomCreations
      .filter((creation) => creation.origin.biomeKey === history.biomeKey)
      .map((creation) => {
        const source =
          creation.source === 'layoutCompletion'
            ? roomAppearances.findLast((appearance) => appearance.sequence < creation.sequence)
            : undefined;
        const view = history.viewsBySequence[source?.sequence ?? creation.sequence - 1];
        if (view === undefined)
          throw new Error(`room ${semanticAddressKey(creation.origin)} has no creation view`);
        return [semanticAddressKey(creation.origin), view.ledgers.counters.biomeDepthCache];
      }),
  );
}

/** Ascending appearance indices of each entered occurrence, by biome and occurrence. */
type AppearanceIndex = ReadonlyMap<string, readonly number[]>;

function indexAppearances(appearances: readonly ResourceRoomAppearance[]): AppearanceIndex {
  const index = new Map<string, number[]>();
  appearances.forEach((appearance, position) => {
    if (appearance.origin.kind !== 'occurrence') return;
    const key = placementKey(appearance.origin);
    const known = index.get(key);
    if (known === undefined) index.set(key, [position]);
    else known.push(position);
  });
  return index;
}

function placementKey(placement: {
  readonly biomeKey: string;
  readonly occurrenceId: string;
}): string {
  return `${placement.biomeKey}/${placement.occurrenceId}`;
}

/**
 * Judges `judged`'s targets in RoomHistory order, each against the legal
 * targets before its room, the targets not judged here (taken as standing) and
 * every target sharing its room.
 */
function judgeResourceTargets(
  catalog: Catalog,
  routeKey: string,
  forces: ResourcePointForces,
  placements: ResourcePlacements,
  appearances: readonly ResourceRoomAppearance[],
  judged: readonly ResourceFamily[],
  index: AppearanceIndex = indexAppearances(appearances),
): Readonly<Partial<Record<ResourceFamily, ResourcePlacementLegality>>> {
  const entryOf = (family: ResourceFamily): number | undefined => {
    const placement = placements[family];
    return placement === null ? undefined : index.get(placementKey(placement))?.[0];
  };
  const order = [...judged].sort((a, b) => (entryOf(a) ?? Infinity) - (entryOf(b) ?? Infinity));
  const result: Partial<Record<ResourceFamily, ResourcePlacementLegality>> = {};
  for (const family of order) {
    const entry = entryOf(family);
    const seen = Object.fromEntries(
      resourceFamilies.map((other) => {
        const placement = placements[other];
        if (other === family || placement === null || entry === undefined) return [other, null];
        const otherEntry = entryOf(other);
        const counts =
          otherEntry === entry ||
          (otherEntry !== undefined &&
            otherEntry < entry &&
            (!judged.includes(other) || result[other]?.legal === true));
        return [other, counts ? placement : null];
      }),
    ) as Record<ResourceFamily, ResourcePlacement | null>;
    result[family] = assessIndexedPlacement(
      catalog,
      routeKey,
      forces,
      family,
      placements[family]!,
      appearances,
      index,
      seen,
    );
  }
  return result;
}

/**
 * The target's own rules at its room's entry, against `selected`'s spots that
 * appeared before it or share its room. The caller supplies the actual
 * appearance order; topology storage order is never used as chronology.
 */
export function assessResourcePlacement(
  catalog: Catalog,
  routeKey: string,
  forces: ResourcePointForces,
  family: ResourceFamily,
  placement: ResourcePlacement,
  appearances: readonly ResourceRoomAppearance[],
  selected: Readonly<Record<ResourceFamily, ResourcePlacement | null>>,
): ResourcePlacementLegality {
  return assessIndexedPlacement(
    catalog,
    routeKey,
    forces,
    family,
    placement,
    appearances,
    indexAppearances(appearances),
    selected,
  );
}

function assessIndexedPlacement(
  catalog: Catalog,
  routeKey: string,
  forces: ResourcePointForces,
  family: ResourceFamily,
  placement: ResourcePlacement,
  appearances: readonly ResourceRoomAppearance[],
  index: AppearanceIndex,
  selected: Readonly<Record<ResourceFamily, ResourcePlacement | null>>,
): ResourcePlacementLegality {
  const indices = index.get(placementKey(placement)) ?? [];
  const target = indices.length === 0 ? undefined : appearances[indices[0]!];
  const refusals: ResourcePlacementRefusal[] = [];
  const refuse = (refusal: ResourcePlacementRefusal) => {
    const key = JSON.stringify(refusal);
    if (!refusals.some((existing) => JSON.stringify(existing) === key))
      refusals.push(Object.freeze(refusal));
  };
  const room = target === undefined ? undefined : catalog.rooms.byKey[target.gameName];
  const rule = room?.resourcePointSupport.rules[family];
  if (
    room === undefined ||
    !room.resourcePointSupport.families.includes(family) ||
    rule === undefined
  )
    return Object.freeze({
      legal: false,
      refusals: Object.freeze([Object.freeze({ reason: 'notHost' as const })]),
    });
  if (room.resourcePointSupport.excludedRouteKeys?.includes(routeKey) === true)
    refuse({ reason: 'routeExcluded' });
  // No force branch covers a family with a depth floor, so nothing waives it.
  if (rule.minimumBiomeDepth !== undefined) {
    const depth = target!.creationBiomeDepthCache;
    if (depth === undefined)
      throw new Error(`resource target ${placementKey(placement)} has no creation depth`);
    if (depth < rule.minimumBiomeDepth)
      refuse({
        reason: 'biomeDepth',
        biomeDepthCache: depth,
        minimumBiomeDepth: rule.minimumBiomeDepth,
      });
  }
  const targetCandidate: ResourceCandidate = {
    biomeKey: placement.biomeKey,
    occurrenceId: placement.occurrenceId,
    appearances: indices,
    room,
  };
  const targetForce = pointForce(targetCandidate, family, forces);
  for (const otherFamily of resourceFamilies) {
    const other = selected[otherFamily];
    if (
      other === null ||
      (otherFamily === family &&
        other.biomeKey === placement.biomeKey &&
        other.occurrenceId === placement.occurrenceId)
    )
      continue;
    const otherIndices = index.get(placementKey(other)) ?? [];
    const otherEntry = otherIndices.length === 0 ? undefined : appearances[otherIndices[0]!];
    const otherRoom =
      otherEntry === undefined ? undefined : catalog.rooms.byKey[otherEntry.gameName];
    if (otherRoom === undefined) continue;
    const otherCandidate: ResourceCandidate = {
      biomeKey: other.biomeKey,
      occurrenceId: other.occurrenceId,
      appearances: otherIndices,
      room: otherRoom,
    };
    const otherForce = pointForce(otherCandidate, otherFamily, forces);
    // Only the target's own rule: a spot after it judges the pair at its own room.
    for (const refusal of resourcePointConflicts(
      { family, candidate: targetCandidate },
      { family: otherFamily, candidate: otherCandidate },
    )) {
      if (forceWaives(refusal, targetForce, otherForce)) continue;
      refuse({ ...refusal, ...('family' in refusal ? { family: otherFamily } : {}) });
    }
  }
  return Object.freeze({ legal: refusals.length === 0, refusals: Object.freeze(refusals) });
}

type ExplainedRefusal = Exclude<ResourcePlacementRefusal, NotHostRefusal>;

/**
 * The route's resource targets over the rooms the walk reached. Placing a
 * family at a host is legal when it adds no finding anywhere: the host's own
 * rules hold, and no placed target the walk judged legal breaks at its room.
 */
export function routeResourceTargets(
  catalog: Catalog,
  project: ProjectDocument,
  evaluation: ProjectEvaluation,
): RouteResourceTargets {
  const route = project.route;
  const placements = route.resourcePlacements;
  const appearances =
    evaluation.route.routeKey === route.routeKey
      ? walkedResourceAppearances(
          evaluation.route.biomes.flatMap((biome) => ('history' in biome ? [biome] : [])),
        )
      : Object.freeze([]);
  const index = indexAppearances(appearances);
  const forces = resourcePointForces(route);
  const offRouteByBiome = new Map(
    route.biomes.map((plan) => [plan.biomeKey, offRouteResourceHosts(plan.topology)]),
  );
  const isOffRoute = (placement: ResourcePlacement | null) =>
    placement !== null &&
    offRouteByBiome.get(placement.biomeKey)?.has(placement.occurrenceId) === true;
  const judgeAll = (proposal: ResourcePlacements, judgedForces = forces) =>
    judgeResourceTargets(
      catalog,
      route.routeKey,
      judgedForces,
      proposal,
      appearances,
      resourceFamilies.filter(
        (family) => proposal[family] !== null && !isOffRoute(proposal[family]),
      ),
      index,
    );
  const current = judgeAll(placements);
  /** `forces` with the given tool flags turned on as well. */
  const withFlags = (flags: readonly PreviousRunToolForce[]): ResourcePointForces => {
    const byBiome: Record<string, ForcedResourceFamily[]> = {};
    for (const [biomeKey, families] of Object.entries(forces.previousRuns.forcedToolPoints ?? {}))
      byBiome[biomeKey] = [...families];
    for (const flag of flags) (byBiome[flag.biomeKey] ??= []).push(flag.family);
    return Object.freeze({
      ...forces,
      previousRuns: Object.freeze({ ...forces.previousRuns, forcedToolPoints: byBiome }),
    });
  };
  /**
   * The fewest previous-run tool flags, now off, that make a refused host legal:
   * its own boss-area point or a placed family's that it would break.
   */
  const previousRunUnlock = (
    placement: ResourcePlacement,
    family: ResourceFamily,
  ): readonly PreviousRunToolForce[] | undefined => {
    const proposal = Object.freeze({ ...placements, [family]: placement });
    const offFlags = resourceFamilies.flatMap((candidate): PreviousRunToolForce[] => {
      if (candidate !== 'Shovel' && candidate !== 'Pickaxe') return [];
      const host = proposal[candidate];
      const hostRoom =
        host === null ? undefined : appearances[index.get(placementKey(host))?.[0] ?? -1];
      const room = hostRoom === undefined ? undefined : catalog.rooms.byKey[hostRoom.gameName];
      if (
        host === null ||
        room === undefined ||
        lastRunBranch(room, candidate) === undefined ||
        toolPointForcedByPreviousRuns(forces.previousRuns, host.biomeKey, candidate)
      )
        return [];
      return [Object.freeze({ biomeKey: host.biomeKey, family: candidate })];
    });
    const legalWith = (flags: readonly PreviousRunToolForce[]) => {
      const flagged = withFlags(flags);
      const before = judgeAll(placements, flagged);
      const after = judgeAll(proposal, flagged);
      return resourceFamilies.every((other) =>
        other === family
          ? after[other]?.legal === true
          : before[other]?.legal !== true || after[other]?.legal === true,
      );
    };
    const single = offFlags.find((flag) => legalWith([flag]));
    if (single !== undefined) return Object.freeze([single]);
    return offFlags.length > 1 && legalWith(offFlags) ? Object.freeze(offFlags) : undefined;
  };
  const legalTargets = familyLists<ResourcePlacement>();
  const refusedTargets =
    familyLists<RouteResourceTargets['refusedTargetsByFamily'][ResourceFamily][number]>();
  for (const entry of enteredOccurrences(appearances)) {
    const room = catalog.rooms.byKey[entry.gameName];
    for (const family of resourceFamilies) {
      if (
        room?.resourcePointSupport.families.includes(family) !== true ||
        room.resourcePointSupport.rules[family] === undefined
      )
        continue;
      const placement: ResourcePlacement = Object.freeze({
        biomeKey: entry.biomeKey,
        occurrenceId: entry.occurrenceId,
      });
      const proposed = judgeAll(Object.freeze({ ...placements, [family]: placement }));
      const own = proposed[family]!;
      const refusals: ExplainedRefusal[] = [];
      const add = (refusal: ResourcePlacementRefusal) => {
        if (refusal.reason === 'notHost') return;
        const key = JSON.stringify(refusal);
        if (!refusals.some((existing) => JSON.stringify(existing) === key))
          refusals.push(Object.freeze(refusal));
      };
      own.refusals.forEach(add);
      for (const other of resourceFamilies) {
        const before = current[other];
        const after = proposed[other];
        if (other === family || before === undefined || after === undefined) continue;
        // The later spot's own rule now refuses it: placing here adds its finding.
        if (before.legal && !after.legal)
          for (const refusal of after.refusals)
            add(
              'family' in refusal
                ? {
                    ...refusal,
                    family: other,
                    ...(refusal.reason === 'resourceLookback' ? { order: 'after' as const } : {}),
                  }
                : refusal,
            );
      }
      if (refusals.length > 0) {
        const unlock = previousRunUnlock(placement, family);
        refusedTargets.get(family)!.push(
          Object.freeze({
            placement,
            refusals: Object.freeze(refusals),
            ...(unlock === undefined ? {} : { previousRunForces: unlock }),
          }),
        );
        continue;
      }
      legalTargets.get(family)!.push(placement);
    }
  }
  return Object.freeze({
    appearances,
    assessmentByFamily: Object.freeze(
      Object.fromEntries(resourceFamilies.map((family) => [family, current[family]])),
    ) as RouteResourceTargets['assessmentByFamily'],
    offRouteFamilies: Object.freeze(
      resourceFamilies.filter((family) => isOffRoute(placements[family])),
    ),
    legalTargetsByFamily: frozenByFamily(legalTargets),
    refusedTargetsByFamily: frozenByFamily(refusedTargets),
  });
}

function familyLists<Value>(): Map<ResourceFamily, Value[]> {
  return new Map(resourceFamilies.map((family) => [family, []]));
}

function frozenByFamily<Value>(
  lists: ReadonlyMap<ResourceFamily, readonly Value[]>,
): Readonly<Record<ResourceFamily, readonly Value[]>> {
  return Object.freeze(
    Object.fromEntries(
      resourceFamilies.map((family) => [family, Object.freeze([...lists.get(family)!])]),
    ),
  ) as Readonly<Record<ResourceFamily, readonly Value[]>>;
}

type PointForce = 'familiar' | 'lastRun';

/** What forces a route's resource points: its familiar and its previous runs. */
export interface ResourcePointForces {
  readonly familiarKey: string | null;
  readonly previousRuns: PreviousRuns;
}

export function resourcePointForces(route: {
  readonly loadout: { readonly familiarKey: string | null };
  readonly previousRuns?: PreviousRuns;
}): ResourcePointForces {
  return Object.freeze({
    familiarKey: route.loadout.familiarKey,
    previousRuns: routePreviousRuns(route),
  });
}

function lastRunBranch(
  room: ResourceCandidate['room'],
  family: ForcedResourceFamily,
): Extract<ResourcePointForceBranch, { readonly kind: 'lastRun' }> | undefined {
  return room.resourcePointSupport.forcedPoints?.[family]?.find(
    (branch): branch is Extract<ResourcePointForceBranch, { readonly kind: 'lastRun' }> =>
      branch.kind === 'lastRun',
  );
}

/**
 * How the room's force requirement can make this family's point. The familiar
 * branch is decided exactly: a family has one target, so none of it was seen
 * earlier this biome, and execution suppresses the incidental ones.
 */
function pointForce(
  candidate: ResourceCandidate,
  family: ResourceFamily,
  forces: ResourcePointForces,
): PointForce | undefined {
  if (family !== 'Shovel' && family !== 'Pickaxe') return undefined;
  const branches = candidate.room.resourcePointSupport.forcedPoints?.[family] ?? [];
  if (
    branches.some(
      (branch) => branch.kind === 'familiar' && branch.familiarKey === forces.familiarKey,
    )
  )
    return 'familiar';
  // The last-run branch holds exactly when the plan's previous runs say so.
  return lastRunBranch(candidate.room, family) !== undefined &&
    toolPointForcedByPreviousRuns(forces.previousRuns, candidate.biomeKey, family)
    ? 'lastRun'
    : undefined;
}

/**
 * Whether a forced point waives a conflict found by `ruleForce`'s point's rule
 * (RunLogic.lua:674-731): a forced point skips its own spacing and biome limit,
 * and two forced simple points share the room.
 */
function forceWaives(
  refusal: ResourcePlacementRefusal,
  ruleForce: PointForce | undefined,
  otherForce: PointForce | undefined,
): boolean {
  if (refusal.reason === 'roomCapacity')
    return (
      refusal.capacity === 'simpleComplex' && ruleForce !== undefined && otherForce !== undefined
    );
  return ruleForce !== undefined;
}

type ResourceCandidate = {
  readonly biomeKey: string;
  readonly occurrenceId: string;
  /** Ascending appearance indices; the first is the room's entry, where its points spawn. */
  readonly appearances: readonly number[];
  readonly room: NonNullable<Catalog['rooms']['byKey'][string]>;
};

/** Each entered occurrence once, in entry order, with every appearance of it. */
function enteredOccurrences(appearances: readonly ResourceRoomAppearance[]): readonly {
  readonly biomeKey: string;
  readonly occurrenceId: OccurrenceId;
  readonly gameName: string;
  readonly appearances: readonly number[];
}[] {
  const byKey = new Map<
    string,
    { biomeKey: string; occurrenceId: OccurrenceId; gameName: string; appearances: number[] }
  >();
  appearances.forEach((appearance, index) => {
    if (appearance.origin.kind !== 'occurrence') return;
    const key = semanticAddressKey(appearance.origin);
    const known = byKey.get(key);
    if (known !== undefined) known.appearances.push(index);
    else
      byKey.set(key, {
        biomeKey: appearance.biomeKey,
        occurrenceId: appearance.origin.occurrenceId,
        gameName: appearance.gameName,
        appearances: [index],
      });
  });
  return [...byKey.values()];
}

interface ResourcePointReference {
  readonly family: ResourceFamily;
  readonly candidate: ResourceCandidate;
}

/**
 * The rules `target` breaks beside `candidate`, by the target host's rule.
 * Each family-bearing rule names the conflicting family; the caller sets it.
 */
function resourcePointConflicts(
  target: ResourcePointReference,
  candidate: ResourcePointReference,
): readonly ResourcePlacementRefusal[] {
  const refusals: ResourcePlacementRefusal[] = [];
  const targetEntry = target.candidate.appearances[0]!;
  const candidateEntry = candidate.candidate.appearances[0]!;
  // A room whose points the game never tallies (Chaos) is invisible to later rooms' rules.
  if (
    candidateEntry < targetEntry &&
    candidate.candidate.room.resourcePointSupport.ignoredByLaterRooms !== true
  ) {
    const targetRule = target.candidate.room.resourcePointSupport.rules[target.family];
    if (targetRule !== undefined) {
      // CreateRoom rolls the point in the room left before entry (restores re-create doors,
      // RoomLogic.lua:1577): SumPrevRooms = n reads the n appearances up to and including it.
      const distance =
        targetEntry - candidate.candidate.appearances.findLast((index) => index < targetEntry)!;
      if (target.family === candidate.family && distance <= targetRule.sameFamilyLookback)
        refusals.push({
          reason: 'resourceLookback',
          family: candidate.family,
          scope: 'sameFamily',
          order: 'before',
          rooms: targetRule.sameFamilyLookback,
        });
      if (
        target.family !== candidate.family &&
        distance <= targetRule.crossFamilyLookback[candidate.family]
      )
        refusals.push({
          reason: 'resourceLookback',
          family: candidate.family,
          scope: 'crossFamily',
          order: 'before',
          rooms: targetRule.crossFamilyLookback[candidate.family],
        });
      if (
        target.family === candidate.family &&
        candidate.candidate.biomeKey === target.candidate.biomeKey &&
        target.candidate.room.resourcePointSupport.ignoresBiomeLimit !== true
      )
        refusals.push({ reason: 'capReached', per: 'biome', count: 1, maximum: 1 });
    }
  }
  if (candidateEntry === targetEntry && candidate.family !== target.family) {
    if (target.candidate.room.resourcePointSupport.capacity === 'allTools')
      refusals.push({ reason: 'roomCapacity', family: candidate.family, capacity: 'allTools' });
    else if (resourceKindByFamily[candidate.family] === resourceKindByFamily[target.family])
      refusals.push({
        reason: 'roomCapacity',
        family: candidate.family,
        capacity: 'simpleComplex',
      });
  }
  return refusals;
}

/**
 * The targets among `placements` the walk judged legal over `appearances`:
 * an illegal target never becomes a physical point.
 */
export function legalResourceTargets(
  catalog: Catalog,
  routeKey: string,
  forces: ResourcePointForces,
  placements: ResourcePlacements,
  appearances: readonly ResourceRoomAppearance[],
): ResourcePlacements {
  const judged = judgeResourceTargets(
    catalog,
    routeKey,
    forces,
    placements,
    appearances,
    resourceFamilies.filter((family) => placements[family] !== null),
  );
  return Object.freeze(
    Object.fromEntries(
      resourceFamilies.map((family) => [
        family,
        judged[family]?.legal === true ? placements[family] : null,
      ]),
    ) as Record<ResourceFamily, ResourcePlacement | null>,
  );
}

/**
 * Derive the complete point/roll envelope at plan publication from the
 * published biomes' walks. It may look past a target: every other point the
 * target's own rule sees is suppressed. This is the sole producer consumed by
 * the execution-plan assembler.
 */
export function deriveResourceExecutionPolicy(
  catalog: Catalog,
  routeKey: string,
  forces: ResourcePointForces,
  /** The published biomes' RoomHistory entries in order. */
  appearances: readonly ResourceRoomAppearance[],
  /** The targets the walk judged legal. */
  placements: ResourcePlacements,
): ResourceExecutionPolicy {
  const candidates: ResourceCandidate[] = enteredOccurrences(appearances).flatMap((entry) => {
    const room = catalog.rooms.byKey[entry.gameName];
    return room === undefined || room.resourcePointSupport.excludedRouteKeys?.includes(routeKey)
      ? []
      : [
          {
            biomeKey: entry.biomeKey,
            occurrenceId: entry.occurrenceId,
            appearances: entry.appearances,
            room,
          },
        ];
  });
  const targets = new Map<ResourceFamily, ResourceCandidate>();
  for (const family of resourceFamilies) {
    const placement = placements[family];
    if (placement === null) continue;
    const target = candidates.find(
      (candidate) =>
        candidate.biomeKey === placement.biomeKey &&
        candidate.occurrenceId === placement.occurrenceId,
    );
    if (target === undefined) continue;
    targets.set(family, target);
  }

  const pointDispositions = new Map<string, Record<ResourceFamily, ResourcePointDisposition>>();
  for (const candidate of candidates) {
    pointDispositions.set(
      candidate.occurrenceId,
      Object.fromEntries(resourceFamilies.map((family) => [family, 'native'])) as Record<
        ResourceFamily,
        ResourcePointDisposition
      >,
    );
  }
  for (const [targetFamily, target] of targets)
    pointDispositions.get(target.occurrenceId)![targetFamily] = 'force';
  // Any other point the target's own rule would see is suppressed, which also keeps
  // a forced target's familiar and last-run branches true this run. Another
  // target there must be a pair the force waiver admits, as the walk judged.
  for (const [targetFamily, target] of targets) {
    for (const candidate of candidates) {
      for (const family of resourceFamilies) {
        const conflicts = resourcePointConflicts(
          { family: targetFamily, candidate: target },
          { family, candidate },
        );
        const points = pointDispositions.get(candidate.occurrenceId);
        if (
          conflicts.length === 0 ||
          points === undefined ||
          !candidate.room.resourcePointSupport.families.includes(family)
        )
          continue;
        if (points[family] !== 'force') {
          points[family] = 'suppress';
          continue;
        }
        const targetForce = pointForce(target, targetFamily, forces);
        const otherForce = pointForce(candidate, family, forces);
        if (!conflicts.every((refusal) => forceWaives(refusal, targetForce, otherForce)))
          throw new Error(
            `resource ${family} selected point conflicts with ${target.occurrenceId}`,
          );
      }
    }
  }

  const occurrences = candidates.map((candidate) => {
    return Object.freeze({
      occurrenceId: candidate.occurrenceId,
      pointDispositions: Object.freeze({ ...pointDispositions.get(candidate.occurrenceId)! }),
    });
  });
  return Object.freeze({
    occurrences: Object.freeze(occurrences),
  });
}
