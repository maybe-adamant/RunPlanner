/* The inspector-node adapter deliberately exports these projected render products. */
/* eslint-disable react-refresh/only-export-components */
import type { ReactNode } from 'react';

import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceInteractionCatalog,
  type WorkspaceNode,
  type WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { authoredProjectCommandDispatched } from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch } from '@planner/state/store';
import { useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { RoomSelector } from './RoomSelector';
import { BiomeWorkspaceContractError } from './workspaceContract';
import { KeepsakeEquipResultPicker, KeepsakeSelectionLauncher } from '../KeepsakePickers';
import { ArtworkChip } from '../rewards/TimelineChip';
import { keepsakeArtwork } from '@planner/ui/controls/keepsakes/keepsakeArtwork';

/** A Postboss rack row: "and swap" the keepsake held going in for the picked one, or "and equip" it. */
function KeepsakeRackTimelineContent({
  interactions,
  selection,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly selection: NonNullable<WorkspaceRoomSummary['keepsakeSelection']>;
}) {
  const interaction = interactions.keepsakeSelections.get(
    workspaceInteractionKey(selection.address),
  );
  const equipResult =
    selection.equipResult === undefined
      ? undefined
      : interactions.keepsakeEquipResults.get(
          workspaceInteractionKey(selection.equipResult.address),
        );
  if (interaction === undefined) return null;
  const held = selection.heldKeepsake;
  return (
    <div className="room-keepsake-action room-keepsake-chips">
      {held === undefined ? (
        <strong>and equip</strong>
      ) : (
        <>
          <strong>and swap</strong>
          <ArtworkChip icon={keepsakeArtwork[held.key]} label={held.label} />
          <span aria-hidden="true" className="row-reward-arrow">
            →
          </span>
        </>
      )}
      <div className="room-keepsake-control" data-label-hidden>
        <KeepsakeSelectionLauncher
          chip
          equipResults={equipResult === undefined ? [] : [equipResult]}
          {...(held === undefined ? {} : { held })}
          id={`postboss-keepsake-${interaction.key}`}
          interaction={interaction}
          label="Choose Keepsake"
        />
      </div>
      {equipResult === undefined ? null : (
        <KeepsakeEquipResultPicker
          chip
          id={`postboss-keepsake-${interaction.key}-${equipResult.owner.resultKind}`}
          interaction={equipResult}
        />
      )}
    </div>
  );
}

export function inspectorRoomActionContent(
  room: WorkspaceRoomSummary,
  interactions: WorkspaceInteractionCatalog,
  row: NonNullable<WorkspaceRoomSummary['roomActions']>['rows'][number],
): ReactNode {
  // A press is edited on its own row, which the Timeline renders itself.
  if (row.reference.kind === 'reroll') return null;
  return row.reference.kind !== 'interactKeepsakeRack' ||
    room.keepsakeSelection === undefined ? null : (
    <KeepsakeRackTimelineContent interactions={interactions} selection={room.keepsakeSelection} />
  );
}

export function EchoKeepsakeReplayControl({
  interactions,
  biome,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly biome: {
    readonly echoKeepsakeReplay?: {
      readonly address: import('@run-planner/engine/authored-project').SemanticAddress;
    };
  };
}) {
  if (biome.echoKeepsakeReplay === undefined) return null;
  const interaction = requireWorkspaceInteraction(
    interactions.keepsakeEquipResults,
    workspaceInteractionKey(biome.echoKeepsakeReplay.address),
  );
  return (
    <KeepsakeEquipResultPicker
      id={`${interaction.owner.resultKind}-${interaction.key}`}
      interaction={interaction}
    />
  );
}
export function StartRoomIdentityEditor({
  interactions,
  node,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly node: Extract<WorkspaceNode, { readonly kind: 'occurrenceWorkbench' }>;
}) {
  const dispatch = useAppDispatch();
  const findingTarget = useFindingTarget();
  if (node.isEntry !== true) return null;
  const picker = node.room.roomPicker;
  const startPicker = picker?.kind === 'startRoomPicker' ? picker : undefined;
  const interaction =
    startPicker === undefined
      ? undefined
      : requireWorkspaceInteraction(
          interactions.rooms,
          workspaceInteractionKey(startPicker.address),
        );
  if (startPicker === undefined || interaction === undefined) return null;
  if (interaction.kind !== 'startRoom')
    throw new BiomeWorkspaceContractError(`${interaction.key} is not a start-room interaction.`);
  return (
    <section aria-label="Start room configuration" className="start-room-identity">
      <div className="owner-markers">
        <h3>Starting room</h3>
      </div>
      <RoomSelector
        findingTarget={findingTarget(interaction.owner, `start-${node.room.occurrenceId}-room`)}
        idPrefix={`start-${node.room.occurrenceId}`}
        interaction={interaction}
        label="Room"
        onSelect={(gameName) => {
          dispatch(
            authoredProjectCommandDispatched({
              kind: 'ReplaceOccurrenceRoom',
              occurrence: node.room.address,
              gameName,
            }),
          );
          dispatch(semanticOwnerFocused(node.room.address));
        }}
      />
    </section>
  );
}
