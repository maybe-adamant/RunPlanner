import {
  authorTestTraitsAndRequiredItems,
  settleTestEdit,
  stockTestProject,
} from '@run-planner/test-fixtures/shared';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { format, resolveConfig } from 'prettier';

import { catalog } from '@run-planner/hades2-catalog';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  applyProjectCommand,
  createAdditionalExitAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createRouteAddress,
  createOccurrenceId,
  type AcquisitionRoleAddress,
  type ProjectDocument,
  type RunStartPoint,
} from '@run-planner/engine/authored-project';
import {
  createCompleteFGProject,
  createEchoGoldIAnvilDuplicateProject,
  echoGoldIDuplicateAnvilResult,
} from '@run-planner/test-fixtures/underworld';
import {
  loadUnderworldArachneCocoonsCheckpoint,
  loadUnderworldAutomaticBossCheckpoint,
  loadUnderworldFGHCheckpoint,
  loadUnderworldFGHICheckpoint,
  loadUnderworldGAnomalyRosterCheckpoint,
  loadUnderworldGeneratedCompositionCheckpoint,
  loadUnderworldIxionChaosCheckpoint,
  loadUnderworldTwistScyllaCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadDreamMixedHandoffCheckpoint } from '@run-planner/test-fixtures/checkpoints/dream';
import {
  dreamOSkippedShipProject,
  dreamSingleQShrineDeliveryProject,
} from '@run-planner/test-fixtures/dream';
import { createFreshFileRouteProject } from '@run-planner/test-fixtures/fresh-file';
import {
  loadSurfaceNPhialIntermediateFountainCheckpoint,
  loadSurfaceScheduledLifecycleCheckpoint,
  loadSurfaceSeleneHexPathCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/surface';
import {
  loadSurfaceNOPQProject,
  loadSurfaceNProject,
  oOccurrenceIds,
  surfaceGeneratedPreCombatProject,
  surfaceShrineDeliveriesProject,
  surfaceShrineRushedUnrankedProject,
  surfaceTravelDealRefillAnvilProject,
  surfaceTraitFencesProject,
  typhonCustomizationProject,
} from '@run-planner/test-fixtures/surface';

import { assembleExecutionProduct } from '../../../src/execution-plan/assembler';
import { compileExecutionPlan } from '../../../src/execution-plan/compiler';
import { encodeExecutionPlan } from '../../../src/execution-plan/codec';
import { simulateProjectAssembly } from '../../../src/simulation';
import { surfaceQShopCorrelationProject } from './surface-q-shop-correlation-fixture';
import { npcShoppingProtectionProject } from './npc-shopping-fixture';
import { emptyShopGroupCatalog, emptyShopGroupProject } from './empty-shop-group-fixture';
import automaticBossFixture from '../fixtures/automatic-boss.execution.json';
import dreamMixedPrefixFixture from '../fixtures/dream-mixed-prefix.execution.json';
import dreamOSkippedShipFixture from '../fixtures/dream-o-skipped-ship.execution.json';
import dreamShrinePendingFixture from '../fixtures/dream-shrine-pending.execution.json';
import fOpeningFixture from '../fixtures/f-opening.execution.json';
import runModifiersFixture from '../fixtures/run-modifiers.execution.json';
import fgFixture from '../fixtures/fg.execution.json';
import fgAnomalyRosterFixture from '../fixtures/fg-anomaly-roster.execution.json';
import fgIxionChaosFixture from '../fixtures/fg-ixion-chaos.execution.json';
import fgNpcShoppingProtectionFixture from '../fixtures/fg-npc-shopping-protection.execution.json';
import freshFileFGHIFixture from '../fixtures/fresh-file-fghi.execution.json';
import surfaceGeneratedPrecombatFixture from '../fixtures/surface-generated-precombat.execution.json';
import surfaceNPhialIntermediateFountainFixture from '../fixtures/surface-n-phial-intermediate-fountain.execution.json';
import surfaceNFixture from '../fixtures/surface-n.execution.json';
import surfaceNOPQFixture from '../fixtures/surface-nopq.execution.json';
import surfaceQShopCorrelationFixture from '../fixtures/surface-q-shop-correlation.execution.json';
import surfaceSeleneHexPathFixture from '../fixtures/surface-selene-hex-path.execution.json';
import surfaceScheduledLifecycleFixture from '../fixtures/surface-scheduled-lifecycle.execution.json';
import surfaceShrineNoneFixture from '../fixtures/surface-shrine-none.execution.json';
import surfaceShrineDeliveriesFixture from '../fixtures/surface-shrine-deliveries.execution.json';
import surfaceShrineRushedUnrankedFixture from '../fixtures/surface-shrine-rushed-unranked.execution.json';
import surfaceTravelDealRefillAnvilFixture from '../fixtures/surface-travel-deal-refill-anvil.execution.json';
import surfaceTraitFencesFixture from '../fixtures/surface-trait-fences.execution.json';
import underworldArachneCocoonsFixture from '../fixtures/underworld-arachne-cocoons.execution.json';
import underworldFGHFixture from '../fixtures/underworld-fgh.execution.json';
import underworldFGHIFixture from '../fixtures/underworld-fghi.execution.json';
import underworldFGHIEmptyShopGroupFixture from '../fixtures/underworld-fghi-empty-shop-group.execution.json';
import underworldGeneratedCompositionFixture from '../fixtures/underworld-generated-composition.execution.json';
import underworldEchoGoldAnvilDuplicateFixture from '../fixtures/underworld-echo-gold-anvil-duplicate.execution.json';
import surfaceStartQOpeningFixture from '../fixtures/surface-start-q-opening.execution.json';
import underworldStartIPrebossFixture from '../fixtures/underworld-start-i-preboss.execution.json';
import dreamStartNOpeningFixture from '../fixtures/dream-start-n-opening.execution.json';
import underworldStartGRivalsBossFixture from '../fixtures/underworld-start-g-rivals-boss.execution.json';
import underworldFCutEndFixture from '../fixtures/underworld-f-cut-end.execution.json';
import underworldFCutEndRerollsFixture from '../fixtures/underworld-f-cut-end-rerolls.execution.json';
import surfaceNPartialHubFixture from '../fixtures/surface-n-partial-hub.execution.json';
import underworldFSwitchesFixture from '../fixtures/underworld-f-switches.execution.json';
import underworldFSwitchesFailedLeftFixture from '../fixtures/underworld-f-switches-failed-left.execution.json';
import underworldGLockedDoorsFixture from '../fixtures/underworld-g-locked-doors.execution.json';
import surfacePEliteSwitchFixture from '../fixtures/surface-p-elite-switch.execution.json';
import surfaceOSeaStarCopyArtificerFixture from '../fixtures/surface-o-sea-star-copy-artificer.execution.json';
import surfaceOShrineDeliveryArtificerFixture from '../fixtures/surface-o-shrine-delivery-artificer.execution.json';
import underworldFScreenRerollsFixture from '../fixtures/underworld-f-screen-rerolls.execution.json';
import underworldFTimePieceArtificerFixture from '../fixtures/underworld-f-time-piece-artificer.execution.json';
import {
  surfaceNPartialHubProject,
  surfacePEliteSwitchProject,
  underworldGLockedDoorsProject,
  underworldFCutEndProject,
  underworldFCutEndRerollsProject,
  underworldFSwitchesFailedLeftProject,
  underworldFSwitchesProject,
} from './plan-end-switch-fixtures';
import {
  shipBonesCopy,
  shipNectarDelivery,
  shipRoomArtificerProject,
} from '../../support/live-verbs';
import { withJudgment } from '../../support/rerolls';
import { underworldFRarifiedScreenRerollProject } from './rerolls-fixture';
import { timePieceArtificerChildProject } from './time-piece-fixture';

const fixtureDirectory = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

export function positionedIxionChaosProject(): ProjectDocument {
  return applyProjectCommand(loadUnderworldIxionChaosCheckpoint(), catalog, {
    kind: 'SetChaosSpawnPoint',
    additional: createAdditionalExitAddress(
      createBiomeAddress('Underworld', 'G'),
      createOccurrenceId('golden-g-intro'),
      'chaos',
    ),
    spawnPointIndex: 1,
  });
}

/** The F-only prefix the compiler suite compiles; it owns no separate builder. */
function fOnlyProject(): ProjectDocument {
  const project = createCompleteFGProject();
  return Object.freeze({
    ...project,
    route: Object.freeze({
      ...project.route,
      biomes: Object.freeze(project.route.biomes.slice(0, 1)),
    }),
  });
}

/**
 * Every committed execution fixture with the builder that owns its semantic
 * content. Regeneration and byte stability read this one table, so a fixture
 * can neither be regenerated from a different project nor drift unwatched.
 */
interface ExecutionFixture {
  readonly name: string;
  readonly project: () => ProjectDocument;
  readonly wire: unknown;
  /** A test-only catalog context; production declarations otherwise. */
  readonly catalog?: () => Catalog;
}

/** The project starting mid-run at a Practice mode start point. */
export function withStartPoint(
  project: ProjectDocument,
  startPoint: RunStartPoint,
): ProjectDocument {
  return applyProjectCommand(project, catalog, {
    kind: 'ReplacePracticeStart',
    route: createRouteAddress(project.route.routeKey),
    startPoint,
  });
}

export function runModifiersProject(): ProjectDocument {
  return applyProjectCommand(fOnlyProject(), catalog, {
    kind: 'ReplaceRunModifiers',
    route: createRouteAddress('Underworld'),
    value: { enemyGoldDropChance: 40, encounterGoldRange: 25 },
  });
}

function echoGoldAnvilDuplicateProject(): ProjectDocument {
  return createEchoGoldIAnvilDuplicateProject(echoGoldIDuplicateAnvilResult);
}

/** The O ship room's Artificer on one pickup, its route carried through the O boss. */
function shipRoomArtificerExecutionProject(source: AcquisitionRoleAddress): ProjectDocument {
  return authorTestTraitsAndRequiredItems(
    withJudgment(shipRoomArtificerProject(source), 'O', 'surface-o-preboss:boss', [
      'LowManaDamageBonus',
      'CastCount',
      'MagicCrit',
      'CastBuff',
      'BonusHealth',
    ]),
  );
}

/** O_Combat01, which holds no anchor, with a Shrine store standing on None. */
function surfaceShrineNoneProject(): ProjectDocument {
  const project = loadSurfaceNOPQProject();
  const host = createOccurrenceAddress(
    createBiomeAddress(project.route.routeKey, 'O'),
    oOccurrenceIds.combat01,
  );
  return [
    { kind: 'SetHermesShrinePresence' as const, occurrence: host, present: true },
    ...(
      [
        ['first', 'HealBigDrop'],
        ['secondLeft', 'ShopHermesUpgrade'],
        ['secondRight', 'MaxManaDrop'],
      ] as const
    ).map(([slotKey, rewardType]) => ({
      kind: 'ReplaceHermesShrineOffer' as const,
      occurrence: host,
      slotKey,
      value: { rewardType },
    })),
  ].reduce<ProjectDocument>((next, command) => settleTestEdit(next, command), project);
}

export const executionFixtures: readonly ExecutionFixture[] = Object.freeze([
  { name: 'run-modifiers', project: runModifiersProject, wire: runModifiersFixture },
  { name: 'f-opening', project: fOnlyProject, wire: fOpeningFixture },
  { name: 'fg', project: createCompleteFGProject, wire: fgFixture },
  {
    name: 'fg-npc-shopping-protection',
    project: npcShoppingProtectionProject,
    wire: fgNpcShoppingProtectionFixture,
  },
  { name: 'underworld-fgh', project: loadUnderworldFGHCheckpoint, wire: underworldFGHFixture },
  {
    name: 'underworld-fghi',
    project: loadUnderworldFGHICheckpoint,
    wire: underworldFGHIFixture,
  },
  {
    name: 'underworld-fghi-empty-shop-group',
    project: emptyShopGroupProject,
    wire: underworldFGHIEmptyShopGroupFixture,
    catalog: emptyShopGroupCatalog,
  },
  {
    name: 'fresh-file-fghi',
    project: createFreshFileRouteProject,
    wire: freshFileFGHIFixture,
  },
  {
    name: 'fg-ixion-chaos',
    project: positionedIxionChaosProject,
    wire: fgIxionChaosFixture,
  },
  {
    name: 'fg-anomaly-roster',
    project: loadUnderworldGAnomalyRosterCheckpoint,
    wire: fgAnomalyRosterFixture,
  },
  {
    name: 'automatic-boss',
    project: loadUnderworldAutomaticBossCheckpoint,
    wire: automaticBossFixture,
  },
  { name: 'surface-n', project: loadSurfaceNProject, wire: surfaceNFixture },
  { name: 'surface-nopq', project: typhonCustomizationProject, wire: surfaceNOPQFixture },
  {
    name: 'surface-q-shop-correlation',
    project: surfaceQShopCorrelationProject,
    wire: surfaceQShopCorrelationFixture,
  },
  {
    name: 'dream-mixed-prefix',
    project: loadDreamMixedHandoffCheckpoint,
    wire: dreamMixedPrefixFixture,
  },
  {
    name: 'surface-scheduled-lifecycle',
    project: loadSurfaceScheduledLifecycleCheckpoint,
    wire: surfaceScheduledLifecycleFixture,
  },
  {
    name: 'underworld-generated-composition',
    project: loadUnderworldGeneratedCompositionCheckpoint,
    wire: underworldGeneratedCompositionFixture,
  },
  {
    name: 'surface-generated-precombat',
    project: surfaceGeneratedPreCombatProject,
    wire: surfaceGeneratedPrecombatFixture,
  },
  {
    name: 'underworld-arachne-cocoons',
    project: loadUnderworldArachneCocoonsCheckpoint,
    wire: underworldArachneCocoonsFixture,
  },
  {
    name: 'surface-n-phial-intermediate-fountain',
    project: loadSurfaceNPhialIntermediateFountainCheckpoint,
    wire: surfaceNPhialIntermediateFountainFixture,
  },
  {
    name: 'surface-shrine-deliveries',
    project: surfaceShrineDeliveriesProject,
    wire: surfaceShrineDeliveriesFixture,
  },
  {
    name: 'surface-shrine-rushed-unranked',
    project: surfaceShrineRushedUnrankedProject,
    wire: surfaceShrineRushedUnrankedFixture,
  },
  {
    name: 'surface-shrine-none',
    project: surfaceShrineNoneProject,
    wire: surfaceShrineNoneFixture,
  },
  {
    name: 'dream-shrine-pending',
    project: dreamSingleQShrineDeliveryProject,
    wire: dreamShrinePendingFixture,
  },
  {
    name: 'underworld-echo-gold-anvil-duplicate',
    project: echoGoldAnvilDuplicateProject,
    wire: underworldEchoGoldAnvilDuplicateFixture,
  },
  {
    name: 'surface-travel-deal-refill-anvil',
    project: surfaceTravelDealRefillAnvilProject,
    wire: surfaceTravelDealRefillAnvilFixture,
  },
  {
    name: 'surface-trait-fences',
    project: surfaceTraitFencesProject,
    wire: surfaceTraitFencesFixture,
  },
  {
    name: 'dream-o-skipped-ship',
    project: dreamOSkippedShipProject,
    wire: dreamOSkippedShipFixture,
  },
  {
    name: 'surface-selene-hex-path',
    project: loadSurfaceSeleneHexPathCheckpoint,
    wire: surfaceSeleneHexPathFixture,
  },
  {
    name: 'surface-start-q-opening',
    project: () =>
      withStartPoint(surfaceShrineDeliveriesProject(), {
        biomeKey: 'Q',
        point: 'opening',
        gold: 120,
      }),
    wire: surfaceStartQOpeningFixture,
  },
  {
    name: 'underworld-start-i-preboss',
    project: () =>
      withStartPoint(loadUnderworldFGHICheckpoint(), { biomeKey: 'I', point: 'preboss' }),
    wire: underworldStartIPrebossFixture,
  },
  {
    name: 'dream-start-n-opening',
    project: () =>
      withStartPoint(loadDreamMixedHandoffCheckpoint(), { biomeKey: 'N', point: 'opening' }),
    wire: dreamStartNOpeningFixture,
  },
  {
    name: 'underworld-start-g-rivals-boss',
    project: () =>
      stockTestProject(
        withStartPoint(loadUnderworldTwistScyllaCheckpoint(), { biomeKey: 'G', point: 'boss' }),
      ),
    wire: underworldStartGRivalsBossFixture,
  },
  {
    name: 'underworld-f-cut-end',
    project: underworldFCutEndProject,
    wire: underworldFCutEndFixture,
  },
  {
    name: 'underworld-f-cut-end-rerolls',
    project: underworldFCutEndRerollsProject,
    wire: underworldFCutEndRerollsFixture,
  },
  {
    name: 'surface-n-partial-hub',
    project: surfaceNPartialHubProject,
    wire: surfaceNPartialHubFixture,
  },
  {
    name: 'underworld-f-switches',
    project: underworldFSwitchesProject,
    wire: underworldFSwitchesFixture,
  },
  {
    name: 'underworld-f-switches-failed-left',
    project: underworldFSwitchesFailedLeftProject,
    wire: underworldFSwitchesFailedLeftFixture,
  },
  {
    name: 'surface-p-elite-switch',
    project: surfacePEliteSwitchProject,
    wire: surfacePEliteSwitchFixture,
  },
  {
    name: 'underworld-g-locked-doors',
    project: underworldGLockedDoorsProject,
    wire: underworldGLockedDoorsFixture,
  },
  {
    name: 'surface-o-sea-star-copy-artificer',
    project: () => shipRoomArtificerExecutionProject(shipBonesCopy),
    wire: surfaceOSeaStarCopyArtificerFixture,
  },
  {
    name: 'surface-o-shrine-delivery-artificer',
    project: () => shipRoomArtificerExecutionProject(shipNectarDelivery),
    wire: surfaceOShrineDeliveryArtificerFixture,
  },
  {
    name: 'underworld-f-screen-rerolls',
    project: underworldFRarifiedScreenRerollProject,
    wire: underworldFScreenRerollsFixture,
  },
  {
    name: 'underworld-f-time-piece-artificer',
    project: () => stockTestProject(timePieceArtificerChildProject()),
    wire: underworldFTimePieceArtificerFixture,
  },
]);

export function executionFixturePath(name: string): string {
  return join(fixtureDirectory, `${name}.execution.json`);
}

/**
 * The exact committed bytes for one fixture: the owning builder's plan through
 * the production wire encoder, then Prettier with the destination path's own
 * resolved configuration. The encoder emits one minified line, so Prettier
 * decides every line break; that is the canonical pre-print for all fixtures.
 */
export async function buildExecutionFixture(
  fixture: ExecutionFixture,
): Promise<
  Readonly<{ readonly bytes: string; readonly plan: ReturnType<typeof compileExecutionPlan> }>
> {
  const fixtureCatalog = fixture.catalog?.() ?? catalog;
  const assembly = simulateProjectAssembly(fixtureCatalog, fixture.project());
  const plan = compileExecutionPlan({
    product: assembleExecutionProduct({
      assembly,
      catalog: fixtureCatalog,
    }),
  });
  const filepath = executionFixturePath(fixture.name);
  const options = await resolveConfig(filepath);
  const bytes = await format(encodeExecutionPlan(plan), { ...options, filepath });
  return Object.freeze({ bytes, plan });
}
