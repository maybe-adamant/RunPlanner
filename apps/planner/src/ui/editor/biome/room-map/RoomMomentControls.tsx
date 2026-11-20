import type { ReactNode } from 'react';
import {
  workspaceInteractionKey,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomActionRow,
  type WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { CopiedControlsScope } from '@planner/ui/feedback/useFindingTarget';
import { ChallengeSwitchOutcomeControls } from '../ChallengeSwitchOutcomeControls';
import { FeatureRollSlots } from '../commerce/FeatureRollInteract';
import { TravelDealLine } from '../commerce/PurchaseRowControls';
import { PurgingPoolRefreshRow } from '../commerce/PurgingPoolRefreshRow';
import { StygianWellTwistResult } from '../commerce/StygianWellTwist';
import { EncounterEventControls } from '../OccurrenceDirectRoomWorkbench';
import { roomActionInlineEditors } from '../rowChoiceEditors';
import { SteadyGrowthEffectRow } from '../SteadyGrowthEffectRow';
import { TimelineRowCompactContext } from '../timelineMapStage';
import { TranscendentEmbryoEffectRow } from '../TranscendentEmbryoEffectRow';
import { UnlockExitFightControl } from '../UnlockExitFightControl';

/**
 * The selected moment's choices under the map, each the control its Timeline line holds:
 * what the moment's event settles (its encounter choices, a Boss defeat's draws), the timed
 * effects that settle with it, and what the moment's action row resulted in, which a taken
 * thing's mark, no longer drawn, cannot reopen.
 */
export function RoomMomentControls({
  boundaryContent,
  interactions,
  moment,
  room,
  rowContent,
}: {
  /** The rows the moment's event hosts on the Timeline, such as Judgment. */
  readonly boundaryContent?: ReactNode;
  /** What the moment's row holds on its Timeline line beyond its own controls, such as its keepsake. */
  readonly rowContent?: (row: WorkspaceRoomActionRow) => ReactNode;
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
  const content = row === undefined ? undefined : rowContent?.(row);
  const results =
    row === undefined
      ? []
      : [
          row.featureRoll === undefined ? null : (
            <FeatureRollSlots
              feature={row.featureRoll.feature}
              interactions={interactions}
              key="roll"
              label={row.label}
              slots={row.featureRoll.slots}
            />
          ),
          row.stygianWellTwist === undefined ? null : (
            <StygianWellTwistResult
              interactions={interactions}
              key="twist"
              label={row.label}
              twist={row.stygianWellTwist}
            />
          ),
          ...roomActionInlineEditors(row, interactions),
          row.challengeSwitchOutcome === undefined ? null : (
            <ChallengeSwitchOutcomeControls
              interactions={interactions}
              key="switch"
              outcome={row.challengeSwitchOutcome}
            />
          ),
          content === null || content === undefined || content === false ? null : (
            <span key="keepsake">{content}</span>
          ),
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
          row.purgingPoolRefresh === undefined ? null : (
            <PurgingPoolRefreshRow
              interactions={interactions}
              key="pool"
              refresh={row.purgingPoolRefresh}
            />
          ),
        ].filter((node) => node !== null);
  if (
    moment.encounter === undefined &&
    moment.unlockExitFight === undefined &&
    boundaryContent == null &&
    effects.length === 0 &&
    results.length === 0
  )
    return null;
  return (
    <CopiedControlsScope suffix="--moment">
      <TimelineRowCompactContext.Provider value>
        <div aria-label="Moment choices" className="moment-controls" role="group">
          {moment.unlockExitFight === undefined ? null : (
            <UnlockExitFightControl
              encounter={moment.unlockExitFight}
              interactions={interactions}
            />
          )}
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
