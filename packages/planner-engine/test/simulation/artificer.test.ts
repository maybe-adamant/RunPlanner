import { catalog } from '@run-planner/hades2-catalog';
import {
  acquisitionSiteStorageKey,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createIncomingRewardAddress,
  createLevelResolutionAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createDefaultAuthoredHexTree,
  createTraitOfferAddress,
  createRouteStartKeepsakeSelectionAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  parseArtificerReplacementEntryKey,
  roomActionKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  semanticAddressKey,
  seaStarDuplicateSiteKey,
} from '@run-planner/engine/authored-project';
import {
  applyConcreteAcquisition,
  factsWithHistory,
  type ResolvedRewardOffer,
  type RewardKernelFacts,
} from '@run-planner/engine/reward-kernel';
import { describe, expect, it } from 'vitest';
import {
  applyProjectCommand,
  type ProjectCommand,
  type ProjectDocument,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  levelResolutionCandidateForProjectEvaluationAssembly,
  settleProjectEdit,
  simulateProjectAssembly,
  spawnedLootForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { loadDreamHeraArtificerEchoCheckpoint } from '@run-planner/test-fixtures/checkpoints/dream';
import { loadSurfaceScheduledLifecycleCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  authorTestTraitsAndRequiredItems,
  placeTestLivePickup,
  placeTestLivePickupsAtSite,
  procTestSeaStar,
  replaceTestPlacedItem,
  supportedTraitOffer,
} from '@run-planner/test-fixtures/shared';
import {
  authorTestArtificerReplacement,
  createCompleteFGProject,
  goldenFBiome,
  goldenFOccurrenceId,
} from '@run-planner/test-fixtures/underworld';

import { createDefaultRouteLoadout } from '../../src/authored-project/loadout';
import {
  liveRoomForProjectEvaluationAssembly,
  liveVerbsAtPositionForProjectEvaluationAssembly,
} from '../../src/simulation/evaluation/live-room';
import { createUnresolvedAcquisitionRewardState } from '../../src/authored-project/traits/state';
import {
  artificerStatus,
  createArcanaFearState,
  promoteArcana,
} from '../../src/simulation/arcana-fear';
import { initializeTestRewardBranchForRoute } from '../support/arcana-fear';
import {
  assessArtificerConversion,
  assessSeaStarDuplication,
  assessTimePieceConversion,
} from '../../src/simulation/rewards/acquisition/conversions';
import {
  settleArtificerReplacementAcquisition,
  settleOwnedAcquisitionSite,
  settlePickupAcquisitionSite,
} from '../../src/simulation/rewards/acquisition/site-settlement';
import type { RewardBranchState } from '../../src/simulation/rewards/branch-primitives';
import { createAcquisitionConversionCandidateArtifacts } from '../../src/simulation/rewards/acquisition/artifacts';
import { mergeRewardFindingEmissions } from '../../src/simulation/rewards/findings';
import {
  forfeitPreviews,
  settleRewardSpawn,
} from '../../src/simulation/rewards/biome/offer-lifecycle/spawned-trait-offers';
import { createTraitHistoryState } from '../../src/simulation/traits';
import { installHexTree } from '../../src/simulation/hex-progress';
import {
  derivedPickupProperties,
  placedPickupProperties,
  producerDropProperties,
} from '../../src/authored-project/acquisition/pickup-properties';

const biome = createBiomeAddress('Underworld', 'H');
const loadout = createDefaultRouteLoadout(catalog);
const artificerLoadout = Object.freeze({
  ...loadout,
  manualArcanaKeys: Object.freeze(['MetaToRunUpgrade']),
});

function facts(enteredBiomes = 3): RewardKernelFacts {
  return {
    requirements: {
      routeKey: 'Underworld',
      counters: {
        biomeDepthCache: 1,
        biomeEncounterDepth: 1,
        encounterDepth: 1,
        enteredBiomes,
        upgradableTraitCount: 0,
      },
      records: { biomeUseRecord: {}, lootTypeHistory: {}, roomsEntered: {}, useRecord: {} },
      currentRoomShopOptionNames: new Set(),
      currentRoomRewardType: undefined,
      currentRoomStructuralTags: [],
      rewardLookups: {},
      offeredRewardTypes: new Set<string>(),
      runDepthCache: 1,
      lastEventRunDepthCaches: {},
      recentEncounterEnvelopeSlots: [],
      offeredExitCount: 1,
      currentBatchRoomGameNames: [],
      clockwork: undefined,
      flags: { allSpellInvested: false, pendingSpellDrop: false },
    },
  };
}

function replacement(
  rewardType:
    'MaxHealthDrop' | 'MaxManaDrop' | 'RoomMoneyDrop' | 'WeaponUpgrade' | 'Boon' | 'HermesUpgrade',
) {
  const offer =
    rewardType === 'Boon'
      ? { rewardType, payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' } }
      : { rewardType };
  const unresolved = createUnresolvedAcquisitionRewardState(
    catalog,
    offer,
    {
      kind: 'producerLifecycle',
      key: 'RoomReward',
    },
    'Underworld',
  );
  return rewardType === 'Boon'
    ? Object.freeze({
        ...unresolved,
        traitOffersByAcquisitionRole: Object.freeze({
          ...unresolved.traitOffersByAcquisitionRole,
          source: Object.freeze({
            kind: 'traits' as const,
            giverKey: 'Apollo',
            options: Object.freeze([
              { traitKey: 'ApolloWeaponBoon', rarity: 'Common' as const },
              { traitKey: 'ApolloSpecialBoon', rarity: 'Common' as const },
              { traitKey: 'ApolloCastBoon', rarity: 'Common' as const },
            ] as const),
            selectedOptionKey: 'option1' as const,
          }),
        }),
      })
    : unresolved;
}

function settleOrdinaryBoon(
  branch: RewardBranchState | undefined,
  index: number,
  traitKey: 'ApolloWeaponBoon' | 'ApolloSpecialBoon',
) {
  const occurrenceId = createOccurrenceId(`ordinary-forfeit-${index}`);
  const origin = createIncomingRewardAddress(biome, occurrenceId);
  const siteOwner = createOccurrenceAddress(biome, occurrenceId);
  const offer = {
    rewardType: 'Boon' as const,
    payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
  };
  const reward = createUnresolvedAcquisitionRewardState(
    catalog,
    offer,
    {
      kind: 'producerLifecycle',
      key: 'RoomReward',
    },
    'Underworld',
  );
  const findings = new Map();
  const settled = settleOwnedAcquisitionSite(
    catalog,
    branch,
    {
      siteOwner,
      pointKey: 'roomRewardPickup',
      entryKey: 'source',
      historySequence: index + 1,
      source: {
        origin,
        offer,
        producerLifecycleKey: 'RoomReward',
        properties: placedPickupProperties({ kind: 'drop' }),
        presentsMaterializedScreen: true,
        roomRewardForfeitEligible: true,
        traitOffersByAcquisitionRole: Object.freeze({
          source: Object.freeze({
            kind: 'traits' as const,
            giverKey: 'Apollo',
            options: Object.freeze([
              { traitKey, rarity: 'Common' as const },
              {
                traitKey:
                  traitKey === 'ApolloWeaponBoon' ? 'ApolloSpecialBoon' : 'ApolloWeaponBoon',
                rarity: 'Common' as const,
              },
              { traitKey: 'ApolloCastBoon', rarity: 'Common' as const },
            ] as const),
            selectedOptionKey: 'option1' as const,
          }),
        }),
        dispositionByAcquisitionRole: reward.dispositionByAcquisitionRole,
        traitContext: {},
      },
    },
    (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
  );
  mergeRewardFindingEmissions(findings, settled.findingEmissions);
  return Object.freeze({ settled, findings, origin });
}

function initialBranch(forfeit = false): RewardBranchState {
  const arcanaFear = createArcanaFearState(catalog, {
    ...artificerLoadout,
    fearRanks: Object.freeze({
      ...artificerLoadout.fearRanks,
      ...(forfeit ? { BoonSkipShrineUpgrade: 1 } : {}),
    }),
  });
  return initializeTestRewardBranchForRoute(
    undefined,
    arcanaFear,
    catalog,
    catalog.defaultStartingKeepsakeKey,
  );
}

function withSeaStarAndTimePiece(branch: RewardBranchState): RewardBranchState {
  return Object.freeze({
    ...branch,
    state: Object.freeze({
      ...branch.state,
      keepsakes: Object.freeze({
        ...branch.state.keepsakes,
        fatedStatus: 'Fated' as const,
        timePiece: Object.freeze({ remainingCharges: 1 }),
      }),
      traitHistory: Object.freeze({
        ...createTraitHistoryState(),
        equippedTraits: Object.freeze({
          DoubleRewardBoon: Object.freeze({
            traitKey: 'DoubleRewardBoon',
            giverKey: 'Poseidon',
            providerKind: 'olympian' as const,
            rarity: 'Common' as const,
            sourceRole: 'selection' as const,
          }),
        }),
      }),
    }),
  });
}

function convert(
  branch: RewardBranchState | undefined,
  index: number,
  rewardType: Parameters<typeof replacement>[0],
  deferArtificerReplacement = false,
  enteredBiomes = 3,
) {
  const occurrenceId = createOccurrenceId(`artificer-${index}`);
  const origin = createIncomingRewardAddress(biome, occurrenceId);
  const siteOwner = createOccurrenceAddress(biome, occurrenceId);
  const sourceReward = createUnresolvedAcquisitionRewardState(
    catalog,
    { rewardType: 'GiftDrop' },
    { kind: 'producerLifecycle', key: 'RoomReward' },
    'Underworld',
  );
  const authored = Object.freeze({
    ...sourceReward,
    dispositionByAcquisitionRole: Object.freeze({
      self: Object.freeze({ kind: 'artificer' as const }),
    }),
  });
  const replacementReward = replacement(rewardType);
  const replacementSite = artificerAcquisitionSite(siteOwner, origin);
  const findings = new Map();
  const generated = settleOwnedAcquisitionSite(
    catalog,
    branch,
    {
      siteOwner,
      pointKey: 'roomRewardPickup',
      entryKey: 'self',
      historySequence: index + 1,
      source: {
        origin,
        offer: authored.offer,
        producerLifecycleKey: 'RoomReward',
        properties: placedPickupProperties({ kind: 'drop' }),
        presentsMaterializedScreen: true,
        dispositionByAcquisitionRole: authored.dispositionByAcquisitionRole,
        artificerReplacementByAcquisitionRole: Object.freeze({ self: replacementReward }),
        artificerReplacementSiteByAcquisitionRole: Object.freeze({ self: replacementSite }),
        traitContext: {},
      },
      deferArtificerReplacement: true,
    },
    (state) => factsWithHistory(facts(enteredBiomes), state.rewardHistory, new Set()),
  );
  mergeRewardFindingEmissions(findings, generated.findingEmissions);
  const product = deferArtificerReplacement
    ? generated
    : settleArtificerReplacementAcquisition(catalog, generated.branch, {
        siteOwner: replacementSite.owner,
        pointKey: replacementSite.pointKey,
        sourceEntryKey: semanticAddressKey(origin),
        sourceOrigin: origin,
        sourceReward: authored,
        sourceProperties: placedPickupProperties({ kind: 'drop' }),
        replacement: replacementReward,
        acquisitionRole: 'self',
        participation: 'mandatory',
        historySequence: index + 1,
        facts: (state) => factsWithHistory(facts(enteredBiomes), state.rewardHistory, new Set()),
        presentsMaterializedScreen: true,
        traitContext: {},
      });
  if (!deferArtificerReplacement) mergeRewardFindingEmissions(findings, product.findingEmissions);
  return {
    authored,
    findings,
    origin,
    product,
    replacement: replacementReward,
    replacementSite,
    siteOwner,
  };
}

describe('The Artificer', () => {
  it('records the exact Sea Star proc or no-proc result on its normal source event', () => {
    const occurrenceId = createOccurrenceId('sea-star-execution-result');
    const origin = createIncomingRewardAddress(biome, occurrenceId);
    const siteOwner = createOccurrenceAddress(biome, occurrenceId);
    const source = {
      origin,
      offer: Object.freeze({ rewardType: 'GiftDrop' }),
      producerLifecycleKey: 'RoomReward',
      properties: placedPickupProperties({ kind: 'drop' }),
      presentsMaterializedScreen: false,
      dispositionByAcquisitionRole: Object.freeze({
        self: Object.freeze({ kind: 'normal' as const }),
      }),
    };
    const settle = (procced: boolean) =>
      settleOwnedAcquisitionSite(
        catalog,
        withSeaStarAndTimePiece(initialBranch()),
        {
          siteOwner,
          pointKey: 'roomRewardPickup',
          entryKey: 'self',
          historySequence: 1,
          source,
          ...(procced
            ? {
                authoredSeaStarDuplicateSiteKeys: new Set([
                  seaStarDuplicateSiteKey(createAcquisitionRoleAddress(origin, 'self')),
                ]),
              }
            : {}),
        },
        (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
      );
    expect(
      settle(false).branch?.events.find((event) => event.kind === 'concreteAcquisition'),
    ).toMatchObject({
      seaStarResult: { kind: 'noProc' },
    });
    expect(
      settle(true).branch?.events.find((event) => event.kind === 'concreteAcquisition'),
    ).toMatchObject({
      seaStarResult: { kind: 'proc' },
    });
  });

  it('keeps Sea Star eligibility at the exact normal duplicate-capable source frontier', () => {
    const base = initialBranch();
    const branch = Object.freeze({
      ...base!,
      state: Object.freeze({
        ...base!.state,
        traitHistory: Object.freeze({
          ...createTraitHistoryState(),
          equippedTraits: Object.freeze({
            DoubleRewardBoon: Object.freeze({
              traitKey: 'DoubleRewardBoon',
              giverKey: 'Poseidon',
              providerKind: 'olympian' as const,
              rarity: 'Common' as const,
              sourceRole: 'selection',
            }),
          }),
        }),
      }),
    });
    const source = (
      rewardType: string,
      disposition: 'normal' | 'timePiece' | 'artificer' = 'normal',
      role = 'self',
      placed: 'drop' | 'purchase' = 'drop',
    ) =>
      Object.freeze({
        origin: createIncomingRewardAddress(biome, createOccurrenceId(`sea-star-${rewardType}`)),
        offer: Object.freeze({ rewardType }),
        producerLifecycleKey: 'RoomReward',
        properties: placedPickupProperties({ kind: placed }),
        presentsMaterializedScreen: false,
        dispositionByAcquisitionRole: Object.freeze({
          [role]: Object.freeze({ kind: disposition }),
        }),
      });
    const resolution = Object.freeze({ role: 'self', lifecyclePoint: 'roomRewardPickup' as const });

    expect(assessSeaStarDuplication(catalog, branch, source('GiftDrop'), resolution)).toMatchObject(
      {
        supported: true,
      },
    );
    expect(
      [branch, base!].map((candidate) =>
        assessSeaStarDuplication(catalog, candidate, source('GiftDrop'), resolution),
      ),
    ).toMatchObject([{ supported: true }, { supported: false }]);
    expect(
      assessSeaStarDuplication(catalog, branch, source('GiftDrop', 'timePiece'), resolution),
    ).toMatchObject({ supported: false, evidence: { normalDisposition: false } });
    expect(
      assessSeaStarDuplication(catalog, branch, source('GiftDrop', 'artificer'), resolution),
    ).toMatchObject({ supported: false, evidence: { normalDisposition: false } });
    expect(
      assessSeaStarDuplication(
        catalog,
        branch,
        source('StackUpgrade', 'normal', 'self', 'purchase'),
        resolution,
      ),
    ).toMatchObject({ supported: false, evidence: { instanceProvenance: 'paid' } });
    expect(
      assessSeaStarDuplication(
        catalog,
        branch,
        Object.freeze({
          ...source('Boon', 'normal', 'source'),
          offer: Object.freeze({
            rewardType: 'Boon',
            payload: Object.freeze({ kind: 'BoonSource', source: 'AphroditeUpgrade' }),
          }),
        }),
        Object.freeze({ role: 'source', lifecyclePoint: 'roomRewardPickup' as const }),
      ),
    ).toMatchObject({ supported: false, evidence: { canDuplicate: false } });
    expect(
      assessSeaStarDuplication(
        catalog,
        branch,
        Object.freeze({
          ...source('GiftDrop'),
          properties: placedPickupProperties({ kind: 'drop', encounterUnduplicable: true }),
        }),
        resolution,
      ),
    ).toMatchObject({ supported: false, evidence: { blocksSeaStarDuplication: true } });
  });

  it('settles the retained Sea Star object as its own optional second pickup and blocks recursion', () => {
    const occurrenceId = createOccurrenceId('sea-star-retained');
    const siteOwner = createOccurrenceAddress(biome, occurrenceId);
    const sourceOwner = createIncomingRewardAddress(biome, occurrenceId);
    const site = createAcquisitionSiteAddress(siteOwner, 'seaStarDuplicate:test:self');
    const retained = createUnresolvedAcquisitionRewardState(
      catalog,
      { rewardType: 'GiftDrop' },
      { kind: 'producerLifecycle', key: 'RoomReward' },
      'Underworld',
    );
    const product = settlePickupAcquisitionSite(catalog, initialBranch(), {
      siteOwner,
      site,
      entries: Object.freeze({ seaStarDuplicate: retained }),
      order: Object.freeze(['seaStarDuplicate']),
      presentsMaterializedScreen: false,
      producerLifecycleKey: 'RoomReward',
      producerByEntryKey: Object.freeze({
        seaStarDuplicate: Object.freeze({
          kind: 'seaStarDuplicate',
          sourceOwner,
          sourceRole: 'self',
        }),
      }),
      requiredEntryKeys: new Set(),
      entryProperties: () =>
        derivedPickupProperties('seaStarSameObject', placedPickupProperties({ kind: 'drop' })),
      historySequence: 1,
      facts: (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
    });
    expect(product.entries[0]?.participation).toBe('optional');
    expect(product.branch?.state.rewardHistory.consumableRecord.GiftDrop).toBe(1);
    expect(product.roleFrontiers?.[0]?.source.properties.seaStar).toBe(false);
    expect(product.branch?.events).toContainEqual(
      expect.objectContaining({
        kind: 'concreteAcquisition',
        source: expect.objectContaining({
          producer: { kind: 'seaStarDuplicate', sourceOwner, sourceRole: 'self' },
        }),
      }),
    );
  });

  it('settles a picked Sea Star-recreated Path reward through the shared concrete acquisition', () => {
    const occurrenceId = createOccurrenceId('sea-star-talent-duplicate');
    const siteOwner = createOccurrenceAddress(biome, occurrenceId);
    const site = createAcquisitionSiteAddress(siteOwner, 'seaStarDuplicate:talent:self');
    const retained = createUnresolvedAcquisitionRewardState(
      catalog,
      { rewardType: 'TalentDrop' },
      { kind: 'producerLifecycle', key: 'RoomReward' },
      'Underworld',
    );
    const initial = initialBranch();
    const product = settlePickupAcquisitionSite(
      catalog,
      installHexTree(
        catalog,
        initial!,
        'SpellPolymorphTrait',
        createDefaultAuthoredHexTree(catalog, 'SpellPolymorphTrait'),
      ),
      {
        siteOwner,
        site,
        entries: Object.freeze({
          seaStarDuplicate: Object.freeze({
            ...retained,
            hexActivationsByAcquisitionRole: { self: { selectedNodeKeys: ['1:2', '1:4', '2:2'] } },
          }),
        }),
        order: Object.freeze(['seaStarDuplicate']),
        presentsMaterializedScreen: false,
        producerLifecycleKey: 'RoomReward',
        requiredEntryKeys: new Set(),
        entryProperties: () =>
          derivedPickupProperties('seaStarSameObject', placedPickupProperties({ kind: 'drop' })),
        historySequence: 1,
        facts: (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
      },
    );
    expect(product.entries[0]?.participation).toBe('optional');
    expect(product.branch?.state.hexProgress).toMatchObject({
      bankedPathPoints: 0,
      investedNodeKeys: ['1:2', '1:4', '2:2'],
    });
  });

  it('keeps a Sea Star-retained Buried Treasure Bones pickup on its parent lifecycle', () => {
    const occurrenceId = createOccurrenceId('sea-star-buried-bones');
    const siteOwner = createOccurrenceAddress(biome, occurrenceId);
    const site = createAcquisitionSiteAddress(siteOwner, 'seaStarDuplicate:buried-bones:self');
    const retained = createUnresolvedAcquisitionRewardState(
      catalog,
      { rewardType: 'MetaCurrencyDrop' },
      { kind: 'producerLifecycle', key: 'GeneratedTraitPickup' },
      'Underworld',
    );
    const product = settlePickupAcquisitionSite(catalog, initialBranch(), {
      siteOwner,
      site,
      entries: Object.freeze({ seaStarDuplicate: retained }),
      order: Object.freeze(['seaStarDuplicate']),
      presentsMaterializedScreen: false,
      producerLifecycleKey: 'GeneratedTraitPickup',
      requiredEntryKeys: new Set(),
      // The copy carries Buried Treasure's drop, which its spawn bars from the Artificer.
      entryProperties: () =>
        derivedPickupProperties(
          'seaStarSameObject',
          producerDropProperties(catalog, 'GeneratedTraitPickup', 'MetaCurrencyDrop'),
        ),
      historySequence: 1,
      facts: (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
    });
    const frontier = product.roleFrontiers?.[0];
    if (frontier === undefined) throw new Error('missing retained Bones role frontier');
    expect(frontier.source.producerLifecycleKey).toBe('GeneratedTraitPickup');
    expect(
      assessArtificerConversion(catalog, frontier.beforeRole!, frontier.source, {
        role: frontier.address.acquisitionRole,
        lifecyclePoint: frontier.lifecyclePoint,
      }),
    ).toMatchObject({ supported: false, evidence: { blocksArtificerConversion: true } });
    const timePieceBranch = Object.freeze({
      ...frontier.beforeRole!,
      state: Object.freeze({
        ...frontier.beforeRole!.state,
        keepsakes: Object.freeze({
          ...frontier.beforeRole!.state.keepsakes,
          fatedStatus: 'Fated' as const,
          timePiece: Object.freeze({ remainingCharges: 1 }),
        }),
      }),
    });
    expect(
      assessTimePieceConversion(
        catalog,
        timePieceBranch,
        frontier.source,
        frontier.address.acquisitionRole,
        frontier.lifecyclePoint,
      ),
    ).toMatchObject({ supported: true });
  });

  it('requires an exact eligible free source and honors producer overrides', () => {
    const branch = initialBranch();
    const origin = createIncomingRewardAddress(biome, createOccurrenceId('artificer-source'));
    const resolution = { role: 'self', lifecyclePoint: 'roomRewardPickup' as const };
    const source = (rewardType: string, placed: 'drop' | 'purchase' = 'drop') =>
      Object.freeze({
        origin,
        offer: Object.freeze({ rewardType }),
        producerLifecycleKey: 'RoomReward',
        properties: placedPickupProperties({ kind: placed }),
        presentsMaterializedScreen: false,
      });

    expect(
      assessArtificerConversion(catalog, branch, source('GiftDrop'), resolution),
    ).toMatchObject({ supported: true });
    expect(
      assessArtificerConversion(catalog, branch, source('GiftDrop', 'purchase'), resolution),
    ).toMatchObject({ supported: false, evidence: { instanceProvenance: 'paid' } });
    expect(
      assessArtificerConversion(catalog, branch, source('RoomMoneyDrop'), resolution),
    ).toMatchObject({
      supported: false,
      evidence: { artificerConversionEligible: false },
    });
    // Echo's replay is placed barred from the Artificer for every replayed type.
    expect(
      assessArtificerConversion(
        catalog,
        branch,
        Object.freeze({
          ...source('GiftDrop'),
          producerLifecycleKey: 'EchoLastReward',
          properties: placedPickupProperties({ kind: 'echoReplay' }),
        }),
        { role: 'self', lifecyclePoint: 'echoReplay' },
      ),
    ).toMatchObject({
      supported: false,
      evidence: { blocksArtificerConversion: true },
    });
  });

  it.each([0, 1, 2, 3] as const)(
    'owns exact Epic capacity three and preserves %i spent uses when Lazuli adds one capacity',
    (spent) => {
      let branch: RewardBranchState | undefined = initialBranch();
      expect(artificerStatus(catalog, branch.state.arcanaFear)).toEqual({
        rarity: 'Epic',
        capacity: 3,
        spent: 0,
        remaining: 3,
      });

      for (const [index, rewardType] of (['MaxHealthDrop', 'MaxManaDrop', 'RoomMoneyDrop'] as const)
        .slice(0, spent)
        .entries()) {
        branch = convert(branch, index, rewardType).product.branch;
      }
      expect(artificerStatus(catalog, branch!.state.arcanaFear)).toMatchObject({
        capacity: 3,
        spent,
        remaining: 3 - spent,
      });

      const promoted = promoteArcana(catalog, branch!.state.arcanaFear, ['MetaToRunUpgrade'], {
        owner: createOccurrenceAddress(biome, createOccurrenceId('lazuli')),
        sequence: 100,
      });
      expect(promoted.legal).toBe(true);
      if (!promoted.legal) throw new Error('Lazuli promotion unexpectedly failed');
      expect(artificerStatus(catalog, promoted.state)).toEqual({
        rarity: 'Heroic',
        capacity: 4,
        spent,
        remaining: 4 - spent,
      });
    },
  );

  it('consumes exact RunProgress entries and uses while destroying the source acquisition', () => {
    let reached: RewardBranchState | undefined = initialBranch();
    for (const [index, rewardType] of (
      ['MaxHealthDrop', 'MaxManaDrop', 'RoomMoneyDrop'] as const
    ).entries()) {
      const conversion = convert(reached, index, rewardType);
      expect(conversion.findings.size).toBe(0);
      reached = conversion.product.branch;
    }
    const branch = reached!;
    expect(artificerStatus(catalog, branch.state.arcanaFear)).toMatchObject({
      capacity: 3,
      spent: 3,
      remaining: 0,
    });
    expect(branch.state.rewardHistory.consumableRecord.GiftDrop).toBeUndefined();
    expect(branch.state.rewardHistory.consumableRecord).toMatchObject({
      MaxHealthDrop: 1,
      MaxManaDrop: 1,
      RoomMoneyDrop: 1,
    });
    expect(branch.events.filter((event) => event.kind === 'artificerConversion')).toHaveLength(3);
    expect(branch.state.bags.RunProgress).toBeDefined();

    // With no use left the game cannot convert, so the role blocks without acquiring its source.
    const exhausted = convert(branch, 4, 'MaxHealthDrop', true);
    expect([...exhausted.findings.values()].map((entry) => entry.finding.code)).toEqual([
      'artificerConversionUnavailable',
    ]);
    expect(exhausted.product.branch).toBeUndefined();
  });

  it('does not restore an exhausted uncollected RunProgress entry for a sibling conversion', () => {
    const store = catalog.rewards.stores.byKey.RunProgress;
    if (store === undefined) throw new Error('RunProgress store is missing');
    const maxHealthIndex = store.entries.findIndex(
      (entry) => entry.rewardType === 'MaxHealthDrop' && entry.requirement === undefined,
    );
    const maxManaIndex = store.entries.findIndex(
      (entry) => entry.rewardType === 'MaxManaDrop' && entry.requirement === undefined,
    );
    if (maxHealthIndex < 0 || maxManaIndex < 0)
      throw new Error('base RunProgress health and mana entries are missing');
    const remainingEntryCounts = store.entries.map((_, index) =>
      index === maxHealthIndex || index === maxManaIndex ? 1 : 0,
    );
    // Four gods already fill the run, so a fifth god's Boon fails at its source.
    const lootTypeHistory = { ZeusUpgrade: 1, HeraUpgrade: 1, ApolloUpgrade: 1, HestiaUpgrade: 1 };
    const seeded = [initialBranch()].map((branch) =>
      Object.freeze({
        ...branch,
        state: Object.freeze({
          ...branch.state,
          rewardHistory: Object.freeze({ ...branch.state.rewardHistory, lootTypeHistory }),
          bags: Object.freeze({
            ...branch.state.bags,
            RunProgress: Object.freeze({
              remainingEntryCounts: Object.freeze(remainingEntryCounts),
            }),
          }),
        }),
      }),
    )[0]!;

    const first = convert(seeded, 0, 'MaxHealthDrop', true);
    expect(first.findings.size).toBe(0);
    expect(first.product.branch?.state.bags.RunProgress?.remainingEntryCounts[maxHealthIndex]).toBe(
      0,
    );
    expect(first.product.branch?.state.bags.RunProgress?.remainingEntryCounts[maxManaIndex]).toBe(
      1,
    );
    expect(
      first.product.branch?.state.rewardHistory.consumableRecord.MaxHealthDrop,
    ).toBeUndefined();

    const second = convert(first.product.branch, 1, 'MaxHealthDrop', true);
    expect([...second.findings.values()]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          finding: expect.objectContaining({ code: 'artificerReplacementUnavailable' }),
        }),
      ]),
    );
    // The spent entry is not restored: the conversion blocks its role with no branch.
    expect(second.product.branch).toBeUndefined();

    const frontier = second.product.roleFrontiers?.find(
      (candidate) =>
        semanticAddressKey(candidate.address.owner) === semanticAddressKey(second.origin),
    );
    if (frontier?.artificerReplacementCandidate === undefined)
      throw new Error('Artificer sibling candidate is missing');
    expect(
      frontier.artificerReplacementCandidate.evaluateOffer({ rewardType: 'MaxHealthDrop' }),
    ).toEqual({
      findings: [],
      supported: false,
      countedStore: { remaining: 0 },
      exclusions: [
        {
          kind: 'entriesSpent',
          rewardType: 'MaxHealthDrop',
          storeKey: 'RunProgress',
        },
      ],
    });
    const reasons = (offer: ResolvedRewardOffer) =>
      frontier.artificerReplacementCandidate!.evaluateOffer(offer).exclusions;
    expect(reasons({ rewardType: 'Devotion' })).toEqual([
      { kind: 'excludedByProducer', rewardType: 'Devotion' },
    ]);
    expect(reasons({ rewardType: 'MetaCurrencyDrop' })).toEqual([
      {
        kind: 'notInStore',
        rewardType: 'MetaCurrencyDrop',
        storeKey: 'RunProgress',
      },
    ]);
    // Source support is checked before the Boon entries, which are also spent.
    expect(
      reasons({ rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' } }),
    ).toMatchObject([{ kind: 'godCap', source: 'AphroditeUpgrade' }]);
  });

  it('spends each legitimate RunProgress copy for deferred sibling conversions', () => {
    const store = catalog.rewards.stores.byKey.RunProgress;
    if (store === undefined) throw new Error('RunProgress store is missing');
    const maxHealthIndex = store.entries.findIndex(
      (entry) => entry.rewardType === 'MaxHealthDrop' && entry.requirement === undefined,
    );
    if (maxHealthIndex < 0) throw new Error('base RunProgress health entry is missing');
    const remainingEntryCounts = store.entries.map((_, index) =>
      index === maxHealthIndex ? 2 : 0,
    );
    // Four gods already fill the run, so a fifth god's Boon fails at its source.
    const lootTypeHistory = { ZeusUpgrade: 1, HeraUpgrade: 1, ApolloUpgrade: 1, HestiaUpgrade: 1 };
    const seeded = [initialBranch()].map((branch) =>
      Object.freeze({
        ...branch,
        state: Object.freeze({
          ...branch.state,
          rewardHistory: Object.freeze({ ...branch.state.rewardHistory, lootTypeHistory }),
          bags: Object.freeze({
            ...branch.state.bags,
            RunProgress: Object.freeze({
              remainingEntryCounts: Object.freeze(remainingEntryCounts),
            }),
          }),
        }),
      }),
    )[0]!;

    const first = convert(seeded, 0, 'MaxHealthDrop', true);
    const second = convert(first.product.branch, 1, 'MaxHealthDrop', true);
    expect(second.findings.size).toBe(0);
    const branch = second.product.branch;
    if (branch === undefined) throw new Error('Artificer duplicate-copy branch is missing');
    expect(branch.state.bags.RunProgress?.remainingEntryCounts[maxHealthIndex]).toBe(0);
    expect(artificerStatus(catalog, branch.state.arcanaFear)).toMatchObject({
      spent: 2,
      remaining: 1,
    });
    expect(branch.events.filter((event) => event.kind === 'artificerConversion')).toHaveLength(2);
    expect(
      branch.events.filter(
        (event) => event.kind === 'rewardOffered' && event.offer.rewardType === 'MaxHealthDrop',
      ),
    ).toHaveLength(2);
  });

  it.each(['Boon', 'HermesUpgrade'] as const)(
    'forfeits an Artificer-generated %s as a concrete Red Onion after spending both ledgers',
    (replacementType) => {
      const conversion = convert(initialBranch(true), 0, replacementType);
      expect(conversion.findings.size).toBe(0);
      const branch = conversion.product.branch;
      if (branch === undefined) throw new Error('Artificer Forfeit branch is missing');

      expect(artificerStatus(catalog, branch.state.arcanaFear)).toMatchObject({ spent: 1 });
      expect(branch.state.arcanaFear.fear.forfeitConsumed).toBe(true);
      expect(branch.state.rewardHistory.consumableRecord.Boon).toBeUndefined();
      expect(branch.state.rewardHistory.consumableRecord.RoomRewardConsolationPrize).toBe(1);
      expect(branch.events).toContainEqual(
        expect.objectContaining({
          kind: 'rewardOffered',
          offer: expect.objectContaining({ rewardType: replacementType }),
        }),
      );
      expect(branch.events).toContainEqual(
        expect.objectContaining({
          kind: 'rewardForfeited',
          rewardType: replacementType,
          replacementRewardType: 'RoomRewardConsolationPrize',
        }),
      );
      expect(branch.events).toContainEqual(
        expect.objectContaining({
          kind: 'concreteAcquisition',
          acquisition: expect.objectContaining({
            acquisition: { kind: 'consumable', gameName: 'RoomRewardConsolationPrize' },
          }),
        }),
      );
      expect(branch.events.filter((event) => event.kind === 'artificerConversion')).toHaveLength(1);
    },
  );

  it('projects Time Piece and Sea Star from an ordinary forfeited Red Onion frontier', () => {
    const ordinary = settleOrdinaryBoon(
      withSeaStarAndTimePiece(initialBranch(true)),
      0,
      'ApolloWeaponBoon',
    );
    const frontier = ordinary.settled.roleFrontiers?.find(
      (candidate) => candidate.realizedAcquisition !== undefined,
    );
    if (frontier === undefined) throw new Error('ordinary Red Onion frontier is missing');
    const candidates = createAcquisitionConversionCandidateArtifacts(
      catalog,
      new Map([[semanticAddressKey(frontier.address), frontier]]),
    );

    expect(candidates.at(frontier.address)).toMatchObject({
      realizedAcquisition: {
        acquisition: { kind: 'consumable', gameName: 'RoomRewardConsolationPrize' },
      },
      timePieceAssessment: { supported: true },
      seaStarAssessment: { supported: true },
    });
  });

  it('projects Time Piece and Sea Star from an Artificer-forfeited Red Onion frontier', () => {
    const conversion = convert(withSeaStarAndTimePiece(initialBranch(true)), 0, 'Boon');
    const frontier = conversion.product.roleFrontiers?.find(
      (candidate) => candidate.realizedAcquisition !== undefined,
    );
    if (frontier === undefined) throw new Error('Artificer Red Onion frontier is missing');
    const candidates = createAcquisitionConversionCandidateArtifacts(
      catalog,
      new Map([[semanticAddressKey(frontier.address), frontier]]),
    );

    expect(candidates.at(frontier.address)).toMatchObject({
      realizedAcquisition: {
        acquisition: { kind: 'consumable', gameName: 'RoomRewardConsolationPrize' },
      },
      timePieceAssessment: { supported: true },
      seaStarAssessment: { supported: true },
    });
  });

  it('does not substitute either Devotion acquisition role when the RoomReward lane is marked', () => {
    // Devotion spawns through StartDevotionTest's GiveLoot (EncounterLogic.lua:1686,1692),
    // never SpawnRoomReward: both loots are created, spending each god's keepsake.
    const occurrenceId = createOccurrenceId('devotion-forfeit');
    const siteOwner = createOccurrenceAddress(biome, occurrenceId);
    const site = createAcquisitionSiteAddress(siteOwner, 'roomRewardPickup');
    const entry = createAcquisitionEntryAddress(site, 'source');
    const offer = {
      rewardType: 'Devotion' as const,
      payload: {
        kind: 'DevotionPair' as const,
        gods: ['ApolloUpgrade', 'ZeusUpgrade'] as const,
      },
    };
    const reward = createUnresolvedAcquisitionRewardState(
      catalog,
      offer,
      {
        kind: 'producerLifecycle',
        key: 'RoomReward',
      },
      'Underworld',
    );
    const findings = new Map();
    const seeded = [initialBranch(true)].map((branch) =>
      Object.freeze({
        ...branch,
        state: Object.freeze({
          ...branch.state,
          keepsakes: initializeTestRewardBranchForRoute(
            undefined,
            branch.state.arcanaFear,
            catalog,
            'ForceZeusBoonKeepsake',
          ).state.keepsakes,
          rewardHistory: Object.freeze({
            ...branch.state.rewardHistory,
            lootTypeHistory: Object.freeze({ ApolloUpgrade: 1, ZeusUpgrade: 1 }),
          }),
        }),
      }),
    )[0]!;
    const devotionFacts = (state: {
      readonly rewardHistory: Parameters<typeof factsWithHistory>[1];
    }) => {
      const history = state.rewardHistory;
      const base = facts();
      return factsWithHistory(
        Object.freeze({
          ...base,
          requirements: Object.freeze({ ...base.requirements, offeredExitCount: 2 }),
        }),
        history,
        new Set(),
      );
    };
    const settled = settleOwnedAcquisitionSite(
      catalog,
      seeded,
      {
        siteOwner,
        pointKey: 'roomRewardPickup',
        entryKey: 'source',
        historySequence: 1,
        // The taken god before combat, then the god that remains.
        roleBindings: [
          { role: 'lootA', lifecyclePoint: 'beforeCombat' },
          { role: 'remainingGod', lifecyclePoint: 'afterCombat' },
        ],
        source: {
          origin: entry,
          offer,
          producerLifecycleKey: 'RoomReward',
          properties: placedPickupProperties({ kind: 'drop' }),
          presentsMaterializedScreen: true,
          roomRewardForfeitEligible: true,
          // The room takes Apollo, so Zeus is the god that remains.
          takenPairRole: 'lootA',
          traitOffersByAcquisitionRole: {
            lootB: null,
            lootA: {
              kind: 'traits',
              giverKey: 'Apollo',
              options: [
                { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
                { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
                { traitKey: 'ApolloCastBoon', rarity: 'Common' },
              ],
              selectedOptionKey: 'option1',
            },
            remainingGod: {
              kind: 'traits',
              giverKey: 'Zeus',
              options: [
                { traitKey: 'ZeusWeaponBoon', rarity: 'Common' },
                { traitKey: 'ZeusSpecialBoon', rarity: 'Common' },
                { traitKey: 'ZeusCastBoon', rarity: 'Common' },
              ],
              selectedOptionKey: 'option1',
            },
          },
          dispositionByAcquisitionRole: reward.dispositionByAcquisitionRole,
          traitContext: {},
        },
      },
      devotionFacts,
    );
    mergeRewardFindingEmissions(findings, settled.findingEmissions);
    const branch = settled.branch;
    if (branch === undefined) throw new Error('Devotion Forfeit branch is missing');
    expect(branch.state.arcanaFear.fear.forfeitConsumed).toBe(false);
    expect(branch.events.filter((event) => event.kind === 'rewardForfeited')).toEqual([]);
    expect(
      branch.events.filter(
        (event) =>
          event.kind === 'concreteAcquisition' &&
          ['ApolloUpgrade', 'ZeusUpgrade'].includes(event.acquisition.acquisition.gameName),
      ),
    ).toHaveLength(2);
    // The spurned Zeus loot spawned too, so its keepsake is spent.
    expect(seeded.state.keepsakes.olympianSources[0]?.remainingForceUses).toBe(1);
    expect(branch.state.keepsakes.olympianSources[0]?.remainingForceUses).toBe(0);

    // A door into the Devotion room shows no Onion.
    const devotionDoor = createIncomingRewardAddress(biome, occurrenceId);
    expect(
      forfeitPreviews(
        catalog,
        seeded.state,
        [
          {
            origin: devotionDoor,
            offer,
            producerLifecycleKey: 'RoomReward',
            forfeitEligible: true,
          },
        ],
        1,
      ),
    ).toMatchObject([{ peek: { origin: devotionDoor, takes: false } }]);

    // Forfeit stays for the biome's next eligible Boon spawn.
    const nextBoon = createIncomingRewardAddress(biome, createOccurrenceId('after-devotion'));
    const next = settleRewardSpawn(
      catalog,
      branch,
      {
        origin: nextBoon,
        offer: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
        producerLifecycleKey: 'RoomReward',
        forfeitEligible: true,
      },
      2,
    );
    expect(next.state.arcanaFear.fear.forfeitConsumed).toBe(true);
    expect(next.events.filter((event) => event.kind === 'rewardForfeited')).toMatchObject([
      { origin: nextBoon, rewardType: 'Boon', historySequence: 2 },
    ]);
  });

  it('consumes one Forfeit use across either chronological order of ordinary and Artificer rewards', () => {
    const ordinaryFirst = settleOrdinaryBoon(initialBranch(true), 0, 'ApolloWeaponBoon');
    expect(ordinaryFirst.findings.size).toBe(0);
    const artificerAfter = convert(ordinaryFirst.settled.branch, 1, 'Boon');
    expect(artificerAfter.findings.size).toBe(0);
    const ordinaryFirstBranch = artificerAfter.product.branch!;
    expect(
      ordinaryFirstBranch.events.filter((event) => event.kind === 'rewardForfeited'),
    ).toHaveLength(1);
    expect(ordinaryFirstBranch.state.arcanaFear.fear.forfeitConsumed).toBe(true);

    const artificerFirst = convert(initialBranch(true), 0, 'Boon');
    expect(artificerFirst.findings.size).toBe(0);
    // The replacement Boon is forfeited as the conversion spawns it (GiftLogic.lua:29).
    expect(
      artificerFirst.product.branch!.events.find((event) => event.kind === 'rewardForfeited')
        ?.origin.kind,
    ).toBe('acquisitionEntry');
    const ordinaryAfter = settleOrdinaryBoon(artificerFirst.product.branch, 1, 'ApolloSpecialBoon');
    expect(ordinaryAfter.findings.size).toBe(0);
    const artificerFirstBranch = ordinaryAfter.settled.branch!;
    expect(
      artificerFirstBranch.events.filter((event) => event.kind === 'rewardForfeited'),
    ).toHaveLength(1);
    expect(artificerFirstBranch.state.arcanaFear.fear.forfeitConsumed).toBe(true);
    expect(
      artificerFirstBranch.state.rewardHistory.consumableRecord.RoomRewardConsolationPrize,
    ).toBe(1);
  });

  it('appends one full RunProgress set without discarding excluded leftovers', () => {
    const store = catalog.rewards.stores.byKey.RunProgress;
    if (store === undefined) throw new Error('RunProgress store is missing');
    const before = Object.freeze(
      store.entries.map((entry) =>
        entry.rewardType === 'Devotion' ? 2 : entry.rewardType === 'SpellDrop' ? 3 : 0,
      ),
    );
    const seeded = [initialBranch()].map((branch) =>
      Object.freeze({
        ...branch,
        state: Object.freeze({
          ...branch.state,
          bags: Object.freeze({
            ...branch.state.bags,
            RunProgress: Object.freeze({ remainingEntryCounts: before }),
          }),
        }),
      }),
    )[0]!;

    const converted = convert(seeded, 0, 'RoomMoneyDrop');
    expect([...converted.findings.values()]).toEqual([]);
    const branch = converted.product.branch;
    if (branch === undefined) throw new Error('Artificer refill branch is missing');
    const selectedIndex = store.entries.findIndex(
      (entry) => entry.rewardType === 'RoomMoneyDrop' && entry.requirement === undefined,
    );
    if (selectedIndex < 0) throw new Error('base Room Money entry is missing');
    const expected = before.map((count, index) => count + 1 - (index === selectedIndex ? 1 : 0));

    expect(branch.state.bags.RunProgress?.remainingEntryCounts).toEqual(expected);
    for (const excluded of ['Devotion', 'SpellDrop'] as const) {
      const index = store.entries.findIndex((entry) => entry.rewardType === excluded);
      expect(branch.state.bags.RunProgress?.remainingEntryCounts[index]).toBe(before[index]! + 1);
      expect(branch.events).not.toContainEqual(
        expect.objectContaining({ kind: 'rewardOffered', offer: { rewardType: excluded } }),
      );
    }
    expect(branch.events).toContainEqual(
      expect.objectContaining({ kind: 'rewardOffered', offer: { rewardType: 'RoomMoneyDrop' } }),
    );
    expect(branch.state.rewardHistory.consumableRecord.RoomMoneyDrop).toBe(1);
  });

  it('rejects a Hammer replacement after an earlier Hammer entered acquisition history', () => {
    const seeded = [initialBranch()].map((branch) =>
      Object.freeze({
        ...branch,
        state: Object.freeze({
          ...branch.state,
          rewardHistory: applyConcreteAcquisition(catalog.rewards, branch.state.rewardHistory, {
            kind: 'loot',
            gameName: 'WeaponUpgrade',
          }),
        }),
      }),
    )[0]!;
    expect(seeded.state.rewardHistory.lootTypeHistory.WeaponUpgrade).toBe(1);

    const denied = convert(seeded, 1, 'WeaponUpgrade', false, 1);
    expect([...denied.findings.values()]).toContainEqual(
      expect.objectContaining({
        finding: expect.objectContaining({ code: 'artificerReplacementUnavailable' }),
      }),
    );
    // The game cannot make the conversion, so the role blocks: nothing is acquired.
    expect(denied.product.branch).toBeUndefined();
  });

  it('separates generation from a later dependent pickup checkpoint', () => {
    const conversion = convert(initialBranch(), 0, 'MaxHealthDrop', true);
    const generated = conversion.product.branch!;
    expect(generated.state.rewardHistory.consumableRecord.GiftDrop).toBeUndefined();
    expect(generated.state.rewardHistory.consumableRecord.MaxHealthDrop).toBeUndefined();
    expect(artificerStatus(catalog, generated.state.arcanaFear)?.spent).toBe(1);

    const acquired = settleArtificerReplacementAcquisition(catalog, conversion.product.branch, {
      siteOwner: conversion.replacementSite.owner,
      pointKey: conversion.replacementSite.pointKey,
      sourceEntryKey: semanticAddressKey(conversion.origin),
      sourceOrigin: conversion.origin,
      sourceReward: conversion.authored,
      sourceProperties: placedPickupProperties({ kind: 'drop' }),
      replacement: conversion.replacement,
      acquisitionRole: 'self',
      participation: 'mandatory',
      historySequence: 2,
      facts: (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
      presentsMaterializedScreen: false,
    });
    mergeRewardFindingEmissions(conversion.findings, acquired.findingEmissions);
    expect(acquired.branch?.state.rewardHistory.consumableRecord.MaxHealthDrop).toBe(1);
    expect(acquired.entries[0]?.address).toEqual(
      createAcquisitionEntryAddress(
        conversion.replacementSite,
        artificerReplacementEntryKey(conversion.origin, 'self'),
      ),
    );
    expect(acquired.entries[0]?.participation).toBe('mandatory');
    expect(acquired.branch?.events).toContainEqual(
      expect.objectContaining({
        kind: 'concreteAcquisition',
        source: expect.objectContaining({
          offer: conversion.replacement.offer,
          producerLifecycleKey: 'RoomReward',
          producer: {
            kind: 'artificerReplacement',
            sourceOwner: conversion.origin,
            sourceRole: 'self',
          },
        }),
      }),
    );
  });

  it('publishes replacement options only from a source that presents a screen', () => {
    const occurrenceId = createOccurrenceId('artificer-screen-rule');
    const origin = createIncomingRewardAddress(biome, occurrenceId);
    const siteOwner = createOccurrenceAddress(biome, occurrenceId);
    const offer = Object.freeze({ rewardType: 'GiftDrop' as const });
    const settleWithScreen = (presentsMaterializedScreen: boolean) =>
      settleOwnedAcquisitionSite(
        catalog,
        initialBranch(),
        {
          siteOwner,
          pointKey: 'roomRewardPickup',
          entryKey: 'self',
          historySequence: 1,
          source: {
            origin,
            offer,
            producerLifecycleKey: 'RoomReward',
            properties: placedPickupProperties({ kind: 'drop' }),
            presentsMaterializedScreen,
            dispositionByAcquisitionRole: Object.freeze({
              self: Object.freeze({ kind: 'normal' as const }),
            }),
          },
        },
        (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
      ).roleFrontiers?.[0];

    const screen = settleWithScreen(true);
    const noScreen = settleWithScreen(false);
    expect(screen?.artificerReplacementOptions?.map((option) => option.offer.rewardType)).toEqual(
      expect.arrayContaining(['MaxHealthDrop']),
    );
    expect(screen?.artificerReplacementOptions).not.toContainEqual(
      expect.objectContaining({ offer: expect.objectContaining({ rewardType: 'Devotion' }) }),
    );
    expect(noScreen?.artificerReplacementOptions).toBeUndefined();
    // The rule is the only difference: both settlements publish the same
    // replacement frontier address and the same conversion candidate domain.
    expect(semanticAddressKey(noScreen!.artificerReplacementAddress)).toBe(
      semanticAddressKey(screen!.artificerReplacementAddress),
    );
    expect(noScreen?.artificerReplacementCandidate?.rewardTypes).toEqual(
      screen?.artificerReplacementCandidate?.rewardTypes,
    );
  });
});

describe('An authored Artificer conversion the game cannot make', () => {
  const evaluate = (project: ProjectDocument) => simulateProjectAssembly(catalog, project);
  const settle = (project: ProjectDocument, command: ProjectCommand) =>
    settleProjectEdit({ catalog, before: evaluate(project), command, evaluate }).assembly;
  const occurrenceId = goldenFOccurrenceId(1, 1);
  const role = createAcquisitionRoleAddress(
    createIncomingRewardAddress(goldenFBiome, occurrenceId),
    'self',
  );
  const arcana = (withArtificer: boolean): ProjectCommand => ({
    kind: 'ReplaceManualArcanaSelection',
    route: { kind: 'route', routeKey: 'Underworld' },
    arcanaKeys: [
      'ChanneledCast',
      'HealthRegen',
      'BonusDodge',
      ...(withArtificer ? ['MetaToRunUpgrade'] : []),
    ],
  });
  const actions = (project: ProjectDocument) =>
    project.route.biomes[0]!.topology!.occurrences.find(
      (occurrence) => occurrence.occurrenceId === occurrenceId,
    )!.roomActions.order;
  const blockedAt = (assembly: ReturnType<typeof evaluate>) => {
    const biome = assembly.evaluation.route!.biomes[0]!;
    return 'coverage' in biome && biome.coverage.kind === 'prefix'
      ? biome.coverage.blockedAt
      : undefined;
  };

  /** The F biome alone, converting the first room's reward into a Zeus Boon. */
  function converted(): ProjectDocument {
    let project = applyProjectCommand(createCompleteFGProject(), catalog, arcana(true));
    project = authorTestArtificerReplacement(project, catalog, role, {
      offer: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
      traitOffersByAcquisitionRole: { source: null },
      dispositionByAcquisitionRole: { source: { kind: 'normal' } },
    } as never);
    project = authorTestTraitsAndRequiredItems(project);
    return { ...project, route: { ...project.route, biomes: project.route.biomes.slice(0, 1) } };
  }

  it('keeps its rows, blocks at its role and settles again once the Arcana returns', () => {
    const project = converted();
    expect(evaluate(project).evaluation.findings).toEqual([]);
    const disabled = settle(project, arcana(false));
    expect(actions(disabled.project)).toEqual(actions(project));
    expect(disabled.evaluation.findings.map((finding) => finding.code)).toEqual([
      'artificerConversionUnavailable',
    ]);
    expect(blockedAt(disabled)).toEqual(role);
    // The role's disposition stays repairable at the block.
    expect(
      createPreparedProjectCandidateSession(catalog, disabled).evaluate({
        kind: 'acquisitionConversion',
        acquisition: role,
      }),
    ).toMatchObject({ kind: 'acquisitionConversion', result: { artificerSupported: false } });
    const restored = settle(disabled.project, arcana(true));
    expect(restored.project).toEqual(project);
    expect(restored.evaluation.findings).toEqual([]);
  });
});

describe('Sea Star on an Artificer replacement', () => {
  // The Dream H Fields room: its first optional reward transformed into a Poseidon Boon that
  // gives Sea Star, then its Ashes transformed into Gold. The Gift converts the Ashes object
  // into a new room reward that keeps the Ashes' CanDuplicate, so Sea Star rolls on the Gold
  // when it is used (GiftLogic.lua, InteractLogic.lua UseConsumableItem).
  const dream = createBiomeAddress('Dream', 'H');
  const fieldsId = createOccurrenceId('a6b19a5f-d499-48d1-ae59-30aed524f968');
  const fields = createOccurrenceAddress(dream, fieldsId);
  const optional = (slotKey: string) =>
    createLocalRewardAddress(dream, fieldsId, 'optionalRewards', slotKey);
  const replacementOf = (slotKey: string) =>
    createAcquisitionEntryAddress(
      artificerAcquisitionSite(fields, optional(slotKey)),
      artificerReplacementEntryKey(optional(slotKey), 'self'),
    );
  const goldEntry = replacementOf('optional3');
  const gold = createAcquisitionRoleAddress(goldEntry, 'self');
  const goldRow = roomActionKey({
    kind: 'interactAcquisitionEntry',
    siteKey: acquisitionSiteStorageKey(goldEntry.site),
    entryKey: goldEntry.entryKey,
  });
  const copyRow = Object.freeze({
    kind: 'interactAcquisitionEntry' as const,
    siteKey: seaStarDuplicateSiteKey(gold),
    entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
  });

  /** optional3's Ashes transformed into `replacement`, its row placed unless asked not to. */
  function transformedGold(
    placed = true,
    replacement = createUnresolvedAcquisitionRewardState(
      catalog,
      { rewardType: 'RoomMoneyDrop' },
      { kind: 'producerLifecycle', key: 'RoomReward' },
      'Dream',
    ),
  ): ProjectDocument {
    let project = replaceTestPlacedItem(
      loadDreamHeraArtificerEchoCheckpoint(),
      {
        kind: 'ReplaceAcquisitionEntryOffer',
        entry: replacementOf('optional1'),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
      },
      fields,
    );
    const trait = createTraitOfferAddress(replacementOf('optional1'), 'source');
    const seaStar = supportedTraitOffer(project, trait, 'Poseidon', 'DoubleRewardBoon');
    if (seaStar === undefined) throw new Error('no Sea Star offer');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: seaStar,
    });
    project = authorTestArtificerReplacement(
      project,
      catalog,
      createAcquisitionRoleAddress(optional('optional3'), 'self'),
      replacement,
    );
    return placed ? placeTestLivePickup(project, fields, goldRow) : project;
  }

  it('spawns a second Gold as the transformed Gold is picked up, which the walk settles', () => {
    const project = transformedGold();
    expect(simulateProjectAssembly(catalog, project).evaluation.findings).toEqual([]);
    expect(acquisitionConversion(project, gold).seaStarSupported).toBe(true);
    const procced = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition: gold,
      procced: true,
    });
    const copies = (document: ProjectDocument) =>
      spawnedLootForProjectEvaluationAssembly(
        catalog,
        simulateProjectAssembly(catalog, document),
        fields,
      )!.actionSpawns.flatMap((spawn) =>
        roomActionKey(spawn.source) === goldRow
          ? spawn.items.map((item) => ({
              family: item.source.kind === 'generated' ? item.source.family.kind : undefined,
              reward: item.reward,
              reference: roomActionKey(item.reference),
              placement: item.placement.kind,
            }))
          : [],
      );
    expect(copies(procced)).toEqual([
      {
        family: 'seaStar',
        reward: { kind: 'offer', offer: { rewardType: 'RoomMoneyDrop' } },
        reference: roomActionKey(copyRow),
        placement: 'unplaced',
      },
    ]);
    // The copy is required like its Gold; picked up, the room settles.
    const collected = placeTestLivePickup(procced, fields, roomActionKey(copyRow));
    expect(simulateProjectAssembly(catalog, collected).evaluation.findings).toEqual([]);
    expect(copies(collected).map(({ placement }) => placement)).toEqual(['placed']);
  });

  /**
   * The Fields room's Poseidon Boon gives Sea Star and its Ashes stay Ashes, so
   * the Artificer's last use is free. A challenge switch is used once the doors
   * open, so its Nectar, the Nectar's replacement and that replacement's copy
   * all stand after the doors.
   */
  const switchNectar = createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(fields, 'challengeSwitch'),
    'nectar',
  );
  const nectarReplacement = createAcquisitionEntryAddress(
    artificerAcquisitionSite(fields, switchNectar),
    artificerReplacementEntryKey(switchNectar, 'self'),
  );
  function transformedSwitchNectar(): ProjectDocument {
    let project = applyProjectCommand(transformedGold(), catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(optional('optional3'), 'self'),
      value: { kind: 'normal' },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceChallengeSwitch',
      occurrence: fields,
      variantKey: 'PerfectClearChallengeSwitch_MaxHealth',
    });
    const fieldsRoom = (document: ProjectDocument) =>
      document.route.biomes[0]!.topology!.occurrences.find(
        (occurrence) => occurrence.occurrenceId === fieldsId,
      )!;
    const used = { kind: 'interactChallengeSwitch' as const };
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(dream, fieldsId, roomActionKey(used)),
      reference: used,
      index: fieldsRoom(project).roomActions.order.length,
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceChallengeSwitchOutcome',
      occurrence: fields,
      outcome: 'hitless',
      nectarDropped: true,
    } as ProjectCommand);
    project = placeTestLivePickupsAtSite(project, fields, 'challengeSwitch');
    return applyProjectCommand(project, catalog, {
      kind: 'ReplaceAcquisitionDisposition',
      acquisition: createAcquisitionRoleAddress(switchNectar, 'self'),
      value: { kind: 'artificer' },
    });
  }

  it('judges a copy of a replacement whose rows open with the doors at the copy row', () => {
    // The game rolls Sea Star as the replacement is used, never as the doors open.
    let project = applyProjectCommand(transformedSwitchNectar(), catalog, {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: nectarReplacement,
      value: { rewardType: 'RoomMoneyDrop' },
    });
    project = placeTestLivePickup(
      project,
      fields,
      roomActionKey({
        kind: 'interactAcquisitionEntry',
        siteKey: acquisitionSiteStorageKey(nectarReplacement.site),
        entryKey: nectarReplacement.entryKey,
      }),
    );
    const copied = createAcquisitionRoleAddress(nectarReplacement, 'self');
    expect(simulateProjectAssembly(catalog, project).evaluation.findings).toEqual([]);
    expect(acquisitionConversion(project, copied).seaStarSupported).toBe(true);
    const procced = procTestSeaStar(project, catalog, fields, copied);
    expect(simulateProjectAssembly(catalog, procced).evaluation.findings).toEqual([]);
  });

  it('keeps a retained copy of the transformed Gold through the codec', () => {
    const procced = applyProjectCommand(transformedGold(), catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition: gold,
      procced: true,
    });
    const collected = placeTestLivePickup(procced, fields, roomActionKey(copyRow));
    const roundTripped = decodeProjectDocument(
      JSON.parse(encodeProjectDocument(collected)),
      catalog,
    );
    expect(roundTripped).toEqual(collected);
    expect(
      roundTripped.route.biomes[0]!.topology!.occurrences.find(
        (occurrence) => occurrence.occurrenceId === fieldsId,
      )!.acquisitionSites?.[copyRow.siteKey]?.pickupEntries?.[SEA_STAR_DUPLICATE_ENTRY_KEY],
    ).toBeDefined();
  });

  it('offers Sea Star on the unplaced transformed Gold where its row would settle', () => {
    const unplaced = transformedGold(false);
    const live = liveRoomForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, unplaced),
      fields,
    )!;
    const verbsAt = (gap: number) =>
      live.gaps[gap]!.items.flatMap((item) =>
        item.kind === 'pickup' && roomActionKey(item.reference) === goldRow
          ? item.verbs.map((verb) => [verb.verb, verb.choice?.picker])
          : [],
      );
    // At the frontier Sea Star is held: asked there, the placement takes it as a step.
    expect(verbsAt(live.frontier)).toEqual([['collect', undefined]]);
    const asked = liveVerbsAtPositionForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, unplaced),
      { kind: 'gap', occurrence: fields, index: live.frontier },
    )!.items.flatMap((item) =>
      item.kind === 'pickup' && roomActionKey(item.reference) === goldRow
        ? item.verbs.map((verb) => [verb.verb, verb.choice?.picker])
        : [],
    );
    expect(asked).toEqual([['collect', 'seaStar']]);
    // Before the Poseidon Boon giving Sea Star is picked up, it is only picked up.
    expect(verbsAt(live.frontier - 1)).toEqual([['collect', undefined]]);
  });

  it("offers a placed replacement's own conversions exactly as its assessments allow", () => {
    // With Time Piece, the Boon replacements can be goldified; the Gold cannot, and the
    // Artificer's last use is spent on it.
    const project = applyProjectCommand(transformedGold(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Dream'),
      keepsakeKey: 'GoldifyKeepsake',
    });
    const live = liveRoomForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, project),
      fields,
    )!;
    const standing = live.gaps.flatMap((gap) =>
      gap.items.flatMap((item) =>
        item.kind === 'pickup' &&
        item.reference.kind === 'interactAcquisitionEntry' &&
        parseArtificerReplacementEntryKey(item.reference.entryKey) !== undefined &&
        item.verbs.some((verb) => verb.standing === true)
          ? [{ entryKey: item.reference.entryKey, verbs: item.verbs.map((verb) => verb.verb) }]
          : [],
      ),
    );
    expect(standing).toHaveLength(3);
    for (const { entryKey, verbs } of standing) {
      const slot = ['optional1', 'optional2', 'optional3'].find(
        (candidate) => replacementOf(candidate).entryKey === entryKey,
      )!;
      const capability = acquisitionConversion(
        project,
        createAcquisitionRoleAddress(replacementOf(slot), slot === 'optional3' ? 'self' : 'source'),
      );
      expect(verbs, slot).toEqual([
        'collect',
        ...(capability.timePieceSupported ? ['goldify'] : []),
        ...(capability.artificerSupported ? ['transform'] : []),
      ]);
    }
    expect(standing.map(({ verbs }) => verbs.includes('goldify'))).toEqual([true, true, false]);
    // Sea Star never copies a Boon, replacement or not.
    expect(
      acquisitionConversion(
        project,
        createAcquisitionRoleAddress(replacementOf('optional2'), 'source'),
      ).seaStarSupported,
    ).toBe(false);
  });

  it('refuses a copy of a replacement whose source could not duplicate', () => {
    // The Gift keeps the source's CanDuplicate on the new object (GiftLogic.lua). No
    // Artificer-eligible declaration clears it, so the source here is declared without it.
    const byKey = catalog.rewards.acquisitions.byKey;
    const blocked: typeof catalog = {
      ...catalog,
      rewards: {
        ...catalog.rewards,
        acquisitions: {
          ...catalog.rewards.acquisitions,
          byKey: { ...byKey, GiftDrop: { ...byKey.GiftDrop!, canDuplicate: false } },
        },
      },
    };
    const seaStarResult = (rewardCatalog: typeof catalog) => {
      const { authored, origin, product, replacement, replacementSite } = convert(
        withSeaStarAndTimePiece(initialBranch()),
        40,
        'RoomMoneyDrop',
        true,
      );
      const entry = createAcquisitionEntryAddress(
        replacementSite,
        artificerReplacementEntryKey(origin, 'self'),
      );
      const settled = settleArtificerReplacementAcquisition(rewardCatalog, product.branch, {
        siteOwner: replacementSite.owner,
        pointKey: replacementSite.pointKey,
        sourceEntryKey: semanticAddressKey(origin),
        sourceOrigin: origin,
        sourceReward: authored,
        sourceProperties: placedPickupProperties({ kind: 'drop' }),
        replacement,
        acquisitionRole: 'self',
        participation: 'mandatory',
        historySequence: 41,
        facts: (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
        presentsMaterializedScreen: true,
        traitContext: {},
        authoredSeaStarDuplicateSiteKeys: new Set([
          seaStarDuplicateSiteKey(createAcquisitionRoleAddress(entry, 'self')),
        ]),
      });
      const event = settled.branch?.events.find(
        (candidate) =>
          candidate.kind === 'concreteAcquisition' &&
          semanticAddressKey(candidate.origin) === semanticAddressKey(entry),
      );
      if (event?.kind !== 'concreteAcquisition') throw new Error('no replacement acquisition');
      return event.seaStarResult;
    };
    expect(seaStarResult(catalog)).toEqual({ kind: 'proc' });
    expect(seaStarResult(blocked)).toBeUndefined();
  });

  it("refuses a reward its room encounter spawned uncopyable and that reward's replacement", () => {
    // An Anomaly's success reward spawns with CanDuplicate = false
    // (EncounterLogic.lua:2166-2181); its replacement keeps it (GiftLogic.lua:24-36).
    const branch = withSeaStarAndTimePiece(initialBranch());
    const occurrenceId = createOccurrenceId('encounter-uncopyable');
    const origin = createIncomingRewardAddress(biome, occurrenceId);
    const siteOwner = createOccurrenceAddress(biome, occurrenceId);
    const replacementSite = artificerAcquisitionSite(siteOwner, origin);
    const source = (blocks: boolean, kind: 'normal' | 'artificer') =>
      Object.freeze({
        origin,
        offer: Object.freeze({ rewardType: 'GiftDrop' }),
        producerLifecycleKey: 'RoomReward',
        properties: placedPickupProperties({ kind: 'drop', encounterUnduplicable: blocks }),
        presentsMaterializedScreen: true,
        dispositionByAcquisitionRole: Object.freeze({ self: Object.freeze({ kind }) }),
        artificerReplacementByAcquisitionRole: Object.freeze({
          self: replacement('MaxHealthDrop'),
        }),
        artificerReplacementSiteByAcquisitionRole: Object.freeze({ self: replacementSite }),
        traitContext: {},
      });
    const resolution = { role: 'self', lifecyclePoint: 'roomRewardPickup' as const };
    expect(
      assessSeaStarDuplication(catalog, branch, source(true, 'normal'), resolution),
    ).toMatchObject({ supported: false, evidence: { blocksSeaStarDuplication: true } });
    expect(
      assessSeaStarDuplication(catalog, branch, source(false, 'normal'), resolution).supported,
    ).toBe(true);
    const replacementSeaStar = (blocks: boolean) =>
      settleOwnedAcquisitionSite(
        catalog,
        branch,
        {
          siteOwner,
          pointKey: 'roomRewardPickup',
          entryKey: 'self',
          historySequence: 1,
          source: source(blocks, 'artificer'),
        },
        (state) => factsWithHistory(facts(), state.rewardHistory, new Set()),
      ).branch?.events.flatMap((event) =>
        event.kind === 'concreteAcquisition' &&
        event.origin.kind === 'acquisitionEntry' &&
        parseArtificerReplacementEntryKey(event.origin.entryKey) !== undefined
          ? [event.seaStarResult ?? null]
          : [],
      );
    expect(replacementSeaStar(true)).toEqual([null]);
    expect(replacementSeaStar(false)).toEqual([{ kind: 'noProc' }]);
  });

  it('copies a Pom replacement as a fresh required Pom', () => {
    const pom = createUnresolvedAcquisitionRewardState(
      catalog,
      { rewardType: 'StackUpgrade' },
      { kind: 'producerLifecycle', key: 'RoomReward' },
      'Dream',
    );
    const project = withPomTarget(transformedGold(true, pom), gold);
    expect(simulateProjectAssembly(catalog, project).evaluation.findings).toEqual([]);
    expect(acquisitionConversion(project, gold).seaStarSupported).toBe(true);
    const procced = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition: gold,
      procced: true,
    });
    const copy = procced.route.biomes[0]!.topology!.occurrences.find(
      (occurrence) => occurrence.occurrenceId === fieldsId,
    )!.acquisitionSites?.[copyRow.siteKey]?.pickupEntries?.[SEA_STAR_DUPLICATE_ENTRY_KEY];
    // Not the source's retained authoring: a fresh RoomReward Pom with its own target.
    expect(copy).toEqual(pom);
    const spawned = spawnedLootForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, procced),
      fields,
    )!.actionSpawns.flatMap((spawn) =>
      roomActionKey(spawn.source) === goldRow
        ? spawn.items.map((item) => [item.reward, item.participation])
        : [],
    );
    expect(spawned).toEqual([
      [{ kind: 'offer', offer: { rewardType: 'StackUpgrade' } }, 'required'],
    ]);
  });

  it("follows the catalog's Artificer redraw in both the command and the walk", () => {
    const project = loadDreamHeraArtificerEchoCheckpoint();
    const source = createAcquisitionRoleAddress(optional('optional1'), 'self');
    const narrowed = {
      ...catalog,
      rewards: {
        ...catalog.rewards,
        artificerRedraw: {
          ...catalog.rewards.artificerRedraw,
          ineligibleRewardTypes: [
            ...catalog.rewards.artificerRedraw.ineligibleRewardTypes,
            'MaxHealthDrop',
          ],
        },
      },
    };
    const command: ProjectCommand = {
      kind: 'ReplaceAcquisitionEntryOffer',
      entry: replacementOf('optional1'),
      value: { rewardType: 'MaxHealthDrop' },
    };
    const replacementTypes = (fixture: typeof catalog) => {
      const result = createPreparedProjectCandidateSession(
        fixture,
        simulateProjectAssembly(fixture, project),
      ).evaluate({ kind: 'acquisitionConversion', acquisition: source });
      if (result.kind !== 'acquisitionConversion') throw new Error('no conversion context');
      return result.result.artificerReplacementRewardTypes;
    };
    expect(() => applyProjectCommand(project, catalog, command)).not.toThrow();
    expect(replacementTypes(catalog)).toContain('MaxHealthDrop');
    expect(() => applyProjectCommand(project, narrowed, command)).toThrow(
      'must be an Artificer-eligible RunProgress reward',
    );
    expect(replacementTypes(narrowed)).not.toContain('MaxHealthDrop');
  });
});

describe('A retained Artificer disposition on a Supply Chain Pom Slice', () => {
  // The game never converts a Slice (it is not a meta reward); a retained
  // disposition still reads its authored replacement, so the walk reports the
  // conversion it cannot make rather than a missing replacement.
  it('reads its authored replacement and reports the conversion unavailable', () => {
    const project = loadSurfaceScheduledLifecycleCheckpoint();
    const room = createOccurrenceAddress(
      createBiomeAddress('Surface', 'P'),
      createOccurrenceId('surface-p-1-1-p_combat03'),
    );
    const slice = spawnedLootForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, project),
      room,
    )!.moments[0]!.items.find(
      (item) =>
        item.placement.kind === 'placed' &&
        item.source.kind === 'generated' &&
        item.source.family.kind === 'trait' &&
        item.source.family.traitKey === 'SupplyDropBoon',
    )!;
    if (slice.owner.kind !== 'acquisitionEntry') throw new Error('the Slice is not an entry');
    const owner = slice.owner;
    const siteKey = acquisitionSiteStorageKey(owner.site);
    // A state an earlier revision's command accepted, injected as saved.
    const retained = withOccurrence(project, room.occurrenceId, (occurrence) => {
      const site = occurrence.acquisitionSites![siteKey]!;
      const entry = site.pickupEntries![owner.entryKey]!;
      return {
        ...occurrence,
        acquisitionSites: {
          ...occurrence.acquisitionSites,
          [siteKey]: {
            ...site,
            pickupEntries: {
              ...site.pickupEntries,
              [owner.entryKey]: {
                ...entry,
                dispositionByAcquisitionRole: { self: { kind: 'artificer' } },
              },
            },
          },
        },
      };
    });
    const replacement = createAcquisitionEntryAddress(
      artificerAcquisitionSite(room, owner),
      artificerReplacementEntryKey(owner, 'self'),
    );
    const replacementSiteKey = acquisitionSiteStorageKey(replacement.site);
    const authored = withOccurrence(retained, room.occurrenceId, (occurrence) => ({
      ...occurrence,
      acquisitionSites: {
        ...occurrence.acquisitionSites,
        [replacementSiteKey]: {
          pickupEntries: {
            [replacement.entryKey]: {
              offer: { rewardType: 'MaxHealthDrop' },
              traitOffersByAcquisitionRole: {},
              dispositionByAcquisitionRole: { self: { kind: 'normal' } },
            },
          },
        },
      },
    }));
    const loaded = decodeProjectDocument(JSON.parse(encodeProjectDocument(authored)), catalog);
    expect(loaded).toEqual(authored);
    const findings = simulateProjectAssembly(catalog, loaded).evaluation.findings;
    expect(findings.map((finding) => finding.code)).toContain('artificerConversionUnavailable');
    expect(findings).not.toContainEqual(
      expect.objectContaining({
        code: 'rewardMissing',
        owner: expect.objectContaining({ entryKey: replacement.entryKey }),
      }),
    );
  });
});

function withOccurrence(
  project: ProjectDocument,
  occurrenceId: string,
  update: (occurrence: RoomOccurrence) => unknown,
): ProjectDocument {
  return {
    ...project,
    route: {
      ...project.route,
      biomes: project.route.biomes.map((biome) =>
        biome.topology === undefined || biome.topology === null
          ? biome
          : {
              ...biome,
              topology: {
                ...biome.topology,
                occurrences: biome.topology.occurrences.map((occurrence) =>
                  occurrence.occurrenceId === occurrenceId
                    ? (update(occurrence) as RoomOccurrence)
                    : occurrence,
                ),
              },
            },
      ),
    },
  } as ProjectDocument;
}

/** The Pom at `role` targets its first eligible trait, as its own candidate offers. */
function withPomTarget(
  project: ProjectDocument,
  role: ReturnType<typeof createAcquisitionRoleAddress>,
): ProjectDocument {
  const levelResolution = createLevelResolutionAddress(role.owner, role.acquisitionRole);
  const keys =
    levelResolutionCandidateForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, project),
      levelResolution,
    )?.surface.eligibleTargetTraitKeys ?? [];
  if (keys[0] === undefined) throw new Error('no Pom target');
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceLevelResolution',
    levelResolution,
    value: { kind: 'choice', offeredTraitKeys: keys.slice(0, 3), selectedTraitKey: keys[0] },
  });
}

function acquisitionConversion(
  project: ProjectDocument,
  acquisition: ReturnType<typeof createAcquisitionRoleAddress>,
) {
  const result = createPreparedProjectCandidateSession(
    catalog,
    simulateProjectAssembly(catalog, project),
  ).evaluate({ kind: 'acquisitionConversion', acquisition });
  if (result.kind !== 'acquisitionConversion') throw new Error('no conversion context');
  return result.result;
}
