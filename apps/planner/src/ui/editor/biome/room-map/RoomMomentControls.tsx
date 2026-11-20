import type { ReactNode } from 'react';
import {
  workspaceInteractionKey,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { CopiedControlsScope } from '@planner/ui/feedback/useFindingTarget';
import { TravelDealLine } from '../commerce/PurchaseRowControls';
import { EncounterEventControls } from '../OccurrenceDirectRoomWorkbench';
import { roomActionInlineEditors } from '../rowChoiceEditors';
import { SteadyGrowthEffectRow } from '../SteadyGrowthEffectRow';
import { TimelineRowCompactContext } from '../timelineMapStage';
import { TranscendentEmbryoEffectRow } from '../TranscendentEmbryoEffectRow';

/**
 * The selected moment's choices under the map, each the control its Timeline line holds: what
 * the moment's event settles (its encounter choices, a Boss defeat's draws), the timed effects
 * that settle with it, and the outcomes of the moment's own pickup or fountain. A thing's own
 * follow-ups (a roll, a Twist, a switch's outcome, a keepsake, a locked door's fight) reopen
 * from its mark or its trail mark instead; Travel Deal's restock, which no mark reopens, stays.
 */
export function RoomMomentControls({
  boundaryContent,
  interactions,
  moment,
  room,
}: {
  /** The rows the moment's event hosts on the Timeline, such as Judgment. */
  readonly boundaryContent?: ReactNode;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly moment: RoomMoment | undefined;
  readonly room: WorkspaceRoomSummary;
}): ReactNode {
  if (moment === undefined) return null;
  const actions = room.workbench.roomActions;
  const row =
    moment.row === undefined
      ? undefined
      : actions?.rows.find((candidate) => candidate.key === moment.row);
  const effects = (moment.effects ?? []).flatMap((effect) => {
    const key = workspaceInteractionKey(effect.address);
    if (effect.effect === 'steadyGrowth') {
      const control = actions?.steadyGrowth?.find(
        (candidate) => workspaceInteractionKey(candidate.address) === key,
      );
      return control === undefined
        ? []
        : [<SteadyGrowthEffectRow control={control} interactions={interactions} key={key} />];
    }
    const control = actions?.transcendentEmbryo?.find(
      (candidate) => workspaceInteractionKey(candidate.address) === key,
    );
    return control === undefined
      ? []
      : [<TranscendentEmbryoEffectRow control={control} interactions={interactions} key={key} />];
  });
  const results =
    row === undefined
      ? []
      : [
          ...roomActionInlineEditors(row, interactions),
          row.travelDealLine === undefined ? null : (
            <TravelDealLine
              interactions={interactions}
              key="restock"
              line={row.travelDealLine}
              purchase={
                actions?.live === undefined
                  ? undefined
                  : {
                      // The Timeline announces the edit; the map adds no message of its own.
                      announce: () => undefined,
                      biomeKey: room.address.biomeKey,
                      live: actions.live,
                      row,
                    }
              }
            />
          ),
        ].filter((node) => node !== null);
  if (
    moment.encounter === undefined &&
    boundaryContent == null &&
    effects.length === 0 &&
    results.length === 0
  )
    return null;
  return (
    <CopiedControlsScope suffix="--moment">
      <TimelineRowCompactContext.Provider value>
        <div aria-label="Moment choices" className="moment-controls" role="group">
          {moment.encounter === undefined ? null : (
            <EncounterEventControls
              controls={moment.encounter}
              interactions={interactions}
              room={room}
            />
          )}
          {boundaryContent}
          {effects}
          {results}
        </div>
      </TimelineRowCompactContext.Provider>
    </CopiedControlsScope>
  );
}
