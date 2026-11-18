import {
  createRouteStartKeepsakeSelectionAddress,
  createSteadyGrowthOutcomeAddress,
  createTranscendentEmbryoOutcomeAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type SteadyGrowthOutcomeAddress,
  type TranscendentEmbryoOutcomeAddress,
} from '../../../../authored-project/addresses';
import type { CanonicalAuthoredRoom } from '../../../materialization';
import type { RewardBranchState } from '../../branch-primitives';

/**
 * The timed outcomes a room holds for a source that did not land there,
 * judged as the walk first leaves the room, after its last encounter end:
 * a source that lands elsewhere, or that the walk does not hold at all.
 * Settlement removes them. A route-start Embryo blessing while the walk's
 * Embryo is not the route-start one stays dormant: the route-start keepsake
 * changed and changed back restores its results.
 */
export function unlandedTimedOutcomes(
  room: CanonicalAuthoredRoom,
  origin: OccurrenceAddress,
  branch: RewardBranchState | undefined,
  landed: ReadonlySet<string>,
): readonly (SteadyGrowthOutcomeAddress | TranscendentEmbryoOutcomeAddress)[] {
  if (branch === undefined) return [];
  const embryo = branch.state.keepsakes.transcendentEmbryo;
  const embryoSource = embryo === undefined ? undefined : semanticAddressKey(embryo.source);
  const routeStart = semanticAddressKey(createRouteStartKeepsakeSelectionAddress(origin.routeKey));
  return [
    ...Object.keys(room.steadyGrowthOutcomes ?? {}).map((source) =>
      createSteadyGrowthOutcomeAddress(origin, source),
    ),
    ...Object.keys(room.transcendentEmbryoOutcomes ?? {})
      .filter((source) => source !== routeStart || embryoSource === routeStart)
      .map((source) => createTranscendentEmbryoOutcomeAddress(origin, source)),
  ].filter((address) => !landed.has(semanticAddressKey(address)));
}
