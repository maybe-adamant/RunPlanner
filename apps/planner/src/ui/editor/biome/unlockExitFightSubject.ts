import type { WorkspaceUnlockExitEncounter } from '@planner/projections/structured-workspace';
import { semanticOwnerControlElementId } from '@planner/ui/feedback/semanticOwner';
import type { EncounterCustomizationSubject } from './locals/EncounterPhaseControl';

const isCustomizationFinding = (finding: { readonly code: string }) =>
  finding.code === 'unlockExitCustomizationUnavailable';

/** A locked door's fight as its customization editor names and marks it. */
export function unlockExitFightSubject(
  encounter: WorkspaceUnlockExitEncounter,
): EncounterCustomizationSubject {
  return {
    address: encounter.address,
    controlId: `unlock-exit-customization-${semanticOwnerControlElementId(encounter.address)}`,
    definitionKey: encounter.definitionKey,
    label: encounter.label,
    identityLabel: encounter.label,
    hoverName: encounter.label,
    ...(encounter.customization === undefined ? {} : { customization: encounter.customization }),
    ...(encounter.composition === undefined ? {} : { composition: encounter.composition }),
    findingFilter: isCustomizationFinding,
  };
}
