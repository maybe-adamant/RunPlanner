import type { ReactElement, ReactNode } from 'react';
import type { EncounterOutcomeChoice } from '@run-planner/engine/simulation';
import type {
  WorkspaceEncounterEvents,
  WorkspaceInteractionCatalog,
  WorkspaceLiveMapFoe,
  WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { EncounterEventControls } from '../OccurrenceDirectRoomWorkbench';
import { TimelineRowCompactContext } from '../timelineMapStage';
import { RoomMapDoorEditor } from './RoomMapDoorEditor';

/** How a fight went, as its encounter markers host it: the choices its foes' mark opens. */
const fightChoices: ReadonlySet<EncounterOutcomeChoice> = new Set([
  'gorgonCondition',
  'nemesisBet',
  'anomalyCleared',
]);

/**
 * The fight's choices opened from its mark on the map: the controls its encounter markers
 * hold on the Timeline, limited to how the fight went. Absent where the fight hosts none.
 */
export function fightChoicesHotspot({
  foe,
  interactions,
  moments,
  room,
}: {
  readonly foe: WorkspaceLiveMapFoe | undefined;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly moments: readonly RoomMoment[];
  readonly room: WorkspaceRoomSummary;
}): ((trigger: ReactElement) => ReactNode) | undefined {
  if (foe === undefined) return undefined;
  const controls = moments.flatMap((moment): WorkspaceEncounterEvents[] => {
    const events = moment.encounter;
    if (events === undefined || events.phase.address.phaseKey !== foe.phaseKey) return [];
    const choices = events.choices.filter((choice) => fightChoices.has(choice));
    return choices.length === 0 ? [] : [{ phase: events.phase, choices }];
  });
  if (controls.length === 0) return undefined;
  return (trigger) => (
    <RoomMapDoorEditor label={foe.label} trigger={trigger}>
      <TimelineRowCompactContext.Provider value>
        <div aria-label="Fight choices" className="moment-controls" role="group">
          {controls.map((events) => (
            <EncounterEventControls
              controls={events}
              interactions={interactions}
              key={events.choices.join(' ')}
              room={room}
            />
          ))}
        </div>
      </TimelineRowCompactContext.Provider>
    </RoomMapDoorEditor>
  );
}
