import type { SemanticAddress } from '../../authored-project/addresses';
import type { AssessmentIssue } from '../assessment-issue';
import type {
  GeneratedRoomGenerationValidation,
  HubRoomGenerationValidation,
} from '../generation/model';
import type { BiomeHistoryPrefix } from '../history';
import type { MaterializedBiomePrefix } from '../materialization';
import type { SemanticFinding } from '../model';
import type { BiomeRewardSimulation } from '../rewards';
import type { BiomeCandidateArtifacts } from '../evaluation/candidate-artifacts';
import type { ResolvedGeneratedPhase } from '../encounters/model';

/** The complete generation result published by progressive biome evaluation. */
export interface BiomeGenerationValidation {
  readonly validity: 'invalid' | 'valid';
  readonly ordinary: GeneratedRoomGenerationValidation;
  readonly hub: HubRoomGenerationValidation;
  readonly findings: readonly SemanticFinding[];
  /** Every reached generated phase, with any authored operands, after reward evaluation. */
  readonly resolvedGenerated: readonly ResolvedGeneratedPhase[];
}

/** The evaluated prefix and its progressive simulation products. */
export interface ProgressiveBiomeEvaluation {
  readonly materializedPrefix: MaterializedBiomePrefix;
  /**
   * The bounded structural slice whose ordinary lifecycle products reached a
   * canonical checkpoint. An encounter block keeps the larger authored
   * prefix visible while this slice prevents assessed-state leakage beyond
   * the failed room.
   */
  readonly assessmentPrefix?: MaterializedBiomePrefix;
  readonly history: BiomeHistoryPrefix;
  readonly roomGeneration: BiomeGenerationValidation;
  readonly rewards: BiomeRewardSimulation;
  readonly findings: readonly SemanticFinding[];
  readonly blockedAt?: SemanticAddress;
  readonly issue?: AssessmentIssue;
  /** Cause and location of the selected progressive stop. */
  readonly blockedKind?: 'incomplete' | 'invalid';
  readonly blockedRegionKey?: string;
  readonly blockedLocation?: import('./finding-location').OwnerLocation;
  /** A block inside an entered room's Timeline, doors opening or exit work. */
  readonly roomTimeline?: import('../evaluation/evaluation-products').RoomTimelineCoverage;
  /** Where the walk stopped inside the room it blocks in, for every room block. */
  readonly roomStop?: import('../evaluation/evaluation-products').RoomStopCoverage;
  /** The index of the Timeline entry `roomStop` anchors, resolved where the cut stops. */
  readonly roomStopEntryIndex?: number;
}

/** The progressive evaluation plus the candidate artifacts it publishes. */
export interface ProgressiveBiomeEvaluationAssembly {
  readonly evaluation: ProgressiveBiomeEvaluation;
  readonly candidateArtifacts: BiomeCandidateArtifacts;
  /** The walk at each room start it reached, for a later walk to continue from. */
  readonly roomStarts?: import('../evaluation/room-starts').BiomeRoomStarts;
}
