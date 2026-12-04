import { replaceSimulationTraitHistory } from '../state/transitions';
import type { Catalog } from '../../catalog-schema';
import {
  createLevelResolutionAddress,
  type TraitOfferOwnerAddress,
} from '../../authored-project/addresses';
import type { AuthoredLevelResolution } from '../../authored-project/traits/state';
import { levelResolutionEffectFor } from '../../reward-kernel/level-effects';
import type { CanonicalResolvedIncomingReward } from '../materialization';
import { ownerRegion, type FindingChronology, type FindingRegionEntry } from '../finding-regions';
import {
  evaluateReachedLevelResolution,
  foldTraitHistoryEvents,
  rerolledLevelScreenFindings,
  recordReachedLevelResolution,
  pomEligibleTargetKeys,
  pomScreenTargetKeys,
  type TraitOfferSourceContext,
} from '../traits';
import type { SimulationState } from '../state/model';
import type { RewardBranchState } from './branch-primitives';
import { addRewardFinding } from './findings';
import { settleScreenRerolls } from './screen-rerolls';
import { rerolledScreenCount } from '../../authored-project/screen-rerolls';

export interface LevelResolutionSettlementInput {
  readonly catalog: Catalog;
  readonly branch: RewardBranchState;
  readonly reward: {
    readonly offer?: CanonicalResolvedIncomingReward['offer'];
    readonly producerKind?: CanonicalResolvedIncomingReward['producerKind'];
    readonly producerLifecycleKey?: string;
  };
  /** The state the Pom's options were built from. */
  readonly generation: SimulationState;
  /** What the build of the Pom's loot read from its room and itself. */
  readonly source: TraitOfferSourceContext;
  readonly owner: TraitOfferOwnerAddress | undefined;
  readonly role: string;
  readonly authoredLevelResolution: AuthoredLevelResolution | undefined;
  readonly lifecyclePoint: string;
  readonly sequence: number;
  readonly findingChronology?: FindingChronology;
}

export interface LevelResolutionSettlementProduct {
  readonly branch: RewardBranchState;
  readonly findingEntries: readonly FindingRegionEntry[];
  /** A reroll the game refuses left the Pom screen open; nothing on it settled. */
  readonly blocked?: true;
  /** The Pom's loot is `RarityBoosted`, so its screen's close spends Yarn. */
  readonly rarityBoosted?: true;
}

/**
 * Resolves one declaration-owned level effect with its source-time generation
 * history and current-time application history kept deliberately distinct.
 */
export function settleReachedLevelResolution(
  input: LevelResolutionSettlementInput,
): LevelResolutionSettlementProduct | undefined {
  const {
    catalog,
    branch,
    reward,
    owner,
    role,
    authoredLevelResolution,
    lifecyclePoint,
    sequence,
    generation,
    source,
  } = input;
  if (reward.offer === undefined || reward.producerLifecycleKey === undefined) return undefined;
  const effect = levelResolutionEffectFor(
    catalog.rewards,
    reward.offer,
    {
      kind: reward.producerKind === 'shop' ? 'shopProfile' : 'producerLifecycle',
      key: reward.producerLifecycleKey,
    },
    role,
    branch.state.reached.routePosition.routeKey,
  );
  if (effect === undefined) return undefined;
  if (owner === undefined) return Object.freeze({ branch, findingEntries: Object.freeze([]) });

  const address = createLevelResolutionAddress(owner, role);
  // A missing child is still a reached, incomplete declaration-owned Pom.
  // Do not let malformed legacy/project state silently bypass the effect.
  const levelResolution =
    authoredLevelResolution ??
    (effect.kind === 'visibleChoice'
      ? { kind: 'choice' as const, offeredTraitKeys: Object.freeze([]), selectedTraitKey: null }
      : { kind: 'random' as const, targetTraitKey: null });
  const before = branch.state.traitHistory;
  const generationBefore = generation.traitHistory;
  // A Pom screen applies the game's eligibility to its targets; a random level does not.
  const eligibleTargetKeys =
    effect.kind === 'visibleChoice'
      ? pomScreenTargetKeys(catalog, generation, source)
      : pomEligibleTargetKeys(catalog, generationBefore);
  const evaluation = evaluateReachedLevelResolution(
    address,
    levelResolution,
    effect.levelCount,
    generationBefore,
    eligibleTargetKeys,
    branch.levelResolutionEvaluations?.length ?? 0,
    effect.kind === 'visibleChoice' ? 'choice' : 'random',
    effect.kind === 'randomTargetIfAvailable',
  );
  const generated = recordReachedLevelResolution(
    catalog,
    address,
    levelResolution,
    effect.levelCount,
    generationBefore,
    eligibleTargetKeys,
    sequence,
    lifecyclePoint,
    effect.kind === 'visibleChoice' ? 'choice' : 'random',
    effect.kind === 'randomTargetIfAvailable',
  );
  const generatedEvent = generated.event;
  const currentTarget =
    levelResolution.kind === 'choice'
      ? levelResolution.selectedTraitKey
      : levelResolution.targetTraitKey;
  const currentEquipped = currentTarget === null ? undefined : before.equippedTraits[currentTarget];
  const appliedHistory =
    generatedEvent === undefined || currentTarget === null || currentEquipped?.level === undefined
      ? before
      : foldTraitHistoryEvents(catalog, [
          ...before.events,
          Object.freeze({
            ...generatedEvent,
            oldLevel: currentEquipped.level,
            newLevel: currentEquipped.level + effect.levelCount,
          }),
        ]);
  const localFindings = new Map<string, FindingRegionEntry>();
  if (evaluation.findings.length > 0) {
    const codeByFinding = {
      missingTarget: 'missingPomTarget',
      wrongOfferCount: 'pomWrongOfferCount',
      duplicateTargets: 'pomWrongOfferCount',
      selectedTargetNotOffered: 'pomSelectedTargetNotOffered',
      targetUnavailable: 'pomTargetUnavailable',
      kindMismatch: 'pomTargetUnavailable',
    } as const;
    for (const finding of evaluation.findings) {
      addRewardFinding(
        localFindings,
        Object.freeze({
          code: codeByFinding[finding],
          phase: 'rewardGeneration',
          origin: evaluation.address,
          evidence: Object.freeze({
            acquisitionRole: role,
            lifecyclePoint,
            levelCount: effect.levelCount,
          }),
        }),
        ownerRegion(evaluation.address),
        input.findingChronology ?? Object.freeze({ kind: 'history', sequence, boundary: 'at' }),
        evaluation,
      );
    }
  }
  const rerolledFindings = rerolledLevelScreenFindings(levelResolution, eligibleTargetKeys);
  for (const finding of rerolledFindings)
    addRewardFinding(
      localFindings,
      Object.freeze({
        code: finding.code,
        phase: 'rewardGeneration',
        origin: evaluation.address,
        evidence: Object.freeze({
          acquisitionRole: role,
          lifecyclePoint,
          levelCount: effect.levelCount,
          ...(finding.screen === undefined ? {} : { screen: finding.screen }),
          ...(finding.reason === undefined ? {} : { reason: finding.reason }),
        }),
      }),
      ownerRegion(evaluation.address),
      input.findingChronology ?? Object.freeze({ kind: 'history', sequence, boundary: 'at' }),
      evaluation,
    );
  // The Pom screen's rerolls happen before its final rows are chosen.
  const rerolled = settleScreenRerolls(
    catalog,
    branch,
    levelResolution.kind === 'choice' ? rerolledScreenCount(levelResolution) : undefined,
    address,
    sequence,
    input.findingChronology,
  );
  const evaluated = Object.freeze({
    ...branch,
    levelResolutionEvaluations: Object.freeze([
      ...(branch.levelResolutionEvaluations ?? []),
      evaluation,
    ]),
  });
  if (
    rerolled.blocked ||
    rerolledFindings.some((finding) => finding.code === 'screenRerollUnavailable')
  )
    return Object.freeze({
      branch: evaluated,
      findingEntries: Object.freeze([...localFindings.values(), ...rerolled.findings]),
      blocked: true,
    });
  // The first-run room forces every loot Common (RoomLogic.lua:2095).
  const rarityBoosted =
    effect.kind === 'visibleChoice' &&
    effect.rarityBoosted === true &&
    source.firstRunTraitKeys === undefined;
  return Object.freeze({
    branch: Object.freeze({
      ...evaluated,
      state: replaceSimulationTraitHistory(rerolled.branch.state, appliedHistory),
    }),
    findingEntries: Object.freeze([...localFindings.values(), ...rerolled.findings]),
    ...(rarityBoosted ? { rarityBoosted: true as const } : {}),
  });
}
