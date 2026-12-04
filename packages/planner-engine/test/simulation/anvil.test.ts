import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createShopOfferAddress,
} from '@run-planner/engine/authored-project';
import { factsWithHistory, resolveAcquisitionRole } from '@run-planner/engine/reward-kernel';

import { createTestArcanaFearState, initializeTestRewardBranch } from '../support/arcana-fear';
import { baseFacts } from './shop-trait-purchase-support';
import { applyProducerRoleHistory } from '../../src/simulation/rewards/acquisition/role-settlement';
import { mergeRewardFindingEmissions } from '../../src/simulation/rewards/findings';
import { createAnvilCandidateCapability } from '../../src/simulation/rewards/anvil-settlement';
import { attachTraitHistory, foldTraitHistoryEvents } from '../../src/simulation/traits';
import { initializeTestRewardBranchForRoute } from '../support/arcana-fear';
import { createDefaultRouteLoadout } from '../../src/authored-project/loadout';
import { placedPickupProperties } from '../../src/authored-project/acquisition/pickup-properties';

const staffLoadout = Object.freeze({
  weaponKey: 'WeaponStaffSwing',
  aspectKey: 'BaseStaffAspect',
});

function historyWithHammers(...traitKeys: readonly string[]) {
  return foldTraitHistoryEvents(
    catalog,
    traitKeys.map((traitKey, index) =>
      Object.freeze({
        kind: 'traitOffer' as const,
        owner: Object.freeze({ kind: 'project' as const }),
        acquisitionRole: `hammer${index + 1}`,
        sequence: index + 1,
        giverKey: 'WeaponUpgrade',
        options: Object.freeze([
          Object.freeze({ traitKey }),
          Object.freeze({ traitKey: 'StaffLongAttackTrait' }),
          Object.freeze({ traitKey: 'StaffJumpSpecialTrait' }),
        ]) as readonly [
          { readonly traitKey: string },
          { readonly traitKey: string },
          { readonly traitKey: string },
        ],
        selectedOptionKey: 'option1' as const,
        acquisitionPoint: 'pickup',
      }),
    ),
  );
}

function branchWithHammerFrontier(traitKey: string, experimentalHammerTraitKey?: string) {
  const branch = initializeTestRewardBranchForRoute(
    undefined,
    createTestArcanaFearState(),
    catalog,
    undefined,
    undefined,
    'Underworld',
    { ...createDefaultRouteLoadout(catalog), ...staffLoadout },
  );
  const traitHistory = historyWithHammers(
    traitKey,
    ...(experimentalHammerTraitKey === undefined ? [] : [experimentalHammerTraitKey]),
  );
  return Object.freeze({
    ...branch,
    state: Object.freeze({
      ...branch.state,
      rewardHistory: attachTraitHistory(branch.state.rewardHistory, traitHistory),
      traitHistory,
      ...(experimentalHammerTraitKey === undefined
        ? {}
        : {
            keepsakes: Object.freeze({
              ...branch.state.keepsakes,
              experimentalHammers: Object.freeze([
                Object.freeze({
                  traitKey: experimentalHammerTraitKey,
                  remainingUses: 7,
                  acquisitionIdentity: 'keepsake:experimental-hammer',
                  active: true,
                }),
              ]),
            }),
          }),
    }),
  });
}

function branchWithoutHammers() {
  return initializeTestRewardBranchForRoute(
    undefined,
    createTestArcanaFearState(),
    catalog,
    undefined,
    undefined,
    'Underworld',
    { ...createDefaultRouteLoadout(catalog), ...staffLoadout },
  );
}

function anvilCapabilityFor(branch: ReturnType<typeof branchWithHammerFrontier>) {
  const biome = createBiomeAddress('Surface', 'Q');
  const occurrence = createOccurrenceAddress(biome, createOccurrenceId('anvil-candidates'));
  const site = createAcquisitionSiteAddress(occurrence, 'shopPurchase');
  const entry = createAcquisitionEntryAddress(site, 'anvil');
  return createAnvilCandidateCapability(
    catalog,
    Object.freeze({
      address: createAcquisitionRoleAddress(entry, 'self'),
      beforeRole: branch,
      source: Object.freeze({
        offer: Object.freeze({ rewardType: 'ChaosWeaponUpgrade' }),
        offerBuild: { room: { blockGiftBoons: false, devotionRoom: false } },
      }),
    }),
  );
}

describe('Anvil of Fates acquisition settlement', () => {
  it('atomically removes the authored permanent Hammer and adds two distinct legal Hammers', () => {
    const biome = createBiomeAddress('Surface', 'Q');
    const occurrence = createOccurrenceAddress(biome, createOccurrenceId('anvil-shop'));
    const owner = createShopOfferAddress(biome, occurrence.occurrenceId, 'PremiumProgress');
    const site = createAcquisitionSiteAddress(occurrence, 'shopPurchase');
    const entry = createAcquisitionEntryAddress(site, 'anvil');
    const offer = Object.freeze({ rewardType: 'ChaosWeaponUpgrade' as const });
    const role = resolveAcquisitionRole(catalog.rewards, offer, 'self', 'purchase');
    const beforeTraits = historyWithHammers('StaffDoubleAttackTrait');
    const seed = initializeTestRewardBranch(createTestArcanaFearState());
    const branch = Object.freeze({
      ...seed,
      state: Object.freeze({
        ...seed.state,
        rewardHistory: attachTraitHistory(seed.state.rewardHistory, beforeTraits),
        traitHistory: beforeTraits,
      }),
    });
    const findings = new Map();
    const result = applyProducerRoleHistory(
      catalog,
      branch,
      Object.freeze({
        origin: owner,
        offer,
        producerLifecycleKey: 'Q_WorldShop',
        properties: placedPickupProperties({ kind: 'purchase' }),
        presentsMaterializedScreen: true,
        offerBuild: { room: { blockGiftBoons: false, devotionRoom: false } },
        dispositionByAcquisitionRole: Object.freeze({ self: Object.freeze({ kind: 'normal' }) }),
        anvilResultsByAcquisitionRole: Object.freeze({
          self: Object.freeze({
            kind: 'anvilOfFates' as const,
            removedTraitKey: 'StaffDoubleAttackTrait',
            addedTraitKeys: Object.freeze([
              'StaffLongAttackTrait',
              'StaffJumpSpecialTrait',
            ]) as readonly [string, string],
          }),
        }),
      }),
      Object.freeze({ ...role, historySequence: 2 }),
      (state) => factsWithHistory(baseFacts(), state.rewardHistory, new Set()),
      undefined,
      undefined,
      Object.freeze({ site, entry }),
    );
    mergeRewardFindingEmissions(findings, result.findingEmissions);

    expect(findings.size).toBe(0);
    expect(result.branch).toBeDefined();
    expect(result.branch?.state.traitHistory?.equippedTraits).toMatchObject({
      StaffLongAttackTrait: { hammerRank: 'RankI' },
      StaffJumpSpecialTrait: { hammerRank: 'RankI' },
    });
    expect(
      result.branch?.state.traitHistory?.equippedTraits.StaffDoubleAttackTrait,
    ).toBeUndefined();
  });

  it('leaves the acquisition unresolved when the authored result is absent', () => {
    const biome = createBiomeAddress('Surface', 'Q');
    const occurrence = createOccurrenceAddress(biome, createOccurrenceId('anvil-missing'));
    const owner = createShopOfferAddress(biome, occurrence.occurrenceId, 'PremiumProgress');
    const site = createAcquisitionSiteAddress(occurrence, 'shopPurchase');
    const entry = createAcquisitionEntryAddress(site, 'anvil');
    const offer = Object.freeze({ rewardType: 'ChaosWeaponUpgrade' as const });
    const role = resolveAcquisitionRole(catalog.rewards, offer, 'self', 'purchase');
    const findings = new Map();
    const result = applyProducerRoleHistory(
      catalog,
      initializeTestRewardBranch(),
      Object.freeze({
        origin: owner,
        offer,
        producerLifecycleKey: 'Q_WorldShop',
        properties: placedPickupProperties({ kind: 'purchase' }),
        presentsMaterializedScreen: true,
        offerBuild: { room: { blockGiftBoons: false, devotionRoom: false } },
        dispositionByAcquisitionRole: Object.freeze({ self: Object.freeze({ kind: 'normal' }) }),
        anvilResultsByAcquisitionRole: Object.freeze({ self: null }),
      }),
      Object.freeze({ ...role, historySequence: 2 }),
      (state) => factsWithHistory(baseFacts(), state.rewardHistory, new Set()),
      undefined,
      undefined,
      Object.freeze({ site, entry }),
    );
    mergeRewardFindingEmissions(findings, result.findingEmissions);

    expect(result.branch).toBeUndefined();
    expect(findings.size).toBeGreaterThan(0);
  });

  it('excludes an active Experimental Hammer from removal and re-addition domains', () => {
    const capability = anvilCapabilityFor(
      branchWithHammerFrontier('StaffDoubleAttackTrait', 'StaffJumpSpecialTrait'),
    );

    expect(capability?.removedTraitKeys).toEqual(['StaffDoubleAttackTrait']);
    expect(capability?.addedTraitKeysFor('StaffDoubleAttackTrait', [])).not.toContain(
      'StaffJumpSpecialTrait',
    );
  });

  it('removes nothing only where no permanent Hammer is equipped', () => {
    expect(anvilCapabilityFor(branchWithoutHammers())?.removedTraitKeys).toEqual([null]);
    expect(
      anvilCapabilityFor(branchWithHammerFrontier('StaffDoubleAttackTrait'))?.removedTraitKeys,
    ).toEqual(['StaffDoubleAttackTrait']);
  });

  it('rejects removing a Hammer the reached state does not hold', () => {
    const capability = anvilCapabilityFor(branchWithoutHammers());
    expect(
      capability?.assess({
        kind: 'anvilOfFates',
        removedTraitKey: 'StaffDoubleAttackTrait',
        addedTraitKeys: ['StaffLongAttackTrait', 'StaffJumpSpecialTrait'],
      }),
    ).toMatchObject({
      legal: false,
      issues: expect.arrayContaining([
        { kind: 'removedHammerUnavailable', key: 'removedHammerUnavailable' },
      ]),
    });
  });

  it('assesses a draft result exactly as settlement would', () => {
    const branch = branchWithHammerFrontier('StaffDoubleAttackTrait');
    const capability = anvilCapabilityFor(branch);
    const result = (removedTraitKey: string | null, added: readonly [string, string]) =>
      Object.freeze({
        kind: 'anvilOfFates' as const,
        removedTraitKey,
        addedTraitKeys: added,
      });
    const settledFindings = (value: ReturnType<typeof result>) => {
      const biome = createBiomeAddress('Surface', 'Q');
      const occurrence = createOccurrenceAddress(biome, createOccurrenceId('anvil-candidates'));
      const site = createAcquisitionSiteAddress(occurrence, 'shopPurchase');
      const entry = createAcquisitionEntryAddress(site, 'anvil');
      const offer = Object.freeze({ rewardType: 'ChaosWeaponUpgrade' as const });
      const findings = new Map();
      const settled = applyProducerRoleHistory(
        catalog,
        branch,
        Object.freeze({
          origin: createShopOfferAddress(biome, occurrence.occurrenceId, 'PremiumProgress'),
          offer,
          producerLifecycleKey: 'Q_WorldShop',
          properties: placedPickupProperties({ kind: 'purchase' }),
          presentsMaterializedScreen: true,
          offerBuild: { room: { blockGiftBoons: false, devotionRoom: false } },
          dispositionByAcquisitionRole: Object.freeze({ self: Object.freeze({ kind: 'normal' }) }),
          anvilResultsByAcquisitionRole: Object.freeze({ self: value }),
        }),
        Object.freeze({
          ...resolveAcquisitionRole(catalog.rewards, offer, 'self', 'purchase'),
          historySequence: 2,
        }),
        (state) => factsWithHistory(baseFacts(), state.rewardHistory, new Set()),
        undefined,
        undefined,
        Object.freeze({ site, entry }),
      );
      mergeRewardFindingEmissions(findings, settled.findingEmissions);
      return [...findings.values()].flatMap(
        (value: { finding: { code: string; evidence: { findings?: readonly string[] } } }) =>
          value.finding.code === 'rewardAcquisitionUnavailable'
            ? (value.finding.evidence.findings ?? [])
            : [],
      );
    };

    const legal = result('StaffDoubleAttackTrait', [
      'StaffLongAttackTrait',
      'StaffJumpSpecialTrait',
    ]);
    expect(capability?.assess(legal)).toEqual({ legal: true, issues: [] });
    expect(settledFindings(legal)).toEqual([]);

    const illegal = result('StaffLongAttackTrait', [
      'StaffDoubleAttackTrait',
      'StaffDoubleAttackTrait',
    ]);
    const assessment = capability?.assess(illegal);
    expect(assessment).toMatchObject({ legal: false });
    expect(assessment?.issues).toEqual(
      expect.arrayContaining([
        { kind: 'removedHammerUnavailable', key: 'removedHammerUnavailable' },
        { kind: 'additionsMustBeDistinct', key: 'additionsMustBeDistinct' },
        {
          kind: 'additionUnavailable',
          key: 'additionUnavailable:StaffDoubleAttackTrait',
          traitKey: 'StaffDoubleAttackTrait',
        },
      ]),
    );
    // Settlement's finding evidence carries each issue's stable key.
    expect(settledFindings(illegal)).toEqual(assessment?.issues.map((issue) => issue.key));
  });

  it('rebuilds its candidate domains from an earlier Hammer frontier edit', () => {
    const before = anvilCapabilityFor(branchWithHammerFrontier('StaffDoubleAttackTrait'));
    const after = anvilCapabilityFor(branchWithHammerFrontier('StaffLongAttackTrait'));

    expect(before?.removedTraitKeys).toEqual(['StaffDoubleAttackTrait']);
    expect(after?.removedTraitKeys).toEqual(['StaffLongAttackTrait']);
    expect(before?.addedTraitKeysFor('StaffDoubleAttackTrait', [])).toContain(
      'StaffLongAttackTrait',
    );
    expect(after?.addedTraitKeysFor('StaffLongAttackTrait', [])).toContain(
      'StaffDoubleAttackTrait',
    );
  });
});
