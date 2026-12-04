import {
  evaluateRequirement,
  type RequirementEvaluationContext,
} from '@run-planner/engine/requirements';
import {
  applyConcreteAcquisition,
  applyOfferProjection,
  beginBiomeRewardHistory,
  beginCurrentRoomRewardHistory,
  consumeCountedOffer,
  countedStoreExhausted,
  createRewardBagState,
  drawSoleEligibleRewardType,
  insertExactPriorityIntoBag,
  oldestSupportedRewardPriority,
  createRewardHistoryState,
  assessShopInventory,
  evaluateShopPurchaseGateAtSlot,
  factsWithHistory,
  findShopIndexedGenerationWitnesses,
  findShopGenerationWitnesses,
  findShopPartialAuthoredGenerationWitnesses,
  isOfferSupportedAtResolutionPoint,
  locallyValidRewardOffers,
  resolveAcquisitionRole,
  sameRewardOffer,
  simulateShopPurchases,
  supportedPayloads,
  type AuthoredShopOffer,
  type RewardHistoryState,
  type RewardKernelFacts,
} from '@run-planner/engine/reward-kernel';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { matureGodHistoryRecords } from '../support/god-history';

const rewardKernelCatalog = catalog.rewards;

function requirementContext(
  overrides: Partial<RequirementEvaluationContext> = {},
): RequirementEvaluationContext {
  return {
    routeKey: 'Underworld',
    counters: {
      biomeDepthCache: 4,
      biomeEncounterDepth: 2,
      encounterDepth: 7,
      enteredBiomes: 1,
      upgradableTraitCount: 0,
    },
    records: {
      biomeUseRecord: {},
      lootTypeHistory: {},
      roomsEntered: {},
      ...matureGodHistoryRecords(),
      useRecord: {},
    },
    currentRoomShopOptionNames: new Set(),
    currentRoomRewardType: undefined,
    currentRoomStructuralTags: [],
    rewardLookups: { hubRewardLookup: new Set() },
    offeredRewardTypes: new Set<string>(),
    runDepthCache: 8,
    lastEventRunDepthCaches: {},
    recentEncounterEnvelopeSlots: [],
    offeredExitCount: 3,
    currentBatchRoomGameNames: [],
    clockwork: undefined,
    flags: { allSpellInvested: false, pendingSpellDrop: false },
    equippedAspectKey: 'BaseSuitAspect',
    ...overrides,
  };
}

function facts(
  acquiredSources: readonly string[] = [],
  contextOverrides: Partial<RequirementEvaluationContext> = {},
): RewardKernelFacts {
  const runDepthCache = contextOverrides.runDepthCache ?? 8;
  const records = {
    biomeUseRecord: {},
    lootTypeHistory: Object.fromEntries(acquiredSources.map((source) => [source, 1])),
    roomsEntered: {},
    ...matureGodHistoryRecords(),
    useRecord: {},
  };
  return {
    requirements: requirementContext({ records, ...contextOverrides, runDepthCache }),
  };
}

function shopFacts(enteredBiomes: number, routeKey = 'Underworld'): RewardKernelFacts {
  return facts([], {
    routeKey,
    counters: { ...requirementContext().counters, enteredBiomes },
  });
}

function historyFromSources(sources: readonly string[]): RewardHistoryState {
  const counts = Object.freeze(Object.fromEntries(sources.map((source) => [source, 1])));
  const baseline = createRewardHistoryState(rewardKernelCatalog, 'mature');
  return Object.freeze({
    ...baseline,
    offerHistory: [],
    useRecord: counts,
    biomeUseRecord: counts,
    currentRoomUseRecord: counts,
    lootTypeHistory: counts,
    lootBiomeRecord: counts,
    consumableRecord: {},
  });
}

describe('source support', () => {
  const boonType = rewardKernelCatalog.rewardTypes.byKey.Boon!;
  const devotionType = rewardKernelCatalog.rewardTypes.byKey.Devotion!;

  it('uses the four-source cap and peer exclusion with the exhaustion fallback', () => {
    expect(supportedPayloads(rewardKernelCatalog, boonType, facts())).toHaveLength(9);
    expect(
      supportedPayloads(
        rewardKernelCatalog,
        boonType,
        facts(['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'ZeusUpgrade']),
      ),
    ).toEqual([
      { kind: 'BoonSource', source: 'AphroditeUpgrade' },
      { kind: 'BoonSource', source: 'ApolloUpgrade' },
      { kind: 'BoonSource', source: 'AresUpgrade' },
      { kind: 'BoonSource', source: 'ZeusUpgrade' },
    ]);
    expect(
      supportedPayloads(
        rewardKernelCatalog,
        boonType,
        facts(['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'ZeusUpgrade']),
        {
          priorOffers: [
            {
              rewardType: 'Boon',
              payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
            },
          ],
        },
      ),
    ).not.toContainEqual({ kind: 'BoonSource', source: 'ApolloUpgrade' });
    const peerCapFallback = supportedPayloads(rewardKernelCatalog, boonType, facts(), {
      priorOffers: ['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'ZeusUpgrade'].map(
        (source) => ({
          rewardType: 'Boon',
          payload: { kind: 'BoonSource' as const, source },
        }),
      ),
    });
    expect(peerCapFallback).toHaveLength(9);
    expect(peerCapFallback).toContainEqual({
      kind: 'BoonSource',
      source: 'AphroditeUpgrade',
    });
    expect(peerCapFallback).toContainEqual({
      kind: 'BoonSource',
      source: 'HestiaUpgrade',
    });
    expect(
      supportedPayloads(
        rewardKernelCatalog,
        boonType,
        facts(['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'ZeusUpgrade']),
        {
          priorOffers: ['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'ZeusUpgrade'].map(
            (source) => ({
              rewardType: 'Boon',
              payload: { kind: 'BoonSource' as const, source },
            }),
          ),
        },
      ),
    ).toEqual([
      { kind: 'BoonSource', source: 'AphroditeUpgrade' },
      { kind: 'BoonSource', source: 'ApolloUpgrade' },
      { kind: 'BoonSource', source: 'AresUpgrade' },
      { kind: 'BoonSource', source: 'ZeusUpgrade' },
    ]);
  });

  it('constructs each unordered Devotion pair of distinct acquired ordinary sources once', () => {
    expect(
      supportedPayloads(rewardKernelCatalog, devotionType, facts(['ApolloUpgrade', 'ZeusUpgrade'])),
    ).toEqual([{ kind: 'DevotionPair', gods: ['ApolloUpgrade', 'ZeusUpgrade'] }]);
  });

  it('compares a Devotion pair as a set, whatever its stored order', () => {
    const pair = (first: string, second: string) => ({
      rewardType: 'Devotion',
      payload: { kind: 'DevotionPair' as const, gods: [first, second] as const },
    });
    const zeusApollo = pair('ZeusUpgrade', 'ApolloUpgrade');
    expect(sameRewardOffer(zeusApollo, pair('ApolloUpgrade', 'ZeusUpgrade'))).toBe(true);
    expect(sameRewardOffer(zeusApollo, pair('ZeusUpgrade', 'AresUpgrade'))).toBe(false);
    // Either order of an acquired pair is supported at its offer.
    for (const offer of [zeusApollo, pair('ApolloUpgrade', 'ZeusUpgrade')])
      expect(
        isOfferSupportedAtResolutionPoint(
          rewardKernelCatalog,
          offer,
          facts(['ApolloUpgrade', 'ZeusUpgrade']),
          'offer',
        ),
      ).toBe(true);
  });

  it('lets a Fields or Hub batch repeat a god only once the acquired gods are all shown', () => {
    // Draw-order peers of one batch at the four-god cap: a non-Boon door reward,
    // then Boon cages (or board doors). Five or six Boons need a bag the game
    // refilled or a priority supplied; the god rule is the same either way.
    const capped = facts(['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'ZeusUpgrade']);
    const boon = (source: string) => ({
      rewardType: 'Boon',
      payload: { kind: 'BoonSource' as const, source },
    });
    const supportedAfter = (shown: readonly string[], source: string) =>
      isOfferSupportedAtResolutionPoint(rewardKernelCatalog, boon(source), capped, 'offer', {
        priorOffers: [{ rewardType: 'MaxHealthDrop' }, ...shown.map(boon)],
      });
    // Cage 4 while Zeus is unshown: a repeat is refused, Zeus is the only god.
    const firstThree = ['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade'];
    expect(supportedAfter(firstThree, 'ApolloUpgrade')).toBe(false);
    expect(supportedAfter(firstThree, 'HestiaUpgrade')).toBe(false);
    expect(supportedAfter(firstThree, 'ZeusUpgrade')).toBe(true);
    // Cage 5 after all four: the exclusions empty the pool, so the game's retry
    // without exclusions offers any acquired god again, never a fifth god.
    const allFour = [...firstThree, 'ZeusUpgrade'];
    for (const source of allFour) expect(supportedAfter(allFour, source)).toBe(true);
    expect(supportedAfter(allFour, 'HestiaUpgrade')).toBe(false);
    // Cage 6 after a repeat at cage 5 keeps the same fallback.
    expect(supportedAfter([...allFour, 'ApolloUpgrade'], 'ApolloUpgrade')).toBe(true);
  });

  it('defers Blind Box hidden-source support from shop generation to acquisition', () => {
    const blindBox = {
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource' as const, source: 'HestiaUpgrade' },
    };
    const capped = facts(['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'ZeusUpgrade']);
    expect(isOfferSupportedAtResolutionPoint(rewardKernelCatalog, blindBox, capped, 'offer')).toBe(
      true,
    );
    expect(
      isOfferSupportedAtResolutionPoint(
        rewardKernelCatalog,
        { rewardType: 'BlindBoxLoot' },
        capped,
        'offer',
      ),
    ).toBe(true);
    expect(
      isOfferSupportedAtResolutionPoint(rewardKernelCatalog, blindBox, capped, {
        acquisitionRole: 'hiddenSource',
      }),
    ).toBe(false);
  });
});

describe('Echo last-reward acquisition history', () => {
  it('retains the latest eligible exact source while ignoring nonparticipating pickups and Blind Box identity', () => {
    let history = applyConcreteAcquisition(
      rewardKernelCatalog,
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      {
        kind: 'resource',
        gameName: 'GiftDrop',
      },
    );
    expect(history.lastRewardRecreation).toEqual({
      offer: { rewardType: 'GiftDrop' },
      producerLifecycleKey: 'EchoLastReward',
    });

    history = applyConcreteAcquisition(rewardKernelCatalog, history, {
      kind: 'consumable',
      gameName: 'BlindBoxLoot',
    });
    expect(history.lastRewardRecreation?.offer.rewardType).toBe('GiftDrop');

    history = applyConcreteAcquisition(rewardKernelCatalog, history, {
      kind: 'loot',
      gameName: 'ZeusUpgrade',
    });
    expect(history.lastRewardRecreation?.offer.rewardType).toBe('ZeusUpgrade');

    // Chaos inherits BaseLoot's LastRewardEligible (LootData.lua:34).
    history = applyConcreteAcquisition(rewardKernelCatalog, history, {
      kind: 'loot',
      gameName: 'TrialUpgrade',
    });
    expect(history.lastRewardRecreation?.offer.rewardType).toBe('TrialUpgrade');

    history = applyConcreteAcquisition(rewardKernelCatalog, history, {
      kind: 'consumable',
      gameName: 'HealBigDrop',
    });
    expect(history.lastRewardRecreation?.offer.rewardType).toBe('TrialUpgrade');
  });

  it('records producer-owned Psyche as the exact latest Echo recreation without store membership', () => {
    const history = applyConcreteAcquisition(
      rewardKernelCatalog,
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      {
        kind: 'resource',
        gameName: 'MemPointsCommonDrop',
      },
    );
    expect(history.consumableRecord.MemPointsCommonDrop).toBe(1);
    expect(history.lastRewardRecreation).toEqual({
      offer: { rewardType: 'MemPointsCommonDrop' },
      producerLifecycleKey: 'EchoLastReward',
    });
    expect(
      rewardKernelCatalog.stores.values.flatMap((store) =>
        store.entries.filter((entry) => entry.rewardType === 'MemPointsCommonDrop'),
      ),
    ).toEqual([]);
  });
});

describe('locally valid complete offer domains', () => {
  it('enumerates payload-free, one-source, and ordered distinct-pair offers in declaration order', () => {
    expect(locallyValidRewardOffers(rewardKernelCatalog, 'MaxHealthDrop')).toEqual([
      { rewardType: 'MaxHealthDrop' },
    ]);

    const sources = locallyValidRewardOffers(rewardKernelCatalog, 'Boon');
    expect(sources.map((offer) => offer.payload)).toEqual(
      rewardKernelCatalog.payloadDomains.byKey.BoonSource?.kind === 'oneOf'
        ? rewardKernelCatalog.payloadDomains.byKey.BoonSource.values.map((source) => ({
            kind: 'BoonSource',
            source,
          }))
        : [],
    );

    const devotion = locallyValidRewardOffers(rewardKernelCatalog, 'Devotion');
    // Nine gods make 36 unordered pairs, each once.
    expect(devotion).toHaveLength(36);
    expect(devotion.slice(0, 3)).toEqual([
      {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          gods: ['AphroditeUpgrade', 'ApolloUpgrade'] as const,
        },
      },
      {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          gods: ['AphroditeUpgrade', 'AresUpgrade'] as const,
        },
      },
      {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          gods: ['AphroditeUpgrade', 'DemeterUpgrade'] as const,
        },
      },
    ]);
    expect(
      devotion.every(
        (offer) =>
          offer.payload?.kind === 'DevotionPair' && offer.payload.gods[0] !== offer.payload.gods[1],
      ),
    ).toBe(true);
  });
});

describe('reward eligibility requirements', () => {
  it('keeps current-shop Hermes exclusion on counted loot without self-blocking shop Hermes', () => {
    const countedHermes = rewardKernelCatalog.stores.byKey.RunProgress?.entries.find(
      (entry) => entry.rewardType === 'HermesUpgrade',
    );
    const shopHermes =
      rewardKernelCatalog.shops.byKey.WorldShop?.groups.byKey.Boon?.options.byKey.ShopHermesUpgrade;
    if (countedHermes?.requirement === undefined || shopHermes?.requirement === undefined) {
      throw new Error('Hermes requirements are missing');
    }
    const context = facts([], {
      currentRoomShopOptionNames: new Set(['ShopHermesUpgrade']),
    }).requirements;
    expect(evaluateRequirement(countedHermes.requirement, context)).toBe(false);
    expect(evaluateRequirement(shopHermes.requirement, context)).toBe(true);
  });

  it('does not count Ares toward the two-source Devotion eligibility requirement', () => {
    const devotion = rewardKernelCatalog.stores.byKey.RunProgress?.entries.find(
      (entry) => entry.rewardType === 'Devotion',
    );
    if (devotion?.requirement === undefined) {
      throw new Error('RunProgress Devotion requirement is missing');
    }
    expect(
      evaluateRequirement(
        devotion.requirement,
        facts(['ApolloUpgrade', 'AresUpgrade']).requirements,
      ),
    ).toBe(false);
    expect(
      evaluateRequirement(
        devotion.requirement,
        facts(['ApolloUpgrade', 'ZeusUpgrade']).requirements,
      ),
    ).toBe(true);
  });

  it('counts distinct Olympians, not pickups, toward Devotion eligibility', () => {
    const devotion = rewardKernelCatalog.stores.byKey.RunProgress?.entries.find(
      (entry) => entry.rewardType === 'Devotion',
    );
    if (devotion?.requirement === undefined) {
      throw new Error('RunProgress Devotion requirement is missing');
    }
    const withHistory = (lootTypeHistory: Readonly<Record<string, number>>) => {
      const base = facts().requirements;
      return facts([], { records: { ...base.records, lootTypeHistory } }).requirements;
    };
    expect(evaluateRequirement(devotion.requirement, withHistory({ ZeusUpgrade: 2 }))).toBe(false);
    expect(
      evaluateRequirement(devotion.requirement, withHistory({ ZeusUpgrade: 2, ApolloUpgrade: 1 })),
    ).toBe(true);
  });
});

describe('counted reward bags', () => {
  const runProgress = rewardKernelCatalog.stores.byKey.RunProgress!;

  it.each(['MaxHealthDrop', 'MaxManaDrop', 'RoomMoneyDrop', 'StackUpgrade'])(
    'draws one canonical %s entry once both of its entries are eligible',
    (rewardType) => {
      const next = consumeCountedOffer(
        rewardKernelCatalog,
        runProgress,
        createRewardBagState(runProgress, 'Underworld'),
        { rewardType },
        facts(['ApolloUpgrade'], {
          counters: { ...requirementContext().counters, upgradableTraitCount: 1 },
        }),
      );
      const matchingIndexes = runProgress.entries.flatMap((entry, index) =>
        entry.rewardType === rewardType ? [index] : [],
      );
      expect(matchingIndexes.map((index) => next?.remainingEntryCounts[index])).toEqual([1, 0]);
    },
  );

  it('draws the only eligible same-item entry before its gated copy opens', () => {
    const next = consumeCountedOffer(
      rewardKernelCatalog,
      runProgress,
      createRewardBagState(runProgress, 'Underworld'),
      { rewardType: 'MaxHealthDrop' },
      facts(),
    );
    expect(next?.remainingEntryCounts.slice(0, 2)).toEqual([0, 1]);
  });

  it('draws one Boon entry from duplicate Boon entries', () => {
    const next = consumeCountedOffer(
      rewardKernelCatalog,
      runProgress,
      createRewardBagState(runProgress, 'Underworld'),
      { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
      facts(),
    );
    expect(next?.remainingEntryCounts.slice(14).reduce((sum, count) => sum + count, 0)).toBe(3);
  });

  it('blocks non-duplicate peer reward types while allowing a different-source Boon peer', () => {
    const initial = createRewardBagState(runProgress, 'Underworld');
    expect(
      consumeCountedOffer(
        rewardKernelCatalog,
        runProgress,
        initial,
        { rewardType: 'MaxHealthDrop' },
        facts(),
        { peers: { priorOffers: [{ rewardType: 'MaxHealthDrop' }] } },
      ),
    ).toBeUndefined();
    expect(
      consumeCountedOffer(
        rewardKernelCatalog,
        runProgress,
        initial,
        { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
        facts(),
        {
          peers: {
            priorOffers: [
              {
                rewardType: 'Boon',
                payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
              },
            ],
          },
        },
      ),
    ).toBeDefined();
  });

  it('retains ineligible leftovers while appending one complete base set', () => {
    const remaining = runProgress.entries.map(() => 0);
    remaining[12] = 1;
    const next = consumeCountedOffer(
      rewardKernelCatalog,
      runProgress,
      { remainingEntryCounts: remaining },
      { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
      facts([], {
        records: {
          biomeUseRecord: {},
          lootTypeHistory: {},
          roomsEntered: {},
          ...matureGodHistoryRecords(),
          useRecord: { SpellDrop: 1 },
        },
      }),
    );
    expect(next?.remainingEntryCounts[12]).toBe(2);
    expect(next?.remainingEntryCounts.slice(14).reduce((sum, count) => sum + count, 0)).toBe(3);
  });

  it('appends two store copies and then resolves only the Heal fallback when nothing is eligible', () => {
    const empty = { remainingEntryCounts: runProgress.entries.map(() => 0) };
    const spellUsed = facts([], {
      records: {
        biomeUseRecord: {},
        lootTypeHistory: {},
        roomsEntered: {},
        ...matureGodHistoryRecords(),
        useRecord: { SpellDrop: 1 },
      },
    });
    const onlySpell = { eligibleRewardTypes: new Set(['SpellDrop']) };
    const offer = (rewardType: string) =>
      consumeCountedOffer(
        rewardKernelCatalog,
        runProgress,
        empty,
        { rewardType },
        spellUsed,
        onlySpell,
      );
    expect(offer('SpellDrop')).toBeUndefined();
    const fallback = offer('RoomRewardHealDrop');
    expect(fallback?.remainingEntryCounts).toEqual(runProgress.entries.map(() => 2));
    expect(countedStoreExhausted(runProgress, empty, spellUsed, onlySpell)).toBe(true);
    expect(countedStoreExhausted(runProgress, empty, spellUsed)).toBe(false);
  });

  it('draws a type-only roll only when one reward type is eligible', () => {
    const initial = createRewardBagState(runProgress, 'Underworld');
    const drawn = drawSoleEligibleRewardType(runProgress, initial, facts(), {
      eligibleRewardTypes: new Set(['Boon']),
    });
    expect(drawn?.rewardType).toBe('Boon');
    expect(drawn?.bag.remainingEntryCounts).toEqual([
      ...initial.remainingEntryCounts.slice(0, -1),
      0,
    ]);
    expect(
      drawSoleEligibleRewardType(runProgress, initial, facts(), {
        eligibleRewardTypes: new Set(['Boon', 'MaxHealthDrop']),
      }),
    ).toBeUndefined();
  });

  it('refills an exhausted bag before a type-only roll, as any counted draw does', () => {
    const empty = { remainingEntryCounts: runProgress.entries.map(() => 0) };
    const onlyBoon = { eligibleRewardTypes: new Set(['Boon']) };
    const drawn = drawSoleEligibleRewardType(runProgress, empty, facts(), onlyBoon);
    expect(drawn?.rewardType).toBe('Boon');
    expect(drawn?.bag.remainingEntryCounts).toEqual([
      ...runProgress.entries.slice(0, -1).map(() => 1),
      0,
    ]);
  });
});

describe('exact reward priorities', () => {
  const runProgress = rewardKernelCatalog.stores.byKey.RunProgress!;

  it('preserves leftovers and appends at source time only when the exact name is exhausted', () => {
    const initial = createRewardBagState(runProgress, 'Underworld');
    const boonIndexes = runProgress.entries
      .map((entry, index) => (entry.rewardType === 'Boon' ? index : -1))
      .filter((index) => index >= 0);
    const withBoonLeft = insertExactPriorityIntoBag(runProgress, initial, 'Boon', 'Underworld');
    expect(withBoonLeft).toBe(initial);

    const exhaustedBoon = {
      remainingEntryCounts: initial.remainingEntryCounts.map((count, index) =>
        boonIndexes.includes(index) ? 0 : count + 2,
      ),
    };
    const refilled = insertExactPriorityIntoBag(runProgress, exhaustedBoon, 'Boon', 'Underworld');
    expect(refilled.remainingEntryCounts).toEqual(
      exhaustedBoon.remainingEntryCounts.map((count) => count + 1),
    );
  });

  it('selects only the oldest supported exact priority, leaves ineligible names pending, and sees one normal refill', () => {
    const initial = createRewardBagState(runProgress, 'Underworld');
    expect(
      oldestSupportedRewardPriority(runProgress, initial, ['Missing', 'Boon', 'Boon'], facts()),
    ).toBe('Boon');
    expect(
      oldestSupportedRewardPriority(runProgress, initial, ['Boon'], facts(), {
        eligibleRewardTypes: new Set(['MaxHealthDrop']),
      }),
    ).toBeUndefined();
    // Exact-name priorities never treat the three Path consumables as a family.
    expect(
      oldestSupportedRewardPriority(runProgress, initial, ['SpellDrop'], facts(), {
        eligibleRewardTypes: new Set(['MinorTalentDrop']),
      }),
    ).toBeUndefined();
    expect(
      oldestSupportedRewardPriority(
        runProgress,
        { remainingEntryCounts: initial.remainingEntryCounts.map(() => 0) },
        ['Boon'],
        facts(),
      ),
    ).toBe('Boon');
  });
});

describe('offer and acquisition projections', () => {
  it('records every generic offer without pretending it was acquired', () => {
    const history = applyOfferProjection(
      rewardKernelCatalog,
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      { rewardType: 'MaxHealthDrop' },
      facts([], { runDepthCache: 3 }),
    );
    expect(history.offerHistory).toEqual([{ rewardType: 'MaxHealthDrop' }]);
    expect(history.useRecord).toEqual({});
  });

  it('records Devotion spacing on offer and resolves its remaining god by the god taken', () => {
    const offer = {
      rewardType: 'Devotion',
      payload: {
        kind: 'DevotionPair' as const,
        gods: ['ApolloUpgrade', 'ZeusUpgrade'] as const,
      },
    };
    let history = applyOfferProjection(
      rewardKernelCatalog,
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      offer,
      facts([], { runDepthCache: 12 }),
    );
    expect(history.lastDevotionDepth).toBe(12);
    expect(history.offerHistory).toEqual([offer]);

    const chosen = resolveAcquisitionRole(rewardKernelCatalog, offer, 'lootA', 'beforeCombat');
    const spurned = resolveAcquisitionRole(
      rewardKernelCatalog,
      offer,
      'remainingGod',
      'afterCombat',
      'lootA',
    );
    expect(spurned.acquisition.gameName).toBe('ZeusUpgrade');
    expect(
      resolveAcquisitionRole(rewardKernelCatalog, offer, 'remainingGod', 'afterCombat', 'lootB')
        .acquisition.gameName,
    ).toBe('ApolloUpgrade');
    // Before either god is taken the remaining god is unknown.
    expect(() =>
      resolveAcquisitionRole(rewardKernelCatalog, offer, 'remainingGod', 'afterCombat'),
    ).toThrow(/resolves only once a member is taken/);
    expect([chosen.lifecyclePoint, spurned.lifecyclePoint]).toEqual([
      'beforeCombat',
      'afterCombat',
    ]);
    history = applyConcreteAcquisition(rewardKernelCatalog, history, chosen.acquisition);
    history = applyConcreteAcquisition(rewardKernelCatalog, history, spurned.acquisition);
    expect(history.lootTypeHistory).toEqual({ ApolloUpgrade: 1, ZeusUpgrade: 1 });
    expect(history.traitFacts.upgradableTraitCount).toBe(0);
  });

  it('feeds Devotion offer spacing back into RunDepthCache requirements', () => {
    const requirement = { kind: 'minRoomsSinceEvent', event: 'Devotion', count: 15 } as const;
    const history = applyOfferProjection(
      rewardKernelCatalog,
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      {
        rewardType: 'Devotion',
        payload: {
          kind: 'DevotionPair',
          gods: ['ApolloUpgrade', 'ZeusUpgrade'] as const,
        },
      },
      facts([], { runDepthCache: 12 }),
    );
    const requirementFacts = (runDepthCache: number) =>
      factsWithHistory(facts([], { runDepthCache }), history, new Set()).requirements;

    expect(evaluateRequirement(requirement, requirementFacts(12))).toBe(true);
    expect(evaluateRequirement(requirement, requirementFacts(26))).toBe(false);
    expect(evaluateRequirement(requirement, requirementFacts(27))).toBe(true);
  });

  it('projects Spell as consumable history despite its loot acquisition kind', () => {
    const history = applyConcreteAcquisition(
      rewardKernelCatalog,
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      {
        kind: 'loot',
        gameName: 'SpellDrop',
      },
    );
    expect(history.useRecord).toEqual({ SpellDrop: 1 });
    expect(history.consumableRecord).toEqual({ SpellDrop: 1 });
    expect(history.lootTypeHistory).toEqual({});
  });

  it('starts a new current-room use record without clearing route or biome history', () => {
    const acquired = applyConcreteAcquisition(
      rewardKernelCatalog,
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      {
        kind: 'consumable',
        gameName: 'MaxHealthDrop',
      },
    );
    const nextRoom = beginCurrentRoomRewardHistory(acquired);

    expect(nextRoom.currentRoomUseRecord).toEqual({});
    expect(nextRoom.useRecord).toEqual({ MaxHealthDrop: 1 });
    expect(nextRoom.biomeUseRecord).toEqual({ MaxHealthDrop: 1 });
    expect(nextRoom.consumableRecord).toEqual({ MaxHealthDrop: 1 });
  });

  it('starts a new biome without clearing route-wide reward history', () => {
    const acquired = applyConcreteAcquisition(
      rewardKernelCatalog,
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      {
        kind: 'loot',
        gameName: 'ApolloUpgrade',
      },
    );
    const nextBiome = beginBiomeRewardHistory(acquired);

    expect(nextBiome.currentRoomUseRecord).toEqual({});
    expect(nextBiome.biomeUseRecord).toEqual({});
    expect(nextBiome.lootBiomeRecord).toEqual({});
    expect(nextBiome.useRecord).toEqual({ ApolloUpgrade: 1 });
    expect(nextBiome.lootTypeHistory).toEqual({ ApolloUpgrade: 1 });
    expect(nextBiome.traitFacts.upgradableTraitCount).toBe(0);
  });

  it('keeps the reward-history trait fold neutral without trait acquisitions', () => {
    const baseline = facts();
    expect(baseline.requirements.counters.upgradableTraitCount).toBe(0);
    expect(baseline.requirements.flags).toEqual({
      allSpellInvested: false,
      pendingSpellDrop: false,
    });
  });
});

describe('ordered shop transitions', () => {
  function supportedShopGroupOptionKeys(
    profileKey: 'WorldShop' | 'I_WorldShop' | 'Q_WorldShop',
    groupKey: string,
    enteredBiomes: number,
    routeKey: string,
  ): readonly string[] {
    const profile = rewardKernelCatalog.shops.byKey[profileKey];
    const group = profile?.groups.byKey[groupKey];
    const slotIndex = profile?.slots.values.findIndex((slot) => slot.groupKey === groupKey) ?? -1;
    if (profile === undefined || group === undefined || slotIndex < 0)
      throw new Error(`missing ${profileKey}/${groupKey} Shop group`);
    return group.options.values.flatMap((option) =>
      findShopIndexedGenerationWitnesses(
        rewardKernelCatalog,
        profile,
        slotIndex,
        { rewardType: option.rewardType },
        shopFacts(enteredBiomes, routeKey),
      ).some((witness) => witness.optionKeys[slotIndex] === option.key)
        ? [option.key]
        : [],
    );
  }

  it('withholds the Hermes shrine Spell Drop from Aspect of Selene but not the World Shop one', () => {
    const spellDropSupported = (
      profileKey: 'SurfaceShop' | 'WorldShop',
      groupKey: string,
      equippedAspectKey: string,
    ) => {
      const profile = rewardKernelCatalog.shops.byKey[profileKey]!;
      const slotIndex = profile.slots.values.findIndex((slot) => slot.groupKey === groupKey);
      return findShopIndexedGenerationWitnesses(
        rewardKernelCatalog,
        profile,
        slotIndex,
        { rewardType: 'SpellDrop' },
        facts([], { equippedAspectKey }),
      ).some((witness) => witness.optionKeys[slotIndex] === 'SpellDrop');
    };
    expect(spellDropSupported('SurfaceShop', 'Second', 'BaseSuitAspect')).toBe(true);
    expect(spellDropSupported('SurfaceShop', 'Second', 'SuitHexAspect')).toBe(false);
    expect(spellDropSupported('WorldShop', 'Minor', 'SuitHexAspect')).toBe(true);
  });

  it.each([1, 3])(
    'applies Dream World Shop inventory independently of I/Q ordinal phase (entered biomes=%d)',
    (enteredBiomes) => {
      const ordinaryWorld = supportedShopGroupOptionKeys(
        'WorldShop',
        'MajorNonBoon',
        enteredBiomes,
        'Underworld',
      );
      const dreamWorld = supportedShopGroupOptionKeys(
        'WorldShop',
        'MajorNonBoon',
        enteredBiomes,
        'Dream',
      );
      expect(ordinaryWorld).toEqual(
        expect.arrayContaining(['MetaCardPointsCommonDrop', 'MetaCurrencyDrop', 'GiftDrop']),
      );
      for (const optionKey of ['FireBoost', 'AirBoost', 'EarthBoost', 'WaterBoost'])
        expect(ordinaryWorld).not.toContain(optionKey);
      expect(dreamWorld).toEqual(
        expect.arrayContaining(['FireBoost', 'AirBoost', 'EarthBoost', 'WaterBoost']),
      );
      for (const optionKey of ['MetaCardPointsCommonDrop', 'MetaCurrencyDrop', 'GiftDrop'])
        expect(dreamWorld).not.toContain(optionKey);
      for (const profileKey of ['I_WorldShop', 'Q_WorldShop'] as const) {
        expect(
          supportedShopGroupOptionKeys(profileKey, 'MetaProgress', enteredBiomes, 'Underworld'),
        ).toEqual(['WeaponPointsRareDrop', 'CardUpgradePointsDrop', 'CharonPointsDrop']);
        expect(
          supportedShopGroupOptionKeys(profileKey, 'MetaProgress', enteredBiomes, 'Dream'),
        ).toEqual(['ElementalBoost']);
      }
    },
  );

  it('finds exact WorldShop generation witnesses and keeps distinct Hammer entries', () => {
    const profile = rewardKernelCatalog.shops.byKey.WorldShop!;
    const authored: readonly AuthoredShopOffer[] = [
      {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
        },
      },
      { offer: { rewardType: 'WeaponUpgradeDrop' } },
      { offer: { rewardType: 'MaxManaDrop' } },
    ];
    const witnesses = findShopGenerationWitnesses(rewardKernelCatalog, profile, authored, facts());
    expect(witnesses.map((witness) => witness.optionKeys)).toEqual([
      ['RandomLoot', 'WeaponUpgradeDropEarly', 'MaxManaDrop'],
    ]);
  });

  it('applies declaration-owned option requirements during generation and revalidation', () => {
    const profile = rewardKernelCatalog.shops.byKey.WorldShop!;
    const authored: readonly AuthoredShopOffer[] = [
      {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
        },
      },
      { offer: { rewardType: 'WeaponUpgradeDrop' } },
      { offer: { rewardType: 'MaxManaDrop' } },
    ];
    const additionalRequirements = {
      WeaponUpgradeDropEarly: {
        kind: 'rewardLookupExcludes' as const,
        lookupKey: 'hubRewardLookup',
        rewardType: 'WeaponUpgrade',
      },
    };
    const supportedFacts = facts([], {
      rewardLookups: { hubRewardLookup: new Set() },
      offeredRewardTypes: new Set<string>(),
    });
    const witness = findShopGenerationWitnesses(
      rewardKernelCatalog,
      profile,
      authored,
      supportedFacts,
      additionalRequirements,
    )[0];
    if (witness === undefined) {
      throw new Error('WorldShop lookup witness is missing');
    }
    const blockedFacts = facts([], {
      rewardLookups: { hubRewardLookup: new Set(['WeaponUpgrade']) },
      offeredRewardTypes: new Set<string>(),
    });

    expect(
      assessShopInventory(
        rewardKernelCatalog,
        profile,
        authored,
        blockedFacts,
        additionalRequirements,
      ),
    ).toMatchObject({
      witnesses: [],
      slots: ['complete', 'selectedInvalid', 'complete'],
    });
    expect(
      simulateShopPurchases(
        rewardKernelCatalog,
        profile,
        authored,
        witness,
        [],
        createRewardHistoryState(rewardKernelCatalog, 'mature'),
        blockedFacts,
        additionalRequirements,
      ),
    ).toEqual([]);
    expect(
      evaluateShopPurchaseGateAtSlot(
        profile,
        witness,
        1,
        [0, 1, 2],
        createRewardHistoryState(rewardKernelCatalog, 'mature'),
        blockedFacts,
        additionalRequirements,
      ),
    ).toBeUndefined();
    expect(
      evaluateShopPurchaseGateAtSlot(
        profile,
        witness,
        1,
        [0, 1, 2],
        createRewardHistoryState(rewardKernelCatalog, 'mature'),
        supportedFacts,
        additionalRequirements,
      ),
    ).toBeDefined();
  });

  it.each([
    [1, 'first'],
    [2, 'first'],
    [3, 'second'],
    [4, 'second'],
  ] as const)(
    'filters I and Q World Shop options at entered biome %d to the %s-half domain',
    (enteredBiomes, phase) => {
      const iProfile = rewardKernelCatalog.shops.byKey.I_WorldShop!;
      const qProfile = rewardKernelCatalog.shops.byKey.Q_WorldShop!;
      const iAuthored: readonly AuthoredShopOffer[] =
        phase === 'first'
          ? [
              {
                offer: {
                  rewardType: 'RandomLoot',
                  payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
                },
              },
              { offer: { rewardType: 'MaxHealthDrop' } },
              { offer: { rewardType: 'RoomRewardHealDrop' } },
              {
                offer: {
                  rewardType: 'BlindBoxLoot',
                  payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
                },
              },
              { offer: { rewardType: 'WeaponPointsRareDrop' } },
            ]
          : [
              {
                offer: {
                  rewardType: 'RandomLoot',
                  payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
                },
              },
              { offer: { rewardType: 'MaxHealthDrop' } },
              { offer: { rewardType: 'HealBigDrop' } },
              { offer: { rewardType: 'MaxHealthDropBig' } },
              { offer: { rewardType: 'WeaponPointsRareDrop' } },
            ];
      const qAuthored: readonly AuthoredShopOffer[] =
        phase === 'first'
          ? [
              {
                offer: {
                  rewardType: 'RandomLoot',
                  payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
                },
              },
              {
                offer: {
                  rewardType: 'BlindBoxLoot',
                  payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
                },
              },
              {
                offer: {
                  rewardType: 'RandomLoot',
                  payload: { kind: 'BoonSource', source: 'HestiaUpgrade' },
                },
              },
              { offer: { rewardType: 'RoomRewardHealDrop' } },
              { offer: { rewardType: 'WeaponUpgradeDrop' } },
              { offer: { rewardType: 'WeaponPointsRareDrop' } },
            ]
          : [
              {
                offer: {
                  rewardType: 'RandomLoot',
                  payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
                },
              },
              {
                offer: {
                  rewardType: 'RandomLoot',
                  payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
                },
              },
              { offer: { rewardType: 'HealBigDrop' } },
              { offer: { rewardType: 'HealBigDrop' } },
              { offer: { rewardType: 'MaxHealthDropBig' } },
              { offer: { rewardType: 'WeaponPointsRareDrop' } },
            ];

      const iWitness = findShopGenerationWitnesses(
        rewardKernelCatalog,
        iProfile,
        iAuthored,
        shopFacts(enteredBiomes),
      )[0];
      const qWitness = findShopGenerationWitnesses(
        rewardKernelCatalog,
        qProfile,
        qAuthored,
        shopFacts(enteredBiomes),
      )[0];

      expect(iWitness?.optionKeys).toEqual(
        phase === 'first'
          ? [
              'RandomLoot',
              'MaxHealthDrop',
              'RoomRewardHealDrop',
              'BlindBoxLoot',
              'WeaponPointsRareDrop',
            ]
          : [
              'BoostedRandomLoot',
              'MaxHealthDrop',
              'HealBigDrop',
              'MaxHealthDropBig',
              'WeaponPointsRareDrop',
            ],
      );
      expect(qWitness?.optionKeys).toEqual(
        phase === 'first'
          ? [
              'RandomLoot',
              'BlindBoxLoot',
              'RandomLoot',
              'RoomRewardHealDrop',
              'WeaponUpgradeDrop',
              'WeaponPointsRareDrop',
            ]
          : [
              'RandomLoot',
              'BoostedRandomLoot',
              'HealBigDrop',
              'HealBigDrop',
              'MaxHealthDropBig',
              'WeaponPointsRareDrop',
            ],
      );
      expect(qWitness?.optionKeys[0]).not.toBe(qWitness?.optionKeys[1]);
    },
  );

  it('keeps phase-ineligible offers editable as indexed or joint generation failures', () => {
    const iProfile = rewardKernelCatalog.shops.byKey.I_WorldShop!;
    const iAuthored: readonly AuthoredShopOffer[] = [
      { offer: { rewardType: 'StackUpgradeBig' } },
      { offer: { rewardType: 'MaxHealthDrop' } },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'MaxHealthDropBig' } },
      { offer: { rewardType: 'WeaponPointsRareDrop' } },
    ];
    const earlyUpgradableFacts = facts([], {
      counters: { ...requirementContext().counters, enteredBiomes: 2, upgradableTraitCount: 1 },
    });
    expect(
      assessShopInventory(rewardKernelCatalog, iProfile, iAuthored, earlyUpgradableFacts),
    ).toMatchObject({
      witnesses: [],
      slots: ['selectedInvalid', 'complete', 'selectedInvalid', 'selectedInvalid', 'complete'],
    });

    const qProfile = rewardKernelCatalog.shops.byKey.Q_WorldShop!;
    const qAuthored: readonly AuthoredShopOffer[] = [
      {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
        },
      },
      {
        offer: { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
      },
      {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'HestiaUpgrade' },
        },
      },
      { offer: { rewardType: 'RoomRewardHealDrop' } },
      { offer: { rewardType: 'WeaponUpgradeDrop' } },
      { offer: { rewardType: 'WeaponPointsRareDrop' } },
    ];
    const support = assessShopInventory(rewardKernelCatalog, qProfile, qAuthored, shopFacts(2));
    expect(support).toMatchObject({
      witnesses: [],
      jointlyUnavailable: true,
    });
  });

  it('keeps WorldShop generation support unchanged across entered-biome phase boundaries', () => {
    const profile = rewardKernelCatalog.shops.byKey.WorldShop!;
    const authored: readonly AuthoredShopOffer[] = [
      {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
        },
      },
      { offer: { rewardType: 'MaxHealthDrop' } },
      { offer: { rewardType: 'MaxManaDrop' } },
    ];
    const witnesses = [1, 4].map((enteredBiomes) =>
      assessShopInventory(
        rewardKernelCatalog,
        profile,
        authored,
        shopFacts(enteredBiomes),
      ).witnesses.map((witness) => witness.optionKeys),
    );

    expect(witnesses).toEqual([
      [['RandomLoot', 'MaxHealthDrop', 'MaxManaDrop']],
      [['RandomLoot', 'MaxHealthDrop', 'MaxManaDrop']],
    ]);
  });

  it.each([
    {
      profileKey: 'I_WorldShop',
      authored: [
        {
          offer: {
            rewardType: 'RandomLoot',
            payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
          },
        },
        { offer: { rewardType: 'MaxHealthDrop' } },
        { offer: { rewardType: 'LastStandDrop' } },
        { offer: { rewardType: 'MaxHealthDropBig' } },
        { offer: { rewardType: 'WeaponPointsRareDrop' } },
      ],
      lastStandSlot: 2,
    },
    {
      profileKey: 'Q_WorldShop',
      authored: [
        {
          offer: {
            rewardType: 'RandomLoot',
            payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
          },
        },
        {
          offer: {
            rewardType: 'RandomLoot',
            payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
          },
        },
        { offer: { rewardType: 'HealBigDrop' } },
        { offer: { rewardType: 'LastStandDrop' } },
        { offer: { rewardType: 'MaxHealthDropBig' } },
        { offer: { rewardType: 'WeaponPointsRareDrop' } },
      ],
      lastStandSlot: 3,
    },
  ] as const)(
    'keeps $profileKey LastStand generation and purchase independent of authored DD state',
    ({ profileKey, authored, lastStandSlot }) => {
      const profile = rewardKernelCatalog.shops.byKey[profileKey];
      if (profile === undefined) throw new Error(`missing ${profileKey}`);
      const factsAtShop = facts([], {
        counters: { ...requirementContext().counters, enteredBiomes: 4 },
      });

      expect(
        assessShopInventory(rewardKernelCatalog, profile, authored, factsAtShop).slots,
      ).not.toContain('selectedInvalid');
      const witness = findShopGenerationWitnesses(
        rewardKernelCatalog,
        profile,
        authored,
        factsAtShop,
      )[0];
      if (witness === undefined) throw new Error(`${profileKey} Last Stand witness is missing`);
      expect(
        simulateShopPurchases(
          rewardKernelCatalog,
          profile,
          authored,
          witness,
          [lastStandSlot],
          createRewardHistoryState(rewardKernelCatalog, 'mature'),
          factsAtShop,
        ),
      ).toHaveLength(1);
      expect(
        simulateShopPurchases(
          rewardKernelCatalog,
          profile,
          authored,
          witness,
          [lastStandSlot],
          createRewardHistoryState(rewardKernelCatalog, 'mature'),
          factsAtShop,
        ),
      ).toHaveLength(1);
    },
  );

  it('rejects a generation witness that does not support the authored shop offers', () => {
    const profile = rewardKernelCatalog.shops.byKey.WorldShop!;
    const authored: readonly AuthoredShopOffer[] = [
      {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
        },
      },
      { offer: { rewardType: 'WeaponUpgradeDrop' } },
      { offer: { rewardType: 'MaxManaDrop' } },
    ];
    const witness = findShopGenerationWitnesses(rewardKernelCatalog, profile, authored, facts())[0];
    if (witness === undefined) {
      throw new Error('WorldShop witness is missing');
    }
    const mismatched: readonly AuthoredShopOffer[] = [
      authored[0]!,
      authored[1]!,
      { offer: { rewardType: 'MaxHealthDrop' } },
    ];
    expect(
      simulateShopPurchases(
        rewardKernelCatalog,
        profile,
        mismatched,
        witness,
        [],
        createRewardHistoryState(rewardKernelCatalog, 'mature'),
        facts(),
      ),
    ).toEqual([]);
  });

  it('revalidates generation witnesses against the authoritative initial history', () => {
    const profile = rewardKernelCatalog.shops.byKey.WorldShop!;
    const authored: readonly AuthoredShopOffer[] = [
      {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'HestiaUpgrade' },
        },
      },
      { offer: { rewardType: 'WeaponUpgradeDrop' } },
      { offer: { rewardType: 'MaxManaDrop' } },
    ];
    const staleFacts = facts();
    const witness = findShopGenerationWitnesses(
      rewardKernelCatalog,
      profile,
      authored,
      staleFacts,
    )[0];
    if (witness === undefined) {
      throw new Error('stale WorldShop witness is missing');
    }
    const cappedSources = ['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade', 'ZeusUpgrade'];
    expect(
      simulateShopPurchases(
        rewardKernelCatalog,
        profile,
        authored,
        witness,
        [],
        historyFromSources(cappedSources),
        staleFacts,
      ),
    ).toEqual([]);
  });

  it('enforces exact ordinary and Boosted Boon identities for the two-offer Q group', () => {
    const profile = rewardKernelCatalog.shops.byKey.Q_WorldShop!;
    const authored: readonly AuthoredShopOffer[] = [
      {
        optionKey: 'RandomLoot',
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
        },
      },
      {
        optionKey: 'BoostedRandomLoot',
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
        },
      },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'MaxHealthDropBig' } },
      { offer: { rewardType: 'WeaponPointsRareDrop' } },
    ];
    const witnesses = findShopGenerationWitnesses(
      rewardKernelCatalog,
      profile,
      authored,
      shopFacts(4),
    );
    expect(witnesses).toHaveLength(1);
    expect(witnesses.map((witness) => witness.optionKeys.slice(0, 2))).toEqual([
      ['RandomLoot', 'BoostedRandomLoot'],
    ]);
  });

  it('distinguishes a jointly unavailable Q group from unsupported individual slots', () => {
    const profile = rewardKernelCatalog.shops.byKey.Q_WorldShop!;
    const authored: readonly AuthoredShopOffer[] = [
      {
        offer: {
          rewardType: 'BlindBoxLoot',
          payload: { kind: 'BoonSource', source: 'ApolloUpgrade' },
        },
      },
      {
        offer: {
          rewardType: 'BlindBoxLoot',
          payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
        },
      },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'MaxHealthDropBig' } },
      { offer: { rewardType: 'WeaponPointsRareDrop' } },
    ];

    const support = assessShopInventory(rewardKernelCatalog, profile, authored, shopFacts(4));

    expect(support.witnesses).toEqual([]);
    expect(support.slots.every((slot) => slot === 'complete')).toBe(true);
    expect(support.jointlyUnavailable).toBe(true);
    expect(support.repeatedSlots).toEqual([{ slotIndex: 1, repeatsSlotIndex: 0 }]);
  });

  it('executes the one exact authored purchase order', () => {
    const profile = rewardKernelCatalog.shops.byKey.Q_WorldShop!;
    const authored: readonly AuthoredShopOffer[] = [
      { offer: { rewardType: 'MaxHealthDrop' } },
      { offer: { rewardType: 'MaxManaDrop' } },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'MaxHealthDropBig' } },
      { offer: { rewardType: 'WeaponPointsRareDrop' } },
    ];
    const baseFacts = shopFacts(4);
    const witness = findShopGenerationWitnesses(
      rewardKernelCatalog,
      profile,
      authored,
      baseFacts,
    )[0];
    if (witness === undefined) {
      throw new Error('Q shop witness is missing');
    }
    const results = simulateShopPurchases(
      rewardKernelCatalog,
      profile,
      authored,
      witness,
      [0, 1],
      createRewardHistoryState(rewardKernelCatalog, 'mature'),
      baseFacts,
    );
    expect(results).toHaveLength(1);
    expect(results[0]?.entryOrder).toEqual([0, 1]);
    expect(results[0]?.acquisitions).toEqual([
      expect.objectContaining({
        slotIndex: 0,
        event: expect.objectContaining({
          acquisition: { kind: 'consumable', gameName: 'MaxHealthDrop' },
        }),
      }),
      expect.objectContaining({
        slotIndex: 1,
        event: expect.objectContaining({
          acquisition: { kind: 'consumable', gameName: 'MaxManaDrop' },
        }),
      }),
    ]);
    expect(results[0]?.history.consumableRecord).toEqual({
      MaxHealthDrop: 1,
      MaxManaDrop: 1,
    });
  });

  it('does not rescue an invalid authored order with another purchase permutation', () => {
    const profile = rewardKernelCatalog.shops.byKey.Q_WorldShop!;
    const initialSources = ['AphroditeUpgrade', 'ApolloUpgrade', 'AresUpgrade'];
    const authored: readonly AuthoredShopOffer[] = [
      {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'HestiaUpgrade' },
        },
      },
      {
        offer: {
          rewardType: 'BlindBoxLoot',
          payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
        },
      },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'HealBigDrop' } },
      { offer: { rewardType: 'MaxHealthDropBig' } },
      { offer: { rewardType: 'WeaponPointsRareDrop' } },
    ];
    const baseFacts = facts(initialSources, {
      counters: { ...requirementContext().counters, enteredBiomes: 4 },
    });
    const witnesses = findShopGenerationWitnesses(
      rewardKernelCatalog,
      profile,
      authored,
      baseFacts,
    );
    expect(witnesses).not.toHaveLength(0);
    const rejectedHistory = applyConcreteAcquisition(
      rewardKernelCatalog,
      historyFromSources(initialSources),
      { kind: 'resource', gameName: 'GiftDrop' },
    );
    const rejectedOrder = simulateShopPurchases(
      rewardKernelCatalog,
      profile,
      authored,
      witnesses[0]!,
      [0, 1],
      rejectedHistory,
      baseFacts,
    );
    const results = simulateShopPurchases(
      rewardKernelCatalog,
      profile,
      authored,
      witnesses[0]!,
      [1, 0],
      historyFromSources(initialSources),
      baseFacts,
    );
    expect(rejectedOrder).toEqual([]);
    expect(rejectedHistory.lastRewardRecreation?.offer.rewardType).toBe('GiftDrop');
    expect(results).toHaveLength(1);
    expect(results[0]?.entryOrder).toEqual([1, 0]);
    expect(results[0]?.acquisitions.map((acquisition) => acquisition.event.role)).toEqual([
      'box',
      'hiddenSource',
      'source',
    ]);
    expect(results[0]?.history.lootTypeHistory).toMatchObject({
      ZeusUpgrade: 1,
      HestiaUpgrade: 1,
    });
    expect(results[0]?.history.consumableRecord).toMatchObject({ BlindBoxLoot: 1 });
  });
});

describe('Shop inventory assessment with valid emptiness', () => {
  const profile = rewardKernelCatalog.shops.byKey.I_WorldShop!;
  const secondHalf = facts([], {
    counters: { ...requirementContext().counters, enteredBiomes: 4, upgradableTraitCount: 1 },
  });
  const mature: readonly AuthoredShopOffer[] = [
    { optionKey: 'StackUpgradeBig', offer: { rewardType: 'StackUpgradeBig' } },
    { optionKey: 'MaxHealthDrop', offer: { rewardType: 'MaxHealthDrop' } },
    { optionKey: 'HealBigDrop', offer: { rewardType: 'HealBigDrop' } },
    { optionKey: 'MaxHealthDropBig', offer: { rewardType: 'MaxHealthDropBig' } },
    { optionKey: 'WeaponPointsRareDrop', offer: { rewardType: 'WeaponPointsRareDrop' } },
  ];
  /** Closes every option of one group, as a closed first-run profile would. */
  const closedGroup = (groupKey: string) =>
    Object.fromEntries(
      profile.groups.byKey[groupKey]!.options.values.map((option) => [
        option.key,
        { kind: 'counterRange' as const, axis: 'biomeDepthCache' as const, range: { min: 999 } },
      ]),
    );
  const withSlot = (index: number, offer: AuthoredShopOffer | null) =>
    mature.map((candidate, candidateIndex) => (candidateIndex === index ? offer : candidate));

  it('keeps the mature five-item inventory complete with no empty slot', () => {
    const assessment = assessShopInventory(rewardKernelCatalog, profile, mature, secondHalf);
    expect(assessment.slots).toEqual(Array(5).fill('complete'));
    expect(assessment.witnesses).toEqual([
      {
        optionKeys: [
          'StackUpgradeBig',
          'MaxHealthDrop',
          'HealBigDrop',
          'MaxHealthDropBig',
          'WeaponPointsRareDrop',
        ],
      },
    ]);
  });

  it('treats an unset slot of a trailing group with zero eligible options as validly empty', () => {
    const assessment = assessShopInventory(
      rewardKernelCatalog,
      profile,
      withSlot(4, null),
      secondHalf,
      closedGroup('MetaProgress'),
    );
    expect(assessment.slots).toEqual([
      'complete',
      'complete',
      'complete',
      'complete',
      'validEmpty',
    ]);
    expect(assessment.witnesses.map((witness) => witness.optionKeys)).toEqual([
      ['StackUpgradeBig', 'MaxHealthDrop', 'HealBigDrop', 'MaxHealthDropBig', null],
    ]);
  });

  it('binds a later purchase to its declared slot past an empty middle group', () => {
    const history = createRewardHistoryState(rewardKernelCatalog, 'mature');
    const generationFacts = factsWithHistory(secondHalf, history, new Set());
    const authored = withSlot(2, null).map((offer, index) =>
      index === 0
        ? {
            optionKey: 'BoostedRandomLoot',
            offer: {
              rewardType: 'RandomLoot',
              payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
            },
          }
        : offer,
    );
    const assessment = assessShopInventory(
      rewardKernelCatalog,
      profile,
      authored,
      generationFacts,
      closedGroup('Survival'),
    );
    expect(assessment.slots).toEqual([
      'complete',
      'complete',
      'validEmpty',
      'complete',
      'complete',
    ]);
    const witness = assessment.witnesses[0]!;
    expect(witness.optionKeys[2]).toBeNull();
    const purchase = (entryOrder: readonly number[]) =>
      simulateShopPurchases(
        rewardKernelCatalog,
        profile,
        authored,
        witness,
        entryOrder,
        history,
        secondHalf,
        closedGroup('Survival'),
      );
    expect(purchase([3])[0]?.acquisitions).toEqual([
      expect.objectContaining({
        slotIndex: 3,
        optionKey: 'MaxHealthDropBig',
        event: expect.objectContaining({
          acquisition: { kind: 'consumable', gameName: 'MaxHealthDropBig' },
        }),
      }),
    ]);
    expect(purchase([2])).toEqual([]);
  });

  it('keeps an unset slot of an eligible group incomplete', () => {
    const assessment = assessShopInventory(
      rewardKernelCatalog,
      profile,
      withSlot(4, null),
      secondHalf,
    );
    expect(assessment.slots[4]).toBe('incomplete');
    expect(assessment.witnesses).toEqual([]);
    expect(assessment.jointlyUnavailable).toBe(false);
  });

  it('retains a selected item in an empty group as invalid rather than empty', () => {
    const assessment = assessShopInventory(
      rewardKernelCatalog,
      profile,
      mature,
      secondHalf,
      closedGroup('MetaProgress'),
    );
    expect(assessment.slots[4]).toBe('selectedInvalid');
    expect(assessment.witnesses).toEqual([]);
    expect(assessment.jointlyUnavailable).toBe(false);
  });

  it('completes an empty group existentially but still fills an eligible unset slot', () => {
    const fixed = (index: number) =>
      withSlot(index, null).map((offer, slot) => (slot === 1 ? null : offer));
    const emptyGroup = findShopPartialAuthoredGenerationWitnesses(
      rewardKernelCatalog,
      profile,
      fixed(4),
      secondHalf,
      closedGroup('MetaProgress'),
    );
    expect(emptyGroup.length).toBeGreaterThan(0);
    expect(emptyGroup.every((witness) => witness.optionKeys[4] === null)).toBe(true);
    expect(emptyGroup.every((witness) => witness.optionKeys[1] !== null)).toBe(true);

    const eligible = findShopPartialAuthoredGenerationWitnesses(
      rewardKernelCatalog,
      profile,
      fixed(4),
      secondHalf,
    );
    expect(eligible.length).toBeGreaterThan(0);
    expect(eligible.every((witness) => witness.optionKeys[4] !== null)).toBe(true);
    expect(
      findShopIndexedGenerationWitnesses(
        rewardKernelCatalog,
        profile,
        4,
        { rewardType: 'WeaponPointsRareDrop' },
        secondHalf,
        closedGroup('MetaProgress'),
      ),
    ).toEqual([]);
  });
});
