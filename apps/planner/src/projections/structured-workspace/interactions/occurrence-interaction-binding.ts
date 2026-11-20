import {
  createBiomeAddress,
  createNemesisRandomEventAddress,
  createOccurrenceAddress,
  createRoomActionAddress,
  NEMESIS_BET_OUTCOMES,
  NEMESIS_RANDOM_EVENT_FAMILIES,
  roomActionKey,
  semanticAddressKey,
  type AuthoredNemesisBetOutcome,
  type AuthoredNemesisRandomEventKind,
  type AuthoredNemesisRandomEventOutcome,
  type OccurrenceId,
  type SideRoomGeneration,
} from '@run-planner/engine/authored-project';
import {
  HERMES_SHRINE_SHOP_PROFILE_KEY,
  STYGIAN_WELL_SHOP_PROFILE_KEY,
  type Catalog,
} from '@run-planner/engine/catalog-schema';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import {
  generatedEncounterSupportForProjectEvaluationAssembly,
  infiniteRosterSupportForProjectEvaluationAssembly,
  nemesisRandomEventCandidateSupportForProjectEvaluationAssembly,
  planEndAvailability,
  type NemesisRandomEventCandidateSupport,
  type NemesisRandomEventFamilyRefusal,
  type PlanEndAvailability,
  type ProjectEvaluationAssembly,
  unlockExitEncounterSupportForProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import type { CandidateProjectionSession } from '@planner/projections/candidates/candidateProjection';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import {
  encounterNpcKey,
  projectEncounterPicker,
} from '@planner/projections/encounterPickerProjection';
import {
  projectRewardWheelOfferCountPicker,
  projectRewardWheelStorePicker,
  projectShipCombatPhaseCountPicker,
} from '@planner/projections/choicePickerProjection';
import type { OccurrenceIdFactory } from '@planner/workspace/occurrenceIds';

import {
  StructuredWorkspaceProjectionContractError,
  type StructuredWorkspaceContextualServices,
} from '../contract';
import type {
  WorkspaceCandidateInteraction,
  WorkspaceNativeCandidateInteraction,
  WorkspacePickerCandidateInteraction,
} from '../contract';
import type {
  WorkspaceEncounterInteraction,
  WorkspaceEncounterCustomizationInteraction,
  WorkspaceNemesisEventDomain,
  WorkspaceFigLeafInteraction,
  WorkspaceLocalVisitGenerationInteraction,
  WorkspaceLocalVisitOrderInteraction,
  WorkspaceFieldsSpatialPointInteraction,
} from '../contracts/locals';
import type { WorkspaceRoomActionInteraction } from '../contracts/timeline';
import type { WorkspacePhantomExitInteraction } from '../contracts/structure';
import { planEndCommand } from '../assembly/plan-end-assembly';
import { bindPhantomExitInteraction } from './phantom-exit-interactions';
import { bindEncounterCustomizationInteraction } from './encounter-customization-binding';
import { bindChallengeSwitchInteraction } from './challenge-switch-binding';
import type {
  WorkspacePurgingPoolSlotInteraction,
  WorkspaceHermesShrineOfferInteraction,
  WorkspaceStygianWellOfferInteraction,
  WorkspaceStygianWellTwistResultInteraction,
} from '../contracts/commerce';
import type {
  WorkspaceChaosSpawnInteraction,
  WorkspaceZagreusSpawnInteraction,
  WorkspaceResourcePlacementInteraction,
} from '../contracts/features';
import type { WorkspaceOccurrenceInteractionRequirement } from './interaction-requirements';
import { candidateInteraction } from './interaction-binding-primitives';
import {
  nemesisFreeItemOfferCondition,
  offerConditionProp,
  selectedCondition,
  shopOptionOfferCondition,
} from './unmodeled-offer-conditions';
import {
  createMemoizedStableIdentityPickerLoad,
  projectStableIdentityPicker,
} from './room-feature-picker-model';

export interface WorkspaceOccurrenceLocalInteractionCatalog {
  readonly fieldsSpatialPoints: ReadonlyMap<string, WorkspaceFieldsSpatialPointInteraction>;
  readonly encounterPhases: ReadonlyMap<string, WorkspaceEncounterInteraction>;
  readonly encounterCustomizations: ReadonlyMap<string, WorkspaceEncounterCustomizationInteraction>;
  readonly nemesisEvents: ReadonlyMap<
    string,
    import('../contract').WorkspaceNemesisEventInteraction
  >;
  readonly figLeafSkips: ReadonlyMap<string, WorkspaceFigLeafInteraction>;
  readonly aetosAppearances: ReadonlyMap<
    string,
    import('../contracts/locals').WorkspaceAetosInteraction
  >;
  readonly nemesisBets: ReadonlyMap<
    string,
    import('../contracts/locals').WorkspaceNemesisBetInteraction
  >;
  readonly gorgonConditions: ReadonlyMap<
    string,
    import('../contract').WorkspaceGorgonConditionInteraction
  >;
  readonly rewardWheelOfferCounts: ReadonlyMap<string, WorkspacePickerCandidateInteraction<number>>;
  readonly rewardWheelPicks: ReadonlyMap<string, WorkspaceNativeCandidateInteraction<number>>;
  readonly rewardWheelStores: ReadonlyMap<string, WorkspacePickerCandidateInteraction<string>>;
  readonly shipCombatPhaseCounts: ReadonlyMap<string, WorkspacePickerCandidateInteraction<2 | 3>>;
  readonly roomActions: ReadonlyMap<string, WorkspaceRoomActionInteraction>;
  readonly phantomExits: ReadonlyMap<string, WorkspacePhantomExitInteraction>;
  readonly purgingPoolSlots: ReadonlyMap<string, WorkspacePurgingPoolSlotInteraction>;
  readonly erisObservations: ReadonlyMap<
    string,
    import('../contract').WorkspaceErisObservationInteraction
  >;
  readonly challengeSwitches: ReadonlyMap<
    string,
    import('../contracts/features').WorkspaceChallengeSwitchInteraction
  >;
  readonly unlockExitEncounters: ReadonlyMap<
    string,
    import('../contracts/locals').WorkspaceEncounterCustomizationInteraction
  >;
  readonly hermesShrineOffers: ReadonlyMap<string, WorkspaceHermesShrineOfferInteraction>;
  readonly stygianWellOffers: ReadonlyMap<string, WorkspaceStygianWellOfferInteraction>;
  readonly stygianWellTwistResults: ReadonlyMap<string, WorkspaceStygianWellTwistResultInteraction>;
  readonly localVisitOrders: ReadonlyMap<string, WorkspaceLocalVisitOrderInteraction>;
  readonly localVisitGenerations: ReadonlyMap<string, WorkspaceLocalVisitGenerationInteraction>;
  readonly zagreusSpawns: ReadonlyMap<string, WorkspaceZagreusSpawnInteraction>;
  readonly chaosSpawns: ReadonlyMap<string, WorkspaceChaosSpawnInteraction>;
  readonly resourcePlacements: ReadonlyMap<string, WorkspaceResourcePlacementInteraction>;
}

function nemesisValues(
  support: NemesisRandomEventCandidateSupport,
  select: (
    assessment: NonNullable<NemesisRandomEventCandidateSupport['assessment']>,
  ) => readonly string[],
): readonly string[] {
  return support.assessment === undefined ? Object.freeze([]) : select(support.assessment);
}

const nemesisBetLabels: Readonly<Record<AuthoredNemesisBetOutcome, string>> = Object.freeze({
  win: 'Win',
  tie: 'Tie',
  loss: 'Loss',
});

const nemesisBetChoices = Object.freeze(
  NEMESIS_BET_OUTCOMES.map((value) => Object.freeze({ label: nemesisBetLabels[value], value })),
);

const nemesisResponseLabels = Object.freeze({ accept: 'Accepted', decline: 'Declined' });
const nemesisContestLabels = Object.freeze({ success: 'Succeeded', failure: 'Failed' });

/** A trade ends as Nemesis's offer is answered; the contest, as its timer runs out. */
function nemesisEventOutcome(
  event: import('@run-planner/engine/authored-project').NemesisRandomEventAddress,
  value: Exclude<AuthoredNemesisRandomEventOutcome, { readonly kind: 'freeItem' }>,
  reward: ResolvedRewardOffer | null,
): import('../contracts/locals').WorkspaceNemesisEventOutcome {
  const intent = (next: AuthoredNemesisRandomEventOutcome) =>
    Object.freeze({
      command: Object.freeze({
        kind: 'ReplaceNemesisRandomEventInteraction' as const,
        event,
        value: Object.freeze({ ...next, reward }),
      }),
    });
  if (value.kind === 'damageContest')
    return Object.freeze({
      selected: value.result,
      choices: Object.freeze(
        (['success', 'failure'] as const).map((result) =>
          Object.freeze({ value: result, label: nemesisContestLabels[result] }),
        ),
      ),
      intentFor: (result: string) =>
        intent({ ...value, result: result === 'failure' ? 'failure' : 'success' }),
    });
  // Her answer follows what she trades: until that is chosen, the stored default is not hers.
  const unanswered = value.kind === 'traitTrade' ? value.traitKey === null : reward === null;
  return Object.freeze({
    selected: value.response,
    ...(unanswered ? { unanswered: true as const } : {}),
    choices: Object.freeze(
      (['accept', 'decline'] as const).map((response) =>
        Object.freeze({ value: response, label: nemesisResponseLabels[response] }),
      ),
    ),
    intentFor: (response: string) =>
      intent({ ...value, response: response === 'decline' ? 'decline' : 'accept' }),
  });
}

export function nemesisFamilyLabel(family: AuthoredNemesisRandomEventKind): string {
  switch (family) {
    case 'freeItem':
      return 'Free item';
    case 'goldTrade':
      return 'Gold trade';
    case 'damageTrade':
      return 'Damage trade';
    case 'traitTrade':
      return 'Boon trade';
    case 'damageContest':
      return 'Damage contest';
  }
}

function projectNemesisEventDomain(
  catalog: import('@run-planner/engine/catalog-schema').Catalog,
  support: NemesisRandomEventCandidateSupport | undefined,
  value: AuthoredNemesisRandomEventOutcome,
  reward: ResolvedRewardOffer | null,
): WorkspaceNemesisEventDomain | undefined {
  if (support === undefined) return undefined;
  const rewardPicker = (rewardTypes: readonly string[]) =>
    projectStableIdentityPicker({
      assessment: 'assessed',
      choices: rewardTypes.map((rewardType) => ({
        label: catalog.rewards.rewardTypes.byKey[rewardType]?.label ?? 'Unknown reward',
        value: rewardType,
      })),
      selected: reward?.rewardType,
      selectedLabel:
        reward === null
          ? undefined
          : (catalog.rewards.rewardTypes.byKey[reward.rewardType]?.label ?? 'Unknown reward'),
    });
  switch (value.kind) {
    case 'freeItem':
      return Object.freeze({
        rewardPicker: rewardPicker(nemesisValues(support, (branch) => branch.freeItemRewardTypes)),
      });
    case 'goldTrade':
      return Object.freeze({
        rewardPicker: rewardPicker(nemesisValues(support, (branch) => branch.goldTradeRewardTypes)),
      });
    case 'damageTrade':
      return Object.freeze({
        rewardPicker: rewardPicker(
          nemesisValues(support, (branch) => branch.damageTradeRewardTypes),
        ),
      });
    case 'traitTrade':
      return Object.freeze({
        traitPicker: projectStableIdentityPicker({
          assessment: 'assessed',
          choices: nemesisValues(support, (branch) => branch.traitTradeTraitKeys).map(
            (traitKey) => ({
              label: catalog.traits.byKey[traitKey]?.label ?? 'Unknown boon',
              value: traitKey,
            }),
          ),
          selected: value.traitKey ?? undefined,
          selectedLabel:
            value.traitKey === null
              ? undefined
              : (catalog.traits.byKey[value.traitKey]?.label ?? 'Unknown boon'),
        }),
      });
    case 'damageContest':
      return Object.freeze({
        rewardPicker: rewardPicker(
          nemesisValues(support, (branch) => branch.damageContestSuccessRewardTypes),
        ),
      });
  }
}

/** The engine's support for this Nemesis event; a non-exact assembly reaches nothing. */
function nemesisEventSupport(
  assembly: ProjectEvaluationAssembly,
  event: import('@run-planner/engine/authored-project').NemesisRandomEventAddress,
): NemesisRandomEventCandidateSupport | undefined {
  try {
    return nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(assembly, event);
  } catch (error) {
    if (error instanceof Error && error.name === 'ProjectSimulationContractError') return undefined;
    throw error;
  }
}

/** Why the engine refuses one Nemesis event type where she spawns. */
export function nemesisFamilyRefusalLabel(
  catalog: Catalog,
  refusal: NemesisRandomEventFamilyRefusal,
): string {
  switch (refusal.kind) {
    case 'heldTrait':
      return `Not while holding ${catalog.traits.byKey[refusal.traitKey]?.label ?? 'that boon'}`;
    case 'noSellableGodTrait':
      return 'Needs a god boon to trade';
  }
}

export function bindOccurrenceLocalInteractions(
  catalog: Catalog,
  allocateOccurrenceId: OccurrenceIdFactory,
  assembly: ProjectEvaluationAssembly,
  candidates: CandidateProjectionSession,
  contextualPicker: StructuredWorkspaceContextualServices['contextualPicker'],
  requirements: Iterable<WorkspaceOccurrenceInteractionRequirement>,
): WorkspaceOccurrenceLocalInteractionCatalog {
  const fieldsSpatialPoints = new Map<string, WorkspaceFieldsSpatialPointInteraction>();
  const encounterPhases = new Map<string, WorkspaceEncounterInteraction>();
  const encounterCustomizations = new Map<string, WorkspaceEncounterCustomizationInteraction>();
  const nemesisEvents = new Map<string, import('../contract').WorkspaceNemesisEventInteraction>();
  const figLeafSkips = new Map<string, WorkspaceFigLeafInteraction>();
  const aetosAppearances = new Map<
    string,
    import('../contracts/locals').WorkspaceAetosInteraction
  >();
  const nemesisBets = new Map<
    string,
    import('../contracts/locals').WorkspaceNemesisBetInteraction
  >();
  const gorgonConditions = new Map<
    string,
    import('../contract').WorkspaceGorgonConditionInteraction
  >();
  const rewardWheelOfferCounts = new Map<string, WorkspacePickerCandidateInteraction<number>>();
  const rewardWheelPicks = new Map<string, WorkspaceNativeCandidateInteraction<number>>();
  const rewardWheelStores = new Map<string, WorkspacePickerCandidateInteraction<string>>();
  const shipCombatPhaseCounts = new Map<string, WorkspacePickerCandidateInteraction<2 | 3>>();
  const roomActions = new Map<string, WorkspaceRoomActionInteraction>();
  const phantomExits = new Map<string, WorkspacePhantomExitInteraction>();
  const erisObservations = new Map<
    string,
    import('../contract').WorkspaceErisObservationInteraction
  >();
  const challengeSwitches = new Map<
    string,
    import('../contracts/features').WorkspaceChallengeSwitchInteraction
  >();
  const unlockExitEncounters = new Map<
    string,
    import('../contracts/locals').WorkspaceEncounterCustomizationInteraction
  >();
  const purgingPoolSlots = new Map<string, WorkspacePurgingPoolSlotInteraction>();
  const hermesShrineOffers = new Map<string, WorkspaceHermesShrineOfferInteraction>();
  // The Shrine stocks the Surface Shop's items; the Well, the Room Shop's.
  const shrineCondition = (rewardType: string) =>
    offerConditionProp(
      shopOptionOfferCondition(catalog, HERMES_SHRINE_SHOP_PROFILE_KEY, { rewardType }),
    );
  const wellCondition = (optionKey: string) =>
    offerConditionProp(
      shopOptionOfferCondition(catalog, STYGIAN_WELL_SHOP_PROFILE_KEY, { optionKey }),
    );
  const stygianWellOffers = new Map<string, WorkspaceStygianWellOfferInteraction>();
  const stygianWellTwistResults = new Map<string, WorkspaceStygianWellTwistResultInteraction>();
  const localVisitOrders = new Map<string, WorkspaceLocalVisitOrderInteraction>();
  const localVisitGenerations = new Map<string, WorkspaceLocalVisitGenerationInteraction>();
  const zagreusSpawns = new Map<string, WorkspaceZagreusSpawnInteraction>();
  const chaosSpawns = new Map<string, WorkspaceChaosSpawnInteraction>();
  const resourcePlacements = new Map<string, WorkspaceResourcePlacementInteraction>();
  const set = <T>(
    target: Map<string, WorkspaceCandidateInteraction<T>>,
    key: string,
    value: WorkspaceCandidateInteraction<T>,
    label: string,
  ): void => {
    if (target.has(key)) {
      throw new StructuredWorkspaceProjectionContractError(
        `${key} has multiple bound ${label} interactions`,
      );
    }
    target.set(key, value);
  };
  for (const requirement of requirements) {
    switch (requirement.kind) {
      case 'fieldsSpatialPoints': {
        for (const control of requirement.controls) {
          if (fieldsSpatialPoints.has(control.interactionKey)) {
            throw new StructuredWorkspaceProjectionContractError(
              `${control.interactionKey} has multiple bound Fields spatial interactions`,
            );
          }
          let options:
            | readonly import('@planner/projections/candidates/candidateProjection').CandidateOptionProjection<number>[]
            | undefined;
          const spatial = control.address;
          fieldsSpatialPoints.set(
            control.interactionKey,
            Object.freeze({
              choices: control.pointChoices,
              contextReached: candidates.contextReached({
                kind: 'fieldsSpatialPoint',
                spatial,
              }),
              intentFor: (pointId: number) =>
                Object.freeze({
                  command: Object.freeze({
                    kind: 'ReplaceFieldsSpatialPoint' as const,
                    spatial,
                    pointId,
                  }),
                }),
              key: control.interactionKey,
              load: () =>
                (options ??= control.pointChoices.map((choice) =>
                  candidates.fieldsSpatialPoint(spatial, choice.value),
                )),
              owner: spatial,
              selected: control.pointId,
            }),
          );
        }
        break;
      }
      case 'resourcePlacements': {
        for (const resource of requirement.resources) {
          const { interactionKey: key } = resource;
          if (resourcePlacements.has(key)) {
            throw new StructuredWorkspaceProjectionContractError(
              `${key} has multiple bound resource-placement interactions`,
            );
          }
          resourcePlacements.set(
            key,
            Object.freeze({
              intent: Object.freeze({
                command: Object.freeze({
                  kind: 'ReplaceResourcePlacement' as const,
                  route: Object.freeze({
                    kind: 'route' as const,
                    routeKey: requirement.owner.routeKey,
                  }),
                  family: resource.family,
                  value:
                    resource.action === 'remove'
                      ? null
                      : Object.freeze({
                          biomeKey: requirement.owner.biomeKey,
                          occurrenceId: requirement.owner.occurrenceId,
                        }),
                }),
              }),
              key,
              owner: requirement.owner,
            }),
          );
        }
        break;
      }
      case 'chaosSpawn': {
        const key = semanticAddressKey(requirement.owner);
        if (chaosSpawns.has(key)) {
          throw new StructuredWorkspaceProjectionContractError(
            `${key} has multiple bound Chaos spawn interactions`,
          );
        }
        chaosSpawns.set(
          key,
          Object.freeze({
            key,
            owner: requirement.owner,
            spawnIntent: () =>
              Object.freeze({
                command: Object.freeze({
                  kind: 'AddChaos' as const,
                  additional: requirement.owner,
                  occurrenceId: allocateOccurrenceId(),
                }),
              }),
          }),
        );
        break;
      }
      case 'zagreusSpawn': {
        const key = semanticAddressKey(requirement.owner);
        if (zagreusSpawns.has(key)) {
          throw new StructuredWorkspaceProjectionContractError(
            `${key} has multiple bound Zagreus spawn interactions`,
          );
        }
        zagreusSpawns.set(
          key,
          Object.freeze({
            key,
            owner: requirement.owner,
            spawnIntent: () =>
              Object.freeze({
                command: Object.freeze({
                  kind: 'AddZagreusContract' as const,
                  additional: requirement.owner,
                  occurrenceId: allocateOccurrenceId(),
                }),
              }),
          }),
        );
        break;
      }
      case 'encounterPhases': {
        for (const phase of requirement.phases) {
          const key = semanticAddressKey(phase.owner);
          const encounterKeys = Object.freeze(phase.candidateChoices.map((choice) => choice.value));
          const nemesisChoice = phase.candidateChoices.find(
            (choice) => choice.nativeEncounterDefinitionKey === 'NemesisRandomEvent',
          );
          const nemesisSelection =
            nemesisChoice === undefined
              ? undefined
              : Object.freeze({
                  encounterKey: nemesisChoice.value,
                  owner: createNemesisRandomEventAddress(phase.owner),
                  familyPicker: (() => {
                    // The declared families claim nothing until the room's entry is reached.
                    const support = nemesisEventSupport(
                      assembly,
                      createNemesisRandomEventAddress(phase.owner),
                    );
                    return projectStableIdentityPicker({
                      assessment: support === undefined ? 'unassessed' : 'assessed',
                      choices: NEMESIS_RANDOM_EVENT_FAMILIES.map((family) => {
                        const refusal = support?.unavailableFamilies[family];
                        return {
                          label: nemesisFamilyLabel(family),
                          value: family,
                          ...(refusal === undefined
                            ? {}
                            : { unavailable: nemesisFamilyRefusalLabel(catalog, refusal) }),
                        };
                      }),
                      selected: phase.nemesisEvent?.value?.kind,
                      selectedLabel: undefined,
                    });
                  })(),
                  familyIntentFor: (family: AuthoredNemesisRandomEventKind) =>
                    Object.freeze({
                      command: Object.freeze({
                        kind: 'SelectNemesisRandomEventFamily' as const,
                        event: createNemesisRandomEventAddress(phase.owner),
                        family,
                      }),
                    }),
                });
          if (phase.selectionEnabled && encounterKeys.length > 1 && encounterPhases.has(key)) {
            throw new StructuredWorkspaceProjectionContractError(
              `${key} has multiple bound encounter phase interactions`,
            );
          }
          if (phase.selectionEnabled && encounterKeys.length > 1) {
            let model: ContextualPickerModel<string> | undefined;
            const definitionKeyFor = (encounterKey: string) =>
              phase.candidateChoices.find((choice) => choice.value === encounterKey)
                ?.nativeEncounterDefinitionKey ?? encounterKey;
            encounterPhases.set(
              key,
              Object.freeze({
                intentFor: (encounterKey: string) =>
                  Object.freeze({
                    command: Object.freeze({
                      encounterKey,
                      kind: 'SelectEncounter' as const,
                      phase: phase.owner,
                    }),
                  }),
                key,
                load: () =>
                  (model ??= projectEncounterPicker(
                    catalog,
                    contextualPicker,
                    phase.candidateChoices,
                    phase.selectedEncounterKey,
                    candidates.encounterPhases(phase.owner, encounterKeys),
                  )),
                definitionKeyFor,
                npcKeyFor: (encounterKey: string) =>
                  encounterNpcKey(catalog, definitionKeyFor(encounterKey)),
                owner: phase.owner,
                selected: phase.selectedEncounterKey,
              }),
            );
          }
          if (phase.customization !== undefined) {
            const owner = phase.owner;
            encounterCustomizations.set(
              key,
              bindEncounterCustomizationInteraction({
                catalog,
                key,
                owner,
                customization: phase.customization,
                encounterDefinitionKey: phase.encounterDefinitionKey,
                generatedSupport: () =>
                  generatedEncounterSupportForProjectEvaluationAssembly(assembly, owner),
                rosterSupport: () =>
                  infiniteRosterSupportForProjectEvaluationAssembly(assembly, owner),
                intentFor: (decisionKey, value) =>
                  Object.freeze({
                    command: Object.freeze({
                      kind: 'ReplaceEncounterCustomization' as const,
                      phase: owner,
                      decisionKey,
                      value,
                    }),
                  }),
              }),
            );
          }
          if (phase.figLeaf !== undefined) {
            figLeafSkips.set(
              key,
              Object.freeze({
                intentFor: (value: boolean) =>
                  Object.freeze({
                    command: Object.freeze({
                      kind: 'ReplaceFigLeafSkip' as const,
                      phase: phase.owner,
                      value,
                    }),
                  }),
                key,
                owner: phase.owner,
                selected: phase.figLeaf.selected,
                supported: phase.figLeaf.supported,
              }),
            );
          }
          if (phase.aetos !== undefined) {
            aetosAppearances.set(
              key,
              Object.freeze({
                key,
                owner: phase.owner,
                ...phase.aetos,
                intentFor: (value: number | null) =>
                  Object.freeze({
                    command: Object.freeze({
                      kind: 'ReplaceAetosWave' as const,
                      phase: phase.owner,
                      value,
                    }),
                  }),
              }),
            );
          }
          if (phase.nemesisBet !== undefined) {
            nemesisBets.set(
              key,
              Object.freeze({
                key,
                owner: phase.owner,
                outcome: phase.nemesisBet.outcome,
                choices: nemesisBetChoices,
                intentFor: (value: AuthoredNemesisBetOutcome) =>
                  Object.freeze({
                    command: Object.freeze({
                      kind: 'ReplaceNemesisBetOutcome' as const,
                      phase: phase.owner,
                      value,
                    }),
                  }),
              }),
            );
          }
          if (phase.gorgonCondition !== undefined) {
            gorgonConditions.set(
              key,
              Object.freeze({
                intentFor: (value: boolean) =>
                  Object.freeze({
                    command: Object.freeze({
                      kind: 'ReplaceGorgonDeathDefianceCondition' as const,
                      phase: phase.owner,
                      value,
                    }),
                  }),
                key,
                owner: phase.owner,
                selected: phase.gorgonCondition.selected,
                supported: phase.gorgonCondition.supported,
              }),
            );
          }
          if (phase.nemesisEvent !== undefined) {
            const event = phase.nemesisEvent;
            const key = semanticAddressKey(event.owner);
            if (nemesisSelection === undefined) {
              throw new StructuredWorkspaceProjectionContractError(
                `${key} has a Nemesis event outside its encounter domain`,
              );
            }
            nemesisEvents.set(
              key,
              Object.freeze({
                key,
                ...nemesisSelection,
                reward: event.reward,
                value: event.value,
                ...(() => {
                  const policy =
                    catalog.encounterDefinitions.byKey.NemesisRandomEvent?.nemesisRandomEvent;
                  // A contest's offer is its planned success item, whatever the result.
                  const rewardType =
                    event.value?.kind === 'traitTrade'
                      ? policy?.traitTrade.fixedResultRewardType
                      : undefined;
                  return rewardType === undefined
                    ? {}
                    : {
                        fixedResultLabel:
                          catalog.rewards.rewardTypes.byKey[rewardType]?.label ?? 'Unknown reward',
                        fixedResultRewardType: rewardType,
                      };
                })(),
                ...(event.value === null || event.value.kind === 'freeItem'
                  ? {}
                  : { outcome: nemesisEventOutcome(event.owner, event.value, event.reward) }),
                ...(event.result === null || event.result.rewardType === event.reward?.rewardType
                  ? {}
                  : {
                      settledResult: Object.freeze({
                        label:
                          catalog.rewards.rewardTypes.byKey[event.result.rewardType]?.label ??
                          'Unknown reward',
                        rewardType: event.result.rewardType,
                      }),
                    }),
                ...(event.value?.kind !== 'freeItem' || event.reward === null
                  ? {}
                  : selectedCondition(
                      offerConditionProp(
                        nemesisFreeItemOfferCondition(catalog, event.reward.rewardType),
                      ),
                    )),
                ...(event.reward === null
                  ? {}
                  : {
                      selectedRewardLabel:
                        catalog.rewards.rewardTypes.byKey[event.reward.rewardType]?.label ??
                        'Unknown reward',
                    }),
                ...(event.value?.kind !== 'traitTrade' || event.value.traitKey === null
                  ? {}
                  : {
                      selectedTraitLabel:
                        catalog.traits.byKey[event.value.traitKey]?.label ?? 'Unknown boon',
                    }),
                detailIntentFor: (
                  value: AuthoredNemesisRandomEventOutcome & {
                    readonly reward: ResolvedRewardOffer | null;
                  },
                ) =>
                  Object.freeze({
                    command: Object.freeze({
                      kind: 'ReplaceNemesisRandomEventInteraction' as const,
                      event: event.owner,
                      value,
                    }),
                  }),
                contextReached:
                  nemesisEventSupport(assembly, event.owner)?.assessment !== undefined,
                load: () =>
                  event.value === null
                    ? undefined
                    : projectNemesisEventDomain(
                        catalog,
                        nemesisRandomEventCandidateSupportForProjectEvaluationAssembly(
                          assembly,
                          event.owner,
                        ),
                        event.value,
                        event.reward,
                      ),
              }),
            );
          }
        }
        break;
      }
      case 'roomActions': {
        const key = semanticAddressKey(requirement.owner);
        const proposals = requirement.proposals;
        if (roomActions.has(key)) {
          throw new StructuredWorkspaceProjectionContractError(
            `${key} has multiple bound room-action interactions`,
          );
        }
        roomActions.set(
          key,
          Object.freeze({
            intentFor(proposalKey: string) {
              const proposal = proposals.find((candidate) => candidate.key === proposalKey);
              if (proposal === undefined) {
                throw new StructuredWorkspaceProjectionContractError(
                  `${proposalKey} is not a room-action proposal for ${key}`,
                );
              }
              const action = createRoomActionAddress(
                createBiomeAddress(requirement.owner.routeKey, requirement.owner.biomeKey),
                requirement.owner.occurrenceId,
                roomActionKey(proposal.reference),
              );
              if (proposal.kind === 'unplace') {
                return Object.freeze({
                  command: Object.freeze({ kind: 'UnplaceGeneratedDelivery' as const, action }),
                });
              }
              if (proposal.kind === 'remove') {
                return Object.freeze({
                  command: Object.freeze({ kind: 'RemoveRoomAction' as const, action }),
                });
              }
              if (proposal.toIndex === undefined) {
                throw new StructuredWorkspaceProjectionContractError(
                  `${proposalKey} has no room-action destination`,
                );
              }
              return Object.freeze({
                command:
                  proposal.kind === 'insert'
                    ? Object.freeze({
                        kind: 'InsertRoomAction' as const,
                        action,
                        reference: proposal.reference,
                        index: proposal.toIndex,
                      })
                    : Object.freeze({
                        kind: 'MoveRoomAction' as const,
                        action,
                        toIndex: proposal.toIndex,
                      }),
              });
            },
            key,
            owner: requirement.owner,
            proposals,
          }),
        );
        break;
      }
      case 'purgingPoolSlots': {
        for (const slot of requirement.slots) {
          if (purgingPoolSlots.has(slot.interactionKey)) {
            throw new StructuredWorkspaceProjectionContractError(
              `${slot.interactionKey} has multiple bound Purging Pool slot interactions`,
            );
          }
          purgingPoolSlots.set(
            slot.interactionKey,
            Object.freeze({
              contextReached: requirement.assessment === 'assessed',
              intentFor: (traitKey: string) =>
                Object.freeze({
                  command: Object.freeze({
                    kind: 'ReplacePurgingPoolSlot' as const,
                    occurrence: requirement.owner,
                    slotKey: slot.slotKey,
                    traitKey,
                    ...(requirement.list === undefined ? {} : { list: requirement.list }),
                  }),
                }),
              key: slot.interactionKey,
              load: createMemoizedStableIdentityPickerLoad({
                assessment: requirement.assessment,
                choices: slot.candidateTraits.map((trait) => ({
                  label: trait.label,
                  value: trait.key,
                })),
                selected: slot.traitKey ?? undefined,
                selectedLabel: slot.traitLabel,
              }),
              owner: requirement.owner,
              slotKey: slot.slotKey,
              traitKey: slot.traitKey,
            }),
          );
        }
        break;
      }
      case 'erisObservation': {
        if (erisObservations.has(requirement.interactionKey)) {
          throw new StructuredWorkspaceProjectionContractError(
            `${requirement.interactionKey} has multiple bound Eris observations`,
          );
        }
        erisObservations.set(
          requirement.interactionKey,
          Object.freeze({
            intentFor: (spawned: boolean) =>
              Object.freeze({
                command: Object.freeze({
                  kind: 'SetErisSpawned' as const,
                  occurrence: requirement.owner,
                  spawned,
                }),
              }),
            key: requirement.interactionKey,
            owner: requirement.owner,
            spawned: requirement.spawned,
          }),
        );
        break;
      }
      case 'challengeSwitch': {
        if (challengeSwitches.has(requirement.interactionKey)) {
          throw new StructuredWorkspaceProjectionContractError(
            `${requirement.interactionKey} has multiple bound challenge switches`,
          );
        }
        challengeSwitches.set(
          requirement.interactionKey,
          bindChallengeSwitchInteraction(catalog, assembly, requirement),
        );
        break;
      }
      case 'unlockExitEncounter': {
        const { encounter } = requirement;
        if (unlockExitEncounters.has(encounter.interactionKey)) {
          throw new StructuredWorkspaceProjectionContractError(
            `${encounter.interactionKey} has multiple bound locked door fights`,
          );
        }
        if (encounter.customization === undefined) break;
        unlockExitEncounters.set(
          encounter.interactionKey,
          bindEncounterCustomizationInteraction({
            catalog,
            key: encounter.interactionKey,
            owner: encounter.address,
            customization: encounter.customization,
            encounterDefinitionKey: encounter.definitionKey,
            generatedSupport: () => {
              try {
                return unlockExitEncounterSupportForProjectEvaluationAssembly(
                  assembly,
                  encounter.address,
                );
              } catch (error) {
                if (error instanceof Error && error.name === 'ProjectSimulationContractError')
                  return undefined;
                throw error;
              }
            },
            // The fight has no infinite roster.
            rosterSupport: () => undefined,
            intentFor: (decisionKey, value) =>
              Object.freeze({
                command: Object.freeze({
                  kind: 'ReplaceLockedExitCustomization' as const,
                  occurrence: encounter.occurrence,
                  exitKey: encounter.exitKey,
                  decisionKey,
                  value,
                }),
              }),
          }),
        );
        break;
      }
      case 'phantomExit': {
        if (phantomExits.has(requirement.interactionKey)) {
          throw new StructuredWorkspaceProjectionContractError(
            `${requirement.interactionKey} has multiple bound hidden door interactions`,
          );
        }
        phantomExits.set(
          requirement.interactionKey,
          bindPhantomExitInteraction({ candidates, catalog, contextualPicker, requirement }),
        );
        break;
      }
      case 'roomRerolls':
        // Bound with the reward picker by the Rerolls binder.
        break;
      case 'hermesShrine': {
        for (const slot of requirement.slots) {
          if (hermesShrineOffers.has(slot.offerInteractionKey)) {
            throw new StructuredWorkspaceProjectionContractError(
              `${slot.offerInteractionKey} has multiple bound Hermes Shrine offer interactions`,
            );
          }
          const generationKey =
            slot.slotKey === 'travelDealRefill'
              ? 'travelDealRefill'
              : (`initial:${slot.slotKey}` as const);
          hermesShrineOffers.set(
            slot.offerInteractionKey,
            Object.freeze({
              key: slot.offerInteractionKey,
              contextReached: requirement.assessment === 'assessed',
              load: createMemoizedStableIdentityPickerLoad({
                assessment: requirement.assessment,
                choices: slot.candidateRewards.map((reward) => ({
                  label: reward.label,
                  value: reward.rewardType,
                })),
                selected: slot.rewardType ?? undefined,
                selectedLabel: slot.rewardLabel,
              }),
              owner: requirement.owner,
              slotKey: slot.slotKey,
              rewardType: slot.rewardType,
              ...(slot.rewardType === null
                ? {}
                : selectedCondition(shrineCondition(slot.rewardType))),
              candidateRewardTypes: slot.candidateRewardTypes,
              delay: slot.delay,
              delayIntentFor: (
                delay: import('@run-planner/engine/authored-project').HermesShrineDelay,
              ) =>
                Object.freeze({
                  command: Object.freeze({
                    kind: 'SetHermesShrineOfferDelay' as const,
                    occurrence: requirement.owner,
                    generationKey,
                    delay,
                  }),
                }),
              intentFor: (rewardType: string) =>
                Object.freeze({
                  command:
                    slot.slotKey === 'travelDealRefill'
                      ? Object.freeze({
                          kind: 'ReplaceHermesShrineTravelDealRefill' as const,
                          occurrence: requirement.owner,
                          value: Object.freeze({ rewardType }),
                        })
                      : Object.freeze({
                          kind: 'ReplaceHermesShrineOffer' as const,
                          occurrence: requirement.owner,
                          slotKey: slot.slotKey,
                          value: Object.freeze({ rewardType }),
                        }),
                }),
            }),
          );
        }
        break;
      }
      case 'stygianWell': {
        for (const slot of requirement.slots) {
          stygianWellOffers.set(
            slot.offerInteractionKey,
            Object.freeze({
              key: slot.offerInteractionKey,
              contextReached: requirement.assessment === 'assessed',
              load: createMemoizedStableIdentityPickerLoad({
                assessment: requirement.assessment,
                choices: slot.candidateItems.map((item) => ({
                  label: item.label,
                  value: item.key,
                })),
                selected: slot.itemKey ?? undefined,
                selectedLabel: slot.itemLabel,
              }),
              owner: requirement.owner,
              generationKey: slot.generationKey,
              itemKey: slot.itemKey,
              ...(slot.itemKey === null ? {} : selectedCondition(wellCondition(slot.itemKey))),
              candidateItemKeys: slot.candidateItemKeys,
              intentFor: (itemKey: string) =>
                Object.freeze({
                  command:
                    slot.slotKey === 'travelDealRefill'
                      ? Object.freeze({
                          kind: 'ReplaceStygianWellTravelDealRefill' as const,
                          occurrence: requirement.owner,
                          itemKey,
                        })
                      : Object.freeze({
                          kind: 'ReplaceStygianWellOffer' as const,
                          occurrence: requirement.owner,
                          slotKey: slot.slotKey,
                          itemKey,
                        }),
                }),
            }),
          );
        }
        for (const twist of requirement.twists) {
          stygianWellTwistResults.set(
            twist.interactionKey,
            Object.freeze({
              key: twist.interactionKey,
              contextReached: requirement.assessment === 'assessed',
              load: createMemoizedStableIdentityPickerLoad({
                assessment: requirement.assessment,
                choices: twist.candidateItems.map((item) => ({
                  label: item.label,
                  value: item.key,
                })),
                selected: twist.itemKey ?? undefined,
                selectedLabel:
                  twist.itemKey === null
                    ? undefined
                    : (catalog.rewards.shops.byKey.RoomShop?.groups.values
                        .flatMap((group) => group.options.values)
                        .find((option) => option.key === twist.itemKey)?.label ?? twist.itemKey),
              }),
              owner: requirement.owner,
              generationKey: twist.generationKey,
              itemKey: twist.itemKey,
              ...(twist.itemKey === null ? {} : selectedCondition(wellCondition(twist.itemKey))),
              candidateItemKeys: twist.candidateItemKeys,
              intentFor: (itemKey: string) =>
                Object.freeze({
                  command: Object.freeze({
                    kind: 'ReplaceStygianWellTwistResult' as const,
                    occurrence: requirement.owner,
                    generationKey: twist.generationKey,
                    itemKey,
                  }),
                }),
            }),
          );
        }
        break;
      }
      case 'localVisits': {
        const generationValues = Object.freeze(
          requirement.generationChoices.map((choice) => choice.value),
        );
        for (const slot of requirement.slots) {
          const generationKey = semanticAddressKey(slot.address);
          set(
            localVisitGenerations,
            generationKey,
            Object.freeze({
              ...candidateInteraction(
                slot.address,
                requirement.generationChoices,
                slot.generation,
                () => candidates.localVisitGenerations(slot.address, generationValues),
              ),
              ...(slot.entered ? { disabledReason: 'Remove its visit first.' } : {}),
              contextReached: candidates.contextReached({
                kind: 'sideRoomGeneration',
                sideRoom: slot.address,
              }),
              intentFor: (generation: SideRoomGeneration) =>
                Object.freeze({
                  command: Object.freeze({
                    kind: 'SetLocalVisitGeneration' as const,
                    slot: slot.address,
                    generation,
                  }),
                }),
              owner: slot.address,
            }),
            'local-visit generation',
          );
        }
        const mainRoom = createOccurrenceAddress(
          createBiomeAddress(requirement.order.routeKey, requirement.order.biomeKey),
          requirement.order.sourceOccurrenceId,
        );
        for (const leave of requirement.leaves) {
          const selected = leave.options.find((option) => option.key === leave.selectedKey);
          const hub = leave.options.find((option) => option.occurrenceId === undefined);
          if (hub === undefined)
            throw new StructuredWorkspaceProjectionContractError(
              `${leave.interactionKey} has no Hub return`,
            );
          const choices = Object.freeze(
            leave.options.map((option) =>
              Object.freeze({ label: option.key, value: option.proposedOccurrenceIds }),
            ),
          );
          const proposals = Object.freeze(
            leave.options.map((option) => option.proposedOccurrenceIds),
          );
          const cut = Object.freeze({
            kind: 'ReplaceLocalVisitOrder' as const,
            order: requirement.order,
            occurrenceIds: hub.proposedOccurrenceIds,
          });
          let endAvailability: PlanEndAvailability | undefined;
          set(
            localVisitOrders,
            leave.interactionKey,
            Object.freeze({
              ...candidateInteraction(
                requirement.order,
                choices,
                selected?.proposedOccurrenceIds ?? [],
                () => candidates.localVisitOrders(requirement.order, proposals),
                leave.interactionKey,
              ),
              contextReached: candidates.contextReached({
                kind: 'sideRoomEntryOrder',
                group: requirement.order,
              }),
              intentFor: (occurrenceIds: readonly OccurrenceId[]) =>
                Object.freeze({
                  command: Object.freeze({
                    kind: 'ReplaceLocalVisitOrder' as const,
                    order: requirement.order,
                    occurrenceIds: Object.freeze([...occurrenceIds]),
                  }),
                }),
              endPlanIntent: Object.freeze({
                commands: Object.freeze([cut, planEndCommand(mainRoom)]),
              }),
              endPlanAvailability: () =>
                (endAvailability ??= planEndAvailability(catalog, assembly, mainRoom, cut)),
              owner: requirement.order,
            }),
            'local-visit leave',
          );
        }
        break;
      }
      case 'shipCombatPhaseCount': {
        const combatPhaseCountValues = Object.freeze(
          requirement.combatPhaseCountChoices.map((choice) => choice.value),
        );
        const phaseCandidates = candidateInteraction(
          requirement.owner,
          requirement.combatPhaseCountChoices,
          requirement.combatPhaseCount,
          () => candidates.shipCombatPhaseCounts(requirement.owner, combatPhaseCountValues),
        );
        let phasePicker: ContextualPickerModel<2 | 3> | undefined;
        set(
          shipCombatPhaseCounts,
          semanticAddressKey(requirement.owner),
          Object.freeze({
            ...phaseCandidates,
            picker: Object.freeze({
              load: () =>
                (phasePicker ??= projectShipCombatPhaseCountPicker(
                  contextualPicker,
                  requirement.combatPhaseCountChoices,
                  requirement.combatPhaseCount,
                  phaseCandidates.load(),
                )),
            }),
            contextReached: candidates.contextReached({
              kind: 'shipEncounterCount',
              occurrence: requirement.owner,
            }),
          }),
          'Ship phase count',
        );
        for (const wheel of requirement.wheels) {
          const key = semanticAddressKey(wheel.address);
          const wheelReached = candidates.contextReached({
            kind: 'rewardWheel',
            wheel: wheel.address,
          });
          const offerCountValues = Object.freeze(
            wheel.offerCountChoices.map((choice) => choice.value),
          );
          const countCandidates = candidateInteraction(
            wheel.address,
            wheel.offerCountChoices,
            wheel.offerCount,
            () => candidates.rewardWheelOfferCounts(wheel.address, offerCountValues),
          );
          let countPicker: ContextualPickerModel<number> | undefined;
          set(
            rewardWheelOfferCounts,
            key,
            Object.freeze({
              ...countCandidates,
              picker: Object.freeze({
                load: () =>
                  (countPicker ??= projectRewardWheelOfferCountPicker(
                    contextualPicker,
                    wheel.offerCountChoices,
                    wheel.offerCount,
                    countCandidates.load(),
                  )),
              }),
              contextReached: wheelReached,
            }),
            'reward-wheel offer-count',
          );
          const storeValues = Object.freeze(wheel.storeChoices.map((choice) => choice.value));
          const storeCandidates = candidateInteraction(
            wheel.address,
            wheel.storeChoices,
            wheel.storeKey,
            () => candidates.rewardWheelStores(wheel.address, storeValues),
          );
          let storePicker: ContextualPickerModel<string> | undefined;
          set(
            rewardWheelStores,
            key,
            Object.freeze({
              ...storeCandidates,
              picker: Object.freeze({
                load: () =>
                  (storePicker ??= projectRewardWheelStorePicker(
                    contextualPicker,
                    wheel.storeChoices,
                    wheel.storeKey,
                    storeCandidates.load(),
                  )),
              }),
            }),
            'reward-wheel store',
          );
          const pickValues = Object.freeze(wheel.pickChoices.map((choice) => choice.value));
          set(
            rewardWheelPicks,
            key,
            Object.freeze({
              ...candidateInteraction(
                wheel.address,
                wheel.pickChoices,
                wheel.pickedOfferIndex,
                () => candidates.rewardWheelPicks(wheel.address, pickValues),
              ),
              contextReached: wheelReached,
            }),
            'reward-wheel pick',
          );
        }
        break;
      }
    }
  }
  return Object.freeze({
    fieldsSpatialPoints,
    encounterPhases,
    encounterCustomizations,
    nemesisEvents,
    roomActions,
    figLeafSkips,
    aetosAppearances,
    nemesisBets,
    gorgonConditions,
    rewardWheelOfferCounts,
    rewardWheelPicks,
    rewardWheelStores,
    shipCombatPhaseCounts,
    phantomExits,
    purgingPoolSlots,
    erisObservations,
    challengeSwitches,
    unlockExitEncounters,
    hermesShrineOffers,
    stygianWellOffers,
    stygianWellTwistResults,
    localVisitOrders,
    localVisitGenerations,
    zagreusSpawns,
    chaosSpawns,
    resourcePlacements,
  });
}
