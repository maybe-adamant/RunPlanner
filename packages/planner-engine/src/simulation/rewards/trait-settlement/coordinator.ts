import { settleScreenRerolls } from '../screen-rerolls';
import { rerolledScreenCount } from '../../../authored-project/screen-rerolls';
import { replaceSimulationTraitHistory } from '../../state/transitions';
import {
  applyTraitOfferContextTransition,
  openPendingTraitOffer,
  traitOfferBuildInForce,
  traitOfferEarlierBuildStates,
  traitOfferGenerationState,
  traitOfferRoomKey,
  type TraitOfferContextTransition,
} from '../../state/pending-trait-offers';
import type { SimulationState } from '../../state/model';
import {
  concaveStoneProcGiver,
  type Catalog,
  type TraitSelectedDisposition,
} from '../../../catalog-schema';
import { evaluateCallingCardOffer } from '../../keepsakes/reward-effects';
import {
  createCirceResolutionAddress,
  createEchoLastRunBoonAddress,
  createEchoPomTargetAddress,
  createLevelResolutionAddress,
  createTraitOfferAddress,
  semanticAddressKey,
  type EchoLastRunBoonAddress,
  type SemanticAddress,
  type TraitOfferAddress,
  type TraitOfferOwnerAddress,
} from '../../../authored-project/addresses';
import { recordLootTypeHistorySource } from '../../../reward-kernel';
import { creditItemArmor } from '../../../reward-kernel/history';
import type { CanonicalResolvedIncomingReward } from '../../materialization';
import { type SemanticFinding, type TraitFindingCode } from '../../model';
import {
  ownerRegion,
  type FindingChronology,
  type FindingRegionEntry,
} from '../../finding-regions';
import {
  advanceChaosClock,
  assessTraitOfferBeforeRarification,
  echoPomGreatestLevelTraitKeys,
  evaluateReachedEchoLastRunBoonOffer,
  evaluateReachedTraitOffer,
  isChaosGodScreenGiver,
  isAspectSpellDropDormant,
  recordReachedTraitOffer,
  resolveTraitOfferSource,
  traitOfferGenerationLegal,
  type TraitHistoryState,
  type TraitScreenSpend,
} from '../../traits';
import type {
  EchoLastRunBoonOutcome,
  ResolvedTraitOfferSource,
  TraitOfferSourceContext,
} from '../../traits/offer-domain';
import { limitedSwapUses } from '../../traits/offer-domain';
import { traitOfferSpendMarks } from '../../traits/build-marks';
import {
  traitOfferBuildSource,
  type TraitOfferBuild,
  type TraitOfferBuildInForce,
} from '../../traits/offer-build';
import type { InitialOfferFinding } from '../../traits/authoring/initial-composition';
import {
  optionIndex,
  traitGiverForAcquisitionRole,
  type AuthoredTraitOffer,
  type AuthoredTraitOfferTraits,
  type SteadyGrowthSource,
} from '../../../authored-project/traits/state';
import { advanceCurrentKeepsake, silkenSashArmorTransferredOnAdvance } from '../../keepsakes/state';
import { consumeConcaveStone, concaveStoneProcSupport } from '../../keepsakes/trait-effects';
import type { RewardBranchState } from '../branch-primitives';
import type { TraitOfferOptionLevelResolution } from '../../traits/offer-levels';
import { settleMoonBeamPathPoints, settleSelectedHexTree } from './hex-settlement';
import { maybeAddGodSent } from '../../hex-progress';
import {
  createTraitChildFindingEntry,
  settleSelectedTraitChildren,
} from './selected-child-settlement';
import { prepareConcaveStoneSecondary } from './concave-stone-secondary';
import {
  assessCirceChild,
  assessEchoBoonChild,
  settleEchoPomChild,
  settleValidatedCirceChild,
} from './encounter-child-settlement';
import { addRewardFinding } from '../findings';
import { settleReachedLevelResolution } from '../level-resolution-settlement';
import { traitMutationChainRole, traitMutationGiver } from '../../traits/history/fold';
import type { ReachedLevelResolutionEvaluation, ReachedTraitOfferEvaluation } from '../../traits';

export interface ReachedTraitChildCheckpoint {
  readonly address: SemanticAddress;
  readonly branch: RewardBranchState;
  readonly candidateContext?: import('../../traits').TraitOfferCandidateContext;
}

export interface ReachedTraitOfferCandidateContact {
  readonly address: TraitOfferAddress;
  readonly context: import('../../traits').TraitOfferCandidateContext;
}

type TraitOfferAcquisitionMode =
  | { readonly kind: 'ordinary' }
  /** A nested row whose native screen source is its host menu, such as Echo. */
  | { readonly kind: 'direct'; readonly screenGiverKey: string }
  | {
      readonly kind: 'frozenConcaveStoneSecondary';
      readonly levelResolution?: TraitOfferOptionLevelResolution;
      readonly sourceTraitAddress?: TraitOfferAddress;
      readonly sourceOptionKey: AuthoredTraitOfferTraits['selectedOptionKey'];
      /** The residual shares its screen's one build. */
      readonly screenSource: TraitOfferSourceContext;
    };

interface ApplyTraitOfferOptions {
  readonly mode?: TraitOfferAcquisitionMode;
  /** The history All Together sets are judged against, when not the screen's own. */
  readonly directTraitSetHistory?: TraitHistoryState;
}

/** A completed upgrade screen rebuilds every unopened loot in its room. */
export type TraitOfferScreenCompletion = Extract<
  TraitOfferContextTransition,
  { readonly kind: 'screenCompleted' }
>;

type TraitOfferAcquisitionSettlement = Omit<
  TraitOfferSettlementProduct,
  'findingEmissions' | 'evaluation' | 'builds'
> & {
  /** The immediately preceding same-occurrence trait mutations. */
  readonly priorTraitMutations?: readonly PriorTraitMutation[];
  /** Complete acquisition-owned finding emissions; callers merge them by region and chronology. */
  readonly findingEntries: readonly FindingRegionEntry[];
};

export interface PriorTraitMutation {
  readonly owner: SemanticAddress;
  readonly acquisitionRole: string;
}

interface EchoLastRunBoonSettlement {
  readonly address: EchoLastRunBoonAddress;
  readonly outcome: EchoLastRunBoonOutcome;
}

/** Upgrade screens close through `CloseUpgradeChoiceScreen`; Spell screens do not. */
function screenCompletion(
  catalog: Catalog,
  origin: SemanticAddress,
  giverKey: string,
): TraitOfferScreenCompletion | undefined {
  if (catalog.traitGivers.byKey[giverKey]?.providerKind === 'spell') return undefined;
  const room = traitOfferRoomKey(origin);
  return room === undefined ? undefined : Object.freeze({ kind: 'screenCompleted', room });
}

/** Publishes one screen completion after its selection, children and charges settled. */
export function publishTraitOfferScreenCompletion(
  branch: RewardBranchState,
  completion: TraitOfferScreenCompletion | undefined,
): RewardBranchState {
  if (completion === undefined) return branch;
  const state = applyTraitOfferContextTransition(branch.state, completion);
  return state === branch.state ? branch : Object.freeze({ ...branch, state });
}

/** The giver whose screen flags decide curse uses and Concave Stone. */
function screenGiverKey(mode: TraitOfferAcquisitionMode, offer: AuthoredTraitOffer): string {
  return mode.kind === 'direct' ? mode.screenGiverKey : offer.giverKey;
}

function consumeChaosGodScreen(
  catalog: Catalog,
  branch: RewardBranchState,
  sequence: number,
  giverKey: string | undefined,
): RewardBranchState {
  if (giverKey === undefined || !isChaosGodScreenGiver(catalog, giverKey)) return branch;
  const before = branch.state.traitHistory;
  const traitHistory = advanceChaosClock(catalog, before, sequence, 'godBoonScreens');
  return traitHistory === before
    ? branch
    : Object.freeze({
        ...branch,
        state: replaceSimulationTraitHistory(branch.state, traitHistory),
      });
}

/** One trait finding write, applied by the caller in emission order through the merging writer. */
interface TraitFindingEmission {
  readonly finding: SemanticFinding;
  readonly region: string;
  readonly chronology: FindingChronology | undefined;
  readonly evaluation?: ReachedLevelResolutionEvaluation;
}

/** One acquisition's settled branch, its ordered finding writes and its exact child contacts. */
interface TraitOfferSettlementProduct {
  readonly branch: RewardBranchState;
  readonly findingEmissions: readonly TraitFindingEmission[];
  readonly blockedChild?: ReachedTraitChildCheckpoint;
  readonly candidateContact?: ReachedTraitOfferCandidateContact;
  /** Present only when a legal upgrade screen settled completely. */
  readonly completion?: TraitOfferScreenCompletion;
  /** The evaluation this acquisition appended to the branch's trait trace. */
  readonly evaluation: ReachedTraitOfferEvaluation | undefined;
  /** The states of every build of the opened loot, the one in force last. */
  readonly builds: readonly SimulationState[];
}

function regionEntryEmission(entry: FindingRegionEntry): TraitFindingEmission {
  return Object.freeze({
    finding: entry.finding,
    region: entry.atomicRegion,
    chronology: entry.chronology,
  });
}

/** A merged entry once per retained evaluation, or once when it has none. */
function entryEmissions(entries: readonly FindingRegionEntry[]): readonly TraitFindingEmission[] {
  return entries.flatMap((entry) =>
    (entry.levelResolutionEvaluations ?? [undefined]).map((evaluation) =>
      Object.freeze({
        finding: entry.finding,
        region: entry.atomicRegion,
        chronology: entry.chronology,
        ...(evaluation === undefined ? {} : { evaluation }),
      }),
    ),
  );
}

function settlementOf(
  product: TraitOfferSettlementProduct,
): Omit<TraitOfferSettlementProduct, 'findingEmissions' | 'evaluation' | 'builds'> {
  return Object.freeze({
    branch: product.branch,
    ...(product.blockedChild === undefined ? {} : { blockedChild: product.blockedChild }),
    ...(product.candidateContact === undefined
      ? {}
      : { candidateContact: product.candidateContact }),
    ...(product.completion === undefined ? {} : { completion: product.completion }),
  });
}

function reduceTraitFindingEmissions(
  emissions: readonly TraitFindingEmission[],
): readonly FindingRegionEntry[] {
  const findings = new Map<string, FindingRegionEntry>();
  for (const emission of emissions)
    addRewardFinding(
      findings,
      emission.finding,
      emission.region,
      emission.chronology,
      emission.evaluation,
    );
  return Object.freeze([...findings.values()]);
}

type TraitAcquisitionReward = {
  readonly origin: SemanticAddress;
  readonly offer?: CanonicalResolvedIncomingReward['offer'];
  readonly takenPairRole?: string;
  readonly producerLifecycleKey?: string;
  readonly producerKind?: CanonicalResolvedIncomingReward['producerKind'];
  readonly traitOffersByAcquisitionRole?: CanonicalResolvedIncomingReward['traitOffersByAcquisitionRole'];
  readonly levelResolutionsByAcquisitionRole?: CanonicalResolvedIncomingReward['levelResolutionsByAcquisitionRole'];
  /** Absent, the loot's builds read no room or source fact. */
  readonly offerBuild?: TraitOfferBuild | undefined;
};

/** The fixed inputs every phase of one reached acquisition reads. */
interface TraitAcquisitionInputs {
  readonly catalog: Catalog;
  readonly reward: TraitAcquisitionReward;
  readonly role: string;
  readonly lifecyclePoint: string;
  readonly sequence: number;
  readonly findingChronology: FindingChronology | undefined;
  readonly mode: TraitOfferAcquisitionMode;
  readonly options: ApplyTraitOfferOptions;
}

type SettledAcquisition = Omit<
  TraitOfferSettlementProduct,
  'findingEmissions' | 'evaluation' | 'builds'
>;

/** Opening a loot reads the options of the build in force. */
function openReachedOffer(
  inputs: TraitAcquisitionInputs,
  reachedBranch: RewardBranchState,
): {
  readonly generation: SimulationState;
  readonly earlierBuilds: readonly SimulationState[];
  readonly inForce?: TraitOfferBuildInForce;
  readonly branch: RewardBranchState;
} {
  const { reward, role, mode } = inputs;
  const openedOwner = mode.kind === 'ordinary' ? traitOwnerAddress(reward.origin) : undefined;
  const openedAddress =
    openedOwner === undefined
      ? undefined
      : reward.levelResolutionsByAcquisitionRole?.[role] !== undefined
        ? createLevelResolutionAddress(openedOwner, role)
        : createTraitOfferAddress(openedOwner, role);
  if (openedAddress === undefined)
    return { generation: reachedBranch.state, earlierBuilds: [], branch: reachedBranch };
  const state = openPendingTraitOffer(reachedBranch.state, openedAddress);
  const inForce = traitOfferBuildInForce(reachedBranch.state, openedAddress);
  return {
    generation: traitOfferGenerationState(reachedBranch.state, openedAddress),
    earlierBuilds: traitOfferEarlierBuildStates(reachedBranch.state, openedAddress),
    ...(inForce === undefined ? {} : { inForce }),
    branch:
      state === reachedBranch.state ? reachedBranch : Object.freeze({ ...reachedBranch, state }),
  };
}

/** An unresolved screen blocks at its own offer with the exact pre-offer candidate context. */
function settleMissingOffer(
  inputs: TraitAcquisitionInputs,
  branch: RewardBranchState,
  generation: SimulationState,
  sourceTraitContext: TraitOfferSourceContext,
  /** A screen held for a god the role no longer resolves to blocks as its own finding. */
  heldGiverKey?: string,
): {
  readonly settled: SettledAcquisition;
  readonly findingEmissions: readonly TraitFindingEmission[];
} {
  const { catalog, reward, role, lifecyclePoint, sequence, findingChronology } = inputs;
  const owner = traitOwnerAddress(reward.origin);
  const giver =
    sourceTraitContext.resolvedProviderKey ??
    (reward.offer === undefined
      ? undefined
      : traitGiverForAcquisitionRole(catalog, reward.offer, role, reward.takenPairRole));
  return {
    findingEmissions:
      owner === undefined
        ? []
        : [
            traitFindingEmission(
              owner,
              role,
              lifecyclePoint,
              sequence,
              heldGiverKey === undefined ? 'traitOfferMissing' : 'traitOfferGiverChanged',
              undefined,
              heldGiverKey === undefined ? undefined : `${heldGiverKey} -> ${giver ?? ''}`,
              undefined,
              findingChronology,
            ),
          ],
    settled: {
      branch,
      ...(owner === undefined
        ? {}
        : {
            blockedChild: Object.freeze({
              address: createTraitOfferAddress(owner, role),
              branch,
              ...(giver === undefined
                ? {}
                : {
                    candidateContext: Object.freeze({
                      state: branch.state,
                      generationState: generation,
                      source: withBoonRarityFacts(
                        catalog,
                        generation,
                        Object.freeze({ ...sourceTraitContext, resolvedProviderKey: giver }),
                      ),
                    }),
                  }),
            }),
          }),
    },
  };
}

/** Calling Card row actions settle at the offer frontier, before the offer is evaluated. */
function applyCallingCard(
  inputs: TraitAcquisitionInputs,
  branch: RewardBranchState,
  generation: SimulationState,
  authored: AuthoredTraitOffer | undefined,
  sourceTraitContext: TraitOfferSourceContext,
) {
  const { catalog, mode } = inputs;
  const authoredContext =
    authored === undefined
      ? undefined
      : withBoonRarityFacts(
          catalog,
          generation,
          Object.freeze({ ...sourceTraitContext, resolvedProviderKey: authored.giverKey }),
        );
  const baseOffer =
    authored === undefined || authoredContext === undefined || mode.kind !== 'ordinary'
      ? undefined
      : assessTraitOfferBeforeRarification(catalog, authored, generation, authoredContext, false);
  const callingCard =
    authored === undefined || mode.kind !== 'ordinary'
      ? undefined
      : evaluateCallingCardOffer(
          catalog,
          branch.state.keepsakes,
          authored,
          baseOffer?.legal ?? false,
        );
  const effectiveBranch: RewardBranchState =
    callingCard === undefined || callingCard.state === branch.state.keepsakes
      ? branch
      : Object.freeze({
          ...branch,
          state: Object.freeze({ ...branch.state, keepsakes: callingCard.state }),
        });
  return { callingCard, effectiveAuthored: callingCard?.offer ?? authored, effectiveBranch };
}

/** A level-resolution role settles from the opened branch. */
function settleLevelResolution(
  inputs: TraitAcquisitionInputs,
  branch: RewardBranchState,
  generation: SimulationState,
  sourceTraitContext: TraitOfferSourceContext,
):
  | {
      readonly settled: SettledAcquisition;
      readonly findingEmissions: readonly TraitFindingEmission[];
    }
  | undefined {
  const { catalog, reward, role, lifecyclePoint, sequence, findingChronology, mode } = inputs;
  const levelResolution = settleReachedLevelResolution({
    catalog,
    branch,
    generation,
    source: sourceTraitContext,
    reward,
    owner: traitOwnerAddress(reward.origin),
    role,
    authoredLevelResolution: reward.levelResolutionsByAcquisitionRole?.[role],
    lifecyclePoint,
    sequence,
    ...(findingChronology === undefined ? {} : { findingChronology }),
  });
  if (levelResolution === undefined) return undefined;
  const owner = traitOwnerAddress(reward.origin);
  if (levelResolution.blocked === true && owner !== undefined)
    return {
      findingEmissions: entryEmissions(levelResolution.findingEntries),
      settled: {
        branch: levelResolution.branch,
        blockedChild: Object.freeze({
          address: createLevelResolutionAddress(owner, role),
          branch: levelResolution.branch,
        }),
      },
    };
  // Only a Pom screen this settlement reached closes; a skipped effect appends nothing.
  const priorCount = branch.levelResolutionEvaluations?.length ?? 0;
  const evaluations = levelResolution.branch.levelResolutionEvaluations ?? [];
  const evaluated = evaluations.length > priorCount ? evaluations.at(-1) : undefined;
  const completion =
    mode.kind === 'ordinary' &&
    levelResolution.findingEntries.length === 0 &&
    evaluated?.effectKind === 'choice'
      ? traitOfferRoomKey(reward.origin)
      : undefined;
  // A boosted Pom's close spends one Yarn use before it rebuilds the room's loot.
  const settledBranch =
    completion !== undefined &&
    levelResolution.rarityBoosted === true &&
    levelResolution.branch.state.stygianWell.yarnUses > 0
      ? withoutOneYarnUse(levelResolution.branch)
      : levelResolution.branch;
  return {
    findingEmissions: entryEmissions(levelResolution.findingEntries),
    settled: {
      branch: settledBranch,
      ...(completion === undefined
        ? {}
        : { completion: Object.freeze({ kind: 'screenCompleted' as const, room: completion }) }),
    },
  };
}

function withoutOneYarnUse(branch: RewardBranchState): RewardBranchState {
  const well = branch.state.stygianWell;
  return Object.freeze({
    ...branch,
    state: Object.freeze({
      ...branch.state,
      stygianWell: Object.freeze({ ...well, yarnUses: well.yarnUses - 1 }),
    }),
  });
}

/** Evaluates and records the effective offer, with its offer-frontier findings. */
function evaluateAuthoredOffer(
  inputs: TraitAcquisitionInputs,
  branch: RewardBranchState,
  effectiveBranch: RewardBranchState,
  generation: SimulationState,
  sourceTraitContext: TraitOfferSourceContext,
  authored: AuthoredTraitOffer | undefined,
  effectiveAuthored: AuthoredTraitOffer,
  callingCard: ReturnType<typeof applyCallingCard>['callingCard'],
  echoLastRunBoon: EchoLastRunBoonSettlement | undefined,
) {
  const { catalog, reward, role, lifecyclePoint, sequence, findingChronology, mode } = inputs;
  const findingEmissions: TraitFindingEmission[] = [];
  const evaluationContext = withBoonRarityFacts(
    catalog,
    generation,
    Object.freeze({ ...sourceTraitContext, resolvedProviderKey: effectiveAuthored.giverKey }),
  );
  const evaluation =
    echoLastRunBoon === undefined
      ? evaluateReachedTraitOffer(
          catalog,
          reward.origin,
          role,
          effectiveAuthored,
          branch.state,
          evaluationContext,
          branch.traitEvaluations?.length ?? 0,
          mode.kind !== 'ordinary',
          callingCard === undefined ? undefined : authored,
          mode.kind === 'frozenConcaveStoneSecondary',
          mode.kind !== 'frozenConcaveStoneSecondary' || mode.levelResolution === undefined
            ? undefined
            : Object.freeze([mode.levelResolution]),
          generation,
        )
      : effectiveAuthored.kind !== 'traits'
        ? (() => {
            throw new Error('BBB settlement requires a trait offer');
          })()
        : evaluateReachedEchoLastRunBoonOffer(
            catalog,
            echoLastRunBoon.address,
            effectiveAuthored,
            echoLastRunBoon.outcome,
            branch.state,
            evaluationContext,
            branch.traitEvaluations?.length ?? 0,
          );
  const selectedForIdentity =
    effectiveAuthored.kind === 'traits'
      ? effectiveAuthored.options[optionIndex(effectiveAuthored.selectedOptionKey)]
      : undefined;
  const selectedForIdentityDisposition =
    selectedForIdentity === undefined
      ? undefined
      : catalog.traits.byKey[selectedForIdentity.traitKey]?.selectedDisposition;
  const acquisitionIdentityOwner = traitOwnerAddress(reward.origin);
  const traitOfferIdentity =
    acquisitionIdentityOwner === undefined
      ? undefined
      : semanticAddressKey(createTraitOfferAddress(acquisitionIdentityOwner, role));
  // A clocked pickup producer survives unrelated chronology edits, so its
  // persisted identity is the semantic offer owner and role alone. Other
  // acquisition identities retain their event sequence semantics.
  const acquisitionIdentity =
    (effectiveAuthored.kind === 'chaos' ||
      selectedForIdentityDisposition?.kind === 'steadyGrowth' ||
      (selectedForIdentityDisposition?.kind === 'producePickups' &&
        selectedForIdentityDisposition.clock !== undefined) ||
      (selectedForIdentityDisposition?.kind === 'echo' &&
        (selectedForIdentityDisposition.effect === 'doubleShop' ||
          selectedForIdentityDisposition.effect === 'repeatKeepsake' ||
          selectedForIdentityDisposition.effect === 'roomDecay'))) &&
    traitOfferIdentity !== undefined
      ? selectedForIdentityDisposition?.kind === 'producePickups' &&
        selectedForIdentityDisposition.clock !== undefined
        ? traitOfferIdentity
        : `${traitOfferIdentity}:${sequence}`
      : undefined;
  // Steady Growth's source is the authored offer that gives it: the outer
  // screen for an Echo Boon Boon Boon pick or a Concave Stone residual.
  function steadyGrowthSourceFor(): SteadyGrowthSource | undefined {
    if (selectedForIdentityDisposition?.kind !== 'steadyGrowth') return undefined;
    const trait =
      mode.kind === 'frozenConcaveStoneSecondary'
        ? mode.sourceTraitAddress
        : reward.origin.kind === 'echoLastRunBoon'
          ? reward.origin.trait
          : acquisitionIdentityOwner === undefined
            ? undefined
            : createTraitOfferAddress(acquisitionIdentityOwner, role);
    if (trait === undefined) return undefined;
    return Object.freeze({ trait });
  }
  const applied = recordReachedTraitOffer(
    catalog,
    evaluation,
    sequence,
    lifecyclePoint,
    acquisitionIdentity,
    selectedForIdentityDisposition?.kind === 'echo' &&
      selectedForIdentityDisposition.effect === 'repeatKeepsake'
      ? (branch.state.keepsakes.currentKey ?? undefined)
      : undefined,
    mode.kind === 'frozenConcaveStoneSecondary' ? 'concaveStoneSecondary' : 'traitOffer',
    steadyGrowthSourceFor(),
  );
  // A Stone residual is an acquisition from the already-evaluated source
  // screen, not a second authored offer. Keep its callback machinery private
  // to settlement and publish only the source offer's evaluation trace.
  // Resolve an available Stone's omitted choice here so execution consumes
  // an explicit disposition without rewriting authored data or inferring it.
  const traitEvaluations =
    mode.kind === 'frozenConcaveStoneSecondary'
      ? Object.freeze([...(branch.traitEvaluations ?? [])])
      : Object.freeze([
          ...(branch.traitEvaluations ?? []),
          evaluation.offer.kind === 'traits' &&
          evaluation.offer.concaveStoneResult === undefined &&
          concaveStoneProcGiver(
            catalog.traitGivers.byKey[screenGiverKey(mode, evaluation.offer)],
          ) &&
          concaveStoneProcSupport(catalog, effectiveBranch.state.keepsakes) !== undefined
            ? Object.freeze({
                ...evaluation,
                offer: Object.freeze({
                  ...evaluation.offer,
                  concaveStoneResult: Object.freeze({ kind: 'noProc' as const }),
                }),
              })
            : evaluation,
        ]);
  const owner = traitOwnerAddress(reward.origin);
  // The ledger spends earlier screens' clicks first, so their findings come first.
  if (callingCard !== undefined && owner !== undefined && callingCard.offer.kind !== 'chaos')
    for (const [screen, invalid] of callingCard.rerolledScreenInvalidActions.entries())
      for (const actionIndex of invalid)
        findingEmissions.push(
          traitFindingEmission(
            owner,
            role,
            lifecyclePoint,
            sequence,
            'callingCardRarificationUnavailable',
            undefined,
            `rarification action ${actionIndex + 1} is unavailable at this offer frontier`,
            undefined,
            findingChronology,
            actionIndex,
            callingCard.offer.rerolledScreens?.[screen]?.rarificationActions?.[actionIndex],
            screen,
          ),
        );
  if (callingCard !== undefined && callingCard.invalidActions.length > 0 && owner !== undefined)
    for (const actionIndex of callingCard.invalidActions)
      findingEmissions.push(
        traitFindingEmission(
          owner,
          role,
          lifecyclePoint,
          sequence,
          'callingCardRarificationUnavailable',
          undefined,
          `rarification action ${actionIndex + 1} is unavailable at this offer frontier`,
          undefined,
          findingChronology,
          actionIndex,
          callingCard.offer.kind === 'traits'
            ? callingCard.offer.rarificationActions?.[actionIndex]
            : undefined,
        ),
      );
  if (owner !== undefined)
    for (const screen of evaluation.rerolledScreens ?? []) {
      const emit = (
        code: TraitFindingCode,
        traitKey?: string,
        detail?: string,
        keys?: readonly string[],
        optionKey?: string,
      ) =>
        findingEmissions.push(
          traitFindingEmission(
            owner,
            role,
            lifecyclePoint,
            sequence,
            code,
            traitKey,
            detail,
            keys,
            findingChronology,
            undefined,
            optionKey,
            screen.screen,
          ),
        );
      if (screen.missing) emit('rerolledScreenMissing');
      if (screen.rerollRefused === true)
        findingEmissions.push(
          traitOwnerFindingEmission(
            owner,
            role,
            sequence,
            'screenRerollUnavailable',
            Object.freeze({ acquisitionRole: role, lifecyclePoint, reason: 'nothingLeft' }),
            findingChronology,
          ),
        );
      for (const assessment of screen.assessments)
        for (const finding of assessment.findings)
          emit(finding.code, finding.traitKey, finding.detail, finding.requirementTraitKeys);
      for (const finding of screen.generation?.findings ?? [])
        findingEmissions.push(
          generationFindingEmission(
            owner,
            role,
            lifecyclePoint,
            sequence,
            finding,
            findingChronology,
            screen.screen,
          ),
        );
      for (const finding of screen.composition.findings)
        emit(finding.code, finding.traitKey, undefined, undefined, finding.optionKey);
    }
  if (
    owner !== undefined &&
    ((evaluation.generation?.findings.length ?? 0) > 0 ||
      evaluation.composition.findings.length > 0 ||
      evaluation.assessments.some((assessment) => !assessment.legal))
  ) {
    evaluation.assessments.forEach((assessment) =>
      assessment.findings.forEach((finding) => {
        findingEmissions.push(
          traitFindingEmission(
            owner,
            role,
            lifecyclePoint,
            sequence,
            finding.code,
            finding.traitKey,
            finding.detail,
            finding.requirementTraitKeys,
            findingChronology,
          ),
        );
      }),
    );
    evaluation.generation?.findings.forEach((finding) => {
      findingEmissions.push(
        generationFindingEmission(
          owner,
          role,
          lifecyclePoint,
          sequence,
          finding,
          findingChronology,
        ),
      );
    });
    evaluation.composition.findings.forEach((finding) => {
      findingEmissions.push(
        traitFindingEmission(
          owner,
          role,
          lifecyclePoint,
          sequence,
          finding.code,
          finding.traitKey,
          undefined,
          undefined,
          findingChronology,
        ),
      );
    });
  }
  return {
    evaluationContext,
    evaluation,
    selectedForIdentity,
    applied,
    traitEvaluations,
    findingEmissions,
  };
}

type EvaluatedAuthoredOffer = ReturnType<typeof evaluateAuthoredOffer>;

/** An offer without a selected trait event keeps its trace and any Calling Card spend. */
function settleUnappliedOffer(
  inputs: TraitAcquisitionInputs,
  branch: RewardBranchState,
  effectiveBranch: RewardBranchState,
  generation: SimulationState,
  before: TraitHistoryState,
  effectiveAuthored: AuthoredTraitOffer,
  evaluated: EvaluatedAuthoredOffer,
): SettledAcquisition {
  const { catalog, reward, role, sequence, mode } = inputs;
  const { applied, evaluation, traitEvaluations } = evaluated;
  const candidateOwner = traitOwnerAddress(reward.origin);
  const candidateContact =
    candidateOwner === undefined
      ? undefined
      : Object.freeze({
          address: createTraitOfferAddress(candidateOwner, role),
          context: Object.freeze({
            state: branch.state,
            generationState: generation,
            source: evaluated.evaluationContext,
          }),
        });
  const branchAfterOffer =
    effectiveAuthored.kind === 'chaos' && applied.history !== before
      ? Object.freeze({
          ...effectiveBranch,
          traitEvaluations,
          state: replaceSimulationTraitHistory(effectiveBranch.state, applied.history),
        })
      : Object.freeze({ ...effectiveBranch, traitEvaluations });
  const legal = traitOfferGenerationLegal(evaluation) && evaluation.targetedAcquisition.legal;
  // Valid Gold and Chaos screens settle without a trait event.
  const completion =
    legal && mode.kind === 'ordinary'
      ? screenCompletion(catalog, reward.origin, effectiveAuthored.giverKey)
      : undefined;
  return {
    branch: consumeChaosGodScreen(
      catalog,
      branchAfterOffer,
      sequence,
      legal ? screenGiverKey(mode, effectiveAuthored) : undefined,
    ),
    ...(candidateContact === undefined ? {} : { candidateContact }),
    ...(completion === undefined ? {} : { completion }),
  };
}

interface BlockedChildChoice {
  readonly address: SemanticAddress | undefined;
  readonly candidateContext: ReachedTraitChildCheckpoint['candidateContext'];
}

/** Installs the selected row with its children, Hex tree, God Sent and Moon Beam points. */
function settleSelectedOffer(
  inputs: TraitAcquisitionInputs,
  branch: RewardBranchState,
  effectiveBranch: RewardBranchState,
  generation: SimulationState,
  before: TraitHistoryState,
  sourceTraitContext: TraitOfferSourceContext,
  effectiveAuthored: AuthoredTraitOffer,
  evaluated: EvaluatedAuthoredOffer,
  event: NonNullable<EvaluatedAuthoredOffer['applied']['event']>,
) {
  const { catalog, reward, role, lifecyclePoint, sequence, findingChronology, mode, options } =
    inputs;
  const { applied, evaluation, traitEvaluations, selectedForIdentity } = evaluated;
  const selected = event.options[optionIndex(event.selectedOptionKey)];
  // Jeweled Pom and Persephone are resolved from the exact pre-offer frontier
  // and installed atomically with the selected row. There is no post-selection
  // mutation, so sibling rows and Concave Stone residuals remain frozen.
  const traitAddress = (() => {
    if (mode.kind === 'frozenConcaveStoneSecondary') return mode.sourceTraitAddress;
    const owner = traitOwnerAddress(reward.origin);
    return owner === undefined ? undefined : createTraitOfferAddress(owner, role);
  })();
  const selectedDisposition =
    selected === undefined
      ? undefined
      : catalog.traits.byKey[selected.traitKey]?.selectedDisposition;
  const keepsakes =
    selectedDisposition?.kind === 'advanceCurrentKeepsake'
      ? advanceCurrentKeepsake(
          catalog,
          effectiveBranch.state.keepsakes,
          selectedDisposition.rankBonus,
        )
      : effectiveBranch.state.keepsakes;
  const childCandidateContext = Object.freeze({
    state: evaluation.state,
    generationState: generation,
    source: withBoonRarityFacts(
      catalog,
      generation,
      Object.freeze({ ...sourceTraitContext, resolvedProviderKey: evaluation.offer.giverKey }),
    ),
  });
  const selectedChildren = settleSelectedTraitChildren({
    catalog,
    traitHistory: applied.history,
    traitAddress,
    selectedOptionKey:
      mode.kind === 'frozenConcaveStoneSecondary' ? mode.sourceOptionKey : event.selectedOptionKey,
    selected,
    selectedDisposition,
    targetedAcquisition: evaluation.targetedAcquisition,
    before: evaluation.state.traitHistory,
    candidateContext: childCandidateContext,
    directTraitSetHistory: options.directTraitSetHistory ?? before,
    lifecyclePoint,
    sequence,
    ...(findingChronology === undefined ? {} : { findingChronology }),
  });
  // Cherished Heirloom's unequip moves the slotted Sash's armor into MinorArmorBoon.
  const rewardHistory =
    selectedDisposition?.kind === 'advanceCurrentKeepsake'
      ? creditItemArmor(
          branch.state.rewardHistory,
          silkenSashArmorTransferredOnAdvance(catalog, effectiveBranch.state.keepsakes),
        )
      : branch.state.rewardHistory;
  let settledBeforeChaos: RewardBranchState = Object.freeze({
    ...effectiveBranch,
    traitEvaluations,
    state: replaceSimulationTraitHistory(
      Object.freeze({
        ...effectiveBranch.state,
        rewardHistory,
        keepsakes,
      }),
      selectedChildren.traitHistory,
    ),
  });
  const hexSettlement =
    effectiveAuthored.kind === 'traits'
      ? settleSelectedHexTree(
          catalog,
          settledBeforeChaos,
          effectiveAuthored,
          selectedForIdentity?.traitKey,
          evaluation,
          mode.kind === 'frozenConcaveStoneSecondary',
          {
            traitAddress,
            lifecyclePoint,
            sequence,
            ...(findingChronology === undefined ? {} : { chronology: findingChronology }),
          },
        )
      : undefined;
  settledBeforeChaos = hexSettlement?.branch ?? settledBeforeChaos;
  settledBeforeChaos = maybeAddGodSent(catalog, settledBeforeChaos);
  const settledAfterKeepsakeAdvance = settleMoonBeamPathPoints(
    catalog,
    settledBeforeChaos,
    selectedDisposition,
    effectiveBranch.state.keepsakes.currentKey,
  );
  const blocked: BlockedChildChoice = {
    address: selectedChildren.blockedChild?.address,
    candidateContext: selectedChildren.blockedChild?.candidateContext,
  };
  return {
    settledBranch:
      mode.kind === 'frozenConcaveStoneSecondary'
        ? settledAfterKeepsakeAdvance
        : consumeChaosGodScreen(
            catalog,
            settledAfterKeepsakeAdvance,
            sequence,
            screenGiverKey(mode, effectiveAuthored),
          ),
    selected,
    traitAddress,
    childCandidateContext,
    blocked,
    findingEmissions: [...selectedChildren.findings, ...(hexSettlement?.findings ?? [])].map(
      regionEntryEmission,
    ),
  };
}

/** Concave Stone's residual settles as a frozen secondary acquisition of the same screen. */
function settleConcaveStoneSecondary(
  inputs: TraitAcquisitionInputs,
  generation: SimulationState,
  sourceTraitContext: TraitOfferSourceContext,
  authored: AuthoredTraitOfferTraits,
  effectiveAuthored: AuthoredTraitOfferTraits,
  evaluation: EvaluatedAuthoredOffer['evaluation'],
  selected: ReturnType<typeof settleSelectedOffer>,
) {
  const { catalog, reward, role, lifecyclePoint, sequence, findingChronology } = inputs;
  const { settledBranch, traitAddress, childCandidateContext } = selected;
  const findingEmissions: TraitFindingEmission[] = [];
  let blockedChildAddress = selected.blocked.address;
  let blockedChildCandidateContext = selected.blocked.candidateContext;
  let stoneBranch = settledBranch;
  const stone = prepareConcaveStoneSecondary(
    catalog,
    settledBranch,
    traitOwnerAddress(reward.origin),
    role,
    authored,
    effectiveAuthored,
    evaluation,
    selected.selected?.traitKey,
    Object.freeze({
      state: evaluation.state,
      generationState: generation,
      source: evaluation.source,
    }),
    lifecyclePoint,
    sequence,
    findingChronology,
  );
  findingEmissions.push(...stone.findings.map(regionEntryEmission));
  blockedChildAddress ??= stone.blockedChild?.address;
  blockedChildCandidateContext ??= stone.blockedChild?.candidateContext;
  if (stone.secondary !== undefined) {
    const secondarySettlement = applyTraitOfferForAcquisitionInternal(
      catalog,
      Object.freeze({
        ...settledBranch,
        state: Object.freeze({
          ...settledBranch.state,
          keepsakes: consumeConcaveStone(settledBranch.state.keepsakes),
        }),
      }),
      {
        origin: reward.origin,
        traitOffersByAcquisitionRole: Object.freeze({
          concaveStoneSecondary: stone.secondary.offer,
        }),
        offerBuild: reward.offerBuild,
      },
      'concaveStoneSecondary',
      lifecyclePoint,
      sequence,
      findingChronology,
      Object.freeze({
        mode: Object.freeze({
          kind: 'frozenConcaveStoneSecondary',
          sourceOptionKey: stone.secondary.sourceOptionKey,
          screenSource: sourceTraitContext,
          ...(traitAddress === undefined ? {} : { sourceTraitAddress: traitAddress }),
          ...(stone.secondary.levelResolution === undefined
            ? {}
            : { levelResolution: stone.secondary.levelResolution }),
        }),
      }),
    );
    // The residual's findings follow the Stone's in acquisition order.
    findingEmissions.push(...secondarySettlement.findingEmissions);
    stoneBranch = secondarySettlement.branch;
    blockedChildAddress ??= secondarySettlement.blockedChild?.address;
    // Residual children retain the outer offer's address. Their candidate
    // capability advances this source frontier through the primary selection.
    if (secondarySettlement.blockedChild !== undefined)
      blockedChildCandidateContext ??= childCandidateContext;
  }
  return {
    stoneBranch,
    blocked: { address: blockedChildAddress, candidateContext: blockedChildCandidateContext },
    findingEmissions,
  };
}

function applyTraitOfferForAcquisitionInternal(
  catalog: Catalog,
  reachedBranch: RewardBranchState,
  reward: TraitAcquisitionReward,
  role: string,
  lifecyclePoint: string,
  sequence: number,
  findingChronology?: FindingChronology,
  options: ApplyTraitOfferOptions = {},
  echoLastRunBoon?: EchoLastRunBoonSettlement,
): TraitOfferSettlementProduct {
  const inputs: TraitAcquisitionInputs = Object.freeze({
    catalog,
    reward,
    role,
    lifecyclePoint,
    sequence,
    findingChronology,
    mode: options.mode ?? Object.freeze({ kind: 'ordinary' as const }),
    options,
  });
  const findingEmissions: TraitFindingEmission[] = [];
  const { generation, earlierBuilds, inForce, branch } = openReachedOffer(inputs, reachedBranch);
  const settle = (product: SettledAcquisition): TraitOfferSettlementProduct =>
    Object.freeze({
      ...product,
      findingEmissions: Object.freeze(findingEmissions),
      evaluation: product.branch.traitEvaluations?.[reachedBranch.traitEvaluations?.length ?? 0],
      builds: Object.freeze([...earlierBuilds, generation]),
    });
  // Aspect of Selene routes a later Spell Drop directly to Path settlement.
  // The concrete acquisition retains its history identity; its base-spell child
  // stays absent and must neither block nor change trait history.
  if (
    reward.offer?.rewardType === 'SpellDrop' &&
    isAspectSpellDropDormant(catalog, branch.state.equipment.aspectKey) &&
    role === 'self'
  )
    return settle({ branch });
  const authored = reward.traitOffersByAcquisitionRole?.[role];
  const before = branch.state.traitHistory;
  const sourceTraitContext =
    inputs.mode.kind === 'frozenConcaveStoneSecondary'
      ? inputs.mode.screenSource
      : traitOfferBuildSource(reward.offerBuild, role, inForce);
  if (authored === null) {
    const missing = settleMissingOffer(inputs, branch, generation, sourceTraitContext);
    findingEmissions.push(...missing.findingEmissions);
    return settle(missing.settled);
  }
  // A Trial's after-combat screen is held for one god; taking the other on
  // entry leaves it for the wrong god, kept with its finding.
  const expectedGiver =
    authored === undefined || reward.offer === undefined || reward.takenPairRole === undefined
      ? undefined
      : traitGiverForAcquisitionRole(catalog, reward.offer, role, reward.takenPairRole);
  if (
    authored !== undefined &&
    expectedGiver !== undefined &&
    authored.giverKey !== expectedGiver
  ) {
    const changed = settleMissingOffer(
      inputs,
      branch,
      generation,
      sourceTraitContext,
      authored.giverKey,
    );
    findingEmissions.push(...changed.findingEmissions);
    return settle(changed.settled);
  }
  const { callingCard, effectiveAuthored, effectiveBranch } = applyCallingCard(
    inputs,
    branch,
    generation,
    authored,
    sourceTraitContext,
  );
  const levelResolution = settleLevelResolution(inputs, branch, generation, sourceTraitContext);
  if (levelResolution !== undefined) {
    findingEmissions.push(...levelResolution.findingEmissions);
    return settle(levelResolution.settled);
  }
  if (effectiveAuthored === undefined) return settle({ branch: effectiveBranch });
  const evaluated = evaluateAuthoredOffer(
    inputs,
    branch,
    effectiveBranch,
    generation,
    sourceTraitContext,
    authored,
    effectiveAuthored,
    callingCard,
    echoLastRunBoon,
  );
  findingEmissions.push(...evaluated.findingEmissions);
  const event = evaluated.applied.event;
  if (event === undefined)
    return settle(
      settleUnappliedOffer(
        inputs,
        branch,
        effectiveBranch,
        generation,
        before,
        effectiveAuthored,
        evaluated,
      ),
    );
  const selected = settleSelectedOffer(
    inputs,
    branch,
    effectiveBranch,
    generation,
    before,
    sourceTraitContext,
    effectiveAuthored,
    evaluated,
    event,
  );
  findingEmissions.push(...selected.findingEmissions);
  let settledBranch = selected.settledBranch;
  let blocked = selected.blocked;
  if (
    blocked.address === undefined &&
    authored?.kind === 'traits' &&
    effectiveAuthored.kind === 'traits' &&
    // A retained result on a giver that cannot proc stays a repairable child.
    (concaveStoneProcGiver(
      catalog.traitGivers.byKey[screenGiverKey(inputs.mode, effectiveAuthored)],
    ) ||
      authored.concaveStoneResult !== undefined)
  ) {
    const stone = settleConcaveStoneSecondary(
      inputs,
      generation,
      sourceTraitContext,
      authored,
      effectiveAuthored,
      evaluated.evaluation,
      selected,
    );
    findingEmissions.push(...stone.findingEmissions);
    settledBranch = stone.stoneBranch;
    blocked = stone.blocked;
  }
  const { evaluation } = evaluated;
  const completion =
    blocked.address === undefined &&
    inputs.mode.kind === 'ordinary' &&
    traitOfferGenerationLegal(evaluation) &&
    evaluation.targetedAcquisition.legal
      ? screenCompletion(catalog, reward.origin, effectiveAuthored.giverKey)
      : undefined;
  return settle({
    branch: settledBranch,
    ...(completion === undefined ? {} : { completion }),
    ...(blocked.address === undefined
      ? {}
      : {
          blockedChild: Object.freeze({
            address: blocked.address,
            branch: settledBranch,
            ...(blocked.candidateContext === undefined
              ? {}
              : { candidateContext: blocked.candidateContext }),
          }),
        }),
  });
}

export function applyTraitOfferForAcquisition(
  catalog: Catalog,
  branch: RewardBranchState,
  reward: TraitAcquisitionReward,
  role: string,
  lifecyclePoint: string,
  sequence: number,
  findingChronology?: FindingChronology,
  options: ApplyTraitOfferOptions = {},
): TraitOfferAcquisitionSettlement {
  const traitContext = traitOfferBuildSource(reward.offerBuild, role);
  const product = applyTraitOfferForAcquisitionInternal(
    catalog,
    branch,
    reward,
    role,
    lifecyclePoint,
    sequence,
    findingChronology,
    options,
  );
  const { evaluation } = product;
  const settlement = settlementOf(product);
  const findingEntries = reduceTraitFindingEmissions(product.findingEmissions);
  const complete = (
    result: Omit<TraitOfferAcquisitionSettlement, 'findingEntries'>,
  ): TraitOfferAcquisitionSettlement => Object.freeze({ ...result, findingEntries });
  const authored = reward.traitOffersByAcquisitionRole?.[role];
  // A missing authored screen is an incomplete reached frontier, not a closed
  // choice. Retain both one-use effects so the repaired screen receives them.
  if (authored === undefined || authored === null) return complete(settlement);
  const owner = traitOwnerAddress(reward.origin);
  const priorMutation =
    owner === undefined
      ? undefined
      : [...branch.state.traitHistory.events]
          .reverse()
          .find(
            (event) =>
              traitMutationChainRole(event) === 'chained' &&
              traitMutationGiver(event) === authored.giverKey &&
              sameTraitOccurrence(event.owner, owner),
          );
  const priorTraitMutations =
    priorMutation === undefined
      ? undefined
      : Object.freeze([
          Object.freeze({
            owner: priorMutation.owner,
            acquisitionRole: priorMutation.acquisitionRole,
          }),
        ]);
  // The close spends from the loot's flags, set by any of its builds, while the
  // charge is still held (UpgradeChoiceLogic.lua:1127-1142).
  // Each reroll is another build, at the state where the screen opened.
  const builds =
    rerolledScreenCount(authored) > 0 ? [...product.builds, branch.state] : product.builds;
  const marks = traitOfferSpendMarks(catalog, authored.giverKey, traitContext, builds);
  const consumesYarn = branch.state.stygianWell.yarnUses > 0 && marks.rarityBoosted;
  // A screen the game could not show keeps its Hymn for the repaired screen.
  const consumesHymn =
    limitedSwapUses(branch.state) > 0 &&
    marks.usesSwap &&
    evaluation !== undefined &&
    traitOfferGenerationLegal(evaluation);
  const tagged = withScreenSpend(branch, settlement.branch, {
    hymn: consumesHymn,
    yarn: consumesYarn,
    ordinary: ordinarySpent(branch.state.traitHistory, settlement.branch.state.traitHistory),
  });
  const spentBranch =
    !consumesYarn && !consumesHymn
      ? tagged
      : Object.freeze({
          ...tagged,
          state: Object.freeze({
            ...tagged.state,
            stygianWell: Object.freeze({
              ...tagged.state.stygianWell,
              ...(consumesYarn
                ? { yarnUses: Math.max(0, tagged.state.stygianWell.yarnUses - 1) }
                : {}),
              ...(consumesHymn
                ? { hymnUses: Math.max(0, tagged.state.stygianWell.hymnUses - 1) }
                : {}),
            }),
          }),
        });
  const blockedChild = settlement.blockedChild;
  // The screen's rerolls happen before its final rows are chosen.
  const screenOwner = owner === undefined ? undefined : createTraitOfferAddress(owner, role);
  const rerolled =
    screenOwner === undefined
      ? undefined
      : settleScreenRerolls(
          catalog,
          spentBranch,
          rerolledScreenCount(authored),
          screenOwner,
          sequence,
          findingChronology,
        );
  // A reroll the game refuses leaves the screen open: nothing on it settles and
  // the walk stops there, keeping the screen's evaluation for its repair.
  if (
    screenOwner !== undefined &&
    (rerolled?.blocked === true || rerollRefused(findingEntries, screenOwner))
  ) {
    const region = ownerRegion(screenOwner);
    const checkpoint = Object.freeze({
      ...branch,
      ...(settlement.branch.traitEvaluations === undefined
        ? {}
        : { traitEvaluations: settlement.branch.traitEvaluations }),
    });
    return Object.freeze({
      branch: checkpoint,
      blockedChild: Object.freeze({ address: screenOwner, branch: checkpoint }),
      ...(settlement.candidateContact === undefined
        ? {}
        : { candidateContact: settlement.candidateContact }),
      findingEntries: Object.freeze([
        ...findingEntries.filter((entry) => entry.atomicRegion === region),
        ...(rerolled?.findings ?? []),
      ]),
    });
  }
  const completed = complete({
    ...settlement,
    ...(priorTraitMutations === undefined ? {} : { priorTraitMutations }),
    branch: rerolled?.branch ?? spentBranch,
    ...(blockedChild === undefined || blockedChild.branch !== settlement.branch
      ? {}
      : { blockedChild: Object.freeze({ ...blockedChild, branch: tagged }) }),
  });
  return rerolled === undefined || rerolled.findings.length === 0
    ? completed
    : Object.freeze({
        ...completed,
        findingEntries: Object.freeze([...completed.findingEntries, ...rerolled.findings]),
      });
}

/** Whether the screen's own evaluation found a reroll with nothing left to show. */
function rerollRefused(
  entries: readonly FindingRegionEntry[],
  screenOwner: TraitOfferAddress,
): boolean {
  const key = semanticAddressKey(screenOwner);
  return entries.some(
    (entry) =>
      entry.finding.code === 'screenRerollUnavailable' &&
      semanticAddressKey(entry.finding.origin) === key,
  );
}

/** Whether this screen used one Ordinary curse use, read from the settled history. */
function ordinarySpent(before: TraitHistoryState, after: TraitHistoryState): boolean {
  return before.activeChaosCurses.some(
    (curse) =>
      curse.semanticTag === 'Ordinary' &&
      !after.activeChaosCurses.some(
        (later) =>
          later.acquisitionIdentity === curse.acquisitionIdentity &&
          later.remaining === curse.remaining,
      ),
  );
}

/** Records this screen's one-use spends on the evaluation it appended. */
function withScreenSpend(
  reached: RewardBranchState,
  settled: RewardBranchState,
  screenSpend: TraitScreenSpend,
): RewardBranchState {
  const index = reached.traitEvaluations?.length ?? 0;
  const evaluations = settled.traitEvaluations;
  const evaluation = evaluations?.[index];
  if (evaluations === undefined || evaluation === undefined) return settled;
  return Object.freeze({
    ...settled,
    traitEvaluations: Object.freeze(
      evaluations.map((entry, entryIndex) =>
        entryIndex === index ? Object.freeze({ ...evaluation, screenSpend }) : entry,
      ),
    ),
  });
}

function applyEchoLastRunBoonForAcquisition(
  catalog: Catalog,
  branch: RewardBranchState,
  address: EchoLastRunBoonAddress,
  screenGiverKey: string,
  offer: AuthoredTraitOfferTraits,
  outcome: EchoLastRunBoonOutcome,
  offerBuild: TraitOfferBuild,
  lifecyclePoint: string,
  sequence: number,
  findingChronology?: FindingChronology,
): TraitOfferAcquisitionSettlement {
  const product = applyTraitOfferForAcquisitionInternal(
    catalog,
    branch,
    {
      origin: address,
      traitOffersByAcquisitionRole: Object.freeze({ echoLastRunSelection: offer }),
      offerBuild,
    },
    'echoLastRunSelection',
    lifecyclePoint,
    sequence,
    findingChronology,
    Object.freeze({ mode: Object.freeze({ kind: 'direct' as const, screenGiverKey }) }),
    Object.freeze({ address, outcome }),
  );
  const settlement = settlementOf(product);
  // The nested acquisition is edited atomically through its Echo choice owner;
  // its internal one-row offer is not an independently authored trait screen.
  return Object.freeze({
    ...settlement,
    ...(settlement.blockedChild === undefined
      ? {}
      : {
          blockedChild: Object.freeze({ ...settlement.blockedChild, address }),
        }),
    findingEntries: Object.freeze(
      reduceTraitFindingEmissions(product.findingEmissions).map((entry) =>
        Object.freeze({
          ...entry,
          finding: Object.freeze({ ...entry.finding, origin: address }),
          atomicRegion: ownerRegion(address),
        }),
      ),
    ),
  });
}

function traitOwnerAddress(origin: SemanticAddress): TraitOfferOwnerAddress | undefined {
  switch (origin.kind) {
    case 'incomingReward':
    case 'localReward':
    case 'rewardWheelOffer':
    case 'shopOffer':
    case 'infernalContractPedestal':
      return origin;
    case 'encounterPhase':
    case 'gorgonPhase':
      return origin;
    case 'acquisitionEntry':
      return origin;
    case 'echoLastRunBoon':
      return origin.trait.owner;
    default:
      return undefined;
  }
}

/** Whether two owners belong to the same room: equal route, biome and occurrence. */
function sameTraitOccurrence(left: SemanticAddress, right: SemanticAddress): boolean {
  const leftRoom = traitOfferRoomKey(left);
  return leftRoom !== undefined && leftRoom === traitOfferRoomKey(right);
}

export interface EncounterTraitOfferSettlement {
  readonly branch: RewardBranchState;
  /** Complete encounter-owned finding emissions; callers merge them by region and chronology. */
  readonly findingEntries: readonly FindingRegionEntry[];
  /** Exact post-outer/pre-effect branch retained when an authored child blocks settlement. */
  readonly blockedChild?: ReachedTraitChildCheckpoint;
  /** Exact invalid outer-offer contact retained independently of later branch survival. */
  readonly candidateContact?: ReachedTraitOfferCandidateContact;
  /** Whether this screen settled completely and rebuilt the room's unopened loot. */
  readonly screenCompleted: boolean;
}

function withBoonRarityFacts(
  catalog: Catalog,
  generation: SimulationState,
  source: ResolvedTraitOfferSource,
): ResolvedTraitOfferSource {
  return source.resolvedProviderKey === undefined
    ? source
    : resolveTraitOfferSource(catalog, generation, source.resolvedProviderKey, source);
}

/** One settled encounter offer before its screen completion is published. */
interface EncounterOfferResult {
  readonly branch: RewardBranchState;
  readonly findingEmissions: readonly TraitFindingEmission[];
  readonly blockedChild: ReachedTraitChildCheckpoint | undefined;
  readonly candidateContact: ReachedTraitOfferCandidateContact | undefined;
  readonly completion: TraitOfferScreenCompletion | undefined;
}

/** A selected encounter trait row applied to the pre-choice branch, before its child settles. */
interface AppliedEncounterSelection {
  readonly catalog: Catalog;
  /** The pre-choice branch. */
  readonly branch: RewardBranchState;
  readonly offer: AuthoredTraitOfferTraits;
  readonly selected: AuthoredTraitOfferTraits['options'][number] | undefined;
  readonly owner: TraitOfferAddress;
  readonly acquisitionRole: string;
  readonly lifecyclePoint: string;
  readonly sequence: number;
  readonly findingChronology: FindingChronology | undefined;
  readonly routedTraitContext: TraitOfferSourceContext;
  readonly applied: RewardBranchState;
  readonly appliedEmissions: readonly TraitFindingEmission[];
  /** The applied acquisition's own blocked child, which a later child does not displace. */
  readonly appliedBlockedChild: ReachedTraitChildCheckpoint | undefined;
}

/** A child disposition's settled branch; a rejected child replaces any earlier blocked child. */
interface EncounterChildResult {
  readonly branch: RewardBranchState;
  readonly findingEmissions: readonly TraitFindingEmission[];
  readonly blockedChild: ReachedTraitChildCheckpoint | undefined;
}

function acceptApplied(
  selection: AppliedEncounterSelection,
  branch: RewardBranchState = selection.applied,
): EncounterChildResult {
  return {
    branch,
    findingEmissions: selection.appliedEmissions,
    blockedChild: selection.appliedBlockedChild,
  };
}

function rejectEncounterChild(
  selection: AppliedEncounterSelection,
  address: SemanticAddress,
  findingEmissions: readonly TraitFindingEmission[],
  code: TraitFindingCode,
  traitKey: string | undefined,
  detail?: string,
): EncounterChildResult {
  const { applied, lifecyclePoint, sequence, findingChronology } = selection;
  return {
    branch: applied,
    blockedChild: Object.freeze({ address, branch: applied }),
    findingEmissions: [
      ...findingEmissions,
      traitChildFindingEmission(
        address,
        lifecyclePoint,
        sequence,
        code,
        traitKey,
        detail,
        findingChronology,
      ),
    ],
  };
}

/** Circe's offer findings stay provisional until its child is valid; a rejection drops them. */
function settleCirce(
  selection: AppliedEncounterSelection,
  disposition: Extract<TraitSelectedDisposition, { readonly kind: 'circe' }>,
  selected: NonNullable<AppliedEncounterSelection['selected']>,
): EncounterChildResult {
  const { catalog, branch, offer, owner, sequence, applied } = selection;
  if (applied.state.traitHistory === branch.state.traitHistory) return acceptApplied(selection);
  const resolution = selected.circeResolution;
  const acquisitionOrdinal = branch.state.reached.routePosition.ordinal;
  const rejection = assessCirceChild(catalog, branch, disposition, resolution, acquisitionOrdinal);
  if (rejection !== undefined)
    return rejectEncounterChild(
      selection,
      createCirceResolutionAddress(owner, offer.selectedOptionKey),
      [],
      rejection.code,
      selected.traitKey,
      rejection.detail,
    );
  return acceptApplied(
    selection,
    settleValidatedCirceChild(
      catalog,
      applied,
      disposition,
      resolution,
      owner,
      sequence,
      acquisitionOrdinal,
    ),
  );
}

/** Echo's Boon Boon Boon settles its nested last-run offer through the Echo choice owner. */
function settleEchoLastRunBoon(
  selection: AppliedEncounterSelection,
  selected: NonNullable<AppliedEncounterSelection['selected']>,
): EncounterChildResult {
  const { catalog, branch, offer, owner, lifecyclePoint, sequence, findingChronology, applied } =
    selection;
  const address = createEchoLastRunBoonAddress(owner, offer.selectedOptionKey);
  const childAssessment = assessEchoBoonChild(
    catalog,
    replaceSimulationTraitHistory(branch.state, branch.state.traitHistory),
    selection.routedTraitContext,
    selected.echoLastRunBoon,
  );
  if (childAssessment.kind === 'rejected')
    return rejectEncounterChild(
      selection,
      address,
      selection.appliedEmissions,
      childAssessment.rejection.code,
      selected.traitKey,
      childAssessment.rejection.detail,
    );
  const { offer: nestedOffer, outcome, lootHistorySource } = childAssessment;
  const rewardHistory =
    lootHistorySource === undefined
      ? applied.state.rewardHistory
      : recordLootTypeHistorySource(applied.state.rewardHistory, lootHistorySource);
  const sourceApplied = Object.freeze({
    ...applied,
    state: Object.freeze({ ...applied.state, rewardHistory: rewardHistory }),
  });
  const nestedSettlement = applyEchoLastRunBoonForAcquisition(
    catalog,
    sourceApplied,
    address,
    offer.giverKey,
    nestedOffer,
    outcome,
    // Echo's own menus carry `IgnoreStackBoost`; its LastReward copy is a fresh provider loot.
    Object.freeze({
      source: Object.freeze({
        freshRarityOverride: outcome.effectiveRarity,
        ordinarySlotReplacement: 'forbidden' as const,
        stackBoostsSuppressed: true,
      }),
    }),
    lifecyclePoint,
    sequence,
    findingChronology,
  );
  const findingEmissions = [
    ...selection.appliedEmissions,
    ...entryEmissions(nestedSettlement.findingEntries),
  ];
  const nested = nestedSettlement.branch;
  if (nested.state.traitHistory === applied.state.traitHistory)
    return rejectEncounterChild(
      selection,
      address,
      findingEmissions,
      'echoLastRunBoonOptionUnavailable',
      selected.traitKey,
    );
  return {
    branch: nested,
    findingEmissions,
    blockedChild: selection.appliedBlockedChild ?? nestedSettlement.blockedChild,
  };
}

/** Echo's Pom of Power settles its authored target from the pre-choice greatest-level domain. */
function settleEchoPom(
  selection: AppliedEncounterSelection,
  selected: NonNullable<AppliedEncounterSelection['selected']>,
  appliedTraitHistory: TraitHistoryState,
): EncounterChildResult {
  const { catalog, branch, offer, owner, acquisitionRole, lifecyclePoint, sequence, applied } =
    selection;
  const preChoiceTraitHistory = branch.state.traitHistory;
  const address = createEchoPomTargetAddress(owner, offer.selectedOptionKey);
  const domain = echoPomGreatestLevelTraitKeys(catalog, preChoiceTraitHistory);
  const target = selected.echoPomTarget;
  const reject = (code: TraitFindingCode, detail?: string) =>
    rejectEncounterChild(
      selection,
      address,
      selection.appliedEmissions,
      code,
      selected.traitKey,
      detail,
    );
  if (!('echoPomTarget' in selected)) return reject('echoPomTargetMissing');
  if (target === null)
    return domain.length === 0
      ? acceptApplied(selection)
      : reject('echoPomNoTargetUnavailable', domain.join(','));
  if (target === undefined || !domain.includes(target))
    return reject('echoPomTargetUnavailable', target);
  const settled = settleEchoPomChild(
    catalog,
    applied,
    appliedTraitHistory,
    preChoiceTraitHistory,
    address,
    acquisitionRole,
    sequence,
    lifecyclePoint,
    selected.traitKey,
    target,
  );
  return settled === undefined
    ? reject('echoPomTargetUnavailable', target)
    : acceptApplied(selection, settled);
}

/** Applies a selected trait row, then settles the child its disposition authors. */
function settleTraitsEncounterOffer(
  catalog: Catalog,
  branch: RewardBranchState,
  origin: SemanticAddress,
  offer: AuthoredTraitOfferTraits,
  acquisitionRole: string,
  lifecyclePoint: string,
  sequence: number,
  findingChronology: FindingChronology | undefined,
  routedBuild: TraitOfferBuild,
  directTraitSetHistory: TraitHistoryState | undefined,
): EncounterOfferResult {
  const selected = offer.options[optionIndex(offer.selectedOptionKey)];
  const disposition =
    selected === undefined
      ? undefined
      : catalog.traits.byKey[selected.traitKey]?.selectedDisposition;
  // Record the exact pre-effect frontier before validating any authored child.
  const appliedSettlement = applyTraitOfferForAcquisition(
    catalog,
    branch,
    {
      origin,
      traitOffersByAcquisitionRole: Object.freeze({ [acquisitionRole]: offer }),
      offerBuild: routedBuild,
    },
    acquisitionRole,
    lifecyclePoint,
    sequence,
    findingChronology,
    directTraitSetHistory === undefined ? {} : { directTraitSetHistory },
  );
  const applied = appliedSettlement.branch;
  const selection: AppliedEncounterSelection = Object.freeze({
    catalog,
    branch,
    offer,
    selected,
    owner: createTraitOfferAddress(origin as TraitOfferOwnerAddress, acquisitionRole),
    acquisitionRole,
    lifecyclePoint,
    sequence,
    findingChronology,
    routedTraitContext: traitOfferBuildSource(routedBuild, acquisitionRole),
    applied,
    appliedEmissions: entryEmissions(appliedSettlement.findingEntries),
    appliedBlockedChild: appliedSettlement.blockedChild,
  });
  const choiceApplied =
    applied.state.traitHistory !== undefined &&
    applied.state.traitHistory !== branch.state.traitHistory;
  // A screen blocked at its own offer applied no selection, so no child settles.
  const screenBlocked =
    appliedSettlement.blockedChild !== undefined &&
    semanticAddressKey(appliedSettlement.blockedChild.address) ===
      semanticAddressKey(selection.owner);
  const child: EncounterChildResult = screenBlocked
    ? acceptApplied(selection)
    : disposition?.kind === 'circe' && selected !== undefined
      ? settleCirce(selection, disposition, selected)
      : disposition?.kind === 'echo' &&
          disposition.effect === 'lastRunBoon' &&
          selected !== undefined &&
          choiceApplied
        ? settleEchoLastRunBoon(selection, selected)
        : disposition?.kind === 'echo' &&
            disposition.effect === 'doubleLevel' &&
            selected !== undefined &&
            choiceApplied
          ? settleEchoPom(selection, selected, applied.state.traitHistory)
          : acceptApplied(selection);
  return {
    ...child,
    candidateContact: appliedSettlement.candidateContact,
    completion: appliedSettlement.completion,
  };
}

/** Settles one encounter-local trait offer and returns its exact child checkpoint when blocked. */
export function settleEncounterTraitOffer(
  catalog: Catalog,
  branch: RewardBranchState,
  origin: SemanticAddress,
  offer: AuthoredTraitOffer | null,
  sequence: number,
  lifecyclePoint: string,
  findingChronology?: FindingChronology,
  acquisitionRole = 'selection',
  encounterBuild: TraitOfferBuild = Object.freeze({}),
  directTraitSetHistory?: TraitHistoryState,
  unresolvedProviderKey?: string,
): EncounterTraitOfferSettlement {
  const providerKey = offer?.giverKey ?? unresolvedProviderKey;
  if (providerKey === undefined)
    throw new Error('encounter trait offer settlement requires its known provider');
  const routedBuild: TraitOfferBuild = Object.freeze({
    ...encounterBuild,
    source: Object.freeze({ ...encounterBuild.source, providerKey }),
  });
  if (offer === null) {
    const settlement = applyTraitOfferForAcquisition(
      catalog,
      branch,
      {
        origin,
        traitOffersByAcquisitionRole: Object.freeze({ [acquisitionRole]: null }),
        offerBuild: routedBuild,
      },
      acquisitionRole,
      lifecyclePoint,
      sequence,
      findingChronology,
    );
    return Object.freeze({
      ...settlement,
      screenCompleted: false,
    });
  }
  const result: EncounterOfferResult =
    offer.kind === 'traits'
      ? settleTraitsEncounterOffer(
          catalog,
          branch,
          origin,
          offer,
          acquisitionRole,
          lifecyclePoint,
          sequence,
          findingChronology,
          routedBuild,
          directTraitSetHistory,
        )
      : (() => {
          // Gold and Chaos screens have no authored child; only a refused reroll blocks them.
          const settlement = applyTraitOfferForAcquisition(
            catalog,
            branch,
            {
              origin,
              traitOffersByAcquisitionRole: Object.freeze({ [acquisitionRole]: offer }),
              offerBuild: routedBuild,
            },
            acquisitionRole,
            lifecyclePoint,
            sequence,
            findingChronology,
          );
          return {
            branch: settlement.branch,
            findingEmissions: entryEmissions(settlement.findingEntries),
            blockedChild: settlement.blockedChild,
            candidateContact: settlement.candidateContact,
            completion: settlement.completion,
          };
        })();
  const { blockedChild, candidateContact } = result;
  const published = blockedChild === undefined ? result.completion : undefined;
  return Object.freeze({
    branch: publishTraitOfferScreenCompletion(result.branch, published),
    findingEntries: reduceTraitFindingEmissions(result.findingEmissions),
    ...(blockedChild === undefined ? {} : { blockedChild }),
    ...(candidateContact === undefined ? {} : { candidateContact }),
    screenCompleted: published !== undefined,
  });
}

function traitChildFindingEmission(
  origin: SemanticAddress,
  lifecyclePoint: string,
  sequence: number,
  code: TraitFindingCode,
  traitKey: string | undefined,
  detail?: string,
  findingChronology?: FindingChronology,
): TraitFindingEmission {
  return regionEntryEmission(
    createTraitChildFindingEntry(
      origin,
      lifecyclePoint,
      sequence,
      code,
      traitKey,
      detail,
      findingChronology ?? Object.freeze({ kind: 'history', sequence, boundary: 'at' }),
    ),
  );
}

function traitFindingEmission(
  owner: TraitOfferOwnerAddress,
  acquisitionRole: string,
  lifecyclePoint: string,
  sequence: number,
  code: TraitFindingCode,
  traitKey: string | undefined,
  detail?: string,
  requirementTraitKeys?: readonly string[],
  findingChronology?: FindingChronology,
  actionIndex?: number,
  optionKey?: string,
  /** The rerolled-away screen's tab index; absent for the final screen. */
  screen?: number,
): TraitFindingEmission {
  return traitOwnerFindingEmission(
    owner,
    acquisitionRole,
    sequence,
    code,
    Object.freeze({
      acquisitionRole,
      lifecyclePoint,
      ...(traitKey === undefined ? {} : { traitKey }),
      ...(detail === undefined ? {} : { detail }),
      ...(requirementTraitKeys === undefined ? {} : { requirementTraitKeys }),
      ...(actionIndex === undefined ? {} : { actionIndex }),
      ...(optionKey === undefined ? {} : { optionKey }),
      ...(screen === undefined ? {} : { screen }),
    }),
    findingChronology,
  );
}

/** A screen the game cannot show carries its cause's keys and rarity facts as evidence. */
function generationFindingEmission(
  owner: TraitOfferOwnerAddress,
  acquisitionRole: string,
  lifecyclePoint: string,
  sequence: number,
  finding: InitialOfferFinding,
  findingChronology: FindingChronology | undefined,
  /** The rerolled-away screen's tab index; absent for the final screen. */
  screen?: number,
): TraitFindingEmission {
  const { code, ...cause } = finding;
  return traitOwnerFindingEmission(
    owner,
    acquisitionRole,
    sequence,
    code,
    Object.freeze({
      acquisitionRole,
      lifecyclePoint,
      ...cause,
      ...(screen === undefined ? {} : { screen }),
    }),
    findingChronology,
  );
}

function traitOwnerFindingEmission(
  owner: TraitOfferOwnerAddress,
  acquisitionRole: string,
  sequence: number,
  code: TraitFindingCode | 'screenRerollUnavailable',
  evidence: SemanticFinding['evidence'],
  findingChronology?: FindingChronology,
): TraitFindingEmission {
  const origin = createTraitOfferAddress(owner, acquisitionRole);
  const value: SemanticFinding = Object.freeze({
    code,
    phase: 'rewardGeneration',
    origin,
    evidence,
  });
  return Object.freeze({
    finding: value,
    region: ownerRegion(origin),
    chronology: findingChronology ?? Object.freeze({ kind: 'history', sequence, boundary: 'at' }),
  });
}
