import {
  createSteadyGrowthOutcomeAddress,
  createTranscendentEmbryoOutcomeAddress,
  semanticAddressKey,
  type OccurrenceAddress,
} from '../../../../authored-project/addresses';
import type { CanonicalAuthoredRoom } from '../../../materialization';
import { ownerRegion } from '../../../finding-regions';
import type { RewardBranchState } from '../../branch-primitives';
import { rewardFinding } from '../../findings';
import type { LifecycleFinding } from './types';

/**
 * The timed outcomes a room holds for a source the walk carries that did not
 * land there, judged as the walk first leaves the room, after its last
 * encounter end. A source the walk does not carry leaves its outcome dormant.
 */
export function unlandedTimedOutcomeFindings(
  room: CanonicalAuthoredRoom,
  origin: OccurrenceAddress,
  branch: RewardBranchState | undefined,
  landed: ReadonlySet<string>,
  sequence: number,
): readonly LifecycleFinding[] {
  if (branch === undefined) return [];
  const findings: LifecycleFinding[] = [];
  const chronology = Object.freeze({
    kind: 'history' as const,
    sequence,
    boundary: 'at' as const,
    occurrence: origin,
  });
  const growing = new Map(
    Object.values(branch.state.traitHistory.equippedTraits).flatMap((trait) =>
      trait.steadyGrowthSource === undefined
        ? []
        : [[semanticAddressKey(trait.steadyGrowthSource.trait), trait.traitKey] as const],
    ),
  );
  for (const [source, targetTraitKey] of Object.entries(room.steadyGrowthOutcomes ?? {})) {
    const address = createSteadyGrowthOutcomeAddress(origin, source);
    const sourceTraitKey = growing.get(source);
    if (sourceTraitKey === undefined || landed.has(semanticAddressKey(address))) continue;
    findings.push(
      Object.freeze({
        finding: rewardFinding(
          'steadyGrowthOutcomeUnlanded',
          address,
          Object.freeze({ sourceTraitKey, targetTraitKey }),
        ),
        region: ownerRegion(address),
        chronology,
      }),
    );
  }
  const embryo = branch.state.keepsakes.transcendentEmbryo;
  const embryoSource = embryo === undefined ? undefined : semanticAddressKey(embryo.source);
  for (const [source, blessing] of Object.entries(room.transcendentEmbryoOutcomes ?? {})) {
    const address = createTranscendentEmbryoOutcomeAddress(origin, source);
    if (source !== embryoSource || landed.has(semanticAddressKey(address))) continue;
    findings.push(
      Object.freeze({
        finding: rewardFinding(
          'transcendentEmbryoOutcomeUnlanded',
          address,
          Object.freeze({
            sourceBlessingKey: embryo!.markedBlessingKey,
            targetBlessingKey: blessing.blessingKey,
          }),
        ),
        region: ownerRegion(address),
        chronology,
      }),
    );
  }
  return findings;
}
