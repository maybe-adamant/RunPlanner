import type {
  WorkspaceEncounterPhase,
  WorkspacePhysicalTarget,
  WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import {
  authoredProjectCommandDispatched,
  authoredProjectCommandsDispatched,
} from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch } from '@planner/state/store';
import { ContextualPicker } from '@planner/ui/controls/ContextualPicker';
import { declaredChoicesPicker } from '@planner/projections/contextual/contextualPicker';
import {
  useControlElementId,
  useFindingMark,
  useFindingTarget,
} from '@planner/ui/feedback/useFindingTarget';
import { roomKindIcon } from '../roomIcon';
import { RoomOptionFace } from '../RoomNumberIcon';
import { WordOutcomePicker } from '../NemesisEventEditor';
import {
  semanticAddressKey,
  type OccurrenceAddress,
  type TargetAddress,
} from '@run-planner/engine/authored-project';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { anomalyIcon } from '@planner/ui/artwork/doors/doorArtwork';
import { exitDoorIcon } from '@planner/ui/artwork/roomArtwork';
import { hintProps } from '@planner/ui/controls/hint';
import type { FindingMarkProps } from '@planner/ui/feedback/useFindingTarget';
import type { ButtonHTMLAttributes } from 'react';

/**
 * The workspace has already established this is an authored Anomaly and has
 * supplied its closed declaration map domain. These controls intentionally do
 * not ask React to re-evaluate replacement eligibility or reward legality.
 */
export function AnomalyRoomControl({
  ariaLabel,
  room,
}: {
  readonly ariaLabel: string;
  readonly room: WorkspaceRoomSummary;
}) {
  const dispatch = useAppDispatch();
  const anomaly = room.anomaly;
  if (anomaly === undefined) return null;
  const picked = anomaly.mapChoices.find((choice) => choice.value === room.gameName);
  return (
    <ContextualPicker
      ariaLabel={picked === undefined ? ariaLabel : `${ariaLabel}: ${picked.label}`}
      choiceLabel={ariaLabel}
      label=""
      layout="inline"
      placeholder="Choose a room"
      model={declaredChoicesPicker(
        anomaly.mapChoices.map((choice) => ({ ...choice, key: choice.value })),
        room.gameName,
      )}
      id={`anomaly-map-${room.occurrenceId}`}
      itemFace={(item) => {
        const choice = anomaly.mapChoices.find((candidate) => candidate.value === item.value);
        return (
          <RoomOptionFace label={item.label} number={choice?.roomNumber} room={choice?.roomIcon} />
        );
      }}
      {...(picked?.roomNumber === undefined ? {} : { triggerBadge: picked.roomNumber })}
      triggerIcon={picked === undefined ? undefined : roomKindIcon(picked.roomIcon)}
      triggerSize="icon"
      onSelect={(gameName) =>
        dispatch(
          authoredProjectCommandDispatched({
            gameName,
            kind: 'ReplaceAnomalyMap',
            occurrence: room.address,
          }),
        )
      }
    />
  );
}

const anomalyOutcomes = [
  { value: 'cleared', label: 'Cleared' },
  { value: 'notCleared', label: 'Not cleared' },
] as const;

/** Whether the Anomaly's capture was cleared, answered at its fight's outcome. */
export function AnomalyClearedControl({
  phase,
  room,
}: {
  readonly phase: WorkspaceEncounterPhase;
  readonly room: WorkspaceRoomSummary;
}) {
  const dispatch = useAppDispatch();
  const controlId = useControlElementId();
  const findingTarget = useFindingTarget();
  const anomaly = room.anomaly;
  if (anomaly === undefined) return null;
  const id = controlId(`anomaly-cleared-${semanticAddressKey(room.address)}`);
  return (
    <WordOutcomePicker
      choices={anomalyOutcomes}
      empty="Outcome"
      {...(phase.anomalyCleared === undefined
        ? {}
        : { findingTarget: findingTarget(phase.anomalyCleared.address, id, phase.address) })}
      id={id}
      name="Anomaly outcome"
      onSelect={(value) =>
        dispatch(
          authoredProjectCommandDispatched({
            kind: 'ReplaceAnomalySuccess',
            occurrence: room.address,
            success: value === 'cleared',
          }),
        )
      }
      selected={anomaly.success === null ? null : anomaly.success ? 'cleared' : 'notCleared'}
    />
  );
}

/**
 * A door's one-press change as an icon: what the door becomes, with an arrow
 * badge saying it is an action. The icon alone does not say what it does, so
 * its name is also its hint.
 */
export function DoorChangeAction({
  badge,
  icon,
  name,
  target,
  ...button
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  readonly badge: '→' | '↺';
  readonly icon: string | undefined;
  readonly name: string;
  readonly target?: FindingMarkProps;
}) {
  return (
    <button
      {...target}
      {...hintProps(name, target?.['aria-description'], name)}
      {...button}
      aria-label={name}
      className="door-change-action"
      type="button"
    >
      <ArtworkIcon className="artwork-label-icon" source={icon} />
      <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
        {badge}
      </span>
    </button>
  );
}

/**
 * Turns a door's room into an Anomaly, asking which Anomaly room it becomes. Shown wherever the
 * door may hold one; disabled with the engine's reason where it cannot now.
 */
export function MakeAnomalyPicker({
  occurrence,
  takeover,
  target,
}: {
  readonly occurrence: OccurrenceAddress;
  readonly takeover: NonNullable<WorkspacePhysicalTarget['anomalyTakeover']>;
  readonly target: TargetAddress;
}) {
  const dispatch = useAppDispatch();
  return (
    <ContextualPicker
      ariaLabel="Make Anomaly"
      choiceLabel="Anomaly room"
      {...(takeover.blockedReason === undefined ? {} : { disabledHint: takeover.blockedReason })}
      id={`make-anomaly-${semanticAddressKey(target)}`}
      itemFace={(item) => {
        const choice = takeover.mapChoices.find((candidate) => candidate.value === item.value);
        return (
          <RoomOptionFace label={item.label} number={choice?.roomNumber} room={choice?.roomIcon} />
        );
      }}
      label=""
      layout="inline"
      model={declaredChoicesPicker(
        takeover.mapChoices.map((choice) => ({ ...choice, key: choice.value })),
        undefined,
      )}
      onSelect={(gameName) =>
        // The door becomes an Anomaly and takes its room in one edit.
        dispatch(
          authoredProjectCommandsDispatched([
            { kind: 'SwitchTargetToAnomaly', target },
            { kind: 'ReplaceAnomalyMap', occurrence, gameName },
          ]),
        )
      }
      placeholder="Make Anomaly"
      triggerBadge="→"
      triggerHint="Make Anomaly"
      triggerIcon={anomalyIcon}
      triggerSize="icon"
    />
  );
}

/** Restores the room an Anomaly replaced, shown as the biome's ordinary door. */
export function RevertAnomalyAction({ room }: { readonly room: WorkspaceRoomSummary }) {
  const dispatch = useAppDispatch();
  const findingMark = useFindingMark();
  const anomaly = room.anomaly;
  if (anomaly === undefined) return null;
  return (
    <DoorChangeAction
      badge="↺"
      data-command="RevertAnomaly"
      icon={exitDoorIcon(room.address.biomeKey)}
      name="Restore door"
      onClick={() =>
        dispatch(
          authoredProjectCommandDispatched({
            kind: 'RevertAnomaly',
            occurrence: room.address,
          }),
        )
      }
      target={findingMark(room.address, 'revertAnomaly')}
    />
  );
}
