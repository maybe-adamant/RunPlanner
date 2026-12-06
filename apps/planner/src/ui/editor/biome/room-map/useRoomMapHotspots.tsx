import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import {
  type WorkspaceInteractionCatalog,
  type WorkspaceLiveMapThing,
  type WorkspaceRoomActions,
  type WorkspaceRoomLive,
} from '@planner/projections/structured-workspace';
import type { ArtRoom } from '@planner/ui/artwork/roomArtwork';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { RerollSpend } from '@planner/ui/editor/rewards/RerollSpend';
import { rerollSpendDescription } from '@planner/ui/editor/rewards/rerollSpendDescription';
import type { RoomMoment } from '@planner/projections/timelineSequence';
import { roomActionRemoval } from '../roomActionRemoval';
import { VerbPicker, type TravelDealRestock } from '../VerbPicker';
import type { TimelineEditPosition } from './momentAfterEdit';

/** A map mark standing for one door, by its exit, or one Ship wheel offer. */
export type MapMarkPart =
  | { readonly kind: 'door'; readonly exitKey: string }
  | { readonly kind: 'wheelOffer'; readonly offerKey: string };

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
  artRoom,
  interactions,
  live,
  moment,
  onApplied,
}: {
  /** The room's rows, which a placed thing's mark removes and a restock reads. */
  readonly actions: WorkspaceRoomActions | undefined;
  readonly artRoom: ArtRoom;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live: WorkspaceRoomLive | undefined;
  /** The selected moment; none is the room as it stands now. */
  readonly moment: RoomMoment | undefined;
  readonly onApplied: (at: TimelineEditPosition, staged?: true) => void;
}): {
  readonly hotspot: (
    thing: WorkspaceLiveMapThing,
  ) => ((trigger: ReactElement) => ReactNode) | undefined;
  /**
   * Whether the player can interact with the thing at the moment: the gap after it offers the
   * thing a verb, as the live row does at the frontier, or the row standing right after that gap
   * acts on it. The map's own marks (the wheel, a bare Fields cage) are drawn by the map and
   * never count.
   */
  readonly interactable: (thing: WorkspaceLiveMapThing) => boolean;
  /**
   * What the moment lets one door or wheel offer do from its mark, as its live chip lists it:
   * unlock the door, or press a reroll of it, of one of its cages or of the offer.
   */
  readonly partActions: (part: MapMarkPart, label: string) => ReactNode[];
  readonly announcement: string;
} {
  const [announcement, setAnnouncement] = useState('');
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
      frontier: live.frontier,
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
  // What the gap after the moment offers for the thing: the live row's own at the frontier.
  const offers = (thing: WorkspaceLiveMapThing): boolean => {
    const verbs = thing.verbs;
    const item = verbs === undefined ? undefined : position?.items.get(verbs.item);
    return (
      item !== undefined &&
      (verbs?.acts === undefined
        ? item.verbs.length > 0
        : item.verbs.some((verb) => verb.acts === verbs.acts))
    );
  };
  const hotspot = (thing: WorkspaceLiveMapThing) => {
    const verbs = thing.verbs;
    const restock = restockOf(thing);
    if (position === undefined || verbs === undefined) return undefined;
    // The moment's own row reopens its decision on the thing it acts on; any other mark the
    // moment offers nothing for opens nothing.
    const own = row !== undefined && verbs.rows.includes(row);
    const offered = own || offers(thing);
    if (!offered && restock === undefined) return undefined;
    const footer = own ? removeRow(row) : undefined;
    return (trigger: ReactElement): ReactNode => (
      <VerbPicker
        {...(verbs.acts === undefined ? {} : { acts: verbs.acts })}
        {...(footer === undefined ? {} : { footer })}
        announce={setAnnouncement}
        artRoom={artRoom}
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
  const partActions = (part: MapMarkPart, label: string) => {
    if (position === undefined || live === undefined) return [];
    // At its own unlock's moment, the door reopens that unlock, its fight a step of it.
    const unlocked =
      part.kind !== 'door'
        ? undefined
        : actions?.rows.find(
            (candidate) =>
              candidate.key === row &&
              candidate.reference.kind === 'unlockExit' &&
              candidate.reference.exitKey === part.exitKey,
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
              artRoom={artRoom}
              current={unlocked.shownLabel ?? unlocked.label}
              interactions={interactions}
              sentence
              key="unlocked"
              label={label}
              menu={live.menuAt({ kind: 'row', rowKey: unlocked.key })}
              onApplied={(staged) => onApplied({ kind: 'row', rowKey: unlocked.key }, staged)}
            >
              <button className="contextual-picker-trigger room-map-door-action" type="button">
                Unlock
              </button>
            </VerbPicker>,
          ];
    const item = [...position.items.values()].find((candidate) =>
      candidate.stands === undefined
        ? false
        : part.kind === 'door'
          ? candidate.stands.kind === 'door' && candidate.stands.exitKey === part.exitKey
          : candidate.stands.kind === 'wheelOffer' && candidate.stands.offerKey === part.offerKey,
    );
    return [
      ...reopen,
      ...(item?.verbs ?? []).flatMap((verb) => {
        // A press reads as the live row lists it: the reward it rolls away and its spend.
        const face = (
          <>
            {verb.label}
            {verb.rolls === undefined ? null : (
              <ArtworkIcon className="artwork-label-icon" source={offerIcon(verb.rolls)} />
            )}
            {verb.rerollSpend === undefined ? null : <RerollSpend spend={verb.rerollSpend} />}
          </>
        );
        const spoken =
          verb.rerollSpend === undefined
            ? verb.label
            : `${verb.label}, ${rerollSpendDescription(verb.rerollSpend)}`;
        // A press waiting on its door's unlock, or one the rerolls held cannot pay, stands greyed.
        if (verb.refused !== undefined)
          return [
            <button
              {...hintProps(verb.refused === '' ? undefined : verb.refused, undefined, spoken)}
              aria-disabled="true"
              aria-label={spoken}
              className="contextual-picker-trigger room-map-door-action"
              key={verb.key}
              type="button"
            >
              {face}
            </button>,
          ];
        return [
          <VerbPicker
            announce={setAnnouncement}
            artRoom={artRoom}
            entry={verb.key}
            interactions={interactions}
            sentence
            itemKey={item!.key}
            key={verb.key}
            label={label}
            menu={position.menu}
            onApplied={(staged) => onApplied(position.at, staged)}
            takeOnly
          >
            <button
              aria-label={spoken}
              className="contextual-picker-trigger room-map-door-action"
              type="button"
            >
              {face}
            </button>
          </VerbPicker>,
        ];
      }),
    ];
  };
  // Before the frontier, the row standing right after the gap acts on its thing there too.
  const standing =
    position === undefined || position.gap >= position.frontier
      ? undefined
      : actions?.rows.find((candidate) => candidate.rank === position.gap + 1)?.key;
  const interactable = (thing: WorkspaceLiveMapThing) =>
    thing.ownMark !== true &&
    (offers(thing) || (standing !== undefined && thing.verbs?.rows.includes(standing) === true));
  return { hotspot, interactable, partActions, announcement };
}
