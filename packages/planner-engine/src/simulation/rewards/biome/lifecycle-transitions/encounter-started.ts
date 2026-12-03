import type { Catalog } from '../../../../catalog-schema';
import {
  createBiomeAddress,
  createEncounterPhaseAddress,
  createFigLeafPhaseAddress,
  semanticAddressKey,
  type SemanticAddress,
} from '../../../../authored-project/addresses';
import type { HistoryEvent } from '../../../history';
import type { CanonicalAuthoredRoom } from '../../../materialization';
import { assessFigLeafSkip } from '../../../encounters';
import { projectRoomEncounterRecords } from '../../../history/facts';
import { consumeFigLeafUse } from '../../../keepsakes/encounter-effects';
import { advanceReachedBranch } from '../../branch-lifecycle';
import type { RewardBranchState } from '../../branch-primitives';
import { ownerRegion } from '../../../finding-regions';
import type { FigLeafPhaseCandidateSupport } from '../../model';
import type { LifecycleFinding } from './types';
import {
  discardUntakenPairLoot,
  spawnIncomingRewardAtEncounterStart,
} from '../offer-lifecycle/spawned-trait-offers';

export interface EncounterStartedTransition {
  readonly branch: RewardBranchState | undefined;
  readonly figLeafCandidates: readonly {
    readonly key: string;
    readonly candidate: FigLeafPhaseCandidateSupport;
  }[];
  readonly findings: readonly LifecycleFinding[];
}

/** Applies the reward spawn and Fig Leaf at encounter start; Gorgon settles at the outcome. */
export function applyEncounterStartedTransition(
  catalog: Catalog,
  snapshot: { readonly entryRoom?: { readonly origin: SemanticAddress } },
  event: Extract<HistoryEvent, { readonly kind: 'encounterStarted' }>,
  room: CanonicalAuthoredRoom | undefined,
  branch: RewardBranchState | undefined,
): EncounterStartedTransition {
  // The reward is spawned before this encounter's own start effect (Fig Leaf); a
  // Trial's god not taken is destroyed as its fight starts.
  let next =
    room === undefined || branch === undefined
      ? branch
      : discardUntakenPairLoot(
          catalog,
          room,
          spawnIncomingRewardAtEncounterStart(
            catalog,
            room,
            event.encounterKey,
            branch,
            event.sequence,
          ),
        );
  const findings: LifecycleFinding[] = [];
  const figLeafCandidates: {
    key: string;
    candidate: FigLeafPhaseCandidateSupport;
  }[] = [];
  if (room !== undefined) {
    const phase = room.encounterPhases.find((candidate) => candidate.slotKey === event.phaseKey);
    if (phase !== undefined) {
      const definition = catalog.encounterDefinitions.byKey[event.encounterKey]!;
      const resolvedEnvelope =
        next === undefined
          ? []
          : projectRoomEncounterRecords(next.state.reached.historyView, event.origin).map(
              (record) => catalog.encounterDefinitions.byKey[record.encounterKey]!,
            );
      const origin = createEncounterPhaseAddress(
        createBiomeAddress(event.origin.routeKey, event.origin.biomeKey),
        { kind: 'occurrence', occurrenceId: room.occurrenceId },
        event.phaseKey,
      );
      const isBiomeStart =
        snapshot.entryRoom !== undefined &&
        semanticAddressKey(snapshot.entryRoom.origin) === semanticAddressKey(event.origin);
      const blockedByEnvelope = resolvedEnvelope.some((candidate) => candidate.blocksFigLeaf);
      const nonLeadingCascadePhase =
        definition.skipEndEncounterEffects === true &&
        room.encounterPhases[0]?.slotKey !== phase.slotKey;
      const figLeaf = next?.state.keepsakes.figLeaf;
      const assessment = assessFigLeafSkip({
        selected: phase.figLeafSkip,
        canEncounterSkip: definition.canEncounterSkip === true,
        biomeStart: isBiomeStart,
        blockedByEnvelope,
        nonLeadingCascadePhase,
        remainingUses: figLeaf?.remainingUses ?? 0,
        activatedThisBiome: figLeaf?.activatedThisBiome ?? false,
        selectionAlreadyResolved: event.figLeafSkipOwner !== true,
      });
      if (phase.figLeafSkip === true && !assessment.legal) {
        const figLeafOrigin = createFigLeafPhaseAddress(origin);
        findings.push(
          Object.freeze({
            finding: Object.freeze({
              code: 'figLeafSkipUnavailable',
              phase: 'encounterResolution',
              origin: figLeafOrigin,
              evidence: Object.freeze(
                assessment.reason === undefined ? {} : { reason: assessment.reason },
              ),
            }),
            region: ownerRegion(figLeafOrigin),
            chronology: Object.freeze({
              kind: 'history',
              sequence: event.sequence,
              boundary: 'at',
            }),
          }),
        );
      }
      if (
        definition.canEncounterSkip === true &&
        !isBiomeStart &&
        !blockedByEnvelope &&
        !nonLeadingCascadePhase &&
        figLeaf !== undefined
      ) {
        figLeafCandidates.push(
          Object.freeze({
            key: semanticAddressKey(origin),
            candidate: Object.freeze({
              origin,
              supported: figLeaf.remainingUses > 0 && !figLeaf.activatedThisBiome,
              selected: phase.figLeafSkip === true,
              remainingUses: figLeaf.remainingUses,
              activatedThisBiome: figLeaf.activatedThisBiome,
            }),
          }),
        );
      }
    }
  }
  if (event.figLeafSkipOwner && next !== undefined) {
    next = Object.freeze({
      ...next,
      state: Object.freeze({
        ...next.state,
        keepsakes: consumeFigLeafUse(next.state.keepsakes),
      }),
    });
  }
  return Object.freeze({
    branch: advanceReachedBranch(next, event.sequence),
    figLeafCandidates: Object.freeze(figLeafCandidates),
    findings: Object.freeze(findings),
  });
}
