import { semanticAddressKey, type TargetAddress } from '@run-planner/engine/authored-project';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceAuthoringFrontier,
  type WorkspaceEffectiveRewardPool,
  type WorkspaceInteractionCatalog,
  type WorkspaceLockedDoors,
  type WorkspaceMarker,
  type WorkspaceMissingPhysicalTarget,
  type WorkspaceOccurrenceStageOutgoing,
  type WorkspacePhysicalTarget,
  type WorkspaceRoomChoice,
  type WorkspaceTakeoverBatchNode,
  type WorkspaceOrdinaryBatchNode,
  type WorkspaceMixedBatchNode,
  type WorkspaceRoomMap,
  type WorkspaceRoomPlanEnd,
  type WorkspaceTopologyRemovalInteraction,
  type StructuredWorkspaceProjection,
} from '@planner/projections/structured-workspace';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import {
  PlanFeedbackScope,
  useAuthoringLocked,
  useFindingAnchor,
  useFindingTarget,
  type FindingAnchorProps,
  type FindingMarkProps,
} from '@planner/ui/feedback/useFindingTarget';
import { ContextualPicker } from '@planner/ui/controls/ContextualPicker';
import { declaredChoicesPicker } from '@planner/projections/contextual/contextualPicker';
import { useId, type ReactNode } from 'react';
import { RoomMapLauncher } from '@planner/ui/room-maps/RoomMapDialog';
import { RoomFeatureMapLegend, RoomFeatureMapPoints } from './room-map/RoomMapPoints';
import { useRoomMapLinks, type RoomMapHighlight } from './room-map/roomMapHighlight';
import { roomMapCalibrations } from '@planner/ui/room-maps/roomMapCalibration';
import { CandidatePicker } from './CandidatePicker';
import {
  AnomalyRoomControl,
  MakeAnomalyPicker,
  RevertAnomalyAction,
} from './room-features/AnomalyControls';
import { DoorFlowScope, DoorPicker, type DoorFlow } from './VerbPicker';
import { roomKindIcon } from './roomIcon';
import { FixedRoomChip, RoomNumberIcon, RoomOptionFace } from './RoomNumberIcon';
import { DoorRewardEditor, DoorRewardHiddenTag } from './DoorRewardEditor';
import { FixedIconChip, FixedValueChip } from '@planner/ui/controls/FixedValueChip';
import { NotedText } from '@planner/ui/controls/NotedText';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { BiomeWorkspaceContractError } from './workspaceContract';
import { BiomeEntryPicker } from './BiomeEntryPicker';
import {
  doorChipArt,
  doorChipMapLink,
  doorChipName,
  doorModifiers,
  type DoorChip,
  type DoorModifier,
} from './doorSummary';
import { DoorModifierBadge } from './DoorModifierMark';
import { DoorKindIcon, WheelOfferDoor } from './DoorKindIcon';
import { doorKind } from '@planner/ui/artwork/doors/doorArtwork';
import { DoorPreviewIcons } from './DoorPreviewIcons';
import { DoorRows } from './DoorRows';
import type { TimelineDoorPart } from './TimelineDoors';
import type { DoorNoteFor } from './doorNotes';
import { ActionIcon } from '@planner/ui/controls/ActionIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { IconToggle } from '@planner/ui/controls/IconToggle';
import { lockIcon, lockOpenIcon } from '@planner/ui/controls/lockIcon';
import { candidateWaitingHint } from '@planner/ui/feedback/candidatePresentation';

type BatchNode = WorkspaceOrdinaryBatchNode | WorkspaceMixedBatchNode | WorkspaceTakeoverBatchNode;
type LinkedDoorOutgoing = Extract<
  WorkspaceOccurrenceStageOutgoing,
  { readonly kind: 'linkedDoor' }
>;

function targetAddress(marker: WorkspaceMarker): TargetAddress {
  if (marker.address.kind !== 'target') {
    throw new BiomeWorkspaceContractError('An Anomaly takeover must own a normal target address.');
  }
  return marker.address;
}

/**
 * A door's room as its flow's first step: the room it leads to, opening the door's picker at its
 * room, whose later steps are the rewards the door shows.
 */
function DoorRoomTrigger({
  door,
  idPrefix,
  index,
  interactionKey,
  interactions,
  placeholder = 'Select a room',
  shown,
}: {
  readonly door: DoorFlow;
  readonly idPrefix: string;
  readonly index: number;
  readonly interactionKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly placeholder?: string;
  /** The room a pending flow leads the door to, shown in place of the published one. */
  readonly shown?: Pick<WorkspaceRoomChoice, 'label' | 'roomIcon' | 'roomNumber'>;
}) {
  const interaction = requireWorkspaceInteraction(interactions.rooms, interactionKey);
  const findingTarget = useFindingTarget();
  if (interaction.kind !== 'targetRoom' && interaction.kind !== 'decisionEntryRoom') {
    throw new BiomeWorkspaceContractError(`${interactionKey} is not a target-room interaction.`);
  }
  const target = findingTarget(
    interaction.owner,
    `${idPrefix}-room`,
    interaction.kind === 'decisionEntryRoom' ? interaction.readinessOwner : interaction.owner,
  );
  const selected = interaction.selected;
  const icon =
    shown !== undefined
      ? roomKindIcon(shown.roomIcon)
      : selected === undefined
        ? undefined
        : roomKindIcon(interaction.roomIcon(selected));
  const badge =
    shown !== undefined
      ? shown.roomNumber
      : selected === undefined
        ? undefined
        : interaction.roomNumber(selected);
  const label = `Door ${index} room`;
  const roomName = shown?.label ?? selected?.label;
  // The room shows as its icon; its name is the chip's hint, the picker's list keeps full names.
  const name = roomName === undefined ? label : `${label}: ${roomName}`;
  return (
    <div className="field-control contextual-picker field-control-inline" data-trigger-size="icon">
      <DoorPicker at="room" door={door} interactions={interactions} label={label}>
        <button
          {...target}
          aria-haspopup="listbox"
          aria-label={name}
          className="contextual-picker-trigger timeline-chip"
          data-empty={icon === undefined || undefined}
          disabled={target['data-authoring-locked'] === true}
          type="button"
          {...hintProps(roomName ?? placeholder, target['aria-description'], name)}
        >
          {icon === undefined ? null : <ArtworkIcon className="artwork-label-icon" source={icon} />}
          {icon === undefined || badge === undefined ? null : (
            <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
              {badge}
            </span>
          )}
        </button>
      </DoorPicker>
    </div>
  );
}

/**
 * One exit as a row of the shared door grid: selection, door number or exit
 * art, room, reward, a secondary action, its lock, Enshrouded and Anomaly
 * marks, then its map. A cell the exit lacks stays empty so every row keeps the
 * grid's columns.
 */
export function DoorRow({
  anchor,
  anomaly,
  ariaLabel,
  enshrouded,
  identity,
  lock,
  map,
  mapLink,
  pending = false,
  reward,
  room,
  secondary,
  selection,
  state,
}: {
  readonly anchor?: FindingAnchorProps;
  /** The door's Anomaly: making its room one, or restoring the room it replaced. */
  readonly anomaly?: ReactNode;
  readonly ariaLabel: string;
  /** The Enshrouded curse's mark, where it hides the door's reward. */
  readonly enshrouded?: ReactNode;
  readonly identity: ReactNode;
  /** The door's lock toggle, where the door can lock. */
  readonly lock?: ReactNode;
  readonly map?: {
    readonly gameName: string;
    readonly hostId: string;
    readonly title: string;
    /** The room's map points, shown alone on its map. */
    readonly points?: WorkspaceRoomMap | undefined;
  };
  /** The exit's point on its own room's map, previewed while the row is hovered or focused. */
  readonly mapLink?: RoomMapHighlight;
  /** Read where its door's flow, still being filled, leaves it. */
  readonly pending?: boolean;
  readonly reward?: ReactNode;
  readonly room: ReactNode;
  readonly secondary?: ReactNode;
  /** The selection radio; absent when the exit is not individually selectable. */
  readonly selection?: ReactNode;
  readonly state: {
    readonly available: boolean;
    readonly missing?: boolean;
    readonly picked?: boolean;
    readonly retained?: boolean;
  };
}) {
  const mapLinks = useRoomMapLinks();
  return (
    <article
      {...mapLinks(mapLink)}
      aria-label={ariaLabel}
      className={pending ? 'door-row door-row-pending' : 'door-row'}
      data-available={state.available}
      {...(state.missing === undefined ? {} : { 'data-missing': state.missing })}
      {...(state.picked === undefined ? {} : { 'data-picked': state.picked })}
      {...(state.retained === undefined ? {} : { 'data-retained': state.retained })}
      {...anchor}
      tabIndex={-1}
    >
      <span className="door-row-select">{selection}</span>
      <span className="door-row-identity">{identity}</span>
      <span className="door-row-room">{room}</span>
      <span className="door-row-reward">{reward}</span>
      <span className="door-row-secondary">{secondary}</span>
      <span className="door-row-lock">{lock}</span>
      <span className="door-row-enshrouded">{enshrouded}</span>
      <span className="door-row-anomaly">{anomaly}</span>
      <span className="door-row-map">
        {map === undefined ? null : (
          <RoomMapLauncher
            gameName={map.gameName}
            hostId={map.hostId}
            {...(map.points === undefined || roomMapCalibrations[map.gameName] === undefined
              ? {}
              : {
                  legend: <RoomFeatureMapLegend gameName={map.gameName} map={map.points} />,
                  overlay: (
                    <RoomFeatureMapPoints
                      gameName={map.gameName}
                      map={map.points}
                      title={map.title}
                    />
                  ),
                })}
            title={map.title}
          />
        )}
      </span>
    </article>
  );
}

/** The doors table's column names; each row names its own cells for assistive technology. */
export function DoorRowsHeader({
  action,
  identity = 'Door',
  rewardNote,
  room = 'Room',
  select,
}: {
  /** One quiet action at the header's end, such as resetting the doors. */
  readonly action?: ReactNode;
  readonly identity?: string;
  /** Empty where the rows have no room column, such as a reward wheel's offers. */
  readonly room?: string;
  /** Names the selection column where it is not a pick between exits. */
  readonly select?: ReactNode;
  /** A note on the Reward column, on its header. */
  readonly rewardNote?: string | undefined;
} = {}) {
  return (
    <div
      {...(action === undefined && rewardNote === undefined ? { 'aria-hidden': true } : {})}
      className="door-rows-header"
    >
      <span aria-hidden="true">{select}</span>
      <span aria-hidden="true">{identity}</span>
      <span aria-hidden="true">{room}</span>
      {rewardNote === undefined ? (
        <span aria-hidden="true">Reward</span>
      ) : (
        <span>
          <NotedText label="Reward" note={rewardNote}>
            Reward
          </NotedText>
        </span>
      )}
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span className="door-rows-header-action">{action}</span>
    </div>
  );
}

/** A physical door's number, with its Olympus exit type where it has one. */
export function DoorNumber({
  index,
  exitTypeLabel,
}: {
  readonly index: number;
  readonly exitTypeLabel?: string | undefined;
}) {
  return (
    <span className="door-row-number">
      {`Door ${index}`}
      {exitTypeLabel === undefined ? null : (
        <span className="door-row-sublabel">
          <span className="visually-hidden"> · </span>
          {exitTypeLabel}
        </span>
      )}
    </span>
  );
}

/** A door's room before an earlier choice opens it: the empty room chip, disabled. */
function DoorRoomWaiting({ index }: { readonly index: number }) {
  const label = `Door ${index} room`;
  return (
    <div className="field-control contextual-picker field-control-inline" data-trigger-size="icon">
      <button
        aria-label={label}
        className="contextual-picker-trigger timeline-chip"
        data-empty=""
        disabled
        type="button"
        {...hintProps(candidateWaitingHint, undefined, label)}
      />
    </div>
  );
}

/**
 * The interaction supplies one complete removal intent. This renderer keeps
 * danger presentation while deriving no descendant scope or focus policy.
 */
export function TopologyRemovalAction({
  accessibleLabel,
  compact = false,
  icon = false,
  interaction,
  label,
}: {
  readonly accessibleLabel?: string;
  readonly compact?: boolean;
  /** A reset icon in place of the label, which then shows on hover. */
  readonly icon?: boolean;
  readonly interaction: WorkspaceTopologyRemovalInteraction | undefined;
  readonly label: string;
}) {
  const executeIntent = useCommandIntent();
  return (
    <div
      className="topology-removal-action"
      {...(interaction === undefined ? {} : { 'data-command': interaction.intent.command.kind })}
    >
      <button
        aria-label={accessibleLabel ?? (icon ? label : undefined)}
        className={
          icon
            ? 'quiet-action topology-removal-icon'
            : `danger-action${compact ? ' action-compact' : ''}`
        }
        disabled={interaction === undefined}
        onClick={() => interaction === undefined || executeIntent(interaction.intent)}
        type="button"
        {...(icon ? hintProps(label, undefined, accessibleLabel ?? label) : {})}
      >
        {icon ? (
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2" />
            <path d="M12 2.5v2.8H9.2" />
          </svg>
        ) : (
          label
        )}
      </button>
    </div>
  );
}

/** The doors' editor shows each first draw; the Leave row and the press rows show rerolls. */
function firstDrawDoor(door: WorkspacePhysicalTarget['door']): WorkspacePhysicalTarget['door'] {
  if (door.offerRewardSurface.rewards.every((reward) => reward.rerolledSummary === undefined))
    return door;
  return {
    ...door,
    offerRewardSurface: {
      ...door.offerRewardSurface,
      rewards: door.offerRewardSurface.rewards.map(
        ({ rerolledOffer: _offer, rerolledSummary: _summary, ...reward }) => {
          void _offer;
          void _summary;
          return reward;
        },
      ),
    },
  };
}

/** A door of a batch as published: placed, or still without a room. */
type BatchExit =
  | { readonly kind: 'target'; readonly target: WorkspacePhysicalTarget }
  | { readonly kind: 'missing'; readonly target: WorkspaceMissingPhysicalTarget };

/** A door as its flow's staged edit leaves it: the same door of the same batch, in that plan. */
interface PendingDoor {
  readonly target: WorkspacePhysicalTarget;
  readonly workspace: StructuredWorkspaceProjection;
}

/** The door at `exitKey` among `owner`'s doors in a staged plan, placed or still its frontier. */
function stagedDoor(
  workspace: StructuredWorkspaceProjection,
  owner: BatchNode['owner'],
  exitKey: string,
): PendingDoor | undefined {
  const key = semanticAddressKey(owner);
  for (const biome of workspace.route.biomes) {
    const batches: (BatchNode | undefined)[] = [
      ...biome.nodes.filter(
        (node): node is BatchNode =>
          node.kind === 'ordinaryBatch' ||
          node.kind === 'mixedBatch' ||
          node.kind === 'takeoverBatch',
      ),
      biome.frontier?.kind === 'exitDecision' ? biome.frontier.provisionalBatch : undefined,
    ];
    const batch = batches.find(
      (candidate) => candidate !== undefined && semanticAddressKey(candidate.owner) === key,
    );
    const target = batch?.targets.find((candidate) => candidate.exitKey === exitKey);
    if (target !== undefined) return { target, workspace };
  }
  return undefined;
}

/**
 * One door of a batch as its row. Its room and the rewards it shows are one flow and one edit;
 * while that edit is staged, this same row reads its room and rewards where the edit leaves
 * them, pending, and the flow's picker moves to each reward control the staged door has.
 */
function BatchExitRow({
  exit,
  interactions,
  lock,
  node,
}: {
  readonly exit: BatchExit;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly lock: ReactNode;
  readonly node: BatchNode;
}) {
  return (
    <DoorFlowScope interactions={interactions}>
      {(pending) => (
        <BatchExitCells
          exit={exit}
          interactions={interactions}
          lock={lock}
          node={node}
          {...(pending === undefined
            ? {}
            : {
                pending: stagedDoor(pending.staged.workspace, node.owner, exit.target.exitKey),
              })}
        />
      )}
    </DoorFlowScope>
  );
}

function BatchExitCells({
  exit,
  interactions,
  lock,
  node,
  pending,
}: {
  readonly exit: BatchExit;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly lock: ReactNode;
  readonly node: BatchNode;
  readonly pending?: PendingDoor | undefined;
}) {
  const findingAnchor = useFindingAnchor();
  const { target } = exit;
  const published = exit.kind === 'target' ? exit.target : undefined;
  // The room's picker where it is chosen here, from the published plan.
  const roomInteractionKey = ((): string | undefined => {
    if (exit.kind === 'missing') {
      const canEnterDecision =
        interactions.rooms.get(target.marker.focusKey)?.kind === 'decisionEntryRoom';
      return exit.target.authoring.kind === 'ready' || canEnterDecision
        ? target.marker.focusKey
        : undefined;
    }
    const room = exit.target.door.room;
    // An Anomaly door's picker edits the room the Anomaly replaced.
    return node.targetInteraction === 'replaceable' && room.roomPicker !== undefined
      ? workspaceInteractionKey(room.roomPicker.address)
      : undefined;
  })();
  // The door the row shows: where the pending edit leaves it, else as published. What it draws
  // from the staged plan reads that plan's readiness and findings.
  const shown = pending?.target ?? published;
  const plan = pending?.workspace;
  const door = shown?.door;
  // The door as one unit: its room where chosen here, then the rewards it shows.
  const flow: DoorFlow = {
    ...(roomInteractionKey === undefined ? {} : { roomInteractionKey }),
    ...(door === undefined ? {} : { room: door.room.address }),
  };
  const replaceWithAnomaly =
    published === undefined ||
    pending !== undefined ||
    published.anomalyTakeover === undefined ? null : (
      <MakeAnomalyPicker
        occurrence={published.door.room.address}
        takeover={published.anomalyTakeover}
        target={targetAddress(published.marker)}
      />
    );
  const reward =
    door === undefined ? undefined : (
      <DoorRewardEditor
        door={firstDrawDoor(door)}
        flow={flow}
        {...(published === undefined ? {} : { focusOwner: published.marker.address })}
        idPrefix={`door-${target.marker.focusKey}`}
        interactions={pending?.workspace.interactions ?? interactions}
        layout="row"
      />
    );
  return (
    <DoorRow
      {...(roomInteractionKey === undefined
        ? { anchor: findingAnchor(target.marker.address) }
        : {})}
      ariaLabel={
        published === undefined
          ? `Door ${target.index} unspecified room offer`
          : `${published.door.room.label} room offer`
      }
      anomaly={
        door === undefined ? undefined : (
          <PlanFeedbackScope plan={plan}>
            {replaceWithAnomaly}
            {door.room.anomaly === undefined ? null : (
              <>
                <AnomalyRoomControl ariaLabel={`Door ${target.index} Anomaly`} room={door.room} />
                {pending !== undefined ? null : <RevertAnomalyAction room={door.room} />}
              </>
            )}
          </PlanFeedbackScope>
        )
      }
      enshrouded={
        door !== undefined && doorModifiers(door).includes('enshrouded') ? (
          <DoorModifierBadge modifier="enshrouded" named />
        ) : undefined
      }
      identity={<DoorNumber exitTypeLabel={target.exitTypeLabel} index={target.index} />}
      lock={lock}
      {...(shown === undefined || door === undefined
        ? {}
        : {
            map: {
              gameName: door.room.gameName,
              hostId: shown.marker.focusKey,
              points: door.room.map,
              title: door.room.label,
            },
          })}
      mapLink={{ kind: 'door', doorIndex: target.index }}
      pending={pending !== undefined}
      reward={
        reward === undefined ? undefined : (
          <PlanFeedbackScope plan={plan}>{reward}</PlanFeedbackScope>
        )
      }
      room={
        <PlanFeedbackScope plan={plan}>
          {roomInteractionKey !== undefined ? (
            <DoorRoomTrigger
              door={flow}
              idPrefix={`target-${target.marker.focusKey}`}
              index={target.index}
              interactionKey={roomInteractionKey}
              interactions={interactions}
              {...(exit.kind === 'missing' ? { placeholder: 'Choose room' } : {})}
              {...(pending === undefined
                ? {}
                : {
                    shown:
                      pending.target.door.room.anomaly?.replacedRoom ?? pending.target.door.room,
                  })}
            />
          ) : door === undefined ? (
            exit.kind === 'missing' && exit.target.authoring.kind !== 'ready' ? (
              <DoorRoomWaiting index={target.index} />
            ) : null
          ) : (
            <FixedRoomChip
              label={door.room.label}
              number={door.room.roomNumber}
              room={door.room.roomIcon}
            />
          )}
        </PlanFeedbackScope>
      }
      secondary={
        door === undefined ? undefined : (
          <PlanFeedbackScope plan={plan}>
            <DoorRewardHiddenTag door={door} />
          </PlanFeedbackScope>
        )
      }
      state={
        shown === undefined
          ? { available: true, missing: true }
          : {
              available: shown.physicalState === 'available',
              picked: shown.selected,
              retained: shown.retained,
            }
      }
    />
  );
}

/**
 * An authored additional exit beside the normal doors. Presence lives on the
 * source room; the row owns selection, the destination room, and its fixed reward.
 */
function AdditionalExitRow({
  control,
  interactions,
}: {
  readonly control: NonNullable<BatchNode['chaos'] | BatchNode['zagreusContract']>;
  readonly interactions: WorkspaceInteractionCatalog;
}) {
  const executeIntent = useCommandIntent();
  const findingTarget = useFindingTarget();
  const key = workspaceInteractionKey(control.owner);
  const chaos =
    'kind' in control ? requireWorkspaceInteraction(interactions.chaosExits, key) : undefined;
  const room = control.door.room;
  const art = roomKindIcon(room.roomIcon);
  return (
    <DoorRow
      ariaLabel={`${control.exitTypeLabel} exit`}
      identity={
        <span className="door-row-number">{chaos === undefined ? 'Contract' : 'Chaos Gate'}</span>
      }
      map={{ gameName: room.gameName, hostId: key, points: room.map, title: room.label }}
      mapLink={chaos === undefined ? { kind: 'contractExit' } : { kind: 'chaosGate' }}
      reward={
        <span className="door-row-rewards">
          <span className="row-reward-fixed">
            <FixedIconChip
              icon={rewardIcon(control.fixedRewardType)}
              name={`Reward: ${control.fixedRewardLabel}`}
            />
          </span>
        </span>
      }
      room={
        'kind' in control && chaos !== undefined ? (
          <ContextualPicker
            ariaLabel={`${control.exitTypeLabel} room: ${room.label}`}
            choiceLabel={`${control.exitTypeLabel} room`}
            // Locked with the other doors where the room's exit is dormant.
            findingTarget={findingTarget(control.owner, `chaos-room-${room.occurrenceId}`)}
            id={`chaos-room-${room.occurrenceId}`}
            itemFace={(item) => {
              const choice = control.mapChoices.find((candidate) => candidate.value === item.value);
              return (
                <RoomOptionFace
                  label={item.label}
                  number={choice?.roomNumber}
                  room={choice?.roomIcon ?? room.roomIcon}
                />
              );
            }}
            label=""
            layout="inline"
            model={declaredChoicesPicker(
              control.mapChoices.map((choice) => ({ ...choice, key: choice.value })),
              room.gameName,
            )}
            onSelect={(gameName) => executeIntent(chaos.mapIntent(gameName))}
            placeholder="Choose a room"
            {...(room.roomNumber === undefined ? {} : { triggerBadge: room.roomNumber })}
            triggerIcon={art}
            triggerSize="icon"
          />
        ) : (
          <FixedRoomChip label={room.label} number={room.roomNumber} room={room.roomIcon} />
        )
      }
      state={{ available: true, picked: control.selected }}
    />
  );
}

/** The pool line: the batch's pool, then what the selected exit counts where that differs. */
export function RewardPoolLine({
  effective,
  effectiveNote,
  fixedLabel,
  label,
  picker,
  poolNote,
}: {
  readonly effective?: WorkspaceEffectiveRewardPool | undefined;
  readonly effectiveNote?: string | undefined;
  /** A pool decided elsewhere, shown as a plain value. */
  readonly fixedLabel?: string | undefined;
  readonly label: string;
  readonly picker?: ReactNode;
  readonly poolNote?: string | undefined;
}) {
  const labelId = useId();
  const effectiveLabelId = useId();
  return (
    <div className="door-pool-line">
      {picker ?? (
        <span aria-labelledby={labelId} className="door-pool-value" role="group">
          <span className="door-pool-label" id={labelId}>
            {label}
          </span>
          {fixedLabel === undefined ? null : (
            <NotedText label={fixedLabel} note={poolNote}>
              <FixedValueChip label={fixedLabel} />
            </NotedText>
          )}
        </span>
      )}
      {effective === undefined ? null : (
        <span className="door-pool-effective">
          {/* With no pool to change from, the label names the effective pool itself. */}
          {picker === undefined && fixedLabel === undefined ? null : (
            <span aria-hidden="true" className="row-reward-arrow">
              →
            </span>
          )}
          <span className="visually-hidden" id={effectiveLabelId}>
            Effective Pool
          </span>
          <span aria-labelledby={effectiveLabelId} role="status">
            <NotedText label={effective.label} note={effectiveNote}>
              <FixedValueChip label={effective.label} />
            </NotedText>
          </span>
        </span>
      )}
    </div>
  );
}

/** What a batch's pool line reads: its pool, and its picker where the pool is authored here. */
type RewardPoolSource = Pick<BatchNode, 'rewardPool' | 'rewardStore' | 'rewardStoreLabel'>;

/** The doors' pool line, where they carry a pool: an ordinary batch's or a linked door's. */
function BatchRewardPool({
  id,
  interactions,
  noteFor,
  pool,
}: {
  readonly id: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly noteFor: DoorNoteFor;
  readonly pool: RewardPoolSource;
}) {
  const executeIntent = useCommandIntent();
  const store =
    pool.rewardStore === undefined
      ? undefined
      : requireWorkspaceInteraction(
          interactions.batchRewardStores,
          workspaceInteractionKey(pool.rewardStore.address),
        );
  return pool.rewardPool === undefined ? null : (
    <RewardPoolLine
      effective={pool.rewardPool.effective}
      effectiveNote={noteFor('effective')}
      fixedLabel={pool.rewardPool.inherited?.label}
      poolNote={noteFor('pool')}
      label={pool.rewardStoreLabel ?? 'Reward Pool'}
      picker={
        store === undefined ? undefined : (
          <CandidatePicker
            id={id}
            interaction={store}
            label={pool.rewardStoreLabel ?? 'Reward Pool'}
            onReplace={(storeKey) => executeIntent(store.intentFor(storeKey))}
            placeholder="Select pool"
          />
        )
      }
    />
  );
}

function BatchSettings({
  interactions,
  noteFor,
  node,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly noteFor: DoorNoteFor;
  readonly node: BatchNode;
}) {
  const executeIntent = useCommandIntent();
  const fields =
    node.fieldsCageOutcome === undefined
      ? undefined
      : requireWorkspaceInteraction(
          interactions.fieldsCageOutcomes,
          workspaceInteractionKey(node.fieldsCageOutcome.address),
        );
  return (
    <>
      <BatchRewardPool
        id={`${node.key}-reward-store`}
        interactions={interactions}
        noteFor={noteFor}
        pool={node}
      />
      {fields === undefined && node.fields === undefined ? null : (
        <div className="fields-batch-editor">
          {fields === undefined ? null : (
            <CandidatePicker
              id={`${node.key}-fields-roll`}
              interaction={fields}
              label="Door roll"
              labelNote={noteFor('doorRoll')}
              onReplace={(cageOutcome) => executeIntent(fields.intentFor(cageOutcome))}
              placeholder="Select roll"
            />
          )}
          {node.fields?.priorMaxOutcomes === undefined ? null : (
            // The run's Maximum rolls so far.
            <span className="fields-batch-summary">
              {`· Max ${node.fields.priorMaxOutcomes.fieldsMaxDoorsRolled}/${node.fields.priorMaxOutcomes.maxDoorCageCeiling}`}
            </span>
          )}
        </div>
      )}
    </>
  );
}

/** The doors' removal. */
export function BatchDoorsRepair({
  interactions,
  node,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly node: BatchNode;
}) {
  const removal =
    node.persistence === 'authored' && node.source.kind === 'occurrence'
      ? requireWorkspaceInteraction(
          interactions.topologyRemovals,
          workspaceInteractionKey(node.owner),
        )
      : undefined;
  const executeIntent = useCommandIntent();
  return (
    <button
      aria-label="Reset doors"
      className={`${removal === undefined ? 'quiet-action' : 'danger-action'} door-rows-reset`}
      data-tone="danger"
      {...(removal === undefined ? {} : { 'data-command': removal.intent.command.kind })}
      disabled={removal === undefined}
      onClick={() => removal === undefined || executeIntent(removal.intent)}
      type="button"
      {...hintProps('Reset doors', undefined, 'Reset doors')}
    >
      <ActionIcon name="reset" />
    </button>
  );
}

/** The doors' compact state on the Doors open row; each chip names its door on hover. */
export function DoorChips({
  chips,
  form = 'expanded',
  label = 'Door summary',
}: {
  readonly chips: readonly DoorChip[];
  /** The door alone, or the door and what stands behind it. */
  readonly form?: 'compact' | 'expanded';
  /** The list's name: a room's doors, or a Ship wheel's offers. */
  readonly label?: string | undefined;
}) {
  const mapLinks = useRoomMapLinks();
  if (chips.length === 0) return null;
  return (
    <span aria-label={label} className="timeline-door-chips" role="list">
      {chips.map((chip) => (
        <span
          {...mapLinks(doorChipMapLink(chip))}
          {...hintProps(chip.label, undefined, chip.label)}
          aria-label={doorChipName(chip)}
          className="timeline-door-chip"
          data-missing={chip.missing}
          data-unavailable={chip.unavailable || undefined}
          key={chip.key}
          role="listitem"
        >
          <DoorChipFace chip={chip} form={form} />
        </span>
      ))}
    </span>
  );
}

/** The modifiers a door chip's door wears; a reroll marks what stands behind it. */
const doorSegmentModifiers: ReadonlySet<DoorModifier> = new Set([
  'hiddenInGame',
  'locked',
  'enshrouded',
]);

/**
 * A door chip's face, door then content. The door is its kind with its number
 * and its first own modifier (hidden in game, locked or Enshrouded); compact,
 * it stands alone. Expanded, its room's icon with the room's number, its
 * preview with any Onion and, once rerolled, the reroll's mark follow it. A
 * chip without a door (a wheel offer) shows its content with its first modifier.
 */
export function DoorChipFace({
  chip,
  form = 'expanded',
}: {
  readonly chip: DoorChip;
  readonly form?: 'compact' | 'expanded';
}) {
  const kind = doorKind(chip.exitType);
  // The Chaos gates and the Contract door are known by their art alone.
  const number = kind === 'chaos' || kind === 'contract' ? undefined : chip.doorIndex;
  // A door its catalog type gives no kind (a wheel offer, an unmodelled exit) shows no door.
  const door = kind !== undefined;
  const modifiers = doorModifiers(chip);
  const doorModifier = door
    ? modifiers.find((modifier) => doorSegmentModifiers.has(modifier))
    : undefined;
  const contentModifier = door
    ? modifiers.find((modifier) => modifier === 'rerolled')
    : modifiers[0];
  const art = doorChipArt(chip);
  // A wheel offer stands where a door does: the wheel with its side, then its reward.
  const wheel = chip.wheelOffer === true;
  return (
    <span className="door-chip-face" data-form={form}>
      {wheel ? (
        <WheelOfferDoor side={chip.offerSide} />
      ) : kind !== undefined ? (
        <span className="door-chip-door" data-door-kind={kind}>
          <DoorKindIcon kind={kind} />
          {number === undefined ? null : (
            <span aria-hidden="true" className="door-chip-number">
              {number}
            </span>
          )}
          {doorModifier === undefined ? null : <DoorModifierBadge modifier={doorModifier} />}
        </span>
      ) : null}
      {(door || wheel) && form === 'compact' ? null : (
        <span className="door-chip-content">
          {chip.roomIcon === undefined ? (
            art.kind === 'art' ? null : (
              <span aria-hidden="true" className="timeline-door-chip-blank">
                ?
              </span>
            )
          ) : (
            <RoomNumberIcon
              iconClassName="artwork-label-icon"
              number={chip.roomNumber}
              room={chip.roomIcon}
            />
          )}
          {art.kind === 'art' ? (
            <DoorPreviewIcons chip={chip} className="artwork-label-icon" icons={art.icons} />
          ) : null}
          {contentModifier === undefined ? null : <DoorModifierBadge modifier={contentModifier} />}
        </span>
      )}
    </span>
  );
}

/**
 * Door chips to pick one from: clicking a chip picks it; the picked chip is lit
 * and the others dim. The picked chip, or else the first, carries `id` and the
 * pick's finding mark.
 */
export function DoorChipOptions({
  chips,
  disabledHint,
  findingMark,
  id,
  label,
  onPick,
}: {
  readonly chips: readonly (DoorChip & { readonly hint?: string })[];
  /** Disables every chip with this hint. */
  readonly disabledHint?: string | undefined;
  readonly findingMark?: FindingMarkProps;
  readonly id: string;
  readonly label: string;
  readonly onPick: (key: string) => void;
}) {
  const mapLinks = useRoomMapLinks();
  const picked = chips.find((chip) => chip.picked === true);
  const anchor = picked ?? chips.find((chip) => chip.unavailable !== true) ?? chips[0];
  return (
    <span aria-label={label} className="timeline-door-chips" role="group">
      {chips.map((chip) => {
        const disabled = disabledHint !== undefined || chip.unavailable === true;
        const name = doorChipName(chip);
        // The anchor chip takes focus for the pick's findings and carries their mark.
        const mark =
          chip !== anchor || findingMark === undefined || !findingMark['data-has-findings']
            ? undefined
            : findingMark;
        return (
          <button
            {...mapLinks(doorChipMapLink(chip))}
            {...mark}
            {...hintProps(
              disabledHint ?? chip.hint ?? chip.label,
              mark?.['aria-description'],
              name,
            )}
            aria-label={name}
            aria-pressed={chip.picked === true}
            className="timeline-door-chip timeline-door-option"
            data-dimmed={(picked !== undefined && chip.picked !== true) || undefined}
            data-picked={chip.picked || undefined}
            data-unavailable={chip.unavailable || undefined}
            disabled={disabled}
            {...(chip === anchor ? { id } : {})}
            key={chip.key}
            onClick={() => {
              if (chip.picked !== true) onPick(chip.key);
            }}
            type="button"
          >
            <DoorChipFace chip={chip} />
          </button>
        );
      })}
    </span>
  );
}

/**
 * A lockable door's lock as the doors open: shut and lit while locked, open and
 * dim while not. Locking the room's first door or unlocking its last is the
 * room's Lock Doors setting.
 */
function DoorLockToggle({
  door,
  index,
  interactions,
  lockedDoors,
}: {
  readonly door: WorkspaceLockedDoors['doors'][number];
  readonly index: number;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly lockedDoors: WorkspaceLockedDoors;
}) {
  const executeIntent = useCommandIntent();
  const interaction = requireWorkspaceInteraction(
    interactions.roomObjectEntries,
    lockedDoors.interactionKey,
  );
  return (
    <IconToggle
      disabled={door.lock !== undefined}
      disabledHint={
        door.lock === undefined
          ? undefined
          : door.lock === 'unreached'
            ? candidateWaitingHint
            : 'A room with a challenge switch never locks.'
      }
      icon={door.locked ? lockIcon : lockOpenIcon}
      name={`Lock Door ${index}`}
      onToggle={() => executeIntent(interaction.intentFor(door.exitKey))}
      pressed={door.locked}
    />
  );
}

/**
 * A batch's doors as the Doors open row's detail: the batch rules, then one
 * row per door. The exit pick and the way on sit on the room's last row.
 */
export function BatchDoorsDetail({
  interactions,
  lockedDoors,
  noteFor,
  node,
  repair,
  shows,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  /** The room's lockable doors, each toggled on its row. */
  readonly lockedDoors?: WorkspaceLockedDoors | undefined;
  readonly noteFor: DoorNoteFor;
  readonly node: BatchNode;
  /** The doors' repair or removal, where it sits under the doors. */
  readonly repair?: ReactNode;
  /** One way out's row alone under the batch rules, as its map mark opens it; else every row. */
  readonly shows?: TimelineDoorPart;
}) {
  const findingAnchor = useFindingAnchor();
  const showsDoor = (index: number) =>
    shows === undefined || (shows.kind === 'door' && shows.index === index);
  const shownExits: readonly BatchExit[] = [
    ...node.targets.map((target) => ({ kind: 'target' as const, target })),
    ...(node.kind === 'takeoverBatch'
      ? []
      : node.missingTargets.map((target) => ({ kind: 'missing' as const, target }))),
  ].filter((exit) => showsDoor(exit.target.index));
  const shownAdditionalExits = [
    shows === undefined || shows.kind === 'contract' ? node.zagreusContract : undefined,
    shows === undefined || shows.kind === 'chaos' ? node.chaos : undefined,
  ];
  // Where the doors lie past the plan end every door row is read-only together;
  // the end room's own doors still open inside the plan.
  const locked = useAuthoringLocked(node.owner);
  const lockFor = (exitKey: string, index: number) => {
    const door = lockedDoors?.doors.find((candidate) => candidate.exitKey === exitKey);
    return lockedDoors === undefined || door === undefined ? undefined : (
      <DoorLockToggle
        door={door}
        index={index}
        interactions={interactions}
        lockedDoors={lockedDoors}
      />
    );
  };
  return (
    <section
      aria-label="Door details"
      className="biome-batch-workbench door-workbench timeline-doors-detail"
      data-batch-kind={node.kind}
      data-topology-state={node.topologyState}
      {...findingAnchor(node.owner)}
      tabIndex={-1}
    >
      <div className="door-body" data-authoring-locked={locked || undefined} inert={locked}>
        <div className="door-batch">
          <BatchSettings interactions={interactions} noteFor={noteFor} node={node} />
        </div>
        <DoorRows ariaLabel="Door rows" role="group">
          <DoorRowsHeader
            {...(repair === undefined ? {} : { action: repair })}
            rewardNote={noteFor('rewardColumn')}
          />
          {/* One list keyed by exit, so a door keeps its row as its room is placed. */}
          {shownExits.map((exit) => (
            <BatchExitRow
              exit={exit}
              interactions={interactions}
              key={exit.target.exitKey}
              lock={lockFor(exit.target.exitKey, exit.target.index)}
              node={node}
            />
          ))}
          {shownAdditionalExits.map((control) =>
            control === undefined ? null : (
              <AdditionalExitRow
                control={control}
                interactions={interactions}
                key={workspaceInteractionKey(control.owner)}
              />
            ),
          )}
        </DoorRows>
      </div>
    </section>
  );
}

/**
 * A linked door as the Doors open row's detail, read as a one-door batch: its
 * pool line where it carries a pool, then its door into the linked room.
 */
export function LinkedDoorDetail({
  interactions,
  noteFor,
  outgoing,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly noteFor: DoorNoteFor;
  readonly outgoing: LinkedDoorOutgoing;
}) {
  const findingAnchor = useFindingAnchor();
  const locked = useAuthoringLocked(outgoing.owner);
  const { door } = outgoing;
  return (
    <section
      aria-label="Door details"
      className="biome-batch-workbench door-workbench timeline-doors-detail"
      {...findingAnchor(outgoing.owner)}
      tabIndex={-1}
    >
      <div className="door-body" data-authoring-locked={locked || undefined} inert={locked}>
        {outgoing.rewardPool === undefined ? null : (
          <div className="door-batch">
            <BatchRewardPool
              id={`${outgoing.marker.focusKey}-reward-store`}
              interactions={interactions}
              noteFor={noteFor}
              pool={outgoing}
            />
          </div>
        )}
        <DoorRows ariaLabel="Door rows" role="group">
          <DoorRowsHeader />
          <DoorRow
            ariaLabel={`${door.room.label} room offer`}
            identity={<DoorNumber index={1} />}
            map={{
              gameName: door.room.gameName,
              hostId: outgoing.marker.focusKey,
              points: door.room.map,
              title: door.room.label,
            }}
            mapLink={{ kind: 'door', doorIndex: 1 }}
            reward={
              <DoorRewardEditor
                door={door}
                idPrefix={`door-${outgoing.marker.focusKey}`}
                interactions={interactions}
                layout="row"
              />
            }
            room={
              <FixedRoomChip
                label={door.room.label}
                number={door.room.roomNumber}
                room={door.room.roomIcon}
              />
            }
            secondary={<DoorRewardHiddenTag door={door} />}
            state={{ available: true, picked: true }}
          />
        </DoorRows>
      </div>
    </section>
  );
}

function StartFrontier({
  interaction,
  interactions,
}: {
  readonly interaction: Extract<WorkspaceAuthoringFrontier, { readonly kind: 'start' }>;
  readonly interactions: WorkspaceInteractionCatalog;
}) {
  const start = requireWorkspaceInteraction(interactions.starts, interaction.interactionKey);
  return (
    <section className="frontier-actions biome-start-frontier">
      <BiomeEntryPicker interaction={start} />
    </section>
  );
}

function ExitFrontier({
  interactions,
  frontier,
  planEnd,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly frontier: Extract<WorkspaceAuthoringFrontier, { readonly kind: 'exitDecision' }>;
  readonly planEnd?: WorkspaceRoomPlanEnd | undefined;
}) {
  if (frontier.provisionalBatch === undefined) {
    throw new BiomeWorkspaceContractError(
      'An ordinary exit frontier must provide its provisional door workbench.',
    );
  }
  void planEnd;
  return (
    <BatchDoorsDetail
      interactions={interactions}
      noteFor={() => undefined}
      node={frontier.provisionalBatch}
    />
  );
}

export function AuthoringFrontier({
  frontier,
  interactions,
  planEnd,
}: {
  readonly frontier: WorkspaceAuthoringFrontier;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The plan-end action of the room whose doors this frontier authors. */
  readonly planEnd?: WorkspaceRoomPlanEnd | undefined;
}) {
  switch (frontier.kind) {
    case 'start':
      return <StartFrontier interaction={frontier} interactions={interactions} />;
    case 'exitDecision':
      return <ExitFrontier frontier={frontier} interactions={interactions} planEnd={planEnd} />;
    case 'hubVisit':
    case 'hubOpenSet':
      throw new BiomeWorkspaceContractError(
        'Hub structural frontiers must be rendered by HubDecisionWorkbench.',
      );
  }
}

/** The locked door a press opens: its door chip, or its name before the doors are known. */
export function UnlockedDoor({
  chip,
  label,
}: {
  readonly chip?: DoorChip;
  readonly label: string;
}) {
  return chip === undefined ? (
    <span>{label}</span>
  ) : (
    <DoorChips chips={[{ ...chip, locked: false }]} form="compact" label={label} />
  );
}
