import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  createCompleteFGProject,
  goldenFBiome,
  goldenGBiome,
  goldenHBiome,
  goldenGOccurrenceId,
} from '@run-planner/test-fixtures/underworld';
import {
  loadUnderworldFGHCheckpoint,
  loadUnderworldFGHICheckpoint,
  loadUnderworldFPoolCheckpoint,
  loadUnderworldFStygianWellCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadSurfaceScheduledLifecycleCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import {
  createPreparedProjectCandidateSession,
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  levelResolutionCandidateForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '../../src/simulation';
import {
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  replaceTestPlacedItem,
  settleTestEdit,
} from '@run-planner/test-fixtures/shared';
import { oBiome, oOccurrenceIds } from '@run-planner/test-fixtures/surface';
import { authorShiftedTimedOutcomes } from '../support/timed-outcomes';
import { allTogetherOffer, allTogetherResult } from '../simulation/shop-trait-purchase-support';
import {
  applyProjectCommand,
  PROJECT_DOCUMENT_SCHEMA_REVISION,
  PROJECT_DOCUMENT_SCHEMA_VERSION,
  createAdditionalExitAddress,
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  createIncomingRewardAddress,
  createFieldsSpatialAddress,
  createLocalVisitSlotAddress,
  createOccurrenceId,
  createOccurrenceAddress,
  createLevelResolutionAddress,
  createDefaultAuthoredHexTree,
  createRouteAddress,
  createRouteStartKeepsakeSelectionAddress,
  createRewardWheelOfferAddress,
  createTranscendentEmbryoOutcomeAddress,
  createShopOfferAddress,
  parseHermesShrineDeliveryEntryKey,
  parseClockedTraitGeneratedPickupEntryKey,
  semanticAddressKey,
  createTraitOfferAddress,
  type AuthoredEchoLastRunBoonOffer,
  type AuthoredTraitOfferTraits,
  type ProjectDocument,
} from '../../src/authored-project';
import {
  assembleExecutionProduct,
  compileExecutionPlan,
  decodeExecutionPlan,
  encodeExecutionPlan,
  ExecutionPlanCodecError,
} from '../../src/execution-plan';
import { validateExecutionProduct } from '../../src/execution-plan/assembly/validation';
import {
  acquisitionRole as decodeExecutionAcquisitionRole,
  traitOffer as decodeExecutionTraitOffer,
} from '../../src/execution-plan/codec/rewards';
import { transaction as decodeExecutionTransaction } from '../../src/execution-plan/codec/timeline';
import { overview as decodeExecutionOverview } from '../../src/execution-plan/codec/overview';
import { expandDiagnosticFrames } from '../../src/execution-plan/codec/diagnostics';
import { fingerprint } from '../../src/execution-plan/fingerprint';
import type { ExecutionSemanticProduct } from '../../src/execution-plan/model';
import fOpeningFixtureFile from './fixtures/f-opening.execution.json';
import fgFixtureFile from './fixtures/fg.execution.json';
import fgAnomalyRosterFixtureFile from './fixtures/fg-anomaly-roster.execution.json';
import fgIxionChaosFixtureFile from './fixtures/fg-ixion-chaos.execution.json';
import underworldFGHFixtureFile from './fixtures/underworld-fgh.execution.json';
import underworldFGHIFixtureFile from './fixtures/underworld-fghi.execution.json';
import surfaceNFixtureFile from './fixtures/surface-n.execution.json';
import surfaceNOPQFixtureFile from './fixtures/surface-nopq.execution.json';
import freshFileFGHIFixtureFile from './fixtures/fresh-file-fghi.execution.json';
import surfaceQShopCorrelationFixtureFile from './fixtures/surface-q-shop-correlation.execution.json';
import surfaceTraitFencesFixtureFile from './fixtures/surface-trait-fences.execution.json';
import surfaceNPhialFixtureFile from './fixtures/surface-n-phial-intermediate-fountain.execution.json';
import underworldFScreenRerollsFixtureFile from './fixtures/underworld-f-screen-rerolls.execution.json';
import { surfaceScheduledLifecycleWithQSupplyChainSlicesProject } from '@run-planner/test-fixtures/scheduled-lifecycle';
import {
  dreamMixedPrefixProject,
  dreamOSkippedShipOccurrenceIds,
  dreamOSkippedShipProject,
} from '@run-planner/test-fixtures/dream';
import { executionTimelineTransactions } from '../../src/execution-plan/assembly/timeline-transactions';
import { orderedExecutionRooms } from '../../src/execution-plan/assembly/route';
import {
  EMPTY_PLANNER_TIMELINE_FACTS,
  mergePlannerTimelineFacts,
} from '../../src/simulation/timeline-facts';
import { currentSchemaWire } from './support/current-schema-wire';
import { landedSteadyGrowthOutcome } from '../support/timed-outcomes';

const fOpeningFixture = currentSchemaWire(fOpeningFixtureFile);
const fgFixture = currentSchemaWire(fgFixtureFile);
const fgAnomalyRosterFixture = currentSchemaWire(fgAnomalyRosterFixtureFile);
const fgIxionChaosFixture = currentSchemaWire(fgIxionChaosFixtureFile);
const underworldFGHFixture = currentSchemaWire(underworldFGHFixtureFile);
const underworldFGHIFixture = currentSchemaWire(underworldFGHIFixtureFile);
const surfaceNFixture = currentSchemaWire(surfaceNFixtureFile);
const surfaceNOPQFixture = currentSchemaWire(surfaceNOPQFixtureFile);
const freshFileFGHIFixture = currentSchemaWire(freshFileFGHIFixtureFile);
const surfaceQShopCorrelationFixture = currentSchemaWire(surfaceQShopCorrelationFixtureFile);

function fOnlyProject(project = createCompleteFGProject()) {
  return Object.freeze({
    ...project,
    route: Object.freeze({
      ...project.route,
      biomes: Object.freeze(project.route.biomes.slice(0, 1)),
    }),
  });
}

function planFor(project: ProjectDocument) {
  const assembly = simulateProjectAssembly(catalog, project);
  const product = assembleExecutionProduct({ assembly, catalog });
  return { product, plan: compileExecutionPlan({ product }) };
}

function qSupplyChainSlices(project: ProjectDocument) {
  return project.route.biomes
    .filter((biome) => biome.biomeKey === 'Q')
    .flatMap((biome) =>
      (biome.topology?.occurrences ?? []).flatMap((occurrence) => {
        const site = occurrence.acquisitionSites?.roomExit;
        return Object.entries(site?.pickupEntries ?? {}).flatMap(([entryKey, entry]) => {
          const parsed = parseClockedTraitGeneratedPickupEntryKey(entryKey);
          if (parsed === undefined || !['pom1', 'pom2'].includes(parsed.pickupKey)) return [];
          const actionIndex = occurrence.roomActions.order.findIndex(
            (action) =>
              action.kind === 'interactAcquisitionEntry' &&
              action.siteKey === 'roomExit' &&
              action.entryKey === entryKey,
          );
          return [
            {
              pickupKey: parsed.pickupKey,
              occurrenceId: occurrence.occurrenceId,
              entryKey,
              entry,
              actionIndex,
            },
          ];
        });
      }),
    )
    .sort((left, right) => left.pickupKey.localeCompare(right.pickupKey));
}

function shrineOverviewWithPairing(initialPurchase = true, initialSource = true) {
  return {
    encounterPhases: [],
    requiredObjects: [],
    hermesShrine: {
      offers: [
        {
          generationKey: 'initial:first',
          optionKey: 'Heal',
          rewardType: 'HealBigDrop',
          slotIndex: 1,
          roomDelay: 2,
          ...(initialPurchase ? { purchase: { rushed: true } } : {}),
          ...(initialSource ? { deliverySourceKey: 'hermesShrineDelivery:source:first' } : {}),
        },
        {
          generationKey: 'initial:secondLeft',
          optionKey: 'Health',
          rewardType: 'MaxHealthDrop',
          slotIndex: 2,
          roomDelay: 2,
        },
        {
          generationKey: 'initial:secondRight',
          optionKey: 'Mana',
          rewardType: 'MaxManaDrop',
          slotIndex: 3,
          roomDelay: 2,
        },
      ],
    },
  };
}

function allTogetherProjection(selected: boolean) {
  const assembly = simulateProjectAssembly(
    catalog,
    authorLegalTraitOffers(createCompleteFGProject()),
  );
  const biome = assembly.evaluation.route.biomes[0];
  if (biome?.authoring !== 'complete' || biome.validity !== 'valid')
    throw new Error('fixture lacks a complete-valid execution biome');
  const source = biome.rewards.selectedTraitOffers.find(
    (candidate) => candidate.offer.kind === 'traits',
  );
  if (source === undefined) throw new Error('fixture lacks an ordinary selected trait offer');
  const selectedOffer = allTogetherOffer() as AuthoredTraitOfferTraits;
  const offer: AuthoredTraitOfferTraits = selected
    ? selectedOffer
    : Object.freeze({
        ...selectedOffer,
        options: Object.freeze([
          selectedOffer.options[1]!,
          selectedOffer.options[0]!,
          selectedOffer.options[2]!,
        ]) as AuthoredTraitOfferTraits['options'],
        selectedOptionKey: 'option1' as const,
      });
  return Object.freeze({
    ...biome,
    rewards: Object.freeze({
      ...biome.rewards,
      selectedTraitOffers: Object.freeze(
        biome.rewards.selectedTraitOffers.map((candidate) =>
          candidate === source ? Object.freeze({ ...candidate, offer }) : candidate,
        ),
      ),
    }),
  });
}

function naturalSelectionProjection(selected: boolean) {
  const assembly = simulateProjectAssembly(
    catalog,
    authorLegalTraitOffers(createCompleteFGProject()),
  );
  const biome = assembly.evaluation.route.biomes[0];
  if (biome?.authoring !== 'complete' || biome.validity !== 'valid')
    throw new Error('fixture lacks a complete-valid execution biome');
  const source = biome.rewards.selectedTraitOffers.find(
    (candidate) => candidate.offer.kind === 'traits',
  );
  if (source === undefined) throw new Error('fixture lacks an ordinary selected trait offer');
  const naturalOption = Object.freeze({
    traitKey: 'GoodStuffBoon',
    rarity: 'Duo' as const,
    naturalSelectionTargets: Object.freeze([
      'ApolloWeaponBoon',
      'ApolloSpecialBoon',
      'ApolloWeaponBoon',
    ]),
  });
  const offer = Object.freeze({
    kind: 'traits' as const,
    giverKey: source.offer.giverKey,
    options: Object.freeze([
      ...(selected
        ? [
            naturalOption,
            Object.freeze({ traitKey: 'ApolloWeaponBoon', rarity: 'Common' as const }),
          ]
        : [
            Object.freeze({ traitKey: 'ApolloWeaponBoon', rarity: 'Common' as const }),
            naturalOption,
          ]),
      Object.freeze({ traitKey: 'ApolloSpecialBoon', rarity: 'Common' as const }),
    ]) as AuthoredTraitOfferTraits['options'],
    selectedOptionKey: 'option1' as const,
  });
  return Object.freeze({
    ...biome,
    rewards: Object.freeze({
      ...biome.rewards,
      selectedTraitOffers: Object.freeze(
        biome.rewards.selectedTraitOffers.map((candidate) =>
          candidate === source ? Object.freeze({ ...candidate, offer }) : candidate,
        ),
      ),
    }),
  });
}

function bridalGlowProjection() {
  const assembly = simulateProjectAssembly(
    catalog,
    authorLegalTraitOffers(createCompleteFGProject()),
  );
  const biome = assembly.evaluation.route.biomes[0];
  if (biome?.authoring !== 'complete' || biome.validity !== 'valid')
    throw new Error('fixture lacks a complete-valid execution biome');
  const source = biome.rewards.selectedTraitOffers.find(
    (candidate) => candidate.offer.kind === 'traits',
  );
  if (source === undefined) throw new Error('fixture lacks an ordinary selected trait offer');
  const targetTraitKey = 'ApolloWeaponBoon';
  const offer: AuthoredTraitOfferTraits = Object.freeze({
    kind: 'traits',
    giverKey: 'Hera',
    options: Object.freeze([
      Object.freeze({
        traitKey: 'BoonDecayBoon',
        rarity: 'Epic' as const,
        targetTraitKey,
      }),
      Object.freeze({ traitKey: 'HeraCastBoon', rarity: 'Common' as const }),
      Object.freeze({ traitKey: 'HeraSprintBoon', rarity: 'Common' as const }),
    ]) as AuthoredTraitOfferTraits['options'],
    selectedOptionKey: 'option1',
  });
  return Object.freeze({
    ...biome,
    rewards: Object.freeze({
      ...biome.rewards,
      selectedTraitOffers: Object.freeze(
        biome.rewards.selectedTraitOffers.map((candidate) =>
          candidate === source
            ? Object.freeze({
                ...candidate,
                offer,
                assessment: Object.freeze({
                  ...candidate.assessment,
                  targetedAcquisition: Object.freeze({
                    applies: true,
                    legal: true,
                    sourceTraitKey: 'BoonDecayBoon',
                    targetTraitKey,
                    findings: Object.freeze([]),
                    transition: Object.freeze({
                      kind: 'promoteGodTraitToHeroic' as const,
                      sourceTraitKey: 'BoonDecayBoon',
                      targetTraitKey,
                      oldRarity: 'Epic' as const,
                      newRarity: 'Heroic' as const,
                      levelChange: { oldLevel: 1, newLevel: 4 },
                    }),
                  }),
                }),
              })
            : candidate,
        ),
      ),
    }),
  });
}

function concaveStoneProjection() {
  const assembly = simulateProjectAssembly(
    catalog,
    authorLegalTraitOffers(createCompleteFGProject()),
  );
  const biome = assembly.evaluation.route.biomes[0];
  if (biome?.authoring !== 'complete' || biome.validity !== 'valid')
    throw new Error('fixture lacks a complete-valid execution biome');
  const source = biome.rewards.selectedTraitOffers.find(
    (candidate) => candidate.offer.kind === 'traits',
  );
  if (source === undefined) throw new Error('fixture lacks an ordinary selected trait offer');
  const offer: AuthoredTraitOfferTraits = Object.freeze({
    kind: 'traits' as const,
    giverKey: source.offer.giverKey,
    options: Object.freeze([
      Object.freeze({ traitKey: 'ApolloWeaponBoon', rarity: 'Common' as const }),
      Object.freeze({
        traitKey: 'AllElementalBoon',
        rarity: 'Legendary' as const,
        allTogetherResult,
      }),
      Object.freeze({
        traitKey: 'GoodStuffBoon',
        rarity: 'Duo' as const,
        naturalSelectionTargets: Object.freeze(['ApolloWeaponBoon']),
      }),
    ]) as AuthoredTraitOfferTraits['options'],
    selectedOptionKey: 'option1' as const,
    concaveStoneResult: Object.freeze({ kind: 'proc' as const, optionKey: 'option2' as const }),
  });
  return Object.freeze({
    ...biome,
    rewards: Object.freeze({
      ...biome.rewards,
      selectedTraitOffers: Object.freeze(
        biome.rewards.selectedTraitOffers.map((candidate) =>
          candidate === source ? Object.freeze({ ...candidate, offer }) : candidate,
        ),
      ),
    }),
  });
}

function concaveStoneBridalGlowProjection() {
  const biome = concaveStoneProjection();
  return Object.freeze({
    ...biome,
    rewards: Object.freeze({
      ...biome.rewards,
      selectedTraitOffers: Object.freeze(
        biome.rewards.selectedTraitOffers.map((candidate) => {
          if (
            candidate.offer.kind !== 'traits' ||
            candidate.offer.concaveStoneResult?.kind !== 'proc'
          )
            return candidate;
          return Object.freeze({
            ...candidate,
            offer: Object.freeze({
              ...candidate.offer,
              options: Object.freeze([
                candidate.offer.options[0]!,
                Object.freeze({
                  traitKey: 'BoonDecayBoon',
                  rarity: 'Epic' as const,
                  targetTraitKey: 'ApolloWeaponBoon',
                }),
                Object.freeze({ traitKey: 'HeraCastBoon', rarity: 'Common' as const }),
              ]) as AuthoredTraitOfferTraits['options'],
            }),
          });
        }),
      ),
    }),
  });
}

function concaveStoneNaturalSelectionProjection() {
  const biome = concaveStoneProjection();
  return Object.freeze({
    ...biome,
    rewards: Object.freeze({
      ...biome.rewards,
      selectedTraitOffers: Object.freeze(
        biome.rewards.selectedTraitOffers.map((candidate) =>
          candidate.offer.kind === 'traits' && candidate.offer.concaveStoneResult?.kind === 'proc'
            ? Object.freeze({
                ...candidate,
                offer: Object.freeze({
                  ...candidate.offer,
                  concaveStoneResult: Object.freeze({
                    kind: 'proc' as const,
                    optionKey: 'option3' as const,
                  }),
                }),
              })
            : candidate,
        ),
      ),
    }),
  });
}

function echoCarrierProjection(echoLastRunBoon: AuthoredEchoLastRunBoonOffer, rarityFloor = false) {
  const assembly = simulateProjectAssembly(
    catalog,
    authorLegalTraitOffers(createCompleteFGProject()),
  );
  const biome = assembly.evaluation.route.biomes[0];
  if (biome?.authoring !== 'complete' || biome.validity !== 'valid')
    throw new Error('fixture lacks a complete-valid execution biome');
  const source = biome.rewards.selectedTraitOffers.find(
    (candidate) => candidate.offer.kind === 'traits',
  );
  if (source === undefined) throw new Error('fixture lacks an ordinary selected trait offer');
  const offer: AuthoredTraitOfferTraits = Object.freeze({
    kind: 'traits',
    giverKey: 'Echo',
    options: Object.freeze([
      Object.freeze({
        traitKey: 'EchoLastRunBoon',
        echoLastRunBoon,
      }),
      Object.freeze({ traitKey: 'DiminishingDodgeBoon' }),
      Object.freeze({ traitKey: 'DiminishingHealthBoon' }),
    ]) as AuthoredTraitOfferTraits['options'],
    selectedOptionKey: 'option1',
  });
  return Object.freeze({
    ...biome,
    rewards: Object.freeze({
      ...biome.rewards,
      selectedTraitOffers: Object.freeze(
        biome.rewards.selectedTraitOffers.map((candidate) =>
          candidate === source
            ? Object.freeze({
                ...candidate,
                offer,
                assessment: Object.freeze({
                  ...candidate.assessment,
                  effectiveEchoLastRunBoon: Object.freeze({ ...echoLastRunBoon, rarityFloor }),
                }),
              })
            : candidate,
        ),
      ),
    }),
  });
}

function planWithGenericDependency() {
  const { product } = planFor(authorLegalTraitOffers(loadUnderworldFStygianWellCheckpoint()));
  const occurrence = product.occurrences.find((entry) => entry.timeline.transactions.length >= 2);
  if (occurrence === undefined) throw new Error('fixture lacks a multi-transaction occurrence');
  const pair = occurrence.timeline.transactions
    .flatMap((after, afterIndex) =>
      occurrence.timeline.transactions
        .slice(0, afterIndex)
        .map((before) => ({ owner: after.owner, afterOwner: before.owner })),
    )
    .find(
      (candidate) =>
        !occurrence.timeline.dependencies.some(
          (dependency) =>
            dependency.owner === candidate.owner && dependency.afterOwner === candidate.afterOwner,
        ),
    );
  if (pair === undefined) throw new Error('fixture lacks an independent transaction pair');
  const updatedProduct = Object.freeze({
    ...product,
    occurrences: Object.freeze(
      product.occurrences.map((entry) =>
        entry.id !== occurrence.id
          ? entry
          : Object.freeze({
              ...entry,
              timeline: Object.freeze({
                ...entry.timeline,
                dependencies: Object.freeze([...entry.timeline.dependencies, pair]),
              }),
            }),
      ),
    ),
  });
  return compileExecutionPlan({ product: updatedProduct });
}

function refreshWireFingerprint(wire: Record<string, unknown>): void {
  const expanded = expandDiagnosticFrames(wire);
  wire.planFingerprint = fingerprint({
    format: expanded.format,
    catalogVersion: expanded.catalogVersion,
    schemaVersion: expanded.schemaVersion,
    schemaRevision: expanded.schemaRevision,
    projectId: expanded.projectId,
    routeKey: expanded.routeKey,
    startingLoadout: expanded.startingLoadout,
    startingKeepsake: expanded.startingKeepsake,
    extent: expanded.extent,
    selectedOccurrenceIds: expanded.selectedOccurrenceIds,
    resources: expanded.resources,
    rewardStoreComparison: expanded.rewardStoreComparison,
    guideIcons: expanded.guideIcons,
    occurrences: expanded.occurrences,
  });
}

function productWithDependency(
  product: ExecutionSemanticProduct,
  dependentOccurrenceId: string,
  owner: string,
  afterOwner: string,
): ExecutionSemanticProduct {
  return Object.freeze({
    ...product,
    occurrences: Object.freeze(
      product.occurrences.map((occurrence) =>
        occurrence.id !== dependentOccurrenceId
          ? occurrence
          : Object.freeze({
              ...occurrence,
              timeline: Object.freeze({
                ...occurrence.timeline,
                dependencies: Object.freeze([
                  ...occurrence.timeline.dependencies,
                  Object.freeze({ owner, afterOwner }),
                ]),
              }),
            }),
      ),
    ),
  });
}

function selectedTransactionPair(product: ExecutionSemanticProduct): {
  readonly dependentOccurrenceId: string;
  readonly dependentIndex: number;
  readonly dependentOwner: string;
  readonly prerequisiteOwner: string;
} {
  const occurrences = new Map(product.occurrences.map((occurrence) => [occurrence.id, occurrence]));
  for (
    let dependentIndex = 1;
    dependentIndex + 1 < product.selectedOccurrenceIds.length;
    dependentIndex += 1
  ) {
    const dependent = occurrences.get(product.selectedOccurrenceIds[dependentIndex]!);
    if (dependent?.timeline.transactions[0] === undefined) continue;
    for (
      let prerequisiteIndex = dependentIndex - 1;
      prerequisiteIndex >= 0;
      prerequisiteIndex -= 1
    ) {
      const prerequisite = occurrences.get(product.selectedOccurrenceIds[prerequisiteIndex]!);
      if (prerequisite?.timeline.transactions[0] === undefined) continue;
      const dependentOwner = dependent.timeline.transactions[0].owner;
      const prerequisiteOwner = prerequisite.timeline.transactions[0].owner;
      if (
        !product.occurrences.some((occurrence) =>
          occurrence.timeline.dependencies.some(
            (dependency) =>
              dependency.owner === dependentOwner && dependency.afterOwner === prerequisiteOwner,
          ),
        )
      )
        return {
          dependentOccurrenceId: dependent.id,
          dependentIndex,
          dependentOwner,
          prerequisiteOwner,
        };
    }
  }
  throw new Error('fixture lacks selected cross-occurrence transaction pair');
}

describe('execution-plan compiler and codec', () => {
  it('keeps the current wheel on the old Embryo blessing and applies Favor to later offers', () => {
    const complete = loadSurfaceScheduledLifecycleCheckpoint();
    let project: ProjectDocument = {
      ...complete,
      route: { ...complete.route, biomes: complete.route.biomes.slice(0, 2) },
    };
    const room = createOccurrenceAddress(oBiome, oOccurrenceIds.combat01);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShipEncounterCount',
      occurrence: room,
      encounterCount: 3,
    });
    const current = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat01,
      'wheel2',
      'offer1',
    );
    const following = createShopOfferAddress(oBiome, oOccurrenceIds.preboss, 'Boon');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: current,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer: following,
      purchased: true,
    });
    // The extra Ship encounter brings the Embryo's second interval forward to this room.
    const outcome = createTranscendentEmbryoOutcomeAddress(
      room,
      createRouteStartKeepsakeSelectionAddress('Surface'),
    );
    const rarityAt = (blessingKey: string, blessingValues: Readonly<Record<string, number>>) => {
      let authored = authorTestTraitsAndRequiredItems(
        applyProjectCommand(project, catalog, {
          kind: 'ReplaceTranscendentEmbryoTransformation',
          outcome,
          value: { blessingKey, blessingValues },
        }),
      );
      // The shift moves later landings: each new one takes a value, alternating with the
      // trait rows an answered landing lets the walk reach.
      for (let pass = 0; pass < 4; pass += 1) {
        const repaired = authorTestTraitsAndRequiredItems(authorShiftedTimedOutcomes(authored));
        if (repaired === authored) break;
        authored = repaired;
      }
      const assembly = simulateProjectAssembly(catalog, authored);
      const session = createPreparedProjectCandidateSession(catalog, assembly);
      return [current, following].map((owner) => {
        const trait = createTraitOfferAddress(owner, 'source');
        const draft = session.traitOfferStartingOutcome(trait, 'Apollo');
        if (draft === undefined)
          throw new Error(`missing trait draft ${semanticAddressKey(trait)}`);
        const candidate = session.evaluate({ kind: 'traitOffer', trait, value: draft });
        if (candidate.kind !== 'traitOffer') throw new Error('missing wheel candidate');
        const rarity = candidate.result.state?.offerGenerationState?.rarity;
        if (rarity?.kind !== 'orderedChecks') throw new Error('missing wheel rarity state');
        return rarity.values.Rare;
      });
    };
    const neutral = rarityAt('ChaosWeaponBlessing', { damageBonus: 0.7 });
    const favor = rarityAt('ChaosRarityBlessing', { rareBonus: 0.7 });
    expect(favor[0]).toBe(neutral[0]);
    expect(favor[1]! - neutral[1]!).toBeCloseTo(0.7);
  });

  it('acquires a wheel boon before Steady Growth and repairs its target after a wheel edit', () => {
    const complete = loadSurfaceScheduledLifecycleCheckpoint();
    let project: ProjectDocument = {
      ...complete,
      route: { ...complete.route, biomes: complete.route.biomes.slice(0, 2) },
    };
    const offer = createRewardWheelOfferAddress(
      oBiome,
      oOccurrenceIds.combat01,
      'wheel1',
      'offer1',
    );
    const trait = createTraitOfferAddress(offer, 'source');
    const outcome = landedSteadyGrowthOutcome(
      project,
      createOccurrenceAddress(oBiome, oOccurrenceIds.combat01),
      'Combat1',
    );
    // The Boon is a new wheel item: its pickup is placed again with its screen.
    project = authorTestTraitsAndRequiredItems(
      settleTestEdit(project, {
        kind: 'ReplaceRewardWheelOffer',
        offer,
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
      }),
    );
    const acquired = simulateProjectAssembly(catalog, project);
    const biome = acquired.evaluation.route.biomes.find((entry) => entry.biomeKey === 'O');
    if (biome === undefined || !('rewards' in biome)) throw new Error('missing O reward product');
    const selected = biome.rewards.selectedTraitOffers.find(
      (entry) => semanticAddressKey(entry.address) === semanticAddressKey(trait),
    );
    if (selected?.offer.kind !== 'traits') throw new Error('missing wheel trait offer');
    expect(selected.offer.selectedOptionKey).toBe('option1');
    const targetTraitKey = selected.offer.options[0]!.traitKey;
    const candidate = createPreparedProjectCandidateSession(catalog, acquired).evaluate({
      kind: 'steadyGrowthOutcome',
      outcome,
      targetTraitKey,
    });
    expect(candidate.kind).toBe('steadyGrowthOutcome');
    if (candidate.kind !== 'steadyGrowthOutcome') throw new Error('missing Steady candidate');
    expect(candidate.result.eligibleTargetKeys).toContain(targetTraitKey);
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome,
      targetTraitKey,
    });
    expect(
      planFor(project).plan.occurrences.find(
        (occurrence) => occurrence.id === oOccurrenceIds.combat01,
      )?.timeline.transactions,
    ).toContainEqual(
      expect.objectContaining({
        kind: 'automatic',
        effect: 'steadyGrowth',
        target: targetTraitKey,
      }),
    );

    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceRewardWheelOffer',
      offer,
      value: { rewardType: 'RoomMoneyDrop' },
    });
    const edited = simulateProjectAssembly(catalog, project);
    expect(
      edited.evaluation.findings.some(
        (finding) => semanticAddressKey(finding.origin) === semanticAddressKey(outcome),
      ),
    ).toBe(true);
    const repair = createPreparedProjectCandidateSession(catalog, edited).evaluate({
      kind: 'steadyGrowthOutcome',
      outcome,
      targetTraitKey: undefined,
    });
    if (repair.kind !== 'steadyGrowthOutcome') throw new Error('missing Steady repair');
    expect(repair.result.eligibleTargetKeys).not.toContain(targetTraitKey);
    const replacement = repair.result.eligibleTargetKeys[0];
    if (replacement === undefined) throw new Error('missing replacement target');
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSteadyGrowthTarget',
      outcome,
      targetTraitKey: replacement,
    });
    expect(() => planFor(project)).not.toThrow();
  });
  it('round trips the compact selected normal and boosted World Shop correlation fixture', () => {
    const plan = decodeExecutionPlan(surfaceQShopCorrelationFixture);
    const shop = plan.occurrences.find((occurrence) => occurrence.id === 'surface-q-preboss');
    const rows = shop?.overview.shop?.offers.filter(
      (offer) => offer.offerKey === 'MixedProgress1' || offer.offerKey === 'MixedProgress2',
    );
    expect(rows).toHaveLength(2);
    expect(rows?.map((row) => row.optionKey).sort()).toEqual(['BoostedRandomLoot', 'RandomLoot']);
    expect(new Set(rows?.map((row) => row.transactionOwner)).size).toBe(2);
    for (const row of rows ?? []) {
      const transaction = shop?.timeline.transactions.find(
        (candidate) => candidate.owner === row.transactionOwner,
      );
      expect(transaction).toMatchObject({
        kind: 'acquisition',
        reward: { rewardType: 'RandomLoot', source: 'ApolloUpgrade' },
      });
    }
    expect(decodeExecutionPlan(JSON.parse(encodeExecutionPlan(plan)))).toEqual(plan);
  });

  it('decodes omitted Fresh File loadout keys and rejects other shapes', () => {
    const fresh = freshFileFGHIFixture as Record<string, unknown> & {
      startingLoadout: Record<string, unknown>;
      occurrences: Record<string, unknown>[];
    };
    const plan = decodeExecutionPlan(fresh);
    expect(plan.routeKey).toBe('FreshFile');
    expect(plan.startingLoadout).not.toHaveProperty('aspectKey');
    expect(plan.startingLoadout).not.toHaveProperty('aspectRarity');
    expect(plan.startingLoadout).not.toHaveProperty('familiar');
    expect(plan.startingKeepsake).toEqual({});
    const rejects = (patch: Record<string, unknown>, message: RegExp) =>
      expect(() => decodeExecutionPlan({ ...fresh, ...patch })).toThrow(message);
    rejects({ startingKeepsake: { equipResults: {} } }, /require keepsakeKey/);
    rejects({ startingKeepsake: { rarity: 'Epic' } }, /require keepsakeKey/);
    rejects(
      { startingLoadout: { ...fresh.startingLoadout, aspectRarity: 'Legendary' } },
      /aspectRarity must accompany aspectKey/,
    );
    rejects({ startingKeepsake: { keepsakeKey: null } }, /startingKeepsake\.keepsakeKey/);
    rejects(
      { startingLoadout: { ...fresh.startingLoadout, aspectKey: null } },
      /startingLoadout\.aspectKey/,
    );
    rejects(
      { extent: { kind: 'configuredPrefix', biomeKeys: ['N'], terminalBiomeKey: 'N' } },
      /routeKey disagrees with extent/,
    );
    const misplaced = structuredClone(fresh);
    const facts = (misplaced.occurrences[0]!.roomExitConformance as { facts: object[] }).facts;
    facts[0] = { ...facts[0], absentTraitKeys: ['ErisCurseTrait'] };
    expect(() => decodeExecutionPlan(misplaced)).toThrow(/facts\[0\]/);
  });

  it('decodes an unset run-start biome encounter depth and rejects a non-integer one', () => {
    const counters = (wire: Record<string, unknown>) =>
      (
        wire.occurrences as {
          diagnostics: { roomEntered: { replace: { counters: Record<string, unknown> } } };
        }[]
      )[0]!.diagnostics.roomEntered.replace.counters;
    const plan = decodeExecutionPlan(fOpeningFixture);
    expect(plan.occurrences[0]!.diagnostics!.roomEntered!.counters).not.toHaveProperty(
      'biomeEncounterDepth',
    );
    const wrong = structuredClone(fOpeningFixture) as Record<string, unknown>;
    counters(wrong).biomeEncounterDepth = 'one';
    refreshWireFingerprint(wrong);
    expect(() => decodeExecutionPlan(wrong)).toThrow(/biomeEncounterDepth/);
  });

  it('carries the authored schema pair in the fingerprinted header and admits only its own', () => {
    const plan = decodeExecutionPlan(fOpeningFixture);
    expect([plan.schemaVersion, plan.schemaRevision]).toEqual([
      PROJECT_DOCUMENT_SCHEMA_VERSION,
      PROJECT_DOCUMENT_SCHEMA_REVISION,
    ]);
    for (const header of [
      { schemaRevision: PROJECT_DOCUMENT_SCHEMA_REVISION + 1 },
      { schemaVersion: PROJECT_DOCUMENT_SCHEMA_VERSION - 1 },
    ]) {
      const other = { ...(structuredClone(fOpeningFixture) as Record<string, unknown>), ...header };
      refreshWireFingerprint(other);
      expect(() => decodeExecutionPlan(other)).toThrow(/schemaVersion and schemaRevision/);
    }
    const missing = structuredClone(fOpeningFixture) as Record<string, unknown>;
    delete missing.schemaRevision;
    expect(() => decodeExecutionPlan(missing)).toThrow(/schemaRevision/);
    const revised: Record<string, unknown> = {
      ...(structuredClone(fOpeningFixture) as Record<string, unknown>),
      schemaRevision: PROJECT_DOCUMENT_SCHEMA_REVISION + 1,
    };
    refreshWireFingerprint(revised);
    expect(revised.planFingerprint).not.toBe(plan.planFingerprint);
  });

  it('carries an optional display name outside the fingerprint', () => {
    const plan = decodeExecutionPlan(surfaceQShopCorrelationFixture);
    expect(plan.displayName).toBeUndefined();
    const named = decodeExecutionPlan({
      ...(surfaceQShopCorrelationFixture as Record<string, unknown>),
      displayName: 'Surface Phial run',
    });
    expect(named.displayName).toBe('Surface Phial run');
    expect(named.planFingerprint).toBe(plan.planFingerprint);
    expect(decodeExecutionPlan(JSON.parse(encodeExecutionPlan(named)))).toEqual(named);
    // The bound counts code points: 200 four-byte characters fit, 201 do not.
    expect(
      decodeExecutionPlan({
        ...(surfaceQShopCorrelationFixture as Record<string, unknown>),
        displayName: '🎲'.repeat(200),
      }).displayName,
    ).toBe('🎲'.repeat(200));
    for (const displayName of ['', 7, 'x'.repeat(201), '🎲'.repeat(201)])
      expect(() =>
        decodeExecutionPlan({
          ...(surfaceQShopCorrelationFixture as Record<string, unknown>),
          displayName,
        }),
      ).toThrow(/displayName/);
    const project = createCompleteFGProject();
    const product = assembleExecutionProduct({
      assembly: simulateProjectAssembly(catalog, {
        ...project,
        route: { ...project.route, biomes: project.route.biomes.slice(0, 1) },
      }),
      catalog,
    });
    const compiled = compileExecutionPlan({ product, displayName: 'My run' });
    expect(compiled.displayName).toBe('My run');
    expect(compiled.planFingerprint).toBe(compileExecutionPlan({ product }).planFingerprint);
    expect('displayName' in compileExecutionPlan({ product })).toBe(false);
  });

  it('accepts source-owned replacement materialization only for Artificer roles', () => {
    const role = {
      role: 'self',
      disposition: 'artificer',
      lifecyclePoint: 'roomRewardPickup',
      kind: 'loot',
      gameName: 'MetaCurrencyDrop',
      replacement: {
        reward: {
          rewardType: 'Boon',
          producerLifecycleKey: 'RoomReward',
          resolvedStoreKey: 'RunProgress',
          source: 'ApolloUpgrade',
        },
        gameName: 'RoomRewardConsolationPrize',
      },
    };
    expect(decodeExecutionAcquisitionRole(role, 'role')).toEqual(role);
    expect(() =>
      decodeExecutionAcquisitionRole({ ...role, disposition: 'normal' }, 'role'),
    ).toThrow(/only valid for artificer roles/);
  });

  it('rejects Sea Star results outside a normal free acquisition source role', () => {
    const result = { kind: 'proc' as const };
    const role = {
      role: 'self',
      disposition: 'normal' as const,
      lifecyclePoint: 'roomRewardPickup',
      kind: 'loot',
      gameName: 'MetaCurrencyDrop',
      seaStarResult: result,
    };
    expect(decodeExecutionAcquisitionRole(role, 'role')).toEqual(role);
    expect(() =>
      decodeExecutionAcquisitionRole(
        {
          ...role,
          producer: { kind: 'seaStarDuplicate', sourceOwner: 'source', sourceRole: 'self' },
        },
        'role',
      ),
    ).toThrow(/invalid on a Sea Star duplicate/);
    expect(() =>
      decodeExecutionAcquisitionRole({ ...role, disposition: 'artificer' }, 'role'),
    ).toThrow(/only valid for normal roles/);
    const acquisition = decodeExecutionTransaction(
      {
        kind: 'acquisition',
        owner: 'acquisition',
        window: { kind: 'standard', phase: 'beforeCombat' },
        sourceOwner: 'source',
        reward: { rewardType: 'MetaCurrencyDrop', producerLifecycleKey: 'Shop' },
        producerLifecycleKey: 'Shop',
        roles: [role],
      },
      'transaction',
    );
    expect(acquisition.kind).toBe('acquisition');
  });

  it('decodes the published Anvil result as a transformation outcome', () => {
    const transaction = {
      kind: 'transformation' as const,
      owner: 'transformation',
      window: { kind: 'standard' as const, phase: 'beforeCombat' as const },
      transformation: {
        kind: 'anvilOfFates' as const,
        removedTraitKey: null,
        addedTraitKeys: ['StaffLongAttackTrait', 'StaffJumpSpecialTrait'] as const,
      },
    };
    const decoded = decodeExecutionTransaction(transaction, 'transaction');
    if (decoded.kind !== 'transformation') throw new Error('expected a transformation');
    expect(decoded.transformation).toEqual(transaction.transformation);
    expect(() =>
      decodeExecutionTransaction(
        {
          ...transaction,
          transformation: { ...transaction.transformation, addedTraitKeys: ['OnlyOne'] },
        },
        'transaction',
      ),
    ).toThrow(/addedTraitKeys/);
    expect(() =>
      decodeExecutionTransaction({ ...transaction, transformation: undefined }, 'transaction'),
    ).toThrow(/transformation is required/);
  });

  it('decodes an unpurchased Anvil inventory without a purchase result', () => {
    const overview = decodeExecutionOverview(
      {
        encounterPhases: [],
        requiredObjects: [],
        shop: {
          profileKey: 'Q_WorldShop',
          offers: [
            {
              offerKey: 'Anvil',
              profileSlotIndex: 4,
              optionKey: 'ChaosWeaponUpgrade',
              rewardType: 'ChaosWeaponUpgrade',
            },
          ],
        },
      },
      'overview',
    );
    expect(overview.shop?.offers[0]).toEqual({
      offerKey: 'Anvil',
      profileSlotIndex: 4,
      optionKey: 'ChaosWeaponUpgrade',
      rewardType: 'ChaosWeaponUpgrade',
    });
    expect(() =>
      decodeExecutionOverview(
        {
          encounterPhases: [],
          requiredObjects: [],
          shop: {
            profileKey: 'Q_WorldShop',
            offers: [
              {
                offerKey: 'one',
                profileSlotIndex: 0,
                transactionOwner: 'same',
                optionKey: 'One',
                rewardType: 'One',
              },
              {
                offerKey: 'two',
                profileSlotIndex: 1,
                transactionOwner: 'same',
                optionKey: 'Two',
                rewardType: 'Two',
              },
            ],
          },
        },
        'overview',
      ),
    ).toThrow(/duplicate transaction owners/);
    expect(() =>
      decodeExecutionOverview(
        {
          encounterPhases: [],
          requiredObjects: [],
          shop: {
            profileKey: 'I_WorldShop',
            offers: [
              { offerKey: 'one', profileSlotIndex: 3, optionKey: 'One', rewardType: 'One' },
              { offerKey: 'two', profileSlotIndex: 3, optionKey: 'Two', rewardType: 'Two' },
            ],
          },
        },
        'overview',
      ),
    ).toThrow(/profileSlotIndex values must strictly increase/);
  });

  it('requires Shrine purchase and delivery source identities to be paired', () => {
    for (const [initialPurchase, initialSource] of [
      [true, false],
      [false, true],
    ] as const) {
      expect(() =>
        decodeExecutionOverview(
          shrineOverviewWithPairing(initialPurchase, initialSource),
          'overview',
        ),
      ).toThrow(/purchase and deliverySourceKey must be paired/);
    }
  });

  it('publishes the selected loadout with its mature install ranks', () => {
    const project = authorLegalTraitOffers(
      applyProjectCommand(
        applyProjectCommand(fOnlyProject(), catalog, {
          kind: 'ReplaceRouteLoadout',
          route: createRouteAddress('Underworld'),
          weaponKey: 'WeaponDagger',
          aspectKey: 'DaggerHomingThrowAspect',
        }),
        catalog,
        {
          kind: 'ReplaceFamiliar',
          route: createRouteAddress('Underworld'),
          familiarKey: 'CatFamiliar',
        },
      ),
    );
    const { plan } = planFor(project);
    expect(plan.startingLoadout).toMatchObject({
      weaponKey: 'WeaponDagger',
      aspectKey: 'DaggerHomingThrowAspect',
      aspectRarity: 'Legendary',
      familiar: { name: 'CatFamiliar', traitStacks: 4 },
    });
    expect(plan.startingKeepsake).toMatchObject({ rarity: 'Epic' });
    expect(plan.startingLoadout).not.toHaveProperty('startingHex');
  });

  it('does not manufacture a run-start Hex for Aspect of Persephone', () => {
    const project = authorLegalTraitOffers(
      applyProjectCommand(fOnlyProject(), catalog, {
        kind: 'ReplaceRouteLoadout',
        route: createRouteAddress('Underworld'),
        weaponKey: 'WeaponLob',
        aspectKey: 'LobImpulseAspect',
      }),
    );
    expect(planFor(project).plan.startingLoadout).toMatchObject({
      weaponKey: 'WeaponLob',
      aspectKey: 'LobImpulseAspect',
    });
    expect(planFor(project).plan.startingLoadout).not.toHaveProperty('startingHex');
  });

  it('publishes provider-keepsake rarification with its room-exit charge proof', () => {
    const reward = createIncomingRewardAddress(goldenFBiome, createOccurrenceId('golden-f-start'));
    const trait = createTraitOfferAddress(reward, 'source');
    let project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceStartingKeepsake',
      selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      keepsakeKey: 'ForceApolloBoonKeepsake',
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: {
        kind: 'traits',
        giverKey: 'Apollo',
        options: [
          { traitKey: 'ApolloWeaponBoon', rarity: 'Common' },
          { traitKey: 'ApolloSpecialBoon', rarity: 'Common' },
          { traitKey: 'ApolloCastBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
        rarificationActions: ['option1'],
      },
    });
    const plan = planFor(authorLegalTraitOffers(project)).plan;
    const occurrence = plan.occurrences.find((candidate) =>
      candidate.timeline.transactions.some(
        (transaction) =>
          transaction.kind === 'acquisition' &&
          transaction.roles.some(
            (role) => role.traitOffer?.kind === 'traits' && role.traitOffer.giver === 'Apollo',
          ),
      ),
    );
    const offer = occurrence?.timeline.transactions
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer ? [role.traitOffer] : []))
      .find((candidate) => candidate.kind === 'traits' && candidate.giver === 'Apollo');
    if (offer?.kind !== 'traits') throw new Error('provider-keepsake offer is missing');
    expect(offer.options[0]).toMatchObject({
      key: 'ApolloWeaponBoon',
      baseRarity: 'Common',
      rarity: 'Rare',
    });
    expect(occurrence?.roomExitConformance?.facts).toContainEqual({ kind: 'keepsakeEffects' });
  });

  it('publishes All Together only when its carrying option can execute', () => {
    const selectedBiome = allTogetherProjection(true);
    const selected = orderedExecutionRooms([selectedBiome]).flatMap((room) =>
      executionTimelineTransactions(
        room,
        selectedBiome,
        mergePlannerTimelineFacts(
          room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
          selectedBiome.rewards.timelineFacts,
        ),
      ),
    );
    const selectedOffer = selected
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
      .find((offer) => offer.options.some((option) => option.key === 'AllElementalBoon'));
    if (selectedOffer === undefined) throw new Error('selected All Together offer is missing');
    expect(selectedOffer.options[0]?.allTogetherResult).toEqual(allTogetherResult);

    const dormantBiome = allTogetherProjection(false);
    const dormantOffer = orderedExecutionRooms([dormantBiome])
      .flatMap((room) =>
        executionTimelineTransactions(
          room,
          dormantBiome,
          mergePlannerTimelineFacts(
            room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
            dormantBiome.rewards.timelineFacts,
          ),
        ),
      )
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
      .find((offer) => offer.options.some((option) => option.key === 'AllElementalBoon'));
    if (dormantOffer === undefined) throw new Error('dormant All Together offer is missing');
    expect(dormantOffer.options[1]).not.toHaveProperty('allTogetherResult');
  });

  it('publishes proc/noProc only on the source role while an authored Sea Star child remains unpicked', () => {
    const biome = allTogetherProjection(true);
    const room = orderedExecutionRooms([biome]).find((candidate) => {
      const transactions = executionTimelineTransactions(
        candidate,
        biome,
        mergePlannerTimelineFacts(
          candidate.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
          biome.rewards.timelineFacts,
        ),
      );
      return transactions.some((transaction) => transaction.kind === 'acquisition');
    });
    if (room === undefined) throw new Error('fixture lacks a source acquisition room');
    const facts = mergePlannerTimelineFacts(
      room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
      biome.rewards.timelineFacts,
    );
    const source = executionTimelineTransactions(room, biome, facts).find(
      (transaction) => transaction.kind === 'acquisition',
    );
    if (source === undefined) throw new Error('fixture lacks a source acquisition transaction');
    for (const kind of ['proc', 'noProc'] as const) {
      const withResult = {
        ...biome,
        rewards: {
          ...biome.rewards,
          frontier: biome.rewards.frontier && {
            ...biome.rewards.frontier,
            events: biome.rewards.frontier.events.map((event) =>
              event.kind === 'concreteAcquisition' &&
              semanticAddressKey(event.origin) === source.sourceOwner
                ? { ...event, seaStarResult: { kind } }
                : event,
            ),
          },
        },
      };
      const published = executionTimelineTransactions(room, withResult, facts);
      const sourceRole = published.find(
        (transaction) => transaction.kind === 'acquisition' && transaction.owner === source.owner,
      );
      if (sourceRole?.kind !== 'acquisition')
        throw new Error('Sea Star source was not republished');
      expect(sourceRole.roles).toContainEqual(expect.objectContaining({ seaStarResult: { kind } }));
      if (kind === 'proc')
        expect(
          published.some(
            (transaction) =>
              transaction.kind === 'acquisition' &&
              transaction.roles.some((role) => role.producer?.kind === 'seaStarDuplicate'),
          ),
        ).toBe(false);
    }
  });

  it('publishes Natural Selection only when its carrying option can execute', () => {
    const selectedBiome = naturalSelectionProjection(true);
    const selectedOffer = orderedExecutionRooms([selectedBiome])
      .flatMap((room) =>
        executionTimelineTransactions(
          room,
          selectedBiome,
          mergePlannerTimelineFacts(
            room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
            selectedBiome.rewards.timelineFacts,
          ),
        ),
      )
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
      .find((offer) => offer.options.some((option) => option.key === 'GoodStuffBoon'));
    expect(selectedOffer?.options[0]?.naturalSelectionTargets).toEqual([
      'ApolloWeaponBoon',
      'ApolloSpecialBoon',
      'ApolloWeaponBoon',
    ]);

    const dormantBiome = naturalSelectionProjection(false);
    const dormantOffer = orderedExecutionRooms([dormantBiome])
      .flatMap((room) =>
        executionTimelineTransactions(
          room,
          dormantBiome,
          mergePlannerTimelineFacts(
            room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
            dormantBiome.rewards.timelineFacts,
          ),
        ),
      )
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
      .find((offer) => offer.options.some((option) => option.key === 'GoodStuffBoon'));
    expect(dormantOffer?.options[1]).not.toHaveProperty('naturalSelectionTargets');
  });

  it('publishes Bridal Glow target only on its selected source option', () => {
    const biome = bridalGlowProjection();
    const offer = orderedExecutionRooms([biome])
      .flatMap((room) =>
        executionTimelineTransactions(
          room,
          biome,
          mergePlannerTimelineFacts(
            room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
            biome.rewards.timelineFacts,
          ),
        ),
      )
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
      .find((candidate) => candidate.options.some((option) => option.key === 'BoonDecayBoon'));
    if (offer === undefined) throw new Error('Bridal Glow offer is missing');
    expect(offer.options[0]?.targetTraitKey).toBe('ApolloWeaponBoon');
    expect(offer.options[1]).not.toHaveProperty('targetTraitKey');
    expect(offer.options[2]).not.toHaveProperty('targetTraitKey');
  });

  it('publishes the frozen Stone result beside its source option without dropping residual consequences', () => {
    const biome = concaveStoneProjection();
    const offer = orderedExecutionRooms([biome])
      .flatMap((room) =>
        executionTimelineTransactions(
          room,
          biome,
          mergePlannerTimelineFacts(
            room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
            biome.rewards.timelineFacts,
          ),
        ),
      )
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
      .find((candidate) => candidate.options.some((option) => option.concaveStoneResult));
    if (offer === undefined) throw new Error('Concave Stone offer is missing');
    expect(offer.options[0]?.concaveStoneResult).toEqual({ kind: 'proc', optionKey: 'option2' });
    expect(offer.options[1]?.allTogetherResult).toEqual(allTogetherResult);
    expect(offer.options[2]).not.toHaveProperty('naturalSelectionTargets');
  });

  it('publishes Bridal Glow target when Concave Stone selects it as the residual', () => {
    const biome = concaveStoneBridalGlowProjection();
    const offer = orderedExecutionRooms([biome])
      .flatMap((room) =>
        executionTimelineTransactions(
          room,
          biome,
          mergePlannerTimelineFacts(
            room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
            biome.rewards.timelineFacts,
          ),
        ),
      )
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
      .find((candidate) => candidate.options.some((option) => option.concaveStoneResult));
    if (offer === undefined) throw new Error('Concave Stone Bridal Glow offer is missing');
    expect(offer.options[1]).toMatchObject({
      key: 'BoonDecayBoon',
      targetTraitKey: 'ApolloWeaponBoon',
    });
  });

  it('publishes Natural Selection targets when Concave Stone selects it as the residual', () => {
    const biome = concaveStoneNaturalSelectionProjection();
    const offer = orderedExecutionRooms([biome])
      .flatMap((room) =>
        executionTimelineTransactions(
          room,
          biome,
          mergePlannerTimelineFacts(
            room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
            biome.rewards.timelineFacts,
          ),
        ),
      )
      .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
      .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
      .find((candidate) => candidate.options.some((option) => option.concaveStoneResult));
    if (offer === undefined) throw new Error('Concave Stone Natural Selection offer is missing');
    expect(offer.options[2]).toMatchObject({
      key: 'GoodStuffBoon',
      naturalSelectionTargets: ['ApolloWeaponBoon'],
    });
  });

  it('publishes each selected Echo nested carrier consequence at the execution boundary', () => {
    const cases: readonly {
      readonly child: AuthoredEchoLastRunBoonOffer;
      readonly expected: Readonly<Record<string, unknown>>;
    }[] = [
      {
        child: Object.freeze({
          options: Object.freeze([
            Object.freeze({
              giverKey: 'Hera',
              traitKey: 'BoonDecayBoon',
              rarity: 'Epic',
              targetTraitKey: 'ApolloWeaponBoon',
            }),
          ]) as AuthoredEchoLastRunBoonOffer['options'],
          selectedOptionKey: 'option1',
        }),
        expected: { targetTraitKey: 'ApolloWeaponBoon' },
      },
      {
        child: Object.freeze({
          options: Object.freeze([
            Object.freeze({
              giverKey: 'Hera',
              traitKey: 'AllElementalBoon',
              rarity: 'Legendary',
              allTogetherResult,
            }),
          ]) as AuthoredEchoLastRunBoonOffer['options'],
          selectedOptionKey: 'option1',
        }),
        expected: { allTogetherResult },
      },
      {
        child: Object.freeze({
          options: Object.freeze([
            Object.freeze({
              giverKey: 'Demeter',
              traitKey: 'GoodStuffBoon',
              rarity: 'Duo',
              naturalSelectionTargets: Object.freeze(['ApolloWeaponBoon']),
            }),
          ]) as AuthoredEchoLastRunBoonOffer['options'],
          selectedOptionKey: 'option1',
        }),
        expected: { naturalSelectionTargets: ['ApolloWeaponBoon'] },
      },
    ];
    for (const { child, expected } of cases) {
      const biome = echoCarrierProjection(child);
      const offer = orderedExecutionRooms([biome])
        .flatMap((room) =>
          executionTimelineTransactions(
            room,
            biome,
            mergePlannerTimelineFacts(
              room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
              biome.rewards.timelineFacts,
            ),
          ),
        )
        .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
        .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
        .find((candidate) => candidate.giver === 'Echo');
      if (offer === undefined) throw new Error('Echo carrier offer is missing');
      expect(offer.options[0]?.echoLastRunBoon?.options[0]).toMatchObject(expected);
    }
  });

  it('publishes the Echo last-run menu rarity floor beside its nested rows', () => {
    const child: AuthoredEchoLastRunBoonOffer = Object.freeze({
      options: Object.freeze([
        Object.freeze({ giverKey: 'Aphrodite', traitKey: 'HighHealthOffenseBoon', rarity: 'Rare' }),
      ]) as AuthoredEchoLastRunBoonOffer['options'],
      selectedOptionKey: 'option1',
    });
    for (const rarityFloor of [true, false]) {
      const biome = echoCarrierProjection(child, rarityFloor);
      const offer = orderedExecutionRooms([biome])
        .flatMap((room) =>
          executionTimelineTransactions(
            room,
            biome,
            mergePlannerTimelineFacts(
              room.roomActionRoster.timelineFacts ?? EMPTY_PLANNER_TIMELINE_FACTS,
              biome.rewards.timelineFacts,
            ),
          ),
        )
        .flatMap((transaction) => (transaction.kind === 'acquisition' ? transaction.roles : []))
        .flatMap((role) => (role.traitOffer?.kind === 'traits' ? [role.traitOffer] : []))
        .find((candidate) => candidate.giver === 'Echo');
      expect(offer?.options[0]?.echoLastRunBoon?.expectation).toEqual({ rarityFloor });
    }
  });

  it('decodes screen expectation blocks strictly by the screen that reads them', () => {
    const expectation = {
      hymnUses: 1,
      yarnUses: 2,
      consumesHymn: true,
      consumesYarn: false,
      consumesOrdinary: true,
      concaveStone: { uses: 0, giverProcs: false },
      rarifyUses: 1,
    };
    const traits = {
      kind: 'traits',
      giver: 'Zeus',
      options: [{ key: 'ZeusWeaponBoon', rarity: 'Common' }],
      selected: 'option1',
      rejected: 'option1',
      expectation,
    };
    expect(decodeExecutionTraitOffer(traits, 'offer')).toEqual(traits);
    const gold = { kind: 'fallbackGold', giver: 'Zeus', expectation: { hymnUses: 0 } };
    expect(decodeExecutionTraitOffer(gold, 'offer')).toEqual(gold);
    const echo = {
      kind: 'traits',
      giver: 'Echo',
      options: [
        {
          key: 'EchoLastRunBoon',
          echoLastRunBoon: {
            options: [{ giver: 'Zeus', key: 'ZeusWeaponBoon', rarity: 'Rare' }],
            selected: 'option1',
            expectation: { rarityFloor: true },
          },
        },
      ],
      selected: 'option1',
    };
    expect(decodeExecutionTraitOffer(echo, 'offer')).toEqual(echo);
    for (const malformed of [
      { ...traits, expectation: {} },
      { ...traits, expectation: { rarityFloor: true } },
      { ...traits, expectation: { hymnUses: -1 } },
      { ...traits, expectation: { yarnUses: 1.5 } },
      { ...traits, expectation: { consumesYarn: 1 } },
      { ...traits, expectation: { concaveStone: { uses: 1 } } },
      {
        ...echo,
        options: [
          {
            key: 'EchoLastRunBoon',
            echoLastRunBoon: {
              options: [{ giver: 'Zeus', key: 'ZeusWeaponBoon', rarity: 'Rare' }],
              selected: 'option1',
              expectation: { hymnUses: 0 },
            },
          },
        ],
      },
    ])
      expect(() => decodeExecutionTraitOffer(malformed, 'offer')).toThrow(ExecutionPlanCodecError);
  });

  it('rejects malformed install ranks before fingerprint validation', () => {
    const loadout = fOpeningFixture.startingLoadout as Record<string, unknown>;
    const rejects = (patch: Record<string, unknown>, message: RegExp) =>
      expect(() => decodeExecutionPlan({ ...fOpeningFixture, ...patch })).toThrow(message);
    const { aspectRarity: _rarity, ...withoutRarity } = loadout;
    void _rarity;
    rejects({ startingLoadout: withoutRarity }, /aspectRarity must accompany aspectKey/);
    rejects({ startingLoadout: { ...loadout, aspectRarity: 'Perfect' } }, /aspectRarity/);
    rejects({ startingLoadout: { ...loadout, aspectRarity: ['Legendary'] } }, /aspectRarity/);
    rejects(
      {
        startingLoadout: {
          ...loadout,
          arcana: [{ key: 'CardDraw', origin: 'manual', rarity: ['Common'] }],
        },
      },
      /arcana\[0\] is unsupported/,
    );
    rejects(
      { startingKeepsake: { keepsakeKey: 'ManaOverTimeRefundKeepsake', rarity: ['Epic'] } },
      /rarity is unsupported/,
    );
    for (const familiar of [
      { name: 'FrogFamiliar' },
      { name: 'FrogFamiliar', traitStacks: 0 },
      { name: 'FrogFamiliar', traitStacks: 4, multiplier: 1 },
      { name: '', traitStacks: 4 },
    ])
      rejects({ startingLoadout: { ...loadout, familiar } }, /startingLoadout\.familiar/);
    rejects({ startingKeepsake: { keepsakeKey: 'ManaOverTimeRefundKeepsake' } }, /rarity/);
    rejects(
      { startingKeepsake: { keepsakeKey: 'ManaOverTimeRefundKeepsake', rarity: 'Legendary' } },
      /rarity is unsupported/,
    );
  });

  it('rejects ambiguous run-start Arcana and Hex identities before fingerprint validation', () => {
    const duplicateArcana = {
      ...fOpeningFixture,
      startingLoadout: {
        ...fOpeningFixture.startingLoadout,
        arcana: [
          { key: 'CardDraw', origin: 'manual', rarity: 'Common' },
          { key: 'CardDraw', origin: 'manual', rarity: 'Common' },
        ],
      },
    };
    expect(() => decodeExecutionPlan(duplicateArcana)).toThrow(/duplicate key/);
    const nonSeleneHex = {
      ...fOpeningFixture,
      startingLoadout: {
        ...fOpeningFixture.startingLoadout,
        startingHex: {
          spellTraitKey: 'SpellMoonBeamTrait',
          layoutKey: 'Lung',
          nodes: createDefaultAuthoredHexTree(catalog, 'SpellMoonBeamTrait').nodes,
        },
      },
    };
    expect(() => decodeExecutionPlan(nonSeleneHex)).toThrow(/requires SuitHexAspect/);
  });

  it('publishes boss rewards as required but simulation-neutral native drops', () => {
    const { plan } = planFor(createCompleteFGProject());
    const bosses = plan.occurrences.filter((occurrence) =>
      occurrence.overview.encounterPhases.some((phase) => phase.kind === 'boss'),
    );

    expect(bosses.map((boss) => boss.gameName)).toEqual(['F_Boss01', 'G_Boss01']);
    const cinder = { consumableKey: 'MixerFBossDrop', resourceKey: 'MixerFBoss', amount: 1 };
    const pearl = { consumableKey: 'MixerGBossDrop', resourceKey: 'MixerGBoss', amount: 1 };
    expect(bosses.map((boss) => boss.overview.requiredReward)).toEqual([cinder, pearl]);
    expect(
      bosses.map(
        (boss) => boss.roomGuide.find((row) => row.subject.kind === 'requiredDrop')?.subject,
      ),
    ).toEqual([
      { kind: 'requiredDrop', dropKey: cinder.consumableKey, name: 'Cinder', icon: 'MixerFBoss' },
      { kind: 'requiredDrop', dropKey: pearl.consumableKey, name: 'Pearl', icon: 'MixerGBoss' },
    ]);
    expect(
      bosses.every((boss) =>
        boss.timeline.transactions.every(
          (transaction) => !transaction.owner.includes('collectRequiredReward'),
        ),
      ),
    ).toBe(true);
  });

  it('accepts forced-shortage trait screens without permitting a missing selection', () => {
    const offer = {
      kind: 'traits',
      giver: 'Hera',
      options: [
        {
          key: 'AllElementalBoon',
          rarity: 'Legendary',
          allTogetherResult: {
            earth: 'ElementalDamageBoon',
            fire: 'ElementalBaseDamageBoon',
            air: 'ElementalDamageFloorBoon',
            water: null,
          },
        },
      ],
      selected: 'option1',
    };
    expect(decodeExecutionTraitOffer(offer, 'offer')).toMatchObject({
      options: [
        {
          key: 'AllElementalBoon',
          allTogetherResult: {
            earth: 'ElementalDamageBoon',
            fire: 'ElementalBaseDamageBoon',
            air: 'ElementalDamageFloorBoon',
            water: null,
          },
        },
      ],
      selected: 'option1',
    });
    expect(() => decodeExecutionTraitOffer({ ...offer, selected: 'option2' }, 'offer')).toThrow(
      ExecutionPlanCodecError,
    );
    expect(() =>
      decodeExecutionTraitOffer(
        {
          ...offer,
          options: [
            {
              ...offer.options[0],
              allTogetherResult: { earth: 'ElementalDamageBoon', fire: null, air: null },
            },
          ],
        },
        'offer',
      ),
    ).toThrow(ExecutionPlanCodecError);
  });

  it('strictly decodes bounded Natural Selection target sequences', () => {
    const offer = {
      kind: 'traits',
      giver: 'Demeter',
      options: [
        {
          key: 'GoodStuffBoon',
          rarity: 'Duo',
          naturalSelectionTargets: ['ApolloWeaponBoon', 'ApolloSpecialBoon', 'ApolloWeaponBoon'],
        },
      ],
      selected: 'option1',
    };
    const decoded = decodeExecutionTraitOffer(offer, 'offer');
    if (decoded.kind !== 'traits')
      throw new Error('Natural Selection must decode as an ordinary trait offer');
    expect(decoded.options[0]?.naturalSelectionTargets).toEqual([
      'ApolloWeaponBoon',
      'ApolloSpecialBoon',
      'ApolloWeaponBoon',
    ]);
    expect(() =>
      decodeExecutionTraitOffer(
        { ...offer, options: [{ ...offer.options[0], naturalSelectionTargets: [] }] },
        'offer',
      ),
    ).toThrow(ExecutionPlanCodecError);
    expect(() =>
      decodeExecutionTraitOffer(
        {
          ...offer,
          options: [
            { ...offer.options[0], naturalSelectionTargets: Array(9).fill('ApolloWeaponBoon') },
          ],
        },
        'offer',
      ),
    ).toThrow(ExecutionPlanCodecError);
  });

  it('strictly decodes a selected targeted-acquisition trait', () => {
    const offer = {
      kind: 'traits',
      giver: 'Hera',
      options: [
        { key: 'BoonDecayBoon', rarity: 'Epic', targetTraitKey: 'ApolloSprintBoon' },
        { key: 'HeraCastBoon', rarity: 'Common' },
      ],
      selected: 'option1',
    };
    expect(decodeExecutionTraitOffer(offer, 'offer')).toMatchObject({
      options: [{ targetTraitKey: 'ApolloSprintBoon' }, {}],
    });
    expect(() => decodeExecutionTraitOffer({ ...offer, selected: 'option2' }, 'offer')).toThrow(
      ExecutionPlanCodecError,
    );
  });

  it('requires the complete three-row Hex contract only for SpellDrop offers', () => {
    const spell = {
      kind: 'traits',
      giver: 'SpellDrop',
      options: [{ key: 'one' }, { key: 'two' }, { key: 'three' }],
      selected: 'option1',
      hexTree: { layoutKey: 'Lung', nodes: { '4:1': 'rare', '6:3': 'epic' } },
    };
    expect(decodeExecutionTraitOffer(spell, 'spell')).toMatchObject({ giver: 'SpellDrop' });
    const missingTree = {
      kind: spell.kind,
      giver: spell.giver,
      options: spell.options,
      selected: spell.selected,
    };
    expect(() => decodeExecutionTraitOffer(missingTree, 'spell')).toThrow(ExecutionPlanCodecError);
    expect(() =>
      decodeExecutionTraitOffer({ ...spell, options: [{ key: 'one' }] }, 'spell'),
    ).toThrow(ExecutionPlanCodecError);
    expect(() => decodeExecutionTraitOffer({ ...spell, giver: 'Zeus' }, 'spell')).toThrow(
      ExecutionPlanCodecError,
    );
    for (const nodes of [{}, { '4-1': 'rare' }, { '0:1': 'rare' }, { '4:1': 7 }])
      expect(() =>
        decodeExecutionTraitOffer({ ...spell, hexTree: { layoutKey: 'Lung', nodes } }, 'spell'),
      ).toThrow(ExecutionPlanCodecError);
    expect(() =>
      decodeExecutionTraitOffer(
        {
          ...spell,
          hexTree: {
            ...spell.hexTree,
            godSent: { olympianTalentKey: 'epic', lineageTalentKey: 'lineage' },
          },
        },
        'spell',
      ),
    ).toThrow(ExecutionPlanCodecError);
  });

  it('strictly decodes a selected-option Concave Stone disposition', () => {
    const offer = {
      kind: 'traits',
      giver: 'Apollo',
      options: [
        { key: 'ApolloWeaponBoon', concaveStoneResult: { kind: 'proc', optionKey: 'option2' } },
        { key: 'ApolloSpecialBoon' },
      ],
      selected: 'option1',
    };
    expect(decodeExecutionTraitOffer(offer, 'offer')).toMatchObject({
      options: expect.arrayContaining([
        expect.objectContaining({ concaveStoneResult: { kind: 'proc', optionKey: 'option2' } }),
      ]),
    });
    expect(() =>
      decodeExecutionTraitOffer(
        {
          ...offer,
          options: [
            { ...offer.options[0], concaveStoneResult: { kind: 'proc', optionKey: 'option1' } },
            offer.options[1],
          ],
        },
        'offer',
      ),
    ).toThrow(ExecutionPlanCodecError);
    expect(() =>
      decodeExecutionTraitOffer(
        {
          ...offer,
          options: [
            offer.options[0],
            { ...offer.options[1], concaveStoneResult: { kind: 'noProc' } },
          ],
        },
        'offer',
      ),
    ).toThrow(ExecutionPlanCodecError);
  });

  it('strictly decodes only bounded selected-option Circe resolutions', () => {
    const offer = {
      kind: 'traits',
      giver: 'Circe',
      options: [
        {
          key: 'ArcanaRarityTrait',
          circeResolution: {
            kind: 'promoteArcana',
            arcanaKeys: ['CastCount', 'CardDraw'],
          },
        },
        { key: 'CirceShrinkTrait' },
      ],
      selected: 'option1',
    };
    const decoded = decodeExecutionTraitOffer(offer, 'offer');
    if (decoded.kind !== 'traits') throw new Error('Circe must decode as a trait offer');
    expect(decoded.options[0]?.circeResolution).toEqual({
      kind: 'promoteArcana',
      arcanaKeys: ['CastCount', 'CardDraw'],
    });
    expect(() =>
      decodeExecutionTraitOffer(
        {
          ...offer,
          options: [
            {
              ...offer.options[0],
              circeResolution: {
                kind: 'promoteArcana',
                arcanaKeys: [
                  'CastCount',
                  'CardDraw',
                  'ChanneledCast',
                  'DoorReroll',
                  'TradeOff',
                  'ManaOverTime',
                ],
              },
            },
          ],
        },
        'offer',
      ),
    ).toThrow(ExecutionPlanCodecError);
    expect(() =>
      decodeExecutionTraitOffer(
        {
          ...offer,
          giver: 'Zeus',
        },
        'offer',
      ),
    ).toThrow(ExecutionPlanCodecError);
    expect(() =>
      decodeExecutionTraitOffer(
        {
          ...offer,
          options: [offer.options[1], offer.options[0]],
        },
        'offer',
      ),
    ).toThrow(ExecutionPlanCodecError);
  });

  it('strictly decodes only a selected Icarus Latest Model Hammer target', () => {
    const offer = {
      kind: 'traits',
      giver: 'Icarus',
      options: [
        { key: 'UpgradeHammerBoon', icarusHammerTargets: ['StaffDoubleAttackTrait'] },
        { key: 'OmegaExplodeBoon' },
      ],
      selected: 'option1',
    };
    const decoded = decodeExecutionTraitOffer(offer, 'offer');
    if (decoded.kind !== 'traits') throw new Error('Icarus must decode as a trait offer');
    expect(decoded.options[0]?.icarusHammerTargets).toEqual(['StaffDoubleAttackTrait']);
    for (const targets of [
      [],
      ['StaffDoubleAttackTrait', 'StaffDoubleAttackTrait'],
      ['A', 'B', 'C'],
    ]) {
      expect(() =>
        decodeExecutionTraitOffer(
          { ...offer, options: [{ key: 'UpgradeHammerBoon', icarusHammerTargets: targets }] },
          'offer',
        ),
      ).toThrow(ExecutionPlanCodecError);
    }
    expect(() => decodeExecutionTraitOffer({ ...offer, giver: 'Circe' }, 'offer')).toThrow(
      ExecutionPlanCodecError,
    );
    expect(() => decodeExecutionTraitOffer({ ...offer, selected: 'option2' }, 'offer')).toThrow(
      ExecutionPlanCodecError,
    );
  });

  it('strictly decodes Echo volatile results only on their selected outer rows', () => {
    const boon = {
      kind: 'traits',
      giver: 'Echo',
      options: [
        {
          key: 'EchoLastRunBoon',
          echoLastRunBoon: {
            options: [
              { giver: 'Hera', key: 'HeraWeaponBoon', rarity: 'Rare' },
              {
                giver: 'Zeus',
                key: 'ZeusSpecialBoon',
                rarity: 'Epic',
                allTogetherResult: {
                  earth: 'Earth',
                  fire: 'Fire',
                  air: 'Air',
                  water: 'Water',
                },
              },
            ],
            selected: 'option2',
          },
        },
        { key: 'DiminishingDodgeBoon' },
      ],
      selected: 'option1',
    };
    const decodedBoon = decodeExecutionTraitOffer(boon, 'Echo offer');
    if (decodedBoon.kind !== 'traits') throw new Error('Echo must decode as a trait offer');
    expect(decodedBoon.options[0]?.echoLastRunBoon?.options).toHaveLength(2);
    expect(decodedBoon.options[0]?.echoLastRunBoon?.options[1]?.allTogetherResult).toEqual({
      earth: 'Earth',
      fire: 'Fire',
      air: 'Air',
      water: 'Water',
    });
    const nonselectedCarrier = {
      ...boon,
      options: [
        {
          ...boon.options[0],
          echoLastRunBoon: {
            ...boon.options[0]!.echoLastRunBoon,
            options: [
              {
                ...boon.options[0]!.echoLastRunBoon!.options[0],
                allTogetherResult: {
                  earth: 'Earth',
                  fire: 'Fire',
                  air: 'Air',
                  water: 'Water',
                },
              },
              boon.options[0]!.echoLastRunBoon!.options[1],
            ],
          },
        },
        boon.options[1],
      ],
    };
    expect(() => decodeExecutionTraitOffer(nonselectedCarrier, 'Echo offer')).toThrow(
      ExecutionPlanCodecError,
    );
    expect(() => decodeExecutionTraitOffer({ ...boon, selected: 'option2' }, 'Echo offer')).toThrow(
      ExecutionPlanCodecError,
    );

    const pom = {
      kind: 'traits',
      giver: 'Echo',
      options: [
        { key: 'DiminishingDodgeBoon' },
        { key: 'EchoDoubleLevelBoon', echoPomTarget: 'ZeusWeaponBoon' },
      ],
      selected: 'option2',
    };
    const decodedPom = decodeExecutionTraitOffer(pom, 'Echo offer');
    if (decodedPom.kind !== 'traits') throw new Error('Echo must decode as a trait offer');
    expect(decodedPom.options[1]?.echoPomTarget).toBe('ZeusWeaponBoon');
    expect(() => decodeExecutionTraitOffer({ ...pom, giver: 'Icarus' }, 'Echo offer')).toThrow(
      ExecutionPlanCodecError,
    );
  });

  it('strictly decodes one closed volatile keepsake replay result', () => {
    const replay = {
      kind: 'keepsakeReplay',
      owner: 'echo-replay',
      window: { kind: 'standard', phase: 'beforeCombat' },
      keepsakeKey: 'TempHammerKeepsake',
      equipResults: { experimentalHammer: { kind: 'exhausted' } },
    };
    expect(decodeExecutionTransaction(replay, 'replay')).toMatchObject({
      kind: 'keepsakeReplay',
      equipResults: { experimentalHammer: { kind: 'exhausted' } },
    });
    for (const equipResults of [
      {},
      { jeweledPom: { traitKey: 'PomTrait' } },
      {
        experimentalHammer: { kind: 'exhausted' },
        transcendentEmbryo: { blessingKey: 'Blessing', blessingValues: {} },
      },
    ]) {
      expect(() => decodeExecutionTransaction({ ...replay, equipResults }, 'replay')).toThrow(
        ExecutionPlanCodecError,
      );
    }
  });

  it('compiles a command-authored Dream Q/F/N/H itinerary as a configured Q prefix', () => {
    // The owner collects each room's required items.
    const project = collectTestRequiredItems(dreamMixedPrefixProject());
    const assembly = simulateProjectAssembly(catalog, project);
    expect(assembly.evaluation.status, JSON.stringify(assembly.evaluation.findings)).toBe('valid');
    const { plan } = planFor(project);
    expect(plan).toMatchObject({
      routeKey: 'Dream',
      extent: { kind: 'configuredPrefix', biomeKeys: ['Q'], terminalBiomeKey: 'Q' },
    });
  });

  it('copies Zagreus Contract presence from the destination Overview into batch and fixed Doors', () => {
    const shopId = goldenGOccurrenceId(5, 1);
    const contractId = createOccurrenceId('execution-contract-destination');
    const project = applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'AddZagreusContract',
      additional: createAdditionalExitAddress(goldenGBiome, shopId, 'zagreusContract'),
      occurrenceId: contractId,
    });
    const { product, plan } = planFor(project);
    const shop = plan.occurrences.find((occurrence) => occurrence.id === shopId);
    expect(shop?.overview.additional).toContainEqual(
      expect.objectContaining({
        kind: 'zagreusContract',
        room: expect.objectContaining({ id: contractId }),
      }),
    );
    const source = plan.occurrences.find(
      (occurrence) =>
        occurrence.doors.kind === 'batch' &&
        occurrence.doors.targets.some((target) => target.room.id === shopId),
    );
    if (source?.doors.kind !== 'batch')
      throw new Error('fixture lacks the first G Shop door target');
    const target = source.doors.targets.find((candidate) => candidate.room.id === shopId);
    expect(target?.zagreusContractPresent).toBe(true);
    expect(
      plan.occurrences.flatMap((occurrence) =>
        occurrence.doors.kind === 'batch'
          ? occurrence.doors.targets.filter((target) => target.room.id !== shopId)
          : [],
      ),
    ).toContainEqual(expect.objectContaining({ zagreusContractPresent: false }));
    const emittedFixed = plan.occurrences.find((occurrence) => occurrence.doors.kind === 'fixed');
    expect(emittedFixed?.doors).toMatchObject({
      kind: 'fixed',
      zagreusContractPresent: false,
    });

    const missing = JSON.parse(encodeExecutionPlan(plan)) as {
      occurrences: Array<{ doors: { kind: string; targets?: Array<Record<string, unknown>> } }>;
      [key: string]: unknown;
    };
    const missingTarget = missing.occurrences.find(
      (occurrence) => occurrence.doors.kind === 'batch',
    )?.doors.targets?.[0];
    if (missingTarget === undefined) throw new Error('fixture lacks a batch target');
    delete missingTarget.zagreusContractPresent;
    refreshWireFingerprint(missing);
    expect(() => decodeExecutionPlan(missing)).toThrow(/zagreusContractPresent is required/);

    const nonBoolean = JSON.parse(encodeExecutionPlan(plan)) as typeof missing;
    const nonBooleanTarget = nonBoolean.occurrences.find(
      (occurrence) => occurrence.doors.kind === 'batch',
    )?.doors.targets?.[0];
    if (nonBooleanTarget === undefined) throw new Error('fixture lacks a batch target');
    nonBooleanTarget.zagreusContractPresent = 'true';
    refreshWireFingerprint(nonBoolean);
    expect(() => decodeExecutionPlan(nonBoolean)).toThrow(
      /zagreusContractPresent must be a boolean/,
    );

    const fixedProduct: ExecutionSemanticProduct = Object.freeze({
      ...product,
      occurrences: Object.freeze(
        product.occurrences.map((occurrence) =>
          occurrence.id !== source.id
            ? occurrence
            : Object.freeze({
                ...occurrence,
                doors: Object.freeze({
                  kind: 'fixed' as const,
                  owner: occurrence.doors.owner,
                  target: target!.room,
                  zagreusContractPresent: true,
                }),
              }),
        ),
      ),
    });
    const fixedPlan = compileExecutionPlan({ product: fixedProduct });
    expect(decodeExecutionPlan(JSON.parse(encodeExecutionPlan(fixedPlan)))).toEqual(fixedPlan);

    const malformed = JSON.parse(encodeExecutionPlan(fixedPlan)) as {
      occurrences: Array<{ id: string; doors: Record<string, unknown> }>;
      [key: string]: unknown;
    };
    const fixed = malformed.occurrences.find((occurrence) => occurrence.id === source.id);
    if (fixed === undefined) throw new Error('fixture lost fixed contract destination');
    fixed.doors.zagreusContractPresent = false;
    refreshWireFingerprint(malformed);
    expect(() => decodeExecutionPlan(malformed)).toThrow(
      /zagreusContractPresent must match the destination Overview.additional/,
    );
  });

  it('keeps the published Surface N prefix decodable', () => {
    expect(() => decodeExecutionPlan(surfaceNFixture)).not.toThrow();
  });

  it('strictly validates guide row shape, unique keys, and local transaction owners', () => {
    const wire = JSON.parse(JSON.stringify(fOpeningFixture)) as {
      occurrences: Array<{
        roomGuide: Array<{
          key: string;
          transactionOwner?: string;
          verb: string;
          subject: Record<string, unknown>;
          qualifiers: Record<string, unknown>;
        }>;
      }>;
      [key: string]: unknown;
    };
    const occurrence = wire.occurrences.find((candidate) =>
      candidate.roomGuide.some((row) => row.transactionOwner !== undefined),
    );
    if (occurrence === undefined) throw new Error('fixture lacks an associated guide row');
    const associated = occurrence.roomGuide.find((row) => row.transactionOwner !== undefined)!;

    associated.transactionOwner = 'missing-owner';
    refreshWireFingerprint(wire);
    expect(() => decodeExecutionPlan(wire)).toThrow(ExecutionPlanCodecError);

    delete associated.transactionOwner;
    occurrence.roomGuide.push({ ...occurrence.roomGuide[0]! });
    refreshWireFingerprint(wire);
    expect(() => decodeExecutionPlan(wire)).toThrow(ExecutionPlanCodecError);

    occurrence.roomGuide.pop();
    delete associated.transactionOwner;
    const valid = { ...associated };
    const rejects = (edit: (row: Record<string, unknown>) => void) => {
      const row = { ...valid } as Record<string, unknown>;
      edit(row);
      occurrence.roomGuide[occurrence.roomGuide.indexOf(associated)] = row as typeof associated;
      refreshWireFingerprint(wire);
      expect(() => decodeExecutionPlan(wire)).toThrow(ExecutionPlanCodecError);
      occurrence.roomGuide[occurrence.roomGuide.indexOf(row as typeof associated)] = associated;
    };
    refreshWireFingerprint(wire);
    expect(() => decodeExecutionPlan(wire)).not.toThrow();
    rejects((row) => void (row.verb = 'clear'));
    rejects((row) => void delete row.qualifiers);
    rejects((row) => void (row.qualifiers = { slot: 0 }));
    rejects((row) => void (row.qualifiers = { origin: { kind: 'shop' } }));
    // A qualifier naming a catalog thing carries its short name beside its key.
    rejects((row) => void (row.qualifiers = { origin: { kind: 'trait', traitKey: 'NarcissusA' } }));
    rejects((row) => void (row.qualifiers = { phialTrait: 'ApolloWeaponBoon' }));
    rejects((row) => void (row.qualifiers = { keepsakeKey: 'BlockDeathKeepsake' }));
    rejects((row) => void (row.qualifiers = { hiddenGod: { source: 'ZeusUpgrade' } }));
    rejects((row) => void (row.subject = { kind: 'cage', index: 1 }));
    rejects((row) => void (row.subject = { kind: 'reward', rewardType: 'Boon' }));
    rejects(
      (row) => void (row.subject = { kind: 'object', object: 'challengeSwitch', name: 'Switch' }),
    );
    rejects((row) => void (row.description = { kind: 'interactIncomingReward' }));
    // A goldify row, and only one, names the pickup the Time Piece destroys.
    rejects((row) => void (row.verb = 'goldify'));
    rejects((row) => void (row.qualifiers = { pickupName: 'ApolloUpgrade' }));
    rejects((row) => void Object.assign(row, { verb: 'goldify', qualifiers: { pickupName: 7 } }));
    occurrence.roomGuide[occurrence.roomGuide.indexOf(associated)] = {
      ...valid,
      verb: 'goldify',
      qualifiers: { ...valid.qualifiers, pickupName: 'ApolloUpgrade' },
    };
    refreshWireFingerprint(wire);
    expect(() => decodeExecutionPlan(wire)).not.toThrow();
    occurrence.roomGuide[occurrence.roomGuide.findIndex((row) => row.key === associated.key)] =
      associated;
    refreshWireFingerprint(wire);
    // Each verb acts only on the subjects the inventory pairs it with.
    rejects((row) => void (row.verb = 'sell'));
    rejects(
      (row) =>
        void Object.assign(row, {
          verb: 'use',
          subject: { kind: 'object', object: 'stygianWell', name: 'Well' },
        }),
    );
    rejects(
      (row) =>
        void Object.assign(row, {
          verb: 'reroll',
          subject: { kind: 'object', object: 'fountain', name: 'Fountain' },
        }),
    );

    const exit = occurrence.roomGuide.find((row) => row.key === JSON.stringify(['chooseExit']));
    if (exit === undefined) throw new Error('fixture lacks a door choice');
    const choice = { ...exit };
    exit.verb = 'unlock';
    refreshWireFingerprint(wire);
    expect(() => decodeExecutionPlan(wire)).toThrow(/must go through a door/);
    exit.verb = choice.verb;
    // A door shows rewards: one or more reward or required drop subjects.
    const chosen = exit;
    const exitRejects = (edit: (row: typeof chosen) => void) => {
      edit(chosen);
      refreshWireFingerprint(wire);
      expect(() => decodeExecutionPlan(wire)).toThrow(ExecutionPlanCodecError);
      Object.assign(chosen, structuredClone(choice));
    };
    exitRejects((row) => void (row.qualifiers = { rewards: [] }));
    exitRejects((row) => void (row.qualifiers = { rewards: [{ kind: 'door', index: 1 }] }));
    // A side door names a generated side slot of its own room.
    exitRejects((row) => void (row.subject = { kind: 'door', localSlotKey: 'sideDoor1' }));
    refreshWireFingerprint(wire);
    expect(() => decodeExecutionPlan(wire)).not.toThrow();
  });

  it('carries each guide icon once, in the table its subjects name it from', () => {
    const plan = decodeExecutionPlan(fOpeningFixture);
    const subjects = plan.occurrences.flatMap((occurrence) =>
      occurrence.roomGuide.flatMap((row) => [row.subject, ...(row.qualifiers.rewards ?? [])]),
    );
    const named = new Set(
      subjects.flatMap((subject) =>
        'icon' in subject && subject.icon !== undefined ? [subject.icon] : [],
      ),
    );
    expect(Object.keys(plan.guideIcons).sort()).toEqual([...named].sort());
    // A boon names its god's icon.
    const zeus = subjects.find(
      (subject) => subject.kind === 'reward' && subject.source === 'ZeusUpgrade',
    );
    expect(zeus).toMatchObject({ icon: 'ZeusIconSpin0032' });
    expect(plan.guideIcons.ZeusIconSpin0032).toEqual(catalog.guideIcons.rewardTypes.ZeusUpgrade);
    // A subject the catalog shows without an icon names none.
    const fountain = decodeExecutionPlan(surfaceNFixture)
      .occurrences.flatMap((occurrence) => occurrence.overview.hub?.guide ?? [])
      .find((row) => row.subject.kind === 'object' && row.subject.object === 'fountain');
    expect(fountain?.subject).toEqual({ kind: 'object', object: 'fountain', name: 'Fountain' });

    interface IconWire {
      guideIcons?: Record<
        string,
        {
          texture: string;
          visibleHeight: number;
          visibleWidth: number;
          padLeft?: number;
          padRight: number;
        }
      >;
      occurrences: { roomGuide: { subject: Record<string, unknown> }[] }[];
      [key: string]: unknown;
    }
    const rejects = (edit: (wire: IconWire) => void, message: RegExp) => {
      const wire = JSON.parse(JSON.stringify(fOpeningFixture)) as IconWire;
      edit(wire);
      refreshWireFingerprint(wire);
      expect(() => decodeExecutionPlan(wire)).toThrow(message);
    };
    const zeusRow = (wire: IconWire) =>
      wire.occurrences
        .flatMap((occurrence) => occurrence.roomGuide)
        .find((row) => row.subject.source === 'ZeusUpgrade')!;
    rejects(
      (wire) => void (zeusRow(wire).subject.icon = 'Missing'),
      /guide icon Missing is not in guideIcons/,
    );
    rejects(
      (wire) => void (zeusRow(wire).subject.icon = 'Zeus Icon'),
      /icon must be an identifier/,
    );
    rejects(
      (wire) =>
        void (wire.guideIcons!.Unused = {
          texture: 'GUI\\Unused',
          visibleHeight: 1,
          visibleWidth: 1,
          padLeft: 0,
          padRight: 0,
        }),
      /guideIcons\.Unused is named by no guide subject/,
    );
    rejects(
      (wire) => void (wire.guideIcons!.ZeusIconSpin0032!.texture = 'Zeus.png'),
      /texture must be a GUI texture path/,
    );
    rejects(
      (wire) => void (wire.guideIcons!.ZeusIconSpin0032!.visibleHeight = 0),
      /visibleHeight must be an integer >= 1/,
    );
    rejects(
      (wire) => void (wire.guideIcons!.ZeusIconSpin0032!.visibleWidth = 0),
      /visibleWidth must be an integer >= 1/,
    );
    rejects(
      (wire) => void delete wire.guideIcons!.ZeusIconSpin0032!.padLeft,
      /ZeusIconSpin0032\.padLeft is required/,
    );
    rejects(
      (wire) => void (wire.guideIcons!.ZeusIconSpin0032!.padRight = 1.5),
      /padRight must be an integer/,
    );
    rejects(
      (wire) => void (wire.guideIcons!.ZeusIconSpin0032!.padRight = -89),
      /ZeusIconSpin0032 must have a frame at least 1 pixel wide/,
    );
  });

  it("shows a rewardless door's preview art and a Hub door's room on its subject", () => {
    const doorSubjects = (wire: unknown) =>
      decodeExecutionPlan(wire).occurrences.flatMap((occurrence) =>
        [...occurrence.roomGuide, ...(occurrence.overview.hub?.guide ?? [])]
          .filter((row) => row.subject.kind === 'door')
          .map((row) => ({ room: occurrence.gameName, ...row.subject, ...row.qualifiers })),
      );
    // A Clockwork goal door counts down the goals left; a door showing rewards has no art.
    const clockwork = doorSubjects(underworldFGHIFixture).filter((door) =>
      door.room.startsWith('I_'),
    );
    expect(clockwork.find((door) => door.room === 'I_Intro')).toEqual({
      room: 'I_Intro',
      kind: 'door',
      index: 1,
      icon: 'ClockworkCountdown5',
    });
    expect(
      clockwork.every((door) => (door.icon === undefined) !== (door.rewards === undefined)),
    ).toBe(true);
    expect(decodeExecutionPlan(underworldFGHIFixture).guideIcons.ClockworkCountdown5).toEqual(
      catalog.guideIcons.doorPreviews.countdown5,
    );
    // A Chaos gate is its own art.
    expect(doorSubjects(fgIxionChaosFixture)).toContainEqual({
      room: 'G_Intro',
      kind: 'door',
      additional: 'chaos',
      icon: 'ChaosGate',
    });
    // A Hub door names its combat room's number, or marks its miniboss room.
    const hub = doorSubjects(currentSchemaWire(surfaceNPhialFixtureFile)).filter(
      (door) => 'hubSlotKey' in door,
    );
    expect(hub.find((door) => door.hubSlotKey === 'miniBoss01')).toMatchObject({
      miniboss: true,
    });
    expect(
      hub.every((door) =>
        door.hubSlotKey.startsWith('combat')
          ? door.roomNumber === Number(door.hubSlotKey.slice('combat'.length))
          : door.roomNumber === undefined,
      ),
    ).toBe(true);

    const wire = JSON.parse(JSON.stringify(surfaceNPhialFixtureFile)) as {
      occurrences: { overview: { hub?: { guide: { subject: Record<string, unknown> }[] } } }[];
    };
    const miniboss = wire.occurrences
      .flatMap((occurrence) => occurrence.overview.hub?.guide ?? [])
      .find((row) => row.subject.miniboss === true)!.subject;
    miniboss.roomNumber = 3;
    refreshWireFingerprint(wire);
    expect(() => decodeExecutionPlan(currentSchemaWire(wire))).toThrow(/not both/);
  });

  it('goes through every door, names a side door by its place and keeps choose for the wheel', () => {
    const plan = decodeExecutionPlan(surfaceNFixture);
    const rows = plan.occurrences.flatMap((occurrence) => [
      ...occurrence.roomGuide,
      ...(occurrence.overview.hub?.guide ?? []),
    ]);
    const doorRows = rows.filter((row) => row.subject.kind === 'door' && row.verb !== 'unlock');
    expect(doorRows.some((row) => row.key === JSON.stringify(['chooseExit']))).toBe(true);
    expect(doorRows.some((row) => 'hubSlotKey' in row.subject)).toBe(true);
    expect(doorRows.every((row) => row.verb === 'go')).toBe(true);
    const combat05 = plan.occurrences.find((occurrence) => occurrence.id === 'surface-n-combat05')!;
    expect(
      combat05.roomGuide.filter(
        (row) => row.subject.kind === 'door' && 'localSlotKey' in row.subject,
      ),
    ).toEqual([
      expect.objectContaining({
        verb: 'go',
        subject: { kind: 'door', localSlotKey: 'sideDoor2', label: 'Top Right' },
      }),
      expect.objectContaining({
        verb: 'go',
        subject: { kind: 'door', localSlotKey: 'sideDoor1', label: 'Top Left' },
      }),
    ]);
    // A Ship wheel offer is still chosen.
    const wheelPicks = decodeExecutionPlan(surfaceNOPQFixture)
      .occurrences.flatMap((occurrence) => occurrence.roomGuide)
      .filter((row) => row.key.startsWith('["chooseRewardWheel"'));
    expect(wheelPicks.length).toBeGreaterThan(0);
    expect(wheelPicks.every((row) => row.verb === 'choose' && row.subject.kind === 'reward')).toBe(
      true,
    );

    const rejects = (
      edit: (row: { verb: string; subject: Record<string, unknown> }) => void,
      message: RegExp,
    ) => {
      const wire = JSON.parse(JSON.stringify(surfaceNFixtureFile)) as {
        occurrences: {
          id: string;
          roomGuide: { verb: string; subject: Record<string, unknown> }[];
        }[];
      };
      edit(
        wire.occurrences
          .find((occurrence) => occurrence.id === 'surface-n-combat05')!
          .roomGuide.find((row) => row.subject.localSlotKey === 'sideDoor1')!,
      );
      refreshWireFingerprint(wire);
      expect(() => decodeExecutionPlan(currentSchemaWire(wire))).toThrow(message);
    };
    rejects((row) => void (row.verb = 'choose'), /is not one choose acts on/);
    rejects((row) => void delete row.subject.label, /label/);
    rejects((row) => void (row.subject.label = 'Upper Right Door'), /label must be/);
    rejects((row) => void (row.subject.label = ' Top'), /label must be/);
  });

  it('marks a door to a miniboss room in every biome and drops a door that shows nothing', () => {
    const exit = JSON.stringify(['chooseExit']);
    const exitRows = (plan: ReturnType<typeof decodeExecutionPlan>) =>
      plan.occurrences.flatMap((occurrence) =>
        occurrence.roomGuide
          .filter((row) => row.key === exit)
          .map((row) => ({ id: occurrence.id, ...row.subject })),
      );
    // F_Combat06 leads to an Erebus miniboss room and G_Shop01 to an Oceanus one.
    expect(exitRows(decodeExecutionPlan(fgFixture)).filter((row) => 'miniboss' in row)).toEqual([
      { id: 'golden-f-b5-e1', kind: 'door', index: 1, miniboss: true },
      { id: 'golden-g-b5-e1', kind: 'door', index: 1, miniboss: true },
    ]);
    // Q_Intro's single door draws nothing, so the room has no guide row.
    expect(
      decodeExecutionPlan(surfaceNOPQFixture).occurrences.find(
        (occurrence) => occurrence.id === 'surface-q-intro',
      )?.roomGuide,
    ).toEqual([]);

    const blank = JSON.parse(JSON.stringify(underworldFGHIFixtureFile)) as {
      occurrences: {
        gameName: string;
        roomGuide: { key: string; subject: Record<string, unknown> }[];
      }[];
    };
    delete blank.occurrences
      .find((occurrence) => occurrence.gameName === 'I_Intro')!
      .roomGuide.find((row) => row.key === exit)!.subject.icon;
    refreshWireFingerprint(blank);
    expect(() => decodeExecutionPlan(currentSchemaWire(blank))).toThrow(
      /shows a reward or preview/,
    );
  });

  it('publishes one reroll row per rerolled screen, before its pick', () => {
    const fixture = currentSchemaWire(underworldFScreenRerollsFixtureFile);
    const plan = decodeExecutionPlan(fixture);
    const opening = plan.occurrences[0]!;
    const [first, second, collect] = opening.roomGuide;
    expect(collect).toMatchObject({ verb: 'collect', subject: { source: 'ApolloUpgrade' } });
    for (const [row, roll] of [
      [first, 2],
      [second, 3],
    ] as const)
      expect(row).toEqual({
        key: JSON.stringify(['rerollScreen', collect!.key, roll]),
        verb: 'reroll',
        subject: collect!.subject,
        qualifiers: { roll },
        transactionOwner: collect!.transactionOwner,
      });

    interface GuideWire {
      occurrences: { roomGuide: Record<string, unknown>[] }[];
      [key: string]: unknown;
    }
    const rejects = (edit: (rows: Record<string, unknown>[]) => void) => {
      const wire = JSON.parse(JSON.stringify(fixture)) as GuideWire;
      edit(wire.occurrences[0]!.roomGuide);
      refreshWireFingerprint(wire);
      expect(() => decodeExecutionPlan(wire)).toThrow(/reroll/);
    };
    // A rerolled screen lacks its row, shows a screen out of order, or follows its pick.
    rejects((rows) => void rows.splice(1, 1));
    rejects((rows) => void ((rows[1]!.qualifiers as { roll: number }).roll = 4));
    rejects((rows) => void rows.push(rows.splice(0, 1)[0]!));
  });

  it("marks a reward variant drawn with its base item's icon", () => {
    const rewards = decodeExecutionPlan(fgFixture)
      .occurrences.flatMap((occurrence) => occurrence.roomGuide)
      .flatMap((row) => [row.subject, ...(row.qualifiers.rewards ?? [])]);
    expect(
      rewards.find(
        (subject) => 'rewardType' in subject && subject.rewardType === 'MetaCurrencyBigDrop',
      ),
    ).toMatchObject({
      icon: 'MetaCurrency',
      mark: 'x2',
    });
    expect(
      rewards.find(
        (subject) => 'rewardType' in subject && subject.rewardType === 'MetaCurrencyDrop',
      ),
    ).not.toHaveProperty('mark');

    interface MarkWire {
      occurrences: { roomGuide: { subject: Record<string, unknown> }[] }[];
      [key: string]: unknown;
    }
    for (const [mark, message] of [
      ['x 2', /guide mark "x 2" must be one or two printable characters/],
      ['', /subject\.mark/],
      [2, /subject\.mark/],
    ] as const) {
      const wire = JSON.parse(JSON.stringify(fgFixture)) as MarkWire;
      wire.occurrences
        .flatMap((occurrence) => occurrence.roomGuide)
        .find((row) => row.subject.rewardType === 'MetaCurrencyBigDrop')!.subject.mark = mark;
      refreshWireFingerprint(wire);
      expect(() => decodeExecutionPlan(wire)).toThrow(message);
    }
  });

  it("names a rack row's keepsake icon from the same table", () => {
    const fixture = currentSchemaWire(surfaceTraitFencesFixtureFile);
    const rack = decodeExecutionPlan(fixture)
      .occurrences.flatMap((occurrence) => occurrence.roomGuide)
      .find((row) => row.qualifiers.keepsake !== undefined);
    expect(rack?.qualifiers.keepsake).toEqual({
      keepsakeKey: 'BlockDeathKeepsake',
      name: 'Engraved Pin',
      icon: 'Keepsake_32',
    });
    expect(decodeExecutionPlan(fixture).guideIcons.Keepsake_32).toEqual(
      catalog.guideIcons.keepsakes.BlockDeathKeepsake,
    );

    interface RackWire {
      occurrences: { roomGuide: { qualifiers: { keepsake?: Record<string, unknown> } }[] }[];
      [key: string]: unknown;
    }
    const rejects = (edit: (keepsake: Record<string, unknown>) => void, message: RegExp) => {
      const wire = JSON.parse(JSON.stringify(fixture)) as RackWire;
      edit(
        wire.occurrences
          .flatMap((occurrence) => occurrence.roomGuide)
          .find((row) => row.qualifiers.keepsake !== undefined)!.qualifiers.keepsake!,
      );
      refreshWireFingerprint(wire);
      expect(() => decodeExecutionPlan(wire)).toThrow(message);
    };
    rejects(
      (keepsake) => void (keepsake.icon = 'Missing'),
      /guide icon Missing is not in guideIcons/,
    );
    rejects((keepsake) => void (keepsake.icon = 'Engraved Pin'), /icon must be an identifier/);
    rejects(
      (keepsake) => void delete keepsake.icon,
      /guideIcons\.Keepsake_32 is named by no guide subject/,
    );
  });

  it('reaches a complete Surface automatic and scheduled-acquisition lifecycle', () => {
    const { plan } = planFor(loadSurfaceScheduledLifecycleCheckpoint());
    expect(plan.extent.biomeKeys).toEqual(['N', 'O', 'P', 'Q']);
    const entrance = plan.occurrences.find((occurrence) => occurrence.gameName === 'P_Intro');
    const entered = entrance?.diagnostics?.roomEntered;
    const exited = entrance?.diagnostics?.beforeRoomExit;
    expect(entered?.counters.biomeEncounterDepth).toBe(1);
    expect(exited?.counters.biomeEncounterDepth).toBe(1);
    expect(entered?.retainedEffects).toMatchObject({
      steadyGrowth: [{ traitKey: 'BoonGrowthBoon', interval: 4, progress: 0 }],
      keepsakes: { transcendentEmbryo: { progress: 3 } },
      hermesShrineDeliveries: [{ remainingUses: 2 }],
    });
    expect(exited?.retainedEffects).toMatchObject({
      steadyGrowth: [{ traitKey: 'BoonGrowthBoon', interval: 4, progress: 1 }],
      keepsakes: { transcendentEmbryo: { progress: 4 } },
      hermesShrineDeliveries: [{ remainingUses: 1 }],
    });
    const firstCombat = plan.occurrences.find(
      (occurrence) => occurrence.id === 'surface-p-1-1-p_combat03',
    );
    expect(firstCombat?.diagnostics?.beforeRoomExit).toMatchObject({
      counters: { biomeEncounterDepth: 2 },
      retainedEffects: {
        steadyGrowth: [{ traitKey: 'BoonGrowthBoon', interval: 4, progress: 2 }],
        keepsakes: { transcendentEmbryo: { progress: 5 } },
        hermesShrineDeliveries: [],
      },
    });
    const transactions = plan.occurrences.flatMap((occurrence) =>
      occurrence.timeline.transactions.map((transaction) => ({
        biomeKey: occurrence.biomeKey,
        transaction,
      })),
    );
    expect(transactions).toContainEqual(
      expect.objectContaining({
        biomeKey: 'Q',
        transaction: expect.objectContaining({ kind: 'automatic', effect: 'steadyGrowth' }),
      }),
    );
    for (const occurrence of plan.occurrences) {
      expect(occurrence.roomExitConformance?.facts ?? []).not.toContainEqual({
        kind: 'hermesShrineDeliveries',
      });
      expect(occurrence.roomExitConformance?.facts ?? []).not.toContainEqual({
        kind: 'echoShopDuplicate',
      });
    }
    expect(transactions).toContainEqual(
      expect.objectContaining({
        biomeKey: 'Q',
        transaction: expect.objectContaining({
          kind: 'automatic',
          effect: 'transcendentEmbryo',
        }),
      }),
    );
    const shrineDeliveries = transactions.filter(
      (entry) =>
        entry.transaction.kind === 'acquisition' &&
        entry.transaction.hermesShrineSourceKey !== undefined,
    );
    expect(
      shrineDeliveries.map((entry) => ({
        hostBiomeKey: entry.biomeKey,
        sourceBiomeKey:
          entry.transaction.kind === 'acquisition'
            ? parseHermesShrineDeliveryEntryKey(entry.transaction.hermesShrineSourceKey!)?.biomeKey
            : undefined,
      })),
    ).toEqual([
      { hostBiomeKey: 'N', sourceBiomeKey: 'N' },
      { hostBiomeKey: 'O', sourceBiomeKey: 'N' },
      { hostBiomeKey: 'O', sourceBiomeKey: 'O' },
      { hostBiomeKey: 'P', sourceBiomeKey: 'O' },
    ]);
    expect(transactions).toContainEqual(
      expect.objectContaining({
        biomeKey: 'P',
        transaction: expect.objectContaining({
          kind: 'acquisition',
          sourceOwner: expect.stringContaining('clockedTraitGenerated'),
        }),
      }),
    );
  });

  it('preserves both Q Supply Chain Slices after an earlier unvisited side-room edit', () => {
    const project = surfaceScheduledLifecycleWithQSupplyChainSlicesProject();
    const before = qSupplyChainSlices(project);
    expect(before.map((entry) => entry.pickupKey)).toEqual(['pom1', 'pom2']);
    expect(before.every((entry) => entry.actionIndex >= 0)).toBe(true);

    const generated = applyProjectCommand(project, catalog, {
      kind: 'SetLocalVisitGeneration',
      slot: createLocalVisitSlotAddress(
        { kind: 'biome', routeKey: project.route.routeKey, biomeKey: 'N' },
        createOccurrenceId('surface-n-combat23'),
        'sideRooms',
        'sideDoor1',
      ),
      generation: 'generated',
    });
    const edited = applyProjectCommand(generated, catalog, {
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(
        { kind: 'biome', routeKey: project.route.routeKey, biomeKey: 'N' },
        createOccurrenceId('surface-n-combat23-sideDoor1'),
      ),
      value: { rewardType: 'MaxHealthDrop' },
    });
    const assembly = simulateProjectAssembly(catalog, edited);
    expect(assembly.evaluation.route.summary.eligibleForExecutionPlan).toBe(true);
    expect(qSupplyChainSlices(edited)).toEqual(before);

    for (const slice of before) {
      const site = createAcquisitionSiteAddress(
        createOccurrenceAddress(
          { kind: 'biome', routeKey: edited.route.routeKey, biomeKey: 'Q' },
          slice.occurrenceId,
        ),
        'roomExit',
      );
      const address = createAcquisitionEntryAddress(site, slice.entryKey);
      expect(
        derivedAcquisitionEntriesForProjectEvaluationAssembly(assembly, site).some(
          (entry) =>
            entry.kind === 'clockedTraitPickup' && entry.address.entryKey === slice.entryKey,
        ),
      ).toBe(true);
      expect(
        levelResolutionCandidateForProjectEvaluationAssembly(
          assembly,
          createLevelResolutionAddress(address, 'self'),
        ),
      ).toBeDefined();
    }

    const roundTripped = decodeProjectDocument(JSON.parse(encodeProjectDocument(edited)), catalog);
    expect(qSupplyChainSlices(roundTripped)).toEqual(before);
    expect(
      simulateProjectAssembly(catalog, roundTripped).evaluation.route.summary
        .eligibleForExecutionPlan,
    ).toBe(true);
  });

  it('rejects disconnected or contradictory ShipCombat wheel products', () => {
    type MutableShipOccurrence = {
      overview: {
        rewardWheels?: Array<{
          phaseOwner: string;
          offerCount: number;
          storeKey: string;
          offers: Array<Record<string, unknown>>;
        }>;
      };
      timeline: {
        transactions: Array<{
          owner: string;
          kind: string;
          sourceOwner?: string;
          window: { wheelKey?: string };
        }>;
        dependencies: Array<Record<string, unknown>>;
        obligations: Array<{ owner: string; checkpoint: string }>;
      };
    };
    const mutate = (change: (occurrence: MutableShipOccurrence) => void) => {
      const wire = JSON.parse(JSON.stringify(surfaceNOPQFixture)) as Record<string, unknown> & {
        occurrences: MutableShipOccurrence[];
      };
      const occurrence = wire.occurrences.find(
        (candidate) => candidate.overview.rewardWheels !== undefined,
      );
      if (occurrence === undefined) throw new Error('surface fixture lacks ShipCombat');
      change(occurrence);
      refreshWireFingerprint(wire);
      expect(() => decodeExecutionPlan(wire)).toThrow(ExecutionPlanCodecError);
    };

    mutate((occurrence) => {
      occurrence.overview.rewardWheels![0]!.phaseOwner = 'wrong-phase';
    });
    mutate((occurrence) => {
      const wheel = occurrence.overview.rewardWheels![0]!;
      wheel.offerCount = 3;
      wheel.offers.push({ ...wheel.offers[0], offerKey: 'offer3' });
    });
    mutate((occurrence) => {
      occurrence.overview.rewardWheels![0]!.storeKey = 'HubRewards';
    });
    mutate((occurrence) => {
      const choice = occurrence.timeline.transactions.find(
        (transaction) => transaction.kind === 'chooseRewardWheel',
      );
      if (choice === undefined) throw new Error('surface fixture lacks a wheel choice');
      choice.window.wheelKey = 'wheel2';
    });
    mutate((occurrence) => {
      const acquisition = occurrence.timeline.transactions.find(
        (transaction) => transaction.kind === 'acquisition',
      );
      if (acquisition === undefined) throw new Error('surface fixture lacks a wheel acquisition');
      acquisition.sourceOwner = 'wrong-source';
    });
    mutate((occurrence) => {
      occurrence.timeline.dependencies = [];
    });
    mutate((occurrence) => {
      const removedOwners = new Set(
        occurrence.timeline.transactions.map((transaction) => transaction.owner),
      );
      occurrence.overview.rewardWheels = [];
      occurrence.timeline.transactions = [];
      occurrence.timeline.dependencies = [];
      occurrence.timeline.obligations = occurrence.timeline.obligations.filter(
        (obligation) => !removedOwners.has(obligation.owner),
      );
    });
  });

  it('publishes reward wheels only on a selected Ship room', () => {
    const plan = compileExecutionPlan({
      product: assembleExecutionProduct({
        assembly: simulateProjectAssembly(catalog, dreamOSkippedShipProject()),
        catalog,
      }),
    });
    const skippedId = dreamOSkippedShipOccurrenceIds.skippedShip;
    const skipped = plan.occurrences.find((occurrence) => occurrence.id === skippedId);
    expect(plan.selectedOccurrenceIds).not.toContain(skippedId);
    expect(skipped?.kind).toBe('ShipEncounter');
    expect(skipped?.overview.rewardWheels).toBeUndefined();

    type MutableWire = Record<string, unknown> & {
      occurrences: Array<{
        id: string;
        overview: { rewardWheels?: unknown[] };
        roomGuide: Array<{ transactionOwner?: string }>;
        timeline: {
          transactions: Array<{ owner: string; kind: string; sourceOwner?: string }>;
          dependencies: Array<{ owner: string; afterOwner: string }>;
          obligations: Array<{ owner: string }>;
        };
      }>;
    };
    const wire = (): MutableWire => JSON.parse(encodeExecutionPlan(plan)) as MutableWire;
    const selectedShip = (document: MutableWire) => {
      const ship = document.occurrences.find(
        (occurrence) => occurrence.overview.rewardWheels !== undefined,
      );
      if (ship === undefined) throw new Error('fixture lacks a selected Ship room');
      return ship;
    };

    const unselectedWithWheels = wire();
    unselectedWithWheels.occurrences.find(
      (occurrence) => occurrence.id === skippedId,
    )!.overview.rewardWheels = selectedShip(unselectedWithWheels).overview.rewardWheels!.slice(
      0,
      1,
    );
    refreshWireFingerprint(unselectedWithWheels);
    expect(() => decodeExecutionPlan(unselectedWithWheels)).toThrow(ExecutionPlanCodecError);

    const selectedWithoutWheels = wire();
    const ship = selectedShip(selectedWithoutWheels);
    const wheelOwners = new Set(
      ship.timeline.transactions
        .filter(
          (transaction) =>
            transaction.kind === 'chooseRewardWheel' ||
            transaction.owner.startsWith('["rewardWheelOffer"') ||
            transaction.sourceOwner?.startsWith('["rewardWheelOffer"'),
        )
        .map((transaction) => transaction.owner),
    );
    delete ship.overview.rewardWheels;
    ship.timeline.transactions = ship.timeline.transactions.filter(
      (transaction) => !wheelOwners.has(transaction.owner),
    );
    ship.timeline.dependencies = ship.timeline.dependencies.filter(
      (dependency) => !wheelOwners.has(dependency.owner) && !wheelOwners.has(dependency.afterOwner),
    );
    ship.timeline.obligations = ship.timeline.obligations.filter(
      (obligation) => !wheelOwners.has(obligation.owner),
    );
    ship.roomGuide = ship.roomGuide.filter(
      (row) => row.transactionOwner === undefined || !wheelOwners.has(row.transactionOwner),
    );
    refreshWireFingerprint(selectedWithoutWheels);
    expect(() => decodeExecutionPlan(selectedWithoutWheels)).toThrow(
      /rewardWheels must match the Ship encounter phases/,
    );
  });

  it('rejects the retired Postboss resume boundary', () => {
    const wire = JSON.parse(JSON.stringify(fgFixture)) as {
      selectedOccurrenceIds: string[];
      occurrences: Array<Record<string, unknown>>;
    };
    const postboss = wire.occurrences.find(
      (occurrence) =>
        occurrence.gameName === 'F_PostBoss01' &&
        wire.selectedOccurrenceIds.includes(occurrence.id as string),
    );
    if (postboss === undefined) throw new Error('fixture lacks a selected Postboss');
    postboss.resumeBoundary = 'postbossEntry';
    expect(() => decodeExecutionPlan(wire)).toThrow(/resumeBoundary/);
  });

  it('publishes I Clockwork goals as ordinary rewards without changing I topology', () => {
    const { plan } = planFor(loadUnderworldFGHICheckpoint());
    expect(plan.extent).toEqual({
      kind: 'configuredPrefix',
      biomeKeys: ['F', 'G', 'H', 'I'],
      terminalBiomeKey: 'I',
    });
    const goal = plan.occurrences.find((occurrence) => occurrence.id === 'golden-i-combat01');
    expect(goal?.overview.incomingReward).toEqual({
      rewardType: 'ClockworkGoal',
      producerLifecycleKey: 'ClockworkGoalRoom',
    });
    const nonGoal = plan.occurrences.find((occurrence) => occurrence.id === 'golden-i-miniboss01');
    expect(nonGoal?.overview.incomingReward).toMatchObject({
      rewardType: 'Boon',
      producerLifecycleKey: 'RoomReward',
    });
    expect(plan.selectedOccurrenceIds).toContain('golden-i-preboss');
    expect(plan.selectedOccurrenceIds).not.toContain('golden-i-miniboss01');
    const preboss = plan.occurrences.find((occurrence) => occurrence.id === 'golden-i-preboss');
    expect(preboss?.doors).toMatchObject({
      kind: 'fixed',
      target: { id: 'golden-i-preboss:boss', gameName: 'I_Boss01' },
    });
    const boss = plan.occurrences.find((occurrence) => occurrence.id === 'golden-i-preboss:boss');
    expect(boss?.doors).toMatchObject({ kind: 'terminal' });
  });

  it('accepts only closed protocol-37 Underworld and Surface route prefixes', () => {
    const fixture = JSON.parse(JSON.stringify(underworldFGHIFixture));
    fixture.extent = {
      kind: 'configuredPrefix',
      biomeKeys: ['F', 'G', 'I'],
      terminalBiomeKey: 'I',
    };
    expect(() => decodeExecutionPlan(fixture)).toThrow(ExecutionPlanCodecError);
    fixture.extent = {
      kind: 'configuredPrefix',
      biomeKeys: ['F', 'G', 'H', 'I', 'N'],
      terminalBiomeKey: 'N',
    };
    expect(() => decodeExecutionPlan(fixture)).toThrow(ExecutionPlanCodecError);
    const sourceOccurrence = underworldFGHIFixture.occurrences.find(
      (occurrence) => occurrence.id === 'golden-i-preboss:boss',
    );
    const sourceResource = underworldFGHIFixture.resources.occurrences.find(
      (resource) => resource.occurrenceId === sourceOccurrence?.id,
    );
    if (sourceOccurrence === undefined || sourceResource === undefined)
      throw new Error('fixture lacks a terminal occurrence');
    const surfaceOccurrence = { ...sourceOccurrence };
    delete surfaceOccurrence.diagnostics;
    delete surfaceOccurrence.roomExitConformance;
    const surface = {
      ...fixture,
      routeKey: 'Surface',
      extent: {
        kind: 'configuredPrefix',
        biomeKeys: ['N'],
        terminalBiomeKey: 'N',
      },
      selectedOccurrenceIds: ['surface-opening'],
      resources: {
        occurrences: [{ ...sourceResource, occurrenceId: 'surface-opening' }],
      },
      // The borrowed room guides nothing, so the plan names no icon.
      guideIcons: {},
      occurrences: [
        {
          ...surfaceOccurrence,
          roomGuide: [],
          id: 'surface-opening',
          biomeKey: 'N',
          gameName: 'N_Intro',
        },
      ],
    };
    refreshWireFingerprint(surface);
    expect(decodeExecutionPlan(surface).extent).toEqual(surface.extent);
    surface.occurrences[0]!.biomeKey = 'O';
    refreshWireFingerprint(surface);
    expect(() => decodeExecutionPlan(surface)).toThrow(ExecutionPlanCodecError);
    fixture.routeKey = 'Surface';
    fixture.extent = {
      kind: 'configuredPrefix',
      biomeKeys: ['F'],
      terminalBiomeKey: 'F',
    };
    expect(() => decodeExecutionPlan(fixture)).toThrow(ExecutionPlanCodecError);
  });

  it('publishes grouped Fields cage previews and the selected spatial layout', () => {
    let project = applyProjectCommand(loadUnderworldFGHCheckpoint(), catalog, {
      kind: 'ReplaceRoomLayout',
      occurrence: createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat03')),
      layout: {},
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceFieldsSpatialPoint',
      spatial: createFieldsSpatialAddress(
        createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-combat05')),
        { kind: 'nemesis' },
      ),
      pointId: 572849,
    });
    const { plan } = planFor(project);
    const fields = plan.occurrences.filter(
      (occurrence) => occurrence.overview.fields !== undefined,
    );
    expect(fields.length).toBeGreaterThan(0);
    const selectedFields = fields.find((occurrence) =>
      plan.selectedOccurrenceIds.includes(occurrence.id),
    );
    expect(selectedFields?.overview.layout).toMatchObject({
      entry: { startPointId: expect.any(Number), endPointId: expect.any(Number) },
    });
    expect(selectedFields?.overview.fields).toMatchObject({
      cagePoints: expect.arrayContaining([{ slotKey: 'cage1', pointId: expect.any(Number) }]),
    });
    const unpickedFields = plan.occurrences.find(
      (occurrence) =>
        occurrence.gameName === 'H_Combat03' && !plan.selectedOccurrenceIds.includes(occurrence.id),
    );
    expect(unpickedFields).toBeDefined();
    expect(unpickedFields?.overview.fields).toBeUndefined();
    expect(
      plan.occurrences.find((occurrence) => occurrence.id === 'golden-h-combat05')?.overview.fields,
    ).not.toHaveProperty('nemesisPointId');
    expect(decodeExecutionPlan(JSON.parse(encodeExecutionPlan(plan)))).toEqual(plan);
    expect(
      plan.occurrences.some(
        (occurrence) =>
          occurrence.doors.kind === 'batch' &&
          occurrence.doors.targets.some(
            (target) =>
              target.room.id === unpickedFields?.id &&
              target.cageRewards !== undefined &&
              target.cageRewards.length > 0,
          ),
      ),
    ).toBe(true);
  });

  it('requires entry layout for selected Fields occurrences', () => {
    const wire = JSON.parse(JSON.stringify(underworldFGHFixture)) as {
      selectedOccurrenceIds: string[];
      occurrences: Array<{ id: string; kind: string; overview: { fields?: unknown } }>;
    };
    const selected = wire.occurrences.find(
      (occurrence) =>
        occurrence.kind === 'FieldsEncounter' && wire.selectedOccurrenceIds.includes(occurrence.id),
    );
    if (selected === undefined) throw new Error('fixture lacks a selected Fields occurrence');
    delete selected.overview.fields;
    refreshWireFingerprint(wire);
    expect(() => decodeExecutionPlan(wire)).toThrow(/fields is required for a selected Fields/);
  });

  it('rejects swapped or unknown Fields cage slots', () => {
    const swapped = JSON.parse(JSON.stringify(underworldFGHFixture)) as {
      occurrences: Array<{
        overview: {
          fields?: { cagePoints: Array<{ slotKey: string }> };
        };
      }>;
      planFingerprint?: string;
    };
    const fieldsOccurrence = swapped.occurrences.find(
      (occurrence) => occurrence.overview.fields !== undefined,
    );
    if (fieldsOccurrence?.overview.fields === undefined)
      throw new Error('fixture lacks Fields layout');
    [
      fieldsOccurrence.overview.fields.cagePoints[0]!.slotKey,
      fieldsOccurrence.overview.fields.cagePoints[1]!.slotKey,
    ] = [
      fieldsOccurrence.overview.fields.cagePoints[1]!.slotKey,
      fieldsOccurrence.overview.fields.cagePoints[0]!.slotKey,
    ];
    refreshWireFingerprint(swapped as unknown as Record<string, unknown>);
    expect(() => decodeExecutionPlan(swapped)).toThrow(/canonical ordered cage slots/);

    const unknown = JSON.parse(JSON.stringify(underworldFGHFixture)) as {
      occurrences: Array<{
        overview: {
          fields?: { cagePoints: Array<{ slotKey: string }> };
        };
      }>;
      planFingerprint?: string;
    };
    const unknownFieldsOccurrence = unknown.occurrences.find(
      (occurrence) => occurrence.overview.fields !== undefined,
    );
    if (unknownFieldsOccurrence?.overview.fields === undefined)
      throw new Error('fixture lacks Fields layout');
    unknownFieldsOccurrence.overview.fields.cagePoints[0]!.slotKey = 'cage4';
    refreshWireFingerprint(unknown as unknown as Record<string, unknown>);
    expect(() => decodeExecutionPlan(unknown)).toThrow(/canonical ordered cage slots/);
  });

  it('requires door cage rewards to match the referenced Fields target', () => {
    type WireTarget = {
      room: { id: string };
      cageRewards?: unknown[];
    };
    type WireOccurrence = {
      id: string;
      kind: string;
      overview: { fields?: { cagePoints: unknown[] } };
      doors?: { kind: string; targets?: WireTarget[] };
    };
    type WirePlan = {
      selectedOccurrenceIds: string[];
      occurrences: WireOccurrence[];
      [key: string]: unknown;
    };
    const fieldsTarget = (wire: WirePlan, selected: boolean): WireTarget => {
      const fields = wire.occurrences.find(
        (entry) =>
          entry.kind === 'FieldsEncounter' &&
          wire.selectedOccurrenceIds.includes(entry.id) === selected,
      );
      if (fields === undefined) throw new Error('fixture lacks Fields occurrence');
      for (const source of wire.occurrences) {
        if (source.doors?.kind !== 'batch') continue;
        const target = source.doors.targets?.find((candidate) => candidate.room.id === fields.id);
        if (target !== undefined) return target;
      }
      throw new Error('fixture lacks a door target for the Fields occurrence');
    };

    for (const selected of [true, false]) {
      const missing = JSON.parse(JSON.stringify(underworldFGHFixture)) as WirePlan;
      delete fieldsTarget(missing, selected).cageRewards;
      refreshWireFingerprint(missing);
      expect(() => decodeExecutionPlan(missing)).toThrow(/must carry cageRewards/);

      const short = JSON.parse(JSON.stringify(underworldFGHFixture)) as WirePlan;
      const shortTarget = fieldsTarget(short, selected);
      if (shortTarget.cageRewards === undefined) throw new Error('fixture lacks cage rewards');
      shortTarget.cageRewards = shortTarget.cageRewards.slice(0, -1);
      refreshWireFingerprint(short);
      expect(() => decodeExecutionPlan(short)).toThrow(
        /must match the Fields target cage encounter count/,
      );
    }

    const nonFields = JSON.parse(JSON.stringify(underworldFGHFixture)) as WirePlan;
    const byId = new Map(nonFields.occurrences.map((entry) => [entry.id, entry]));
    let nonFieldsTarget: WireTarget | undefined;
    for (const source of nonFields.occurrences) {
      if (source.doors?.kind !== 'batch') continue;
      nonFieldsTarget = source.doors.targets?.find(
        (candidate) => byId.get(candidate.room.id)?.kind !== 'FieldsEncounter',
      );
      if (nonFieldsTarget !== undefined) break;
    }
    if (nonFieldsTarget === undefined) throw new Error('fixture lacks a non-Fields door target');
    nonFieldsTarget.cageRewards = [];
    refreshWireFingerprint(nonFields);
    expect(() => decodeExecutionPlan(nonFields)).toThrow(
      /cageRewards is only valid for a FieldsEncounter target/,
    );
  });

  it('publishes native-only Empty carriers without manufacturing timeline phases', () => {
    const { plan } = planFor(createCompleteFGProject());
    const intro = plan.occurrences.find((occurrence) => occurrence.gameName === 'G_Intro');
    expect(intro?.overview).toMatchObject({
      unmodeledEncounterKeys: ['Empty'],
      encounterPhases: [],
    });
  });

  it('requires the semantic Fountain contact on every fountain-use transaction', () => {
    const { plan } = planFor(fOnlyProject());
    const fountain = plan.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find((transaction) => transaction.kind === 'fountainUse');
    expect(fountain).toMatchObject({ interactionKey: 'fountain' });

    const malformed = JSON.parse(encodeExecutionPlan(plan)) as {
      occurrences: { timeline: { transactions: Record<string, unknown>[] } }[];
    };
    const malformedFountain = malformed.occurrences
      .flatMap((occurrence) => occurrence.timeline.transactions)
      .find((transaction) => transaction.kind === 'fountainUse');
    expect(malformedFountain).toBeDefined();
    if (malformedFountain === undefined) throw new Error('fixture lacks a Fountain interaction');
    delete malformedFountain.interactionKey;
    expect(() => decodeExecutionPlan(malformed)).toThrow(ExecutionPlanCodecError);
  });

  it('keeps diagnostic frames compact and nonblocking on the wire', () => {
    const { plan } = planFor(createCompleteFGProject());
    const encoded = encodeExecutionPlan(plan);
    const wire = JSON.parse(encoded) as {
      readonly occurrences: readonly {
        readonly diagnostics?: {
          readonly roomEntered?: Record<string, unknown>;
          readonly beforeRoomExit?: Record<string, unknown>;
        };
      }[];
    };
    const diagnosticFrames = wire.occurrences.flatMap((occurrence) =>
      [occurrence.diagnostics?.roomEntered, occurrence.diagnostics?.beforeRoomExit].filter(
        (frame): frame is Record<string, unknown> => frame !== undefined && 'frame' in frame,
      ),
    );
    expect(diagnosticFrames[0]).toMatchObject({ frame: 0 });
    expect(Object.keys((diagnosticFrames[0]!.replace ?? {}) as object)).toHaveLength(16);
    expect(
      diagnosticFrames.some((frame) => Object.keys((frame.replace ?? {}) as object).length < 16),
    ).toBe(true);
    expect(encoded.length).toBeLessThan(JSON.stringify(plan).length * 0.75);
    expect(decodeExecutionPlan(wire)).toEqual(plan);
  });

  it('keeps pending Gorgon diagnostics on the protocol-37 source-rarity wire shape', () => {
    const wire = JSON.parse(JSON.stringify(fOpeningFixture)) as {
      occurrences: Array<{
        diagnostics?: {
          roomEntered?: {
            replace?: {
              retainedEffects?: {
                keepsakes?: { gorgon?: unknown };
              };
            };
          };
        };
      }>;
    };
    const keepsakes =
      wire.occurrences[0]?.diagnostics?.roomEntered?.replace?.retainedEffects?.keepsakes;
    if (keepsakes === undefined) throw new Error('fixture lacks entry keepsake diagnostics');
    keepsakes.gorgon = { status: 'pending', rarity: 'Epic' };
    refreshWireFingerprint(wire as unknown as Record<string, unknown>);

    const decoded = decodeExecutionPlan(wire);
    const encoded = JSON.parse(encodeExecutionPlan(decoded)) as typeof wire;
    const encodedGorgon =
      encoded.occurrences[0]?.diagnostics?.roomEntered?.replace?.retainedEffects?.keepsakes?.gorgon;
    expect(encodedGorgon).toEqual({ status: 'pending', rarity: 'Epic' });
    expect(encodedGorgon).not.toHaveProperty('rarityLevel');
  });

  it.each(['echoShopDuplicate', 'hermesShrineDeliveries'])(
    'rejects diagnostic-only %s state as an active room-exit fact',
    (kind) => {
      const { plan } = planFor(fOnlyProject());
      const wire = JSON.parse(encodeExecutionPlan(plan)) as {
        occurrences: Array<{
          roomExitConformance?: { facts: Array<{ kind: string }> };
        }>;
      };
      const occurrence = wire.occurrences.find(
        (candidate) => candidate.roomExitConformance !== undefined,
      );
      if (occurrence?.roomExitConformance === undefined)
        throw new Error('fixture lacks room-exit conformance');
      occurrence.roomExitConformance.facts.push({ kind });
      expect(() => decodeExecutionPlan(wire)).toThrow(/kind is unsupported/);
    },
  );

  it('strictly validates the resource policy references and room-exit element fact', () => {
    const { plan } = planFor(fOnlyProject());
    const wire = (): Record<string, unknown> =>
      JSON.parse(encodeExecutionPlan(plan)) as Record<string, unknown>;
    const valid = wire();
    expect(decodeExecutionPlan(valid)).toEqual(plan);
    for (const occurrence of plan.occurrences) {
      if (occurrence.diagnostics?.beforeRoomExit === undefined) continue;
      expect(occurrence.roomExitConformance?.facts).toContainEqual({ kind: 'elementCounts' });
      expect(occurrence.diagnostics.beforeRoomExit.traits.elements).toEqual({
        Aether: expect.any(Number),
        Earth: expect.any(Number),
        Air: expect.any(Number),
        Fire: expect.any(Number),
        Water: expect.any(Number),
      });
    }

    const missing = wire();
    delete missing.resources;
    expect(() => decodeExecutionPlan(missing)).toThrow(/resources is required/);

    const malformedDisposition = wire();
    const malformedRows = (
      malformedDisposition.resources as { occurrences: Record<string, unknown>[] }
    ).occurrences;
    malformedRows[0] = {
      ...malformedRows[0],
      pointDispositions: {
        ...(malformedRows[0]!.pointDispositions as Record<string, unknown>),
        Pickaxe: 'roll',
      },
    };
    refreshWireFingerprint(malformedDisposition);
    expect(() => decodeExecutionPlan(malformedDisposition)).toThrow(/is unsupported/);

    const duplicate = wire();
    const duplicateRows = (duplicate.resources as { occurrences: Record<string, unknown>[] })
      .occurrences;
    duplicateRows.push({ ...duplicateRows[0] });
    refreshWireFingerprint(duplicate);
    expect(() => decodeExecutionPlan(duplicate)).toThrow(
      /resource occurrences must have unique IDs/,
    );

    const malformedConformance = wire();
    const firstOccurrence = (malformedConformance.occurrences as Record<string, unknown>[])[0]!;
    const conformance = firstOccurrence.roomExitConformance as { facts: Record<string, unknown>[] };
    conformance.facts = conformance.facts.filter((fact) => fact.kind !== 'elementCounts');
    refreshWireFingerprint(malformedConformance);
    expect(() => decodeExecutionPlan(malformedConformance)).toThrow(
      /room-exit conformance is missing elementCounts/,
    );

    const incompleteElementVector = wire();
    const firstDiagnostic = (
      incompleteElementVector.occurrences as {
        diagnostics: { roomEntered: { replace: { traits: { elements: Record<string, number> } } } };
      }[]
    )[0]!.diagnostics.roomEntered.replace.traits.elements;
    delete firstDiagnostic.Water;
    expect(() => decodeExecutionPlan(incompleteElementVector)).toThrow(
      /traits\.elements\.Water is required/,
    );
  });

  it('rejects disconnected cursors and contradictory target identities on the codec boundary', () => {
    const { product } = planFor(createCompleteFGProject());
    const opening = product.occurrences[0]!;
    if (opening.doors.kind !== 'batch') throw new Error('expected opening batch');
    const openingDoors = opening.doors;
    const connected = new Set(openingDoors.targets.map((target) => target.room.id));
    const disconnected = product.occurrences.find(
      (occurrence) =>
        occurrence.id !== opening.id &&
        !connected.has(occurrence.id) &&
        !(opening.overview.additional ?? []).some(
          (additional) => additional.room.id === occurrence.id,
        ),
    );
    expect(disconnected).toBeDefined();
    if (disconnected === undefined) throw new Error('fixture lacks disconnected occurrence');
    const disconnectedPlan = compileExecutionPlan({
      product: Object.freeze({
        ...product,
        selectedOccurrenceIds: Object.freeze([opening.id, disconnected.id]),
      }),
    });
    expect(() => decodeExecutionPlan(disconnectedPlan)).toThrow(/disconnected/);

    const target = openingDoors.targets[0]!;
    const contradictoryProduct = Object.freeze({
      ...product,
      occurrences: Object.freeze(
        product.occurrences.map((occurrence) =>
          occurrence.id !== opening.id
            ? occurrence
            : Object.freeze({
                ...occurrence,
                doors: Object.freeze({
                  ...occurrence.doors,
                  targets: Object.freeze([
                    Object.freeze({
                      ...target,
                      room: Object.freeze({ ...target.room, gameName: 'ContradictoryRoom' }),
                    }),
                    ...openingDoors.targets.slice(1),
                  ]),
                }),
              }),
        ),
      ),
    });
    const contradictoryPlan = compileExecutionPlan({ product: contradictoryProduct });
    expect(() => decodeExecutionPlan(contradictoryPlan)).toThrow(
      /contradicts its occurrence identity/,
    );
  });

  it('rejects trace-shaped products and malformed unions', () => {
    expect(() =>
      decodeExecutionPlan({
        ...fOpeningFixture,
        rooms: fOpeningFixture.occurrences,
        occurrences: undefined,
      }),
    ).toThrow(ExecutionPlanCodecError);
    const malformed = JSON.parse(JSON.stringify(fOpeningFixture)) as Record<string, unknown>;
    const occurrences = malformed.occurrences as Record<string, unknown>[];
    const timeline = occurrences[0]!.timeline as Record<string, unknown>;
    const transactions = timeline.transactions as Record<string, unknown>[];
    transactions[0] = {
      kind: 'acquisition',
      owner: 'opaque',
      sourceOwner: 'opaque',
      reward: {},
      producerLifecycleKey: 'x',
      roles: [],
      window: { kind: 'postOutgoing' },
      required: true,
    };
    expect(() => decodeExecutionPlan(malformed)).toThrow(ExecutionPlanCodecError);
  });

  it('rejects the G-only Anomaly payload on an F occurrence', () => {
    const malformed = JSON.parse(JSON.stringify(fOpeningFixture)) as Record<string, unknown>;
    const occurrences = malformed.occurrences as Array<Record<string, unknown>>;
    const anomalyOccurrence = fgAnomalyRosterFixture.occurrences.find(
      (occurrence) => occurrence.anomaly !== undefined,
    );
    if (anomalyOccurrence?.anomaly === undefined) throw new Error('fixture lacks Anomaly payload');
    occurrences[0]!.anomaly = anomalyOccurrence.anomaly;
    refreshWireFingerprint(malformed);
    expect(() => decodeExecutionPlan(malformed)).toThrow(/only supported for G occurrences/);
  });

  it('rejects unknown fields in the strict Anomaly payload union', () => {
    const malformed = JSON.parse(JSON.stringify(fgAnomalyRosterFixture)) as {
      occurrences: Array<{ anomaly?: Record<string, unknown> }>;
    };
    const occurrence = malformed.occurrences.find((entry) => entry.anomaly !== undefined);
    if (occurrence?.anomaly === undefined) throw new Error('fixture lacks Anomaly payload');
    occurrence.anomaly.extra = true;
    expect(() => decodeExecutionPlan(malformed)).toThrow(/unknown field extra/);
  });

  it('rejects incomplete or duplicate interacted Well and Pool inventories', () => {
    const wellMalformed = JSON.parse(JSON.stringify(fgIxionChaosFixture)) as {
      occurrences: Array<{ overview: { stygianWell?: Record<string, unknown> } }>;
    };
    const wellOccurrence = wellMalformed.occurrences.find(
      (entry) => entry.overview.stygianWell !== undefined,
    );
    if (wellOccurrence?.overview.stygianWell === undefined)
      throw new Error('fixture lacks a Well overview');
    const well = wellOccurrence.overview.stygianWell;
    delete well.offers;
    expect(() => decodeExecutionPlan(wellMalformed)).toThrow(/offers/);
    well.offers = [];
    well.interacted = true;
    expect(() => decodeExecutionPlan(wellMalformed)).toThrow(/unknown field interacted/);

    const duplicateWell = JSON.parse(JSON.stringify(fgIxionChaosFixture)) as {
      occurrences: Array<{
        overview: { stygianWell?: { offers?: unknown[] } };
      }>;
    };
    const duplicateWellOccurrence = duplicateWell.occurrences.find(
      (entry) => (entry.overview.stygianWell?.offers?.length ?? 0) > 0,
    );
    if (duplicateWellOccurrence?.overview.stygianWell?.offers === undefined)
      throw new Error('fixture lacks interacted Well inventory');
    duplicateWellOccurrence.overview.stygianWell.offers.push(
      duplicateWellOccurrence.overview.stygianWell.offers[0],
    );
    expect(() => decodeExecutionPlan(duplicateWell)).toThrow(/duplicate generation keys/);

    const poolMalformed = JSON.parse(JSON.stringify(fgIxionChaosFixture)) as {
      occurrences: Array<{ overview: { purgingPool?: Record<string, unknown> } }>;
    };
    const poolOccurrence = poolMalformed.occurrences.find(
      (entry) => entry.overview.purgingPool !== undefined,
    );
    if (poolOccurrence?.overview.purgingPool === undefined)
      throw new Error('fixture lacks a Pool overview');
    const pool = poolOccurrence.overview.purgingPool;
    delete pool.traits;
    expect(() => decodeExecutionPlan(poolMalformed)).toThrow(/traits/);

    const duplicatePool = JSON.parse(
      JSON.stringify(planFor(authorLegalTraitOffers(loadUnderworldFPoolCheckpoint())).plan),
    ) as {
      occurrences: Array<{
        overview: { purgingPool?: { traits?: unknown[] } };
      }>;
    };
    const duplicatePoolOccurrence = duplicatePool.occurrences.find(
      (entry) => (entry.overview.purgingPool?.traits?.length ?? 0) > 1,
    );
    if (duplicatePoolOccurrence?.overview.purgingPool?.traits === undefined)
      throw new Error('fixture lacks interacted Pool inventory');
    duplicatePoolOccurrence.overview.purgingPool.traits[1] =
      duplicatePoolOccurrence.overview.purgingPool.traits[0];
    expect(() => decodeExecutionPlan(duplicatePool)).toThrow(/duplicate slot keys/);
  });

  it('validates sparse dependency owner integrity without retaining the removed streams field', () => {
    const plan = planWithGenericDependency();
    const wire = () =>
      JSON.parse(encodeExecutionPlan(plan)) as {
        occurrences: Array<{
          timeline: {
            dependencies: Array<{ owner: string; afterOwner: string }>;
          } & Record<string, unknown>;
        }>;
      };
    const valid = wire();
    expect(decodeExecutionPlan(valid)).toEqual(plan);
    const occurrence = valid.occurrences.find((entry) => entry.timeline.dependencies.length > 0);
    if (occurrence === undefined) throw new Error('fixture lacks a dependency');
    const dependency = occurrence.timeline.dependencies[0]!;

    const missingOwner = wire();
    const missingOccurrence = missingOwner.occurrences.find(
      (entry) => entry.timeline.dependencies.length > 0,
    )!;
    missingOccurrence.timeline.dependencies[0] = {
      ...missingOccurrence.timeline.dependencies[0]!,
      afterOwner: 'missing-owner',
    };
    expect(() => decodeExecutionPlan(missingOwner)).toThrow(/unresolved dependency owner/);

    const duplicate = wire();
    const duplicateOccurrence = duplicate.occurrences.find(
      (entry) => entry.timeline.dependencies.length > 0,
    )!;
    duplicateOccurrence.timeline.dependencies.push({ ...dependency });
    expect(() => decodeExecutionPlan(duplicate)).toThrow(/duplicate dependency/);

    const self = wire();
    const selfOccurrence = self.occurrences.find(
      (entry) => entry.timeline.dependencies.length > 0,
    )!;
    selfOccurrence.timeline.dependencies[0] = {
      owner: selfOccurrence.timeline.dependencies[0]!.owner,
      afterOwner: selfOccurrence.timeline.dependencies[0]!.owner,
    };
    expect(() => decodeExecutionPlan(self)).toThrow(/self dependency/);

    const cycle = wire();
    const cycleOccurrence = cycle.occurrences.find(
      (entry) => entry.timeline.dependencies.length > 0,
    )!;
    cycleOccurrence.timeline.dependencies.push({
      owner: dependency.afterOwner,
      afterOwner: dependency.owner,
    });
    expect(() => decodeExecutionPlan(cycle)).toThrow(/dependenc.*cycle/);

    const removedStreams = wire();
    removedStreams.occurrences[0]!.timeline.streams = [];
    expect(() => decodeExecutionPlan(removedStreams)).toThrow(/unknown field streams/);
  });

  it('rejects every cross-occurrence prerequisite', () => {
    const product = planFor(createCompleteFGProject()).product;
    const pair = selectedTransactionPair(product);
    const crossOccurrence = productWithDependency(
      product,
      pair.dependentOccurrenceId,
      pair.dependentOwner,
      pair.prerequisiteOwner,
    );
    expect(() => validateExecutionProduct(crossOccurrence)).toThrow(/cross-occurrence dependency/);
    expect(() => decodeExecutionPlan(compileExecutionPlan({ product: crossOccurrence }))).toThrow(
      /cross-occurrence dependency/,
    );

    const selected = new Set(product.selectedOccurrenceIds);
    const sourceForUnselected = product.occurrences.find((occurrence) => {
      if (!selected.has(occurrence.id)) return false;
      const obligatedOwners = new Set(
        occurrence.timeline.obligations.map((obligation) => obligation.owner),
      );
      return occurrence.timeline.transactions.some((transaction) =>
        obligatedOwners.has(transaction.owner),
      );
    });
    const sourceTransaction = sourceForUnselected?.timeline.transactions.find((transaction) =>
      sourceForUnselected.timeline.obligations.some(
        (obligation) => obligation.owner === transaction.owner,
      ),
    );
    const sourceObligation = sourceForUnselected?.timeline.obligations.find(
      (obligation) => obligation.owner === sourceTransaction?.owner,
    );
    if (
      sourceForUnselected === undefined ||
      sourceTransaction === undefined ||
      sourceObligation === undefined
    )
      throw new Error('fixture lacks an obligated transaction occurrence to clone');
    const unselectedOwner = 'unselected-occurrence-owner';
    // An unselected room is never entered, so it publishes no layout.
    const unenteredOverview = { ...sourceForUnselected.overview };
    delete unenteredOverview.layout;
    const unselected = Object.freeze({
      ...sourceForUnselected,
      id: 'unselected-occurrence',
      owner: unselectedOwner,
      overview: Object.freeze(unenteredOverview),
      roomGuide: Object.freeze(
        sourceForUnselected.roomGuide.map((row) => {
          if (row.transactionOwner === sourceTransaction.owner)
            return Object.freeze({ ...row, transactionOwner: unselectedOwner });
          if (row.transactionOwner === undefined) return row;
          return Object.freeze({
            key: row.key,
            verb: row.verb,
            subject: row.subject,
            qualifiers: row.qualifiers,
          });
        }),
      ),
      timeline: Object.freeze({
        ...sourceForUnselected.timeline,
        transactions: Object.freeze([
          Object.freeze({
            ...sourceTransaction,
            owner: unselectedOwner,
          }),
        ]),
        dependencies: Object.freeze([]),
        obligations: Object.freeze([
          Object.freeze({
            ...sourceObligation,
            owner: unselectedOwner,
          }),
        ]),
      }),
    });
    const productWithUnselected = Object.freeze({
      ...product,
      occurrences: Object.freeze([...product.occurrences, unselected]),
    });
    const unselectedDependency = productWithDependency(
      productWithUnselected,
      pair.dependentOccurrenceId,
      pair.dependentOwner,
      unselectedOwner,
    );
    expect(() => validateExecutionProduct(unselectedDependency)).toThrow(
      /cross-occurrence dependency/,
    );
    expect(() =>
      decodeExecutionPlan(compileExecutionPlan({ product: unselectedDependency })),
    ).toThrow(/cross-occurrence dependency/);

    const futureOccurrence = product.occurrences.find(
      (occurrence) =>
        product.selectedOccurrenceIds.indexOf(occurrence.id) > pair.dependentIndex &&
        occurrence.timeline.transactions[0] !== undefined,
    );
    if (futureOccurrence?.timeline.transactions[0] === undefined)
      throw new Error('fixture lacks a later selected transaction occurrence');
    const future = productWithDependency(
      product,
      pair.dependentOccurrenceId,
      pair.dependentOwner,
      futureOccurrence.timeline.transactions[0].owner,
    );
    expect(() => validateExecutionProduct(future)).toThrow(/cross-occurrence dependency/);
    expect(() => decodeExecutionPlan(compileExecutionPlan({ product: future }))).toThrow(
      /cross-occurrence dependency/,
    );
  });
});
