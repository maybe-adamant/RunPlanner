import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createExitDecisionAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createOccurrenceId,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createRouteAddress,
  createTargetAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
  type CountedRewardDomainCandidate,
  type CountedRewardDomainQuery,
} from '@run-planner/engine/simulation';
import { authorLegalTraitOffers } from '@run-planner/test-fixtures/shared';
import { loadSurfaceNOProject, oBiome, oOccurrenceIds } from '@run-planner/test-fixtures/surface';
import {
  createCompleteFGProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import { describe, expect, it } from 'vitest';

const id = oOccurrenceIds.combat04;
const wheel = createRewardWheelAddress(oBiome, id, 'wheel1');
const offer1 = createRewardWheelOfferAddress(oBiome, id, 'wheel1', 'offer1');
const offer2 = createRewardWheelOfferAddress(oBiome, id, 'wheel1', 'offer2');

/** wheel1 with two offers: the first holds the fixture's Max Health, the second is unset. */
function twoOffers(storeKey?: string): ProjectDocument {
  let project = applyProjectCommand(loadSurfaceNOProject(), catalog, {
    kind: 'ReplaceRewardWheelOfferCount',
    wheel,
    offerCount: 2,
  });
  if (storeKey !== undefined)
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelStore',
      wheel,
      storeKey,
    });
  return authorLegalTraitOffers(project);
}

function session(project: ProjectDocument) {
  return createPreparedProjectCandidateSession(catalog, simulateProjectAssembly(catalog, project));
}

function domain(
  project: ProjectDocument,
  query: Omit<CountedRewardDomainQuery, 'kind' | 'owner'> & {
    readonly owner?: CountedRewardDomainQuery['owner'];
  } = {},
) {
  const evaluation = session(project).evaluate({
    kind: 'countedRewardDomain',
    owner: offer2,
    ...query,
  });
  if (evaluation.kind !== 'countedRewardDomain') throw new Error(evaluation.kind);
  return evaluation.result;
}

const typesOf = (candidates: readonly CountedRewardDomainCandidate[]) => [
  ...new Set(candidates.map((candidate) => candidate.value.rewardType)),
];

describe('counted reward domain of a Ship wheel offer', () => {
  it("lists every value of the wheel store's types with the legal ones marked", () => {
    const { storeKey, rewardTypes, candidates } = domain(twoOffers());
    expect(storeKey).toBe('RunProgress');
    expect(typesOf(candidates)).toEqual(rewardTypes);
    expect(rewardTypes).toEqual(
      expect.arrayContaining(['MaxHealthDrop', 'RoomMoneyDrop', 'Boon', 'Devotion']),
    );
    expect(
      candidates.find((candidate) => candidate.value.rewardType === 'RoomMoneyDrop'),
    ).toMatchObject({ legal: true, result: { supported: true, findings: [] } });
    const boons = candidates.filter((candidate) => candidate.value.rewardType === 'Boon');
    expect(boons.length).toBeGreaterThan(1);
    expect(boons.some((candidate) => candidate.legal)).toBe(true);
  });

  it('refuses the other values with their reasons', () => {
    const { candidates } = domain(twoOffers());
    expect(
      candidates.find((candidate) => candidate.value.rewardType === 'MaxHealthDrop'),
    ).toMatchObject({
      legal: false,
      result: {
        supported: false,
        exclusions: [
          {
            kind: 'peerConflict',
            peers: [{ origin: offer1, offer: { rewardType: 'MaxHealthDrop' } }],
          },
        ],
      },
    });
    const devotion = candidates.filter((candidate) => candidate.value.rewardType === 'Devotion');
    expect(devotion.length).toBeGreaterThan(0);
    expect(devotion.some((candidate) => candidate.legal)).toBe(false);
    expect(devotion[0]!.result.exclusions?.[0]?.kind).toBe('devotionSourceNotAcquired');
  });

  it("gives each value the verdict of the offer's own candidate query", () => {
    const prepared = session(twoOffers());
    const evaluation = prepared.evaluate({ kind: 'countedRewardDomain', owner: offer2 });
    if (evaluation.kind !== 'countedRewardDomain') throw new Error(evaluation.kind);
    for (const candidate of evaluation.result.candidates)
      expect(
        prepared.evaluate({ kind: 'rewardWheelOffer', offer: offer2, value: candidate.value }),
      ).toEqual({ kind: 'rewardWheelOffer', result: candidate.result });
  });

  it("draws from the wheel's authored store", () => {
    const { storeKey, rewardTypes } = domain(twoOffers('MetaProgress'));
    expect(storeKey).toBe('MetaProgress');
    expect(rewardTypes).toContain('MetaCurrencyDrop');
    expect(rewardTypes).not.toContain('RoomMoneyDrop');
    expect(rewardTypes).not.toContain('Boon');
  });

  it('judges an offer already set, which its own value does not conflict with', () => {
    const { candidates } = domain(twoOffers(), { owner: offer1 });
    expect(
      candidates.find((candidate) => candidate.value.rewardType === 'MaxHealthDrop')?.legal,
    ).toBe(true);
  });

  it('judges a one-offer wheel with no peer', () => {
    const { candidates } = domain(authorLegalTraitOffers(loadSurfaceNOProject()), {
      owner: offer1,
    });
    expect(candidates.find((candidate) => candidate.value.rewardType === 'MaxHealthDrop')).toEqual(
      expect.objectContaining({ legal: true }),
    );
    expect(
      candidates.some((candidate) =>
        candidate.result.exclusions?.some((reason) => reason.kind === 'peerConflict'),
      ),
    ).toBe(false);
  });

  it('is unavailable for a wheel the walk has not drawn', () => {
    const evaluation = session(twoOffers()).evaluate({
      kind: 'countedRewardDomain',
      owner: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel1', 'offer1'),
    });
    expect(evaluation.kind).toBe('unavailable');
  });

  it('throws for an offer the wheel does not declare', () => {
    expect(() =>
      domain(twoOffers(), {
        owner: createRewardWheelOfferAddress(oBiome, id, 'wheel1', 'offer9'),
      }),
    ).toThrow();
  });
});

describe('counted reward domain narrowing', () => {
  it('judges only the asked reward types, still naming the whole domain', () => {
    const boon = domain(twoOffers(), { rewardTypes: ['Boon'] });
    expect(typesOf(boon.candidates)).toEqual(['Boon']);
    expect(boon.rewardTypes).toContain('RoomMoneyDrop');
    expect(domain(twoOffers(), { rewardTypes: [] }).candidates).toEqual([]);
    expect(domain(twoOffers(), { rewardTypes: ['MetaCurrencyDrop'] }).candidates).toEqual([]);
  });

  it("judges only a god's values", () => {
    const { candidates } = domain(twoOffers(), { rewardTypes: ['Boon'], source: 'ZeusUpgrade' });
    expect(candidates.map((candidate) => candidate.value)).toEqual([
      { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
    ]);
  });

  it('stops at the first legal value', () => {
    const { candidates } = domain(twoOffers(), { firstLegal: true });
    expect(candidates.at(-1)?.legal).toBe(true);
    expect(candidates.slice(0, -1).every((candidate) => !candidate.legal)).toBe(true);
    expect(candidates.map((candidate) => candidate.value.rewardType)).toEqual([
      'MaxHealthDrop',
      'MaxManaDrop',
    ]);
  });
});

describe('counted reward domain of room rewards', () => {
  it("judges a room's incoming reward at its generation", () => {
    const owner = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const prepared = session(createCompleteFGProject());
    const evaluation = prepared.evaluate({ kind: 'countedRewardDomain', owner });
    if (evaluation.kind !== 'countedRewardDomain') throw new Error(evaluation.kind);
    expect(evaluation.result.storeKey).toBe('MetaProgress');
    expect(typesOf(evaluation.result.candidates)).toEqual(evaluation.result.rewardTypes);
    expect(evaluation.result.candidates.some((candidate) => candidate.legal)).toBe(true);
    expect(evaluation.result.candidates.some((candidate) => !candidate.legal)).toBe(true);
    for (const candidate of evaluation.result.candidates)
      expect(
        prepared.evaluate({ kind: 'incomingReward', reward: owner, value: candidate.value }),
      ).toEqual({ kind: 'incomingReward', result: candidate.result });
  });

  it("judges a Fields cage's local reward", () => {
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ConfigureRoutePrefix',
      route: createRouteAddress('Underworld'),
      configuredBiomeCount: 3,
    });
    const introId = project.route.biomes[2]!.topology!.startOccurrenceId;
    const combatId = createOccurrenceId('fields-layout-combat13');
    const decision = createExitDecisionAddress(goldenHBiome, {
      kind: 'occurrence',
      occurrenceId: introId,
    });
    project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsCageOutcome',
      decision,
      cageOutcome: 'max',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateTarget',
      target: createTargetAddress(goldenHBiome, decision.source, 'exit1'),
      occurrenceId: combatId,
      gameName: 'H_Combat13',
    });
    const owner = createLocalRewardAddress(goldenHBiome, combatId, 'cages', 'cage1');
    const prepared = session(project);
    const evaluation = prepared.evaluate({ kind: 'countedRewardDomain', owner });
    if (evaluation.kind !== 'countedRewardDomain') throw new Error(evaluation.kind);
    const health = evaluation.result.candidates.find(
      (candidate) => candidate.value.rewardType === 'MaxHealthDrop',
    );
    expect(health?.legal).toBe(true);
    expect(prepared.evaluate({ kind: 'localReward', reward: owner, value: health!.value })).toEqual(
      { kind: 'localReward', result: health!.result },
    );
  });
});
