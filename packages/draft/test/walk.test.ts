import { describe, expect, it, vi } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createDefaultRouteLoadout,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createProjectDocument,
  createRoomFeatureAddress,
  createShopOfferAddress,
  createRouteAddress,
  occurrenceTrialPick,
  type AuthoredTraitOfferTraits,
  type ProjectCommand,
  type ProjectDocument,
  type SemanticAddress,
  selectedExitTarget,
} from '@run-planner/engine/authored-project';
import {
  findingsAddedSince,
  routeResourceTargets,
  liveRoomForProjectEvaluationAssembly,
  roomLayoutAuthoringForProjectEvaluationAssembly,
  simulateProjectAssembly,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import type { AuthoringSession } from '@run-planner/engine/authoring';
import { draftProject, type DraftSpec } from '../src';
import { DraftWalk } from '../src/walk';
import { DEFAULT_DRAFT_BUDGET } from '../src/generator';
import { draftReport } from '../src/report';
import { draftNpcHosts, draftNpcWindowOpen } from '../src/npc-windows';
import { startDraftWalk } from './support/draft-walk';
import { draftBasket } from './support/draft-basket';
import { underworld } from './support/generator-specs';
import {
  loadUnderworldFGHICheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadCheckpoint } from '@run-planner/test-fixtures/checkpoints/registry';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';

const { startingReward: _startingReward, ...loadout } = createDefaultRouteLoadout(catalog);
void _startingReward;
const base = createProjectDocument(catalog, {
  projectId: 'w',
  routeKey: 'Underworld',
  configuredBiomeCount: 4,
});
const zeusBasket = ['ZeusWeaponBoon', 'ZeusCastBoon', 'BoltRetaliateBoon', 'FocusLightningBoon'];

function traitOffers(value: unknown): AuthoredTraitOfferTraits[] {
  if (typeof value !== 'object' || value === null) return [];
  if (Array.isArray(value)) return value.flatMap(traitOffers);
  const record = value as Record<string, unknown>;
  if (record.kind === 'traits' && Array.isArray(record.options))
    return [record as unknown as AuthoredTraitOfferTraits];
  return Object.values(record).flatMap(traitOffers);
}

/** The offer the walk's last step authored. */
function authored(before: DraftWalk['project'], after: DraftWalk['project']) {
  const known = new Set(traitOffers(before).map((offer) => JSON.stringify(offer)));
  return traitOffers(after).find((offer) => !known.has(JSON.stringify(offer)));
}

/** Each seed's authoring of the route's first trait offer from a Zeus room, from the same frontier. */
function firstZeusOffers(spec: DraftSpec, seeds: readonly number[]): AuthoredTraitOfferTraits[] {
  const walk = startDraftWalk(base, spec, 1);
  const step = (from: DraftWalk) => {
    const steps = from.steps;
    from.runBiome(0, steps + 1);
    if (from.steps === steps) throw new Error(`walk stopped: ${from.failure}`);
  };
  for (;;) {
    if (walk.assembly.evaluation.issue?.reasons[0]?.code === 'traitOfferMissing') {
      const offers = seeds.map((seed) => {
        const next = startDraftWalk(base, spec, seed, { from: walk.assembly, scheduleSeed: 1 });
        step(next);
        return authored(walk.project, next.project);
      });
      if (offers.every((offer) => offer?.giverKey === 'Zeus'))
        return offers as AuthoredTraitOfferTraits[];
    }
    step(walk);
  }
}

const unselected = (offer: AuthoredTraitOfferTraits) =>
  offer.options
    .filter((_, index) => ['option1', 'option2', 'option3'][index] !== offer.selectedOptionKey)
    .map((option) => option.traitKey);

describe('draft trait offer filler', () => {
  const zeusOnly: DraftSpec = {
    loadout,
    world: { godKeys: ['Zeus'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
    basketByGiver: {},
    rackKeepsakeKeys: [null, null, null],
  };

  it('draws the unselected rows at random', () => {
    const offered = new Set(
      firstZeusOffers(zeusOnly, [1, 2, 3, 4, 5, 6]).flatMap((offer) =>
        offer.options.map((option) => option.traitKey),
      ),
    );
    expect(offered.size).toBeGreaterThan(3);
  });

  it('keeps wanted basket traits out of the rows Denial bans', () => {
    const denial: DraftSpec = {
      ...zeusOnly,
      loadout: {
        ...loadout,
        fearRanks: { ...loadout.fearRanks, BanUnpickedBoonsShrineUpgrade: 1 },
      },
      basketByGiver: draftBasket(zeusBasket),
    };
    for (const offer of firstZeusOffers(denial, [1, 2, 3, 4])) {
      expect(zeusBasket).toContain(
        offer.options[['option1', 'option2', 'option3'].indexOf(offer.selectedOptionKey)]!.traitKey,
      );
      expect(unselected(offer).filter((key) => zeusBasket.includes(key))).toEqual([]);
    }
  });
});

describe('draft rack keepsakes', () => {
  it('equips the rack keepsake with its equip result before the biome succeeds', () => {
    const rack: DraftSpec = {
      loadout,
      world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
      basketByGiver: {},
      rackKeepsakeKeys: ['TempHammerKeepsake', null, null],
    };
    const walk = startDraftWalk(base, rack, 1);
    expect(walk.runBiome(0, 600), walk.failure).toBe(true);
    const occurrence = walk.project.route.biomes[0]!.topology!.occurrences.find(
      (candidate) => candidate.keepsakeRack !== undefined,
    );
    expect(occurrence?.keepsakeRack?.keepsakeKey).toBe('TempHammerKeepsake');
    expect(occurrence?.keepsakeRack?.equipResults?.experimentalHammer).toBeDefined();
    expect(
      walk.assembly.evaluation.findings.filter(
        (finding) => 'biomeKey' in finding.origin && finding.origin.biomeKey === 'F',
      ),
    ).toEqual([]);
  });
});

describe('draft Transcendent Embryo', () => {
  const embryoSpec = (extra: Partial<DraftSpec>): DraftSpec => ({
    loadout,
    world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
    basketByGiver: {},
    rackKeepsakeKeys: [null, null, null],
    ...extra,
  });
  /** The walk's Embryo transformations and Embryo findings after its first biomes. */
  const drafted = (spec: DraftSpec, biomes: readonly number[]) => {
    const walk = startDraftWalk(base, spec, 1);
    for (const biome of biomes)
      expect(walk.runBiome(biome, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
    return {
      outcomes: walk.project.route.biomes.flatMap((plan) =>
        (plan.topology?.occurrences ?? []).flatMap((occurrence) =>
          Object.values(occurrence.transcendentEmbryoOutcomes ?? {}),
        ),
      ),
      findings: walk.assembly.evaluation.findings.filter((finding) =>
        finding.code.startsWith('transcendentEmbryo'),
      ),
    };
  };

  it("authors the starting Embryo's transformations", () => {
    const result = drafted(
      embryoSpec({ loadout: { ...loadout, startingKeepsakeKey: 'RandomBlessingKeepsake' } }),
      [0, 1],
    );
    expect(result.outcomes.length).toBeGreaterThan(0);
    expect(result.findings).toEqual([]);
  });

  // Equipped at Erebus's Postboss, the Embryo's eighth encounter falls in the Fields.
  it("authors a rack Embryo's transformations", () => {
    const result = drafted(
      embryoSpec({ rackKeepsakeKeys: ['RandomBlessingKeepsake', null, null] }),
      [0, 1, 2],
    );
    expect(result.outcomes.length).toBeGreaterThan(0);
    expect(result.findings).toEqual([]);
  });
});

/** Basket traits the walk holds, in the order they were first equipped. */
function acquired(walk: DraftWalk, basket: readonly string[]): string[] {
  const order: string[] = [];
  const snapshots = walk.assembly.evaluation.route.biomes
    .flatMap((biome) => ('rewards' in biome ? biome.rewards.runStateSnapshots : []))
    .sort((a, b) => a.historySequence - b.historySequence);
  for (const snapshot of snapshots)
    for (const key of Object.keys(snapshot.traits.equippedTraits))
      if (basket.includes(key) && !order.includes(key)) order.push(key);
  return order;
}

/** Pool gods in the order the run first picked up their boons. */
function godsInAcquisitionOrder(assembly: ProjectEvaluationAssembly): string[] {
  const snapshots = assembly.evaluation.route.biomes
    .flatMap((biome) => ('rewards' in biome ? biome.rewards.runStateSnapshots : []))
    .sort((a, b) => a.historySequence - b.historySequence);
  const gods: string[] = [];
  for (const snapshot of snapshots)
    for (const source of snapshot.godPool.acquiredSourceKeys) {
      const giverKey = catalog.traitGiverByAcquisitionGameName[source];
      if (giverKey !== undefined && !gods.includes(giverKey)) gods.push(giverKey);
    }
  return gods;
}

describe('draft walk order', () => {
  const world = {
    godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
    storyNpcByBiome: {},
    fieldNpcsByBiome: {},
  };

  it("takes each god's basket traits only in basket order", () => {
    const zeus = ['ZeusManaBoon', 'ZeusSprintBoon', 'ZeusWeaponBoon', 'ZeusCastBoon'];
    const spec: DraftSpec = {
      loadout,
      world,
      basketByGiver: draftBasket([...zeus, 'ApolloSpecialBoon']),
      rackKeepsakeKeys: [null, null, null],
    };
    for (const seed of [1]) {
      const walk = startDraftWalk(base, spec, seed);
      expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
      const held = acquired(walk, zeus);
      expect(held.length).toBeGreaterThan(0);
      expect(held).toEqual(zeus.slice(0, held.length));
    }
  });

  it('meets new gods in pool order, the starting reward bringing pool #1', () => {
    const pool = ['Hestia', 'Aphrodite', 'Zeus', 'Apollo'];
    const spec: DraftSpec = {
      loadout,
      world: { ...world, godKeys: pool },
      basketByGiver: draftBasket(['HestiaSpecialBoon', 'ApolloCastBoon']),
      rackKeepsakeKeys: [null, null, null],
    };
    for (const seed of [1]) {
      const walk = startDraftWalk(base, spec, seed);
      expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
      const met = godsInAcquisitionOrder(walk.assembly);
      expect(met.length).toBeGreaterThan(1);
      expect(met).toEqual(pool.slice(0, met.length));
    }
  });
});

describe('draft exit choice', () => {
  it('takes an offered story door over a miniboss door', () => {
    const spec: DraftSpec = {
      loadout,
      world: {
        godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
        storyNpcByBiome: { F: 'Arachne' },
        fieldNpcsByBiome: {},
      },
      basketByGiver: draftBasket(zeusBasket),
      rackKeepsakeKeys: [null, null, null],
    };
    // A seed whose Arachne door shares its exit with a miniboss carrying a wanted boon.
    const walk = startDraftWalk(base, spec, 13);
    expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
    const topology = walk.project.route.biomes[0]!.topology!;
    const roomOf = (occurrenceId: string) =>
      topology.occurrences.find((o) => o.occurrenceId === occurrenceId)?.gameName;
    const exit = topology.decisions.find(
      (decision) =>
        decision.kind === 'exit' &&
        decision.normal.targets.some((t) => roomOf(t.occurrenceId) === 'F_Story01'),
    );
    if (exit?.kind !== 'exit') throw new Error('no Arachne door');
    expect(
      exit.normal.targets.some(
        (t) => catalog.rooms.byKey[roomOf(t.occurrenceId) ?? '']?.kind === 'Miniboss',
      ),
    ).toBe(true);
    const selected = selectedExitTarget(exit);
    expect(selected && roomOf(selected.occurrenceId)).toBe('F_Story01');
  });
});

describe('draft Tartarus Goal steering', () => {
  it('takes the Preboss door, a Clockwork Goal, over a combat door beside it', () => {
    const underworld = createProjectDocument(catalog, {
      projectId: 'u',
      routeKey: 'Underworld',
      configuredBiomeCount: 4,
    });
    const practice = applyProjectCommand(underworld, catalog, {
      kind: 'ReplacePracticeStart',
      route: createRouteAddress(underworld.route.routeKey),
      startPoint: { biomeKey: 'I', point: 'opening' },
    });
    const spec: DraftSpec = {
      loadout,
      world: {
        godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
        storyNpcByBiome: {},
        fieldNpcsByBiome: {},
      },
      basketByGiver: draftBasket(['ZeusWeaponBoon', 'ApolloCastBoon']),
      rackKeepsakeKeys: [null, null, null],
    };
    // A seed whose Tartarus offers the Preboss beside a combat door and takes the combat.
    const result = draftProject(catalog, practice, spec, 10);
    if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
    const biome = result.project.route.biomes.find((b) => b.biomeKey === 'I')!;
    const roomOf = (occurrenceId: string) =>
      biome.topology!.occurrences.find((o) => o.occurrenceId === occurrenceId)?.gameName;
    const kindOf = (occurrenceId: string) => catalog.rooms.byKey[roomOf(occurrenceId) ?? '']?.kind;
    const decision = biome.topology!.decisions.find(
      (candidate) =>
        candidate.kind === 'exit' &&
        candidate.normal.targets
          .map((target) => kindOf(target.occurrenceId))
          .sort()
          .join() === 'Combat,Preboss',
    );
    if (decision?.kind !== 'exit' || decision.source.kind !== 'occurrence')
      throw new Error('no Preboss beside a combat door');
    // Drop what the run did past the combat door, then reopen the choice.
    const biomeAddress = createBiomeAddress(result.project.route.routeKey, 'I');
    const combat = decision.normal.targets.find(
      (target) => kindOf(target.occurrenceId) === 'Combat',
    )!;
    const trimmed = applyProjectCommand(result.project, catalog, {
      kind: 'RemoveExitDecision',
      decision: createExitDecisionAddress(biomeAddress, {
        kind: 'occurrence',
        occurrenceId: combat.occurrenceId,
      }),
    });
    const open = simulateProjectAssembly(
      catalog,
      applyProjectCommand(trimmed, catalog, {
        kind: 'SetExitSelection',
        selection: createExitSelectionAddress(biomeAddress, decision.source),
        value: { kind: 'unresolved' },
      }),
    );
    const taken = (seed: number) => {
      const walk = startDraftWalk(practice, { ...spec, pursueTartarusGoal: true }, seed, {
        from: open,
      });
      walk.runBiome(practice.route.itineraryBiomeKeys.indexOf('I'), walk.steps + 1);
      const exit = walk.project.route.biomes
        .find((b) => b.biomeKey === 'I')!
        .topology!.decisions.find(
          (candidate) =>
            candidate.kind === 'exit' &&
            candidate.source.kind === 'occurrence' &&
            decision.source.kind === 'occurrence' &&
            candidate.source.occurrenceId === decision.source.occurrenceId,
        );
      const selected = exit?.kind === 'exit' ? selectedExitTarget(exit) : undefined;
      return selected && kindOf(selected.occurrenceId);
    };
    // The Preboss door is a Clockwork Goal, so rushing the Goal takes it on every seed.
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(seeds.map(taken)).toEqual(seeds.map(() => 'Preboss'));
  });
});

describe("the starting keepsake's chosen result", () => {
  const pomSpec = (traitKey: string, extra: Partial<DraftSpec> = {}): DraftSpec => ({
    loadout: {
      ...loadout,
      startingKeepsakeKey: 'HadesAndPersephoneKeepsake',
      keepsakeEquipResults: { jeweledPom: { traitKey } },
    },
    world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
    basketByGiver: {},
    rackKeepsakeKeys: [null, null, null],
    ...extra,
  });
  const drafted = (spec: DraftSpec) => {
    const walk = startDraftWalk(base, spec, 1);
    expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
    return {
      pom: walk.project.route.loadout.keepsakeEquipResults?.jeweledPom?.traitKey,
      target: draftReport(catalog, spec, walk.assembly).targets.find(
        (target) => target.kind === 'startingKeepsakeResult',
      ),
    };
  };

  it("takes the player's own Jeweled Pom trait and reports it met", () => {
    expect(drafted(pomSpec('HadesPreDamageBoon'))).toEqual({
      pom: 'HadesPreDamageBoon',
      target: { kind: 'startingKeepsakeResult', key: 'jeweledPom', met: true },
    });
  });

  it("falls back to an allowed trait when the basket's Hades trait holds the cap, reported unmet", () => {
    const result = drafted(
      pomSpec('HadesPreDamageBoon', {
        world: {
          godKeys: ['Zeus', 'Apollo', 'Hestia'],
          storyNpcByBiome: { I: 'Hades' },
          fieldNpcsByBiome: {},
        },
        basketByGiver: draftBasket(['HadesLifestealBoon']),
      }),
    );
    expect(result.pom).not.toBe('HadesPreDamageBoon');
    expect(result.target).toEqual({
      kind: 'startingKeepsakeResult',
      key: 'jeweledPom',
      met: false,
    });
  });
});

describe('draft Ephyra doors with a small pool', () => {
  const surface = createProjectDocument(catalog, {
    projectId: 'ephyra',
    routeKey: 'Surface',
    configuredBiomeCount: 1,
  });

  it.each([[['Zeus']], [['Zeus', 'Hera']]])(
    'shows outside gods only on Hub doors it never visits, with %j',
    (godKeys) => {
      const spec: DraftSpec = {
        loadout,
        world: { godKeys, storyNpcByBiome: {}, fieldNpcsByBiome: { N: ['Heracles'] } },
        basketByGiver: {},
        rackKeepsakeKeys: [],
      };
      const walk = startDraftWalk(surface, spec, 1);
      expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
      const topology = walk.project.route.biomes[0]!.topology!;
      const hub = topology.decisions.find((decision) => decision.kind === 'hub')!;
      const visited = new Set(
        hub.actions.flatMap((action) => (action.kind === 'roomVisit' ? [action.hubSlotKey] : [])),
      );
      const outsideDoors = hub.openTargets.filter((target) => {
        const occurrence = topology.occurrences.find((o) => o.occurrenceId === target.occurrenceId);
        const reward =
          occurrence !== undefined && 'reward' in occurrence.state ? occurrence.state.reward : null;
        const source =
          reward?.offer.payload?.kind === 'BoonSource' ? reward.offer.payload.source : '';
        const giverKey = catalog.traitGiverByAcquisitionGameName[source];
        return giverKey !== undefined && !godKeys.includes(giverKey);
      });
      expect(outsideDoors.length).toBeGreaterThan(0);
      expect(outsideDoors.filter((door) => visited.has(door.hubSlotKey))).toEqual([]);
      const report = draftReport(catalog, spec, walk.assembly);
      expect(report.extras).toEqual([]);
      expect(godsInAcquisitionOrder(walk.assembly).every((god) => godKeys.includes(god))).toBe(
        true,
      );
      expect(report.targets.filter((target) => target.kind === 'fieldNpc')).toEqual([
        { kind: 'fieldNpc', key: 'Heracles', biomeKey: 'N', met: true },
      ]);
    },
  );
});

describe('a Hub door pick that clashes with a door the walk already filled', () => {
  it('is taken back, leaving the walk as it was before the pick', () => {
    const spec: DraftSpec = {
      loadout,
      world: {
        godKeys: ['Zeus', 'Hera', 'Demeter', 'Ares'],
        storyNpcByBiome: { N: 'Medea', O: 'Circe' },
        fieldNpcsByBiome: { O: ['Icarus'] },
      },
      basketByGiver: draftBasket(
        [
          'HeraCastBoon',
          'DemeterSpecialBoon',
          'ZeusSprintBoon',
          'AresManaBoon',
          'AresWeaponBoon',
          'KeepsakeLevelBoon',
          'RootStrikeBoon',
          'BloodRetentionBoon',
          'FocusAttackDamageTrait',
        ],
        {},
        ['Zeus', 'Hera', 'Demeter', 'Ares'],
      ),
      rackKeepsakeKeys: [null, null, null],
    };
    const base = createProjectDocument(catalog, {
      projectId: 'clash',
      routeKey: 'Surface',
      configuredBiomeCount: 2,
    });
    type Clash = {
      readonly before: ProjectEvaluationAssembly;
      readonly commands: number;
      readonly faults: number;
      readonly key: string;
      readonly authored: boolean;
    };
    const authoredRewards = (w: DraftWalk) =>
      (w as unknown as { readonly authoredRewards: ReadonlySet<string> }).authoredRewards;
    // The walk is known once constructed; its settles before that hold no clash.
    const walked: { walk?: DraftWalk } = {};
    let pending: Clash | undefined;
    const clashes: Clash[] = [];
    const after: { restored: boolean; commands: number; faults: number; authored: boolean }[] = [];
    /** What the walk holds at its next settle after a clashing pick. */
    const settle = (current: ProjectEvaluationAssembly) => {
      const walk = walked.walk;
      if (pending === undefined || walk === undefined) return;
      after.push({
        restored: current === pending.before,
        commands: walk.appliedCommands.length,
        faults: walk.faults.length,
        authored: authoredRewards(walk).has(pending.key),
      });
      pending = undefined;
    };
    const observe = (session: AuthoringSession): AuthoringSession => ({
      ...session,
      apply: (command, admission) => {
        settle(session.current());
        const walk = walked.walk;
        const before = session.current();
        const outcome = session.apply(command, admission);
        if (
          walk !== undefined &&
          outcome.kind === 'applied' &&
          command.kind === 'ReplaceIncomingReward' &&
          findingsAddedSince(before.evaluation.findings, outcome.assembly.evaluation.findings).some(
            ({ origin }) =>
              origin.kind === 'incomingReward' &&
              origin.biomeKey === command.reward.biomeKey &&
              origin.occurrenceId !== command.reward.occurrenceId,
          )
        ) {
          const key = JSON.stringify(command);
          pending = {
            before,
            commands: walk.appliedCommands.length,
            faults: walk.faults.length,
            key,
            authored: authoredRewards(walk).has(key),
          };
          clashes.push(pending);
        }
        return outcome;
      },
    });
    const walk = startDraftWalk(base, spec, 3, { observe });
    walked.walk = walk;
    expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
    settle(walk.assembly);
    expect(clashes.length).toBeGreaterThan(0);
    expect(after).toEqual(
      clashes.map((clash) => ({
        restored: true,
        commands: clash.commands,
        faults: clash.faults,
        authored: clash.authored,
      })),
    );
  });
});

describe('draft Ephyra Hub visit order', () => {
  const surface = createProjectDocument(catalog, {
    projectId: 'ephyra-order',
    routeKey: 'Surface',
    configuredBiomeCount: 1,
  });
  const hubRoom = catalog.rooms.byKey.N_Hub!;
  const layout = catalog.biomeLayouts.byKey.N!.progression;
  if (layout.kind !== 'hub') throw new Error('N has no Hub');
  // Melinoë enters the Hub at its HeroStartPoint, the entry the PreHub's door also sets.
  const entry = hubRoom.mapPoints!.heroStarts.find((point) => point.id === 50065)!;
  const door = (slotKey: string) => {
    const slot = layout.slots.find((candidate) => candidate.slotKey === slotKey)!;
    return hubRoom.mapPoints!.exitDoors.find((point) => point.id === slot.physicalDoorId)!;
  };
  const fountain = hubRoom.mapPoints!.healthFountainPoint!;
  const squared = (from: { x: number; y: number }, to: { x: number; y: number }) =>
    (from.x - to.x) ** 2 + (from.y - to.y) ** 2;

  /** The Hub's stops in order, each a visit's slot key or `fountain`, and where each stands. */
  function hubStops(
    seed: number,
    fieldNpcs: readonly string[],
    observe?: (session: AuthoringSession) => AuthoringSession,
  ) {
    const spec: DraftSpec = {
      loadout,
      world: {
        godKeys: ['Zeus', 'Hera', 'Apollo', 'Demeter'],
        storyNpcByBiome: {},
        fieldNpcsByBiome: { N: fieldNpcs },
      },
      basketByGiver: {},
      rackKeepsakeKeys: [],
    };
    const walk = startDraftWalk(surface, spec, seed, observe === undefined ? {} : { observe });
    expect(walk.runBiome(0, DEFAULT_DRAFT_BUDGET.maxStepsPerBiome), walk.failure).toBe(true);
    const topology = walk.project.route.biomes[0]!.topology!;
    const hub = topology.decisions.find((decision) => decision.kind === 'hub')!;
    const stops = hub.actions.flatMap((action) =>
      action.kind === 'roomVisit'
        ? [action.hubSlotKey]
        : action.kind === 'useFountain'
          ? ['fountain']
          : [],
    );
    const encounterOf = (slotKey: string) => {
      const target = hub.openTargets.find((candidate) => candidate.hubSlotKey === slotKey);
      const occurrence = topology.occurrences.find((o) => o.occurrenceId === target?.occurrenceId);
      return occurrence === undefined ? undefined : JSON.stringify(occurrence.encounters);
    };
    return { walk, stops, encounterOf };
  }
  const at = (stop: string) => (stop === 'fountain' ? fountain : door(stop));
  /** Whether each stop from `start` is the nearest of those left, from the previous stop. */
  const nearestNext = (stops: readonly string[], start: number) =>
    stops.slice(start).every((stop, offset) => {
      const index = start + offset;
      const from = index === 0 ? entry : at(stops[index - 1]!);
      return stops
        .slice(index)
        .every((other) => squared(from, at(stop)) <= squared(from, at(other)));
    });

  it.each([1, 2, 3])(
    'walks the drawn visits and the fountain nearest first, from the entry and each door (seed %i)',
    (seed) => {
      const { stops } = hubStops(seed, []);
      expect(stops.filter((stop) => stop !== 'fountain')).toHaveLength(layout.requiredVisits);
      expect(stops).toContain('fountain');
      expect(nearestNext(stops, 0)).toBe(true);
    },
  );

  it.each([1, 2, 3, 4])(
    'takes a visit hosting an NPC before any other stop while her window is open (seed %i)',
    (seed) => {
      const host = draftNpcHosts(catalog, 'Surface', { N: ['Artemis'] }).get('N')![0]!;
      // Each Hub action the walk appended, with her window and whether she was met before it.
      const appended: { stop: string; open: boolean; met: boolean }[] = [];
      const observe = (session: AuthoringSession): AuthoringSession => ({
        ...session,
        apply: (command, admission) => {
          const before = session.current();
          const outcome = session.apply(command, admission);
          if (outcome.kind === 'applied' && command.kind === 'ReplaceHubActionOrder') {
            const last = command.actions.at(-1);
            const biome = before.evaluation.route.biomes.find((b) => b.biomeKey === 'N');
            appended.push({
              stop:
                last?.kind === 'roomVisit'
                  ? last.hubSlotKey
                  : last?.kind === 'useFountain'
                    ? 'fountain'
                    : '',
              open: draftNpcWindowOpen(before, 'N', host.conditions),
              met:
                biome !== undefined &&
                'history' in biome &&
                biome.history.ledgers.encounterRecords.some(
                  (record) => record.encounterKey === 'ArtemisCombatN',
                ),
            });
          }
          return outcome;
        },
      });
      const { walk, stops, encounterOf } = hubStops(seed, ['Artemis'], observe);
      const met = stops.findIndex((stop) => encounterOf(stop)?.includes('ArtemisCombatN'));
      expect(met).toBeGreaterThanOrEqual(0);
      const topology = walk.project.route.biomes[0]!.topology!;
      const hub = topology.decisions.find((decision) => decision.kind === 'hub')!;
      const hosts = (stop: string) => {
        const target = hub.openTargets.find((t) => t.hubSlotKey === stop);
        const room = topology.occurrences.find((o) => o.occurrenceId === target?.occurrenceId);
        return room !== undefined && host.hostRooms.has(room.gameName);
      };
      const chasing = appended.filter((entry) => entry.open && !entry.met);
      expect(chasing.length).toBeGreaterThan(0);
      // No fountain, miniboss or story room is taken while a drawn host waits on an open window.
      expect(chasing.filter((entry) => !hosts(entry.stop))).toEqual([]);
      expect(nearestNext(stops, met + 1)).toBe(true);
    },
  );

  it('draws the same Hub order from the same seed', () => {
    const first = hubStops(5, ['Artemis']);
    const second = hubStops(5, ['Artemis']);
    expect(second.stops).toEqual(first.stops);
    expect(second.walk.project).toEqual(first.walk.project);
  });
});

describe('draft Fields cage order', () => {
  const dream = createProjectDocument(catalog, {
    projectId: 'fields-order',
    routeKey: 'Dream',
    itineraryBiomeKeys: ['H', 'F', 'N', 'I'],
    configuredBiomeCount: 1,
  });

  it.each([1, 2, 3])(
    'unlocks the cages of each drafted room nearest first from their stored points (seed %i)',
    (seed) => {
      const spec: DraftSpec = {
        loadout,
        world: { godKeys: ['Zeus', 'Hera'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
        basketByGiver: {},
        rackKeepsakeKeys: [null, null, null],
      };
      const result = draftProject(catalog, dream, spec, seed);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      const assembly = simulateProjectAssembly(catalog, result.project);
      const biome = result.project.route.biomes[0]!;
      let rooms = 0;
      for (const occurrence of biome.topology!.occurrences) {
        if (occurrence.state.kind !== 'fieldsCombat') continue;
        const order = occurrence.roomActions.order.flatMap((reference) =>
          reference.kind === 'completeFieldsCage' ? [reference.phaseKey] : [],
        );
        if (order.length < 2) continue;
        rooms += 1;
        const room = catalog.rooms.byKey[occurrence.gameName]!;
        const envelope = catalog.encounterEnvelopes.byKey[room.encounterEnvelopeKey]!;
        const spatial = occurrence.state.spatial;
        // Settlement stored every unlocked cage's point by the time the walk placed it.
        const points = order.map((phaseKey) => {
          const attachment = envelope.slots.find((slot) => slot.key === phaseKey)!.rewardAttachment;
          if (attachment?.kind !== 'localReward') throw new Error(`${phaseKey} has no cage slot`);
          const pointId = spatial.cagePointIdBySlot[attachment.slotKey];
          expect(pointId, `${occurrence.gameName} ${phaseKey}`).not.toBeNull();
          return room.mapPoints!.fieldsCagePoints!.find((point) => point.id === pointId)!;
        });
        const entry = roomLayoutAuthoringForProjectEvaluationAssembly(
          assembly,
          createOccurrenceAddress(
            createBiomeAddress(result.project.route.routeKey, biome.biomeKey),
            occurrence.occurrenceId,
          ),
        )!.settlement.entry;
        if (entry.kind === 'unknown') throw new Error(`${occurrence.gameName} has no entry`);
        let from = room.mapPoints!.heroStarts.find((p) => p.id === entry.point.startPointId)!;
        const squared = (a: typeof from, b: typeof from) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
        points.forEach((point, index) => {
          for (const other of points.slice(index + 1))
            expect(squared(from, point)).toBeLessThanOrEqual(squared(from, other));
          from = point;
        });
      }
      expect(rooms).toBeGreaterThan(0);
    },
  );
});

describe('a Travel Deal refill', () => {
  it("fills a missing refill from the refilled slot's options", () => {
    const project = loadUnderworldWorldShopTravelDealCheckpoint();
    const biome = project.route.biomes[0]!;
    const occurrences = biome.topology!.occurrences.map((occurrence) => {
      if (occurrence.state.kind !== 'shop' || occurrence.state.shop === undefined)
        return occurrence;
      const { travelDealRefill: _refill, ...shop } = occurrence.state.shop;
      void _refill;
      return { ...occurrence, state: { ...occurrence.state, shop } };
    });
    const missing: ProjectDocument = {
      ...project,
      route: {
        ...project.route,
        biomes: [{ ...biome, topology: { ...biome.topology!, occurrences } }],
      },
    };
    const assembly = simulateProjectAssembly(catalog, missing);
    expect(assembly.evaluation.issue?.reasons[0]?.code).toBe('rewardMissing');
    const { startingReward: _start, ...refillLoadout } = missing.route.loadout;
    void _start;
    const spec: DraftSpec = {
      loadout: refillLoadout,
      world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
      basketByGiver: {},
      rackKeepsakeKeys: [null, null, null],
    };
    const walk = startDraftWalk(missing, spec, 1, { from: assembly });
    walk.runBiome(0, walk.steps + 1);
    const shop = walk.project.route.biomes[0]!.topology!.occurrences.find(
      (occurrence) => occurrence.state.kind === 'shop',
    )!.state;
    expect(shop.kind === 'shop' ? shop.shop?.travelDealRefill : undefined).toBeDefined();
  });
});

describe('an item offered only while the hero is missing a Last Stand', () => {
  // The planner does not model held Last Stands: Draft never steers to Death Defiance.
  const spec: DraftSpec = {
    loadout,
    world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
    basketByGiver: {},
    rackKeepsakeKeys: [null, null, null],
  };

  it('never steers a Shop slot to Death Defiance', () => {
    const i = createBiomeAddress('Underworld', 'I');
    const survival = createShopOfferAddress(i, createOccurrenceId('golden-i-preboss'), 'Survival');
    const blank = applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
      kind: 'ClearShopOffer',
      offer: survival,
    });
    const tried: string[] = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const walk = startDraftWalk(blank, spec, seed, {
        from: simulateProjectAssembly(catalog, blank),
      });
      // Refusing every pick makes the walk try each value it would steer to.
      (
        walk as unknown as {
          steerShopOffer: (
            origin: typeof survival,
            apply: (command: ProjectCommand) => boolean,
          ) => unknown;
        }
      ).steerShopOffer(survival, (command) => {
        if (command.kind === 'ReplaceShopOfferOption') tried.push(command.value.optionKey);
        return false;
      });
    }
    expect(tried.length).toBeGreaterThan(0);
    expect(tried).not.toContain('LastStandDrop');
  });

  it('never redraws a Shrine item to Death Defiance', () => {
    const shrine = createOccurrenceAddress(
      createBiomeAddress('Surface', 'N'),
      createOccurrenceId('surface-n-preboss:postboss'),
    );
    const project = loadCheckpoint('surface-shrine-travel-deal');
    const walk = startDraftWalk(project, spec, 1, {
      from: simulateProjectAssembly(catalog, project),
    });
    const tried: string[] = [];
    const apply = vi.spyOn(walk, 'apply').mockImplementation((command) => {
      if (command.kind === 'ReplaceHermesShrineOffer') tried.push(command.value.rewardType);
      return false;
    });
    try {
      (
        walk as unknown as {
          hermesShrineOffer: (
            feature: Extract<SemanticAddress, { kind: 'roomFeature' }>,
          ) => boolean;
        }
      ).hermesShrineOffer(
        createRoomFeatureAddress(shrine, {
          kind: 'hermesShrineOffer',
          generationKey: 'initial:first',
        }),
      );
    } finally {
      apply.mockRestore();
    }
    expect(tried.length).toBeGreaterThan(0);
    expect(tried).not.toContain('LastStandDrop');
  });
});

describe('draft room observations', () => {
  it('never observes a challenge switch, a random room object it cannot steer', () => {
    const spec: DraftSpec = {
      loadout,
      world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
      basketByGiver: {},
      rackKeepsakeKeys: [null, null, null],
    };
    const walk = startDraftWalk(base, spec, 2);
    expect(walk.runBiome(0, 600), walk.failure).toBe(true);
    expect(
      walk.project.route.biomes
        .flatMap((plan) => plan.topology?.occurrences ?? [])
        .filter((occurrence) => occurrence.challengeSwitch !== undefined),
    ).toEqual([]);
  });

  it('never observes a locked door, so Oceanus leaves through open doors with no fight', () => {
    const spec: DraftSpec = {
      loadout,
      world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
      basketByGiver: {},
      rackKeepsakeKeys: [null, null, null],
    };
    const walk = startDraftWalk(base, spec, 2);
    expect(walk.runBiome(0, 600), walk.failure).toBe(true);
    expect(walk.runBiome(1, walk.steps + 600), walk.failure).toBe(true);
    const oceanus = walk.project.route.biomes[1]!.topology!.occurrences;
    expect(oceanus.some((occurrence) => occurrence.gameName.startsWith('G_Combat'))).toBe(true);
    expect(
      oceanus.filter(
        (occurrence) =>
          occurrence.lockedExits !== undefined ||
          occurrence.roomActions.order.some((reference) => reference.kind === 'unlockExit'),
      ),
    ).toEqual([]);
  });
});

describe('draft essence rolls', () => {
  const spec: DraftSpec = {
    loadout,
    world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
    basketByGiver: {},
    rackKeepsakeKeys: [null, null, null],
    resourceRoomChance: 0,
  };
  /** The rooms each essence roll is for, by game name, while `run` runs. */
  function rolledRooms(run: () => void): string[] {
    const rolled: string[] = [];
    const roll = vi
      .spyOn(
        DraftWalk.prototype as unknown as {
          rollEssence: (biomeKey: string, occurrenceId: string, gameName: string) => void;
        },
        'rollEssence',
      )
      .mockImplementation((_biomeKey, _occurrenceId, gameName) => {
        rolled.push(gameName);
      });
    try {
      run();
    } finally {
      roll.mockRestore();
    }
    return rolled;
  }
  function enteredRooms(walk: DraftWalk, biomeKeys: readonly string[]): string[] {
    return walk.assembly.evaluation.route.biomes
      .filter((biome) => biomeKeys.includes(biome.biomeKey))
      .flatMap((biome) =>
        'history' in biome
          ? biome.history.ledgers.roomAppearances.flatMap((appearance) =>
              appearance.origin.kind === 'occurrence' &&
              appearance.origin.biomeKey === biome.biomeKey
                ? [appearance.gameName]
                : [],
            )
          : [],
      );
  }

  it('rolls every room entered since the previous step, in entry order', () => {
    const earlier = startDraftWalk(base, spec, 2);
    earlier.runBiome(0, 12);
    const crossed = enteredRooms(earlier, ['F']);
    expect(crossed.length).toBeGreaterThan(1);
    const walk = startDraftWalk(base, spec, 2, { from: earlier.assembly });
    expect(rolledRooms(() => walk.runBiome(0, 1))).toEqual(crossed);
  });

  it('rolls each room once, through the Postboss each biome closes on', () => {
    const walk = startDraftWalk(base, spec, 2);
    const rolled = rolledRooms(() => {
      expect(walk.runBiome(0, 600), walk.failure).toBe(true);
      expect(walk.runBiome(1, walk.steps + 600), walk.failure).toBe(true);
    });
    const entered = enteredRooms(walk, ['F', 'G']);
    expect(entered).toContain('G_PostBoss01');
    expect(rolled).toEqual(entered);
  });
});

describe('draft trait drops', () => {
  it("picks up Buried Treasure's and Quick Buck's drops right after the boon that grants them", () => {
    const spec: DraftSpec = {
      loadout,
      world: {
        godKeys: ['Poseidon', 'Zeus', 'Apollo', 'Hestia'],
        storyNpcByBiome: {},
        fieldNpcsByBiome: {},
      },
      basketByGiver: draftBasket(['RoomRewardBonusBoon', 'MoneyMultiplierBoon']),
      rackKeepsakeKeys: [null, null, null],
      resourceRoomChance: 0,
    };
    const walk = startDraftWalk(base, spec, 5);
    expect(walk.runBiome(0, 600), walk.failure).toBe(true);
    const occurrences = walk.project.route.biomes[0]!.topology!.occurrences;
    const pickedUp = occurrences.flatMap((occurrence) => {
      const order = occurrence.roomActions.order;
      return order.some((reference) => reference.kind === 'interactAcquisitionEntry')
        ? [
            [
              occurrence.gameName,
              ...order.map((reference) =>
                reference.kind === 'interactAcquisitionEntry' ? reference.entryKey : reference.kind,
              ),
            ],
          ]
        : [];
    });
    // Each boon is the room's reward; its drops follow it in spawn order.
    expect(pickedUp).toEqual([
      [
        'F_Combat11',
        'interactIncomingReward',
        'smallGold',
        'tinyGold1',
        'tinyGold2',
        'minorHeal1',
        'minorHeal2',
        'bones',
      ],
      ['F_Combat15', 'interactIncomingReward', 'quickBuckGold'],
    ]);
    const biome = createBiomeAddress('Underworld', 'F');
    const leftBehind = occurrences.flatMap(
      (occurrence) =>
        liveRoomForProjectEvaluationAssembly(
          catalog,
          walk.assembly,
          createOccurrenceAddress(biome, occurrence.occurrenceId),
        )?.leftBehind ?? [],
    );
    expect(
      leftBehind.filter(
        (pickup) => pickup.source.kind === 'generated' && pickup.source.family.kind === 'trait',
      ),
    ).toEqual([]);
  });
});

describe('a Trial of the Gods', () => {
  it('takes the god whose basket trait is queued, though the pair names it second', () => {
    const spec: DraftSpec = {
      ...underworld.spec,
      basketByGiver: draftBasket(['ZeusWeaponBoon', 'ZeusSpecialBoon', 'ZeusCastBoon']),
    };
    const walk = startDraftWalk(underworld.base, spec, 4);
    expect(walk.runBiome(0, 600), walk.failure).toBe(true);
    const topology = walk.project.route.biomes[0]!.topology!;
    const trial = topology.occurrences.find(
      (occurrence) =>
        'reward' in occurrence.state && occurrence.state.reward?.offer.rewardType === 'Devotion',
    )!;
    const reward = 'reward' in trial.state ? trial.state.reward! : undefined;
    expect(reward?.offer.payload).toEqual({
      kind: 'DevotionPair',
      gods: ['ApolloUpgrade', 'ZeusUpgrade'],
    });
    expect(
      occurrenceTrialPick(catalog, createBiomeAddress('Underworld', 'F'), topology, trial)?.chosen,
    ).toEqual({ acquisitionRole: 'lootB', god: 'ZeusUpgrade' });
    // The taken god's screen is authored; the destroyed loot's stays unopened.
    const givers = Object.fromEntries(
      Object.entries(reward!.traitOffersByAcquisitionRole).map(([role, offer]) => [
        role,
        offer?.giverKey ?? null,
      ]),
    );
    expect(givers).toEqual({ lootA: null, lootB: 'Zeus', remainingGod: 'Apollo' });
  });
});

describe('a walk returned to an earlier point', () => {
  /** The walk's own return, as a pending purchase that falls short makes it. */
  type Returnable = { mark(): unknown; returnTo(mark: unknown): void };
  type Memory = {
    readonly essenceRooms: ReadonlyMap<number, number>;
    readonly steeredShops: ReadonlySet<string>;
    readonly authoredRewards: ReadonlySet<string>;
    readonly hooked: ReadonlySet<string>;
  };
  const memory = (walk: DraftWalk) => {
    const state = walk as unknown as Memory;
    return {
      steps: walk.steps,
      essenceRooms: [...state.essenceRooms],
      steeredShops: [...state.steeredShops].sort(),
      authoredRewards: [...state.authoredRewards].sort(),
      hooked: [...state.hooked].sort(),
    };
  };

  it('forgets the steps it took back, so later rooms still roll essence and author rewards', () => {
    const spec: DraftSpec = {
      loadout,
      world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
      basketByGiver: draftBasket(['ZeusWeaponBoon']),
      rackKeepsakeKeys: [null, null, null],
      resourceRoomChance: 100,
    };
    const walk = startDraftWalk(base, spec, 1);
    const rooms = () => walk.project.route.biomes[0]?.topology?.occurrences.length ?? 0;
    while (rooms() < 2) walk.runBiome(0, walk.steps + 1);
    const returnable = walk as unknown as Returnable;
    const mark = returnable.mark();
    const marked = { project: walk.project, memory: memory(walk) };
    while (rooms() < 5) walk.runBiome(0, walk.steps + 1);
    expect(memory(walk)).not.toEqual(marked.memory);
    returnable.returnTo(mark);
    expect(walk.project).toBe(marked.project);
    expect(memory(walk)).toEqual(marked.memory);
    const before = new Set(
      walk.project.route.biomes[0]!.topology!.occurrences.map((room) => room.occurrenceId),
    );
    // The biome completes, its rewards authored past the return.
    expect(walk.runBiome(0, walk.steps + 600), walk.failure).toBe(true);
    // Rooms entered after the return still roll their resource points.
    const placed = Object.values(walk.project.route.resourcePlacements).flatMap((placement) =>
      placement === null ? [] : [placement.occurrenceId],
    );
    expect(placed.some((occurrenceId) => !before.has(occurrenceId))).toBe(true);
  });
});

describe('filler take-back', () => {
  it("never takes back filler from a Shop the plan held before the draft, only the draft's own", () => {
    const project = loadUnderworldWorldShopTravelDealCheckpoint();
    const { startingReward: _start, ...checkpointLoadout } = project.route.loadout;
    void _start;
    const spec: DraftSpec = {
      loadout: checkpointLoadout,
      world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
      basketByGiver: {},
      rackKeepsakeKeys: [null, null, null],
    };
    const assembly = simulateProjectAssembly(catalog, project);
    const shop = 'golden-f-preboss-shop';
    const except = createShopOfferAddress(
      createBiomeAddress('Underworld', 'F'),
      shop as never,
      'Boon',
    );
    const takeBack = (walk: DraftWalk) =>
      (
        walk as unknown as {
          fillerPurchases(except: SemanticAddress): readonly SemanticAddress[];
        }
      ).fillerPurchases(except);
    // The checkpoint's Shop bought Max Health before any draft walked it.
    expect(takeBack(startDraftWalk(project, spec, 1, { from: assembly }))).toEqual([]);
    expect(
      takeBack(
        startDraftWalk(project, spec, 1, { from: assembly, draftedBefore: new Set([`F/${shop}`]) }),
      ),
    ).toEqual([
      createShopOfferAddress(createBiomeAddress('Underworld', 'F'), shop as never, 'MajorNonBoon'),
    ]);
  });
});

describe('essence targets', () => {
  const createProjectWithPickaxe = () =>
    applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceResourcePlacement',
      route: createRouteAddress('Underworld'),
      family: 'Pickaxe',
      value: { biomeKey: 'F', occurrenceId: createOccurrenceId('golden-f-preboss-shop') },
    });

  it('places a boss-area target only with its previous-run tool flag on', () => {
    const placed = createProjectWithPickaxe();
    const boss = createOccurrenceId('golden-f-preboss-shop:boss');
    const shovelAtBoss = (project: typeof placed) => {
      const { startingReward: _start, ...projectLoadout } = project.route.loadout;
      void _start;
      const spec: DraftSpec = {
        loadout: projectLoadout,
        world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
        basketByGiver: {},
        rackKeepsakeKeys: [null, null, null],
        resourceRoomChance: 100,
      };
      const walk = startDraftWalk(project, spec, 1, {
        from: simulateProjectAssembly(catalog, project),
      });
      (
        walk as unknown as {
          rollEssence: (biomeKey: string, occurrenceId: string, gameName: string) => void;
        }
      ).rollEssence('F', boss, 'F_Boss01');
      return walk.project.route.resourcePlacements.Shovel;
    };
    // Off, the Pickaxe's spacing refuses the Shovel, and the engine names the flag that lifts it.
    const assembly = simulateProjectAssembly(catalog, placed);
    expect(
      routeResourceTargets(catalog, placed, assembly.evaluation).refusedTargetsByFamily.Shovel.find(
        ({ placement }) => placement.occurrenceId === boss,
      )?.previousRunForces,
    ).toEqual([{ biomeKey: 'F', family: 'Shovel' }]);
    expect(shovelAtBoss(placed)).toBeNull();
    const flagged = applyProjectCommand(placed, catalog, {
      kind: 'ReplacePreviousRuns',
      route: createRouteAddress('Underworld'),
      previousRuns: { forcedToolPoints: { F: ['Shovel', 'Pickaxe'] } },
    });
    expect(shovelAtBoss(flagged)).toEqual({ biomeKey: 'F', occurrenceId: boss });
  });

  it('steers to a familiar-forced target and skips the same room without its flag', () => {
    const preboss = createOccurrenceId('golden-h-preboss-shop');
    const shovelAfterPickaxe = (familiarKey: string) => {
      const checkpoint = loadUnderworldFGHICheckpoint();
      const project = applyProjectCommand(
        {
          ...checkpoint,
          route: { ...checkpoint.route, loadout: { ...checkpoint.route.loadout, familiarKey } },
        },
        catalog,
        {
          kind: 'ReplaceResourcePlacement',
          route: createRouteAddress('Underworld'),
          family: 'Pickaxe',
          value: { biomeKey: 'H', occurrenceId: createOccurrenceId('golden-h-combat05') },
        },
      );
      const { startingReward: _start, ...projectLoadout } = project.route.loadout;
      void _start;
      const spec: DraftSpec = {
        loadout: projectLoadout,
        world: { godKeys: ['Zeus', 'Apollo', 'Hestia'], storyNpcByBiome: {}, fieldNpcsByBiome: {} },
        basketByGiver: {},
        rackKeepsakeKeys: [null, null, null],
        resourceRoomChance: 100,
      };
      const walk = startDraftWalk(project, spec, 1, {
        from: simulateProjectAssembly(catalog, project),
      });
      (
        walk as unknown as {
          rollEssence: (biomeKey: string, occurrenceId: string, gameName: string) => void;
        }
      ).rollEssence('H', preboss, 'H_PreBoss01');
      return walk.project.route.resourcePlacements.Shovel;
    };
    // Hound forces the Shovel in H_PreBoss01 with no flag.
    expect(shovelAfterPickaxe('HoundFamiliar')).toEqual({ biomeKey: 'H', occurrenceId: preboss });
    expect(shovelAfterPickaxe('FrogFamiliar')).toBeNull();
  });
});
