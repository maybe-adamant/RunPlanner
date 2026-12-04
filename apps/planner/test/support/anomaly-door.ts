import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createTargetAddress,
  type OccurrenceAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { simulateProject, type SemanticFinding } from '@run-planner/engine/simulation';
import {
  createCompleteFGProject,
  goldenGBiome,
  goldenGOccurrenceId,
} from '@run-planner/test-fixtures/underworld';

/** The golden G door whose original room is G_Combat12, past the Anomaly depth floor. */
export const goldenAnomalyDoor = createTargetAddress(
  goldenGBiome,
  { kind: 'occurrence', occurrenceId: goldenGOccurrenceId(4, 1) },
  'exit2',
);

/** The room at the golden Anomaly door, which an Anomaly occupies. */
export function goldenAnomalyDoorRoom(project: ProjectDocument): OccurrenceAddress {
  const occurrenceId = project.route.biomes
    .find((biome) => biome.biomeKey === 'G')
    ?.topology?.decisions.flatMap((decision) =>
      decision.kind === 'exit' &&
      decision.source.kind === 'occurrence' &&
      decision.source.occurrenceId === goldenGOccurrenceId(4, 1) &&
      decision.normal.kind === 'batch'
        ? decision.normal.targets
        : [],
    )
    .find((target) => target.exitKey === 'exit2')?.occurrenceId;
  if (occurrenceId === undefined) throw new Error('golden Anomaly door has no room');
  return createOccurrenceAddress(createBiomeAddress('Underworld', 'G'), occurrenceId);
}

/** The golden Anomaly door holding a reward its Anomaly room excludes, and the engine's finding. */
export function rewardExcludedAnomaly(rewardType: 'SpellDrop' | 'Devotion'): {
  readonly project: ProjectDocument;
  readonly room: OccurrenceAddress;
  readonly finding: SemanticFinding;
} {
  const anomaly = applyProjectCommand(createCompleteFGProject(), catalog, {
    kind: 'SwitchTargetToAnomaly',
    target: goldenAnomalyDoor,
  });
  const room = goldenAnomalyDoorRoom(anomaly);
  const project = applyProjectCommand(anomaly, catalog, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(goldenGBiome, room.occurrenceId),
    value:
      rewardType === 'Devotion'
        ? {
            rewardType,
            payload: { kind: 'DevotionPair', gods: ['AphroditeUpgrade', 'ApolloUpgrade'] },
          }
        : { rewardType },
  });
  const finding = simulateProject(catalog, project).findings.find(
    (candidate) => 'anomalyReplacement' in candidate.evidence,
  );
  if (finding === undefined) throw new Error(`${rewardType} left the Anomaly possible`);
  return { project, room, finding };
}
