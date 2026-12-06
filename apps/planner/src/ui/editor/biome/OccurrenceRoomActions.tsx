import { FeatureRollSlots } from './commerce/FeatureRollInteract';
import { StopNotice } from './StopNotice';
import { ArtworkChip } from '../rewards/TimelineChip';
import {
  Fragment,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { EncounterOutcomeChoice } from '@run-planner/engine/simulation';
import { semanticAddressKey } from '@run-planner/engine/authored-project';
import { doorEditorChosen } from '@planner/state/editorSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceRoomSummary,
  type WorkspaceEncounterPhase,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomActions,
  type WorkspaceRoomRerolls,
  type WorkspaceRoomLifecycleTimelineEntry,
  type WorkspaceNotReachedEntry,
  type WorkspaceShipPhasePresentation,
} from '@planner/projections/structured-workspace';
import {
  findingRevealEvent,
  PlanFeedbackScope,
  useFindingAnchor,
  useFindingMark,
} from '@planner/ui/feedback/useFindingTarget';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import {
  sharedWorkspaceInteraction,
  useOptionalWorkspaceInteraction,
} from '@planner/ui/controls/useWorkspaceInteraction';
import { WorkspaceStageContext } from '../workspaceStage';
import {
  boundaryMomentControls,
  effectMomentControl,
  encounterMomentControl,
  nemesisAnswerControl,
  wheelPickControl,
} from '@planner/projections/momentControls';
import { MomentControlList, MomentControlView } from './MomentControlView';
import { LifecycleBoundaryRow } from './RoomLifecycleBoundaryRow';
import { boundarySpokenLabel } from './lifecycleBoundaryLabel';
import { TimelineRow } from './TimelineRow';
import { PurgingPoolRefreshRow } from './commerce/PurgingPoolRefreshRow';
import { LiveRow, TimelineGapControl, type LivePartChip } from './LiveActions';
import {
  TimelineMapStageContext,
  TimelineMomentContext,
  type TimelineMapStage,
} from './timelineMapStage';
import {
  roomTimelineSequence,
  type TimelineSequenceItem,
} from '@planner/projections/timelineSequence';
import { RowRewardName } from './RowRewardName';
import { RowNpcName } from './RowNpcName';
import { RowFlowField, RowFlowScope } from './rowFlow';
import {
  RowDraftContext,
  type RowDraft,
  type RowFlowFields,
  RowHeldContext,
  type RowPending,
} from './rowFlowContext';
import { npcPortrait } from '@planner/ui/artwork/npcs/npcArtwork';
import { unknownArtwork } from '@planner/ui/artwork/unknownArtwork';
import { RoomActionEntryAnchor } from './RoomActionEntryAnchor';
import { roomActionRemoval, rowRemovalOwned } from './roomActionRemoval';
import {
  RoomActionArtificerOutput,
  RoomActionInlineEditors,
  RoomActionMysteryGod,
  RoomActionVerb,
} from './RoomActionInlineEditors';
import { RoomActionRemovalControl } from './RoomActionOrderingControls';
import { roomActionReorderPositions } from './room-action-placement';
import { TimelineReorderHandle, TimelineReorderStatus } from './TimelineReorderHandle';
import { useTimelineReorder } from './useTimelineReorder';
import { DoorRerollRowReward } from './RoomRerolls';
import { UnlockedDoor } from './DecisionWorkbench';
import { UnlockExitFightControl } from './UnlockExitFightControl';
import { RewardWheelWorkbench } from './locals/RewardWheelWorkbench';
import { doorChipsAt, wheelOfferChips, wheelOfferSteps, type DoorChip } from './doorSummary';
import { NemesisEventPending, NemesisInteractionSentence } from './NemesisEventEditor';
import { StygianWellTwistChips } from './commerce/StygianWellTwist';
import { TravelDealLine } from './commerce/PurchaseRowControls';
import { SpawnCopyChips, SpawnedLootRow } from './SpawnedLootRow';
import { FightGoldAmount, GoldAmount, PurchaseCost } from './commerce/GoldAmount';
import { hintProps } from '@planner/ui/controls/hint';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { roomActionIcon, type ArtRoom } from '@planner/ui/artwork/roomArtwork';
import { pickupSourceBadgeIcon } from '@planner/ui/artwork/sourceBadgeArtwork';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { DoorsOpenBanner, LeaveRow, type TimelineDoors } from './TimelineDoors';
import { TextGlyph } from '@planner/ui/controls/TextGlyph';
type ActionSupplement = Extract<
  WorkspaceRoomLifecycleTimelineEntry,
  { readonly kind: 'action' }
>['supplement'];

/**
 * A decision being filled, drawn on its own row from its staged edit: the row it reopens, or the
 * new row where it lands. The row keeps its key, anchor and place; what it shows is staged.
 */
interface PendingRow {
  readonly draft: RowDraft;
  /** The row, its supplement, its room's actions and interactions as the staged edit has them. */
  readonly row: WorkspaceRoomActions['rows'][number];
  readonly supplement: ActionSupplement;
  readonly actions: WorkspaceRoomActions;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The row already stands published, drawn pending on that row. */
  readonly placed: boolean;
  /** Where a new row lands: before this placed row, else beside the live row. */
  readonly before?: string;
  /** The map stage the row stands on once placed. */
  readonly mapStage: TimelineMapStage;
}

/**
 * The engine lists outcome choices only for an entered room. Unentered, every outcome
 * control its phase carries shows, so a retained value stays clearable; Anomaly cleared
 * belongs to the room's entry and waits for it.
 */
const unenteredOutcomeChoices = (
  Object.entries({
    aetos: true,
    gorgonCondition: true,
    nemesisBet: true,
    nemesisEvent: true,
    anomalyCleared: false,
  } satisfies Record<EncounterOutcomeChoice, boolean>) as [EncounterOutcomeChoice, boolean][]
).flatMap(([choice, shown]) => (shown ? [choice] : []));

const noPending: RowPending = Object.freeze({ fields: new Map() });

/** A room's door rerolls as a decision being filled leaves them, its press among them. */
function stagedRerolls(draft: RowDraft, interactionKey: string): WorkspaceRoomRerolls | undefined {
  for (const biome of draft.staged.workspace.route.biomes)
    for (const node of biome.nodes)
      if ('rerolls' in node && node.rerolls?.interactionKey === interactionKey) return node.rerolls;
  return undefined;
}

/** The decision whose staged dialog is open, drawn as the row it settles into behind it. */
function useDialogDraft(): RowDraft | undefined {
  const edit = useAppSelector((state) => state.editorSession.stagedEdit ?? null);
  const stage = useContext(WorkspaceStageContext);
  const loadable = useMemo(
    () =>
      edit?.rowKey === undefined || stage === undefined
        ? undefined
        : sharedWorkspaceInteraction(stage(edit.commands)),
    [edit, stage],
  );
  const { activate, result } = useOptionalWorkspaceInteraction(loadable);
  useEffect(() => {
    activate();
    // Stages once per dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadable]);
  const [scope] = useState<RowFlowFields>(() => ({ fields: new Map() }));
  return useMemo(
    () =>
      edit?.rowKey === undefined || result === undefined
        ? undefined
        : { staged: result, rowKey: edit.rowKey, scope, pending: noPending },
    [edit, result, scope],
  );
}

/**
 * Authored rows past the room's stop, dimmed in Timeline order until the walk reaches them;
 * collapsed and inert until opened. Navigation to a control in it opens it.
 */
function NotReachedGroup({
  children,
  count,
}: {
  readonly children: ReactNode;
  readonly count: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (list === null) return undefined;
    // Opens at once, so the landing control can take focus in the same navigation.
    const reveal = () => {
      list.removeAttribute('inert');
      setExpanded(true);
    };
    list.addEventListener(findingRevealEvent, reveal);
    return () => list.removeEventListener(findingRevealEvent, reveal);
  }, []);
  return (
    <section aria-label="Not reached yet" className="room-action-not-reached">
      <div className="local-reward-heading">
        <h5>
          <button
            aria-controls={listId}
            aria-expanded={expanded}
            className="room-action-not-reached-toggle"
            onClick={() => setExpanded((open) => !open)}
            type="button"
          >
            <span aria-hidden="true" className="room-action-not-reached-caret">
              <TextGlyph name={expanded ? 'expanded' : 'collapsed'} />
            </span>
            Not reached yet
            <span className="room-action-not-reached-count">{count}</span>
          </button>
        </h5>
      </div>
      <ol className="room-action-list" id={listId} inert={!expanded} ref={listRef}>
        {children}
      </ol>
    </section>
  );
}

export function RoomActionsWorkbench({
  actions,
  children,
  doors,
  encounterPhases,
  idPrefix,
  interactions,
  renderRowContent,
  mode,
  room,
}: {
  readonly actions?: WorkspaceRoomActions;
  readonly children?: ReactNode;
  /** The room's doors, on the Timeline that opens them. */
  readonly doors?: TimelineDoors | undefined;
  readonly encounterPhases?: readonly WorkspaceEncounterPhase[];
  readonly idPrefix?: string;
  readonly interactions: WorkspaceInteractionCatalog;
  /** Consumer-owned leaf editor for one exact shared timeline row. */
  readonly renderRowContent?: (row: WorkspaceRoomActions['rows'][number]) => ReactNode;
  /** The room whose Timeline this is, which owns its encounter choices and Boss draws. */
  readonly room: WorkspaceRoomSummary;
  readonly mode:
    | { readonly kind: 'roomTimeline' }
    | {
        readonly kind: 'shipPhase';
        readonly phase: WorkspaceShipPhasePresentation;
        /** Every Ship phase, to name the phase a move crosses into. */
        readonly phases: readonly WorkspaceShipPhasePresentation[];
      }
    | {
        readonly kind: 'shipRepairs';
        readonly rows: readonly WorkspaceRoomActions['rows'][number][];
      };
}) {
  const executeIntent = useCommandIntent();
  const artRoom: ArtRoom = { biomeKey: room.address.biomeKey, gameName: room.gameName };
  const findingAnchor = useFindingAnchor();
  const findingMark = useFindingMark();
  const reorder = useTimelineReorder();
  const { attachRoot } = reorder;
  const [announcement, setAnnouncement] = useState('');
  // A decision being filled: from a picker on the Timeline, else behind its staged dialog.
  const [pickerDraft, setPickerDraft] = useState<RowDraft>();
  const dialogDraft = useDialogDraft();
  const draft = pickerDraft ?? dialogDraft;
  // A Ship opens its doors in its last phase; every other room on its one Timeline.
  const roomDoors =
    mode.kind === 'roomTimeline' ||
    (mode.kind === 'shipPhase' && mode.phase.key === mode.phases.at(-1)?.key)
      ? doors
      : undefined;
  // A Ship phase that a wheel follows opens it like doors: its offers, then its pick.
  const phaseWheel = mode.kind === 'shipPhase' ? mode.phase.wheel : undefined;
  const wheelMarkers =
    phaseWheel === undefined
      ? []
      : [phaseWheel.marker, ...phaseWheel.offers.map((offer) => offer.control.marker)];
  const wheelHoldsFindings = wheelMarkers.some(
    (marker) => findingMark(marker.address)['data-has-findings'],
  );
  // A wheel's popover opens when asked, by the user or by navigation to the wheel or an offer;
  // a choice holds until the next navigation.
  const dispatch = useAppDispatch();
  const wheelChoiceKey =
    phaseWheel === undefined || actions === undefined
      ? undefined
      : `${actions.interactionKey}:wheel:${phaseWheel.key}`;
  const wheelChoice = useAppSelector((state) =>
    wheelChoiceKey === undefined
      ? undefined
      : state.editorSession.doorEditorChoices?.[wheelChoiceKey],
  );
  const navigationRevision = useAppSelector(
    (state) => state.editorSession.semanticNavigationRevision,
  );
  const focusedOwner = useAppSelector((state) => state.editorSession.focusedSemanticOwner);
  const wheelRequested =
    focusedOwner !== null &&
    wheelMarkers.some(
      (marker) => semanticAddressKey(marker.address) === semanticAddressKey(focusedOwner),
    );
  const wheelExpanded =
    (wheelRequested &&
      (wheelChoice === undefined || wheelChoice.navigationRevision !== navigationRevision)) ||
    (wheelChoice?.expanded === true && wheelChoice.navigationRevision === navigationRevision);
  const wheelDoors: TimelineDoors | undefined =
    phaseWheel === undefined || actions === undefined
      ? undefined
      : {
          noun: 'offer' as const,
          summary: { chips: wheelOfferChips(phaseWheel, 'first'), label: 'Offer summary' },
          detail: (
            <RewardWheelWorkbench
              inTimeline
              interactions={interactions}
              occurrence={actions.owner}
              wheel={phaseWheel}
            />
          ),
          expanded: wheelExpanded,
          onExpandedChange: (expanded: boolean) =>
            dispatch(
              doorEditorChosen({
                room: `${actions.interactionKey}:wheel:${phaseWheel.key}`,
                choice: { expanded, navigationRevision },
              }),
            ),
          holdsFindings: wheelHoldsFindings,
        };
  // A room whose walk stops in it has not reached its doors, unless it stops at their opening,
  // which keeps its doors and Leave row to repair; a saved end keeps its last row.
  const doorsWait = actions?.timeline.doorsWait === true;
  // The map opens at the room's doors, or on a Ship tab at the wheel it shows: its own
  // marker and every row ranked after it stand on the open map.
  const mapOpening = (
    timeline: readonly WorkspaceRoomLifecycleTimelineEntry[],
  ): { readonly afterRank: number | undefined; readonly wheelKey?: string } => {
    if (phaseWheel === undefined) return { afterRank: actions?.timeline.doorsAfterRank };
    const wheelsOpen = timeline.find(
      (entry) =>
        entry.kind === 'boundary' &&
        entry.boundary.kind === 'wheelsOpen' &&
        entry.boundary.wheelKey === phaseWheel.key,
    );
    return {
      afterRank: wheelsOpen?.kind === 'boundary' ? wheelsOpen.dropIndex : undefined,
      wheelKey: phaseWheel.key,
    };
  };
  const entryMapStage = (
    entry: WorkspaceRoomLifecycleTimelineEntry,
    opening: ReturnType<typeof mapOpening>,
  ): TimelineMapStage => {
    switch (entry.kind) {
      case 'boundary':
        return (
          opening.wheelKey === undefined
            ? entry.boundary.kind === 'doorsOpened'
            : entry.boundary.kind === 'wheelsOpen' && entry.boundary.wheelKey === opening.wheelKey
        )
          ? 'open'
          : 'closed';
      case 'spawned':
        return opening.wheelKey !== undefined && entry.moment === 'wheelsOpen' ? 'open' : 'closed';
      case 'action':
      case 'automaticEffect':
        return opening.afterRank !== undefined && entry.rank > opening.afterRank
          ? 'open'
          : 'closed';
    }
  };
  const mapStageKey = (entry: WorkspaceRoomLifecycleTimelineEntry): string => {
    switch (entry.kind) {
      case 'boundary':
        return `stage:${entry.boundary.key}`;
      case 'action':
        return `stage:${entry.actionKey}`;
      case 'spawned':
        return `stage:spawned:${entry.key}`;
      case 'automaticEffect':
        return `stage:${workspaceInteractionKey(entry.address)}`;
    }
  };
  // The decision being filled, drawn on the row it reopens or as the new row where it lands.
  const pendingRow = ((): PendingRow | undefined => {
    if (draft === undefined || actions === undefined) return undefined;
    const staged = draft.staged.workspace.roomOf(actions.owner)?.roomActions;
    if (staged === undefined) return undefined;
    const placed = new Set(
      actions.timeline.entries.flatMap((entry) =>
        entry.kind === 'action' ? [entry.actionKey] : [],
      ),
    );
    const entry = staged.timeline.entries.find(
      (candidate) =>
        candidate.kind === 'action' &&
        (draft.rowKey === undefined
          ? !placed.has(candidate.actionKey)
          : candidate.actionKey === draft.rowKey),
    );
    if (entry?.kind !== 'action') return undefined;
    const row = staged.rows.find((candidate) => candidate.key === entry.actionKey);
    if (row === undefined) return undefined;
    const before =
      draft.gap === undefined
        ? undefined
        : actions.rows.find((candidate) => candidate.rank === draft.gap! + 1)?.key;
    return {
      draft,
      row,
      supplement: entry.supplement,
      actions: staged,
      interactions: draft.staged.workspace.interactions,
      placed: placed.has(row.key),
      ...(before === undefined ? {} : { before }),
      mapStage: entryMapStage(entry, mapOpening(staged.timeline.entries)),
    };
  })();
  // A door or wheel offer as the unlocks and presses ranked before a gap leave it.
  const partChip: LivePartChip = (part, gap) => {
    if (actions === undefined) return undefined;
    const wheelPhase =
      part.kind === 'wheelOffer' && mode.kind === 'shipPhase'
        ? mode.phases.find((phase) => phase.wheel?.key === part.wheelKey)
        : undefined;
    const chips: readonly DoorChip[] =
      part.kind === 'door'
        ? (doors?.summary?.chips ?? [])
        : wheelPhase?.wheel === undefined
          ? []
          : wheelOfferChips(wheelPhase.wheel, 'first');
    const steps =
      part.kind === 'door' ? (doors?.steps ?? []) : wheelOfferSteps(wheelPhase?.wheelRerolls);
    const ranks = new Map(actions.rows.map((row) => [row.key, row.rank]));
    const step = steps
      .filter((candidate) => {
        const rank = ranks.get(candidate.actionKey);
        return rank !== null && rank !== undefined && rank <= gap;
      })
      .at(-1);
    const key = part.kind === 'door' ? part.exitKey : part.offerKey;
    return (step === undefined ? chips : doorChipsAt(chips, step.doors)).find(
      (chip) => chip.key === key,
    );
  };
  const liveRow =
    actions?.live === undefined ? null : (
      <LiveRow
        announce={setAnnouncement}
        artRoom={artRoom}
        interactions={interactions}
        live={actions.live}
        partChip={partChip}
      />
    );
  // The Timeline's rows in the order the room's sequence gives them, each under its moment.
  const sequence = roomTimelineSequence({
    actions,
    doors,
    ...(mode.kind === 'shipPhase' ? { phase: mode.phase, phases: mode.phases } : {}),
  });
  const renderSequence = (
    timeline: readonly WorkspaceRoomLifecycleTimelineEntry[],
    render: (entry: WorkspaceRoomLifecycleTimelineEntry) => ReactNode[],
  ): ReactNode[] => {
    const opening = mapOpening(timeline);
    const staged = (entry: WorkspaceRoomLifecycleTimelineEntry, nodes: ReactNode[]): ReactNode[] =>
      nodes.length === 0
        ? []
        : [
            <TimelineMapStageContext.Provider key="stage" value={entryMapStage(entry, opening)}>
              {nodes}
            </TimelineMapStageContext.Provider>,
          ];
    const itemNodes = (item: TimelineSequenceItem): ReactNode[] => {
      switch (item.kind) {
        case 'entry':
          return staged(item.entry, render(item.entry));
        case 'wheelsOpen':
          return wheelDoors === undefined
            ? []
            : staged(item.entry, [
                <DoorsOpenBanner
                  doors={wheelDoors}
                  key="wheel-open"
                  label={item.entry.label}
                  phaseTitle={item.entry.phaseTitle}
                />,
              ]);
        case 'selectWheel': {
          const row = (
            <LeaveRow
              choice
              {...(item.anchor === undefined ? {} : { gap: gapAbove(item.anchor.rank) })}
              key={`select:${item.wheel.key}`}
              label="Select wheel"
            >
              <MomentControlView
                control={wheelPickControl(item.wheel)}
                interactions={interactions}
                room={room}
              />
            </LeaveRow>
          );
          // Beside its offers the choice stands on the open wheel; at its own row, where that is.
          return item.anchor === undefined
            ? [
                <TimelineMapStageContext.Provider key="stage" value="open">
                  {row}
                </TimelineMapStageContext.Provider>,
              ]
            : staged(item.anchor, [row]);
        }
        case 'next': {
          if (liveRow === null) return [];
          return [<Fragment key="live">{liveRow}</Fragment>];
        }
        case 'doorsOpened':
          return roomDoors === undefined ? [] : [<DoorsOpenBanner doors={roomDoors} key="doors" />];
        case 'leave':
          return roomDoors === undefined
            ? []
            : [
                <TimelineMapStageContext.Provider key="leave" value="left">
                  {roomDoors.leave}
                </TimelineMapStageContext.Provider>,
              ];
      }
    };
    const itemKey = (item: TimelineSequenceItem): string =>
      item.kind === 'entry'
        ? mapStageKey(item.entry)
        : item.kind === 'wheelsOpen'
          ? 'wheel-open'
          : item.kind === 'selectWheel'
            ? `select:${item.wheel.key}`
            : item.kind;
    // A new row being filled lands where it will be placed, keyed as it will be once placed so
    // that it stays the same row when its edit is taken.
    const lands = (item: TimelineSequenceItem): boolean =>
      pendingRow !== undefined &&
      !pendingRow.placed &&
      (pendingRow.before === undefined
        ? item.kind === 'next'
        : item.kind === 'entry' &&
          item.entry.kind === 'action' &&
          item.entry.actionKey === pendingRow.before);
    return sequence.flatMap((item) => {
      const nodes = itemNodes(item);
      const placed =
        nodes.length === 0
          ? []
          : [
              <TimelineMomentContext.Provider key={itemKey(item)} value={item.moment}>
                {nodes}
              </TimelineMomentContext.Provider>,
            ];
      if (pendingRow === undefined || !lands(item)) return placed;
      const landing = (
        <TimelineMomentContext.Provider key={`stage:${pendingRow.row.key}`} value={item.moment}>
          {[
            <TimelineMapStageContext.Provider key="stage" value={pendingRow.mapStage}>
              {[
                <Fragment key={pendingRow.row.key}>
                  {renderRow(pendingRow.row, undefined, false, pendingRow)}
                </Fragment>,
              ]}
            </TimelineMapStageContext.Provider>,
          ]}
        </TimelineMomentContext.Provider>
      );
      return [landing, ...placed];
    });
  };
  if (actions === undefined && mode.kind === 'roomTimeline') {
    if ((encounterPhases === undefined || idPrefix === undefined) && roomDoors === undefined)
      return null;
    return (
      <section aria-label="Room Timeline" className="room-actions-workbench">
        {(encounterPhases ?? [])
          .filter((phase) => phase.timelineAnchor !== undefined)
          .map((phase) => (
            <MomentControlView
              control={encounterMomentControl({
                phase,
                start: true,
                choices: unenteredOutcomeChoices,
              })}
              interactions={interactions}
              key={workspaceInteractionKey(phase.address)}
              room={room}
            />
          ))}
        {roomDoors === undefined ? null : (
          <>
            <div className="room-timeline-main">
              <ol aria-label="Room timeline" className="room-action-list">
                {renderSequence([], () => [])}
              </ol>
            </div>
          </>
        )}
      </section>
    );
  }
  const interaction =
    actions === undefined
      ? undefined
      : requireWorkspaceInteraction(interactions.roomActions, actions.interactionKey);
  const apply = (proposalKey: string): void => {
    const proposal = interaction?.proposals.find((candidate) => candidate.key === proposalKey);
    if (interaction === undefined || proposal?.structurallyAuthorable !== true) return;
    executeIntent(interaction.intentFor(proposalKey));
  };
  const renderSupplement = (
    supplement: Extract<
      WorkspaceRoomLifecycleTimelineEntry,
      { readonly kind: 'boundary' | 'action' }
    >['supplement'],
    at: WorkspaceInteractionCatalog = interactions,
  ): ReactNode => {
    if (supplement === undefined) return null;
    // A Nemesis interaction is its row's own sentence, her answer included.
    const events = 'kind' in supplement ? supplement.events : supplement;
    return events === undefined ? null : (
      <MomentControlView control={encounterMomentControl(events)} interactions={at} room={room} />
    );
  };
  const publishedInteractions = interactions;
  const shipPhases = mode.kind === 'shipPhase' ? mode.phases : undefined;
  const phaseOf =
    shipPhases === undefined
      ? undefined
      : (rowKey: string) =>
          shipPhases.find((phase) =>
            phase.timeline.some((entry) => entry.kind === 'action' && entry.actionKey === rowKey),
          )?.label;
  const visibleTimeline =
    mode.kind === 'roomTimeline'
      ? (actions?.timeline.entries ?? [])
      : mode.kind === 'shipPhase'
        ? mode.phase.timeline
        : [];
  const reorderBanners = visibleTimeline.flatMap((entry) =>
    entry.kind === 'boundary'
      ? [
          {
            key: entry.boundary.key,
            label: boundarySpokenLabel(entry.label, entry.fieldsCage),
            kind: entry.boundary.kind,
            dropIndex: entry.dropIndex,
          },
        ]
      : [],
  );
  // A marker hangs under the row that triggered it only where that row shows in the same list.
  const renderBoundary = (
    entry: Extract<WorkspaceRoomLifecycleTimelineEntry, { readonly kind: 'boundary' }>,
    list: readonly WorkspaceRoomLifecycleTimelineEntry[],
  ) => {
    const underTrigger =
      entry.triggerActionKey !== undefined &&
      list.some(
        (candidate) =>
          candidate.kind === 'action' && candidate.actionKey === entry.triggerActionKey,
      );
    const boundary = entry.boundary;
    const doorsOpen = boundary.kind === 'doorsOpened' && !doorsWait ? roomDoors : undefined;
    const supplement = renderSupplement(entry.supplement);
    const modifiers = supplement === null ? [] : [supplement];
    // A fight's gold sits on the banner where it is over; a Nemesis bet the phase settles is
    // summed into it. A room's urn gold shows as it is entered.
    const fightGold =
      entry.fightOver === true && 'phaseKey' in boundary
        ? actions?.phaseFightGold?.find((fight) => fight.phaseKey === boundary.phaseKey)?.gold
        : boundary.kind === 'roomEntered'
          ? actions?.entryGold
          : undefined;
    const bannerControls = modifiers;
    const bannerMoney = fightGold === undefined ? undefined : <FightGoldAmount gold={fightGold} />;
    return (
      <Fragment key={entry.boundary.key}>
        <LifecycleBoundaryRow
          boundary={entry.boundary}
          {...(bannerControls.length === 0
            ? {}
            : {
                controls: bannerControls.map((node, index) => (
                  <Fragment key={index}>{node}</Fragment>
                )),
              })}
          money={
            bannerMoney === undefined ? undefined : (
              <span className="timeline-banner-gold">{bannerMoney}</span>
            )
          }
          label={entry.label}
          phaseTitle={entry.phaseTitle}
          {...(doorsOpen === undefined ? {} : { doors: doorsOpen })}
          {...(entry.fieldsCage === undefined ? {} : { fieldsCage: entry.fieldsCage })}
          {...(underTrigger ? { underTrigger: true } : {})}
          {...(entry.supplement?.identityLabel !== undefined
            ? {
                identity: {
                  label: entry.supplement.identityLabel,
                  owner: entry.supplement.phase.address,
                },
              }
            : {})}
        />
        <MomentControlList
          controls={boundaryMomentControls(boundary, room)}
          interactions={interactions}
          room={room}
        />
      </Fragment>
    );
  };
  const renderSpawned = (
    entry: Extract<WorkspaceRoomLifecycleTimelineEntry, { readonly kind: 'spawned' }>,
  ) => (
    <SpawnedLootRow
      artRoom={artRoom}
      groups={entry.groups}
      key={`spawned:${entry.key}`}
      label={entry.label}
      rows={actions?.rows ?? []}
      {...(entry.underCause ? { underCause: true } : {})}
      {...(entry.unlocks ? { unlocks: true } : {})}
    />
  );
  // The `+` above a ranked row offers the gap before it.
  const gapAbove = (rank: number | null) =>
    rank === null || actions?.live === undefined ? undefined : (
      <TimelineGapControl
        announce={setAnnouncement}
        artRoom={artRoom}
        gap={actions.live.gaps.find((gap) => gap.index === rank - 1)}
        interactions={interactions}
        live={actions.live}
        partChip={partChip}
      />
    );
  const renderRow = (
    standing: WorkspaceRoomActions['rows'][number],
    standingSupplement?: ActionSupplement,
    // A row past the stop is not reordered until the walk reaches it.
    waiting = false,
    pending?: PendingRow,
  ) => {
    if (actions === undefined) return null;
    // A decision being filled is drawn on its row from its staged edit, with that edit's
    // readiness and findings, and so are the lines the row owns; its anchor and key stay published.
    const row = pending?.row ?? standing;
    const supplement = pending === undefined ? standingSupplement : pending.supplement;
    const own = pending?.placed === false ? undefined : standing;
    const roomActions = pending?.actions ?? actions;
    const interactions = pending?.interactions ?? publishedInteractions;
    // Her event not picked yet while it is filled, the row stands as before she is answered.
    const eventAsked = pending?.draft.pending.fields.get('event')?.kind === 'empty';
    const nemesisInteraction =
      supplement?.kind === 'nemesisInteraction'
        ? interactions.nemesisEvents.get(workspaceInteractionKey(supplement.owner))
        : undefined;
    const nemesisValue = eventAsked ? null : nemesisInteraction?.value;
    const nemesisAnswer = nemesisAnswerControl(supplement);
    const proposals = row.proposalKeys.flatMap((key) => {
      const proposal = roomActions.proposals.find((candidate) => candidate.key === key);
      return proposal === undefined ? [] : [proposal];
    });
    // A Talk row that names no one shows the unknown face for its NPC.
    const portrait =
      row.labelParts?.unknown === true ? unknownArtwork : npcPortrait(row.labelParts?.npcKey);
    // A Talk row's portrait names the NPC, so the row leads with no second icon.
    // A used object is named by its own chip after the verb, so it leads with no icon.
    const objectChip =
      row.labelParts?.object === true
        ? roomActionIcon(row.reference, artRoom, row.sourceFamily, row.challengeSwitchKind)
        : undefined;
    const icon =
      portrait === undefined && objectChip === undefined
        ? roomActionIcon(row.reference, artRoom, row.sourceFamily, row.challengeSwitchKind)
        : undefined;
    const mysteryGod = row.labelParts === undefined ? undefined : row.rewardPayload?.mysteryGod;
    // A press on a door reads as its verb, then the door and its new reward as chips.
    const reference = row.reference;
    const pressedWheelPhase =
      reference.kind === 'reroll' &&
      reference.target.kind === 'wheelOffer' &&
      mode.kind === 'shipPhase'
        ? mode.phases.find(
            (phase) =>
              reference.target.kind === 'wheelOffer' &&
              phase.wheel?.key === reference.target.wheelKey,
          )
        : undefined;
    const doorPress =
      reference.kind !== 'reroll'
        ? undefined
        : reference.target.kind !== 'wheelOffer'
          ? doors?.rerolls
          : pressedWheelPhase?.wheelRerolls;
    const pressChips =
      pressedWheelPhase?.wheel !== undefined
        ? wheelOfferChips(pressedWheelPhase.wheel, 'first')
        : doors?.chips;
    // A pressed locked door shows as the Doors open row shows it.
    const unlockedDoorChip =
      reference.kind === 'unlockExit'
        ? doors?.summary?.chips.find((chip) => chip.key === reference.exitKey)
        : undefined;
    // Both required scopes read as one kind; the row's place on the spine shows its deadline.
    const actionAccent = row.stale
      ? undefined
      : row.participation === 'optional'
        ? 'optional'
        : row.requiredScope === undefined
          ? undefined
          : 'required';
    const removeRow = (): void => {
      const removal = roomActionRemoval(row, actions, interactions);
      if (removal !== undefined) executeIntent(removal);
    };
    const sourceBadge = pickupSourceBadgeIcon(row.sourceFamily, row.challengeSwitchKind);
    // The row's name: a reward's icon, an NPC's portrait, or its words.
    const rowName =
      row.labelParts === undefined ? null : row.labelParts.traitKey !== undefined ? (
        <ArtworkChip icon={traitIcon(row.labelParts.traitKey)} label={row.labelParts.name} />
      ) : objectChip !== undefined ? (
        <ArtworkChip icon={objectChip} label={row.labelParts.name} />
      ) : (
        <strong
          {...(row.labelParts.origin === undefined || row.labelParts.reward !== undefined
            ? {}
            : {
                // A name without an icon carries its origin itself, on hover and focus.
                ...hintProps(row.labelParts.origin),
                'aria-label': row.labelParts.name,
                className: 'timeline-row-origin',
                role: 'group',
                tabIndex: 0,
              })}
        >
          {row.labelParts.reward === undefined ? (
            portrait === undefined ? (
              row.labelParts.name
            ) : (
              <RowNpcName name={row.labelParts.name} portrait={portrait} />
            )
          ) : (
            <RowRewardName
              boosted={row.labelParts.reward.boosted}
              {...(row.labelParts.reward.devotionRole === undefined
                ? {}
                : { devotionRole: row.labelParts.reward.devotionRole })}
              {...(row.labelParts.reward.itemKey === undefined
                ? {}
                : { itemKey: row.labelParts.reward.itemKey })}
              {...(row.madeBy === undefined
                ? {}
                : {
                    madeBy: {
                      madeBy: row.madeBy,
                      announce: setAnnouncement,
                      artRoom,
                      interactions,
                      live: actions.live,
                    },
                  })}
              name={row.labelParts.name}
              offer={row.labelParts.reward.offer}
              {...(row.labelParts.origin === undefined ? {} : { origin: row.labelParts.origin })}
              {...(row.labelParts.place === undefined ? {} : { place: row.labelParts.place })}
              {...(sourceBadge === undefined ? {} : { sourceBadge })}
            />
          )}
          {row.travelDeal ? <span className="visually-hidden"> · Travel Deal offer</span> : null}
        </strong>
      );
    const plan = pending?.draft.staged.workspace;
    // Staged with a stand-in pick, the row's later decisions and what they spawn are not known.
    const labelOnly = pending?.draft.labelOnly === true;
    return (
      <Fragment key={row.key}>
        <RowHeldContext.Provider value={pending !== undefined}>
          <RowFlowScope {...(pending === undefined ? {} : { draft: pending.draft })}>
            <PlanFeedbackScope plan={plan}>
              <TimelineRow
                gap={waiting || pending !== undefined ? undefined : gapAbove(row.rank)}
                data-action-accent={actionAccent}
                data-door-press={doorPress === undefined ? undefined : ''}
                data-blocking-product={row.blockingProduct}
                data-in-order={row.rank === null ? 'false' : 'true'}
                {...(own === undefined
                  ? {}
                  : {
                      'data-reorder-anchor': own.rank === null ? undefined : own.key,
                      'data-room-action-key': own.key,
                      ...findingAnchor(own.address),
                      tabIndex: -1,
                    })}
                {...(pending === undefined ? {} : { className: 'timeline-row-pending' })}
                kind="action"
                handle={
                  row.rank !== null && !waiting && pending === undefined ? (
                    <TimelineReorderHandle
                      findingMark={findingMark(row.address, 'move')}
                      item={{
                        key: row.key,
                        label: row.label,
                        positions: roomActionReorderPositions(
                          roomActions.rows,
                          row,
                          proposals,
                          phaseOf,
                          reorderBanners,
                        ),
                        onMove: apply,
                      }}
                      session={reorder}
                    />
                  ) : null
                }
                label={
                  <>
                    {icon === undefined ? null : (
                      <span className="timeline-row-icon">
                        <ArtworkIcon className="artwork-label-icon" source={icon} />
                        {row.travelDeal ? (
                          <ArtworkIcon
                            className="corner-badge timeline-slot-badge timeline-travel-deal-badge"
                            source={traitIcon('RestockBoon')}
                          />
                        ) : row.slot === undefined ? null : (
                          <span
                            aria-hidden="true"
                            className="corner-badge text-badge timeline-slot-badge"
                          >
                            {row.slot}
                          </span>
                        )}
                      </span>
                    )}
                    {doorPress !== undefined || row.unlockDoorLabel !== undefined ? (
                      <strong>{row.verb}</strong>
                    ) : nemesisInteraction !== undefined &&
                      nemesisValue !== null &&
                      nemesisValue !== undefined ? (
                      <NemesisInteractionSentence
                        {...(nemesisAnswer === undefined
                          ? {}
                          : {
                              answer: (
                                <MomentControlView
                                  control={nemesisAnswer}
                                  interactions={interactions}
                                  room={room}
                                />
                              ),
                            })}
                        interaction={nemesisInteraction}
                        owner={row.address}
                      />
                    ) : row.labelParts === undefined ? (
                      // A reroll's object icon and die already say what it does.
                      row.featureRoll === undefined ? (
                        <strong>{row.label}</strong>
                      ) : (
                        <span className="visually-hidden">{row.label}</span>
                      )
                    ) : (
                      <>
                        {row.labelParts.verb === undefined ? null : (
                          <RoomActionVerb
                            announce={setAnnouncement}
                            artRoom={artRoom}
                            interactions={interactions}
                            {...(actions.live === undefined ? {} : { live: actions.live })}
                            row={row}
                            verb={row.labelParts.verb}
                          />
                        )}
                        {mysteryGod === undefined ? (
                          row.stygianWellTwist === undefined ? (
                            rowName
                          ) : (
                            <StygianWellTwistChips
                              bought={rowName}
                              interactions={interactions}
                              label={row.label}
                              twist={row.stygianWellTwist}
                            />
                          )
                        ) : (
                          <>
                            <RowRewardName
                              name="Mystery Boon"
                              offer={{ rewardType: 'BlindBoxLoot' }}
                            />
                            <RoomActionMysteryGod
                              announce={setAnnouncement}
                              artRoom={artRoom}
                              interactions={interactions}
                              {...(actions.live === undefined ? {} : { live: actions.live })}
                              row={row}
                            />
                          </>
                        )}
                        {row.labelParts.tag === undefined ||
                        // A Ship phase tab already names the wheel's phase.
                        (mode.kind === 'shipPhase' &&
                          row.reference.kind === 'interactWheelReward') ? null : (
                          <span className="text-badge timeline-row-tag">{row.labelParts.tag}</span>
                        )}
                      </>
                    )}
                    {row.roll === undefined ? null : (
                      <span
                        {...hintProps(`Roll ${row.roll}`, undefined, `Roll ${row.roll}`)}
                        aria-label={`Roll ${row.roll}`}
                        className="timeline-row-icon timeline-roll-die"
                        role="img"
                      >
                        <img alt="" className="artwork-label-icon" src={rerollDieArtwork} />
                        <span
                          aria-hidden="true"
                          className="corner-badge text-badge timeline-slot-badge"
                        >
                          {row.roll}
                        </span>
                      </span>
                    )}
                    {row.featureRoll === undefined ? null : (
                      // A reroll's restocked slots follow its die on the label's line.
                      <FeatureRollSlots
                        feature={row.featureRoll.feature}
                        interactions={interactions}
                        label={row.label}
                        slots={row.featureRoll.slots}
                      />
                    )}
                    <RoomActionArtificerOutput
                      announce={setAnnouncement}
                      artRoom={artRoom}
                      interactions={interactions}
                      {...(actions.live === undefined ? {} : { live: actions.live })}
                      row={row}
                    />
                    {row.slot === undefined ? null : (
                      <span className="visually-hidden">{` · slot ${row.slot}`}</span>
                    )}
                    {/* The row's accent and its section show these; only its name says them. */}
                    {row.stale ? <span className="visually-hidden"> stale</span> : null}
                    {row.rank === null && row.participation === 'required' ? (
                      <span className="visually-hidden"> required</span>
                    ) : null}
                  </>
                }
                editors={
                  labelOnly ? null : (
                    <>
                      {row.unlockDoorLabel !== undefined ? (
                        <span className="room-reroll-row-inline">
                          <UnlockedDoor
                            {...(unlockedDoorChip === undefined ? {} : { chip: unlockedDoorChip })}
                            label={row.unlockDoorLabel}
                          />
                          {row.unlockExitEncounter === undefined ? null : (
                            <RowFlowField field="fight">
                              <UnlockExitFightControl
                                encounter={row.unlockExitEncounter}
                                interactions={interactions}
                              />
                            </RowFlowField>
                          )}
                        </span>
                      ) : doorPress === undefined ? (
                        pending === undefined ? (
                          renderRowContent?.(row)
                        ) : null
                      ) : (
                        <DoorRerollRowReward
                          {...(pressChips === undefined ? {} : { chips: pressChips })}
                          interactions={interactions}
                          rerolls={
                            pending === undefined
                              ? doorPress
                              : (stagedRerolls(pending.draft, doorPress.interactionKey) ??
                                doorPress)
                          }
                          rowKey={row.key}
                        />
                      )}
                      <RoomActionInlineEditors interactions={interactions} room={room} row={row} />
                      <RoomActionEntryAnchor row={row} />
                      {nemesisInteraction !== undefined && nemesisValue === null ? (
                        <RowFlowField field="event">
                          <NemesisEventPending />
                        </RowFlowField>
                      ) : null}
                      {eventAsked ? null : renderSupplement(supplement, interactions)}
                      {/* Sea Star's copy follows the pickup and its decisions. */}
                      <SpawnCopyChips
                        artRoom={artRoom}
                        copies={
                          roomActions.spawnCopies?.filter(
                            (copy) => copy.sourceActionKey === row.key,
                          ) ?? []
                        }
                        rows={roomActions.rows}
                      />
                    </>
                  )
                }
                money={
                  row.fightGold !== undefined ? (
                    <span className="purchase-cost">
                      {row.goldGained === undefined ? null : (
                        <GoldAmount
                          amount={row.goldGained}
                          className={`timeline-gold-gained${row.goldGained.loss ? ' timeline-gold-lost' : ''}`}
                        />
                      )}
                      <FightGoldAmount gold={row.fightGold} />
                    </span>
                  ) : row.goldGained === undefined || row.price !== undefined ? (
                    <PurchaseCost
                      {...(row.affordability === undefined
                        ? {}
                        : { affordability: row.affordability })}
                      {...(row.price === undefined ? {} : { price: row.price })}
                    />
                  ) : (
                    <GoldAmount
                      amount={row.goldGained}
                      className={`timeline-gold-gained${row.goldGained.loss ? ' timeline-gold-lost' : ''}`}
                    />
                  )
                }
                removal={
                  pending === undefined ? (
                    <RoomActionRemovalControl
                      findingMark={findingMark(row.address, 'delete')}
                      onRemove={removeRow}
                      proposals={proposals}
                      row={row}
                      showRemoval={rowRemovalOwned(row, undefined)}
                    />
                  ) : null
                }
              />
            </PlanFeedbackScope>
          </RowFlowScope>
          <PlanFeedbackScope plan={plan}>
            {labelOnly || row.travelDealLine === undefined ? null : (
              <TravelDealLine interactions={interactions} line={row.travelDealLine} />
            )}
            {labelOnly || row.purgingPoolRefresh === undefined ? null : (
              <PurgingPoolRefreshRow interactions={interactions} refresh={row.purgingPoolRefresh} />
            )}
            {roomActions.actionSpawns
              ?.filter((spawn) => spawn.sourceActionKey === row.key)
              .map((spawn) => (
                <SpawnedLootRow
                  artRoom={artRoom}
                  groups={spawn.groups}
                  key={spawn.key}
                  label={spawn.label}
                  rows={roomActions.rows}
                  source
                  unknown={labelOnly}
                />
              ))}
          </PlanFeedbackScope>
        </RowHeldContext.Provider>
      </Fragment>
    );
  };
  /** A placed row, drawn from its staged edit while its decision is filled. */
  const renderPlacedRow = (
    row: WorkspaceRoomActions['rows'][number],
    supplement: ActionSupplement,
  ): ReactNode[] => [
    <Fragment key={row.key}>
      {renderRow(
        row,
        supplement,
        false,
        pendingRow?.placed === true && pendingRow.row.key === row.key ? pendingRow : undefined,
      )}
    </Fragment>,
  ];
  const renderAutomaticEffect = (
    entry: Extract<WorkspaceRoomLifecycleTimelineEntry, { readonly kind: 'automaticEffect' }>,
  ): ReactNode[] => {
    const control = effectMomentControl(entry, actions);
    return control === undefined
      ? []
      : [
          <MomentControlView
            control={control}
            interactions={interactions}
            key={control.key}
            room={room}
          />,
        ];
  };
  // Past the stop: each authored row and each milestone not reached, a banner with its events.
  const renderNotReached = (entry: WorkspaceNotReachedEntry): ReactNode[] => {
    if (entry.kind === 'automaticEffect') return renderAutomaticEffect(entry);
    if (entry.kind === 'milestone') {
      // With no Unlock row above it, a cage's marker names its cage as its phase.
      const cage = entry.boundary.fieldsCage;
      return [
        <LifecycleBoundaryRow
          boundary={entry.boundary.boundary}
          key={entry.key}
          label={entry.boundary.label}
          phaseTitle={
            entry.boundary.phaseTitle ??
            (cage === undefined ? undefined : { marker: entry.boundary.label, phase: cage.cage })
          }
        />,
      ];
    }
    if (entry.kind === 'events')
      return [
        <TimelineRow
          editors={renderSupplement(entry.supplement)}
          key={entry.key}
          kind="action"
          label={<strong>{entry.label}</strong>}
        />,
      ];
    const row = actions?.rows.find((candidate) => candidate.key === entry.actionKey);
    return row === undefined
      ? []
      : [<Fragment key={entry.actionKey}>{renderRow(row, entry.supplement, true)}</Fragment>];
  };
  if (mode.kind !== 'roomTimeline') {
    return (
      <RowDraftContext.Provider value={setPickerDraft}>
        <section aria-label="Ship phase structure" className="ship-combat-editor">
          <section
            aria-label={actions === undefined ? undefined : 'Room Timeline'}
            className="room-actions-workbench"
            {...(actions === undefined ? {} : findingAnchor(actions.owner))}
            tabIndex={-1}
          >
            <p aria-live="polite" className="visually-hidden">
              {announcement}
            </p>
            <div className="ship-phase-list" ref={attachRoot}>
              {(mode.kind === 'shipPhase' ? [mode.phase] : []).map((phase) => {
                const renderPhaseTimelineEntry = (
                  entry: WorkspaceRoomLifecycleTimelineEntry,
                ): ReactNode[] => {
                  if (entry.kind === 'boundary') return [renderBoundary(entry, phase.timeline)];
                  if (entry.kind === 'spawned') return [renderSpawned(entry)];
                  if (entry.kind === 'automaticEffect') return renderAutomaticEffect(entry);
                  if (entry.presentation !== 'row') return [];
                  const row = actions?.rows.find((candidate) => candidate.key === entry.actionKey);
                  return row === undefined ? [] : renderPlacedRow(row, entry.supplement);
                };
                return (
                  <section
                    aria-label={`${phase.label} ship phase`}
                    className="ship-phase"
                    key={phase.key}
                  >
                    <div className="room-timeline-main">
                      {phase.waitsOn !== undefined || sequence.length === 0 ? null : (
                        <ol aria-label={`${phase.label} timeline`} className="room-action-list">
                          {renderSequence(phase.timeline, renderPhaseTimelineEntry)}
                        </ol>
                      )}
                      {phase.waitsOn === undefined ? null : (
                        <>
                          <StopNotice at={phase.waitsOn} />
                          {sequence.length === 0 ? null : (
                            <ol aria-label={`${phase.label} timeline`} className="room-action-list">
                              {renderSequence([], renderPhaseTimelineEntry)}
                            </ol>
                          )}
                        </>
                      )}
                      {phase.notReached === undefined || phase.notReached.length === 0 ? null : (
                        <NotReachedGroup count={phase.notReached.length}>
                          {phase.notReached.flatMap(renderNotReached)}
                        </NotReachedGroup>
                      )}
                    </div>
                  </section>
                );
              })}
              {mode.kind !== 'shipRepairs' || mode.rows.length === 0 ? null : (
                <section aria-label="Ship action repairs" className="ship-action-repairs">
                  <div className="local-reward-heading">
                    <h4>Inactive actions</h4>
                  </div>
                  <ol aria-label="Inactive Ship actions" className="room-action-list">
                    {mode.rows.map((row) => renderRow(row))}
                  </ol>
                </section>
              )}
            </div>
            <TimelineReorderStatus session={reorder} />
          </section>
        </section>
      </RowDraftContext.Provider>
    );
  }
  if (actions === undefined) return null;
  const actionByKey = new Map(actions.rows.map((row) => [row.key, row]));
  const renderTimelineEntry = (entry: WorkspaceRoomLifecycleTimelineEntry): ReactNode[] => {
    if (entry.kind === 'boundary') {
      return [renderBoundary(entry, actions.timeline.entries)];
    }
    if (entry.kind === 'spawned') return [renderSpawned(entry)];
    if (entry.kind === 'automaticEffect') return renderAutomaticEffect(entry);
    if (entry.presentation !== 'row') return [];
    const row = actionByKey.get(entry.actionKey);
    return row === undefined ? [] : renderPlacedRow(row, entry.supplement);
  };
  const timelineRows = renderSequence(actions.timeline.entries, renderTimelineEntry);
  return (
    <RowDraftContext.Provider value={setPickerDraft}>
      <section
        aria-label="Room Timeline"
        className="room-actions-workbench"
        {...findingAnchor(actions.owner)}
        tabIndex={-1}
      >
        <div className="room-timeline-main">
          <p aria-live="polite" className="visually-hidden">
            {announcement}
          </p>
          {actions.timeline.waitsOn === undefined ? (
            <ol aria-label="Room timeline" className="room-action-list" ref={attachRoot}>
              {timelineRows}
            </ol>
          ) : (
            <>
              <StopNotice at={actions.timeline.waitsOn} />
              {timelineRows.length === 0 ? null : (
                <ol aria-label="Room timeline" className="room-action-list" ref={attachRoot}>
                  {timelineRows}
                </ol>
              )}
            </>
          )}
          {(actions.timeline.notReached?.length ?? 0) === 0 ? null : (
            <NotReachedGroup count={actions.timeline.notReached?.length ?? 0}>
              {(actions.timeline.notReached ?? []).flatMap(renderNotReached)}
            </NotReachedGroup>
          )}
          {children}
          {actions.repairRows.length === 0 ? null : (
            <section aria-label="Timeline repairs" className="room-action-repairs">
              <div className="local-reward-heading">
                <h5>Timeline repairs</h5>
              </div>
              <ol aria-label="Timeline repairs" className="room-action-list">
                {actions.repairRows.map((row) => renderRow(row))}
              </ol>
            </section>
          )}
          <TimelineReorderStatus session={reorder} />
        </div>
      </section>
    </RowDraftContext.Provider>
  );
}
