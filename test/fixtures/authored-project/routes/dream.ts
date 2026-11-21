import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAdditionalExitAddress,
  createOccurrenceAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  createBiomeAddress,
  createBatchRewardStoreAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createIncomingRewardAddress,
  createOccurrenceId,
  createRouteAddress,
  createHubDecisionAddress,
  createHubSlotAddress,
  createLocalVisitSlotAddress,
  createProjectDocument,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createShopOfferAddress,
  createInfernalContractPedestalAddress,
  createStartingRewardAddress,
  createTargetAddress,
  createTraitOfferAddress,
  type OccurrenceId,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import { loadSurfaceNCheckpoint } from '../checkpoints/surface';
import {
  answerTestNemesisBets,
  authorLegalTraitOffers,
  authorLegalPomResolutions,
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  purchaseTestHermesShrineOffer,
} from '../shared';
import { hubVisitActions } from '../hub-actions';

const qBiome = createBiomeAddress('Dream', 'Q');

/**
 * A command-authored public Dream itinerary. Only Q is configured for this
 * execution witness; F and N remain later legal Dream selections exercised
 * by the native cursor witness.
 */
export function dreamMixedPrefixProject(): ProjectDocument {
  let project = createProjectDocument(catalog, {
    projectId: 'execution-dream-q-f-n-h',
    routeKey: 'Dream',
    itineraryBiomeKeys: ['Q', 'F', 'N', 'H'],
    configuredBiomeCount: 1,
  });
  const qStart = project.route.biomes[0]!.topology!.startOccurrenceId;
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceStartingReward',
    reward: createStartingRewardAddress('Dream'),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(createIncomingRewardAddress(qBiome, qStart), 'source'),
    value: {
      kind: 'traits',
      giverKey: 'Apollo',
      options: [
        { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
        { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
        { traitKey: 'ApolloCastBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
    },
  });
  for (const [sourceOccurrenceId, targets] of [
    [qStart, [['dream-q-foyer', 'Q_Combat10']]],
    ['dream-q-foyer', [['dream-q-first-fork', 'Q_Combat03']]],
    [
      'dream-q-first-fork',
      [
        ['dream-q-first-miniboss', 'Q_MiniBoss02'],
        ['dream-q-first-miniboss-peer', 'Q_MiniBoss05'],
      ],
    ],
    ['dream-q-first-miniboss', [['dream-q-ordinary', 'Q_Combat01']]],
    ['dream-q-ordinary', [['dream-q-second-fork', 'Q_Combat12']]],
    [
      'dream-q-second-fork',
      [
        ['dream-q-second-miniboss', 'Q_MiniBoss03'],
        ['dream-q-second-miniboss-peer', 'Q_MiniBoss04'],
      ],
    ],
  ] as const) {
    const decision = createExitDecisionAddress(qBiome, {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId(sourceOccurrenceId),
    });
    project = applyProjectCommand(project, catalog, { kind: 'CreateBatch', decision });
    for (const [index, [occurrenceId, gameName]] of targets.entries()) {
      project = applyProjectCommand(project, catalog, {
        kind: 'CreateTarget',
        target: createTargetAddress(qBiome, decision.source, `exit${index + 1}`),
        occurrenceId: createOccurrenceId(occurrenceId),
        gameName,
      });
    }
    if (targets.length > 1) {
      project = applyProjectCommand(project, catalog, {
        kind: 'SetExitSelection',
        selection: createExitSelectionAddress(qBiome, decision.source),
        value: { kind: 'normal', exitKey: 'exit1' },
      });
    }
  }
  for (const [occurrenceId, source, giverKey, options] of [
    [
      'dream-q-first-miniboss',
      'AresUpgrade',
      'Ares',
      ['AresWeaponBoon', 'AresSpecialBoon', 'AresManaBoon'],
    ],
    [
      'dream-q-first-miniboss-peer',
      'ApolloUpgrade',
      'Apollo',
      ['ApolloWeaponBoon', 'ApolloSpecialBoon', 'ApolloCastBoon'],
    ],
  ] as const) {
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(qBiome, createOccurrenceId(occurrenceId)),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createIncomingRewardAddress(qBiome, createOccurrenceId(occurrenceId)),
        'source',
      ),
      value: {
        kind: 'traits',
        giverKey,
        options: [
          { traitKey: options[0], rarity: 'Rare' },
          { traitKey: options[1], rarity: 'Rare' },
          { traitKey: options[2], rarity: 'Rare' },
        ],
        selectedOptionKey: 'option1',
      },
    });
  }
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(qBiome, createOccurrenceId('dream-q-second-miniboss')),
    value: { rewardType: 'WeaponUpgrade' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(
      createIncomingRewardAddress(qBiome, createOccurrenceId('dream-q-second-miniboss')),
      'self',
    ),
    value: {
      kind: 'traits',
      giverKey: 'WeaponUpgrade',
      options: [
        { traitKey: 'StaffDoubleAttackTrait' },
        { traitKey: 'StaffLongAttackTrait' },
        { traitKey: 'StaffDashAttackTrait' },
      ],
      selectedOptionKey: 'option1',
    },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(qBiome, createOccurrenceId('dream-q-second-miniboss-peer')),
    value: { rewardType: 'StackUpgradeTriple' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTakeoverBatch',
    decision: createExitDecisionAddress(qBiome, {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId('dream-q-second-miniboss'),
    }),
    gameName: 'Q_PreBoss01',
    targetOccurrenceIds: { exit1: createOccurrenceId('dream-q-preboss') },
  });
  // Q's boss door is an authored store decision bounded by Q's own completion
  // policy. At the Preboss's exit the run-wide ledger stands at 4 entered /
  // 0 meta, so the selection value is 0.15 + 10 * (0.15 - 0) = 1.65 and
  // MetaProgress is the only supported key.
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceBossDoorRewardStore',
    rewardStore: createBatchRewardStoreAddress(qBiome, {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId('dream-q-preboss'),
    }),
    storeKey: 'MetaProgress',
  });
  for (const [offerKey, optionKey, offer] of [
    ['MixedProgress1', 'MaxHealthDrop', { rewardType: 'MaxHealthDrop' }],
    ['MixedProgress2', 'MaxManaDrop', { rewardType: 'MaxManaDrop' }],
    [
      'LargeSurvival',
      'RandomLoot',
      { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    ],
    ['Survival', 'RoomRewardHealDrop', { rewardType: 'RoomRewardHealDrop' }],
    [
      'PremiumProgress',
      'RandomLoot',
      { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
    ],
    ['MetaProgress', 'ElementalBoost', { rewardType: 'ElementalBoost' }],
  ] as const) {
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShopOfferOption',
      offer: createShopOfferAddress(qBiome, createOccurrenceId('dream-q-preboss'), offerKey),
      value: { optionKey, offer },
    });
  }
  for (const [offerKey, giverKey, options] of [
    ['LargeSurvival', 'Apollo', ['ApolloWeaponBoon', 'ApolloSpecialBoon', 'ApolloCastBoon']],
    ['PremiumProgress', 'Zeus', ['ZeusManaBoltBoon', 'BoltRetaliateBoon', 'FocusLightningBoon']],
  ] as const) {
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(
        createShopOfferAddress(qBiome, createOccurrenceId('dream-q-preboss'), offerKey),
        'source',
      ),
      value: {
        kind: 'traits',
        giverKey,
        options: [
          { traitKey: options[0], rarity: 'Common' },
          { traitKey: options[1], rarity: 'Common' },
          { traitKey: options[2], rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
  }
  return project;
}

/**
 * Replay existing route topology choices through Dream commands, never copy
 * ordinary occurrence payloads or simulation history into the Dream route.
 *
 * `fBatchOrder` permutes the F prefix's authored batches — the same rooms
 * carrying the same stores and rewards, visited in a different order, as a Dream
 * Dive reorders an itinerary. A permutation must keep the store at each chain
 * position unchanged: the run-scoped controller saturates at these boundaries,
 * so the store sequence is forced and only a same-store permutation is legal.
 */
export function dreamMixedHandoffProject(fBatchOrder?: readonly number[]): ProjectDocument {
  let project = applyProjectCommand(dreamMixedPrefixProject(), catalog, {
    kind: 'ConfigureRoutePrefix',
    route: createRouteAddress('Dream'),
    configuredBiomeCount: 3,
  });
  const f = createBiomeAddress('Dream', 'F');
  let source = { kind: 'occurrence' as const, occurrenceId: createOccurrenceId('dream-f-start') };
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateStart',
    biome: f,
    occurrenceId: source.occurrenceId,
    gameName: 'F_Opening02',
  });
  const boon = (god: string): ResolvedRewardOffer => ({
    rewardType: 'Boon',
    payload: { kind: 'BoonSource', source: `${god}Upgrade` },
  });
  const authoredBatches: readonly [string, readonly [string, ResolvedRewardOffer | null][]][] = [
    ['MetaProgress', [['F_Combat02', { rewardType: 'MetaCurrencyBigDrop' }]]],
    // The run-wide ledger is saturated high entering this batch (6 entered /
    // 1 meta, selection 1.80), so it is a Meta batch and carries Meta-bag drops
    // rather than a Boon.
    [
      'MetaProgress',
      [
        ['F_Combat03', { rewardType: 'GiftDrop' }],
        ['F_Combat03', { rewardType: 'MetaCurrencyBigDrop' }],
      ],
    ],
    [
      'RunProgress',
      [
        ['F_Combat04', { rewardType: 'MaxHealthDrop' }],
        ['F_Combat04', { rewardType: 'MaxManaDrop' }],
      ],
    ],
    [
      'RunProgress',
      [
        ['F_Combat07', { rewardType: 'StackUpgrade' }],
        ['F_Combat08', { rewardType: 'RoomMoneyDrop' }],
      ],
    ],
    // Saturated high again (9 entered / 2 meta, selection 1.24). The Miniboss
    // rooms force their own store, so both Boons stand behind a Meta batch.
    [
      'MetaProgress',
      [
        ['F_MiniBoss01', boon('Hera')],
        ['F_MiniBoss02', boon('Apollo')],
      ],
    ],
    ['MetaProgress', [['F_Combat06', { rewardType: 'MetaCardPointsCommonBigDrop' }]]],
    // F_Shop01 is forced onto the first door at its biome-depth deadline 6; the
    // route continues through the second.
    [
      'RunProgress',
      [
        ['F_Shop01', null],
        ['F_Combat11', { rewardType: 'MaxManaDrop' }],
      ],
    ],
    [
      'RunProgress',
      [
        ['F_Combat12', { rewardType: 'HermesUpgrade' }],
        ['F_Combat12', { rewardType: 'SpellDrop' }],
      ],
    ],
    [
      'MetaProgress',
      [
        ['F_Combat14', { rewardType: 'MetaCardPointsCommonBigDrop' }],
        ['F_Combat14', { rewardType: 'GiftDrop' }],
      ],
    ],
    // F_PreBoss01 needs biome depth 10. This batch is saturated to RunProgress
    // (14 entered / 5 meta, selection -0.106); its draws leave the Run bag's
    // MaxHealthDrop for the Preboss's free door.
    [
      'RunProgress',
      [
        ['F_Combat13', boon('Zeus')],
        ['F_Combat15', { rewardType: 'RoomMoneyDrop' }],
      ],
    ],
  ];
  const batches =
    fBatchOrder === undefined
      ? authoredBatches
      : fBatchOrder.map((position) => {
          const batch = authoredBatches[position];
          if (batch === undefined) throw new Error(`no Dream F batch at position ${position}`);
          return batch;
        });
  for (const [index, [storeKey, targets]] of batches.entries()) {
    project = applyProjectCommand(project, catalog, {
      kind: 'CreateBatch',
      decision: createExitDecisionAddress(f, source),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceBatchRewardStore',
      rewardStore: createBatchRewardStoreAddress(f, source),
      storeKey,
    });
    for (const [targetIndex, [gameName, value]] of targets.entries()) {
      const occurrenceId = createOccurrenceId(`dream-f-${index + 1}-${targetIndex + 1}`);
      project = applyProjectCommand(project, catalog, {
        kind: 'CreateTarget',
        target: createTargetAddress(f, source, `exit${targetIndex + 1}`),
        occurrenceId,
        gameName,
      });
      if (value !== null)
        project = applyProjectCommand(project, catalog, {
          kind: 'ReplaceIncomingReward',
          reward: createIncomingRewardAddress(f, occurrenceId),
          value,
        });
    }
    const selected = targets[0]![0] === 'F_Shop01' ? 2 : 1;
    if (targets.length > 1) {
      project = applyProjectCommand(project, catalog, {
        kind: 'SetExitSelection',
        selection: createExitSelectionAddress(f, source),
        value: { kind: 'normal', exitKey: `exit${selected}` },
      });
    }
    source = {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId(`dream-f-${index + 1}-${selected}`),
    };
  }
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTakeoverBatch',
    decision: createExitDecisionAddress(f, source),
    gameName: 'F_PreBoss01',
    targetOccurrenceIds: {
      exit1: createOccurrenceId('dream-f-shop'),
      exit2: createOccurrenceId('dream-f-free'),
    },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(f, source),
    value: { kind: 'normal', exitKey: 'exit2' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(f, createOccurrenceId('dream-f-free')),
    value: { rewardType: 'MaxHealthDrop' },
  });
  const n = createBiomeAddress('Dream', 'N');
  const nBlueprint = loadSurfaceNCheckpoint().route.biomes[0]!.topology!;
  const nStart = project.route.biomes.find((biome) => biome.biomeKey === 'N')!.topology!
    .startOccurrenceId;
  const openingSource = { kind: 'occurrence' as const, occurrenceId: nStart };
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision: createExitDecisionAddress(n, openingSource),
  });
  const prehubId = createOccurrenceId('dream-n-prehub');
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateTarget',
    target: createTargetAddress(n, openingSource, 'prehub'),
    occurrenceId: prehubId,
    gameName: 'N_PreHub01',
  });
  const hub = createHubDecisionAddress(n, 'hub');
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(n, prehubId),
    // The run-wide Run bag has already spent its Pom across the Dream F prefix.
    value: { rewardType: 'WeaponUpgrade' },
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'CreateBatch',
    decision: createExitDecisionAddress(n, { kind: 'occurrence', occurrenceId: prehubId }),
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceWithHubDecision',
    hub,
    decision: createExitDecisionAddress(n, { kind: 'occurrence', occurrenceId: prehubId }),
    prebossOccurrenceId: createOccurrenceId('dream-n-preboss'),
  });
  const board = nBlueprint.decisions.find((decision) => decision.kind === 'hub')!;
  if (board.kind !== 'hub') throw new Error('N fixture has no hub');
  for (const target of board.openTargets) {
    const local = nBlueprint.decisions.find(
      (decision) =>
        decision.kind === 'localVisit' && decision.sourceOccurrenceId === target.occurrenceId,
    );
    const localTargets = local?.kind === 'localVisit' ? local.targetsBySlot : {};
    project = applyProjectCommand(project, catalog, {
      kind: 'OpenHubSlot',
      slot: createHubSlotAddress(n, 'hub', target.hubSlotKey),
      occurrenceId: target.occurrenceId,
      localOccurrenceIdsBySlot: Object.fromEntries(
        Object.entries(localTargets).map(([key, value]) => [key, value.occurrenceId]),
      ),
    });
    const original = nBlueprint.occurrences.find(
      (row) => row.occurrenceId === target.occurrenceId,
    )!;
    if ('reward' in original.state && original.state.reward?.offer) {
      const offer = original.state.reward.offer;
      const sources: Record<string, string> = {
        combat11: 'Ares',
        combat10: 'Zeus',
        miniBoss01: 'Hera',
        combat23: 'Apollo',
        combat03: 'Zeus',
      };
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(n, target.occurrenceId),
        value: sources[target.hubSlotKey] === undefined ? offer : boon(sources[target.hubSlotKey]!),
      });
    }
    for (const key of Object.keys(localTargets)) {
      project = applyProjectCommand(project, catalog, {
        kind: 'SetLocalVisitGeneration',
        slot: createLocalVisitSlotAddress(n, target.occurrenceId, 'sideRooms', key),
        generation: localTargets[key]!.generation,
      });
      if (localTargets[key]!.generation === 'generated') {
        const side = nBlueprint.occurrences.find(
          (row) => row.occurrenceId === localTargets[key]!.occurrenceId,
        )!;
        if ('reward' in side.state && side.state.reward?.offer) {
          project = applyProjectCommand(project, catalog, {
            kind: 'ReplaceIncomingReward',
            reward: createIncomingRewardAddress(n, side.occurrenceId),
            value: side.state.reward.offer,
          });
        }
      }
    }
  }
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceHubActionOrder',
    hub,
    actions: hubVisitActions([
      'combat05',
      'miniBoss01',
      'combat02',
      'combat11',
      'combat23',
      'combat01',
    ]),
  });
  for (const [offerKey, optionKey, offer] of [
    [
      'Boon',
      'RandomLoot',
      { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    ],
    ['MajorNonBoon', 'MaxHealthDrop', { rewardType: 'MaxHealthDrop' }],
    ['Minor', 'MaxManaDrop', { rewardType: 'MaxManaDrop' }],
  ] as const) {
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShopOfferOption',
      offer: createShopOfferAddress(n, createOccurrenceId('dream-n-preboss'), offerKey),
      value: { optionKey, offer },
    });
  }
  project = answerTestNemesisBets(project);
  for (let pass = 0; pass < 16; pass += 1) {
    const settled = collectTestRequiredItems(
      authorLegalPomResolutions(authorLegalTraitOffers(project)),
    );
    if (settled === project) return project;
    project = settled;
  }
  throw new Error('Dream fixture trait/Pom settlement did not converge');
}

export const dreamSingleQOccurrenceIds = Object.freeze({
  shrineSource: createOccurrenceId('dream-q-ordinary'),
  preboss: createOccurrenceId('dream-q-preboss'),
  boss: createOccurrenceId('dream-q-preboss:boss'),
});

/**
 * A complete one-biome Dream itinerary (`['Q']`): the mixed prefix's Q plan
 * with its Postboss removed, since a last biome has none. Its Preboss is the
 * first entered biome's, so no delivery flush happens there.
 */
export function dreamSingleQProject(): ProjectDocument {
  const mixed = dreamMixedPrefixProject();
  const plan = mixed.route.biomes.find((candidate) => candidate.biomeKey === 'Q');
  if (plan?.topology === null || plan === undefined) throw new Error('Dream Q plan is missing');
  const topology = plan.topology;
  const isPostboss = (occurrenceId: string) => occurrenceId.endsWith(':postboss');
  const decoded = decodeProjectDocument(
    JSON.parse(
      encodeProjectDocument({
        ...mixed,
        projectId: 'dream-single-q',
        route: {
          ...mixed.route,
          itineraryBiomeKeys: ['Q'],
          biomes: [
            {
              ...plan,
              topology: {
                ...topology,
                occurrences: topology.occurrences.filter(
                  (occurrence) => !isPostboss(occurrence.occurrenceId),
                ),
                fixedRoomLinks: topology.fixedRoomLinks.filter(
                  (link) => !isPostboss(link.targetOccurrenceId),
                ),
              },
            },
          ],
        },
      }),
    ),
    catalog,
  );
  return authorTestTraitsAndRequiredItems(decoded);
}

/** The single-Q itinerary with a Q Combat01 Shrine purchase whose delay outlasts the route. */
export function dreamSingleQShrineDeliveryProject(): ProjectDocument {
  const source = createOccurrenceAddress(qBiome, dreamSingleQOccurrenceIds.shrineSource);
  let project = applyProjectCommand(dreamSingleQProject(), catalog, {
    kind: 'SetHermesShrinePresence',
    occurrence: source,
    present: true,
  });
  for (const [slotKey, rewardType] of [
    ['first', 'HealBigDrop'],
    ['secondLeft', 'MaxHealthDrop'],
    ['secondRight', 'MaxManaDrop'],
  ] as const)
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceHermesShrineOffer',
      occurrence: source,
      slotKey,
      value: { rewardType },
    });
  return purchaseTestHermesShrineOffer(project, catalog, source, 'initial:first', {
    delay: 8,
    rushed: false,
  });
}

const oBiome = createBiomeAddress('Dream', 'O');

export const dreamOSkippedShipOccurrenceIds = Object.freeze({
  shop: createOccurrenceId('dream-o-shop'),
  skippedShip: createOccurrenceId('dream-o-skipped-ship'),
  contract: createOccurrenceId('dream-o-contract'),
});

/**
 * A complete one-biome Dream itinerary (`['O']`) whose Midshop takes the
 * Zagreus Contract over its never-entered Ship combat door. The Ship-room
 * intro window and the Shop and Preboss depth floors set its length.
 */
export function dreamOSkippedShipProject(): ProjectDocument {
  let project = createProjectDocument(catalog, {
    projectId: 'dream-o-skipped-ship',
    routeKey: 'Dream',
    itineraryBiomeKeys: ['O'],
    configuredBiomeCount: 1,
  });
  const apply = (command: Parameters<typeof applyProjectCommand>[2]) => {
    project = applyProjectCommand(project, catalog, command);
  };
  const source = (occurrenceId: OccurrenceId) => ({ kind: 'occurrence' as const, occurrenceId });
  const { shop, skippedShip, contract } = dreamOSkippedShipOccurrenceIds;
  const start = project.route.biomes[0]!.topology!.startOccurrenceId;
  const firstShip = createOccurrenceId('dream-o-first-ship');
  const secondShip = createOccurrenceId('dream-o-second-ship');
  const miniboss = createOccurrenceId('dream-o-miniboss');
  const returnShip = createOccurrenceId('dream-o-return-ship');
  const preboss = createOccurrenceId('dream-o-preboss');
  apply({
    kind: 'ReplaceStartingReward',
    reward: createStartingRewardAddress('Dream'),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
  });
  // A Ship room's door reward comes from its wheel, so only other sources author a store.
  for (const [from, storeKey, to, gameName] of [
    [start, 'MetaProgress', firstShip, 'O_Combat04'],
    [firstShip, null, secondShip, 'O_Combat07'],
    [secondShip, null, miniboss, 'O_MiniBoss02'],
    [miniboss, 'RunProgress', shop, 'O_Shop01'],
    [shop, 'MetaProgress', skippedShip, 'O_Combat02'],
  ] as const) {
    const decision = createExitDecisionAddress(oBiome, source(from));
    apply({ kind: 'CreateBatch', decision });
    if (storeKey !== null)
      apply({
        kind: 'ReplaceBatchRewardStore',
        rewardStore: createBatchRewardStoreAddress(oBiome, decision.source),
        storeKey,
      });
    apply({
      kind: 'CreateTarget',
      target: createTargetAddress(oBiome, decision.source, 'exit1'),
      occurrenceId: to,
      gameName,
    });
  }
  apply({
    kind: 'AddZagreusContract',
    additional: createAdditionalExitAddress(oBiome, shop, 'zagreusContract'),
    occurrenceId: contract,
  });
  apply({
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(oBiome, source(shop)),
    value: { kind: 'additional', additionalExitKey: 'zagreusContract' },
  });
  apply({ kind: 'CreateBatch', decision: createExitDecisionAddress(oBiome, source(contract)) });
  apply({
    kind: 'ReplaceBatchRewardStore',
    rewardStore: createBatchRewardStoreAddress(oBiome, source(contract)),
    storeKey: 'MetaProgress',
  });
  apply({
    kind: 'CreateTarget',
    target: createTargetAddress(oBiome, source(contract), 'exit1'),
    occurrenceId: returnShip,
    gameName: 'O_Combat01',
  });
  apply({
    kind: 'CreateTakeoverBatch',
    decision: createExitDecisionAddress(oBiome, source(returnShip)),
    gameName: 'O_PreBoss01',
    targetOccurrenceIds: { exit1: preboss },
  });
  apply({
    kind: 'ReplaceBossDoorRewardStore',
    rewardStore: createBatchRewardStoreAddress(oBiome, source(preboss)),
    storeKey: 'RunProgress',
  });
  for (const [occurrenceId, storeKey, rewardType] of [
    [firstShip, 'MetaProgress', 'MetaCurrencyDrop'],
    [secondShip, 'RunProgress', 'MaxHealthDrop'],
    [returnShip, 'MetaProgress', 'MetaCurrencyDrop'],
  ] as const) {
    apply({
      kind: 'ReplaceRewardWheelStore',
      wheel: createRewardWheelAddress(oBiome, occurrenceId, 'wheel1'),
      storeKey,
    });
    apply({
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(oBiome, occurrenceId, 'wheel1', 'offer1'),
      value: { rewardType },
    });
  }
  apply({
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(oBiome, miniboss),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'AresUpgrade' } },
  });
  const boon = {
    rewardType: 'RandomLoot',
    payload: { kind: 'BoonSource' as const, source: 'ApolloUpgrade' },
  };
  for (const [occurrenceId, offers] of [
    [
      shop,
      {
        Boon: boon,
        MajorNonBoon: { rewardType: 'MaxHealthDrop' },
        Minor: { rewardType: 'MaxManaDrop' },
      },
    ],
    [
      preboss,
      {
        Boon: boon,
        MajorNonBoon: { rewardType: 'MaxHealthDrop' },
        Minor: { rewardType: 'MaxManaDrop' },
      },
    ],
  ] as const)
    for (const [offerKey, value] of Object.entries(offers))
      apply({
        kind: 'ReplaceShopOffer',
        offer: createShopOfferAddress(oBiome, occurrenceId, offerKey),
        value,
      });
  apply({
    kind: 'ReplaceInfernalContractPedestalOffer',
    pedestal: createInfernalContractPedestalAddress(oBiome, preboss),
    value: { rewardType: 'StackUpgrade' },
  });
  return authorTestTraitsAndRequiredItems(project);
}
