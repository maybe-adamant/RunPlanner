import type {
  WorkspaceAspectHexTreeControl,
  WorkspaceLevelResolutionControl,
  WorkspaceTraitOfferControl,
} from './contracts/traits';
import { bindPreviousRuns } from './interactions/previous-runs';
import {
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createKeepsakeEquipResultAddress,
  createRouteStartKeepsakeSelectionAddress,
  createStartingRewardAddress,
  createDefaultAuthoredHexTree,
  createHexTreeAddress,
  routeInitialProfile,
  routeLoadoutEditDomain,
  semanticAddressKey,
  type AuthoredHexTreeConfiguration,
  type RoomEventPoint,
  type ProjectCommand,
  type SemanticAddress,
  type TraitOfferAddress,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  authoringReadinessAt,
  createArcanaFearState,
  assertProjectEvaluationAssembly,
  encounterPhaseSequenceStatusForProjectEvaluationAssembly,
  encounterPhaseFigLeafSupportForProjectEvaluationAssembly,
  encounterPhaseGorgonSupportForProjectEvaluationAssembly,
  blockedOccurrenceRoomForProjectEvaluationAssembly,
  purgingPoolCandidateForProjectEvaluationAssembly,
  hermesShrineCandidateForProjectEvaluationAssembly,
  stygianWellCandidateForProjectEvaluationAssembly,
  chaosCandidateForProjectEvaluationAssembly,
  zagreusContractCandidateForProjectEvaluationAssembly,
  acquisitionConversionCandidateForProjectEvaluationAssembly,
  traitOfferCandidateForProjectEvaluationAssembly,
  isInventoryOfferActiveForProjectEvaluationAssembly,
  shopOfferAssessmentForProjectEvaluationAssembly,
  phantomExitSettlementForProjectEvaluationAssembly,
  rerollSpendAllowanceForProjectEvaluationAssembly,
  roomObjectInteractionsForProjectEvaluationAssembly,
  roomObjectAnchorSlotsForProjectEvaluationAssembly,
  roomLayoutAuthoringForProjectEvaluationAssembly,
  goldLedgerForProjectEvaluationAssembly,
  GoldLedgerContractError,
  livePurchaseQuoteForProjectEvaluationAssembly,
  planEndAvailability,
  rerollSurfaceForProjectEvaluationAssembly,
  hubStaysForProjectEvaluationAssembly,
  spawnedLootForProjectEvaluationAssembly,
  liveRoomForProjectEvaluationAssembly,
  liveRoomMapForProjectEvaluationAssembly,
  liveVerbsAtPositionForProjectEvaluationAssembly,
  roomActionResetsForProjectEvaluationAssembly,
  encounterOutcomesForProjectEvaluationAssembly,
  chaosGatePositionForProjectEvaluationAssembly,
  roomActionPhrasesForProjectEvaluationAssembly,
  hubActionPhrasesForProjectEvaluationAssembly,
  findingsAddedSince,
  settleProjectEdits,
  simulateProjectAssembly,
  type ProjectEvaluation,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';

import {
  appendUniqueFocusDestinations,
  appendUniqueRewardControls,
  appendUniqueRoomControls,
} from './assembly/assembly-products';
import { assembleWorkspaceBiomeSemantics } from './assembly/biome-semantic-assembly';
import { requireWorkspaceRoom } from './assembly/catalog-room';
import { projectRoutePlanEnd } from './assembly/plan-end-assembly';
import { presentWorkspaceBiome } from './presentation/biome-presentation';
import { roomPlace } from './presentation/room-location';
import { registerWorkspaceFindingDestinations } from './navigation/finding-routing';
import { walkStopOf } from '@planner/projections/evaluationProjection';
import {
  indexFindingsByRepairTarget,
  indexTraitDialogFindings,
} from './navigation/finding-highlights';
import {
  createWorkspaceProjectSourceIndex,
  workspaceDerivedAcquisitionEntries,
  type WorkspaceBiomeSource,
} from './source-index';
import { bindRunModifiers } from './interactions/run-modifiers';
import { bindWorkspaceInteractions } from './interactions/interaction-binding';
import {
  appendUniqueBatchInteractionRequirements,
  appendUniqueHubInteractionRequirements,
  appendUniqueOccurrenceInteractionRequirements,
  appendUniqueStartInteractionRequirements,
  appendUniqueTopologyRemovalInteractionRequirements,
  type WorkspaceBatchInteractionRequirement,
  type WorkspaceHubInteractionRequirement,
  type WorkspaceOccurrenceInteractionRequirement,
  type WorkspaceStartInteractionRequirement,
  type WorkspaceTopologyRemovalInteractionRequirement,
} from './interactions/interaction-requirements';
import {
  type StructuredWorkspaceContextualServices,
  type WorkspaceRoomPickerControl,
  type WorkspaceStatus,
} from './contract';
import type { WorkspaceRewardControl } from './contracts/rewards';
import type { OccurrenceIdFactory } from '@planner/workspace/occurrenceIds';
import { projectHexTreeDomain } from './interactions/trait-offers/hex';
import type { WorkspaceInspectorDestination } from './contracts/navigation';
import type { WorkspaceRunStateLauncher } from './contracts/run-state';
import type {
  StructuredWorkspaceProjection,
  StructuredWorkspaceProjectionService,
  WorkspaceBiome,
  WorkspaceLoadable,
  WorkspaceStagedEdit,
} from './contracts/structure';

function appendEncounterTraitControls(
  controls: Map<string, WorkspaceTraitOfferControl>,
  rooms: readonly {
    readonly encounterPhases: readonly {
      readonly traitOffer?: WorkspaceTraitOfferControl;
      readonly gorgonAthena?: WorkspaceTraitOfferControl;
    }[];
  }[],
): void {
  for (const room of rooms) {
    for (const phase of room.encounterPhases) {
      const traitControl = phase.traitOffer;
      for (const control of [traitControl, phase.gorgonAthena]) {
        if (control === undefined) continue;
        const key = semanticAddressKey(control.address);
        if (controls.has(key)) continue;
        controls.set(key, control);
      }
    }
  }
}

function projectBiome(
  catalog: Catalog,
  source: WorkspaceBiomeSource,
  keepsakeEquipResultSupported: (
    address: import('@run-planner/engine/authored-project').KeepsakeEquipResultAddress,
  ) => boolean,
  judgmentArcanaCapability: (
    address: import('@run-planner/engine/authored-project').JudgmentArcanaAddress,
  ) =>
    { readonly inactiveArcanaKeys: readonly string[]; readonly requiredCount: number } | undefined,
  figurineArcanaCapability: (
    address: import('@run-planner/engine/authored-project').FigurineArcanaAddress,
  ) =>
    | {
        readonly inactiveArcanaKeys: readonly string[];
        readonly requiredCount: number;
        readonly rarity: import('@run-planner/engine/catalog-schema').TraitRarity;
      }
    | undefined,
  fountainRarityAssessment: import('./assembly/occurrence-action-row-projection').WorkspaceOccurrenceActionsInput['fountainRarityAssessment'] = undefined,
): {
  readonly batchInteractionRequirements: ReadonlyMap<string, WorkspaceBatchInteractionRequirement>;
  readonly biome: WorkspaceBiome;
  readonly focusDestinations: ReadonlyMap<string, WorkspaceInspectorDestination>;
  readonly hubInteractionRequirements: ReadonlyMap<string, WorkspaceHubInteractionRequirement>;
  readonly occurrenceInteractionRequirements: ReadonlyMap<
    string,
    WorkspaceOccurrenceInteractionRequirement
  >;
  readonly roomControls: ReadonlyMap<string, WorkspaceRoomPickerControl>;
  readonly rewardControls: ReadonlyMap<string, WorkspaceRewardControl>;
  readonly runStateLaunchers: ReadonlyMap<string, WorkspaceRunStateLauncher>;
  readonly startInteractionRequirements: ReadonlyMap<string, WorkspaceStartInteractionRequirement>;
  readonly topologyRemovalInteractionRequirements: ReadonlyMap<
    string,
    WorkspaceTopologyRemovalInteractionRequirement
  >;
} {
  const semantic = assembleWorkspaceBiomeSemantics(
    catalog,
    source,
    keepsakeEquipResultSupported,
    judgmentArcanaCapability,
    figurineArcanaCapability,
    fountainRarityAssessment,
  );
  const presentation = presentWorkspaceBiome(catalog, semantic);
  const runStateLaunchers = new Map(semantic.runStateLaunchers);
  for (const node of presentation.biome.nodes) {
    if ('runState' in node && node.runState !== undefined) {
      runStateLaunchers.set(semanticAddressKey(node.runState.owner), node.runState);
    }
  }
  return Object.freeze({
    batchInteractionRequirements: semantic.batchInteractionRequirements,
    biome: presentation.biome,
    focusDestinations: presentation.focusDestinations,
    hubInteractionRequirements: semantic.hubInteractionRequirements,
    occurrenceInteractionRequirements: semantic.occurrenceInteractionRequirements,
    roomControls: semantic.roomControls,
    rewardControls: semantic.rewardControls,
    runStateLaunchers,
    startInteractionRequirements: semantic.startInteractionRequirements,
    topologyRemovalInteractionRequirements: semantic.topologyRemovalInteractionRequirements,
  });
}

function routeStatus(route: { readonly status: ProjectEvaluation['status'] }): WorkspaceStatus {
  return route.status;
}

export interface StructuredWorkspaceProjectionOptions {
  /** A development build also authors `internal` run modifiers. */
  readonly devBuild?: boolean;
  /** Evaluates a staged edit's plan, as publishing an edit does. */
  readonly evaluate?: (
    project: import('@run-planner/engine/authored-project').ProjectDocument,
  ) => ProjectEvaluationAssembly;
}

export function createStructuredWorkspaceProjection(
  catalog: Catalog,
  services: StructuredWorkspaceContextualServices,
  allocateOccurrenceId: OccurrenceIdFactory,
  options: StructuredWorkspaceProjectionOptions = {},
): StructuredWorkspaceProjectionService {
  const devBuild = options.devBuild ?? false;
  const cache = new WeakMap<ProjectEvaluationAssembly, StructuredWorkspaceProjection>();
  const evaluate =
    options.evaluate ??
    ((project: import('@run-planner/engine/authored-project').ProjectDocument) =>
      simulateProjectAssembly(catalog, project));
  const stages = new WeakMap<
    ProjectEvaluationAssembly,
    WeakMap<readonly ProjectCommand[], WorkspaceLoadable<WorkspaceStagedEdit | undefined>>
  >();
  /**
   * An edit settled and projected without being published: the picker it opens reads its
   * options there, and the edit is taken by dispatching its commands with the picker's own.
   */
  const stage = (
    published: ProjectEvaluationAssembly,
    commands: readonly ProjectCommand[],
  ): WorkspaceLoadable<WorkspaceStagedEdit | undefined> => {
    let byCommands = stages.get(published);
    if (byCommands === undefined) {
      byCommands = new WeakMap();
      stages.set(published, byCommands);
    }
    const existing = byCommands.get(commands);
    if (existing !== undefined) return existing;
    const loadable = Object.freeze({
      load: (): WorkspaceStagedEdit | undefined => {
        const settled = settleProjectEdits({ catalog, before: published, commands, evaluate });
        if (settled.kind !== 'settled') return undefined;
        const workspace = service.project(settled.assembly);
        const added = findingsAddedSince(
          published.evaluation.issue?.reasons ?? Object.freeze([]),
          settled.assembly.evaluation.issue?.reasons ?? Object.freeze([]),
        );
        return Object.freeze({
          commands,
          workspace,
          added,
          traitDialogFindings: (trait: TraitOfferAddress) => indexTraitDialogFindings(added, trait),
        });
      },
    });
    byCommands.set(commands, loadable);
    return loadable;
  };
  const service: StructuredWorkspaceProjectionService = Object.freeze({
    project(assembly: ProjectEvaluationAssembly): StructuredWorkspaceProjection {
      assertProjectEvaluationAssembly(assembly);
      const { evaluation, project } = assembly;
      const existing = cache.get(assembly);
      if (existing !== undefined) return existing;
      const focusByOwner = new Map<string, WorkspaceInspectorDestination>();
      const runStateLaunchers = new Map<string, WorkspaceRunStateLauncher>();
      const occurrenceInteractionRequirements = new Map<
        string,
        WorkspaceOccurrenceInteractionRequirement
      >();
      const batchInteractionRequirements = new Map<string, WorkspaceBatchInteractionRequirement>();
      const hubInteractionRequirements = new Map<string, WorkspaceHubInteractionRequirement>();
      const topologyRemovalInteractionRequirements = new Map<
        string,
        WorkspaceTopologyRemovalInteractionRequirement
      >();
      const startInteractionRequirements = new Map<string, WorkspaceStartInteractionRequirement>();
      const roomControls = new Map<string, WorkspaceRoomPickerControl>();
      const rewardControls = new Map<string, WorkspaceRewardControl>();
      const traitControls = new Map<string, WorkspaceTraitOfferControl>();
      const levelResolutionControls = new Map<string, WorkspaceLevelResolutionControl>();
      const steadyGrowthControls = new Map<
        string,
        import('./contract').WorkspaceSteadyGrowthControl
      >();
      const transcendentEmbryoControls = new Map<
        string,
        import('./contract').WorkspaceTranscendentEmbryoControl
      >();
      const fountainRarityControls = new Map<
        string,
        import('./contract').WorkspaceFountainRarityControl
      >();
      const judgmentArcanaControls = new Map<
        string,
        NonNullable<import('./contract').WorkspaceRoomSummary['judgment']>
      >();
      const figurineArcanaControls = new Map<
        string,
        NonNullable<import('./contract').WorkspaceRoomSummary['figurine']>
      >();
      const keepsakeSelectionControls = new Map<
        string,
        {
          readonly address: import('@run-planner/engine/authored-project').KeepsakeSelectionAddress;
          readonly selectedKeepsakeKey?: string;
        }
      >();
      const keepsakeEquipResultControls = new Map<
        string,
        {
          readonly address: import('@run-planner/engine/authored-project').KeepsakeEquipResultAddress;
          readonly value?: import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults[keyof import('@run-planner/engine/authored-project').AuthoredKeepsakeEquipResults];
        }
      >();
      const candidates = services.candidateSessions.bind(assembly);
      const sources = createWorkspaceProjectSourceIndex(
        catalog,
        project,
        evaluation,
        (phase) => encounterPhaseSequenceStatusForProjectEvaluationAssembly(assembly, phase),
        (phase) => encounterPhaseFigLeafSupportForProjectEvaluationAssembly(assembly, phase),
        (phase) => {
          try {
            return encounterPhaseGorgonSupportForProjectEvaluationAssembly(assembly, phase);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (site) => {
          try {
            return workspaceDerivedAcquisitionEntries(catalog, assembly, site);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return Object.freeze([]);
            }
            throw error;
          }
        },
        (address) => {
          try {
            return traitOfferCandidateForProjectEvaluationAssembly(assembly, address) !== undefined;
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return false;
            }
            throw error;
          }
        },
        (occurrence) => blockedOccurrenceRoomForProjectEvaluationAssembly(assembly, occurrence),
        (occurrence) => {
          try {
            return purgingPoolCandidateForProjectEvaluationAssembly(assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (occurrence) => {
          try {
            return hermesShrineCandidateForProjectEvaluationAssembly(assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (occurrence) => {
          try {
            return stygianWellCandidateForProjectEvaluationAssembly(assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (address) => {
          try {
            return acquisitionConversionCandidateForProjectEvaluationAssembly(assembly, address);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (occurrence) => {
          try {
            return chaosCandidateForProjectEvaluationAssembly(assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (occurrence) => {
          try {
            return zagreusContractCandidateForProjectEvaluationAssembly(assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (offer) => isInventoryOfferActiveForProjectEvaluationAssembly(assembly, offer),
        (offer) => shopOfferAssessmentForProjectEvaluationAssembly(assembly, offer),
        (exit) => phantomExitSettlementForProjectEvaluationAssembly(assembly, exit),
        (surface) => rerollSurfaceForProjectEvaluationAssembly(assembly, surface),
        (hub) => hubStaysForProjectEvaluationAssembly(assembly, hub),
        (spend) => rerollSpendAllowanceForProjectEvaluationAssembly(assembly, spend),
        (spend) => rerollSpendAllowanceForProjectEvaluationAssembly(assembly, spend),
        (occurrence) => {
          try {
            return roomObjectInteractionsForProjectEvaluationAssembly(assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        goldLedgerForProjectEvaluationAssembly(catalog, assembly),
        (room) => planEndAvailability(catalog, assembly, room),
        (owner) => authoringReadinessAt(assembly, owner),
        (occurrence) => {
          try {
            return roomObjectAnchorSlotsForProjectEvaluationAssembly(catalog, assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (occurrence) => roomLayoutAuthoringForProjectEvaluationAssembly(assembly, occurrence),
        (occurrence) => {
          try {
            return spawnedLootForProjectEvaluationAssembly(catalog, assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (occurrence) => {
          try {
            return encounterOutcomesForProjectEvaluationAssembly(catalog, assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (gate) => chaosGatePositionForProjectEvaluationAssembly(catalog, assembly, gate),
        (occurrence) => {
          try {
            return liveRoomForProjectEvaluationAssembly(catalog, assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (occurrence) => roomActionResetsForProjectEvaluationAssembly(catalog, assembly, occurrence),
        (live) => liveRoomMapForProjectEvaluationAssembly(catalog, assembly, live),
        (position) => {
          try {
            return liveVerbsAtPositionForProjectEvaluationAssembly(catalog, assembly, position);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (occurrence) => {
          try {
            return roomActionPhrasesForProjectEvaluationAssembly(catalog, assembly, occurrence);
          } catch (error) {
            if (error instanceof Error && error.name === 'ProjectSimulationContractError') {
              return undefined;
            }
            throw error;
          }
        },
        (hub) => hubActionPhrasesForProjectEvaluationAssembly(catalog, assembly, hub),
        (occurrence, gap, reference) => {
          try {
            return livePurchaseQuoteForProjectEvaluationAssembly(
              catalog,
              assembly,
              occurrence,
              gap,
              reference,
            );
          } catch (error) {
            // Gold is guidance: a quote that cannot be made shows no price.
            if (
              error instanceof GoldLedgerContractError ||
              (error instanceof Error && error.name === 'ProjectSimulationContractError')
            ) {
              return undefined;
            }
            throw error;
          }
        },
      );
      const routeSource = sources.route;
      const authoredRoute =
        project.route.routeKey === routeSource.routeKey ? project.route : undefined;
      if (authoredRoute === undefined)
        throw new Error(`Missing authored route ${routeSource.routeKey}`);
      const routeStartKeepsake = createRouteStartKeepsakeSelectionAddress(routeSource.routeKey);
      const routeStartingReward = createStartingRewardAddress(routeSource.routeKey);
      // A fresh profile's loadout is fixed: no keepsake, equip result or starting-reward control.
      const startingKeepsakeKey = authoredRoute.loadout.startingKeepsakeKey;
      const fixedLoadout = routeInitialProfile(catalog, routeSource.routeKey).kind === 'freshFile';
      if (startingKeepsakeKey !== null)
        keepsakeSelectionControls.set(
          semanticAddressKey(routeStartKeepsake),
          Object.freeze({
            address: routeStartKeepsake,
            selectedKeepsakeKey: startingKeepsakeKey,
          }),
        );
      const routeStartEffect =
        startingKeepsakeKey === null
          ? undefined
          : catalog.keepsakes.byKey[startingKeepsakeKey]?.effect;
      if (
        routeStartEffect?.kind === 'jeweledPom' ||
        routeStartEffect?.kind === 'experimentalHammer' ||
        routeStartEffect?.kind === 'transcendentEmbryo'
      ) {
        const address = createKeepsakeEquipResultAddress(routeStartKeepsake, routeStartEffect.kind);
        keepsakeEquipResultControls.set(
          semanticAddressKey(address),
          Object.freeze({
            address,
            value: authoredRoute.loadout.keepsakeEquipResults?.[routeStartEffect.kind],
          }),
        );
      }
      const biomes = routeSource.biomes.map((biomeSource) => {
        const projected = projectBiome(
          catalog,
          biomeSource,
          (address) => candidates.keepsakeEquipResult(address).options.length > 0,
          (address) => {
            const occurrence = biomeSource.occurrence(address.occurrenceId);
            if (occurrence === undefined) return undefined;
            const candidate = candidates.judgmentArcana(
              address,
              occurrence.encounters.judgmentArcanaKeysByPhase?.[address.phaseKey] ??
                Object.freeze([]),
            );
            return candidate.kind === 'judgmentArcana' ? candidate.result : undefined;
          },
          (address) => {
            const occurrence = biomeSource.occurrence(address.occurrenceId);
            if (occurrence === undefined) return undefined;
            const candidate = candidates.figurineArcana(
              address,
              occurrence.encounters.figurineArcanaKeysByPhase?.[address.phaseKey] ??
                Object.freeze([]),
            );
            return candidate.kind === 'figurineArcana' ? candidate.result : undefined;
          },
          (address, targetTraitKey) => candidates.fountainRarityOutcome(address, targetTraitKey),
        );
        appendUniqueFocusDestinations(focusByOwner, projected.focusDestinations.entries());
        for (const [key, launcher] of projected.runStateLaunchers) {
          if (runStateLaunchers.has(key)) throw new Error(`${key} has duplicate Run State`);
          runStateLaunchers.set(key, launcher);
        }
        if (projected.biome.echoKeepsakeReplay !== undefined) {
          const result = projected.biome.echoKeepsakeReplay.address;
          keepsakeEquipResultControls.set(
            semanticAddressKey(result),
            Object.freeze({
              address: result,
              value: biomeSource.plan.echoKeepsakeReplayResults?.[result.resultKind],
            }),
          );
        }
        appendUniqueOccurrenceInteractionRequirements(
          occurrenceInteractionRequirements,
          projected.occurrenceInteractionRequirements.values(),
        );
        appendUniqueBatchInteractionRequirements(
          batchInteractionRequirements,
          projected.batchInteractionRequirements.values(),
        );
        appendUniqueHubInteractionRequirements(
          hubInteractionRequirements,
          projected.hubInteractionRequirements.values(),
        );
        appendUniqueTopologyRemovalInteractionRequirements(
          topologyRemovalInteractionRequirements,
          projected.topologyRemovalInteractionRequirements.values(),
        );
        appendUniqueStartInteractionRequirements(
          startInteractionRequirements,
          projected.startInteractionRequirements.values(),
        );
        appendUniqueRoomControls(roomControls, projected.roomControls.values());
        appendUniqueRewardControls(rewardControls, projected.rewardControls.values());
        for (const rewardControl of projected.rewardControls.values()) {
          for (const traitControl of rewardControl.traitOffers ?? []) {
            const key = semanticAddressKey(traitControl.address);
            if (traitControls.has(key)) {
              throw new Error(`${key} has multiple projected trait controls`);
            }
            traitControls.set(key, traitControl);
          }
          for (const control of rewardControl.levelResolutions ?? []) {
            const key = semanticAddressKey(control.address);
            if (levelResolutionControls.has(key)) {
              throw new Error(`${key} has multiple projected Pom controls`);
            }
            levelResolutionControls.set(key, control);
          }
        }
        for (const node of projected.biome.nodes) {
          if (node.kind === 'occurrenceWorkbench') {
            if (node.room.judgment !== undefined) {
              judgmentArcanaControls.set(
                semanticAddressKey(node.room.judgment.address),
                node.room.judgment,
              );
            }
            if (node.room.figurine !== undefined) {
              figurineArcanaControls.set(
                semanticAddressKey(node.room.figurine.address),
                node.room.figurine,
              );
            }
            for (const control of node.room.roomActions?.steadyGrowth ?? []) {
              steadyGrowthControls.set(semanticAddressKey(control.address), control);
            }
            for (const control of node.room.roomActions?.transcendentEmbryo ?? []) {
              transcendentEmbryoControls.set(semanticAddressKey(control.address), control);
            }
            for (const row of node.room.roomActions?.rows ?? []) {
              if (row.fountainRarity !== undefined) {
                fountainRarityControls.set(
                  semanticAddressKey(row.fountainRarity.address),
                  row.fountainRarity,
                );
              }
            }
          }
          if (node.kind === 'occurrenceWorkbench' && node.room.keepsakeSelection !== undefined) {
            keepsakeSelectionControls.set(
              semanticAddressKey(node.room.keepsakeSelection.address),
              Object.freeze({
                address: node.room.keepsakeSelection.address,
                ...(node.room.keepsakeSelection.selectedKeepsakeKey === undefined
                  ? {}
                  : { selectedKeepsakeKey: node.room.keepsakeSelection.selectedKeepsakeKey }),
              }),
            );
            const equipResult = node.room.keepsakeSelection.equipResult;
            if (equipResult !== undefined) {
              keepsakeEquipResultControls.set(
                semanticAddressKey(equipResult.address),
                Object.freeze({
                  address: equipResult.address,
                  value: biomeSource.occurrence(node.room.occurrenceId)?.keepsakeRack
                    ?.equipResults?.[equipResult.address.resultKind],
                }),
              );
            }
          }
          if (node.kind === 'occurrenceWorkbench') {
            appendEncounterTraitControls(traitControls, [node.room]);
          } else if (
            node.kind === 'ordinaryBatch' ||
            node.kind === 'takeoverBatch' ||
            node.kind === 'mixedBatch'
          ) {
            appendEncounterTraitControls(
              traitControls,
              node.targets.map((target) => target.room),
            );
          } else if (node.kind === 'hubDecision') {
            if (node.fountain.rarity !== undefined) {
              fountainRarityControls.set(
                semanticAddressKey(node.fountain.rarity.address),
                node.fountain.rarity,
              );
            }
            appendEncounterTraitControls(
              traitControls,
              node.slots.flatMap((slot) => (slot.room === undefined ? [] : [slot.room])),
            );
            appendEncounterTraitControls(
              traitControls,
              node.visits.flatMap((visit) => (visit.room === undefined ? [] : [visit.room])),
            );
          }
        }
        return projected.biome;
      });
      const routeAddress = { kind: 'route' as const, routeKey: routeSource.routeKey };
      const routeMarker = Object.freeze({
        address: routeAddress,
        assessment:
          routeSource.evaluation === undefined ? ('blocked' as const) : ('assessed' as const),
        findingCount: routeSource.evaluation?.issue === undefined ? 0 : 1,
        focusKey: semanticAddressKey(routeAddress),
      });
      const routeDestination = (ownerAddress: SemanticAddress) =>
        Object.freeze<WorkspaceInspectorDestination>({
          focusAddress: routeAddress,
          focusKey: routeMarker.focusKey,
          nodeKey: `route:${routeSource.routeKey}`,
          ownerAddress,
          region: 'routeRail',
          routeKey: routeSource.routeKey,
        });
      const routeStartResults = [
        createKeepsakeEquipResultAddress(routeStartKeepsake, 'jeweledPom'),
        createKeepsakeEquipResultAddress(routeStartKeepsake, 'experimentalHammer'),
        createKeepsakeEquipResultAddress(routeStartKeepsake, 'transcendentEmbryo'),
      ] as const;
      const runStartBinding = catalog.runStartReward.incomingReward;
      if (runStartBinding.kind !== 'countedChoice') {
        throw new Error('Run-start reward must use a counted choice binding.');
      }
      // The route start reward is collected as the first room's incoming reward, so its
      // realized acquisition (Vow of Forfeit) is already projected on that room's control.
      const startBiome = authoredRoute.biomes[0];
      const startRoomReward =
        startBiome?.topology == null
          ? undefined
          : rewardControls.get(
              semanticAddressKey(
                createIncomingRewardAddress(
                  createBiomeAddress(routeSource.routeKey, startBiome.biomeKey),
                  startBiome.topology.startOccurrenceId,
                ),
              ),
            );
      const startingReward = Object.freeze<WorkspaceRewardControl>({
        kind: 'explicitReward' as const,
        ...(startRoomReward?.realizedAcquisition === undefined
          ? {}
          : { realizedAcquisition: startRoomReward.realizedAcquisition }),
        marker: Object.freeze({
          address: routeStartingReward,
          assessment: routeMarker.assessment,
          findingCount:
            routeSource.evaluation?.issue !== undefined &&
            semanticAddressKey(routeSource.evaluation.issue.owner) ===
              semanticAddressKey(routeStartingReward)
              ? 1
              : 0,
          focusKey: semanticAddressKey(routeStartingReward),
        }),
        offer: authoredRoute.loadout.startingReward,
        offerEditVisibility: 'visible' as const,
        owner: Object.freeze({ kind: 'startingReward' as const, address: routeStartingReward }),
        retainedSourceMismatch: false,
        rewardTypes: runStartBinding.allowedRewardTypes,
      });
      if (!fixedLoadout) appendUniqueRewardControls(rewardControls, [startingReward]);
      const activeAspect =
        authoredRoute.loadout.aspectKey === null
          ? undefined
          : catalog.aspects.byKey[authoredRoute.loadout.aspectKey];
      const aspectHex = catalog.hexes.byKey['SpellMoonBeamTrait'];
      const aspectHexTree =
        activeAspect?.startingTrait?.traitKey === 'SpellMoonBeamTrait' && aspectHex !== undefined
          ? (() => {
              const domainFor = (tree: AuthoredHexTreeConfiguration) =>
                projectHexTreeDomain(catalog, 'SpellMoonBeamTrait', tree, routeAddress)!;
              const value =
                authoredRoute.loadout.aspectHexTree ??
                createDefaultAuthoredHexTree(catalog, 'SpellMoonBeamTrait');
              const layout = aspectHex.layouts.byKey[value.layoutKey];
              if (layout === undefined) return undefined;
              const control: WorkspaceAspectHexTreeControl = {
                marker: routeMarker,
                address: createHexTreeAddress(routeAddress),
                layoutLabel: layout.label,
                value,
                load: () => domainFor(value),
                forDraft: (tree) => Object.freeze({ load: () => domainFor(tree) }),
                intentFor: (value) =>
                  Object.freeze({
                    command: Object.freeze({
                      kind: 'ReplaceAspectHexTree' as const,
                      route: routeAddress,
                      value,
                    }),
                  }),
              };
              return Object.freeze(control);
            })()
          : undefined;
      // Navigation shows the Loadout; the tree's launcher carries the mark.
      const aspectHexDestinations =
        aspectHexTree === undefined
          ? []
          : [
              [
                semanticAddressKey(aspectHexTree.address),
                Object.freeze<WorkspaceInspectorDestination>({
                  ...routeDestination(routeAddress),
                  markAddress: aspectHexTree.address,
                  ownerAddress: aspectHexTree.address,
                }),
              ] as const,
            ];
      appendUniqueFocusDestinations(focusByOwner, [
        // The route owns its plan end, whose control is on the Route panel.
        [
          routeMarker.focusKey,
          Object.freeze<WorkspaceInspectorDestination>({
            ...routeDestination(routeAddress),
            presentationPanel: 'route' as const,
          }),
        ],
        [
          semanticAddressKey(routeStartingReward),
          Object.freeze<WorkspaceInspectorDestination>({
            ...routeDestination(routeStartingReward),
            focusAddress: routeStartingReward,
            focusKey: semanticAddressKey(routeStartingReward),
            presentationPanel: 'loadout' as const,
          }),
        ],
        [semanticAddressKey(routeStartKeepsake), routeDestination(routeStartKeepsake)],
        ...aspectHexDestinations,
        ...routeStartResults.flatMap((routeStartResult) =>
          keepsakeEquipResultControls.has(semanticAddressKey(routeStartResult))
            ? ([
                [
                  semanticAddressKey(routeStartResult),
                  Object.freeze<WorkspaceInspectorDestination>({
                    ...routeDestination(routeAddress),
                    // Navigation shows the Loadout; its own result picker carries the mark.
                    markAddress: routeStartResult,
                    ownerAddress: routeStartResult,
                  }),
                ],
              ] as const)
            : [],
        ),
      ]);
      const routePlanEnd = projectRoutePlanEnd(
        catalog,
        authoredRoute,
        routeSource.evaluation,
        routeSource.roomLocation,
      );
      const route = Object.freeze({
        runModifiers: bindRunModifiers(catalog, project, evaluation, devBuild),
        ...(() => {
          const previousRuns = bindPreviousRuns(catalog, project);
          return previousRuns === undefined ? {} : { previousRuns };
        })(),
        ...(fixedLoadout ? {} : { startingReward }),
        startingArcana: Object.freeze(
          createArcanaFearState(catalog, project.route.loadout).arcana.active.map(
            ({ key, rarity }) => Object.freeze({ key, rarity }),
          ),
        ),
        ...(aspectHexTree === undefined ? {} : { aspectHexTree }),
        loadoutEditDomain: routeLoadoutEditDomain(catalog, project.route.loadout),
        biomes: Object.freeze(biomes),
        label: catalog.routes.byKey[routeSource.routeKey]?.label ?? routeSource.routeKey,
        marker: routeMarker,
        ...(routePlanEnd === undefined ? {} : { planEnd: routePlanEnd }),
        rail: Object.freeze(
          biomes.map((biome) =>
            Object.freeze({
              biomeKey: biome.biomeKey,
              label: biome.label,
              marker: biome.marker,
              ...(biome.planEnd === undefined ? {} : { planEnd: biome.planEnd }),
              source: biome.source,
              status: biome.status,
            }),
          ),
        ),
        resources: Object.freeze(
          (['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const).map((family) => {
            const placement = routeSource.resourceAuthoring.placements[family];
            const placementAddress =
              placement === null
                ? undefined
                : createOccurrenceAddress(
                    createBiomeAddress(routeSource.routeKey, placement.biomeKey),
                    placement.occurrenceId,
                  );
            const placementRoom =
              placementAddress === undefined
                ? undefined
                : routeSource.roomLocation(placementAddress)?.gameName;
            const element = (
              placementRoom === undefined
                ? catalog.rooms.values.find((room) =>
                    room.resourcePointSupport?.families.includes(family),
                  )
                : requireWorkspaceRoom(catalog, placementRoom)
            )?.resourcePointSupport?.rules[family]?.element;
            const presentedPlacement =
              placement === null || placementAddress === undefined
                ? undefined
                : Object.freeze({
                    ...placement,
                    ...(routeSource.biomes
                      .find((source) => source.biome.biomeKey === placement.biomeKey)
                      ?.planEndRelation(placement.occurrenceId) === 'pastEnd'
                      ? { pastPlanEnd: true as const }
                      : routeSource.resourceAuthoring.offRouteFamilies.includes(family)
                        ? { offRoute: true as const }
                        : {}),
                    ...roomPlace(catalog, placementAddress, routeSource.roomLocation),
                  });
            return Object.freeze({
              family,
              ...(element === undefined ? {} : { element }),
              ...(presentedPlacement === undefined ? {} : { placement: presentedPlacement }),
            });
          }),
        ),
        routeKey: routeSource.routeKey,
        status:
          routeSource.evaluation === undefined ? 'blocked' : routeStatus(routeSource.evaluation),
      });
      const interactions = bindWorkspaceInteractions({
        allocateOccurrenceId,
        assembly,
        batchInteractionRequirements,
        catalog,
        hubInteractionRequirements,
        occurrenceInteractionRequirements,
        rewardControls,
        traitControls,
        levelResolutionControls,
        steadyGrowthControls,
        transcendentEmbryoControls,
        fountainRarityControls,
        judgmentArcanaControls,
        figurineArcanaControls,
        keepsakeSelectionControls,
        keepsakeEquipResultControls,
        roomControls,
        services,
        startInteractionRequirements,
        topologyRemovalInteractionRequirements,
      });
      registerWorkspaceFindingDestinations(evaluation.findings, focusByOwner, route);
      const projectAddress = { kind: 'project' as const };
      const walkStop = walkStopOf(catalog, evaluation.route.issue, focusByOwner, route);
      const roomOf = roomsByOwner(route);
      const result = Object.freeze({
        ...(walkStop === undefined ? {} : { walkStop }),
        roomOf,
        roomActionLabel: (owner: SemanticAddress, actionKey: string) =>
          roomOf(owner)?.roomActions?.rows.find((row) => row.key === actionKey)?.label,
        roomEventPointName: (owner: SemanticAddress, point: RoomEventPoint) =>
          roomOf(owner)?.roomActions?.pointName(point),
        authoringReadiness: (owner: SemanticAddress) => authoringReadinessAt(assembly, owner),
        focusByOwner,
        findingsByRepairTarget: indexFindingsByRepairTarget(
          evaluation.issue?.reasons ?? Object.freeze([]),
          focusByOwner,
        ),
        traitDialogFindings: (trait: TraitOfferAddress) =>
          indexTraitDialogFindings(evaluation.issue?.reasons ?? Object.freeze([]), trait),
        interactions,
        marker: Object.freeze({
          address: projectAddress,
          assessment: 'assessed' as const,
          findingCount: evaluation.issue === undefined ? 0 : 1,
          focusKey: semanticAddressKey(projectAddress),
        }),
        runStateLaunchers,
        route,
        stage: (commands: readonly ProjectCommand[]) => stage(assembly, commands),
        status: evaluation.status,
      });
      cache.set(assembly, result);
      return result;
    },
  });
  return service;
}

/** Each projected room, read by the room holding an owner. */
function roomsByOwner(
  route: import('./contracts/structure').WorkspaceRoute,
): (owner: SemanticAddress) => import('./contract').WorkspaceRoomSummary | undefined {
  const rooms = new Map<string, import('./contract').WorkspaceRoomSummary>();
  for (const biome of route.biomes)
    for (const node of [...biome.nodes, ...biome.completionOutline])
      if (node.kind === 'occurrenceWorkbench')
        rooms.set(`${biome.biomeKey}\u0000${node.room.occurrenceId}`, node.room);
  return (owner) =>
    'biomeKey' in owner && 'occurrenceId' in owner
      ? rooms.get(`${owner.biomeKey}\u0000${owner.occurrenceId}`)
      : undefined;
}
