import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { applyProjectCommand, createRouteAddress } from '@run-planner/engine/authored-project';
import { draftProject, type DraftSpec } from '../src';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { DRAFT_CORPUS_SPEC_COUNT, draftCorpusEntry } from './draft-corpus/corpus';
import { draftBasket } from './support/draft-basket';
import { loadout, underworld, planned } from './support/generator-specs';

describe('draftProject', () => {
  it('takes the retries per biome after each first success', () => {
    const entry = draftCorpusEntry(
      Array.from({ length: DRAFT_CORPUS_SPEC_COUNT }, (_, index) => index).find(
        (index) => draftCorpusEntry(index).name === 'U3 heavy Hermes Artemis trait',
      )!,
    );
    const attempts = (retriesPerBiome: number) => {
      const result = draftProject(catalog, entry.base, { ...entry.spec, retriesPerBiome }, 3);
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      return result.attempts;
    };
    // A seed whose first successes miss local targets: each retry is a further attempt.
    expect(attempts(1)).toBeGreaterThan(attempts(0));
  });

  it('rolls resource rooms at the spec chance, none at 0', () => {
    const spec: DraftSpec = {
      loadout,
      world: {
        godKeys: ['Zeus', 'Apollo', 'Aphrodite', 'Hestia'],
        storyNpcByBiome: {},
        fieldNpcsByBiome: {},
      },
      basketByGiver: draftBasket(['ZeusWeaponBoon']),
      rackKeepsakeKeys: [null, null, null],
    };
    const placed = (resourceRoomChance: number) => {
      const result = draftProject(
        catalog,
        planned('Underworld', 2),
        { ...spec, resourceRoomChance },
        1,
      );
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      return Object.values(result.project.route.resourcePlacements).filter((p) => p !== null)
        .length;
    };
    expect(placed(0)).toBe(0);
    expect(placed(50)).toBeGreaterThan(0);
  });

  it('takes the Clockwork Goal doors in Tartarus from a kept Practice start', () => {
    const spec: DraftSpec = {
      ...underworld.spec,
      world: { ...underworld.spec.world, storyNpcByBiome: {}, fieldNpcsByBiome: {} },
      rackKeepsakeKeys: [null, null, null],
    };
    const startPoint = { biomeKey: 'I', point: 'opening' } as const;
    const practice = applyProjectCommand(underworld.base, catalog, {
      kind: 'ReplacePracticeStart',
      route: createRouteAddress(underworld.base.route.routeKey),
      startPoint,
    });
    const nonGoals = (pursue: boolean) => {
      const result = draftProject(
        catalog,
        practice,
        { ...spec, ...(pursue ? { pursueTartarusGoal: true } : {}) },
        3,
      );
      if (result.kind !== 'drafted') throw new Error(`draft ${result.kind}`);
      const drafted = applyProjectCommand(practice, catalog, result.command);
      expect(drafted.route.practiceStart).toEqual(startPoint);
      const tartarus = simulateProjectAssembly(
        catalog,
        result.project,
      ).evaluation.route.biomes.find((biome) => biome.biomeKey === 'I');
      if (tartarus === undefined || !('history' in tartarus)) throw new Error('no Tartarus');
      return tartarus.history.ledgers.counters.clockworkNonGoalRewardsAcquired ?? 0;
    };
    // Every door it can is a Goal, so fewer non-goal rewards are taken on the way down.
    expect(nonGoals(true)).toBeLessThan(nonGoals(false));
  });
});
