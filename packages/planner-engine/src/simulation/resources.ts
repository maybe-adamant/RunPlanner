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
import type { AuthoredRoutePlan, OccurrenceId, ResourcePlacement } from '../authored-project/model';
import { resolveRoutePosition } from '../authored-project/route-context';
import { composeBiomeHistoryPrefix } from './history/compose';
import type { BiomeHistoryPrefix } from './history/model';
import type { RoomHistoryOrigin } from './lifecycle/model';
import { materializeBiomePrefix } from './materialization';

const resourceKindByFamily = Object.freeze({
  Pickaxe: 'simple',
  Exorcism: 'complex',
  Shovel: 'simple',
  Fishing: 'complex',
} as const);

/**
 * A legal placement that holds only if the room forces its point through the
 * last-run branch: the realm's last run entered `enteredRoomKey` and gained
 * none of `resourceKey`. It is guidance, never a finding.
 */
export type ResourcePlacementCondition = Extract<
  ResourcePointForceBranch,
  { readonly kind: 'lastRun' }
> & { readonly family: ForcedResourceFamily };

export interface ResourcePlacementLegality {
  readonly legal: boolean;
  readonly refusals: readonly ResourcePlacementRefusal[];
  /** Present only on a legal placement that relies on the last-run force branch. */
  readonly condition?: ResourcePlacementCondition;
}

/** One RoomHistory entry: a room's entry or a restore of it. */
export interface ResourceRoomAppearance {
  readonly biomeKey: string;
  readonly origin: RoomHistoryOrigin;
  readonly gameName: string;
  /** The `BiomeDepthCache` CreateRoom read making the room, which rolled its points. */
  readonly creationBiomeDepthCache: number;
}

export type ResourcePointDisposition = 'native' | 'suppress' | 'force';

/** Engine-owned route product for native resource points and element rolls. */
export interface ResourceExecutionPolicy {
  readonly occurrences: readonly {
    readonly occurrenceId: string;
    readonly pointDispositions: Readonly<Record<ResourceFamily, ResourcePointDisposition>>;
  }[];
}

export interface RouteResourceAuthoring {
  /** Exact saved route identity used for declaration-owned point availability. */
  readonly routeKey: string;
  /** The equipped familiar the force branches were judged with. */
  readonly familiarKey: string | null;
  /** The route's room appearances in RoomHistory order, Hub and restores included. */
  readonly appearances: readonly ResourceRoomAppearance[];
  readonly placements: Readonly<Record<ResourceFamily, ResourcePlacement | null>>;
  readonly assessmentByFamily: Readonly<
    Record<ResourceFamily, ResourcePlacementLegality | undefined>
  >;
  readonly legalTargetsByFamily: Readonly<Record<ResourceFamily, readonly ResourcePlacement[]>>;
  /**
   * The legal targets that hold only through a last-run force branch, with
   * every condition the placement would attach, its own or a placed family's.
   */
  readonly conditionalTargetsByFamily: Readonly<
    Record<
      ResourceFamily,
      readonly {
        readonly placement: ResourcePlacement;
        readonly conditions: readonly ResourcePlacementCondition[];
      }[]
    >
  >;
  /**
   * Each entered host of a family it cannot take now, with every rule
   * refusing it. A room that never hosts the family is no target.
   */
  readonly refusedTargetsByFamily: Readonly<
    Record<
      ResourceFamily,
      readonly {
        readonly placement: ResourcePlacement;
        readonly refusals: readonly Exclude<ResourcePlacementRefusal, NotHostRefusal>[];
      }[]
    >
  >;
}

interface AssessedTarget {
  readonly placement: ResourcePlacement;
  readonly refusals: readonly Exclude<ResourcePlacementRefusal, NotHostRefusal>[];
  readonly conditions: readonly ResourcePlacementCondition[];
}

/** Route assessment retains each invalid selection's exact resource-feature repair owner. */
export function resourcePlacementFindings(
  routeKey: string,
  authoring: RouteResourceAuthoring,
): readonly SemanticFinding[] {
  return Object.freeze(
    (['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const).flatMap((family) => {
      const placement = authoring.placements[family];
      const assessment = authoring.assessmentByFamily[family];
      if (placement === null || assessment?.legal === true) return [];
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
          evidence: Object.freeze({ family, refusals: assessment?.refusals ?? [] }),
        }),
      ];
    }),
  );
}

/**
 * A picked host's placement is fixed on entry, so its legality belongs to the
 * room's Overview; an unpicked host has a structural repair at its door.
 */
export function resourcePlacementFindingRegions(
  event: Extract<HistoryEvent, { readonly kind: 'roomCreated' | 'roomEntered' }>,
  findings: readonly SemanticFinding[],
): readonly FindingRegionEntry[] {
  if (event.kind === 'roomCreated' && event.picked) return Object.freeze([]);
  return Object.freeze(
    findings
      .filter(
        (finding) =>
          finding.origin.kind === 'roomFeature' &&
          event.origin.kind === 'occurrence' &&
          finding.origin.biomeKey === event.origin.biomeKey &&
          finding.origin.occurrenceId === event.origin.occurrenceId,
      )
      .map((finding) =>
        findingRegion(
          finding,
          ownerRegion(finding.origin),
          // An unpicked host's placement is assessed as its door is created.
          { kind: 'history', sequence: event.sequence, boundary: 'at' },
        ),
      ),
  );
}

/**
 * Context-invalid retained selections remain visible to authoring but never
 * become physical successful points in any simulation or candidate replay.
 */
export function effectiveRouteResourcePlacements(
  authoring: RouteResourceAuthoring,
): Readonly<Record<ResourceFamily, ResourcePlacement | null>> {
  return Object.freeze(
    Object.fromEntries(
      (['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const).map((family) => [
        family,
        authoring.assessmentByFamily[family]?.legal === true ? authoring.placements[family] : null,
      ]),
    ) as Record<ResourceFamily, ResourcePlacement | null>,
  );
}

/**
 * Materialization and history composition own selected chronology. This query
 * only projects their room-appearance ledger into resource candidate addresses.
 */
export function routeResourceAuthoring(
  catalog: Catalog,
  route: AuthoredRoutePlan,
): RouteResourceAuthoring {
  const appearances: ResourceRoomAppearance[] = [];
  for (const biome of route.biomes) {
    const routePosition = resolveRoutePosition(catalog, route, biome.biomeKey);
    const prefix = materializeBiomePrefix(
      catalog,
      createBiomeAddress(route.routeKey, biome.biomeKey),
      routePosition,
      biome,
      route.loadout,
    );
    if (prefix?.entryRoom === undefined) break;
    const history = composeBiomeHistoryPrefix(catalog, prefix, routePosition);
    if (history === null) break;
    const creationDepths = roomCreationBiomeDepths(history);
    for (const { origin, gameName } of history.ledgers.roomAppearances) {
      const creationBiomeDepthCache = creationDepths.get(semanticAddressKey(origin));
      // A missing creation would read as no depth and pass every depth floor.
      if (creationBiomeDepthCache === undefined)
        throw new Error(`room ${semanticAddressKey(origin)} appears without its creation`);
      appearances.push(
        Object.freeze({ biomeKey: biome.biomeKey, origin, gameName, creationBiomeDepthCache }),
      );
    }
    if (prefix.frontier !== undefined) break;
  }
  const assessmentByFamily = Object.fromEntries(
    (['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const).map((family) => {
      const placement = route.resourcePlacements[family];
      return [
        family,
        placement === null
          ? undefined
          : assessResourcePlacement(
              catalog,
              route.routeKey,
              route.loadout.familiarKey,
              family,
              placement,
              appearances,
              route.resourcePlacements,
            ),
      ] as const;
    }),
  ) as RouteResourceAuthoring['assessmentByFamily'];
  // Another family's invalid placement keeps its own finding and never locks
  // this family's targets; conflicts are pairwise, so the target's own
  // assessment against the legal placements covers both directions.
  const legalPlacements = Object.fromEntries(
    (['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const).map((family) => [
      family,
      assessmentByFamily[family]?.legal === true ? route.resourcePlacements[family] : null,
    ]),
  ) as Record<ResourceFamily, ResourcePlacement | null>;
  const families = ['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const;
  const entered = enteredOccurrences(appearances);
  const assessedTargets = (family: ResourceFamily) =>
    entered.flatMap((entry): readonly AssessedTarget[] => {
      const room = catalog.rooms.byKey[entry.gameName];
      if (
        room?.resourcePointSupport.families.includes(family) !== true ||
        room.resourcePointSupport.rules[family] === undefined
      )
        return [];
      const placement = Object.freeze({
        biomeKey: entry.biomeKey,
        occurrenceId: entry.occurrenceId,
      });
      const proposal = { ...legalPlacements, [family]: placement };
      const assessment = assessResourcePlacement(
        catalog,
        route.routeKey,
        route.loadout.familiarKey,
        family,
        placement,
        appearances,
        proposal,
      );
      const refusals = assessment.refusals.filter(
        (refusal): refusal is Exclude<ResourcePlacementRefusal, NotHostRefusal> =>
          refusal.reason !== 'notHost',
      );
      if (refusals.length > 0) return [{ placement, refusals, conditions: [] }];
      // A placed family's forced point may now hold only through its last-run branch.
      const placedConditions = families.flatMap((other) => {
        const placed = legalPlacements[other];
        if (
          other === family ||
          placed === null ||
          assessmentByFamily[other]?.condition !== undefined ||
          !hasForcedPoint(catalog, appearances, other, placed, route.loadout.familiarKey)
        )
          return [];
        const condition = assessResourcePlacement(
          catalog,
          route.routeKey,
          route.loadout.familiarKey,
          other,
          placed,
          appearances,
          proposal,
        ).condition;
        return condition === undefined ? [] : [condition];
      });
      const conditions = [
        ...(assessment.condition === undefined ? [] : [assessment.condition]),
        ...placedConditions,
      ];
      return [{ placement, refusals, conditions }];
    });
  const targetsByFamily = new Map(families.map((family) => [family, assessedTargets(family)]));
  const legalTargetsByFamily = Object.fromEntries(
    families.map((family) => [
      family,
      Object.freeze(
        targetsByFamily
          .get(family)!
          .flatMap(({ placement, refusals }) => (refusals.length === 0 ? [placement] : [])),
      ),
    ]),
  ) as RouteResourceAuthoring['legalTargetsByFamily'];
  const refusedTargetsByFamily = Object.fromEntries(
    families.map((family) => [
      family,
      Object.freeze(
        targetsByFamily
          .get(family)!
          .filter(({ refusals }) => refusals.length > 0)
          .map(({ placement, refusals }) => Object.freeze({ placement, refusals })),
      ),
    ]),
  ) as RouteResourceAuthoring['refusedTargetsByFamily'];
  const conditionalTargetsByFamily = Object.fromEntries(
    families.map((family) => [
      family,
      Object.freeze(
        targetsByFamily
          .get(family)!
          .flatMap(({ placement, conditions }) =>
            conditions.length === 0
              ? []
              : [Object.freeze({ placement, conditions: Object.freeze(conditions) })],
          ),
      ),
    ]),
  ) as RouteResourceAuthoring['conditionalTargetsByFamily'];
  return Object.freeze({
    routeKey: route.routeKey,
    familiarKey: route.loadout.familiarKey,
    appearances: Object.freeze(appearances),
    placements: route.resourcePlacements,
    assessmentByFamily: Object.freeze(assessmentByFamily),
    legalTargetsByFamily: Object.freeze(legalTargetsByFamily),
    refusedTargetsByFamily: Object.freeze(refusedTargetsByFamily),
    conditionalTargetsByFamily: Object.freeze(conditionalTargetsByFamily),
  });
}

/**
 * The depth cache each room was created at: the history's own view before its
 * creation. A fixed link is composed after its source commits, while the game
 * creates it among the source's doors, so it reads the source's entry view.
 */
function roomCreationBiomeDepths(history: BiomeHistoryPrefix): ReadonlyMap<string, number> {
  const { roomAppearances, roomCreations } = history.ledgers;
  return new Map(
    roomCreations.map((creation) => {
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

/** The caller supplies the actual appearance order; topology storage order is never used as chronology. */
export function assessResourcePlacement(
  catalog: Catalog,
  routeKey: string,
  familiarKey: string | null,
  family: ResourceFamily,
  placement: ResourcePlacement,
  appearances: readonly ResourceRoomAppearance[],
  selected: Readonly<Record<ResourceFamily, ResourcePlacement | null>>,
): ResourcePlacementLegality {
  const indices = appearanceIndices(appearances, placement);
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
  if (
    rule.minimumBiomeDepth !== undefined &&
    target!.creationBiomeDepthCache < rule.minimumBiomeDepth
  )
    refuse({
      reason: 'biomeDepth',
      biomeDepthCache: target!.creationBiomeDepthCache,
      minimumBiomeDepth: rule.minimumBiomeDepth,
    });
  const targetCandidate: ResourceCandidate = {
    biomeKey: placement.biomeKey,
    occurrenceId: placement.occurrenceId,
    appearances: indices,
    room,
  };
  const targetForce = pointForce(targetCandidate, family, familiarKey);
  let forcedByLastRun = false;
  for (const [otherFamily, other] of Object.entries(selected) as [
    ResourceFamily,
    ResourcePlacement | null,
  ][]) {
    if (
      other === null ||
      (otherFamily === family &&
        other.biomeKey === placement.biomeKey &&
        other.occurrenceId === placement.occurrenceId)
    )
      continue;
    const otherIndices = appearanceIndices(appearances, other);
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
    const otherForce = pointForce(otherCandidate, otherFamily, familiarKey);
    const conflicts = [
      ...resourcePointConflicts(
        { family, candidate: targetCandidate },
        { family: otherFamily, candidate: otherCandidate },
      ).map((refusal) => ({ refusal, owner: 'target' as const })),
      // The other spot's own rule: this host lies before it, within its lookback.
      ...resourcePointConflicts(
        { family: otherFamily, candidate: otherCandidate },
        { family, candidate: targetCandidate },
      ).map((refusal) => ({
        refusal:
          refusal.reason === 'resourceLookback' ? { ...refusal, order: 'after' as const } : refusal,
        owner: 'other' as const,
      })),
    ];
    for (const { refusal, owner } of conflicts) {
      if (
        owner === 'target'
          ? forceWaives(refusal, targetForce, otherForce)
          : forceWaives(refusal, otherForce, targetForce)
      ) {
        // The target's own rule or the shared room was waived by its force.
        if (owner === 'target') forcedByLastRun ||= targetForce?.kind === 'lastRun';
        continue;
      }
      refuse({ ...refusal, ...('family' in refusal ? { family: otherFamily } : {}) });
    }
  }
  const legal = refusals.length === 0;
  return Object.freeze({
    legal,
    refusals: Object.freeze(refusals),
    ...(legal && forcedByLastRun && targetForce?.kind === 'lastRun'
      ? {
          condition: Object.freeze({
            ...targetForce.branch,
            family: family as ForcedResourceFamily,
          }),
        }
      : {}),
  });
}

type PointForce =
  | { readonly kind: 'familiar' }
  | {
      readonly kind: 'lastRun';
      readonly branch: Extract<ResourcePointForceBranch, { readonly kind: 'lastRun' }>;
    };

/**
 * How the room's force requirement can make this family's point. The familiar
 * branch is decided exactly: a family has one target, so none of it was seen
 * earlier this biome, and execution suppresses the incidental ones.
 */
function pointForce(
  candidate: ResourceCandidate,
  family: ResourceFamily,
  familiarKey: string | null,
): PointForce | undefined {
  if (family !== 'Shovel' && family !== 'Pickaxe') return undefined;
  const branches = candidate.room.resourcePointSupport.forcedPoints?.[family] ?? [];
  if (branches.some((branch) => branch.kind === 'familiar' && branch.familiarKey === familiarKey))
    return { kind: 'familiar' };
  const lastRun = branches.find(
    (branch): branch is Extract<ResourcePointForceBranch, { readonly kind: 'lastRun' }> =>
      branch.kind === 'lastRun',
  );
  return lastRun === undefined ? undefined : { kind: 'lastRun', branch: lastRun };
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

function hasForcedPoint(
  catalog: Catalog,
  appearances: readonly ResourceRoomAppearance[],
  family: ResourceFamily,
  placement: ResourcePlacement,
  familiarKey: string | null,
): boolean {
  const indices = appearanceIndices(appearances, placement);
  const room =
    indices.length === 0 ? undefined : catalog.rooms.byKey[appearances[indices[0]!]!.gameName];
  return (
    room !== undefined &&
    pointForce(
      {
        biomeKey: placement.biomeKey,
        occurrenceId: placement.occurrenceId,
        appearances: indices,
        room,
      },
      family,
      familiarKey,
    ) !== undefined
  );
}

const resourceFamilies = ['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const;
type ResourceCandidate = {
  readonly biomeKey: string;
  readonly occurrenceId: string;
  /** Ascending appearance indices; the first is the room's entry, where its points spawn. */
  readonly appearances: readonly number[];
  readonly room: NonNullable<Catalog['rooms']['byKey'][string]>;
};

function appearanceIndices(
  appearances: readonly ResourceRoomAppearance[],
  placement: ResourcePlacement,
): readonly number[] {
  return appearances.flatMap((appearance, index) =>
    appearance.origin.kind === 'occurrence' &&
    appearance.biomeKey === placement.biomeKey &&
    appearance.origin.occurrenceId === placement.occurrenceId
      ? [index]
      : [],
  );
}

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

/** The narrow evaluation surface needed to publish the route resource product. */
interface ResourcePolicyEvaluation {
  readonly history: {
    readonly rooms: readonly { readonly origin: RoomHistoryOrigin }[];
  };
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
 * Derive the complete point/roll envelope after route chronology and reward
 * settlement have been evaluated. This is the sole producer consumed by the
 * execution-plan assembler.
 */
export function deriveResourceExecutionPolicy(
  catalog: Catalog,
  evaluations: readonly ResourcePolicyEvaluation[],
  authoring: RouteResourceAuthoring,
): ResourceExecutionPolicy {
  const enteredOccurrenceIds = new Set(
    evaluations.flatMap((evaluation) =>
      evaluation.history.rooms.flatMap((view) =>
        view.origin.kind === 'occurrence' ? [view.origin.occurrenceId] : [],
      ),
    ),
  );
  const candidates: ResourceCandidate[] = enteredOccurrences(authoring.appearances).flatMap(
    (entry) => {
      if (!enteredOccurrenceIds.has(entry.occurrenceId)) return [];
      const room = catalog.rooms.byKey[entry.gameName];
      return room === undefined ||
        room.resourcePointSupport.excludedRouteKeys?.includes(authoring.routeKey)
        ? []
        : [
            {
              biomeKey: entry.biomeKey,
              occurrenceId: entry.occurrenceId,
              appearances: entry.appearances,
              room,
            },
          ];
    },
  );
  const placements = Object.fromEntries(
    resourceFamilies.map((family) => [
      family,
      authoring.assessmentByFamily[family]?.legal === true ? authoring.placements[family] : null,
    ]),
  ) as Record<ResourceFamily, ResourcePlacement | null>;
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
  // target there must be a pair the force waiver admits, as assessment did.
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
        const targetForce = pointForce(target, targetFamily, authoring.familiarKey);
        const otherForce = pointForce(candidate, family, authoring.familiarKey);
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
