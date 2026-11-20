import { Fragment, useContext, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import type { SemanticAddress } from '@run-planner/engine/authored-project';
import { semanticOwnerFocused } from '@planner/state/editorSessionSlice';
import { useAppDispatch } from '@planner/state/store';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import {
  requireWorkspaceInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspaceLiveMapThing,
  type WorkspaceRoomActions,
  type WorkspaceRoomLive,
} from '@planner/projections/structured-workspace';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { roomActionRemoval } from '../roomActionRemoval';
import { VerbPicker, type TravelDealRestock } from '../VerbPicker';
import type { LiveMapTrail } from './liveMapMoment';
import type { TimelineEditPosition } from './momentAfterEdit';
import { OverviewFactsContext } from './overviewFacts';
import { RoomMapDoorEditor } from './RoomMapDoorEditor';

/**
 * The map's live things as the Timeline's verb pickers, at the moment shown: a thing whose
 * row is that moment's own lists that row's verbs, replaced in place; any other thing lists
 * what the Timeline adds in the gap right after the moment (the live row's, at the frontier).
 * A thing with no verb there, or a part of an object the moment offers nothing for, opens
 * nothing. `onApplied` gets where the edit was made: the moment's own row, else the gap; a
 * staged verb's reports as its dialog opens.
 */
export function useRoomMapHotspots({
  actions,
  biomeKey,
  interactions,
  live,
  moment,
  onApplied,
}: {
  /** The room's rows, which a taken thing's mark reopens. */
  readonly actions: WorkspaceRoomActions | undefined;
  readonly biomeKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live: WorkspaceRoomLive | undefined;
  /** The selected moment; none is the room as it stands now. */
  readonly moment: RoomMoment | undefined;
  readonly onApplied: (at: TimelineEditPosition, staged?: true) => void;
}): {
  readonly hotspot: (
    thing: WorkspaceLiveMapThing,
  ) => ((trigger: ReactElement) => ReactNode) | undefined;
  /** A taken thing's faint mark: the flow of the row that took it, reopened. */
  readonly trail: (trail: LiveMapTrail) => ((trigger: ReactElement) => ReactNode) | undefined;
  /** What the moment lets one door do from its mark: unlock it, or press a reroll of it. */
  readonly doorActions: (door: { readonly exitKey: string; readonly label: string }) => ReactNode[];
  readonly announcement: string;
} {
  const [announcement, setAnnouncement] = useState('');
  const dispatch = useAppDispatch();
  const overviewFacts = useContext(OverviewFactsContext);
  const executeIntent = useCommandIntent();
  // A placed thing's row is removed from its mark as its Timeline row's Remove does.
  const removeRow = (rowKey: string | undefined) => {
    const row =
      rowKey === undefined
        ? undefined
        : actions?.rows.find((candidate) => candidate.key === rowKey);
    const removal =
      row === undefined || actions === undefined
        ? undefined
        : roomActionRemoval(row, actions, interactions);
    return row === undefined || removal === undefined
      ? undefined
      : (close: () => void) => (
          <button
            aria-label={`Remove ${row.label}`}
            className="room-map-remove"
            onClick={() => {
              close();
              executeIntent(removal);
              setAnnouncement(`${row.label} removed.`);
            }}
            type="button"
          >
            Remove
          </button>
        );
  };
  const footerOf = (
    ...parts: readonly (((close: () => void) => ReactNode) | undefined)[]
  ): ((close: () => void) => ReactNode) | undefined => {
    const shown = parts.filter((part) => part !== undefined);
    return shown.length === 0
      ? undefined
      : (close) => shown.map((part, index) => <Fragment key={index}>{part(close)}</Fragment>);
  };
  // What a thing is or holds is the Overview's: its mark links there, next to its verbs.
  const overviewLink = (about: SemanticAddress | undefined) =>
    about === undefined || overviewFacts?.(about) !== true
      ? undefined
      : (close: () => void) => (
          <button
            className="room-map-overview-link"
            onClick={() => {
              close();
              dispatch(semanticOwnerFocused(about));
            }}
            type="button"
          >
            Open in Overview
          </button>
        );
  // The Travel Deal restock is its own decision, set from the restocked slot's mark: a World
  // Shop's refill, or the Shrine or Well it restocks.
  const restockOf = (thing: WorkspaceLiveMapThing): TravelDealRestock | undefined => {
    const kind = thing.key.endsWith(':travelDealRefill')
      ? 'worldShop'
      : thing.object === 'hermesShrine' || thing.object === 'stygianWell'
        ? thing.object
        : undefined;
    const purchase =
      kind === undefined
        ? undefined
        : actions?.rows.find(
            (candidate) => candidate.rank !== null && candidate.travelDealLine?.kind === kind,
          );
    return purchase === undefined || actions === undefined
      ? undefined
      : { owner: actions.owner, rowKey: purchase.key };
  };
  const frontier = live?.frontier;
  const gap = moment?.gap ?? frontier;
  const row = moment?.row;
  const momentKey = moment?.key;
  const position = useMemo(() => {
    if (live === undefined || gap === undefined || gap > live.frontier) return undefined;
    const items =
      gap === live.frontier && live.items.length > 0
        ? live.items
        : (live.gaps.find((candidate) => candidate.index === gap)?.items ?? []);
    return {
      gap,
      at: {
        kind: 'gap' as const,
        index: gap,
        ...(momentKey === undefined ? {} : { moment: momentKey }),
      },
      items: new Map(items.map((item) => [item.key, item])),
      menu: live.menuAt({
        kind: 'moment',
        index: gap,
        ...(row === undefined ? {} : { rowKey: row }),
      }),
    };
  }, [live, gap, row, momentKey]);
  const hotspot = (thing: WorkspaceLiveMapThing) => {
    const verbs = thing.verbs;
    const overview = overviewLink(thing.about);
    const restock = restockOf(thing);
    // A thing the moment offers nothing for still leads to what it is.
    const factsOnly =
      overview === undefined
        ? undefined
        : (trigger: ReactElement): ReactNode => (
            <RoomMapDoorEditor label={thing.label} trigger={trigger}>
              <div className="verb-picker-footer">{overview(() => undefined)}</div>
            </RoomMapDoorEditor>
          );
    if (position === undefined || verbs === undefined) return factsOnly;
    const item = position.items.get(verbs.item);
    // The moment's own row reopens its decision on the thing it acts on; any other mark the
    // moment offers nothing for opens nothing.
    const own = row !== undefined && verbs.rows.includes(row);
    const offered =
      own ||
      (item !== undefined &&
        (verbs.acts === undefined
          ? item.verbs.length > 0
          : item.verbs.some((verb) => verb.acts === verbs.acts)));
    if (!offered && restock === undefined) return factsOnly;
    const footer = footerOf(overview, own ? removeRow(row) : undefined);
    return (trigger: ReactElement): ReactNode => (
      <VerbPicker
        {...(verbs.acts === undefined ? {} : { acts: verbs.acts })}
        {...(footer === undefined ? {} : { footer })}
        announce={setAnnouncement}
        biomeKey={biomeKey}
        interactions={interactions}
        sentence
        itemKey={verbs.item}
        label={thing.label}
        menu={position.menu}
        onApplied={(staged) => onApplied(own ? { kind: 'row', rowKey: row } : position.at, staged)}
        {...(restock === undefined ? {} : { restock })}
      >
        {trigger}
      </VerbPicker>
    );
  };
  const trail = ({ thing, row: rowKey }: LiveMapTrail) => {
    const verbs = thing.verbs;
    if (live === undefined || verbs === undefined) return undefined;
    const row = actions?.rows.find((candidate) => candidate.key === rowKey);
    if (row === undefined || row.rank === null) return undefined;
    const footer = footerOf(overviewLink(thing.about), removeRow(rowKey));
    const restock = restockOf(thing);
    return (trigger: ReactElement): ReactNode => (
      <VerbPicker
        {...(verbs.acts === undefined ? {} : { acts: verbs.acts })}
        {...(footer === undefined ? {} : { footer })}
        announce={setAnnouncement}
        applied={(label) => `${row.labelParts?.name ?? row.label}: ${label}.`}
        biomeKey={biomeKey}
        current={row.shownLabel ?? row.label}
        interactions={interactions}
        sentence
        itemKey={verbs.item}
        label={thing.label}
        menu={live.menuAt({ kind: 'row', rowKey })}
        onApplied={(staged) => onApplied({ kind: 'row', rowKey }, staged)}
        {...(restock === undefined ? {} : { restock })}
      >
        {trigger}
      </VerbPicker>
    );
  };
  const doorActions = (door: { readonly exitKey: string; readonly label: string }) => {
    if (position === undefined || live === undefined) return [];
    // At its own unlock's moment, the door reopens that unlock, its fight a step of it.
    const unlocked = actions?.rows.find(
      (candidate) =>
        candidate.key === row &&
        candidate.reference.kind === 'unlockExit' &&
        candidate.reference.exitKey === door.exitKey,
    );
    const unlockedFooter = unlocked === undefined ? undefined : removeRow(unlocked.key);
    const reopen =
      unlocked === undefined
        ? []
        : [
            <VerbPicker
              {...(unlockedFooter === undefined ? {} : { footer: unlockedFooter })}
              announce={setAnnouncement}
              applied={(label) => `${unlocked.label}: ${label}.`}
              biomeKey={biomeKey}
              current={unlocked.shownLabel ?? unlocked.label}
              interactions={interactions}
              sentence
              key="unlocked"
              label={door.label}
              menu={live.menuAt({ kind: 'row', rowKey: unlocked.key })}
              onApplied={(staged) => onApplied({ kind: 'row', rowKey: unlocked.key }, staged)}
            >
              <button className="contextual-picker-trigger room-map-door-action" type="button">
                Unlock
              </button>
            </VerbPicker>,
          ];
    const action = (
      key: string,
      word: string,
      picker: { readonly acts: string } | { readonly rerollTarget: string },
      itemKey: string,
    ) => (
      <VerbPicker
        announce={setAnnouncement}
        biomeKey={biomeKey}
        interactions={interactions}
        sentence
        itemKey={itemKey}
        key={key}
        label={door.label}
        menu={position.menu}
        onApplied={(staged) => onApplied(position.at, staged)}
        takeOnly
        {...picker}
      >
        <button className="contextual-picker-trigger room-map-door-action" type="button">
          {word}
        </button>
      </VerbPicker>
    );
    return [
      ...reopen,
      ...[...position.items.values()].flatMap((item) => {
        if (item.object === 'lockedDoors') {
          const unlock = item.verbs.find((verb) => verb.door === door.exitKey);
          return unlock?.acts === undefined
            ? []
            : [action('unlock', 'Unlock', { acts: unlock.acts }, item.key)];
        }
        if (item.object !== 'doorRerolls') return [];
        const press = item.verbs.find((verb) => verb.action.kind === 'rerollPress');
        if (press?.action.kind !== 'rerollPress') return [];
        const target = requireWorkspaceInteraction(
          interactions.roomRerolls,
          press.action.interactionKey,
        ).doorTarget(door.exitKey);
        return target === undefined
          ? []
          : [action('reroll', 'Reroll', { rerollTarget: target }, item.key)];
      }),
    ];
  };
  return { hotspot, trail, doorActions, announcement };
}
