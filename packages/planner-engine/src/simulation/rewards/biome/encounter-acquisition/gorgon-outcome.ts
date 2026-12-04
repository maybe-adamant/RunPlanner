import type { Catalog, TraitRarity } from '../../../../catalog-schema';
import {
  createBiomeAddress,
  createEncounterPhaseAddress,
  createGorgonPhaseAddress,
  semanticAddressKey,
} from '../../../../authored-project/addresses';
import type { HistoryEvent, ProgressiveRoomHistoryViews } from '../../../history';
import type { CanonicalAuthoredRoom } from '../../../materialization';
import {
  assessGorgonEligibility,
  expirePendingGorgon,
  gorgonSourceRarityOverride,
  pendingGorgonRarityLevel,
} from '../../../keepsakes/encounter-effects';
import { deriveBoonRarityLedger } from '../../../traits/rarity';
import { traitOfferBuildSource, type RoomOfferFacts } from '../../../traits/offer-build';
import { ownerRegion } from '../../../finding-regions';
import {
  boonRarityFactsForOffer,
  offerGenerationAdjustedGiverSource,
} from '../../../traits/offers';

import { mapReached, type RewardBranchState } from '../../branch-primitives';
import type { GorgonPhaseCandidateSupport } from '../../model';
import type { LifecycleFinding } from '../lifecycle-transitions/types';

export interface GorgonOutcomeTransition {
  readonly branch: RewardBranchState | undefined;
  readonly candidate:
    { readonly key: string; readonly value: GorgonPhaseCandidateSupport } | undefined;
  readonly eligiblePhaseKey: string | undefined;
  readonly findings: readonly LifecycleFinding[];
}

export function resolveGorgonCandidateRarity(inputs: {
  readonly catalog: Catalog;
  readonly branch: RewardBranchState | undefined;
  readonly providerKey: string;
  readonly rarityLevel: NonNullable<GorgonPhaseCandidateSupport['rarityLevel']>;
  readonly room: RoomOfferFacts;
}): TraitRarity | undefined {
  const sourceOverride = gorgonSourceRarityOverride(inputs.rarityLevel);
  const suppressTemporaryBoonRarity = inputs.rarityLevel > 1;
  const { branch } = inputs;
  if (branch === undefined) return undefined;
  const context = offerGenerationAdjustedGiverSource(
    inputs.catalog,
    branch.state,
    inputs.providerKey,
    traitOfferBuildSource(
      Object.freeze({
        room: inputs.room,
        source: Object.freeze({
          providerKey: inputs.providerKey,
          itemOverride: sourceOverride,
          roomFactsRead: ['boonRarityOverride'] as const,
          ...(suppressTemporaryBoonRarity ? { suppressTemporaryBoonRarity: true } : {}),
        }),
      }),
      false,
    ),
  );
  const facts = boonRarityFactsForOffer(inputs.catalog, branch.state, context);
  return (
    context.freshRarityOverride ??
    (facts === undefined
      ? undefined
      : deriveBoonRarityLedger(facts, ['Common', 'Rare', 'Epic', 'Heroic'])
          .possibleFreshRarities[0])
  );
}

/**
 * Evaluates the additive Gorgon condition at the fight's outcome, its
 * completion; a Fig Leaf skip, settled at the start, leaves it ineligible.
 */
export function applyGorgonOutcomeTransition(inputs: {
  readonly catalog: Catalog;
  readonly event: Pick<
    Extract<HistoryEvent, { readonly kind: 'encounterCompleted' }>,
    'origin' | 'phaseKey' | 'sequence' | 'execution'
  > & { readonly encounterKey: string };
  readonly room: CanonicalAuthoredRoom | undefined;
  readonly view: ProgressiveRoomHistoryViews | undefined;
  readonly branch: RewardBranchState | undefined;
  readonly evaluationBlocked: boolean;
}): GorgonOutcomeTransition {
  const { catalog, event, room, view } = inputs;
  const phase = room?.encounterPhases.find((candidate) => candidate.slotKey === event.phaseKey);
  const declaration = room === undefined ? undefined : catalog.rooms.byKey[room.gameName];
  if (room === undefined || phase === undefined || declaration === undefined || view === undefined)
    return Object.freeze({
      branch: inputs.branch,
      candidate: undefined,
      eligiblePhaseKey: undefined,
      findings: Object.freeze([]),
    });
  const keepsakes = inputs.branch?.state.keepsakes;
  const status = keepsakes?.gorgon?.status;
  const rarityLevel = keepsakes === undefined ? undefined : pendingGorgonRarityLevel(keepsakes);
  const definition = catalog.encounterDefinitions.byKey[event.encounterKey]!;
  const effect = catalog.keepsakes.values.find(
    (keepsake) => keepsake.effect?.kind === 'gorgonAmulet',
  )?.effect;
  const origin = createEncounterPhaseAddress(
    createBiomeAddress(event.origin.routeKey, event.origin.biomeKey),
    { kind: 'occurrence', occurrenceId: room.occurrenceId },
    event.phaseKey,
  );
  const supported =
    !inputs.evaluationBlocked &&
    status === 'pending' &&
    effect?.kind === 'gorgonAmulet' &&
    view.preparation.ledgers.counters.biomeDepthCache >= effect.minimumBiomeDepth &&
    declaration.blocksGorgon === false &&
    definition.blocksGorgon === false &&
    definition.hostsGorgon === true &&
    event.execution === 'normal';
  const sourceOverride =
    rarityLevel === undefined ? undefined : gorgonSourceRarityOverride(rarityLevel);
  const rarity =
    effect?.kind !== 'gorgonAmulet' || rarityLevel === undefined
      ? undefined
      : resolveGorgonCandidateRarity({
          catalog,
          branch: inputs.branch,
          providerKey: effect.providerKey,
          rarityLevel,
          room: room.offerFacts,
        });
  const candidate = Object.freeze({
    key: semanticAddressKey(origin),
    value: Object.freeze({
      origin,
      supported,
      ...(rarityLevel === undefined ? {} : { rarityLevel }),
      ...(rarity === undefined ? {} : { rarity }),
      ...(sourceOverride === undefined ? {} : { boonRarityItemOverride: sourceOverride }),
      ...(rarityLevel !== undefined && rarityLevel > 1
        ? { suppressTemporaryBoonRarity: true }
        : {}),
    }),
  });
  const naturalAthena =
    status === 'pending' &&
    effect?.kind === 'gorgonAmulet' &&
    event.encounterKey === effect.naturalEncounterKey;
  const selected = room.encounters.gorgonResultByPhase?.[event.phaseKey]?.athenaTriggerConditionMet;
  const gorgonOrigin = createGorgonPhaseAddress(origin);
  const findings: readonly LifecycleFinding[] =
    // Native Athena expires the pending keepsake through its own encounter path.
    selected === true && !supported && !naturalAthena && !inputs.evaluationBlocked
      ? Object.freeze([
          Object.freeze({
            finding: Object.freeze({
              code: 'gorgonConditionUnavailable' as const,
              phase: 'encounterResolution' as const,
              origin: gorgonOrigin,
              evidence: Object.freeze({}),
            }),
            region: ownerRegion(gorgonOrigin),
            chronology: Object.freeze({
              kind: 'history' as const,
              sequence: event.sequence,
              boundary: 'at' as const,
            }),
          }),
        ])
      : Object.freeze([]);
  if (naturalAthena)
    return Object.freeze({
      branch: mapReached(inputs.branch, (branch) =>
        Object.freeze({
          ...branch,
          state: Object.freeze({
            ...branch.state,
            keepsakes: expirePendingGorgon(branch.state.keepsakes),
          }),
        }),
      ),
      candidate,
      eligiblePhaseKey: undefined,
      findings,
    });
  const eligible = assessGorgonEligibility({
    status,
    biomeDepthCache: view.preparation.ledgers.counters.biomeDepthCache,
    minimumBiomeDepth:
      effect?.kind === 'gorgonAmulet' ? effect.minimumBiomeDepth : Number.POSITIVE_INFINITY,
    roomBlocked: declaration.blocksGorgon === true,
    encounterBlocked: definition.blocksGorgon === true || definition.hostsGorgon !== true,
    figLeafSkipped: event.execution === 'skippedByFigLeaf',
    athenaTriggerConditionMet:
      room.encounters.gorgonResultByPhase?.[event.phaseKey]?.athenaTriggerConditionMet === true,
  });
  return Object.freeze({
    branch: inputs.branch,
    candidate,
    findings,
    eligiblePhaseKey:
      eligible && !inputs.evaluationBlocked
        ? `${semanticAddressKey(event.origin)}::${event.phaseKey}`
        : undefined,
  });
}
