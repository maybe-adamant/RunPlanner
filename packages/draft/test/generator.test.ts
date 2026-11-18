import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { applyProjectCommand, createProjectDocument } from '@run-planner/engine/authored-project';
import { draftProject, type DraftSpec } from '../src';
import {
  simulateProjectAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  reachedEncounterPhasesForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { latestRunState } from '../src/report';
import { draftBasket } from './support/draft-basket';
import { loadout, underworld, surface, dream } from './support/generator-specs';

describe('draftProject', () => {
  it('drafts a zero-finding Surface route that meets its story, field and rack targets', () => {
    const { base, spec } = surface;
    const result = draftProject(catalog, base, spec, 1);
    if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
    expect(result.report.targets.length).toBeGreaterThan(0);
    for (const target of result.report.targets)
      if (
        target.kind === 'storyNpc' ||
        target.kind === 'fieldNpc' ||
        target.kind === 'rackKeepsake'
      )
        expect(target).toMatchObject({ met: true });
    expect(result.report.extras).toEqual([]);
    // Every reached encounter decision is drafted; Aetos appears at most once in Olympus.
    const assembly = simulateProjectAssembly(catalog, result.project);
    const phases = reachedEncounterPhasesForProjectEvaluationAssembly(assembly);
    expect(phases.length).toBeGreaterThan(0);
    for (const phase of phases) {
      const status = encounterPhaseSequenceStatusForProjectEvaluationAssembly(assembly, phase);
      const definitionKey = status?.kind === 'active' ? status.encounterDefinitionKey : undefined;
      const decided = result.project.route.biomes
        .find((biome) => biome.biomeKey === phase.biomeKey)!
        .topology!.occurrences.find(
          (occurrence) => occurrence.occurrenceId === phase.owner.occurrenceId,
        )!.encounters.customizationByPhase?.[phase.phaseKey];
      for (const decision of catalog.encounterDefinitions.byKey[definitionKey ?? '']
        ?.customization ?? [])
        expect(
          decided?.[decision.key],
          `${phase.owner.occurrenceId}.${phase.phaseKey}`,
        ).toBeDefined();
    }
    const olympus = result.project.route.biomes.find((biome) => biome.biomeKey === 'P');
    expect(
      (olympus?.topology?.occurrences ?? []).flatMap((occurrence) =>
        Object.keys(occurrence.encounters.aetosWaveByPhase ?? {}),
      ).length,
    ).toBeLessThanOrEqual(1);
    expect(result.command.loadout).toMatchObject({
      weaponKey: spec.loadout.weaponKey,
      startingKeepsakeKey: spec.loadout.startingKeepsakeKey,
    });
  });

  describe('a planned prefix', () => {
    const duo = 'ApolloSecondStageCastBoon';
    const prefixSpec: DraftSpec = {
      loadout,
      world: {
        godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
        storyNpcByBiome: { F: 'Arachne', G: 'Narcissus', H: 'Echo' },
        fieldNpcsByBiome: {},
      },
      basketByGiver: draftBasket(['ApolloCastBoon', 'ApolloExCastBoon', 'ZeusWeaponBoon', duo], {
        [duo]: 'Zeus',
      }),
      rackKeepsakeKeys: ['DoorHealReserveKeepsake', 'BossPreDamageKeepsake', null],
    };
    const fg = createProjectDocument(catalog, {
      projectId: 'p',
      routeKey: 'Underworld',
      configuredBiomeCount: 2,
    });

    it('drafts and reports only the planned biomes, with the rack in each one', () => {
      const result = draftProject(catalog, fg, prefixSpec, 1);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      expect(result.command.biomes.map((biome) => biome.biomeKey)).toEqual(['F', 'G']);
      const drafted = applyProjectCommand(fg, catalog, result.command);
      expect(drafted.route.biomes.map((biome) => biome.biomeKey)).toEqual(['F', 'G']);
      expect(simulateProjectAssembly(catalog, drafted).evaluation.findings).toEqual([]);
      // Echo in H lies past the plan; the rack after G is in G's Postboss.
      expect(result.report.targets.filter((target) => target.kind !== 'basketTrait')).toEqual([
        { kind: 'storyNpc', key: 'Arachne', biomeKey: 'F', met: true },
        { kind: 'storyNpc', key: 'Narcissus', biomeKey: 'G', met: true },
        { kind: 'rackKeepsake', key: 'DoorHealReserveKeepsake', biomeKey: 'F', met: true },
        { kind: 'rackKeepsake', key: 'BossPreDamageKeepsake', biomeKey: 'G', met: true },
      ]);
    });
  });

  it.each([
    ['Underworld', 1, underworld],
    ['Underworld', 2, underworld],
    ['Surface', 1, surface],
    ['Dream', 1, dream],
  ] as const)(
    "installs the %s draft's own route, resource points included, seed %i",
    (_route, seed, { base, spec }) => {
      const result = draftProject(catalog, base, spec, seed);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      const applied = applyProjectCommand(base, catalog, result.command);
      expect(applied.route.resourcePlacements).toEqual(result.project.route.resourcePlacements);
      expect(applied.route.biomes).toEqual(result.project.route.biomes);
      expect(applied.route.loadout).toEqual(result.project.route.loadout);
      const evaluation = simulateProjectAssembly(catalog, applied).evaluation;
      expect(evaluation.status).toBe('valid');
      expect(evaluation.findings).toEqual([]);
    },
  );

  it('places resource points the drafted route keeps', () => {
    const result = draftProject(catalog, underworld.base, underworld.spec, 1);
    if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
    expect(
      Object.values(
        applyProjectCommand(underworld.base, catalog, result.command).route.resourcePlacements,
      ).some((placement) => placement !== null),
    ).toBe(true);
  });

  it('drafts Fresh File from its null loadout, with Apollo met', () => {
    const base = createProjectDocument(catalog, {
      projectId: 'f',
      routeKey: 'FreshFile',
      configuredBiomeCount: 2,
    });
    const { startingReward: _reward, ...freshLoadout } = base.route.loadout;
    void _reward;
    const spec: DraftSpec = {
      loadout: freshLoadout,
      world: {
        godKeys: ['Apollo', 'Poseidon', 'Hestia', 'Demeter'],
        storyNpcByBiome: {},
        fieldNpcsByBiome: {},
      },
      basketByGiver: draftBasket(['ApolloWeaponBoon', 'PoseidonCastBoon', 'HestiaSprintBoon']),
      rackKeepsakeKeys: [],
    };
    const result = draftProject(catalog, base, spec, 1);
    if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
    const assembly = simulateProjectAssembly(catalog, result.project);
    expect(latestRunState(assembly)?.godPool.acquiredSourceKeys).toContain('ApolloUpgrade');
  });
});
