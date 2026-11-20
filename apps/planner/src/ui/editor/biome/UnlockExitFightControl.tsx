import type {
  WorkspaceInteractionCatalog,
  WorkspaceUnlockExitEncounter,
} from '@planner/projections/structured-workspace';
import { EncounterCustomizationLauncher } from './locals/EncounterPhaseControl';
import { unlockExitFightSubject } from './unlockExitFightSubject';

/** A locked door's fight: its Customize launcher on the door's press row. */
export function UnlockExitFightControl({
  encounter,
  interactions,
}: {
  readonly encounter: WorkspaceUnlockExitEncounter;
  readonly interactions: WorkspaceInteractionCatalog;
}) {
  return (
    <EncounterCustomizationLauncher
      interaction={interactions.unlockExitEncounters.get(encounter.interactionKey)}
      subject={unlockExitFightSubject(encounter)}
    />
  );
}
