import type { Catalog } from '../../../../catalog-schema';
import {
  createAnomalyClearedPhaseAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createNemesisBetPhaseAddress,
  type AnomalyClearedPhaseAddress,
  type NemesisBetPhaseAddress,
} from '../../../../authored-project/addresses';
import type { HistoryEvent } from '../../../history';
import type { CanonicalAuthoredRoom } from '../../../materialization';
import { ownerRegion } from '../../../finding-regions';
import type { LifecycleFinding } from '../lifecycle-transitions/types';

/**
 * A fought encounter's outcome asks how a Nemesis bet or an Anomaly's capture
 * went; an unanswered one stops the walk at that outcome.
 */
export function unansweredEncounterOutcomeFindings(inputs: {
  readonly catalog: Catalog;
  readonly event: Extract<HistoryEvent, { readonly kind: 'encounterCompleted' }>;
  readonly encounterKey: string;
  readonly room: CanonicalAuthoredRoom;
}): readonly LifecycleFinding[] {
  const { catalog, event, room } = inputs;
  // A skipped fight hosts no outcome to answer.
  if (event.execution !== 'normal' || room.origin.kind !== 'occurrence') return [];
  const phase = createEncounterPhaseAddress(
    createBiomeAddress(room.origin.routeKey, room.origin.biomeKey),
    { kind: 'occurrence', occurrenceId: room.occurrenceId },
    event.phaseKey,
  );
  const missing: [
    'nemesisBetOutcomeMissing' | 'anomalyOutcomeMissing',
    NemesisBetPhaseAddress | AnomalyClearedPhaseAddress,
  ][] = [];
  if (
    catalog.encounterDefinitions.byKey[inputs.encounterKey]?.goldBet !== undefined &&
    room.encounters.nemesisBetOutcomeByPhase[event.phaseKey] === null
  )
    missing.push(['nemesisBetOutcomeMissing', createNemesisBetPhaseAddress(phase)]);
  if (room.anomalyReplacement?.success === null)
    missing.push(['anomalyOutcomeMissing', createAnomalyClearedPhaseAddress(phase)]);
  return Object.freeze(
    missing.map(([code, origin]) =>
      Object.freeze({
        finding: Object.freeze({
          code,
          phase: 'encounterResolution' as const,
          origin,
          evidence: Object.freeze({}),
        }),
        region: ownerRegion(origin),
        chronology: Object.freeze({
          kind: 'history' as const,
          sequence: event.sequence,
          boundary: 'at' as const,
        }),
      }),
    ),
  );
}
