import type { EncounterEntryVowRanks } from '../../arcana-fear';
import type { SemanticAddress } from '../../../authored-project/addresses';
import { type AcquisitionConversionCandidateArtifacts } from '../acquisition/artifacts';
import { type DerivedAcquisitionEntryCandidateArtifacts } from '../acquisition/artifacts';
import { type HermesShrineCandidateArtifacts } from '../../commerce/hermes-shrine';
import { type JudgmentArcanaCandidateArtifacts } from '../../arcana-fear';
import {
  type FigurineArcanaCandidateArtifacts,
  type KeepsakeEquipResultCandidateArtifacts,
  type KeepsakeSelectionCandidateArtifacts,
  type TranscendentEmbryoCandidateArtifacts,
  type FountainRarityCandidateArtifacts,
} from '../../keepsakes/candidate-artifacts';
import { type PurgingPoolCandidateArtifacts } from '../../commerce/purging-pool';
import { type SteadyGrowthCandidateArtifacts } from '../../candidates/steady-growth';
import { type StygianWellCandidateArtifacts } from '../../commerce/stygian-well';
import type { RoomObjectInteractionArtifacts } from '../../commerce/object-interactions';
import type {
  LevelResolutionCandidateArtifacts,
  TraitOfferCandidateArtifacts,
} from '../../candidates/trait-offer/capability';
import type { FindingRegionEntry, HistoryFindingChronology } from '../../finding-regions';
import type { BiomeRewardSimulation } from '../model';
import type { RoomLifecycleCandidateArtifacts } from '../lifecycle-artifacts';
import type { RewardProducerCandidateArtifacts } from '../producer-frontiers';

export interface BiomeRewardEvaluationAssembly {
  readonly simulation: BiomeRewardSimulation;
  readonly producerArtifacts: RewardProducerCandidateArtifacts;
  readonly lifecycleArtifacts: RoomLifecycleCandidateArtifacts;
  readonly traitOfferArtifacts: TraitOfferCandidateArtifacts;
  readonly levelResolutionArtifacts: LevelResolutionCandidateArtifacts;
  readonly judgmentArcanaArtifacts: JudgmentArcanaCandidateArtifacts;
  readonly figurineArcanaArtifacts: FigurineArcanaCandidateArtifacts;
  readonly keepsakeSelectionArtifacts: KeepsakeSelectionCandidateArtifacts;
  readonly keepsakeEquipResultArtifacts: KeepsakeEquipResultCandidateArtifacts;
  readonly acquisitionConversionArtifacts: AcquisitionConversionCandidateArtifacts;
  readonly derivedAcquisitionEntryArtifacts: DerivedAcquisitionEntryCandidateArtifacts;
  readonly steadyGrowthArtifacts: SteadyGrowthCandidateArtifacts;
  readonly transcendentEmbryoArtifacts: TranscendentEmbryoCandidateArtifacts;
  readonly purgingPoolArtifacts: PurgingPoolCandidateArtifacts;
  readonly hermesShrineArtifacts: HermesShrineCandidateArtifacts;
  readonly stygianWellArtifacts: StygianWellCandidateArtifacts;
  readonly objectInteractionArtifacts: RoomObjectInteractionArtifacts;
  readonly fountainRarityArtifacts: FountainRarityCandidateArtifacts;
  readonly findingRegions: readonly FindingRegionEntry[];
  /** Each entered room's vow ranks, read by its encounter compositions. */
  readonly encounterEntryVowRanks: ReadonlyMap<string, EncounterEntryVowRanks>;
  /**
   * This walk's products published through an earlier chronology cut, without
   * walking again; the blocked owner names the contact's reached checkpoint,
   * and a cut that stops a room's Overview names that room, whose Timeline is
   * unreached.
   */
  readonly through: (
    cut: HistoryFindingChronology,
    blockedAt?: SemanticAddress,
    overviewStopped?: OverviewStop,
  ) => BiomeRewardEvaluationAssembly;
  /** The walk at each room start it reached, for a later walk to continue from. */
  readonly roomStartWalks?: RewardWalkRoomStarts;
}

/** The reward walk at room starts: the state each received and the emissions before it. */
export interface RewardWalkRoomStarts {
  readonly bySequence: ReadonlyMap<
    number,
    {
      readonly received: import('./chronology-walk').ChronologyWalkState;
      readonly emissionCount: number;
    }
  >;
  readonly emissions: readonly import('./chronology-accumulator').ChronologyEmission[];
}

/** Where a reward walk continues an earlier walk of the same biome. */
export interface RewardWalkResume {
  /** The sequence of the room start's first event. */
  readonly start: number;
  readonly received: import('./chronology-walk').ChronologyWalkState;
  readonly emissions: readonly import('./chronology-accumulator').ChronologyEmission[];
}

/** A room whose Overview a cut stops. */
export interface OverviewStop {
  readonly room: SemanticAddress;
  /** The stop is a required item left unplaced, taken where the room's Timeline starts. */
  readonly placement: boolean;
}

/** Freezes the complete product accumulated by the chronological evaluator. */
export function publishBiomeRewardEvaluationAssembly(
  input: BiomeRewardEvaluationAssembly,
): BiomeRewardEvaluationAssembly {
  return Object.freeze({ ...input });
}
