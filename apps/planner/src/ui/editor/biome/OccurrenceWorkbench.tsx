import { TimelineActionDeleteButton } from './TimelineActionDeleteButton';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import { useOptionalWorkspaceInteraction } from '@planner/ui/controls/useWorkspaceInteraction';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceDoorContract,
  type WorkspaceInteractionCatalog,
  type WorkspaceLocalVisitDecision,
  type WorkspacePlanEndRelation,
  type WorkspaceRoomSummary,
  type WorkspaceShipPhasePresentation,
  type WorkspaceRoomActions,
  type WorkspaceRoomTab,
  type WorkspaceRunStateLauncher,
} from '@planner/projections/structured-workspace';
import {
  ReadOnlyFindingScope,
  useFindingAnchor,
  useFindingKeys,
} from '@planner/ui/feedback/useFindingTarget';
import { doorEditorChosen } from '@planner/state/editorSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import { RunStateLauncher } from './RunStateSheet';
import { RoomActionsWorkbench } from './OccurrenceRoomActions';
import { DirectRoomWorkbench, IncomingRewardSummary } from './OccurrenceDirectRoomWorkbench';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { roomKindIcon } from './roomIcon';
import { SideDoorSpawns } from './locals/SideDoorSpawns';
import { sideDoorMapDoors, sideDoorVisitMapDoors } from './locals/sideDoorMapDoors';
import { TimelineLegend } from './TimelineLegend';
import type { TimelineDoors, TimelineDoorsContent } from './TimelineDoors';
import { doorChipsAt, wheelOfferChips, wheelOfferSide, wheelOfferSteps } from './doorSummary';
import { createRouteAddress } from '@run-planner/engine/authored-project';
import { roomMapCalibrations } from '@planner/ui/room-maps/roomMapCalibration';
import { RoomMapColumn, type RoomMapMarkPart, type RoomMapStage } from './room-map/RoomMapColumn';
import { RewardWheelWorkbench } from './locals/RewardWheelWorkbench';
import { RoomMapHighlightScope } from './room-map/RoomMapHighlightScope';
import { roomMapPlacements } from './room-map/roomMapPlacements';
import { RoomMomentRail, type MomentPartFace } from './room-map/RoomMomentRail';
import { DoorChipFace } from './DecisionWorkbench';
import { WheelOfferFace } from './DoorKindIcon';
import { useRoomMapHotspots } from './room-map/useRoomMapHotspots';
import { RoomMapDoorEditor } from './room-map/RoomMapDoorEditor';
import { fightChoicesHotspot } from './room-map/fightChoices';
import {
  roomMoments,
  roomTimelineSequence,
  type RoomMoment,
} from '@planner/projections/timelineSequence';
import { liveMapMomentAt } from './room-map/liveMapMoment';
import {
  editedMoment,
  momentAfterEdit,
  survivingMoment,
  type MomentEdit,
  type TimelineEditPosition,
} from './room-map/momentAfterEdit';
import { TimelineVerbAppliedContext } from './timelineMapStage';

/**
 * The Timeline row a map stage is read from: a row of the room's (or a Ship
 * phase's) Timeline. Rows outside the Timeline leave the map as it is.
 */
function timelineMapRow(target: Element): HTMLElement | undefined {
  return (
    target.closest<HTMLElement>('.room-action-list[aria-label$=" timeline"] > li') ?? undefined
  );
}

/** The moment a Timeline row belongs to, keyed as the moment rail keys it. */
function timelineRowMoment(row: HTMLElement): string | undefined {
  return row.dataset.timelineMoment;
}

/** The map's stage at a Timeline row, as the row stands against the room's opening. */
function timelineMapStage(row: HTMLElement): RoomMapStage {
  const stage = row.dataset.mapStage;
  return stage === 'open' || stage === 'left' ? stage : 'closed';
}

/** The room's latest door press (an unlock or a reroll) at or before the row. */
function timelineDoorStep(row: Element, stepKeys: ReadonlySet<string>): string | undefined {
  const rows = [...(row.parentElement?.children ?? [])];
  for (let index = rows.indexOf(row); index >= 0; index -= 1) {
    const key = (rows[index] as HTMLElement).dataset.roomActionKey;
    if (key !== undefined && stepKeys.has(key)) return key;
  }
  return undefined;
}

/** The room's action rows at or before the row: what the room has done by then. */
function timelineMadeRows(row: Element): readonly string[] {
  const rows = [...(row.parentElement?.children ?? [])];
  return rows.slice(0, rows.indexOf(row) + 1).flatMap((candidate) => {
    const key = (candidate as HTMLElement).dataset.roomActionKey;
    return key === undefined ? [] : [key];
  });
}

/**
 * The side door Melinoë stands at from the row: the latest row at or before
 * it that places her says where (a side door's slot key, empty for the
 * entry); with none she is at the entry.
 */
function timelineHeroDoor(row: Element): string | undefined {
  const rows = [...(row.parentElement?.children ?? [])];
  for (let index = rows.indexOf(row); index >= 0; index -= 1) {
    const door = (rows[index] as HTMLElement).dataset.heroDoor;
    if (door !== undefined) return door === '' ? undefined : door;
  }
  return undefined;
}

interface OccurrenceWorkbenchProps {
  /** The door the room was entered through, for its reward on the title line. */
  readonly incomingDoor?: WorkspaceDoorContract;
  /** Entry identity is an Overview-only biome authoring control. */
  readonly entryIdentity?: ReactNode;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The main room's side doors, among its Overview spawns. */
  readonly localVisit?: WorkspaceLocalVisitDecision;
  readonly room: WorkspaceRoomSummary;
  readonly runState?: WorkspaceRunStateLauncher;
  readonly initialTab?: WorkspaceRoomTab;
  /** Reapply a finding-owned tab request even when the requested tab is unchanged. */
  readonly navigationRevision?: number;
  readonly findingNavigationRevision?: number;
  /** The room's doors on its Timeline. */
  readonly timelineDoors?: TimelineDoorsContent;
  /** Navigation landed on a door owner, so the Doors open row opens. */
  readonly doorsRequested?: boolean;
  /** The room's place against the plan end; past it, every panel is read-only but its last row. */
  readonly planEndRelation?: WorkspacePlanEndRelation;
  /** Exact room-owned additions to ordinary lifecycle rows. */
  readonly renderRoomActionRowContent?: (row: WorkspaceRoomActions['rows'][number]) => ReactNode;
}

/** A room-local editor that consumes the structured workspace only. */
export function OccurrenceWorkbench({
  incomingDoor,
  doorsRequested = false,
  timelineDoors,
  entryIdentity,
  initialTab,
  findingNavigationRevision,
  navigationRevision,
  interactions,
  localVisit,
  room,
  renderRoomActionRowContent,
  runState,
  planEndRelation,
}: OccurrenceWorkbenchProps) {
  const findingAnchor = useFindingAnchor();
  const executeIntent = useCommandIntent();
  const requestedTab = initialTab ?? 'overview';
  const roomIdentity = workspaceInteractionKey(room.address);
  const [tabState, setTabState] = useState({
    active: requestedTab,
    findingNavigationRevision,
    navigationRevision,
    roomIdentity,
    requested: requestedTab,
  });
  const findingCleared =
    tabState.findingNavigationRevision !== undefined &&
    findingNavigationRevision === undefined &&
    tabState.navigationRevision === navigationRevision;
  if (
    tabState.roomIdentity !== roomIdentity ||
    tabState.navigationRevision !== navigationRevision ||
    tabState.requested !== requestedTab ||
    tabState.findingNavigationRevision !== findingNavigationRevision
  ) {
    setTabState({
      active:
        tabState.roomIdentity === roomIdentity && findingCleared ? tabState.active : requestedTab,
      findingNavigationRevision,
      navigationRevision,
      roomIdentity,
      requested: requestedTab,
    });
  }
  const selectedTab = tabState.active;
  // The doors' popover opens only when asked: by the user, or by navigation to a door
  // owner; a choice holds until the next navigation.
  const doorChoice = useAppSelector(
    (state) => state.editorSession.doorEditorChoices?.[roomIdentity],
  );
  const dispatch = useAppDispatch();
  const doorFindingKeys = useFindingKeys(
    timelineDoors?.findingOwners ?? [],
    timelineDoors?.attentionFindings,
  );
  const currentNavigation = navigationRevision ?? -1;
  const doorsExpanded =
    (doorsRequested &&
      (doorChoice === undefined || doorChoice.navigationRevision !== currentNavigation)) ||
    (doorChoice?.expanded === true && doorChoice.navigationRevision === currentNavigation);
  const doors: TimelineDoors | undefined =
    timelineDoors === undefined
      ? undefined
      : {
          ...timelineDoors,
          noun: 'door' as const,
          expanded: doorsExpanded,
          holdsFindings: doorFindingKeys.length > 0,
          onExpandedChange: (expanded: boolean) =>
            dispatch(
              doorEditorChosen({
                room: roomIdentity,
                choice: { expanded, navigationRevision: currentNavigation },
              }),
            ),
        };
  const setActiveTab = (tab: WorkspaceRoomTab): void =>
    setTabState({
      active: tab,
      navigationRevision,
      findingNavigationRevision,
      roomIdentity,
      requested: requestedTab,
    });
  const idPrefix = `occurrence-${room.occurrenceId}`;
  const tabId = (tab: WorkspaceRoomTab): string => `${idPrefix}-tab-${tab}`;
  const panelId = `${idPrefix}-panel`;
  const tabRefs = useRef<Partial<Record<WorkspaceRoomTab, HTMLButtonElement | null>>>({});
  const tabOrder: WorkspaceRoomTab[] = [
    'overview',
    ...(room.workbench.kind === 'ship'
      ? room.workbench.phases.map((phase) => phase.tab)
      : ['actions' as const]),
    ...(room.workbench.kind === 'ship' && room.workbench.repairRows.length > 0
      ? (['shipInactiveRepair'] as const)
      : []),
  ];
  const activeTab = tabOrder.includes(selectedTab) ? selectedTab : 'overview';
  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLElement>, tab: WorkspaceRoomTab) => {
    const currentIndex = tabOrder.indexOf(tab);
    if (currentIndex < 0) return;
    let nextIndex: number | undefined;
    switch (event.key) {
      case 'ArrowRight':
        nextIndex = (currentIndex + 1) % tabOrder.length;
        break;
      case 'ArrowLeft':
        nextIndex = (currentIndex - 1 + tabOrder.length) % tabOrder.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = tabOrder.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextTab = tabOrder[nextIndex];
    if (nextTab === undefined) return;
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };
  // The tab shows its short name; its accessible name stays the full one.
  const tabButton = (tab: WorkspaceRoomTab, label: string, key?: string, shown?: string) => (
    <button
      {...(shown === undefined ? {} : { 'aria-label': label })}
      aria-controls={panelId}
      aria-selected={activeTab === tab}
      className="room-workbench-tab"
      id={tabId(tab)}
      key={key ?? tab}
      onClick={() => setActiveTab(tab)}
      data-room-tab={tab}
      ref={(element) => {
        tabRefs.current[tab] = element;
      }}
      role="tab"
      tabIndex={activeTab === tab ? 0 : -1}
      type="button"
    >
      {shown ?? label}
    </button>
  );
  const heading = room.label;
  // The Timeline row being worked on sets the map's stage: presentation only, never authored.
  const [mapStage, setMapStage] = useState<{
    readonly roomIdentity: string;
    readonly tab: WorkspaceRoomTab;
    readonly stage: RoomMapStage;
    /** The door press whose doors the map shows; none shows them as they open. */
    readonly step?: string;
    /** The side door Melinoë stands at; none puts her at the entry. */
    readonly heroDoor?: string;
    /** The room's action rows made by the row, for the stock standing there. */
    readonly made: readonly string[];
    /** The moment the row is, marked on the moment rail. */
    readonly moment?: string;
  }>();
  const controlsColumn = useRef<HTMLDivElement>(null);
  const mapRow = useRef<HTMLElement>(undefined);
  const shipPhases = room.workbench.kind === 'ship' ? room.workbench.phases : [];
  const shipPhase = shipPhases.find((phase) => phase.tab === activeTab);
  const timelineTab = activeTab === 'actions' || shipPhase !== undefined;
  // A Ship phase before the last shows the wheel the next phase is chosen at; the last its doors.
  const wheelPhase = shipPhase?.wheel === undefined ? undefined : shipPhase;
  const leaveTab = timelineTab && wheelPhase === undefined;
  const stepsShown =
    wheelPhase === undefined
      ? (timelineDoors?.steps ?? [])
      : wheelOfferSteps(wheelPhase.wheelRerolls);
  const pastEnd = planEndRelation === 'pastEnd';
  // Past the plan end every control is locked; only the last row's own picker stays live.
  const readOnlyPastEnd = (panel: ReactNode): ReactNode =>
    pastEnd ? <ReadOnlyFindingScope>{panel}</ReadOnlyFindingScope> : panel;
  // Leaving the Timeline tab or the room returns the map to the plan; Overview shows the room
  // as entered.
  const mapStageShown =
    timelineTab && mapStage?.roomIdentity === roomIdentity && mapStage.tab === activeTab;
  if (mapStage !== undefined && !mapStageShown) setMapStage(undefined);
  const shownMapStage: RoomMapStage = mapStageShown
    ? mapStage.stage
    : timelineTab
      ? 'summary'
      : 'overview';
  const markMapRow = (row: HTMLElement | undefined): void => {
    if (mapRow.current === row) return;
    if (mapRow.current !== undefined) delete mapRow.current.dataset.mapShown;
    if (row !== undefined) row.dataset.mapShown = '';
    mapRow.current = row;
  };
  const showMapRow = (worked: HTMLElement): void => {
    markMapRow(worked);
    // A row with no stage of its own (the live row) stands under its moment and shows it: the
    // map is read from the moment's own row, so every way to it gives one picture.
    const moment = timelineRowMoment(worked);
    const row =
      moment === undefined || worked.dataset.mapStage !== undefined
        ? worked
        : ([...(worked.parentElement?.children ?? [])].find(
            (candidate): candidate is HTMLElement =>
              candidate instanceof HTMLElement && timelineRowMoment(candidate) === moment,
          ) ?? worked);
    const stage = timelineMapStage(row);
    const step = timelineDoorStep(row, new Set(stepsShown.map((candidate) => candidate.actionKey)));
    const heroDoor = timelineHeroDoor(row);
    const made = timelineMadeRows(row);
    // Read against the state as it stands, which a focus moved in this same pass may have set.
    setMapStage((current) =>
      current !== undefined &&
      stage === current.stage &&
      made.join('\n') === current.made.join('\n') &&
      step === current.step &&
      heroDoor === current.heroDoor &&
      moment === current.moment &&
      current.tab === activeTab &&
      current.roomIdentity === roomIdentity
        ? current
        : {
            roomIdentity,
            tab: activeTab,
            stage,
            ...(step === undefined ? {} : { step }),
            ...(heroDoor === undefined ? {} : { heroDoor }),
            made,
            ...(moment === undefined ? {} : { moment }),
          },
    );
  };
  const workOnTimeline = (event: SyntheticEvent<HTMLElement>): void => {
    const row = timelineMapRow(event.target as Element);
    if (row !== undefined) showMapRow(row);
  };
  // The rail selects the Timeline row of its moment and brings it into view.
  const selectMoment = (key: string): void => {
    const rows = controlsColumn.current?.querySelectorAll<HTMLElement>(
      '.room-action-list[aria-label$=" timeline"] > li',
    );
    const row = [...(rows ?? [])].find((candidate) => timelineRowMoment(candidate) === key);
    if (row === undefined) return;
    showMapRow(row);
    row.scrollIntoView({ block: 'nearest' });
  };
  const roomActions = room.workbench.roomActions;
  // The rail marks the moments of the Timeline the tab shows, read from its own sequence.
  const sequence = !timelineTab
    ? []
    : roomTimelineSequence({
        actions: roomActions,
        doors,
        ...(shipPhase === undefined ? {} : { phase: shipPhase, phases: shipPhases }),
      });
  const moments = roomMoments(sequence, roomActions, {
    interactions,
    judgment: room.judgment,
    figurine: room.figurine,
    keepsakeSelection: room.keepsakeSelection,
    rerolls: [
      ...(doors?.rerolls === undefined ? [] : [doors.rerolls]),
      ...shipPhases.flatMap((phase) =>
        phase.wheelRerolls === undefined ? [] : [phase.wheelRerolls],
      ),
    ],
  });
  // The Timeline's map shows what stands in the room at the moment; loaded only for a shown map.
  const liveMapLoader =
    moments.length === 0 ||
    room.map === undefined ||
    roomMapCalibrations[room.gameName] === undefined
      ? undefined
      : roomActions?.live?.map;
  const liveMapInteraction = useOptionalWorkspaceInteraction(liveMapLoader);
  const loadLiveMap = liveMapInteraction.activate;
  const liveMapLoaded = liveMapInteraction.result !== undefined || liveMapInteraction.pending;
  useEffect(() => {
    if (liveMapLoader !== undefined && !liveMapLoaded) loadLiveMap();
  });
  const liveMap = liveMapInteraction.result;
  const selectedMoment = mapStageShown
    ? moments.find((moment) => moment.key === mapStage.moment)
    : undefined;
  // After an edit, the selection finds its moment again by key, and moves on only where a
  // frontier edit made the next one.
  const selectAfterEdit = useRef<{
    readonly edit: MomentEdit;
    readonly rows: unknown;
    /** A staged verb, published by its dialog's Save or take and dropped by its Cancel. */
    readonly staged: boolean;
  }>(undefined);
  // The moments as last shown, to find where a selection the rebuild took away stood.
  const momentsShown = useRef<readonly RoomMoment[]>([]);
  const stageOpen = useAppSelector((state) => (state.editorSession.stagedEdit ?? null) !== null);
  useEffect(() => {
    const shown = momentsShown.current;
    momentsShown.current = moments;
    const edit = selectAfterEdit.current;
    if (edit !== undefined && !(edit.staged && stageOpen)) {
      // Waits for the edit's rebuilt rows; a staged verb closed with none was cancelled.
      if (edit.rows === roomActions?.rows) {
        if (edit.staged) selectAfterEdit.current = undefined;
      } else {
        selectAfterEdit.current = undefined;
        const key = momentAfterEdit(edit.edit, moments);
        if (key !== undefined) selectMoment(key);
        return;
      }
    }
    // A selected moment the rebuild took away falls back to the nearest earlier one left.
    const selected = mapStageShown ? mapStage.moment : undefined;
    if (
      selected === undefined ||
      moments.some((moment) => moment.key === selected) ||
      !shown.some((moment) => moment.key === selected)
    )
      return;
    const fallback = survivingMoment(shown, selected, moments);
    if (fallback !== undefined) selectMoment(fallback);
  });
  const edited = (at: TimelineEditPosition, staged?: true): void => {
    const frontier = roomActions?.live?.frontier;
    const gap =
      at.kind === 'gap'
        ? at.index
        : moments.find((moment) => moment.key === editedMoment(moments, at))?.gap;
    selectAfterEdit.current = {
      edit: { before: moments, at, frontier: frontier !== undefined && gap === frontier },
      rows: roomActions?.rows,
      staged: staged === true,
    };
  };
  // A door's or wheel offer's moment shows the compact chip the live row acts on it by.
  const momentPartFace: MomentPartFace = (reference) => {
    const exitKey =
      reference.kind === 'unlockExit'
        ? reference.exitKey
        : reference.kind === 'reroll' && reference.target.kind !== 'wheelOffer'
          ? reference.target.exitKey
          : undefined;
    if (exitKey !== undefined) {
      const chip = timelineDoors?.summary?.chips.find((candidate) => candidate.key === exitKey);
      // The rail marks an unlock's lock itself.
      return chip === undefined ? undefined : (
        <DoorChipFace chip={{ ...chip, locked: false }} form="compact" />
      );
    }
    if (reference.kind !== 'reroll' || reference.target.kind !== 'wheelOffer') return undefined;
    const pressed = reference.target;
    const offers = shipPhases
      .find((phase) => phase.wheel?.key === pressed.wheelKey)
      ?.wheel?.offers.filter((offer) => offer.active);
    return <WheelOfferFace side={wheelOfferSide(offers?.length ?? 0, pressed.offerKey)} />;
  };
  const mapHotspots = useRoomMapHotspots({
    actions: roomActions,
    interactions,
    live: liveMap === undefined ? undefined : roomActions?.live,
    moment: selectedMoment,
    onApplied: edited,
  });
  const liveMoment =
    liveMap === undefined
      ? undefined
      : liveMapMomentAt(liveMap, moments, mapStageShown ? mapStage.moment : undefined);
  // The doors or wheel offers as they stand at the marked row: the latest press's, else as they
  // open. They are Timeline facts: the Overview's map has none.
  const openChips = !timelineTab
    ? undefined
    : wheelPhase === undefined
      ? timelineDoors?.summary?.chips
      : wheelPhase.wheel === undefined
        ? []
        : wheelOfferChips(wheelPhase.wheel, 'first');
  // With no row marked, the Timeline shows them as the room is left.
  const stepKey = mapStageShown ? mapStage.step : stepsShown.at(-1)?.actionKey;
  const stepDoors = stepsShown.find((candidate) => candidate.actionKey === stepKey)?.doors;
  const mapChips =
    openChips === undefined || stepDoors === undefined
      ? openChips
      : doorChipsAt(openChips, stepDoors);
  // The marked row is the one the map reflects; the plan's map marks none.
  const showsMapRow = mapStageShown;
  useEffect(() => {
    if (!showsMapRow && mapRow.current !== undefined) {
      delete mapRow.current.dataset.mapShown;
      mapRow.current = undefined;
    }
  });
  // A way out's mark holds what the moment lets it do: its row under the batch rules at Doors
  // opened, its unlock and reroll press where the moment offers them, and leaving by it at
  // Leave room. A wheel offer holds its reroll press where the moment offers one, and opens its
  // row under the wheel's settings at Wheels opened.
  const markHotspot = (part: RoomMapMarkPart) => {
    if (part.kind === 'wheelOffer') {
      const offerLabel =
        mapChips?.find((candidate) => candidate.key === part.offerKey)?.label ?? 'Wheel offer';
      const offerActions = mapHotspots.partActions(
        { kind: 'wheelOffer', offerKey: part.offerKey },
        offerLabel,
      );
      const wheel = selectedMoment?.event === 'wheelsOpen' ? wheelPhase?.wheel : undefined;
      if (offerActions.length === 0 && wheel === undefined) return undefined;
      return (trigger: ReactElement) => (
        <RoomMapDoorEditor label="Wheel offer" trigger={trigger}>
          {offerActions.length === 0 ? null : (
            <div className="room-map-door-actions">{offerActions}</div>
          )}
          {wheel === undefined ? null : (
            <RewardWheelWorkbench
              inTimeline
              interactions={interactions}
              occurrence={room.address}
              offerKey={part.offerKey}
              wheel={wheel}
            />
          )}
        </RoomMapDoorEditor>
      );
    }
    const label =
      part.kind === 'door'
        ? `Door ${part.index}`
        : part.kind === 'chaos'
          ? 'Chaos gate'
          : 'Contract door';
    const leaving = selectedMoment?.end === true;
    const leave = leaving ? doors?.leaveBy?.(part) : undefined;
    const chip =
      part.kind === 'door'
        ? mapChips?.find(
            (candidate) =>
              candidate.additionalExit === undefined && candidate.doorIndex === part.index,
          )
        : undefined;
    const actions =
      leaving || chip === undefined
        ? []
        : mapHotspots.partActions({ kind: 'door', exitKey: chip.key }, label);
    const editor =
      selectedMoment?.event === 'doorsOpened'
        ? (doors?.doorDetail?.(part) ?? undefined)
        : undefined;
    if ((leave === undefined || leave === null) && actions.length === 0 && editor === undefined)
      return undefined;
    return (trigger: ReactElement) => (
      <RoomMapDoorEditor label={label} trigger={trigger}>
        {leave === undefined && actions.length === 0 ? null : (
          <div className="room-map-door-actions">
            {leave}
            {actions}
          </div>
        )}
        {editor}
      </RoomMapDoorEditor>
    );
  };
  const withRoomMap = (controls: ReactNode): ReactNode =>
    room.map === undefined || roomMapCalibrations[room.gameName] === undefined ? (
      controls
    ) : (
      <RoomMapHighlightScope scope={`${roomIdentity}:${activeTab}`}>
        <div className="room-map-workbench">
          <div className="room-map-columns">
            <div
              className="room-map-controls-column"
              ref={controlsColumn}
              {...(timelineTab
                ? { onFocusCapture: workOnTimeline, onPointerDownCapture: workOnTimeline }
                : {})}
            >
              <TimelineVerbAppliedContext.Provider value={timelineTab ? edited : undefined}>
                {controls}
              </TimelineVerbAppliedContext.Provider>
            </div>
            <RoomMapColumn
              {...(mapChips === undefined
                ? {}
                : wheelPhase === undefined
                  ? { chips: mapChips }
                  : { wheelChips: mapChips })}
              flipped={room.layout?.flipped === true}
              foeHotspot={fightChoicesHotspot({
                foe: liveMoment?.foe,
                interactions,
                moments,
                room,
              })}
              gameName={room.gameName}
              hotspot={mapHotspots.hotspot}
              {...(timelineTab ? { interactable: mapHotspots.interactable } : {})}
              markHotspot={markHotspot}
              {...(mapStageShown && mapStage.heroDoor !== undefined
                ? { heroSideDoor: mapStage.heroDoor }
                : {})}
              {...(liveMap === undefined
                ? {}
                : {
                    live: {
                      biomeKey: room.address.biomeKey,
                      ...(liveMoment?.hero === undefined ? {} : { hero: liveMoment.hero }),
                      ...(liveMoment?.foe === undefined ? {} : { foe: liveMoment.foe }),
                      things: liveMoment?.things ?? [],
                    },
                  })}
              map={room.map}
              {...(moments.length === 0
                ? {}
                : {
                    strip: (
                      <RoomMomentRail
                        announcement={
                          <span aria-live="polite" className="visually-hidden">
                            {mapHotspots.announcement}
                          </span>
                        }
                        interactions={interactions}
                        moments={moments}
                        onSelect={selectMoment}
                        partFace={momentPartFace}
                        room={room}
                        selected={mapStageShown ? mapStage.moment : undefined}
                      />
                    ),
                  })}
              placements={roomMapPlacements(
                room,
                // Overview shows the room's stock as entered; the Timeline as the row leaves it.
                mapStageShown ? new Set(mapStage.made) : timelineTab ? 'end' : 'start',
              )}
              roomIdentity={roomIdentity}
              shop={room.roomLocal.kind === 'shop'}
              {...(localVisit === undefined
                ? {}
                : {
                    // Visit order is the Timeline's; the Overview's map shows the doors as set.
                    sideDoors: timelineTab
                      ? sideDoorVisitMapDoors(localVisit)
                      : sideDoorMapDoors(localVisit),
                  })}
              stage={shownMapStage}
              title={room.label}
            />
          </div>
        </div>
      </RoomMapHighlightScope>
    );
  const tabRunState = room.runStateByTab[activeTab];
  const showTimelineLegend =
    activeTab === 'actions' ||
    activeTab === 'shipIntroActions' ||
    activeTab === 'shipCombat1Actions' ||
    activeTab === 'shipCombat2Actions';
  const shipPhaseView = (): {
    readonly kind: 'shipPhase';
    readonly phase: WorkspaceShipPhasePresentation;
    readonly phases: readonly WorkspaceShipPhasePresentation[];
  } => {
    const phase =
      room.workbench.kind === 'ship'
        ? room.workbench.phases.find((candidate) => candidate.tab === activeTab)
        : undefined;
    if (phase === undefined) throw new Error(`No Ship phase for timeline tab ${activeTab}`);
    return {
      kind: 'shipPhase',
      phase,
      phases: room.workbench.kind === 'ship' ? room.workbench.phases : [],
    };
  };
  const renderDirectRoomWorkbench = (
    view:
      | 'overview'
      | 'actions'
      | {
          readonly kind: 'shipPhase';
          readonly phase: WorkspaceShipPhasePresentation;
          /** Every Ship phase, to name the phase a move crosses into. */
          readonly phases: readonly WorkspaceShipPhasePresentation[];
        },
  ): ReactNode => (
    <DirectRoomWorkbench
      {...(view === 'overview' ? {} : { doors })}
      {...(view !== 'overview' || localVisit === undefined
        ? {}
        : {
            spawns: (
              <SideDoorSpawns
                flipped={room.layout?.flipped === true}
                interactions={interactions}
                localVisit={localVisit}
                map={room.map}
                parentGameName={room.gameName}
                title={room.label}
              />
            ),
          })}
      idPrefix={idPrefix}
      interactions={interactions}
      room={room}
      {...(renderRoomActionRowContent === undefined ? {} : { renderRoomActionRowContent })}
      view={view}
    />
  );

  return (
    <article
      className="room-card biome-occurrence-workbench"
      {...findingAnchor(
        room.address,
        // A room past the plan end stays browsable: its panels are read-only on
        // their own, and it keeps the action that moves the end here.
        planEndRelation === 'pastEnd'
          ? { readinessOwner: createRouteAddress(room.address.routeKey) }
          : {},
      )}
      tabIndex={-1}
    >
      <header className="room-head-card">
        <div className="room-head-identity">
          <h3 aria-label={heading} className="room-title-name">
            <ArtworkIcon className="room-title-icon" source={roomKindIcon(room.roomIcon)} />
            {heading}
          </h3>
          <IncomingRewardSummary incomingDoor={incomingDoor} />
        </div>
      </header>
      <div className="room-workbench-tab-row">
        <nav
          aria-label="Room workbench"
          className="room-workbench-tabs"
          onKeyDown={(event) => {
            const tab = (event.target as HTMLElement).dataset.roomTab as
              WorkspaceRoomTab | undefined;
            if (tab !== undefined) onTabKeyDown(event, tab);
          }}
          role="tablist"
        >
          {tabButton('overview', 'Room Overview', undefined, 'Overview')}
          {room.workbench.kind === 'ship'
            ? // Each Ship phase is one Timeline tab, named by its phase.
              room.workbench.phases.map((phase) =>
                tabButton(phase.tab, `${phase.label} Timeline`, phase.key, phase.label),
              )
            : tabButton('actions', 'Room Timeline', undefined, 'Timeline')}
          {room.workbench.kind === 'ship' && room.workbench.repairRows.length > 0
            ? tabButton('shipInactiveRepair', 'Inactive Actions')
            : null}
        </nav>
        <div className="room-workbench-tab-utility">
          {showTimelineLegend ? <TimelineLegend /> : null}
          {runState === undefined ? null : <RunStateLauncher launcher={runState} />}
          {tabRunState === undefined ? null : <RunStateLauncher launcher={tabRunState} />}
        </div>
      </div>
      <section
        aria-label="Room workbench panel"
        aria-labelledby={tabId(activeTab)}
        className="room-workbench-panel"
        id={panelId}
        role="tabpanel"
      >
        <div
          className="room-workbench-panel-content"
          // Past the plan end the room is read-only but for its last row, which moves the end here.
          inert={pastEnd && !leaveTab}
          data-plan-end={pastEnd ? 'pastEnd' : undefined}
        >
          {readOnlyPastEnd(
            activeTab === 'overview' ? (
              withRoomMap(
                <div className="room-overview-workbench">
                  {entryIdentity}
                  {renderDirectRoomWorkbench('overview')}
                </div>,
              )
            ) : activeTab === 'shipInactiveRepair' && room.workbench.kind === 'ship' ? (
              <RoomActionsWorkbench
                {...(room.workbench.roomActions === undefined
                  ? {}
                  : { actions: room.workbench.roomActions })}
                interactions={interactions}
                mode={{ kind: 'shipRepairs', rows: room.workbench.repairRows }}
                room={room}
              />
            ) : room.workbench.kind === 'ship' ? (
              withRoomMap(renderDirectRoomWorkbench(shipPhaseView()))
            ) : (
              withRoomMap(renderDirectRoomWorkbench('actions'))
            ),
          )}
          {showTimelineLegend && room.placementRepairs !== undefined ? (
            <section aria-label="Placement repairs" inert={pastEnd}>
              {room.placementRepairs.map((repair) => (
                <div className="room-placement-repair" key={repair.proposalKey}>
                  <span>{repair.label}</span>
                  <TimelineActionDeleteButton
                    enabled
                    explanation="Remove this delivery and its reward details while keeping the source purchase."
                    label={repair.label}
                    onRemove={() =>
                      executeIntent(
                        requireWorkspaceInteraction(
                          interactions.roomActions,
                          workspaceInteractionKey(room.address),
                        ).intentFor(repair.proposalKey),
                      )
                    }
                  />
                </div>
              ))}
            </section>
          ) : null}
        </div>
      </section>
    </article>
  );
}
