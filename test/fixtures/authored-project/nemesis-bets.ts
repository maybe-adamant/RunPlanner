import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createEncounterPhaseAddress,
  type AuthoredNemesisBetOutcome,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';

/**
 * Answers every unanswered Nemesis bet the plan's rooms can host, dormant ones
 * included, so a later edit that selects her fight finds its bet answered.
 */
export function answerTestNemesisBets(
  project: ProjectDocument,
  value: AuthoredNemesisBetOutcome = 'win',
): ProjectDocument {
  let current = project;
  for (const biome of project.route.biomes) {
    const address = createBiomeAddress(project.route.routeKey, biome.biomeKey);
    for (const occurrence of biome.topology?.occurrences ?? []) {
      for (const [phaseKey, outcome] of Object.entries(
        occurrence.encounters.nemesisBetOutcomeByPhase,
      )) {
        if (outcome !== null) continue;
        current = applyProjectCommand(current, catalog, {
          kind: 'ReplaceNemesisBetOutcome',
          phase: createEncounterPhaseAddress(
            address,
            { kind: 'occurrence', occurrenceId: occurrence.occurrenceId },
            phaseKey,
          ),
          value,
        });
      }
    }
  }
  return current;
}
