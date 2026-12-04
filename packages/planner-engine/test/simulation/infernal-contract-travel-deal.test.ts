import { ordinaryPositionFor } from '../support/route-position';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createBiomeAddress,
  createShopOfferAddress,
  createOccurrenceId,
  createDefaultAuthoredHexTree,
  semanticAddressKey,
  type AuthoredRewardState,
} from '@run-planner/engine/authored-project';
import {
  assessShopInventory,
  findShopIndexedGenerationWitnesses,
  factsWithHistory,
  type AuthoredShopOffer,
  type RewardKernelFacts,
  type ResolvedRewardOffer,
} from '@run-planner/engine/reward-kernel';
import { describe, expect, it } from 'vitest';
import { createDefaultRoomState } from '../../src/authored-project/room-state/defaults';
import { createDefaultRoomEncounterState } from '../../src/authored-project/room-state/encounter-envelope';
import { createUnresolvedAcquisitionRewardState } from '../../src/authored-project/traits/state';
import {
  ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY,
  echoShopDuplicateOffer,
} from '../../src/authored-project/shop';
import {
  INFERNAL_CONTRACT_ENTRY_KEY,
  INFERNAL_CONTRACT_PEDESTAL_SITE_KEY,
} from '../../src/authored-project/infernal-contract-pedestal';
import { spawnInfernalContractPedestal } from '../../src/simulation/rewards/biome/offer-lifecycle/infernal-contract-pedestal';
import { settleInfernalContractPedestalPickup } from '../../src/simulation/rewards/biome/encounter-acquisition/infernal-contract-pedestal-pickup';
import { materializeAuthoredRoom } from '../../src/simulation/materialization/rooms/assemble';
import { processShopInventory } from '../../src/simulation/rewards/shop/inventory';
import {
  completePendingShopAcquisitionSite,
  settleShopAcquisitionSite,
} from '../../src/simulation/rewards/shop/settlement';
import { mergeRewardFindingEmissions } from '../../src/simulation/rewards/findings';
import { type RewardBranchState } from '../../src/simulation/rewards/branch-primitives';
import { attachTraitHistory, foldTraitHistoryEvents } from '../../src/simulation/traits';
import { createKeepsakeState } from '../../src/simulation/keepsakes/state';
import { initializeTestRewardBranch } from '../support/arcana-fear';
import { replaceSimulationTraitHistory } from '../../src/simulation/state/transitions';
import { installHexTree } from '../../src/simulation/hex-progress';
import { matureGodHistoryRecords } from '../support/god-history';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import {
  qBiome,
  qOccurrenceIds,
  surfaceTravelDealRefillAnvilProject,
  surfaceTravelDealRefillAnvilResult,
} from '@run-planner/test-fixtures/surface';

/** A lone room materialized outside a route: no doors lead from it. */
const LONE_ROOM = { decisions: [], occurrences: [] } as const;

const biome = createBiomeAddress('Underworld', 'F');
const loadout = { weaponKey: 'WeaponStaff', aspectKey: 'StaffBase' } as const;

const explicitShopOffers: Readonly<Record<string, ResolvedRewardOffer>> = Object.freeze({
  Boon: Object.freeze({
    rewardType: 'RandomLoot',
    payload: Object.freeze({ kind: 'BoonSource', source: 'ApolloUpgrade' }),
  }),
  MajorNonBoon: Object.freeze({ rewardType: 'MaxHealthDrop' }),
  Minor: Object.freeze({ rewardType: 'MaxManaDrop' }),
  BoostedBoon: Object.freeze({ rewardType: 'StackUpgradeBig' }),
  MixedProgress: Object.freeze({ rewardType: 'MaxHealthDrop' }),
  Survival: Object.freeze({ rewardType: 'HealBigDrop' }),
  PremiumProgress: Object.freeze({ rewardType: 'MaxHealthDropBig' }),
  MetaProgress: Object.freeze({ rewardType: 'CardUpgradePointsDrop' }),
  MixedProgress1: Object.freeze({ rewardType: 'MaxHealthDrop' }),
  MixedProgress2: Object.freeze({ rewardType: 'MaxManaDrop' }),
  LargeSurvival: Object.freeze({ rewardType: 'HealBigDrop' }),
});

function authoredShopReward(
  offer: ResolvedRewardOffer,
  profileKey: 'WorldShop' | 'I_WorldShop' | 'Q_WorldShop' | 'ZagPedestalOptions' = 'WorldShop',
): AuthoredRewardState {
  const state = createUnresolvedAcquisitionRewardState(
    catalog,
    offer,
    {
      kind: 'shopProfile',
      key: profileKey,
    },
    'Underworld',
  );
  const source = offer.payload?.kind === 'BoonSource' ? offer.payload.source : undefined;
  const traitOffer =
    offer.rewardType === 'SpellDrop'
      ? Object.freeze({
          kind: 'traits' as const,
          giverKey: 'SpellDrop',
          options: Object.freeze([
            { traitKey: 'SpellPolymorphTrait' },
            { traitKey: 'SpellMeteorTrait' },
            { traitKey: 'SpellTransformTrait' },
          ] as const),
          selectedOptionKey: 'option1' as const,
          rarificationActions: Object.freeze([]),
          hexTree: createDefaultAuthoredHexTree(catalog, 'SpellPolymorphTrait'),
        })
      : source === 'ApolloUpgrade'
        ? Object.freeze({
            kind: 'traits' as const,
            giverKey: 'Apollo',
            options: Object.freeze([
              { traitKey: 'ApolloWeaponBoon', rarity: 'Common' as const },
              { traitKey: 'ApolloSpecialBoon', rarity: 'Common' as const },
              { traitKey: 'ApolloCastBoon', rarity: 'Common' as const },
            ] as const),
            selectedOptionKey: 'option1' as const,
            rarificationActions: Object.freeze([]),
          })
        : source === 'HestiaUpgrade'
          ? Object.freeze({
              kind: 'traits' as const,
              giverKey: 'Hestia',
              options: Object.freeze([
                { traitKey: 'HestiaWeaponBoon', rarity: 'Common' as const },
                { traitKey: 'HestiaSpecialBoon', rarity: 'Common' as const },
                { traitKey: 'HestiaCastBoon', rarity: 'Common' as const },
              ] as const),
              selectedOptionKey: 'option1' as const,
              rarificationActions: Object.freeze([]),
            })
          : source === 'ZeusUpgrade'
            ? Object.freeze({
                kind: 'traits' as const,
                giverKey: 'Zeus',
                options: Object.freeze([
                  { traitKey: 'ZeusWeaponBoon', rarity: 'Common' as const },
                  { traitKey: 'ZeusSpecialBoon', rarity: 'Common' as const },
                  { traitKey: 'ZeusCastBoon', rarity: 'Common' as const },
                ] as const),
                selectedOptionKey: 'option1' as const,
                rarificationActions: Object.freeze([]),
              })
            : undefined;
  return Object.freeze({
    ...state,
    traitOffersByAcquisitionRole: Object.freeze(
      Object.fromEntries(
        Object.entries(state.traitOffersByAcquisitionRole).map(([role, value]) => [
          role,
          value ?? traitOffer ?? null,
        ]),
      ),
    ),
    ...(state.levelResolutionsByAcquisitionRole === undefined
      ? {}
      : {
          levelResolutionsByAcquisitionRole: Object.freeze(
            Object.fromEntries(
              Object.keys(state.levelResolutionsByAcquisitionRole).map((role) => [
                role,
                {
                  kind: 'choice' as const,
                  offeredTraitKeys: Object.freeze([]),
                  selectedTraitKey: null,
                },
              ]),
            ),
          ),
        }),
  });
}

function authoredDerivedReward(
  frontier: {
    readonly evaluateOffer?: (offer: ResolvedRewardOffer) => { readonly supported: boolean };
  },
  offer: ResolvedRewardOffer,
  profileKey: 'WorldShop' | 'I_WorldShop' | 'Q_WorldShop' = 'WorldShop',
): AuthoredRewardState {
  if (frontier.evaluateOffer?.(offer).supported !== true) {
    throw new Error(`explicit derived fixture offer ${offer.rewardType} is unsupported`);
  }
  return authoredShopReward(offer, profileKey);
}

function baseFacts(enteredBiomes = 4, routeKey = 'Underworld'): RewardKernelFacts {
  return {
    requirements: {
      routeKey,
      counters: {
        biomeDepthCache: 4,
        biomeEncounterDepth: 2,
        encounterDepth: 7,
        enteredBiomes,
        upgradableTraitCount: 1,
      },
      records: {
        biomeUseRecord: {},
        lootTypeHistory: {},
        roomsEntered: {},
        useRecord: {},
        ...matureGodHistoryRecords(),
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
    },
  };
}

function seededBranch(options: {
  readonly contract?: boolean;
  readonly echo?: boolean;
  readonly travel?: boolean;
  readonly timePiece?: boolean;
  readonly startingSpell?: boolean;
  readonly yarnUses?: number;
}) {
  const events = [
    ...(options.contract === true
      ? [
          {
            kind: 'directTraitGrant' as const,
            owner: { kind: 'project' as const },
            acquisitionRole: 'directTraitGrant' as const,
            sequence: 1,
            acquisitionPoint: 'seed',
            sourceTraitKey: 'InfernalContractBoon',
            traitKey: 'InfernalContractBoon',
          },
        ]
      : []),
    ...(options.travel === true
      ? [
          {
            kind: 'traitOffer' as const,
            owner: { kind: 'project' as const },
            acquisitionRole: 'seed',
            sequence: 2,
            giverKey: 'Hermes',
            options: Object.freeze([{ traitKey: 'RestockBoon', rarity: 'Epic' as const }] as const),
            selectedOptionKey: 'option1' as const,
            acquisitionPoint: 'seed',
          },
        ]
      : []),
    ...(options.echo === true
      ? [
          {
            kind: 'traitOffer' as const,
            owner: { kind: 'project' as const },
            acquisitionRole: 'seed',
            sequence: 3,
            giverKey: 'Echo',
            options: Object.freeze([{ traitKey: 'EchoDoubleShop' }] as const),
            selectedOptionKey: 'option1' as const,
            acquisitionPoint: 'seed',
            acquisitionIdentity: 'gate-b-echo',
          },
        ]
      : []),
  ];
  const traits = foldTraitHistoryEvents(catalog, events);
  const seed = initializeTestRewardBranch();
  return Object.freeze({
    ...seed,
    state: Object.freeze({
      ...seed.state,
      ...(options.startingSpell === true
        ? installHexTree(
            catalog,
            seed,
            'SpellPolymorphTrait',
            createDefaultAuthoredHexTree(catalog, 'SpellPolymorphTrait'),
          ).state
        : {}),
      ...(options.timePiece === true
        ? { keepsakes: createKeepsakeState(catalog, 'GoldifyKeepsake', seed.state.arcanaFear) }
        : {}),
      ...(options.yarnUses === undefined
        ? {}
        : {
            stygianWell: Object.freeze({ ...seed.state.stygianWell, yarnUses: options.yarnUses }),
          }),
      rewardHistory: attachTraitHistory(
        {
          ...seed.state.rewardHistory,
          useRecord:
            options.startingSpell === true
              ? { ...seed.state.rewardHistory.useRecord, SpellDrop: 1 }
              : seed.state.rewardHistory.useRecord,
        },
        traits,
      ),
      traitHistory: traits,
    }),
  });
}

function settle(options: {
  readonly order: readonly string[];
  readonly contract?: boolean;
  readonly travel?: boolean;
  readonly travelChild?: AuthoredRewardState;
  readonly travelOptionKey?: string;
  readonly timePiece?: boolean;
  readonly contractRewardType?:
    'BlindBoxLoot' | 'StackUpgradeBig' | 'StackUpgrade' | 'TalentBigDrop' | 'TalentDrop';
  readonly contractGold?: boolean;
  readonly contractBlindBoxSource?: string;
  readonly echo?: boolean;
  readonly echoDuplicateSourceKey?: string;
  readonly echoDuplicateChild?: AuthoredRewardState;
  readonly shopOfferOverrides?: Readonly<Record<string, AuthoredRewardState>>;
  readonly roomGameName?: 'F_PreBoss01' | 'I_PreBoss02' | 'Q_PreBoss01';
  readonly enteredBiomes?: number;
  readonly partial?: boolean;
  readonly startingSpell?: boolean;
  readonly missingContract?: boolean;
  readonly unresolvedContract?: boolean;
  readonly yarnUses?: number;
}) {
  const roomGameName = options.roomGameName ?? 'F_PreBoss01';
  const declaration = catalog.rooms.byKey[roomGameName];
  if (declaration?.infernalContractReward === undefined)
    throw new Error('missing F Preboss Contract declaration');
  const state = createDefaultRoomState(catalog, declaration, {
    routeKey: 'Underworld',
    role: 'prebossShop',
    entryActive: true,
    loadout,
  });
  if (state.kind !== 'shop' || state.shop === undefined) throw new Error('missing World Shop');
  const contractRewardType = options.contractRewardType ?? 'BlindBoxLoot';
  const rewardDeclaration = catalog.rewards.rewardTypes.byKey[contractRewardType];
  if (rewardDeclaration === undefined) throw new Error('missing Contract reward declaration');
  const selectedContractBase = authoredShopReward(
    Object.freeze({
      rewardType: contractRewardType,
      ...(contractRewardType === 'BlindBoxLoot'
        ? {
            payload: Object.freeze({
              kind: 'BoonSource' as const,
              source: options.contractBlindBoxSource ?? 'ApolloUpgrade',
            }),
          }
        : {}),
    }),
  );
  const selectedContract =
    options.contractGold !== true
      ? selectedContractBase
      : Object.freeze({
          ...selectedContractBase,
          dispositionByAcquisitionRole: Object.freeze(
            Object.fromEntries(
              Object.keys(selectedContractBase.dispositionByAcquisitionRole).map((role) => [
                role,
                { kind: 'timePiece' as const },
              ]),
            ),
          ),
        });
  const shopState = Object.freeze({
    ...state,
    shop: Object.freeze({
      ...state.shop,
      ...(options.travelChild === undefined
        ? {}
        : {
            travelDealRefill: Object.freeze({
              optionKey:
                options.travelOptionKey ??
                catalog.rewards.shops.byKey[state.shop.profileKey]?.groups.values
                  .flatMap((group) => group.options.values)
                  .find((option) => option.rewardType === options.travelChild!.offer.rewardType)
                  ?.key ??
                null,
              reward:
                options.travelChild.offer.rewardType === 'BlindBoxLoot'
                  ? {
                      offer: { rewardType: 'BlindBoxLoot' },
                      traitOffersByAcquisitionRole: {},
                      dispositionByAcquisitionRole: {},
                    }
                  : options.travelChild,
            }),
          }),
      offers: Object.freeze(
        Object.fromEntries(
          Object.keys(state.shop.offers).map((key) => [
            key,
            Object.freeze({
              optionKey: null,
              reward:
                options.shopOfferOverrides?.[key] ??
                authoredShopReward(
                  explicitShopOffers[key] ??
                    (() => {
                      throw new Error(`missing explicit Shop fixture offer for ${key}`);
                    })(),
                  state.shop!.profileKey as 'WorldShop' | 'I_WorldShop' | 'Q_WorldShop',
                ),
            }),
          ]),
        ),
      ),
    }),
  });
  const pedestalReward =
    options.missingContract === true
      ? null
      : options.unresolvedContract === true
        ? createUnresolvedAcquisitionRewardState(
            catalog,
            { rewardType: contractRewardType },
            { kind: 'shopProfile', key: 'ZagPedestalOptions' },
            'Underworld',
          )
        : contractRewardType === 'BlindBoxLoot'
          ? authoredShopReward({ rewardType: contractRewardType }, 'ZagPedestalOptions')
          : selectedContract;
  const occurrence = Object.freeze({
    occurrenceId: createOccurrenceId('gate-b-f-preboss'),
    gameName: declaration.gameName,
    state: shopState,
    infernalContractPedestal: Object.freeze({ optionKey: null, reward: pedestalReward }),
    acquisitionSites: Object.freeze({
      roomExit: Object.freeze({
        pickupEntries: Object.freeze({
          ...(options.travelChild?.offer.rewardType === 'BlindBoxLoot' &&
          options.order.includes('travelDealRefill')
            ? { travelDealRefill: options.travelChild }
            : {}),
          ...(options.echoDuplicateSourceKey === undefined ||
          options.echoDuplicateChild === undefined
            ? {}
            : {
                [ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY]: options.echoDuplicateChild,
              }),
        }),
      }),
      ...(contractRewardType === 'BlindBoxLoot' &&
      options.order.includes(INFERNAL_CONTRACT_ENTRY_KEY)
        ? {
            [INFERNAL_CONTRACT_PEDESTAL_SITE_KEY]: Object.freeze({
              pickupEntries: Object.freeze({ [INFERNAL_CONTRACT_ENTRY_KEY]: selectedContract }),
            }),
          }
        : {}),
    }),
    encounters: createDefaultRoomEncounterState(catalog, declaration, 'gate-b.encounters'),
    additionalExits: Object.freeze([]),
    roomActions: Object.freeze({
      order: Object.freeze(
        options.order.map((entryKey) =>
          entryKey === INFERNAL_CONTRACT_ENTRY_KEY
            ? Object.freeze({ kind: 'interactInfernalContractPedestal' as const })
            : shopState.shop?.offers[entryKey] !== undefined
              ? Object.freeze({ kind: 'interactShopOffer' as const, offerKey: entryKey })
              : Object.freeze({
                  kind: 'interactAcquisitionEntry' as const,
                  siteKey: 'roomExit',
                  entryKey,
                }),
        ),
      ),
    }),
  });
  const canonical = materializeAuthoredRoom({
    routePosition: ordinaryPositionFor(
      catalog,
      roomGameName === 'Q_PreBoss01'
        ? createBiomeAddress('Surface', 'Q')
        : roomGameName === 'I_PreBoss02'
          ? createBiomeAddress('Underworld', 'I')
          : biome,
    ),
    catalog,
    biome:
      roomGameName === 'Q_PreBoss01'
        ? createBiomeAddress('Surface', 'Q')
        : roomGameName === 'I_PreBoss02'
          ? createBiomeAddress('Underworld', 'I')
          : biome,
    topology: LONE_ROOM,
    room: declaration,
    occurrence,
    role: 'prebossShop',
    entered: true,
    loadout,
  });
  const facts = (
    state: RewardBranchState['state'],
    currentRoomShopOptionNames: ReadonlySet<string> = new Set(),
  ) =>
    factsWithHistory(
      baseFacts(options.enteredBiomes, roomGameName === 'Q_PreBoss01' ? 'Surface' : 'Underworld'),
      state.rewardHistory,
      currentRoomShopOptionNames,
    );
  const findings = new Map();
  const shopInventory = processShopInventory(seededBranch(options), {
    catalog,
    room: canonical,
    declaration,
    historySequence: 3,
    facts,
    fail: (detail) => {
      throw new Error(detail);
    },
  });
  // The pedestal spawns with the room's start events, after the Shop is stocked.
  const pedestal = spawnInfernalContractPedestal({
    catalog,
    historySequence: 3,
    room: canonical,
    declaration,
    branch: shopInventory.branch,
    facts,
  });
  const inventory = Object.freeze({
    ...shopInventory,
    branch: pedestal.branch,
    findingEmissions: Object.freeze([...shopInventory.findingEmissions, ...pedestal.findings]),
  });
  mergeRewardFindingEmissions(findings, inventory.findingEmissions);
  const settlement = settleOrder(canonical, declaration, inventory.branch, facts, options);
  mergeRewardFindingEmissions(findings, settlement.findingEmissions);
  return { canonical, declaration, facts, findings, settlement, inventory };
}

/**
 * Settles the authored order as the chronology does: Shop rows through the
 * pending Shop, the pedestal item through its own collect action.
 */
function settleOrder(
  room: ReturnType<typeof materializeAuthoredRoom>,
  declaration: NonNullable<(typeof catalog.rooms.byKey)[string]>,
  branch: RewardBranchState | undefined,
  facts: (state: RewardBranchState['state']) => ReturnType<typeof factsWithHistory>,
  options: { readonly order: readonly string[]; readonly partial?: boolean },
) {
  const fail = (detail: string): never => {
    throw new Error(detail);
  };
  const shop = (
    current: RewardBranchState | undefined,
    order: readonly string[] | undefined,
    completeAfterOrder: boolean,
  ) =>
    settleShopAcquisitionSite(current, {
      catalog,
      room,
      declaration,
      historySequence: 4,
      ...(order === undefined ? {} : { order, completeAfterOrder }),
      facts,
      fail,
    });
  if (!options.order.includes(INFERNAL_CONTRACT_ENTRY_KEY))
    return options.partial === true
      ? shop(branch, options.order, false)
      : shop(branch, undefined, true);
  const at = options.order.indexOf(INFERNAL_CONTRACT_ENTRY_KEY);
  const before = options.order.slice(0, at);
  const after = options.order.slice(at + 1);
  const parts: {
    readonly findingEmissions: readonly import('../../src/simulation/finding-regions').FindingRegionEntry[];
    readonly roleFrontiers?: readonly unknown[];
    readonly derivedEntryFrontiers?: readonly unknown[];
    readonly traitChildSettlements?: readonly unknown[];
  }[] = [];
  let current = branch;
  if (before.length > 0) {
    const first = shop(current, before, false);
    parts.push(first);
    current = first.branch;
  }
  const pickup = settleInfernalContractPedestalPickup({
    catalog,
    room,
    declaration,
    sourceBranch: current,
    historySequence: 4,
    facts,
  });
  parts.push({
    findingEmissions: pickup.emissions.findings,
    roleFrontiers: pickup.emissions.acquisitionRoleFrontiers,
    derivedEntryFrontiers: pickup.emissions.derivedEntryFrontiers,
    traitChildSettlements: pickup.emissions.traitChildSettlements,
  });
  current = pickup.branch;
  const last = shop(current, after, options.partial !== true);
  parts.push(last);
  return Object.freeze({
    ...last,
    findingEmissions: Object.freeze(parts.flatMap((part) => part.findingEmissions)),
    roleFrontiers: Object.freeze(parts.flatMap((part) => part.roleFrontiers ?? [])),
    derivedEntryFrontiers: Object.freeze(parts.flatMap((part) => part.derivedEntryFrontiers ?? [])),
    traitChildSettlements: Object.freeze(parts.flatMap((part) => part.traitChildSettlements ?? [])),
  }) as typeof last;
}

describe('Infernal Contract pedestal and Travel Deal chronology', () => {
  it('keeps repeated missing shop child settlement emissions local and deduplicated on merge', () => {
    const missingBoon = Object.freeze({
      ...authoredShopReward(
        Object.freeze({
          rewardType: 'RandomLoot' as const,
          payload: Object.freeze({ kind: 'BoonSource' as const, source: 'ApolloUpgrade' }),
        }),
      ),
      traitOffersByAcquisitionRole: Object.freeze({ source: null }),
    });
    const input = Object.freeze({
      order: Object.freeze(['Boon']),
      shopOfferOverrides: Object.freeze({ Boon: missingBoon }),
    });
    const first = settle(input);
    const repeated = settle(input);

    expect(first.settlement.findingEmissions).toEqual(repeated.settlement.findingEmissions);
    const merged = new Map();
    mergeRewardFindingEmissions(merged, first.settlement.findingEmissions);
    mergeRewardFindingEmissions(merged, repeated.settlement.findingEmissions);
    expect([...merged.values()].map((entry) => entry.finding.code)).toEqual(['traitOfferMissing']);
  });

  it('judges the restock at the first normal purchase and excludes Contract as a trigger', () => {
    const empty = settle({ order: [], travel: true });
    const inventoryOwner = createShopOfferAddress(
      biome,
      empty.canonical.origin.occurrenceId,
      'travelDealRefill',
    );
    // A Shop with Travel Deal held and nothing bought has nothing to restock yet.
    expect(empty.settlement.derivedEntryFrontiers).toEqual([]);
    const purchased = settle({ order: ['Boon'], travel: true });
    expect(purchased.settlement.derivedEntryFrontiers).toContainEqual(
      expect.objectContaining({ kind: 'travelDealRefill', inventoryOwner }),
    );

    const contractOnly = settle({
      order: ['infernalContractReward'],
      contract: true,
      travel: true,
    });
    expect(contractOnly.settlement.branch).toBeDefined();
    expect(
      contractOnly.settlement.derivedEntryFrontiers?.filter(
        (entry) => entry.kind === 'travelDealRefill',
      ),
    ).toEqual([]);
    expect(contractOnly.settlement.roleFrontiers?.[0]?.source.properties.paid).toBe(false);
    expect(
      contractOnly.settlement.branch?.state.traitHistory?.equippedTraits.InfernalContractBoon,
    ).not.toHaveProperty('rarity');
  });

  it('keeps Contract free and non-triggering before or after one paid normal purchase', () => {
    for (const order of [
      ['infernalContractReward', 'Minor'],
      ['Minor', 'infernalContractReward'],
    ] as const) {
      const result = settle({ order, contract: true, travel: true });
      expect(
        result.settlement.derivedEntryFrontiers?.find((entry) => entry.kind === 'travelDealRefill'),
      ).toMatchObject({ sourceOfferKey: 'Minor', slotIndex: 2 });
      expect(
        result.settlement.roleFrontiers?.find(
          (frontier) => frontier.settlement.entry.entryKey === 'infernalContractReward',
        )?.source.properties.paid,
      ).toBe(false);
      expect(
        result.settlement.roleFrontiers?.find(
          (frontier) => frontier.settlement.entry.entryKey === 'Minor',
        )?.source.properties.paid,
      ).toBe(true);
    }
  });

  it('retains generated Shop source facts through a split settlement and interleaved Contract acquisition', () => {
    const first = settle({
      order: ['Minor'],
      contract: true,
      contractRewardType: 'StackUpgrade',
      travel: true,
      echo: true,
      partial: true,
    });
    const declaration = catalog.rooms.byKey.F_PreBoss01;
    if (declaration === undefined) throw new Error('missing F Preboss declaration');
    const shopKey = semanticAddressKey(first.canonical.origin);
    const firstPending = first.settlement.branch?.state.pendingShops[shopKey];
    const goldFrontier = first.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'echoDoubleShopReward',
    );
    if (
      firstPending?.goldMaterialization === undefined ||
      firstPending.travelRefill === undefined ||
      goldFrontier === undefined
    )
      throw new Error('first Shop purchase did not materialize Gold');
    const goldMaterialization = firstPending.goldMaterialization;
    const travelGenerationFacts = firstPending.travelRefill.generationFacts;
    expect(firstPending.travelRefill).toMatchObject({ sourceOfferKey: 'Minor', slotIndex: 2 });

    const facts = (state: RewardBranchState['state']) =>
      factsWithHistory(baseFacts(), state.rewardHistory, new Set());
    const pickup = settleInfernalContractPedestalPickup({
      catalog,
      room: first.canonical,
      declaration,
      sourceBranch: first.settlement.branch,
      historySequence: 5,
      facts,
    });
    const interleaved = {
      branch: pickup.branch,
      roleFrontiers: pickup.emissions.acquisitionRoleFrontiers,
    };
    const interleavedPending = interleaved.branch?.state.pendingShops[shopKey];
    expect(interleavedPending?.goldMaterialization).toBe(goldMaterialization);
    expect(interleavedPending?.travelRefill?.generationFacts).toBe(travelGenerationFacts);
    expect(goldFrontier.beforeEntry?.state.traitHistory?.events).toContainEqual(
      expect.objectContaining({
        kind: 'traitRemoval',
        acquisitionPoint: 'shopDuplicateMaterialized',
      }),
    );
    expect(
      interleaved.roleFrontiers?.some(
        (frontier) => frontier.settlement.entry.entryKey === INFERNAL_CONTRACT_ENTRY_KEY,
      ),
    ).toBe(true);

    const completed = completePendingShopAcquisitionSite(
      interleaved.branch,
      first.canonical.origin,
    );
    expect(completed?.state.pendingShops[shopKey]).toBeUndefined();
  });

  it('retains first-purchase legality without publishing purchase barriers', () => {
    for (const result of [
      settle({ order: ['Minor', 'MajorNonBoon'], travel: true }),
      settle({ order: ['Minor', 'MajorNonBoon'], echo: true }),
    ]) {
      expect(result.settlement.derivedEntryFrontiers).toEqual(
        expect.arrayContaining([expect.objectContaining({ sourceOfferKey: 'Minor' })]),
      );
      expect(result.settlement.timelineFacts?.dependencies).toEqual([]);
    }
  });

  it('requires active pedestal inventory without requiring collection or its acquisition children', () => {
    const missing = settle({ order: [], contract: true, missingContract: true });
    expect(missing.inventory.findingEmissions.map((entry) => entry.finding)).toEqual([
      expect.objectContaining({
        code: 'rewardMissing',
        origin: expect.objectContaining({ kind: 'infernalContractPedestal' }),
      }),
    ]);
    for (const contractRewardType of ['BlindBoxLoot', 'StackUpgrade', 'StackUpgradeBig'] as const) {
      const uncollected = settle({
        order: [],
        contract: true,
        contractRewardType,
        unresolvedContract: true,
      });
      expect([...uncollected.findings.values()], contractRewardType).toEqual([]);
      expect(uncollected.settlement.branch).toBeDefined();
    }
    expect([...settle({ order: [], missingContract: true }).findings.values()]).toEqual([]);
  });

  it('rejects a pedestal Path even when the first Hex is acquired later in the Shop', () => {
    const result = settle({
      order: ['Minor'],
      contract: true,
      contractRewardType: 'TalentDrop',
      unresolvedContract: true,
      shopOfferOverrides: { Minor: authoredShopReward({ rewardType: 'SpellDrop' }) },
    });
    expect(result.inventory.findingEmissions.map((entry) => entry.finding.code)).toEqual([
      'shopOfferUnavailable',
    ]);
  });

  it.each(['TalentDrop', 'TalentBigDrop'] as const)(
    'validates uncollected %s against entry Hex eligibility',
    (contractRewardType) => {
      const unavailable = settle({
        order: [],
        contract: true,
        contractRewardType,
        unresolvedContract: true,
      });
      expect(unavailable.inventory.findingEmissions.map((entry) => entry.finding.code)).toEqual([
        'shopOfferUnavailable',
      ]);
      const available = settle({
        order: [],
        contract: true,
        contractRewardType,
        unresolvedContract: true,
        startingSpell: true,
      });
      expect([...available.findings.values()]).toEqual([]);
      const alreadyInShop = settle({
        order: [],
        contract: true,
        startingSpell: true,
        contractRewardType,
        shopOfferOverrides: { Minor: authoredShopReward({ rewardType: 'TalentDrop' }) },
      });
      expect(alreadyInShop.inventory.findingEmissions.map((entry) => entry.finding.code)).toEqual([
        'shopOfferUnavailable',
      ]);
    },
  );

  it('derives one exact indexed fresh refill after the first paid offer and settles it as paid', () => {
    const derived = settle({ order: ['MajorNonBoon'], travel: true });
    const refill = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    expect(refill).toMatchObject({
      sourceOfferKey: 'MajorNonBoon',
      slotIndex: 1,
      address: { entryKey: 'travelDealRefill' },
    });
    if (refill === undefined) throw new Error('missing derived refill frontier');
    const refillReward = authoredDerivedReward(refill, { rewardType: 'RoomRewardHealDrop' });

    const purchased = settle({
      order: ['MajorNonBoon', 'travelDealRefill'],
      travel: true,
      travelChild: refillReward,
    });
    expect([...purchased.findings.values()]).toEqual([]);
    expect(purchased.settlement.branch).toBeDefined();
    expect(
      purchased.settlement.roleFrontiers?.find(
        (frontier) => frontier.settlement.entry.entryKey === 'travelDealRefill',
      )?.source.properties.paid,
    ).toBe(true);
  });

  it("builds a restocked boon from the state its trigger's screen close left", () => {
    // The restock spawns inside the bought screen's close and that close rebuilds it, so
    // it reads the bought boon and the close's Yarn spend.
    type Rarity = 'Rare' | 'Epic';
    const ranked = (
      reward: AuthoredRewardState,
      rarities: readonly [Rarity, Rarity, Rarity],
      selectedOptionKey: 'option1' | 'option3',
    ): AuthoredRewardState => {
      const screen = reward.traitOffersByAcquisitionRole.source;
      if (screen?.kind !== 'traits') throw new Error('expected a god screen');
      return Object.freeze({
        ...reward,
        traitOffersByAcquisitionRole: Object.freeze({
          source: Object.freeze({
            ...screen,
            options: Object.freeze([
              { traitKey: screen.options[0].traitKey, rarity: rarities[0] },
              { traitKey: screen.options[1]!.traitKey, rarity: rarities[1] },
              { traitKey: screen.options[2]!.traitKey, rarity: rarities[2] },
            ] as const),
            selectedOptionKey,
          }),
        }),
      });
    };
    const apollo = ranked(
      authoredShopReward(explicitShopOffers.Boon!),
      ['Rare', 'Rare', 'Rare'],
      'option1',
    );
    const zeus = Object.freeze({
      rewardType: 'RandomLoot' as const,
      payload: Object.freeze({ kind: 'BoonSource' as const, source: 'ZeusUpgrade' }),
    });
    const base = { travel: true, yarnUses: 2, shopOfferOverrides: { Boon: apollo } } as const;
    const derived = settle({ ...base, order: ['Boon'] });
    const refill = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    if (refill === undefined) throw new Error('missing derived refill frontier');
    const purchased = settle({
      ...base,
      order: ['Boon', 'travelDealRefill'],
      // Zeus's Strike replaces the Rare Apollo Strike one rarity up.
      travelChild: ranked(authoredDerivedReward(refill, zeus), ['Epic', 'Rare', 'Rare'], 'option3'),
    });
    expect([...purchased.findings.values()]).toEqual([]);
    const restocked = purchased.settlement.branch?.traitEvaluations?.find(
      (evaluation) =>
        evaluation.address.kind === 'shopOffer' &&
        evaluation.address.offerKey === 'travelDealRefill',
    );
    expect(restocked?.generationState.traitHistory.equippedTraits.ApolloWeaponBoon).toBeDefined();
    expect(restocked?.generationState.stygianWell.yarnUses).toBe(1);
    expect(purchased.settlement.branch?.state.stygianWell.yarnUses).toBe(0);
  });

  it('explains a refill offer Travel Deal excludes or its slot does not stock', () => {
    const derived = settle({ order: ['MajorNonBoon'], travel: true });
    const refill = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    if (refill?.evaluateOffer === undefined) throw new Error('missing derived refill frontier');
    expect(refill.evaluateOffer({ rewardType: 'MaxHealthDrop' })).toEqual({
      findings: [],
      supported: false,
      exclusions: [{ kind: 'shopExcluded', name: 'MaxHealthDrop' }],
    });
    expect(refill.evaluateOffer({ rewardType: 'MaxManaDrop' })).toEqual({
      findings: [],
      supported: false,
      exclusions: [{ kind: 'notInShop', profileKey: 'WorldShop', slotIndex: 1 }],
    });
  });

  it('retains the exact refill frontier when the selected child is stale', () => {
    const staleChild = createUnresolvedAcquisitionRewardState(
      catalog,
      Object.freeze({
        rewardType: 'BlindBoxLoot' as const,
        payload: Object.freeze({ kind: 'BoonSource' as const, source: 'ApolloUpgrade' }),
      }),
      { kind: 'shopProfile', key: 'WorldShop' },
      'Underworld',
    );
    const result = settle({
      order: ['MajorNonBoon', 'travelDealRefill'],
      travel: true,
      travelChild: staleChild,
    });
    expect(
      result.settlement.derivedEntryFrontiers?.find((entry) => entry.kind === 'travelDealRefill'),
    ).toMatchObject({ sourceOfferKey: 'MajorNonBoon', slotIndex: 1 });
    expect([...result.findings.values()].map((entry) => entry.finding)).toContainEqual(
      expect.objectContaining({
        code: 'shopPurchaseUnavailable',
        origin: expect.objectContaining({ entryKey: 'travelDealRefill' }),
      }),
    );
  });

  it('rebinds the singleton source and indexed slot when a different normal purchase comes first', () => {
    const minor = settle({ order: ['Minor'], travel: true });
    const major = settle({ order: ['MajorNonBoon'], travel: true });
    expect(
      minor.settlement.derivedEntryFrontiers?.filter((entry) => entry.kind === 'travelDealRefill'),
    ).toMatchObject([
      { address: { entryKey: 'travelDealRefill' }, sourceOfferKey: 'Minor', slotIndex: 2 },
    ]);
    expect(
      major.settlement.derivedEntryFrontiers?.filter((entry) => entry.kind === 'travelDealRefill'),
    ).toMatchObject([
      {
        address: { entryKey: 'travelDealRefill' },
        sourceOfferKey: 'MajorNonBoon',
        slotIndex: 1,
      },
    ]);
  });

  it('keeps premature and missing selected refills exact at the singleton entry', () => {
    const derived = settle({ order: ['MajorNonBoon'], travel: true });
    const frontier = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    if (frontier === undefined) throw new Error('missing Travel frontier');
    const authoredReward = authoredDerivedReward(frontier, { rewardType: 'RoomRewardHealDrop' });
    for (const result of [
      settle({ order: ['travelDealRefill'], travel: true, travelChild: authoredReward }),
      settle({ order: ['MajorNonBoon', 'travelDealRefill'], travel: true }),
    ]) {
      expect([...result.findings.values()].map((entry) => entry.finding)).toContainEqual(
        expect.objectContaining({
          code: 'shopPurchaseUnavailable',
          origin: expect.objectContaining({ entryKey: 'travelDealRefill' }),
        }),
      );
    }
  });

  it('lets Spell trigger Travel while Echo stays armed for the next paid non-Spell purchase', () => {
    const spell = authoredShopReward(Object.freeze({ rewardType: 'SpellDrop' as const }));
    const derived = settle({
      order: ['Minor'],
      travel: true,
      echo: true,
      shopOfferOverrides: { Minor: spell },
    });
    const refill = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    if (refill === undefined) throw new Error('missing Spell-triggered refill');
    const refillReward = authoredDerivedReward(refill, { rewardType: 'MaxManaDrop' });
    expect(refill).toMatchObject({ sourceOfferKey: 'Minor', slotIndex: 2 });
    expect(
      derived.settlement.branch?.state.traitHistory?.equippedTraits.EchoDoubleShop,
    ).toBeDefined();

    const source = derived.canonical.entryState?.offers.find(
      (offer) => offer.offerKey === 'MajorNonBoon',
    );
    if (source === undefined) throw new Error('missing Major non-boon Shop source');
    const duplicateOffer = echoShopDuplicateOffer(catalog, source.offer);
    if (duplicateOffer === null) throw new Error('ordinary source unexpectedly needs fresh detail');
    const duplicate = createUnresolvedAcquisitionRewardState(
      catalog,
      duplicateOffer,
      {
        kind: 'shopProfile',
        key: 'WorldShop',
      },
      'Underworld',
    );
    const settled = settle({
      order: ['Minor', 'MajorNonBoon', 'echoDoubleShopReward', 'travelDealRefill'],
      travel: true,
      echo: true,
      travelChild: refillReward,
      echoDuplicateSourceKey: 'MajorNonBoon',
      echoDuplicateChild: duplicate,
      shopOfferOverrides: { Minor: spell },
    });
    expect([...settled.findings.values()]).toEqual([]);
    expect(
      settled.settlement.roleFrontiers?.map((frontier) => frontier.settlement.entry.entryKey),
    ).toEqual(['Minor', 'MajorNonBoon', ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY, 'travelDealRefill']);
    expect(
      settled.settlement.branch?.state.traitHistory?.equippedTraits.EchoDoubleShop,
    ).toBeUndefined();
    expect(
      settled.settlement.derivedEntryFrontiers?.filter(
        (entry) => entry.kind === 'travelDealRefill',
      ),
    ).toHaveLength(1);
  });

  it('keeps Gold armed when the Travel paid entry fails indexed generation support', () => {
    const spell = authoredShopReward(Object.freeze({ rewardType: 'SpellDrop' as const }));
    const impossibleRefill = createUnresolvedAcquisitionRewardState(
      catalog,
      Object.freeze({ rewardType: 'MaxHealthDrop' as const }),
      { kind: 'shopProfile', key: 'WorldShop' },
      'Underworld',
    );
    const rejected = settle({
      order: ['Minor', 'travelDealRefill'],
      travel: true,
      echo: true,
      travelChild: impossibleRefill,
      shopOfferOverrides: { Minor: spell },
    });
    const travel = rejected.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );

    expect(travel?.evaluateOffer?.(impossibleRefill.offer)).toMatchObject({ supported: false });
    expect([...rejected.findings.values()].map((entry) => entry.finding)).toContainEqual(
      expect.objectContaining({
        code: 'shopPurchaseUnavailable',
        origin: expect.objectContaining({ entryKey: 'travelDealRefill' }),
        evidence: { kind: 'travelDealRefillUnavailable' },
      }),
    );
    expect(rejected.settlement.derivedEntryFrontiers ?? []).not.toContainEqual(
      expect.objectContaining({ kind: 'echoDoubleShopReward' }),
    );
    expect(travel?.beforeEntry?.state.traitHistory?.equippedTraits.EchoDoubleShop).toBeDefined();
    expect(
      travel?.beforeEntry?.state.traitHistory?.events.filter(
        (event) => event.kind === 'traitRemoval',
      ),
    ).toEqual([]);
  });

  it('lets the Spell-triggered Travel refill own the later Gold duplicate pickup', () => {
    const spell = authoredShopReward(Object.freeze({ rewardType: 'SpellDrop' as const }));
    const derived = settle({
      order: ['Minor'],
      travel: true,
      echo: true,
      shopOfferOverrides: { Minor: spell },
    });
    const refill = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    if (refill === undefined) throw new Error('missing Spell-triggered refill');
    const refillReward = authoredDerivedReward(refill, { rewardType: 'MaxManaDrop' });
    const duplicate = createUnresolvedAcquisitionRewardState(
      catalog,
      echoShopDuplicateOffer(catalog, refillReward.offer)!,
      { kind: 'shopProfile', key: 'WorldShop' },
      'Underworld',
    );
    const settled = settle({
      order: ['Minor', 'travelDealRefill', 'echoDoubleShopReward'],
      travel: true,
      echo: true,
      travelChild: refillReward,
      echoDuplicateSourceKey: 'travelDealRefill',
      echoDuplicateChild: duplicate,
      shopOfferOverrides: { Minor: spell },
    });
    expect([...settled.findings.values()]).toEqual([]);
    expect(
      settled.settlement.roleFrontiers?.map((frontier) => frontier.settlement.entry.entryKey),
    ).toEqual(['Minor', 'travelDealRefill', ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY]);
    expect(
      settled.settlement.branch?.state.traitHistory?.equippedTraits.EchoDoubleShop,
    ).toBeUndefined();
  });

  it('freezes Travel after Gold materialization on the same non-Spell purchase', () => {
    const derived = settle({ order: ['Minor'], travel: true, echo: true });
    const refill = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    if (refill === undefined) throw new Error('missing Minor-triggered refill');
    const refillReward = authoredDerivedReward(refill, { rewardType: 'SpellDrop' });
    expect(refill.beforeEntry?.state.traitHistory?.equippedTraits.EchoDoubleShop).toBeUndefined();
    const source = derived.canonical.entryState?.offers.find((offer) => offer.offerKey === 'Minor');
    if (source === undefined) throw new Error('missing Minor Shop source');
    const duplicateOffer = echoShopDuplicateOffer(catalog, source.offer);
    if (duplicateOffer === null) throw new Error('ordinary source unexpectedly needs fresh detail');
    const duplicate = createUnresolvedAcquisitionRewardState(
      catalog,
      duplicateOffer,
      {
        kind: 'shopProfile',
        key: 'WorldShop',
      },
      'Underworld',
    );
    const settled = settle({
      order: ['Minor', 'echoDoubleShopReward', 'travelDealRefill'],
      travel: true,
      echo: true,
      travelChild: refillReward,
      echoDuplicateSourceKey: 'Minor',
      echoDuplicateChild: duplicate,
    });
    expect([...settled.findings.values()]).toEqual([]);
    expect(
      settled.settlement.roleFrontiers?.map((frontier) => frontier.settlement.entry.entryKey),
    ).toEqual(['Minor', ECHO_DOUBLE_SHOP_REWARD_ENTRY_KEY, 'travelDealRefill']);
    expect(
      settled.settlement.branch?.state.traitHistory?.equippedTraits.EchoDoubleShop,
    ).toBeUndefined();
    expect(
      settled.settlement.derivedEntryFrontiers?.filter(
        (entry) => entry.kind === 'travelDealRefill',
      ),
    ).toHaveLength(1);
  });

  it('keeps the ordinary and boosted Q Travel refill witnesses separate', () => {
    const derived = settle({
      order: ['MixedProgress1'],
      travel: true,
      roomGameName: 'Q_PreBoss01',
    });
    const refill = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    if (refill === undefined) throw new Error('missing Q Travel frontier');
    const profile = catalog.rewards.shops.byKey.Q_WorldShop;
    if (profile === undefined) throw new Error('missing Q World Shop');
    expect(
      new Set(
        findShopIndexedGenerationWitnesses(
          catalog.rewards,
          profile,
          0,
          Object.freeze({
            rewardType: 'RandomLoot' as const,
            payload: Object.freeze({ kind: 'BoonSource' as const, source: 'ApolloUpgrade' }),
          }),
          baseFacts(),
        ).map((witness) => witness.optionKeys[0]),
      ),
    ).toEqual(new Set(['RandomLoot', 'BoostedRandomLoot']));
    const refillReward = authoredDerivedReward(
      refill,
      Object.freeze({
        rewardType: 'RandomLoot' as const,
        payload: Object.freeze({ kind: 'BoonSource' as const, source: 'ApolloUpgrade' }),
      }),
      'Q_WorldShop',
    );
    for (const travelOptionKey of ['RandomLoot', 'BoostedRandomLoot']) {
      const settled = settle({
        order: ['MixedProgress1', 'travelDealRefill'],
        travel: true,
        travelChild: refillReward,
        travelOptionKey,
        roomGameName: 'Q_PreBoss01',
      });
      expect([...settled.findings.values()]).toEqual([]);
      expect(settled.settlement.branch).toBeDefined();
      expect(
        settled.settlement.branch?.traitEvaluations
          ?.filter((evaluation) => evaluation.acquisitionRole === 'source')
          .map((evaluation) => evaluation.source.boonRarityFacts?.itemOverride),
      ).toEqual([
        profile.groups.byKey.MixedProgress!.options.byKey[travelOptionKey]?.boonRarityOverride,
      ]);
    }
  });

  it('generates Mystery inventory after the trigger but resolves its source after intervening purchases', () => {
    const apollo = authoredShopReward(explicitShopOffers.Boon!);
    const mystery = authoredShopReward({
      rewardType: 'BlindBoxLoot',
      payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
    });
    const result = settle({
      order: ['Boon', 'infernalContractReward', 'travelDealRefill'],
      travel: true,
      contract: true,
      contractBlindBoxSource: 'HestiaUpgrade',
      shopOfferOverrides: {
        Boon: {
          ...apollo,
          traitOffersByAcquisitionRole: {
            source: {
              kind: 'traits',
              giverKey: 'Apollo',
              options: [
                { traitKey: 'ApolloSprintBoon', rarity: 'Common' },
                { traitKey: 'ApolloManaBoon', rarity: 'Common' },
                { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
              ],
              selectedOptionKey: 'option1',
            },
          },
        },
      },
      travelChild: {
        ...mystery,
        traitOffersByAcquisitionRole: {
          hiddenSource: {
            kind: 'traits',
            giverKey: 'Zeus',
            options: [
              { traitKey: 'ZeusWeaponBoon', rarity: 'Rare' },
              { traitKey: 'ZeusSpecialBoon', rarity: 'Common' },
              { traitKey: 'ZeusCastBoon', rarity: 'Common' },
            ],
            selectedOptionKey: 'option2',
          },
        },
      },
    });
    expect([...result.findings.values()]).toEqual([]);
    const generation = result.settlement.derivedEntryFrontiers?.find(
      (frontier) => frontier.kind === 'travelDealRefill',
    );
    const acquisition = result.settlement.derivedEntryFrontiers?.find(
      (frontier) =>
        frontier.kind === 'acquisitionResolvedReward' &&
        frontier.address.entryKey === 'travelDealRefill',
    );
    expect(
      generation?.beforeEntry?.state.traitHistory?.equippedTraits.HestiaWeaponBoon,
    ).toBeUndefined();
    expect(
      acquisition?.beforeEntry?.state.traitHistory?.equippedTraits.HestiaWeaponBoon,
    ).toBeDefined();
    expect(
      acquisition?.evaluateOffer?.({
        rewardType: 'BlindBoxLoot',
        payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
      }).supported,
    ).toBe(true);
    expect(
      result.settlement.branch?.state.traitHistory?.equippedTraits.ZeusSpecialBoon,
    ).toBeDefined();
  });

  it('does not retroactively refill when the first paid purchase grants Travel Deal', () => {
    const hermesBase = createUnresolvedAcquisitionRewardState(
      catalog,
      Object.freeze({ rewardType: 'ShopHermesUpgrade' as const }),
      { kind: 'shopProfile', key: 'WorldShop' },
      'Underworld',
    );
    const hermesTravel = Object.freeze({
      ...hermesBase,
      traitOffersByAcquisitionRole: Object.freeze({
        hermes: Object.freeze({
          kind: 'traits' as const,
          giverKey: 'Hermes',
          options: Object.freeze([
            { traitKey: 'RestockBoon', rarity: 'Epic' as const },
            { traitKey: 'HermesWeaponBoon', rarity: 'Epic' as const },
            { traitKey: 'HermesSpecialBoon', rarity: 'Epic' as const },
          ] as const),
          selectedOptionKey: 'option1' as const,
          rarificationActions: Object.freeze([]),
        }),
      }),
    });
    // Nor does the next purchase: only the first one is judged for Travel Deal.
    const result = settle({
      order: ['Boon', 'Minor'],
      shopOfferOverrides: { Boon: hermesTravel },
    });
    expect([...result.findings.values()]).toEqual([]);
    expect(result.settlement.branch?.state.rewardHistory.lootTypeHistory.HermesUpgrade).toBe(1);
    expect(result.settlement.branch?.state.traitHistory?.equippedTraits.RestockBoon?.rarity).toBe(
      'Epic',
    );
    expect(
      result.settlement.derivedEntryFrontiers?.some((entry) => entry.kind === 'travelDealRefill'),
    ).toBe(false);
  });

  it('restocks when the Q Preboss flush grants Travel Deal before the first purchase', () => {
    // The fourth biome's in-person Hermes flush lands in the Preboss Shop room;
    // its Hermes boon can grant Travel Deal after the Shop spawned.
    const opened = settle({
      order: [],
      partial: true,
      roomGameName: 'Q_PreBoss01',
      enteredBiomes: 4,
    });
    const atEntry = opened.settlement.branch!;
    expect(atEntry.state.traitHistory.equippedTraits.RestockBoon).toBeUndefined();
    const flushed = Object.freeze({
      ...atEntry,
      state: replaceSimulationTraitHistory(
        atEntry.state,
        foldTraitHistoryEvents(catalog, [
          ...atEntry.state.traitHistory.events,
          {
            kind: 'traitOffer' as const,
            owner: { kind: 'project' as const },
            acquisitionRole: 'flush',
            sequence: 4,
            giverKey: 'Hermes',
            options: Object.freeze([{ traitKey: 'RestockBoon', rarity: 'Epic' as const }] as const),
            selectedOptionKey: 'option1' as const,
            acquisitionPoint: 'flush',
          },
        ]),
      ),
    });
    const bought = settleShopAcquisitionSite(flushed, {
      catalog,
      room: opened.canonical,
      declaration: opened.declaration,
      historySequence: 5,
      order: ['MixedProgress1'],
      completeAfterOrder: true,
      facts: opened.facts,
      fail: (detail) => {
        throw new Error(detail);
      },
    });
    // The restocked slot awaits its stock.
    expect(bought.findingEmissions.map((entry) => entry.finding)).toEqual([
      expect.objectContaining({
        code: 'rewardMissing',
        origin: expect.objectContaining({ kind: 'shopOffer', offerKey: 'travelDealRefill' }),
      }),
    ]);
    expect(bought.derivedEntryFrontiers).toContainEqual(
      expect.objectContaining({ kind: 'travelDealRefill', sourceOfferKey: 'MixedProgress1' }),
    );
  });

  it.each(['StackUpgradeBig', 'StackUpgrade', 'TalentBigDrop', 'TalentDrop'] as const)(
    'lets Time Piece convert the free %s pedestal reward',
    (contractRewardType) => {
      const result = settle({
        order: ['infernalContractReward'],
        contract: true,
        timePiece: true,
        contractRewardType,
        contractGold: true,
        startingSpell:
          contractRewardType === 'TalentDrop' || contractRewardType === 'TalentBigDrop',
      });
      expect([...result.findings.values()]).toEqual([]);
      expect(result.settlement.branch).toBeDefined();
      expect(result.settlement.branch?.state.keepsakes.timePiece?.remainingCharges).toBe(3);
      expect(result.settlement.branch?.events).toContainEqual(
        expect.objectContaining({ kind: 'conversionToGold' }),
      );
    },
  );

  it('rejects Time Piece conversion for the free Contract Blind Box', () => {
    const result = settle({
      order: ['infernalContractReward'],
      contract: true,
      timePiece: true,
      contractRewardType: 'BlindBoxLoot',
      contractGold: true,
    });
    expect([...result.findings.values()].map((entry) => entry.finding.code)).toEqual([
      'timePieceConversionUnavailable',
      'timePieceConversionUnavailable',
    ]);
    expect(result.settlement.branch).toBeDefined();
    expect(result.settlement.branch?.state.keepsakes.timePiece?.remainingCharges).toBe(4);
    expect(
      result.settlement.branch?.events.some((event) => event.kind === 'conversionToGold'),
    ).toBe(false);
  });

  it('does not let a Contract Blind Box resolve to Hermes', () => {
    const result = settle({
      order: ['infernalContractReward'],
      contract: true,
      contractRewardType: 'BlindBoxLoot',
      contractBlindBoxSource: 'HermesUpgrade',
    });
    expect(result.settlement.branch).toBeUndefined();
    expect([...result.findings.values()].map((entry) => entry.finding.code)).toContain(
      'rewardAcquisitionUnavailable',
    );
  });

  it('explains a failing Travel Deal refill at its own entry, not at the Shop site', () => {
    const refill = createShopOfferAddress(qBiome, qOccurrenceIds.preboss, 'travelDealRefill');
    // Removing a Hammer the run does not hold makes the refill's Anvil illegal.
    const project = applyProjectCommand(surfaceTravelDealRefillAnvilProject(), catalog, {
      kind: 'ReplaceAnvilResult',
      acquisition: createAcquisitionRoleAddress(refill, 'self'),
      value: { ...surfaceTravelDealRefillAnvilResult, removedTraitKey: 'StaffTripleShotTrait' },
    });
    const findings = simulateProjectAssembly(catalog, project).evaluation.findings;
    expect(findings).toContainEqual(
      expect.objectContaining({ code: 'rewardAcquisitionUnavailable' }),
    );
    expect(findings.map((finding) => finding.origin.kind)).not.toContain('acquisitionSite');
  });

  it('applies raw-option exclusion identities and unrestricted fallback without conflation', () => {
    const profile = catalog.rewards.shops.byKey.WorldShop;
    if (profile === undefined) throw new Error('missing World Shop profile');
    const authored: readonly AuthoredShopOffer[] = profile.slots.values.map((slot) => ({
      offer: explicitShopOffers[slot.key]!,
    }));
    const facts = baseFacts();
    const hammerExcluded = assessShopInventory(
      catalog.rewards,
      profile,
      authored,
      facts,
      {},
      { excludedPurchaseInteractionNames: new Set(['WeaponUpgrade', 'WeaponUpgradeDrop']) },
    );
    expect(
      hammerExcluded.witnesses.every(
        (witness) =>
          !witness.optionKeys.some((key) => key?.startsWith('WeaponUpgradeDrop') === true),
      ),
    ).toBe(true);
    const hermesAuthored = authored.map((offer, index) =>
      index === 0 ? Object.freeze({ offer: { rewardType: 'ShopHermesUpgrade' } }) : offer,
    );
    const hermesExcluded = assessShopInventory(
      catalog.rewards,
      profile,
      hermesAuthored,
      facts,
      {},
      { excludedPurchaseInteractionNames: new Set(['HermesUpgrade', 'HermesUpgradeDrop']) },
    );
    expect(
      hermesExcluded.witnesses.some((witness) => witness.optionKeys.includes('ShopHermesUpgrade')),
    ).toBe(true);
    const concreteGodExcluded = assessShopInventory(
      catalog.rewards,
      profile,
      authored,
      facts,
      {},
      { excludedPurchaseInteractionNames: new Set(['ApolloUpgrade', 'ApolloUpgradeDrop']) },
    );
    expect(
      concreteGodExcluded.witnesses.some((witness) => witness.optionKeys.includes('RandomLoot')),
    ).toBe(true);

    const majorGroup = profile.groups.byKey.MajorNonBoon;
    if (majorGroup === undefined) throw new Error('missing World Shop major group');
    const fullyExcluded = new Set(majorGroup.options.values.map((option) => option.rewardType));
    expect(
      assessShopInventory(
        catalog.rewards,
        profile,
        authored,
        facts,
        {},
        {
          excludedPurchaseInteractionNames: fullyExcluded,
        },
      ).witnesses,
    ).toEqual([]);
    expect(
      assessShopInventory(catalog.rewards, profile, authored, facts).witnesses.length,
    ).toBeGreaterThan(0);
  });

  it.each([
    ['I_WorldShop', 0, 'BoostedRandomLoot'],
    ['Q_WorldShop', 0, 'BoostedRandomLoot'],
  ] as const)(
    'keeps the %s boosted wrapper available to the god whose pack was bought',
    (profileKey, slotIndex, optionKey) => {
      const profile = catalog.rewards.shops.byKey[profileKey];
      if (profile === undefined) throw new Error(`missing ${profileKey}`);
      const constraints = {
        excludedPurchaseInteractionNames: new Set(['ApolloUpgrade', 'ApolloUpgradeDrop']),
      };
      expect(
        findShopIndexedGenerationWitnesses(
          catalog.rewards,
          profile,
          slotIndex,
          { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
          baseFacts(),
          {},
          constraints,
        ).some((witness) => witness.optionKeys[slotIndex] === optionKey),
      ).toBe(true);
    },
  );

  it('preserves Q MixedProgress exact indexes and group without-replacement witnesses', () => {
    const profile = catalog.rewards.shops.byKey.Q_WorldShop;
    if (profile === undefined) throw new Error('missing Q World Shop profile');
    const authored: readonly AuthoredShopOffer[] = profile.slots.values.map((slot) => ({
      offer: explicitShopOffers[slot.key]!,
    }));
    expect(profile.slots.values.slice(0, 2).map((slot) => slot.groupKey)).toEqual([
      'MixedProgress',
      'MixedProgress',
    ]);
    const support = assessShopInventory(catalog.rewards, profile, authored, baseFacts());
    expect(support.witnesses.length).toBeGreaterThan(0);
    expect(
      support.witnesses.every((witness) => witness.optionKeys[0] !== witness.optionKeys[1]),
    ).toBe(true);
  });

  it('regenerates a genuine Q Travel refill at the purchased index with fresh peers', () => {
    const maxHealth = createUnresolvedAcquisitionRewardState(
      catalog,
      Object.freeze({ rewardType: 'MaxHealthDrop' as const }),
      { kind: 'shopProfile', key: 'Q_WorldShop' },
      'Underworld',
    );
    const maxMana = createUnresolvedAcquisitionRewardState(
      catalog,
      Object.freeze({ rewardType: 'MaxManaDrop' as const }),
      { kind: 'shopProfile', key: 'Q_WorldShop' },
      'Underworld',
    );
    const derived = settle({
      order: ['MixedProgress1'],
      roomGameName: 'Q_PreBoss01',
      travel: true,
      shopOfferOverrides: { MixedProgress1: maxHealth, MixedProgress2: maxMana },
    });
    const refill = derived.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    expect(refill).toMatchObject({ sourceOfferKey: 'MixedProgress1', slotIndex: 0 });
    expect(refill?.rewardTypes).toContain('RandomLoot');
    if (refill === undefined) throw new Error('missing Q Travel refill');
    const refillReward = authoredDerivedReward(
      refill,
      {
        rewardType: 'RandomLoot',
        payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
      },
      'Q_WorldShop',
    );
    const settled = settle({
      order: ['MixedProgress1', 'travelDealRefill'],
      roomGameName: 'Q_PreBoss01',
      travel: true,
      travelChild: refillReward,
      shopOfferOverrides: { MixedProgress1: maxHealth, MixedProgress2: maxMana },
    });
    expect([...settled.findings.values()]).toEqual([]);
    expect(settled.settlement.branch).toBeDefined();
  });

  it.each([['Q Shop', 'Q_PreBoss01', 4, 'Survival']] as const)(
    'preserves the selected Last Stand purchase for %s',
    (_label, roomGameName, enteredBiomes, offerKey) => {
      const profileKey = roomGameName === 'Q_PreBoss01' ? 'Q_WorldShop' : 'I_WorldShop';
      const result = settle({
        order: [offerKey],
        roomGameName,
        enteredBiomes,
        shopOfferOverrides: {
          [offerKey]: authoredShopReward(
            Object.freeze({ rewardType: 'LastStandDrop' as const }),
            profileKey,
          ),
        },
      });
      expect(result.settlement.branch?.state.rewardHistory.consumableRecord.LastStandDrop).toBe(1);
    },
  );

  it('publishes a visible Q Shop Last Stand offer without requiring its purchase', () => {
    const result = settle({
      order: [],
      roomGameName: 'Q_PreBoss01',
      enteredBiomes: 4,
      shopOfferOverrides: {
        Survival: authoredShopReward(
          Object.freeze({ rewardType: 'LastStandDrop' as const }),
          'Q_WorldShop',
        ),
      },
    });
    expect(
      result.settlement.branch?.state.rewardHistory.consumableRecord.LastStandDrop,
    ).toBeUndefined();
  });

  it('publishes Travel Deal at the later derived action, not the purchased Shop action', () => {
    const preferred = authoredShopReward(
      Object.freeze({ rewardType: 'LastStandDrop' as const }),
      'Q_WorldShop',
    );
    const initial = settle({
      order: ['Survival'],
      roomGameName: 'Q_PreBoss01',
      travel: true,
      shopOfferOverrides: { Survival: preferred },
    });
    const refill = initial.settlement.derivedEntryFrontiers?.find(
      (entry) => entry.kind === 'travelDealRefill',
    );
    if (refill === undefined) throw new Error('missing Travel Deal refill');
    const refillPreferred = authoredDerivedReward(
      refill,
      Object.freeze({ rewardType: 'ArmorBigBoost' as const }),
      'Q_WorldShop',
    );
    const settled = settle({
      order: ['Survival', 'travelDealRefill'],
      roomGameName: 'Q_PreBoss01',
      travel: true,
      travelChild: refillPreferred,
      shopOfferOverrides: { Survival: preferred },
    });
    expect(settled.settlement.branch).toBeDefined();
  });
});
