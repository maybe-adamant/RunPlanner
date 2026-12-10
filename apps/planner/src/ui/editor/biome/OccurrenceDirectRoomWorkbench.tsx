import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import type { OccurrenceAddress } from '@run-planner/engine/authored-project';
import type { ReactNode } from 'react';
import type {
  WorkspaceDoorContract,
  WorkspaceInteractionCatalog,
  WorkspaceRoomActions,
  WorkspaceRoomSummary,
  WorkspaceShipPhasePresentation,
} from '@planner/projections/structured-workspace';
import { RoomActionsWorkbench } from './OccurrenceRoomActions';
import type { TimelineDoors } from './TimelineDoors';
import { roomFeatureSections } from './room-features/roomFeatureSections';
import { RoomOverviewSections } from './RoomOverviewSections';
import { RoomEncounterStructureWorkbench } from './locals/RoomEncounterStructureWorkbench';
import { EncounterPhaseControl } from './locals/EncounterPhaseControl';
import { FieldsWorkbench } from './locals/FieldsWorkbench';
import { ShopWorkbench } from './commerce/ShopWorkbench';
import { CandidatePicker } from './CandidatePicker';
import { authoredProjectCommandDispatched } from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch } from '@planner/state/store';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
} from '@planner/projections/structured-workspace';

export function ShipCombatPhaseCountWorkbench({
  occurrence,
  interactions,
  nested = false,
}: {
  readonly occurrence: OccurrenceAddress;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly nested?: boolean;
}) {
  const dispatch = useAppDispatch();
  const interaction = requireWorkspaceInteraction(
    interactions.shipCombatPhaseCounts,
    workspaceInteractionKey(occurrence),
  );
  return (
    <section aria-label="Room overview" className="ship-combat-editor">
      {nested ? null : (
        <div className="local-reward-heading">
          <h4>Phases</h4>
        </div>
      )}
      <CandidatePicker
        id={`room-${occurrence.occurrenceId}-combat-phase-count`}
        interaction={interaction}
        label="Phases"
        placeholder="Choose phases"
        onReplace={(encounterCount) =>
          dispatch(
            authoredProjectCommandDispatched({
              kind: 'ReplaceShipEncounterCount',
              occurrence,
              encounterCount,
            }),
          )
        }
      />
    </section>
  );
}

export function DirectRoomWorkbench({
  doors,
  idPrefix,
  interactions,
  room,
  spawns,
  view,
  renderRoomActionRowContent,
}: {
  /** The room's doors, on the Timeline that opens them. */
  readonly doors?: TimelineDoors | undefined;
  readonly idPrefix: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly room: WorkspaceRoomSummary;
  /** Spawns the room shows beside its own, such as an Ephyra room's side doors. */
  readonly spawns?: ReactNode;
  readonly view:
    | 'overview'
    | 'actions'
    | {
        readonly kind: 'shipPhase';
        readonly phase: WorkspaceShipPhasePresentation;
        /** Every Ship phase, to name the phase a move crosses into. */
        readonly phases: readonly WorkspaceShipPhasePresentation[];
      };
  readonly renderRoomActionRowContent?: (row: WorkspaceRoomActions['rows'][number]) => ReactNode;
}) {
  const workbench = room.workbench;
  // Every phase's identity and customization are fixed on entry: the room Overview.
  const renderOverviewEncounterPhases = (): ReactNode =>
    room.encounterPhases.length === 0
      ? undefined
      : room.encounterPhases.map((phase) => (
          <EncounterPhaseControl
            idPrefix={idPrefix}
            key={phase.address.phaseKey}
            interactions={interactions}
            phase={phase}
          />
        ));
  // Each room kind contributes its blocks; RoomOverviewSections owns their order.
  const renderOverview = (local: {
    readonly encounters: ReactNode;
    readonly present?: ReactNode;
    readonly contents?: ReactNode;
  }): ReactNode => {
    const shared = roomFeatureSections({ features: workbench.features, interactions, room });
    return (
      <RoomOverviewSections
        sections={{
          entry: [['encounters', local.encounters]],
          present: [['local', local.present], ['spawns', spawns], ...shared.present],
          contents: [['local', local.contents], ...shared.contents],
          positions: shared.positions,
        }}
      />
    );
  };
  // A room with no encounter phase contributes no Encounter block.
  const renderEncounterStructure = (children: ReactNode): ReactNode =>
    children === undefined ? undefined : (
      <RoomEncounterStructureWorkbench>{children}</RoomEncounterStructureWorkbench>
    );
  switch (workbench.kind) {
    case 'standard':
      if (view === 'overview') {
        return renderOverview({
          encounters: renderEncounterStructure(renderOverviewEncounterPhases()),
        });
      }
      return (
        <RoomActionsWorkbench
          doors={doors}
          mode={{ kind: 'roomTimeline' }}
          {...(workbench.roomActions === undefined ? {} : { actions: workbench.roomActions })}
          encounterPhases={workbench.encounterPhases}
          idPrefix={idPrefix}
          interactions={interactions}
          room={room}
          {...(renderRoomActionRowContent === undefined
            ? {}
            : { renderRowContent: renderRoomActionRowContent })}
        />
      );
    case 'fields':
      if (view === 'overview') {
        return renderOverview({
          encounters: renderEncounterStructure(renderOverviewEncounterPhases()),
          present: <FieldsWorkbench interactions={interactions} room={workbench.fields} />,
        });
      }
      return (
        <RoomActionsWorkbench
          doors={doors}
          mode={{ kind: 'roomTimeline' }}
          {...(workbench.roomActions === undefined ? {} : { actions: workbench.roomActions })}
          encounterPhases={workbench.encounterPhases}
          idPrefix={idPrefix}
          interactions={interactions}
          room={room}
          {...(renderRoomActionRowContent === undefined
            ? {}
            : { renderRowContent: renderRoomActionRowContent })}
        />
      );
    case 'shop':
      if (view === 'overview') {
        return renderOverview({
          encounters: renderEncounterStructure(renderOverviewEncounterPhases()),
          contents: <ShopWorkbench interactions={interactions} room={workbench.shop} />,
        });
      }
      return (
        <RoomActionsWorkbench
          doors={doors}
          mode={{ kind: 'roomTimeline' }}
          {...(workbench.roomActions === undefined ? {} : { actions: workbench.roomActions })}
          idPrefix={idPrefix}
          interactions={interactions}
          room={room}
          {...(renderRoomActionRowContent === undefined
            ? {}
            : { renderRowContent: renderRoomActionRowContent })}
        />
      );
    case 'ship':
      if (view === 'overview') {
        return renderOverview({
          encounters: renderEncounterStructure(
            <>
              <ShipCombatPhaseCountWorkbench
                occurrence={room.address}
                interactions={interactions}
                nested
              />
              {renderOverviewEncounterPhases()}
            </>,
          ),
        });
      }
      if (typeof view === 'string') throw new Error('Ship timeline requires an explicit phase');
      return (
        <RoomActionsWorkbench
          doors={doors}
          mode={view}
          {...(workbench.roomActions === undefined ? {} : { actions: workbench.roomActions })}
          encounterPhases={room.encounterPhases}
          idPrefix={idPrefix}
          interactions={interactions}
          room={room}
          {...(renderRoomActionRowContent === undefined
            ? {}
            : { renderRowContent: renderRoomActionRowContent })}
        />
      );
  }
}

/** The reward the room's door offered: its icons and summary, "Hidden" while unseen. */
export function IncomingRewardSummary({
  incomingDoor,
}: {
  readonly incomingDoor: WorkspaceDoorContract | undefined;
}) {
  if (incomingDoor === undefined) return null;
  const preview = incomingDoor.offerRewardSurface;
  if (preview.visibility === 'visible' && preview.rewards.length === 0) return null;
  const summary =
    preview.visibility === 'hidden'
      ? 'Hidden'
      : preview.rewards.map((reward) => reward.rerolledSummary ?? reward.summary).join(', ');
  const icons =
    preview.visibility === 'hidden'
      ? []
      : preview.rewards.flatMap((reward) => {
          const offer = reward.rerolledOffer ?? reward.offer;
          return offer === null ? [] : [offerIcon(offer)];
        });
  return (
    <section aria-label="Incoming reward" className="room-title-reward">
      <span aria-hidden="true" className="room-title-separator">
        ·
      </span>
      {icons.map((icon, index) => (
        <ArtworkIcon className="room-title-icon" key={index} source={icon} />
      ))}
      <span>{summary}</span>
    </section>
  );
}
