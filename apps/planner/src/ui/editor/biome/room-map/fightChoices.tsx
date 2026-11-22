import type { ReactElement, ReactNode } from 'react';
import { ENCOUNTER_OUTCOME_CHOICE_TIED_TO_FIGHT } from '@run-planner/engine/simulation';
import { encounterMomentControl, type MomentControl } from '@planner/projections/momentControls';
import type {
  WorkspaceInteractionCatalog,
  WorkspaceLiveMapFoe,
  WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { MomentControlView } from '../MomentControlView';
import { TimelineRowCompactContext } from '../timelineMapStage';
import { RoomMapDoorEditor } from './RoomMapDoorEditor';

/**
 * The fight's choices opened from its mark on the map: the controls its encounter markers
 * hold on the Timeline, limited to those the engine ties to the fight. Absent where the fight hosts none.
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
  const controls = moments.flatMap((moment) =>
    moment.controls.flatMap((control): MomentControl[] => {
      if (control.kind !== 'encounter') return [];
      const events = control.events;
      if (events.phase.address.phaseKey !== foe.phaseKey) return [];
      const choices = events.choices.filter(
        (choice) => ENCOUNTER_OUTCOME_CHOICE_TIED_TO_FIGHT[choice],
      );
      return choices.length === 0 ? [] : [encounterMomentControl({ phase: events.phase, choices })];
    }),
  );
  if (controls.length === 0) return undefined;
  return (trigger) => (
    <RoomMapDoorEditor label={foe.label} trigger={trigger}>
      <TimelineRowCompactContext.Provider value>
        <div aria-label="Fight choices" className="moment-controls" role="group">
          {controls.map((control) => (
            <MomentControlView
              control={control}
              interactions={interactions}
              key={control.key}
              room={room}
            />
          ))}
        </div>
      </TimelineRowCompactContext.Provider>
    </RoomMapDoorEditor>
  );
}
