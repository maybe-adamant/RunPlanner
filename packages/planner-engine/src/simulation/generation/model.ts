import type {
  ExitDecisionAddress,
  HubOpenSetAddress,
  LocalVisitSlotAddress,
  TargetAddress,
} from '../../authored-project/addresses';
import type { RequirementEvaluationEvidence } from '../../requirements/evidence';
import type { SemanticFinding } from '../model';

export type RoomGenerationExclusionReason =
  | 'currentRoomRepeat'
  | 'eligibilityRequirement'
  | 'exitIncompatible'
  | 'forceMinimum'
  | 'forcedPool'
  | 'maxAppearancesThisBiome'
  | 'maxCreationsPerRoom'
  | 'maxCreationsThisRun'
  | 'notCandidate'
  | 'physicalExitUnavailable';

export type RoomGenerationExclusionEvidence =
  | { readonly kind: 'notCandidate' }
  | { readonly kind: 'physicalExitUnavailable'; readonly exitIndex: number }
  | {
      readonly kind: 'exitIncompatible';
      readonly compatibilityPolicyKey: string;
      readonly sourceGameName: string;
      readonly candidateGameName: string;
    }
  | { readonly kind: 'currentRoomRepeat'; readonly sourceGameName: string }
  | {
      readonly kind: 'forceMinimum';
      readonly axis: 'biomeDepthCache' | 'biomeEncounterDepth';
      readonly actual: number;
      readonly minimum: number;
    }
  | {
      readonly kind: 'eligibilityRequirement';
      readonly evaluation: RequirementEvaluationEvidence;
    }
  | {
      readonly kind: 'maxCreationsThisRun' | 'maxCreationsPerRoom' | 'maxAppearancesThisBiome';
      readonly actual: number;
      readonly maximum: number;
    }
  | {
      readonly kind: 'forcedPool';
      readonly requiredRoomGameNames: readonly string[];
      /** The room's own unseen-runs force, off in the plan's previous runs, would put it in the pool. */
      readonly unseenForRuns?: number;
    };

export interface ForcePressureLedgerEntry {
  readonly targetOrigin: TargetAddress;
  readonly beforeSequence: number;
  readonly sourceGameName: string;
  readonly selectedGameName: string;
  readonly exitIndex: number;
  readonly biomeDepthCache: number;
  readonly biomeEncounterDepth: number;
  readonly selectedCreationCount: number;
  readonly selectedAppearanceCount: number;
  readonly selectedParentCreationCount: number;
  readonly eligibleRoomGameNames: readonly string[];
  readonly optionalForcedRoomGameNames: readonly string[];
  readonly requiredForcedRoomGameNames: readonly string[];
  readonly supportRoomGameNames: readonly string[];
  readonly selectedPossible: boolean;
  readonly selectedExclusionReasons: readonly RoomGenerationExclusionReason[];
  readonly selectedExclusions: readonly RoomGenerationExclusionEvidence[];
}

export type FieldsCageOutcome = 'min' | 'max';

export interface FieldsCageOutcomeCandidateSupport {
  readonly origin: ExitDecisionAddress;
  readonly beforeSequence: number;
  readonly biomeDepthCache: number;
  readonly fieldsMaxDoorsRolled: number;
  readonly maxDoorCageCeiling: number;
  readonly supportOutcomes: readonly FieldsCageOutcome[];
}

export interface FieldsCageOutcomeSupportEntry extends FieldsCageOutcomeCandidateSupport {
  readonly selectedOutcome: FieldsCageOutcome;
  readonly selectedPossible: boolean;
}

/**
 * Availability for replacing one otherwise ordinary target with Oceanus
 * Anomaly: the source-side rule and whether the Anomaly room's own reward draw
 * admits the door's reward. The result is recorded at the source's normal-door
 * generation checkpoint, rather than inferred later from the rendered room.
 */
export interface AnomalyTakeoverCandidateSupport {
  readonly origin: TargetAddress;
  readonly selectedPossible: boolean;
  readonly sourceGameName: string;
  readonly sourceBiomeDepthCache: number;
  readonly minimumBiomeDepthCache: number;
  readonly excludedSourceEncounterKeys: readonly string[];
  readonly priorEnteredReplacementCount: number;
  readonly maximumEnteredReplacementsThisRoute: number;
  /** The door's reward, when the Anomaly room excludes it from its own draw. */
  readonly excludedIncomingRewardType?: string;
  readonly failedConditions: readonly (
    | 'minimumBiomeDepthCache'
    | 'sourceRoomExcluded'
    | 'sourceEncounterExcluded'
    | 'enteredReplacementCap'
    | 'sourceRouteExcluded'
    | 'incomingRewardExcluded'
  )[];
}

/**
 * Generation evidence owned by one physical target in an ordinary batch.
 * The target order is the order in which the source's exits are generated.
 */
export interface OrdinaryTargetGenerationAssessment {
  readonly origin: TargetAddress;
  readonly pressure: ForcePressureLedgerEntry;
  readonly anomaly?: AnomalyTakeoverCandidateSupport;
}

/**
 * The complete derived assessment for one outgoing ordinary batch. Fields is
 * decided once for the batch; force and Anomaly evidence belongs to its
 * ordered physical targets.
 */
export interface OrdinaryBatchGenerationAssessment {
  readonly origin: ExitDecisionAddress;
  readonly fields?: FieldsCageOutcomeSupportEntry;
  readonly targets: readonly OrdinaryTargetGenerationAssessment[];
}

export interface GeneratedRoomGenerationValidation {
  readonly biomeKey: string;
  readonly validity: 'invalid' | 'valid';
  readonly ordinaryBatches: readonly OrdinaryBatchGenerationAssessment[];
  readonly findings: readonly SemanticFinding[];
}

export interface RoomTargetCandidateValidation {
  readonly pressure: ForcePressureLedgerEntry;
  readonly findings: readonly SemanticFinding[];
}

export interface RoomTargetCandidateContext {
  readonly targetOrigin: TargetAddress;
  readonly evaluateGameName: (gameName: string) => RoomTargetCandidateValidation;
}

export interface TakeoverPrebossBatchCandidateSupport {
  readonly source: ExitDecisionAddress;
  readonly gameName: string;
  readonly requiredExitKeys: readonly string[];
  readonly requiredTargetCount: number;
  /**
   * The source-owned result after the complete normal-door takeover shape has
   * participated in the same force arbitration as ordinary room choices.
   * Pressure remains diagnostic; consumers must not reduce it themselves.
   */
  readonly support: 'impossible' | 'possible' | 'required';
  readonly pressure: readonly ForcePressureLedgerEntry[];
  readonly selectedPossible: boolean;
  readonly findings: readonly SemanticFinding[];
}

/**
 * The one closed terminal published by a bounded Hub entry. Unlike a
 * Preboss takeover, this result creates no normal-door targets: it replaces
 * the exact empty envelope with the persistent Hub board.
 */
export interface HubTerminalTakeoverCandidateSupport {
  readonly source: ExitDecisionAddress;
  readonly hubKey: string;
  readonly gameName: string;
  readonly eligibility: RequirementEvaluationEvidence;
  readonly force: 'required';
  readonly support: 'impossible' | 'required';
  readonly selectedPossible: boolean;
}

export interface HubOpenSlotConstraintSupportEntry {
  readonly origin: HubOpenSetAddress;
  readonly constraintIndex: number;
  readonly constrainedSlotKeys: readonly string[];
  readonly openSlotKeys: readonly string[];
  readonly maximumOpenCount: number;
  readonly selectedPossible: boolean;
}

export type SideRoomGenerationOutcome = 'generated' | 'notGenerated';

export interface HubSideRoomGenerationSupportEntry {
  readonly origin: LocalVisitSlotAddress;
  readonly visitIndex: number;
  readonly availabilityRank: number;
  readonly generatedBefore: number;
  readonly requiredGeneratedCount: number;
  readonly selectedOutcome: SideRoomGenerationOutcome;
  readonly supportOutcomes: readonly SideRoomGenerationOutcome[];
  readonly selectedPossible: boolean;
}

export interface HubRoomGenerationValidation {
  readonly biomeKey: string;
  readonly validity: 'invalid' | 'valid';
  readonly openSlotConstraints: readonly HubOpenSlotConstraintSupportEntry[];
  readonly sideRoomGenerations: readonly HubSideRoomGenerationSupportEntry[];
  readonly findings: readonly SemanticFinding[];
}
