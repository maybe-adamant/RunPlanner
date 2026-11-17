import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
  type RewardWheelOfferDomainCandidate,
} from '@run-planner/engine/simulation';
import { authorLegalTraitOffers } from '@run-planner/test-fixtures/shared';
import { loadSurfaceNOProject, oBiome, oOccurrenceIds } from '@run-planner/test-fixtures/surface';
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

function domain(project: ProjectDocument) {
  const evaluation = session(project).evaluate({ kind: 'rewardWheelOfferDomain', offer: offer2 });
  if (evaluation.kind !== 'rewardWheelOfferDomain') throw new Error(evaluation.kind);
  return evaluation.result;
}

const rewardTypes = (candidates: readonly RewardWheelOfferDomainCandidate[]) => [
  ...new Set(candidates.map((candidate) => candidate.value.rewardType)),
];
const legal = (candidate: RewardWheelOfferDomainCandidate) =>
  candidate.result.supported && candidate.result.findings.length === 0;

describe('reward wheel offer domain', () => {
  it("lists every value of the wheel store's types with the legal ones supported", () => {
    const { storeKey, candidates } = domain(twoOffers());
    expect(storeKey).toBe('RunProgress');
    expect(rewardTypes(candidates)).toEqual(
      expect.arrayContaining(['MaxHealthDrop', 'RoomMoneyDrop', 'Boon', 'Devotion']),
    );
    expect(
      candidates.find((candidate) => candidate.value.rewardType === 'RoomMoneyDrop'),
    ).toMatchObject({ result: { supported: true, findings: [] } });
    const boons = candidates.filter((candidate) => candidate.value.rewardType === 'Boon');
    expect(boons.length).toBeGreaterThan(1);
    expect(boons.some(legal)).toBe(true);
  });

  it('refuses the other values with their reasons', () => {
    const { candidates } = domain(twoOffers());
    expect(
      candidates.find((candidate) => candidate.value.rewardType === 'MaxHealthDrop')?.result,
    ).toMatchObject({
      supported: false,
      exclusions: [
        {
          kind: 'peerConflict',
          peers: [{ origin: offer1, offer: { rewardType: 'MaxHealthDrop' } }],
        },
      ],
    });
    const devotion = candidates.filter((candidate) => candidate.value.rewardType === 'Devotion');
    expect(devotion.length).toBeGreaterThan(0);
    expect(devotion.some(legal)).toBe(false);
    expect(devotion[0]!.result.exclusions?.[0]?.kind).toBe('devotionSourceNotAcquired');
  });

  it("gives each value the verdict of the offer's own candidate query", () => {
    const prepared = session(twoOffers());
    const evaluation = prepared.evaluate({ kind: 'rewardWheelOfferDomain', offer: offer2 });
    if (evaluation.kind !== 'rewardWheelOfferDomain') throw new Error(evaluation.kind);
    for (const candidate of evaluation.result.candidates)
      expect(
        prepared.evaluate({ kind: 'rewardWheelOffer', offer: offer2, value: candidate.value }),
      ).toEqual({ kind: 'rewardWheelOffer', result: candidate.result });
  });

  it("draws from the wheel's authored store", () => {
    const { storeKey, candidates } = domain(twoOffers('MetaProgress'));
    expect(storeKey).toBe('MetaProgress');
    const types = rewardTypes(candidates);
    expect(types).toContain('MetaCurrencyDrop');
    expect(types).not.toContain('RoomMoneyDrop');
    expect(types).not.toContain('Boon');
  });

  it('narrows to one reward type of the domain', () => {
    const evaluate = (rewardType: string) => {
      const evaluation = session(twoOffers()).evaluate({
        kind: 'rewardWheelOfferDomain',
        offer: offer2,
        rewardType,
      });
      if (evaluation.kind !== 'rewardWheelOfferDomain') throw new Error(evaluation.kind);
      return evaluation.result.candidates;
    };
    expect(rewardTypes(evaluate('Boon'))).toEqual(['Boon']);
    expect(evaluate('MetaCurrencyDrop')).toEqual([]);
  });

  it('is unavailable for a wheel the walk has not drawn', () => {
    const evaluation = session(twoOffers()).evaluate({
      kind: 'rewardWheelOfferDomain',
      offer: createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel1', 'offer1'),
    });
    expect(evaluation.kind).toBe('unavailable');
  });
});
