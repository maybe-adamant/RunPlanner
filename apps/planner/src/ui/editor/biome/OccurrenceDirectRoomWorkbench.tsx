import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import { RewardPoolLine } from './DecisionWorkbench';
import type { DoorNoteFor } from './doorNotes';
import type { OccurrenceAddress } from '@run-planner/engine/authored-project';
import type { ReactNode } from 'react';
import type {
  WorkspaceDoorContract,
  WorkspaceInteractionCatalog,
  WorkspaceRoomActions,
  WorkspaceRoomSummary,
  WorkspaceShipPhasePresentation,
  WorkspaceBossDoorRewardStoreControl,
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
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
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

/**
 * The authored variant. Its interaction is an ordinary batch reward-store
 * interaction — same catalog map, same candidate model, same picker — so this
 * renders exactly like the batch control and carries no boss-door logic.
 */
function BossDoorRewardStoreEditor({
  idPrefix,
  interactions,
  store,
}: {
  readonly idPrefix: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly store: Extract<WorkspaceBossDoorRewardStoreControl, { readonly kind: 'editor' }>;
}) {
  const executeIntent = useCommandIntent();
  const interaction = requireWorkspaceInteraction(
    interactions.batchRewardStores,
    workspaceInteractionKey(store.address),
  );
  return (
    <CandidatePicker
      id={`${idPrefix}-boss-door-reward-store`}
      interaction={interaction}
      label={store.label}
      onReplace={(storeKey) => executeIntent(interaction.intentFor(storeKey))}
      placeholder="Select pool"
    />
  );
}

/**
 * The pool row of a boss door, carried in the ordinary outgoing-door section
 * and wearing the ordinary door batch's control layout: a boss door is a door
 * whose destination happens to be fixed. The target boss's declaration selects
 * the variant — a boss that resolves its entered store from the chosen offer is
 * authored here, while a pinned or store-ignoring boss reports its declared
 * outcome with nothing to author.
 */
export function BossDoorRewardPoolRow({
  idPrefix,
  interactions,
  noteFor,
  store,
}: {
  readonly idPrefix: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly noteFor: DoorNoteFor;
  readonly store: WorkspaceBossDoorRewardStoreControl;
}) {
  switch (store.kind) {
    case 'editor':
      return (
        <RewardPoolLine
          label={store.label}
          picker={
            <BossDoorRewardStoreEditor
              idPrefix={idPrefix}
              interactions={interactions}
              store={store}
            />
          }
        />
      );
    case 'fixed':
      return (
        <RewardPoolLine fixedLabel={store.label} label="Reward Pool" poolNote={noteFor('pool')} />
      );
    case 'ignored':
      return (
        <RewardPoolLine
          effective={store.effective}
          effectiveNote={noteFor('effective')}
          fixedLabel={store.label}
          label="Reward Pool"
        />
      );
  }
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
