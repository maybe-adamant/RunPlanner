/* The inspector-node adapter deliberately exports these projected render products. */
/* eslint-disable react-refresh/only-export-components */
import type { ReactNode } from 'react';

import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceInteractionCatalog,
  type WorkspaceKeepsakeEquipResultInteraction,
  type WorkspaceTranscendentEmbryoEquipResultInteraction,
  type WorkspaceNode,
  type WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { authoredProjectCommandDispatched } from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch } from '@planner/state/store';
import { useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import { RoomSelector } from './RoomSelector';
import { BiomeWorkspaceContractError } from './workspaceContract';
import { KeepsakeEquipResultPicker, KeepsakeSelectionLauncher } from '../KeepsakePickers';
import { ArtworkChip } from '../rewards/TimelineChip';
import { TranscendentEmbryoBlessingLauncher } from '../rewards/TranscendentEmbryoBlessing';
import { keepsakeArtwork } from '@planner/ui/controls/keepsakes/keepsakeArtwork';

/**
 * A Postboss rack row: "and swap" the keepsake held going in for the picked one, or "and equip"
 * it; the keepsake's equip result follows as the row's moment control.
 */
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
  const id = `${interaction.owner.resultKind}-${interaction.key}`;
  return interaction.owner.resultKind === 'transcendentEmbryo' ? (
    <EchoEmbryoReplay
      id={id}
      interaction={interaction as WorkspaceTranscendentEmbryoEquipResultInteraction}
    />
  ) : (
    <KeepsakeEquipResultPicker
      id={id}
      interaction={
        interaction as Exclude<
          WorkspaceKeepsakeEquipResultInteraction,
          WorkspaceTranscendentEmbryoEquipResultInteraction
        >
      }
    />
  );
}

/** The Embryo blessing an Echo replay grants, edited in the blessing popup. */
function EchoEmbryoReplay({
  id,
  interaction,
}: {
  readonly id: string;
  readonly interaction: WorkspaceTranscendentEmbryoEquipResultInteraction;
}) {
  const executeIntent = useCommandIntent();
  const findingTarget = useFindingTarget();
  return (
    <div className="field-control field-control-inline">
      <span>Embryo blessing</span>
      <TranscendentEmbryoBlessingLauncher
        launcher={interaction.launcher}
        load={interaction.blessing}
        onSave={(value) => executeIntent(interaction.intentFor(value))}
        presentation="label"
        target={findingTarget(interaction.owner, id)}
        value={interaction.value}
      />
    </div>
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
