import { ordinaryPositionFor } from '../support/route-position';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createRouteAddress,
  createStartingRewardAddress,
  createBiomeAddress,
  createOccurrenceId,
  createOccurrenceAddress,
  createProjectDocument,
  createRoomFeatureAddress,
  createAdditionalExitAddress,
  createExitSelectionAddress,
  type ExitSelection,
  type ResourcePlacement,
  type ResourcePlacements,
} from '@run-planner/engine/authored-project';
import { assembleExecutionProduct } from '@run-planner/engine/execution-plan';
import { settleTestEdit } from '@run-planner/test-fixtures/shared';
import {
  assessTraitOption,
  boonRarityFactsForOffer,
  composeBiomeHistory,
  deriveResourceExecutionPolicy,
  evaluateBiomeCompleteness,
  evaluateBiomeRewards,
  foldTraitHistoryEvents,
  materializeBiome,
  routeResourceTargets,
  simulateProject,
  simulateProjectAssembly,
  type ResourceRoomAppearance,
  type RouteResourceTargets,
  type TraitHistoryEvent,
} from '@run-planner/engine/simulation';
import {
  assessResourcePlacement,
  judgeBiomeResourceTargets,
  resourcePointForces,
  type ResourcePointForces,
} from '../../src/simulation/resources';

const noForces: ResourcePointForces = { familiarKey: null, previousRuns: {} };
import { evaluateBiomeRewardsAssemblyInternal } from '../../src/simulation/rewards/biome';
import { resolveRoutePosition } from '../../src/authored-project/route-context';
import {
  decodeProjectDocument,
  encodeProjectDocument,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  loadSurfaceNOProject,
  loadSurfaceNProject,
  loadSurfaceNResourcesProject,
  nLocalOccurrenceId,
  nOccurrenceIds,
} from '@run-planner/test-fixtures/surface';
import {
  createFGenerationProject,
  fGenerationBiome,
  fGenerationStartId,
} from './support/f-generation-project';
import { initializeTestRewardBranch } from '../support/arcana-fear';
import {
  createCompleteFGProject,
  goldenFOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import { traitFrontierState } from '../support/simulation-state';
import { reachedFrontier } from '../support/reward-frontier';

const none = (): ResourcePlacements => ({
  Pickaxe: null,
  Exorcism: null,
  Shovel: null,
  Fishing: null,
});
const at = (biomeKey: string, occurrenceId: string): ResourcePlacement => ({
  biomeKey,
  occurrenceId: occurrenceId as never,
});
const enteredAt = (
  biomeKey: string,
  occurrenceId: string,
  gameName: string,
  creationBiomeDepthCache = 4,
) => ({
  biomeKey,
  origin: createOccurrenceAddress(
    createBiomeAddress('test-route', biomeKey),
    occurrenceId as never,
  ),
  gameName,
  creationBiomeDepthCache,
});

const resourceFamilies = ['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const;

/** The publication policy over published appearances, every placement taken as judged legal. */
function directResourcePolicy(
  appearances: readonly ResourceRoomAppearance[],
  placements: ReturnType<typeof none>,
) {
  return deriveResourceExecutionPolicy(catalog, 'Underworld', noForces, appearances, placements);
}

/** The engine's resource-target query over the project's own walk. */
function targetsOf(project: ProjectDocument): RouteResourceTargets {
  return routeResourceTargets(catalog, project, simulateProject(catalog, project));
}

describe('selected resource success legality', () => {
  const placeAll = (placements: Partial<ResourcePlacements>) =>
    Object.entries(placements).reduce(
      (project, [family, value]) =>
        applyProjectCommand(project, catalog, {
          kind: 'ReplaceResourcePlacement',
          route: createRouteAddress('Underworld'),
          family: family as keyof ResourcePlacements,
          value: value ?? null,
        }),
      createCompleteFGProject(),
    );
  const targetIds = (authoring: RouteResourceTargets) =>
    Object.fromEntries(
      resourceFamilies.map((family) => [
        family,
        authoring.legalTargetsByFamily[family].map((target) => target.occurrenceId),
      ]),
    );

  /** The unplaced route's targets in the rooms `authoring`'s walk reached. */
  const reachedOf = (
    unplaced: ReturnType<typeof targetIds>,
    authoring: RouteResourceTargets,
  ): ReturnType<typeof targetIds> => {
    const reached = new Set(
      authoring.appearances.flatMap((appearance) =>
        appearance.origin.kind === 'occurrence' ? [appearance.origin.occurrenceId as string] : [],
      ),
    );
    return Object.fromEntries(
      Object.entries(unplaced).map(([family, ids]) => [
        family,
        ids.filter((id) => reached.has(id)),
      ]),
    );
  };

  it("never locks any family's targets on an off-route placement", () => {
    const unplaced = targetIds(targetsOf(placeAll({})));
    const authoring = targetsOf(placeAll({ Pickaxe: at('F', goldenFOccurrenceId(3, 2)) }));

    expect(authoring.offRouteFamilies).toEqual(['Pickaxe']);
    expect(authoring.assessmentByFamily.Pickaxe).toBeUndefined();
    // Exorcism skips F's first three rooms and G's first two, rolled below depth 2.
    expect(Object.values(unplaced).map((ids) => ids.length)).toEqual([24, 19, 24, 19]);
    expect(targetIds(authoring)).toEqual(unplaced);
  });

  it('keeps conflicting reached placements as findings without locking any target', () => {
    const unplaced = targetIds(targetsOf(placeAll({})));
    const host = at('F', goldenFOccurrenceId(3, 1));
    const project = placeAll({ Pickaxe: host, Shovel: host });
    const authoring = targetsOf(project);

    for (const [family, other] of [
      ['Pickaxe', 'Shovel'],
      ['Shovel', 'Pickaxe'],
    ] as const)
      expect(authoring.assessmentByFamily[family]).toEqual({
        legal: false,
        refusals: [{ reason: 'roomCapacity', family: other, capacity: 'simpleComplex' }],
      });
    expect(
      simulateProject(catalog, project).findings.filter(
        (finding) => finding.code === 'resourcePlacementUnavailable',
      ),
    ).toHaveLength(2);
    // The pair's room is where the walk stops. Neither family's present spot is a legal
    // target there, since the other still shares it; every other target stands.
    const reached = reachedOf(unplaced, authoring);
    expect(targetIds(authoring)).toEqual({
      ...reached,
      Pickaxe: reached.Pickaxe!.filter((id) => id !== host.occurrenceId),
      Shovel: reached.Shovel!.filter((id) => id !== host.occurrenceId),
    });
  });

  it('excludes targets that conflict with a legal placement of another family', () => {
    const before = goldenFOccurrenceId(2, 1);
    const host = goldenFOccurrenceId(3, 1);
    const after = goldenFOccurrenceId(4, 1);
    const authoring = targetsOf(placeAll({ Pickaxe: at('F', host) }));
    const ids = targetIds(authoring);

    expect(authoring.assessmentByFamily.Pickaxe?.legal).toBe(true);
    expect(ids.Pickaxe).toHaveLength(24);
    for (const family of ['Shovel', 'Exorcism', 'Fishing'] as const) {
      expect(ids[family]).not.toContain(before);
      expect(ids[family]).not.toContain(after);
    }
    expect(ids.Shovel).not.toContain(host);
    expect(ids.Exorcism).toContain(host);
    expect(ids.Fishing).toContain(host);
  });

  it('excludes Dream resources from selected assessment, candidate targets, and execution policy', () => {
    const biome = createBiomeAddress('Dream', 'F');
    const occurrenceId = createOccurrenceId('dream-resource');
    let project = createProjectDocument(catalog, {
      projectId: 'dream-resource',
      routeKey: 'Dream',
      itineraryBiomeKeys: ['F', 'G'],
      configuredBiomeCount: 1,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateStart',
      biome,
      occurrenceId,
      gameName: 'F_Opening01',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Dream'),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceResourcePlacement',
      route: createRouteAddress('Dream'),
      family: 'Pickaxe',
      value: { biomeKey: 'F', occurrenceId },
    });
    const evaluation = simulateProject(catalog, project);
    const authoring = routeResourceTargets(catalog, project, evaluation);

    expect(authoring.assessmentByFamily.Pickaxe).toEqual({
      legal: false,
      refusals: [{ reason: 'routeExcluded' }],
    });
    expect(evaluation.findings).toContainEqual(
      expect.objectContaining({
        code: 'resourcePlacementUnavailable',
        evidence: { family: 'Pickaxe', refusals: [{ reason: 'routeExcluded' }] },
      }),
    );
    expect(authoring.legalTargetsByFamily.Pickaxe).toEqual([]);
    expect(authoring.refusedTargetsByFamily.Pickaxe).toContainEqual({
      placement: { biomeKey: 'F', occurrenceId },
      refusals: [{ reason: 'routeExcluded' }],
    });
    expect(
      deriveResourceExecutionPolicy(catalog, 'Dream', noForces, authoring.appearances, {
        ...none(),
        Pickaxe: at('F', occurrenceId),
      }).occurrences,
    ).toEqual([]);
  });
  it('derives same-family lookback suppression while keeping the outside point native', () => {
    const entered = [
      enteredAt('F', 'f0', 'F_Combat01'),
      enteredAt('F', 'f1', 'F_Combat02'),
      enteredAt('F', 'f2', 'F_Combat03'),
      enteredAt('F', 'f3', 'F_Combat04'),
      enteredAt('F', 'f4', 'F_Combat05'),
      enteredAt('F', 'target', 'F_Reprieve01'),
    ];
    const policy = directResourcePolicy(entered, {
      ...none(),
      Pickaxe: at('F', 'target'),
    });
    const pickaxe = (occurrenceId: string) =>
      policy.occurrences.find((entry) => entry.occurrenceId === occurrenceId)!.pointDispositions
        .Pickaxe;
    expect(pickaxe('f0')).toBe('native');
    expect(['f1', 'f2', 'f3', 'f4'].map(pickaxe)).toEqual([
      'suppress',
      'suppress',
      'suppress',
      'suppress',
    ]);
    expect(pickaxe('target')).toBe('force');
  });

  it('suppresses an earlier same-family point for a biome cap outside the short lookback', () => {
    const entered = [
      enteredAt('F', 'f0', 'F_Combat01'),
      enteredAt('F', 'f1', 'F_Combat01'),
      enteredAt('F', 'f2', 'F_Combat01'),
      enteredAt('F', 'f3', 'F_Combat01'),
      enteredAt('F', 'f4', 'F_Combat01'),
      enteredAt('F', 'target', 'F_Combat06'),
    ];
    const policy = directResourcePolicy(entered, {
      ...none(),
      Pickaxe: at('F', 'target'),
    });
    expect(
      policy.occurrences.find((entry) => entry.occurrenceId === 'f0')?.pointDispositions.Pickaxe,
    ).toBe('suppress');
    expect(
      policy.occurrences.find((entry) => entry.occurrenceId === 'target')?.pointDispositions
        .Pickaxe,
    ).toBe('force');
  });

  it('suppresses a prior cross-family point according to the target room rule', () => {
    const entered = [enteredAt('F', 'pickaxe', 'F_Combat01'), enteredAt('N', 'target', 'N_Sub14')];
    const policy = directResourcePolicy(entered, {
      ...none(),
      Exorcism: at('N', 'target'),
    });
    expect(
      policy.occurrences.find((entry) => entry.occurrenceId === 'pickaxe')?.pointDispositions
        .Pickaxe,
    ).toBe('suppress');
    expect(
      policy.occurrences.find((entry) => entry.occurrenceId === 'target')?.pointDispositions
        .Exorcism,
    ).toBe('force');
    expect(
      assessResourcePlacement(
        catalog,
        'Underworld',
        noForces,
        'Exorcism',
        at('N', 'target'),
        entered,
        {
          ...none(),
          Pickaxe: at('F', 'pickaxe'),
        },
      ).refusals,
    ).toContainEqual(
      expect.objectContaining({
        reason: 'resourceLookback',
        scope: 'crossFamily',
        order: 'before',
      }),
    );
    // The earlier spot's own rule never sees the later one: the later target owns the conflict.
    expect(
      assessResourcePlacement(
        catalog,
        'Underworld',
        noForces,
        'Pickaxe',
        at('F', 'pickaxe'),
        entered,
        {
          ...none(),
          Exorcism: at('N', 'target'),
        },
      ),
    ).toEqual({ legal: true, refusals: [] });
  });

  it('derives same-room simple/complex capacity and Chaos all-tool suppression', () => {
    const ordinary = directResourcePolicy([enteredAt('F', 'ordinary', 'F_Combat01')], {
      ...none(),
      Pickaxe: at('F', 'ordinary'),
    });
    const ordinaryRow = ordinary.occurrences[0]!;
    expect(ordinaryRow.pointDispositions).toMatchObject({
      Pickaxe: 'force',
      Shovel: 'suppress',
      Exorcism: 'native',
    });

    const chaos = directResourcePolicy([enteredAt('F', 'chaos', 'Chaos_01')], {
      ...none(),
      Shovel: at('F', 'chaos'),
    });
    expect(chaos.occurrences[0]!.pointDispositions).toEqual({
      Pickaxe: 'suppress',
      Exorcism: 'native',
      Shovel: 'force',
      Fishing: 'suppress',
    });

    const sameRoom = [enteredAt('F', 'ordinary', 'F_Combat01')];
    expect(
      assessResourcePlacement(
        catalog,
        'Underworld',
        noForces,
        'Shovel',
        at('F', 'ordinary'),
        sameRoom,
        {
          ...none(),
          Pickaxe: at('F', 'ordinary'),
        },
      ),
    ).toEqual({
      legal: false,
      refusals: [{ reason: 'roomCapacity', family: 'Pickaxe', capacity: 'simpleComplex' }],
    });
    expect(
      assessResourcePlacement(
        catalog,
        'Underworld',
        noForces,
        'Fishing',
        at('F', 'chaos'),
        [enteredAt('F', 'chaos', 'Chaos_01')],
        {
          ...none(),
          Shovel: at('F', 'chaos'),
        },
      ),
    ).toEqual({
      legal: false,
      refusals: [{ reason: 'roomCapacity', family: 'Shovel', capacity: 'allTools' }],
    });
  });

  it('publishes a tri-state row for an entered N side room at its history position', () => {
    const evaluated = simulateProject(catalog, loadSurfaceNResourcesProject());
    const n = evaluated.route.biomes.find((biome) => biome.biomeKey === 'N');
    if (n?.authoring !== 'complete' || n.validity !== 'valid')
      throw new Error('expected complete-valid N resource checkpoint');
    const authoring = targetsOf(loadSurfaceNResourcesProject());
    const sideRoomId = 'surface-n-combat11-sideDoor1';
    const sideIndex = authoring.appearances.findIndex(
      (entry) => entry.origin.kind === 'occurrence' && entry.origin.occurrenceId === sideRoomId,
    );
    const sideRow = evaluated.route.resources.occurrences.find(
      (entry) => entry.occurrenceId === sideRoomId,
    );
    expect(sideIndex).toBeGreaterThan(-1);
    // Hub returns and restored main rooms before it are RoomHistory entries too.
    expect(sideIndex).toBe(16);
    expect(sideRow).toMatchObject({
      occurrenceId: sideRoomId,
      pointDispositions: expect.objectContaining({ Exorcism: 'force' }),
    });
    expect(evaluated.route.resources.occurrences.map((entry) => entry.occurrenceId)).toContain(
      sideRoomId,
    );
    expect(
      evaluated.route.resources.occurrences.find(
        (entry) => entry.occurrenceId === 'surface-n-combat11',
      )?.pointDispositions.Exorcism,
    ).toBe('suppress');
    expect(
      evaluated.route.resources.occurrences.find(
        (entry) => entry.occurrenceId === 'surface-n-combat23',
      )?.pointDispositions.Exorcism,
    ).toBe('native');
  });

  it('uses an entered Hub before an N side room when applying its lookback distance', () => {
    const hub = {
      biomeKey: 'N',
      origin: { kind: 'hubRoom', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' } as const,
      gameName: 'N_Hub',
      creationBiomeDepthCache: 1,
    };
    const withHub: ResourceRoomAppearance[] = [
      ...Array.from({ length: 16 }, (_, index) => enteredAt('F', `prior-${index}`, 'F_Combat01')),
      hub,
      enteredAt('N', 'side-target', 'N_Sub14'),
    ];
    const withoutHub = withHub.filter((entry) => entry.origin.kind !== 'hubRoom');
    const placements = { ...none(), Exorcism: at('N', 'side-target') };
    const withHubPolicy = directResourcePolicy(withHub, placements);
    const withoutHubPolicy = directResourcePolicy(withoutHub, placements);
    const disposition = (policy: ReturnType<typeof directResourcePolicy>, id: string) =>
      policy.occurrences.find((entry) => entry.occurrenceId === id)?.pointDispositions.Exorcism;

    // N's Exorcism lookback is 16. The entered Hub moves prior-0 just outside
    // that window while prior-1 remains inside it; removing Hub would suppress
    // both. The target itself is the entered side-room occurrence.
    expect(disposition(withHubPolicy, 'prior-0')).toBe('native');
    expect(disposition(withHubPolicy, 'prior-1')).toBe('suppress');
    expect(disposition(withoutHubPolicy, 'prior-0')).toBe('suppress');
    expect(disposition(withHubPolicy, 'side-target')).toBe('force');
  });

  it('omits a legal resource placement in an unfinished prefix from the replaceable policy', () => {
    const project = createFGenerationProject(undefined, { includeTakeover: false });
    const route = project.route;
    if (route === undefined) throw new Error('expected F route');
    const placement = at('F', fGenerationStartId);
    const incomplete = Object.freeze({
      ...project,
      route: Object.freeze({
        ...route,
        resourcePlacements: Object.freeze({ ...route.resourcePlacements, Pickaxe: placement }),
      }),
    });
    const evaluated = simulateProject(catalog, incomplete);
    expect(evaluated.route?.biomes[0]?.authoring).toBe('incomplete');
    expect(evaluated.route?.resources.occurrences).toEqual([]);
    expect(incomplete.route.resourcePlacements.Pickaxe).toEqual(placement);
  });

  it('counts the N Hub as entered spacing without exposing it as a placement target', () => {
    const project = loadSurfaceNProject();
    const route = project.route;
    if (route === undefined) throw new Error('expected Surface fixture route');
    const authoring = targetsOf(project);
    const openingIndex = authoring.appearances.findIndex(
      (entry) =>
        entry.origin.kind === 'occurrence' && entry.origin.occurrenceId === nOccurrenceIds.opening,
    );
    const hubIndex = authoring.appearances.findIndex((entry) => entry.origin.kind === 'hubRoom');
    const sideRoom = nLocalOccurrenceId('combat05', 'sideDoor2');
    const sideRoomIndex = authoring.appearances.findIndex(
      (entry) => entry.origin.kind === 'occurrence' && entry.origin.occurrenceId === sideRoom,
    );

    expect(authoring.appearances[hubIndex]).toEqual({
      biomeKey: 'N',
      origin: { kind: 'hubRoom', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' },
      gameName: 'N_Hub',
      creationBiomeDepthCache: 1,
    });
    expect('occurrenceId' in authoring.appearances[hubIndex]!).toBe(false);
    expect([openingIndex, hubIndex, sideRoomIndex]).toEqual([0, 2, 4]);
    expect(
      assessResourcePlacement(
        catalog,
        'Surface',
        noForces,
        'Exorcism',
        at('N', sideRoom),
        authoring.appearances,
        {
          ...none(),
          Pickaxe: at('N', nOccurrenceIds.opening),
        },
      ).legal,
    ).toBe(true);

    const enteredOccurrenceIds = new Set(
      authoring.appearances.flatMap((entry) =>
        entry.origin.kind === 'occurrence' ? [entry.origin.occurrenceId] : [],
      ),
    );
    for (const targets of Object.values(authoring.legalTargetsByFamily)) {
      expect(targets.every((target) => enteredOccurrenceIds.has(target.occurrenceId))).toBe(true);
    }
  });

  it('applies the full target-owned cross-family matrix and N three-room window', () => {
    const entered = [
      enteredAt('N', 'n0', 'N_Combat01'),
      enteredAt('N', 'n1', 'N_Combat02'),
      enteredAt('N', 'n2', 'N_Combat03'),
      enteredAt('N', 'n3', 'N_Combat04'),
    ];
    const selected = { ...none(), Fishing: at('N', 'n0') };
    expect(
      assessResourcePlacement(
        catalog,
        'Surface',
        noForces,
        'Pickaxe',
        at('N', 'n3'),
        entered,
        selected,
      ).refusals,
    ).toContainEqual(expect.objectContaining({ reason: 'resourceLookback', scope: 'crossFamily' }));
    expect(
      assessResourcePlacement(catalog, 'Surface', noForces, 'Pickaxe', at('N', 'n3'), entered, {
        ...none(),
        Fishing: at('N', 'n0'),
      }).legal,
    ).toBe(false);
  });

  it('counts Hub returns and restored main rooms between Ephyra points, as RoomHistory does', () => {
    const base = loadSurfaceNResourcesProject();
    const miniBoss = 'surface-n-miniBoss01';
    const combat11 = 'surface-n-combat11';
    const project = (['Shovel', 'Exorcism'] as const).reduce(
      (current, family) =>
        applyProjectCommand(current, catalog, {
          kind: 'ReplaceResourcePlacement',
          route: createRouteAddress('Surface'),
          family,
          value: at('N', family === 'Shovel' ? miniBoss : combat11),
        }),
      base,
    );
    const authoring = targetsOf(project);
    const indexOf = (occurrenceId: string) =>
      authoring.appearances.findIndex(
        (entry) => entry.origin.kind === 'occurrence' && entry.origin.occurrenceId === occurrenceId,
      );
    // Shovel's room, then the Hub, a visit with its side room and the return
    // to its main room, the Hub again, and the Exorcism room: six entries.
    expect(
      authoring.appearances
        .slice(indexOf(miniBoss), indexOf(combat11) + 1)
        .map((entry) => entry.gameName),
    ).toEqual([
      'N_MiniBoss01',
      'N_Hub',
      'N_Combat02',
      'N_Sub01',
      'N_Combat02',
      'N_Hub',
      'N_Combat11',
    ]);
    expect(authoring.assessmentByFamily.Exorcism).toEqual({ legal: true, refusals: [] });
    expect(authoring.assessmentByFamily.Shovel).toEqual({ legal: true, refusals: [] });

    const evaluated = simulateProject(catalog, project);
    expect(evaluated.findings).toEqual([]);
    const disposition = (occurrenceId: string) =>
      evaluated.route?.resources.occurrences.find((entry) => entry.occurrenceId === occurrenceId)
        ?.pointDispositions;
    expect(disposition(miniBoss)?.Shovel).toBe('force');
    expect(disposition(combat11)?.Exorcism).toBe('force');
  });

  it('closes the N three-room window at the third appearance back, a restore included', () => {
    const hub = {
      biomeKey: 'N',
      origin: { kind: 'hubRoom', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' } as const,
      gameName: 'N_Hub',
      creationBiomeDepthCache: 1,
    };
    const main = enteredAt('N', 'main', 'N_Combat02');
    const target = enteredAt('N', 'target', 'N_Combat11');
    const withReturn = [
      enteredAt('N', 'outside', 'N_Combat01'),
      main,
      enteredAt('N', 'side', 'N_Sub01'),
      main,
      hub,
      target,
    ];
    const withoutReturn = [
      enteredAt('N', 'outside', 'N_Combat01'),
      main,
      hub,
      enteredAt('N', 'visit', 'N_Combat05'),
      hub,
      target,
    ];
    const exorcismAt = (appearances: readonly ResourceRoomAppearance[], occurrenceId: string) =>
      assessResourcePlacement(
        catalog,
        'Surface',
        noForces,
        'Exorcism',
        at('N', 'target'),
        appearances,
        {
          ...none(),
          Shovel: at('N', occurrenceId),
        },
      );
    // Inside: CreateRoom reads the Hub, the restored main room and the side room.
    expect(exorcismAt(withReturn, 'side').refusals).toEqual([
      {
        reason: 'resourceLookback',
        family: 'Shovel',
        scope: 'crossFamily',
        order: 'before',
        rooms: 3,
      },
    ]);
    // Outside: four appearances back.
    expect(exorcismAt(withoutReturn, 'main')).toEqual({ legal: true, refusals: [] });
    // The same first entry four back is inside once its restore is two back.
    expect(exorcismAt(withReturn, 'main').legal).toBe(false);
  });

  it('rolls a side room in its restored parent, which sees the earlier side room', () => {
    const parent = enteredAt('N', 'parent', 'N_Combat02');
    const appearances = [
      parent,
      enteredAt('N', 'shovel', 'N_Sub01'),
      parent,
      enteredAt('N', 'target', 'N_Sub02'),
    ];
    // Rolled when the parent's first entry opened its doors, the target could
    // not see the side room; the restore re-rolls it with the side room two back.
    expect(
      assessResourcePlacement(
        catalog,
        'Surface',
        noForces,
        'Exorcism',
        at('N', 'target'),
        appearances,
        {
          ...none(),
          Shovel: at('N', 'shovel'),
        },
      ).refusals,
    ).toEqual([
      {
        reason: 'resourceLookback',
        family: 'Shovel',
        scope: 'crossFamily',
        order: 'before',
        rooms: 3,
      },
    ]);
  });

  it("measures a later spot's window from the target's restore", () => {
    const hub = {
      biomeKey: 'N',
      origin: { kind: 'hubRoom', routeKey: 'Surface', biomeKey: 'N', hubKey: 'hub' } as const,
      gameName: 'N_Hub',
      creationBiomeDepthCache: 1,
    };
    const target = enteredAt('N', 'target', 'N_Combat02');
    const later = enteredAt('N', 'later', 'N_Combat11');
    const shovelAtLater = (appearances: readonly ResourceRoomAppearance[]) =>
      assessResourcePlacement(
        catalog,
        'Surface',
        noForces,
        'Shovel',
        at('N', 'later'),
        appearances,
        {
          ...none(),
          Exorcism: at('N', 'target'),
        },
      );
    // The target's first entry is four back from the later spot; its restore is two back.
    expect(
      shovelAtLater([target, enteredAt('N', 'side', 'N_Sub01'), target, hub, later]).refusals,
    ).toEqual([
      {
        reason: 'resourceLookback',
        family: 'Exorcism',
        scope: 'crossFamily',
        order: 'before',
        rooms: 3,
      },
    ]);
    expect(shovelAtLater([target, hub, enteredAt('N', 'visit', 'N_Combat05'), hub, later])).toEqual(
      { legal: true, refusals: [] },
    );
  });

  it("drops a Story room's own Pickaxe and Shovel spacing while later rooms still count it", () => {
    const entered = [
      enteredAt('F', 'f0', 'F_Combat01'),
      enteredAt('F', 'story', 'F_Story01'),
      enteredAt('F', 'f1', 'F_Combat02'),
      enteredAt('F', 'f2', 'F_Combat03'),
    ];
    const exorcismAtF0 = { ...none(), Exorcism: at('F', 'f0') };
    for (const family of ['Pickaxe', 'Shovel'] as const)
      expect(
        assessResourcePlacement(
          catalog,
          'Underworld',
          noForces,
          family,
          at('F', 'story'),
          entered,
          exorcismAtF0,
        ),
      ).toEqual({ legal: true, refusals: [] });
    // The Story room's Exorcism keeps the base spacing.
    expect(
      assessResourcePlacement(
        catalog,
        'Underworld',
        noForces,
        'Exorcism',
        at('F', 'story'),
        entered,
        {
          ...none(),
          Pickaxe: at('F', 'f0'),
        },
      ).refusals,
    ).toContainEqual(expect.objectContaining({ reason: 'resourceLookback', scope: 'crossFamily' }));

    const exorcismAtStory = { ...none(), Exorcism: at('F', 'story') };
    expect(
      assessResourcePlacement(
        catalog,
        'Underworld',
        noForces,
        'Pickaxe',
        at('F', 'f1'),
        entered,
        exorcismAtStory,
      ).refusals,
    ).toContainEqual(
      expect.objectContaining({ reason: 'resourceLookback', scope: 'crossFamily', rooms: 1 }),
    );

    expect(
      assessResourcePlacement(catalog, 'Underworld', noForces, 'Pickaxe', at('F', 'f2'), entered, {
        ...none(),
        Pickaxe: at('F', 'story'),
      }),
    ).toMatchObject({
      legal: false,
      refusals: expect.arrayContaining([
        expect.objectContaining({ reason: 'resourceLookback', scope: 'sameFamily', rooms: 4 }),
      ]),
    });
  });

  it('uses a Chaos target zero lookback', () => {
    const entered = [enteredAt('F', 'f0', 'F_Combat01'), enteredAt('F', 'c0', 'Chaos_01')];
    expect(
      assessResourcePlacement(catalog, 'Underworld', noForces, 'Shovel', at('F', 'c0'), entered, {
        ...none(),
        Pickaxe: at('F', 'f0'),
      }).legal,
    ).toBe(true);
  });

  it("hides a Chaos room's points from later rooms' lookbacks and biome cap", () => {
    const after = (gameName: string) => [
      enteredAt('F', 'f0', 'F_Combat01'),
      enteredAt('F', 'prior', gameName),
      enteredAt('F', 'f1', 'F_Combat04'),
      enteredAt('F', 'f2', 'F_Combat05'),
      enteredAt('F', 'f3', 'F_Combat06'),
      enteredAt('F', 'f4', 'F_Combat07'),
      enteredAt('F', 'f5', 'F_Combat08'),
    ];
    const assess = (
      gameName: string,
      family: (typeof resourceFamilies)[number],
      target: string,
      prior: (typeof resourceFamilies)[number],
    ) =>
      assessResourcePlacement(
        catalog,
        'Underworld',
        noForces,
        family,
        at('F', target),
        after(gameName),
        {
          ...none(),
          [prior]: at('F', 'prior'),
        },
      );
    // The next room's Exorcism or Pickaxe after a Shovel; a Shovel past its window but in its biome.
    const cases = [
      ['Exorcism', 'f1', 'Shovel'],
      ['Pickaxe', 'f1', 'Shovel'],
      ['Shovel', 'f5', 'Shovel'],
    ] as const;
    for (const [family, target, prior] of cases) {
      expect(assess('Chaos_01', family, target, prior)).toEqual({ legal: true, refusals: [] });
      // The Chaos point's own assessment no longer sees the later point either.
      expect(
        assessResourcePlacement(
          catalog,
          'Underworld',
          noForces,
          prior,
          at('F', 'prior'),
          after('Chaos_01'),
          {
            ...none(),
            [family]: at('F', target),
          },
        ),
      ).toEqual({ legal: true, refusals: [] });
      expect(assess('F_Combat02', family, target, prior).legal).toBe(false);
    }
    expect(assess('F_Combat02', 'Exorcism', 'f1', 'Shovel').refusals).toContainEqual(
      expect.objectContaining({ reason: 'resourceLookback', scope: 'crossFamily', rooms: 1 }),
    );
    expect(assess('F_Combat02', 'Shovel', 'f5', 'Shovel').refusals).toContainEqual(
      expect.objectContaining({ reason: 'capReached', per: 'biome' }),
    );

    // Execution leaves a Chaos room's native point before a forced ordinary one.
    const disposition = (gameName: string) =>
      directResourcePolicy(after(gameName), {
        ...none(),
        Exorcism: at('F', 'f1'),
      }).occurrences.find((entry) => entry.occurrenceId === 'prior')!.pointDispositions.Shovel;
    expect(disposition('Chaos_01')).toBe('native');
    expect(disposition('F_Combat02')).toBe('suppress');
  });

  it('credits a selected resource at room exit before the next room rarity frontier', () => {
    const before = foldTraitHistoryEvents(catalog, [
      {
        kind: 'elementContribution',
        owner: { kind: 'project' },
        acquisitionRole: 'seed-elements',
        acquisitionPoint: 'test',
        sequence: 1,
        contributions: { Fire: 1, Air: 2, Earth: 2, Water: 2 },
      },
      {
        kind: 'traitOffer',
        owner: { kind: 'project' },
        acquisitionRole: 'seed-proper-upbringing',
        acquisitionPoint: 'test',
        sequence: 2,
        giverKey: 'Hera',
        options: [
          { traitKey: 'ElementalRarityUpgradeBoon', rarity: 'Common' },
          { traitKey: 'HeraWeaponBoon', rarity: 'Common' },
          { traitKey: 'HeraSpecialBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    ] satisfies readonly TraitHistoryEvent[]);
    expect(before.properUpbringingActive).toBeUndefined();

    const project = createFGenerationProject();
    const route = project.route!;
    const plan = route.biomes.find((candidate) => candidate.biomeKey === 'F')!;
    const completeness = evaluateBiomeCompleteness(catalog, fGenerationBiome, plan);
    if (completeness.completion !== 'complete') throw new Error('expected complete F fixture');
    const snapshot = materializeBiome(
      catalog,
      fGenerationBiome,
      ordinaryPositionFor(catalog, fGenerationBiome),
      completeness,
      route.loadout,
    );
    const history = composeBiomeHistory(catalog, snapshot, ordinaryPositionFor(catalog, snapshot));
    const host = snapshot.entryRoom;
    if (host === undefined) throw new Error('expected F entry room');
    const hostExitIndex = history.events.findIndex(
      (event) =>
        event.kind === 'roomExited' &&
        event.origin.kind === 'occurrence' &&
        event.origin.occurrenceId === host.occurrenceId,
    );
    if (hostExitIndex < 0) throw new Error('expected entry room exit');
    const throughHostExit = Object.freeze({
      ...history,
      events: Object.freeze(history.events.slice(0, hostExitIndex + 1)),
    });
    const withoutResource = evaluateBiomeRewards(
      catalog,
      snapshot,
      history,
      ordinaryPositionFor(catalog, snapshot),
      route.loadout,
      {
        ...initializeTestRewardBranch(),
        state: Object.freeze({ ...initializeTestRewardBranch().state, traitHistory: before }),
      },
    );
    const withResource = evaluateBiomeRewards(
      catalog,
      snapshot,
      history,
      ordinaryPositionFor(catalog, snapshot),
      route.loadout,
      {
        ...initializeTestRewardBranch(),
        state: Object.freeze({ ...initializeTestRewardBranch().state, traitHistory: before }),
      },
      { ...none(), Pickaxe: at('F', host.occurrenceId) },
    );
    const throughHostWithResource = evaluateBiomeRewards(
      catalog,
      snapshot,
      throughHostExit,
      ordinaryPositionFor(catalog, snapshot),
      route.loadout,
      {
        ...initializeTestRewardBranch(),
        state: Object.freeze({ ...initializeTestRewardBranch().state, traitHistory: before }),
      },
      { ...none(), Pickaxe: at('F', host.occurrenceId) },
    );
    // The host's already-resolved offer is identical. The added exit effect
    // only changes the later, next-room frontier.
    const hostOffers = (simulation: typeof withResource) =>
      simulation.selectedTraitOffers.filter(
        (selected) =>
          selected.address.owner.kind === 'incomingReward' &&
          selected.address.owner.occurrenceId === host.occurrenceId,
      );
    expect(hostOffers(withResource)).toEqual(hostOffers(withoutResource));
    expect(withoutResource.findings.map((finding) => finding.code)).not.toContain(
      'traitOfferGenerationUnavailable',
    );
    const resourceFinding = withResource.findings.find(
      (finding) => finding.code === 'traitOfferGenerationUnavailable',
    );
    if (resourceFinding === undefined) throw new Error('resource offer finding is missing');
    expect(resourceFinding.origin).toMatchObject({
      kind: 'traitOffer',
      acquisitionRole: 'self',
      owner: { kind: 'incomingReward', occurrenceId: 'possibility-b4-e1' },
    });

    // The real selected placement emits at the room-exit boundary. That makes
    // the fourth matching element visible only to the following room's offer.
    const after = throughHostWithResource.frontier?.state.traitHistory;
    if (after === undefined) throw new Error('selected resource did not publish trait history');
    expect(after.events).toContainEqual(
      expect.objectContaining({
        kind: 'elementContribution',
        owner: host.origin,
        acquisitionRole: 'resource:FireEssence',
        acquisitionPoint: 'roomExited',
        contributions: { Fire: 1 },
      }),
    );
    expect(after.properUpbringingActive).toBe(true);
    const nextRoomFacts = boonRarityFactsForOffer(catalog, traitFrontierState(after), {
      resolvedProviderKey: 'Apollo',
    });
    expect(nextRoomFacts).toBeDefined();
    expect(
      assessTraitOption(
        catalog,
        'ApolloManaBoon',
        traitFrontierState(after),
        {
          resolvedProviderKey: 'Apollo',
          boonRarityFacts: nextRoomFacts!,
        },
        'Common',
      ).legal,
    ).toBe(true);
    expect(
      assessTraitOption(
        catalog,
        'ApolloManaBoon',
        traitFrontierState(after),
        {
          resolvedProviderKey: 'Apollo',
          boonRarityFacts: nextRoomFacts!,
        },
        'Rare',
      ).legal,
    ).toBe(true);
  });

  it('retains an invalid selected placement at its exact room and reports it without granting it', () => {
    const project = createFGenerationProject();
    const route = project.route!;
    const plan = route.biomes.find((candidate) => candidate.biomeKey === 'F')!;
    const completeness = evaluateBiomeCompleteness(catalog, fGenerationBiome, plan);
    if (completeness.completion !== 'complete') throw new Error('expected complete F fixture');
    const snapshot = materializeBiome(
      catalog,
      fGenerationBiome,
      ordinaryPositionFor(catalog, fGenerationBiome),
      completeness,
      route.loadout,
    );
    const host = snapshot.entryRoom;
    if (host === undefined) throw new Error('expected F entry room');
    const placement = at('F', host.occurrenceId);
    const invalidProject = {
      ...project,
      route: {
        ...project.route,
        resourcePlacements: { ...none(), Pickaxe: placement, Shovel: placement },
      },
    };
    const evaluated = simulateProject(catalog, invalidProject);
    expect(evaluated.issue).toMatchObject({
      kind: 'invalid',
      owner: createRoomFeatureAddress(host.origin, { kind: 'resource', family: 'Pickaxe' }),
    });
    expect(evaluated.findings).toContainEqual(
      expect.objectContaining({
        code: 'resourcePlacementUnavailable',
        origin: createRoomFeatureAddress(host.origin, { kind: 'resource', family: 'Pickaxe' }),
        evidence: expect.objectContaining({ family: 'Pickaxe' }),
      }),
    );
    const f = evaluated.route?.biomes.find((candidate) => candidate.biomeKey === 'F');
    if (f?.authoring !== 'complete') throw new Error('expected complete F evaluation');
    expect(f.validity).toBe('invalid');
    const underworld = evaluated.route;
    expect(underworld?.status).toBe('invalid');
    expect(underworld?.summary.eligibleForExecutionPlan).toBe(false);
    expect(evaluated.summary.eligibleForExecutionPlan).toBe(false);
    expect(
      reachedFrontier(f?.rewards)
        .flatMap((branch) => branch.state.traitHistory?.events ?? [])
        .filter(
          (event) =>
            event.kind === 'elementContribution' && event.acquisitionRole === 'resource:Shovel',
        ),
    ).toEqual([]);
  });
});

describe('forced Shovel and Pickaxe points', () => {
  const fPreboss = 'golden-f-preboss-shop';
  const fBoss = 'golden-f-preboss-shop:boss';
  type ToolFlags = Readonly<Record<string, readonly ('Shovel' | 'Pickaxe')[]>>;
  const place = (
    placements: Partial<ResourcePlacements>,
    options: { readonly familiarKey?: string; readonly forcedToolPoints?: ToolFlags } = {},
  ) => {
    const base = createCompleteFGProject();
    const withFamiliar =
      options.familiarKey === undefined
        ? base
        : {
            ...base,
            route: {
              ...base.route,
              loadout: { ...base.route.loadout, familiarKey: options.familiarKey },
            },
          };
    const project =
      options.forcedToolPoints === undefined
        ? withFamiliar
        : applyProjectCommand(withFamiliar, catalog, {
            kind: 'ReplacePreviousRuns',
            route: createRouteAddress('Underworld'),
            previousRuns: { forcedToolPoints: options.forcedToolPoints },
          });
    return Object.entries(placements).reduce(
      (current, [family, value]) =>
        applyProjectCommand(current, catalog, {
          kind: 'ReplaceResourcePlacement',
          route: createRouteAddress('Underworld'),
          family: family as keyof ResourcePlacements,
          value: value ?? null,
        }),
      project,
    );
  };
  const flagged = (
    biomeKey: string,
    ...families: ('Shovel' | 'Pickaxe')[]
  ): ResourcePointForces => ({
    familiarKey: null,
    previousRuns: { forcedToolPoints: { [biomeKey]: families } },
  });
  const lookback = (family: 'Shovel' | 'Pickaxe', rooms = 2) => ({
    reason: 'resourceLookback',
    family,
    scope: 'crossFamily',
    order: 'before',
    rooms,
  });

  it('admits a Shovel in F_Boss01 right after a Pickaxe in F_PreBoss01 only with its tool flag on', () => {
    const placements = { Pickaxe: at('F', fPreboss), Shovel: at('F', fBoss) };
    const off = targetsOf(place(placements));
    expect(off.assessmentByFamily.Shovel).toEqual({
      legal: false,
      refusals: [lookback('Pickaxe')],
    });
    const project = place(placements, { forcedToolPoints: { F: ['Shovel'] } });
    const authoring = targetsOf(project);
    expect(authoring.assessmentByFamily.Pickaxe).toEqual({ legal: true, refusals: [] });
    expect(authoring.assessmentByFamily.Shovel).toEqual({ legal: true, refusals: [] });
    const evaluation = simulateProject(catalog, project);
    expect(evaluation.status).toBe('valid');
    expect(evaluation.findings).toEqual([]);
    // Both targets stay forced; the game tallies the forced Shovel for later rooms.
    const dispositions = (occurrenceId: string) =>
      evaluation.route.resources.occurrences.find((row) => row.occurrenceId === occurrenceId)
        ?.pointDispositions;
    expect(dispositions(fPreboss)).toMatchObject({ Pickaxe: 'force' });
    expect(dispositions(fBoss)).toMatchObject({ Shovel: 'force', Pickaxe: 'suppress' });
    expect(
      targetsOf(
        place({ Shovel: at('F', fBoss) }, { forcedToolPoints: { F: ['Shovel'] } }),
      ).refusedTargetsByFamily.Pickaxe.find(
        (target) => target.placement.occurrenceId === 'golden-f-preboss-shop:postboss',
      )?.refusals,
    ).toEqual([lookback('Shovel')]);
  });

  it('names the fewest tool flags that would make a refused host legal', () => {
    const afterPickaxe = targetsOf(place({ Pickaxe: at('F', fPreboss) }));
    expect(afterPickaxe.legalTargetsByFamily.Shovel).not.toContainEqual(at('F', fBoss));
    expect(
      afterPickaxe.refusedTargetsByFamily.Shovel.find(
        ({ placement }) => placement.occurrenceId === fBoss,
      )?.previousRunForces,
    ).toEqual([{ biomeKey: 'F', family: 'Shovel' }]);
    // Beside a placed Shovel in F_Boss01, a Pickaxe there needs both forced points.
    expect(
      targetsOf(place({ Shovel: at('F', fBoss) })).refusedTargetsByFamily.Pickaxe.find(
        ({ placement }) => placement.occurrenceId === fBoss,
      )?.previousRunForces,
    ).toEqual([
      { biomeKey: 'F', family: 'Pickaxe' },
      { biomeKey: 'F', family: 'Shovel' },
    ]);
    // A Pickaxe before a placed Shovel needs the Shovel's flag, not its own room's.
    expect(
      targetsOf(place({ Shovel: at('F', fBoss) })).refusedTargetsByFamily.Pickaxe.find(
        ({ placement }) => placement.occurrenceId === fPreboss,
      )?.previousRunForces,
    ).toEqual([{ biomeKey: 'F', family: 'Shovel' }]);
    // With the flag on, nothing is left to name.
    const on = targetsOf(
      place({ Pickaxe: at('F', fPreboss) }, { forcedToolPoints: { F: ['Shovel'] } }),
    );
    expect(on.legalTargetsByFamily.Shovel).toContainEqual(at('F', fBoss));
  });

  it('admits a Shovel in G_PreBoss01 right after a Pickaxe only with its tool flag on', () => {
    const placements = {
      Pickaxe: at('G', 'golden-g-b7-e1'),
      Shovel: at('G', 'golden-g-preboss-shop'),
    };
    expect(targetsOf(place(placements)).assessmentByFamily.Shovel?.legal).toBe(false);
    expect(
      targetsOf(place(placements, { forcedToolPoints: { G: ['Shovel'] } })).assessmentByFamily
        .Shovel,
    ).toEqual({ legal: true, refusals: [] });
  });

  it('lets both forced families share F_Boss01 with both flags on', () => {
    const placements = { Pickaxe: at('F', fBoss), Shovel: at('F', fBoss) };
    expect(targetsOf(place(placements)).assessmentByFamily.Shovel?.legal).toBe(false);
    const project = place(placements, { forcedToolPoints: { F: ['Shovel', 'Pickaxe'] } });
    expect(targetsOf(project).assessmentByFamily).toMatchObject({
      Pickaxe: { legal: true, refusals: [] },
      Shovel: { legal: true, refusals: [] },
    });
    const evaluation = simulateProject(catalog, project);
    expect(evaluation.status).toBe('valid');
    expect(
      evaluation.route.resources.occurrences.find((row) => row.occurrenceId === fBoss)
        ?.pointDispositions,
    ).toMatchObject({ Shovel: 'force', Pickaxe: 'force' });
  });

  it('refuses to derive a target pair the force waiver does not admit', () => {
    const entries = [enteredAt('F', 'ordinary', 'F_Combat01')];
    expect(() =>
      directResourcePolicy(entries, {
        ...none(),
        Pickaxe: at('F', 'ordinary'),
        Shovel: at('F', 'ordinary'),
      }),
    ).toThrow('selected point conflicts');
    expect(
      deriveResourceExecutionPolicy(
        catalog,
        'Underworld',
        flagged('F', 'Shovel', 'Pickaxe'),
        [enteredAt('F', 'boss', 'F_Boss01')],
        { ...none(), Pickaxe: at('F', 'boss'), Shovel: at('F', 'boss') },
      ).occurrences[0]?.pointDispositions,
    ).toMatchObject({ Pickaxe: 'force', Shovel: 'force' });
  });

  it('still refuses the same pair in an ordinary room', () => {
    const authoring = targetsOf(
      place(
        { Pickaxe: at('F', 'golden-f-b9-e1'), Shovel: at('F', 'golden-f-b10-e1') },
        { forcedToolPoints: { F: ['Shovel', 'Pickaxe'] } },
      ),
    );
    expect(authoring.assessmentByFamily.Shovel).toEqual({
      legal: false,
      refusals: [lookback('Pickaxe')],
    });
  });

  const iEntries = [
    enteredAt('I', 'combat', 'I_Combat01'),
    enteredAt('I', 'preboss', 'I_PreBoss01'),
  ];
  const hEntries = [
    enteredAt('H', 'combat', 'H_Combat01'),
    enteredAt('H', 'preboss', 'H_PreBoss01'),
  ];

  it("decides I_PreBoss01's familiar branch exactly", () => {
    const assess = (familiarKey: string) =>
      assessResourcePlacement(
        catalog,
        'Underworld',
        { familiarKey, previousRuns: {} },
        'Pickaxe',
        at('I', 'preboss'),
        iEntries,
        {
          ...none(),
          Shovel: at('I', 'combat'),
          Pickaxe: at('I', 'preboss'),
        },
      );
    expect(assess('RavenFamiliar')).toEqual({ legal: true, refusals: [] });
    expect(assess('HoundFamiliar')).toEqual({ legal: false, refusals: [lookback('Shovel')] });
  });

  it('refuses a forced target beside a natural target of the other simple family', () => {
    const pair = { ...none(), Shovel: at('I', 'preboss'), Pickaxe: at('I', 'preboss') };
    // Raven forces the Pickaxe; no Hound, so the Shovel is natural.
    for (const [family, other] of [
      ['Pickaxe', 'Shovel'],
      ['Shovel', 'Pickaxe'],
    ] as const)
      expect(
        assessResourcePlacement(
          catalog,
          'Underworld',
          { familiarKey: 'RavenFamiliar', previousRuns: {} },
          family,
          at('I', 'preboss'),
          iEntries,
          pair,
        ),
      ).toEqual({
        legal: false,
        refusals: [{ reason: 'roomCapacity', family: other, capacity: 'simpleComplex' }],
      });
  });

  it('forces a Surface Shovel in N_Boss01 by its flag', () => {
    const entries = [enteredAt('N', 'preboss', 'N_PreBoss01'), enteredAt('N', 'boss', 'N_Boss01')];
    const assess = (forces: ResourcePointForces) =>
      assessResourcePlacement(catalog, 'Surface', forces, 'Shovel', at('N', 'boss'), entries, {
        ...none(),
        Pickaxe: at('N', 'preboss'),
        Shovel: at('N', 'boss'),
      });
    expect(assess({ familiarKey: 'FrogFamiliar', previousRuns: {} }).legal).toBe(false);
    expect(assess({ ...flagged('N', 'Shovel'), familiarKey: 'FrogFamiliar' })).toEqual({
      legal: true,
      refusals: [],
    });
    // Another biome's flag does not reach N.
    expect(assess({ ...flagged('O', 'Shovel'), familiarKey: 'FrogFamiliar' }).legal).toBe(false);
  });

  it('lets the familiar decide H_PreBoss01 before the last-run branch', () => {
    const assess = (forces: ResourcePointForces) =>
      assessResourcePlacement(
        catalog,
        'Underworld',
        forces,
        'Shovel',
        at('H', 'preboss'),
        hEntries,
        {
          ...none(),
          Pickaxe: at('H', 'combat'),
          Shovel: at('H', 'preboss'),
        },
      );
    expect(assess({ familiarKey: 'HoundFamiliar', previousRuns: {} })).toEqual({
      legal: true,
      refusals: [],
    });
    expect(assess({ familiarKey: 'FrogFamiliar', previousRuns: {} }).legal).toBe(false);
    expect(assess({ ...flagged('H', 'Shovel'), familiarKey: 'FrogFamiliar' })).toEqual({
      legal: true,
      refusals: [],
    });
  });
});

describe('mature-profile resource rules', () => {
  /** Each entered occurrence of `biomeKey` in entry order, with its creation depth. */
  const biomeEntries = (authoring: RouteResourceTargets, biomeKey: string) =>
    authoring.appearances.flatMap((appearance) =>
      appearance.biomeKey === biomeKey && appearance.origin.kind === 'occurrence'
        ? [
            {
              occurrenceId: appearance.origin.occurrenceId,
              depth: appearance.creationBiomeDepthCache,
            },
          ]
        : [],
    );

  it('refuses an Exorcism rolled below biome depth 2 and admits the first room past it', () => {
    const authoring = targetsOf(createCompleteFGProject());
    const refused = (occurrenceId: string) =>
      authoring.refusedTargetsByFamily.Exorcism.find(
        (target) => target.placement.occurrenceId === occurrenceId,
      )?.refusals;
    const legal = (occurrenceId: string) =>
      authoring.legalTargetsByFamily.Exorcism.some(
        (target) => target.occurrenceId === occurrenceId,
      );
    // F's Opening runs at depth 0 and leaves at 1, so F's fourth room is the first rolled at 2.
    const f = biomeEntries(authoring, 'F');
    expect(f.slice(0, 4).map(({ depth }) => depth)).toEqual([0, 0, 1, 2]);
    expect(refused(f[2]!.occurrenceId)).toEqual([
      { reason: 'biomeDepth', biomeDepthCache: 1, minimumBiomeDepth: 2 },
    ]);
    expect(legal(f[3]!.occurrenceId)).toBe(true);
    // A later biome's Intro is created and stands at 1: it and its second room are refused.
    const g = biomeEntries(authoring, 'G');
    expect(g.slice(0, 3).map(({ depth }) => depth)).toEqual([1, 1, 2]);
    for (const entry of g.slice(0, 2))
      expect(refused(entry.occurrenceId)).toEqual([
        { reason: 'biomeDepth', biomeDepthCache: 1, minimumBiomeDepth: 2 },
      ]);
    expect(legal(g[2]!.occurrenceId)).toBe(true);
  });

  /** A Pickaxe `gap` rooms before a Shovel, with ordinary rooms between. */
  const pairGap = (biomeKey: string, room: string, gap: number) => {
    const entries = Array.from({ length: gap + 1 }, (_, index) =>
      enteredAt(biomeKey, `room-${index}`, room),
    );
    return assessResourcePlacement(
      catalog,
      'Surface',
      noForces,
      'Shovel',
      at(biomeKey, `room-${gap}`),
      entries,
      { ...none(), Pickaxe: at(biomeKey, 'room-0'), Shovel: at(biomeKey, `room-${gap}`) },
    );
  };
  const pairRefusal = (rooms: number) => ({
    legal: false,
    refusals: [
      {
        reason: 'resourceLookback',
        family: 'Pickaxe',
        scope: 'crossFamily',
        order: 'before',
        rooms,
      },
    ],
  });

  it('keeps the accumulation window between the paired families', () => {
    expect(pairGap('O', 'O_Combat01', 2)).toEqual(pairRefusal(2));
    expect(pairGap('O', 'O_Combat01', 3)).toEqual({ legal: true, refusals: [] });
    expect(pairGap('N', 'N_Combat01', 5)).toEqual(pairRefusal(5));
    expect(pairGap('N', 'N_Combat01', 6)).toEqual({ legal: true, refusals: [] });
    // An unpaired family keeps the base window: an Exorcism two rooms after a Pickaxe.
    const entries = [0, 1, 2].map((index) => enteredAt('O', `room-${index}`, 'O_Combat01'));
    expect(
      assessResourcePlacement(
        catalog,
        'Surface',
        noForces,
        'Exorcism',
        at('O', 'room-2'),
        entries,
        {
          ...none(),
          Pickaxe: at('O', 'room-0'),
          Exorcism: at('O', 'room-2'),
        },
      ),
    ).toEqual({ legal: true, refusals: [] });
  });

  it('lets a forced point waive the accumulation window', () => {
    const entries = [
      enteredAt('I', 'shovel', 'I_Combat01'),
      enteredAt('I', 'between', 'I_Combat01'),
      enteredAt('I', 'preboss', 'I_PreBoss01'),
    ];
    const assess = (familiarKey: string) =>
      assessResourcePlacement(
        catalog,
        'Underworld',
        { familiarKey, previousRuns: {} },
        'Pickaxe',
        at('I', 'preboss'),
        entries,
        {
          ...none(),
          Shovel: at('I', 'shovel'),
          Pickaxe: at('I', 'preboss'),
        },
      );
    expect(assess('RavenFamiliar')).toEqual({ legal: true, refusals: [] });
    expect(assess('HoundFamiliar')).toEqual({
      legal: false,
      refusals: [
        {
          reason: 'resourceLookback',
          family: 'Shovel',
          scope: 'crossFamily',
          order: 'before',
          rooms: 2,
        },
      ],
    });
  });

  it('places no Fishing in Q_Combat14, whose map has no FishingPoint', () => {
    expect(
      assessResourcePlacement(
        catalog,
        'Surface',
        noForces,
        'Fishing',
        at('Q', 'combat14'),
        [enteredAt('Q', 'combat14', 'Q_Combat14')],
        { ...none(), Fishing: at('Q', 'combat14') },
      ),
    ).toEqual({ legal: false, refusals: [{ reason: 'notHost' }] });
  });
});

describe('targets behind a door the route does not take', () => {
  const fBiome = createBiomeAddress('Underworld', 'F');
  const place = (
    project: ProjectDocument,
    family: keyof ResourcePlacements,
    occurrenceId: string | null,
  ) =>
    settleTestEdit(project, {
      kind: 'ReplaceResourcePlacement',
      route: createRouteAddress('Underworld'),
      family,
      value: occurrenceId === null ? null : at('F', occurrenceId),
    });
  const take = (project: ProjectDocument, source: string, value: ExitSelection) =>
    settleTestEdit(project, {
      kind: 'SetExitSelection',
      selection: createExitSelectionAddress(fBiome, {
        kind: 'occurrence',
        occurrenceId: source as never,
      }),
      value,
    });
  const exit = (exitKey: string): ExitSelection => ({ kind: 'normal', exitKey });
  const resourceFindings = (project: ProjectDocument) =>
    simulateProject(catalog, project).findings.filter(
      (finding) => finding.code === 'resourcePlacementUnavailable',
    );
  const feature = (occurrenceId: string, family: 'Pickaxe' | 'Shovel') =>
    createRoomFeatureAddress(createOccurrenceAddress(fBiome, occurrenceId as never), {
      kind: 'resource',
      family,
    });
  const pickaxeOnB3E1 = () => place(createCompleteFGProject(), 'Pickaxe', 'golden-f-b3-e1');

  it('keeps a target whose door the route leaves inactive, and judges it again once retaken', () => {
    const switched = take(pickaxeOnB3E1(), 'golden-f-b2-e1', exit('exit2'));
    expect(simulateProject(catalog, switched).status).toBe('valid');
    expect(switched.route.resourcePlacements.Pickaxe).toEqual(at('F', 'golden-f-b3-e1'));
    const inactive = targetsOf(switched);
    expect(inactive.offRouteFamilies).toEqual(['Pickaxe']);
    expect(inactive.assessmentByFamily.Pickaxe).toBeUndefined();
    // The new path's room takes the family as a move, as if nothing were placed.
    expect(inactive.legalTargetsByFamily.Pickaxe).toContainEqual(at('F', 'golden-f-b3-e2'));

    const retaken = take(switched, 'golden-f-b2-e1', exit('exit1'));
    expect(simulateProject(catalog, retaken).status).toBe('valid');
    const active = targetsOf(retaken);
    expect(active.offRouteFamilies).toEqual([]);
    expect(active.assessmentByFamily.Pickaxe).toEqual({ legal: true, refusals: [] });
  });

  it('keeps a target in a Chaos room the route leaves for the normal door inactive', () => {
    const chaos = createOccurrenceId('golden-f-b2-e1-chaos');
    let project = settleTestEdit(createCompleteFGProject(), {
      kind: 'AddChaos',
      additional: createAdditionalExitAddress(fBiome, goldenFOccurrenceId(2, 1), 'chaos'),
      occurrenceId: chaos,
    });
    project = take(project, 'golden-f-b2-e1', { kind: 'additional', additionalExitKey: 'chaos' });
    project = place(project, 'Fishing', chaos);
    expect(targetsOf(project).assessmentByFamily.Fishing).toEqual({ legal: true, refusals: [] });

    const normal = take(project, 'golden-f-b2-e1', exit('exit1'));
    expect(simulateProject(catalog, normal).status).toBe('valid');
    expect(normal.route.resourcePlacements.Fishing).toEqual(at('F', chaos));
    expect(targetsOf(normal).offRouteFamilies).toEqual(['Fishing']);

    const back = take(normal, 'golden-f-b2-e1', { kind: 'additional', additionalExitKey: 'chaos' });
    const active = targetsOf(back);
    expect(active.offRouteFamilies).toEqual([]);
    expect(active.assessmentByFamily.Fishing).toEqual({ legal: true, refusals: [] });
    expect(resourceFindings(back)).toEqual([]);
  });

  it('lets the new path take a target the inactive one would refuse, and finds the pair once retaken', () => {
    const switched = take(pickaxeOnB3E1(), 'golden-f-b2-e1', exit('exit2'));
    expect(targetsOf(switched).legalTargetsByFamily.Shovel).toContainEqual(
      at('F', 'golden-f-b4-e1'),
    );
    const both = place(switched, 'Shovel', 'golden-f-b4-e1');
    expect(simulateProject(catalog, both).status).toBe('valid');

    const retaken = take(both, 'golden-f-b2-e1', exit('exit1'));
    expect(resourceFindings(retaken)).toEqual([
      {
        code: 'resourcePlacementUnavailable',
        phase: 'roomGeneration',
        origin: feature('golden-f-b4-e1', 'Shovel'),
        evidence: {
          family: 'Shovel',
          refusals: [
            {
              reason: 'resourceLookback',
              family: 'Pickaxe',
              scope: 'crossFamily',
              order: 'before',
              rooms: 2,
            },
          ],
        },
      },
    ]);
    expect(simulateProject(catalog, place(retaken, 'Shovel', null)).status).toBe('valid');
    expect(simulateProject(catalog, place(retaken, 'Pickaxe', null)).status).toBe('valid');
  });

  it('publishes nothing for an inactive target', () => {
    const switched = take(pickaxeOnB3E1(), 'golden-f-b2-e1', exit('exit2'));
    const executionResources = (project: ProjectDocument) =>
      assembleExecutionProduct({ assembly: simulateProjectAssembly(catalog, project), catalog })
        .resources;
    expect(executionResources(switched)).toEqual(
      executionResources(place(switched, 'Pickaxe', null)),
    );
    // Retaken, it forces its point and suppresses the room's other simple one.
    const retaken = executionResources(take(switched, 'golden-f-b2-e1', exit('exit1')));
    expect(retaken.occurrences.find((entry) => entry.occurrenceId === 'golden-f-b3-e1')).toEqual({
      occurrenceId: 'golden-f-b3-e1',
      pointDispositions: {
        Pickaxe: 'force',
        Exorcism: 'native',
        Shovel: 'suppress',
        Fishing: 'native',
      },
    });
  });
});

describe('the later target owns a conflict', () => {
  const pickaxeRoom = 'golden-f-b9-e1';
  const shovelRoom = 'golden-f-b10-e1';
  const place = (placements: Partial<ResourcePlacements>) =>
    Object.entries(placements).reduce(
      (project, [family, value]) =>
        applyProjectCommand(project, catalog, {
          kind: 'ReplaceResourcePlacement',
          route: createRouteAddress('Underworld'),
          family: family as keyof ResourcePlacements,
          value: value ?? null,
        }),
      createCompleteFGProject(),
    );
  const feature = (occurrenceId: string, family: 'Pickaxe' | 'Shovel') =>
    createRoomFeatureAddress(
      createOccurrenceAddress(createBiomeAddress('Underworld', 'F'), occurrenceId as never),
      { kind: 'resource', family },
    );

  it('reports the pair on the later target and keeps the earlier one legal', () => {
    const project = place({ Pickaxe: at('F', pickaxeRoom), Shovel: at('F', shovelRoom) });
    const evaluation = simulateProject(catalog, project);
    const refusal = {
      reason: 'resourceLookback',
      family: 'Pickaxe',
      scope: 'crossFamily',
      order: 'before',
      rooms: 2,
    };
    expect(
      evaluation.findings.filter((finding) => finding.code === 'resourcePlacementUnavailable'),
    ).toEqual([
      {
        code: 'resourcePlacementUnavailable',
        phase: 'roomGeneration',
        origin: feature(shovelRoom, 'Shovel'),
        evidence: { family: 'Shovel', refusals: [refusal] },
      },
    ]);
    expect(evaluation.issue?.owner).toEqual(feature(shovelRoom, 'Shovel'));
    const targets = routeResourceTargets(catalog, project, evaluation);
    expect(targets.assessmentByFamily.Pickaxe).toEqual({ legal: true, refusals: [] });
    expect(targets.assessmentByFamily.Shovel).toEqual({ legal: false, refusals: [refusal] });
    // The earlier target is physical: its element is granted as its room exits.
    const f = evaluation.route.biomes[0];
    if (f === undefined || !('rewards' in f)) throw new Error('F has no rewards');
    expect(
      reachedFrontier(f.rewards)
        .flatMap((branch) => branch.state.traitHistory.events)
        .filter(
          (event) =>
            event.kind === 'elementContribution' && event.acquisitionRole.startsWith('resource:'),
        )
        .map((event) => event.owner),
    ).toEqual([
      createOccurrenceAddress(createBiomeAddress('Underworld', 'F'), pickaxeRoom as never),
    ]);
  });

  it('refuses a target that would break a later legal one, naming that spot', () => {
    const targets = targetsOf(place({ Shovel: at('F', shovelRoom) }));
    expect(targets.assessmentByFamily.Shovel).toEqual({ legal: true, refusals: [] });
    expect(targets.legalTargetsByFamily.Pickaxe).not.toContainEqual(at('F', pickaxeRoom));
    expect(
      targets.refusedTargetsByFamily.Pickaxe.find(
        (target) => target.placement.occurrenceId === pickaxeRoom,
      )?.refusals,
    ).toEqual([
      {
        reason: 'resourceLookback',
        family: 'Shovel',
        scope: 'crossFamily',
        order: 'after',
        rooms: 2,
      },
    ]);
  });

  it('walks no later biome past an illegal earlier-biome target', () => {
    // Later biomes take an earlier biome's targets as standing, which only its halt makes true.
    const project = place({
      Exorcism: at('F', 'golden-f-start'),
      Pickaxe: at('G', 'golden-g-b2-e1'),
    });
    const evaluation = simulateProject(catalog, project);
    expect(evaluation.route.biomes.map((biome) => biome.biomeKey)).toEqual(['F']);
    expect(evaluation.issue?.owner).toEqual(
      createRoomFeatureAddress(
        createOccurrenceAddress(createBiomeAddress('Underworld', 'F'), 'golden-f-start' as never),
        { kind: 'resource', family: 'Exorcism' },
      ),
    );
    expect(evaluation.route.resources.occurrences).toEqual([]);
    const targets = routeResourceTargets(catalog, project, evaluation);
    expect(targets.appearances.every((appearance) => appearance.biomeKey === 'F')).toBe(true);
    expect(targets.assessmentByFamily.Pickaxe).toEqual({
      legal: false,
      refusals: [{ reason: 'notHost' }],
    });
  });

  it('never judges a later biome from an incomplete earlier one', () => {
    // N stops in N_Combat11, whose reward pickup is no longer collected.
    const raw = JSON.parse(encodeProjectDocument(loadSurfaceNOProject())) as {
      route: { biomes: { topology: { occurrences: Record<string, unknown>[] } }[] };
    };
    const combat11 = raw.route.biomes[0]!.topology.occurrences.find(
      (occurrence) => occurrence.occurrenceId === 'surface-n-combat11',
    )!;
    combat11.roomActions = { order: [] };
    const project = (
      [
        ['Exorcism', at('N', 'surface-n-combat11')],
        ['Fishing', at('O', 'surface-o-intro')],
      ] as const
    ).reduce(
      (current, [family, value]) =>
        applyProjectCommand(current, catalog, {
          kind: 'ReplaceResourcePlacement',
          route: createRouteAddress('Surface'),
          family,
          value,
        }),
      decodeProjectDocument(raw, catalog),
    );
    const evaluation = simulateProject(catalog, project);
    expect(evaluation.route.biomes.map((biome) => biome.biomeKey)).toEqual(['N']);
    expect(evaluation.issue?.owner.kind).toBe('roomAction');
    expect(
      evaluation.findings.filter((finding) => finding.code === 'resourcePlacementUnavailable'),
    ).toEqual([]);
    const targets = routeResourceTargets(catalog, project, evaluation);
    expect(targets.assessmentByFamily.Exorcism).toEqual({ legal: true, refusals: [] });
    // O_Intro is not walked, so nothing judges its target yet.
    expect(targets.assessmentByFamily.Fishing).toEqual({
      legal: false,
      refusals: [{ reason: 'notHost' }],
    });
    expect(targets.appearances.every((appearance) => appearance.biomeKey === 'N')).toBe(true);
  });
});

/** Where the walk of a complete N places each resource finding: its history position. */
function resourceFindingPositions(project: ProjectDocument) {
  const route = project.route;
  const plan = route.biomes[0]!;
  const biome = createBiomeAddress(route.routeKey, plan.biomeKey);
  const position = resolveRoutePosition(catalog, route, plan.biomeKey);
  const completeness = evaluateBiomeCompleteness(catalog, biome, plan);
  if (completeness.completion !== 'complete') throw new Error('expected a complete N');
  const snapshot = materializeBiome(catalog, biome, position, completeness, route.loadout);
  const history = composeBiomeHistory(catalog, snapshot, position);
  const targets = judgeBiomeResourceTargets(
    catalog,
    route.routeKey,
    resourcePointForces(route),
    route.resourcePlacements,
    plan.topology,
    history,
  );
  const regions = evaluateBiomeRewardsAssemblyInternal(
    catalog,
    snapshot,
    history,
    position,
    route.loadout,
    undefined,
    targets.effective,
    targets.findings,
  ).findingRegions.filter((entry) => entry.finding.code === 'resourcePlacementUnavailable');
  return { history, regions };
}

describe('Hub and side-room targets no visit enters', () => {
  const route = createRouteAddress('Surface');
  const n = createBiomeAddress('Surface', 'N');
  const place = (occurrenceId: string, family: 'Pickaxe' | 'Shovel' | 'Exorcism' | 'Fishing') =>
    applyProjectCommand(loadSurfaceNProject(), catalog, {
      kind: 'ReplaceResourcePlacement',
      route,
      family,
      value: at('N', occurrenceId),
    });
  const historyOf = (evaluation: ReturnType<typeof simulateProject>) => {
    const biome = evaluation.route.biomes[0];
    if (biome === undefined || !('history' in biome)) throw new Error('N has no history');
    return biome.history;
  };
  const familyOf = (occurrenceId: string) => {
    const gameName = loadSurfaceNProject().route.biomes[0]!.topology!.occurrences.find(
      (occurrence) => occurrence.occurrenceId === occurrenceId,
    )!.gameName;
    return catalog.rooms.byKey[gameName]!.resourcePointSupport.families[0]!;
  };

  it('finds a never-visited board room as the Hub leaves through its completed exit', () => {
    // surface-n-combat01 is on the board; no visit enters it.
    const evaluation = simulateProject(
      catalog,
      place('surface-n-combat01', familyOf('surface-n-combat01')),
    );
    const history = historyOf(evaluation);
    expect(evaluation.issue?.owner).toEqual(
      createRoomFeatureAddress(createOccurrenceAddress(n, 'surface-n-combat01' as never), {
        kind: 'resource',
        family: familyOf('surface-n-combat01'),
      }),
    );
    // Every visit is walked and the completed exit created: the board closes as the Hub departs.
    expect(
      history.events.some(
        (event) =>
          event.kind === 'roomEntered' &&
          event.origin.kind === 'occurrence' &&
          event.origin.occurrenceId === 'surface-n-combat09',
      ),
    ).toBe(true);
    expect(
      history.events.some(
        (event) =>
          event.kind === 'roomCreated' &&
          event.origin.kind === 'occurrence' &&
          event.origin.occurrenceId === nOccurrenceIds.preboss,
      ),
    ).toBe(true);
  });

  it('raises nothing for a board room the plan ends before visiting', () => {
    const placed = place('surface-n-combat01', familyOf('surface-n-combat01'));
    const ended = applyProjectCommand(placed, catalog, {
      kind: 'ReplacePlanEnd',
      route,
      planEnd: { biomeKey: 'N', occurrenceId: 'surface-n-combat05' as never },
    });
    const evaluation = simulateProject(catalog, ended);
    expect(
      evaluation.findings.filter((finding) => finding.code === 'resourcePlacementUnavailable'),
    ).toEqual([]);
  });

  it('judges a later-visited board room at its entry, not at the board', () => {
    const placed = place('surface-n-combat09', familyOf('surface-n-combat09'));
    const history = historyOf(simulateProject(catalog, placed));
    const board = historyOf(simulateProject(catalog, loadSurfaceNProject()));
    const visitStart = board.events.find(
      (event) =>
        event.kind === 'roomPrepared' &&
        event.origin.kind === 'occurrence' &&
        event.origin.occurrenceId === 'surface-n-combat09',
    )!.sequence;
    expect(history.events.filter((event) => event.sequence < visitStart)).toEqual(
      board.events.filter((event) => event.sequence < visitStart),
    );
  });
  it('places the board finding at the Hub departure through its completed exit', () => {
    const { history, regions } = resourceFindingPositions(
      place('surface-n-combat01', familyOf('surface-n-combat01')),
    );
    const completedExit = history.events.findIndex(
      (event) =>
        event.kind === 'roomCreated' &&
        event.origin.kind === 'occurrence' &&
        event.origin.occurrenceId === nOccurrenceIds.preboss,
    );
    const departure = history.events
      .slice(completedExit)
      .find((event) => event.kind === 'roomDeparted' && event.origin.kind === 'hubRoom');
    expect(regions.map((entry) => entry.chronology)).toEqual([
      { kind: 'history', sequence: departure!.sequence, boundary: 'at' },
    ]);
    // The selected cut publishes through the completed exit's generation.
    const published = historyOf(
      simulateProject(catalog, place('surface-n-combat01', familyOf('surface-n-combat01'))),
    );
    expect(published.events.at(-1)).toMatchObject({
      kind: 'targetGenerationCompleted',
      roomOrigin: { occurrenceId: nOccurrenceIds.preboss },
    });
  });

  it("places a side-room finding at its main room's return to the Hub", () => {
    // combat02 opens two side rooms; its visit enters sideDoor1 only.
    const side = 'surface-n-combat02-sideDoor2';
    const { history, regions } = resourceFindingPositions(place(side, familyOf(side)));
    const returned = history.events.find(
      (event) =>
        event.kind === 'roomDeparted' &&
        event.origin.kind === 'occurrence' &&
        event.origin.occurrenceId === 'surface-n-combat02' &&
        event.destination === 'restore',
    );
    expect(regions.map((entry) => entry.chronology)).toEqual([
      { kind: 'history', sequence: returned!.sequence, boundary: 'at' },
    ]);
    // A plan ending at an earlier visit never reaches combat02's return: nothing is found.
    const ended = applyProjectCommand(place(side, familyOf(side)), catalog, {
      kind: 'ReplacePlanEnd',
      route,
      planEnd: { biomeKey: 'N', occurrenceId: 'surface-n-miniBoss01' as never },
    });
    expect(
      simulateProject(catalog, ended).findings.filter(
        (finding) => finding.code === 'resourcePlacementUnavailable',
      ),
    ).toEqual([]);
  });

  it('keeps a side room of a board room no visit enters inactive', () => {
    // combat10 is on the board but never visited, so its side rooms are never reached.
    const side = 'surface-n-combat10-sideDoor1';
    const project = place(side, familyOf(side));
    const evaluation = simulateProject(catalog, project);
    expect(evaluation.status).toBe('valid');
    expect(targetsOf(project).offRouteFamilies).toEqual([familyOf(side)]);
  });

  it('judges an entered host at its entry', () => {
    // An Exorcism in N's Opening is rolled below depth 2.
    const { history, regions } = resourceFindingPositions(
      place(nOccurrenceIds.opening, 'Exorcism'),
    );
    const entered = history.events.find(
      (event) =>
        event.kind === 'roomEntered' &&
        event.origin.kind === 'occurrence' &&
        event.origin.occurrenceId === nOccurrenceIds.opening,
    );
    expect(regions.map((entry) => entry.chronology)).toEqual([
      { kind: 'history', sequence: entered!.sequence, boundary: 'at' },
    ]);
  });
});
