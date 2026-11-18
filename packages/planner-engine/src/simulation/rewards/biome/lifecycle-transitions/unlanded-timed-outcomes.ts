import {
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
 * The timed outcomes a room holds for a source the walk carries that did not
 * land there, judged as the walk first leaves the room, after its last
 * encounter end. Settlement removes them; one whose source the walk does not
 * carry stays dormant.
 */
export function unlandedTimedOutcomes(
  room: CanonicalAuthoredRoom,
  origin: OccurrenceAddress,
  branch: RewardBranchState | undefined,
  landed: ReadonlySet<string>,
): readonly (SteadyGrowthOutcomeAddress | TranscendentEmbryoOutcomeAddress)[] {
  if (branch === undefined) return [];
  const growing = new Set(
    Object.values(branch.state.traitHistory.equippedTraits).flatMap((trait) =>
      trait.steadyGrowthSource === undefined
        ? []
        : [semanticAddressKey(trait.steadyGrowthSource.trait)],
    ),
  );
  const embryo = branch.state.keepsakes.transcendentEmbryo;
  const embryoSource = embryo === undefined ? undefined : semanticAddressKey(embryo.source);
  return [
    ...Object.keys(room.steadyGrowthOutcomes ?? {})
      .filter((source) => growing.has(source))
      .map((source) => createSteadyGrowthOutcomeAddress(origin, source)),
    ...Object.keys(room.transcendentEmbryoOutcomes ?? {})
      .filter((source) => source === embryoSource)
      .map((source) => createTranscendentEmbryoOutcomeAddress(origin, source)),
  ].filter((address) => !landed.has(semanticAddressKey(address)));
}
