import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import type { WorkspaceDevotionRole } from '@planner/projections/structured-workspace';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import { wellItemIcon } from '@planner/ui/artwork/roomArtwork';
import { hintProps } from '@planner/ui/controls/hint';
import { MadeByChip, type MadeBy } from './MadeByChip';

/**
 * How a row names its reward: `icon` shows the reward's icon alone (its name is
 * the hover hint and accessible name); `iconAndName` adds the name after it.
 */
const ROW_REWARD_NAMES: 'icon' | 'iconAndName' = 'icon';

const HEART =
  'M8 14.2 2.1 8.6C.4 6.9.5 4.3 2.3 2.9 3.9 1.7 6.2 2 7.4 3.6L8 4.3l.6-.7C9.8 2 12.1 1.7 13.7 2.9c1.8 1.4 1.9 4 .2 5.7Z';
/** The spurned god's crack, cut through the whole heart in the badge's own colour. */
const HEART_CRACK = 'M8.4 2.6 6.3 7l3 1.8-2.2 3.9';

/** A Trial god's side as a corner heart: whole for the chosen god, broken for the spurned. */
export function DevotionHeart({ role }: { readonly role: WorkspaceDevotionRole }) {
  return (
    <span aria-hidden="true" className="corner-badge corner-badge-top row-reward-devotion">
      <svg viewBox="0 0 16 16">
        <path d={HEART} />
        {role === 'spurned' ? <path className="row-reward-devotion-crack" d={HEART_CRACK} /> : null}
      </svg>
    </span>
  );
}

/** A row's reward as its icon, with the full name as tooltip and accessible name. */
export function RowRewardName({
  boosted = false,
  devotionRole,
  itemKey,
  madeBy,
  name,
  offer,
  origin,
  place,
  slot,
  sourceBadge,
}: {
  readonly boosted?: boolean;
  /** A Trial god's side: a whole heart for the chosen god, a broken one for the spurned. */
  readonly devotionRole?: WorkspaceDevotionRole;
  readonly itemKey?: string;
  /** What created the pickup: the icon becomes the chip reopening it, its one hint naming it. */
  readonly madeBy?: MadeBy;
  readonly name: string;
  readonly offer: ResolvedRewardOffer;
  /** What produced the pickup; it joins the name in the one hint ("Gold · Created by Quick Buck"). */
  readonly origin?: string;
  /** The Fields slot the reward sits in: its mark on the icon's corner, its name in the hint. */
  readonly place?: { readonly badge: string; readonly label: string };
  /** The inventory slot a bought item sits in, marked on its corner; its row says it in words. */
  readonly slot?: number;
  /** What created a derived pickup, as a badge on the icon's bottom corner. */
  readonly sourceBadge?: string;
}) {
  const god = offer.payload?.kind === 'BoonSource' ? `${name} boon` : name;
  // The heart badge's side is told in the name it marks.
  const spoken =
    devotionRole === 'chosen'
      ? `${god} · Chosen`
      : devotionRole === 'spurned'
        ? `${god} · Spurned`
        : god;
  const named = place === undefined ? spoken : `${spoken} · ${place.label}`;
  const placed = slot === undefined ? named : `${named} · Slot ${slot}`;
  const hint = origin === undefined ? placed : `${placed} · ${origin}`;
  const badges = (
    <>
      <ArtworkIcon
        className="artwork-label-icon"
        source={itemKey === undefined ? offerIcon(offer) : wellItemIcon(itemKey)}
      />
      {sourceBadge === undefined ? null : (
        <img
          alt=""
          aria-hidden="true"
          className="corner-badge timeline-source-badge"
          src={sourceBadge}
        />
      )}
      {place === undefined && slot === undefined ? null : (
        <span aria-hidden="true" className="corner-badge text-badge timeline-chip-badge">
          {place?.badge ?? slot}
        </span>
      )}
      {devotionRole === undefined ? null : <DevotionHeart role={devotionRole} />}
      {boosted ? (
        <span aria-hidden="true" className="corner-badge corner-badge-top row-reward-boosted">
          ↑
        </span>
      ) : null}
    </>
  );
  return (
    <span className="row-reward-name">
      {madeBy === undefined ? (
        <span
          {...hintProps(hint, undefined, named)}
          aria-label={named}
          // An origin is told by the icon's one hint, so the icon takes focus to show it.
          className={
            origin === undefined ? 'row-reward-icon' : 'row-reward-icon timeline-row-origin'
          }
          role="img"
          {...(origin === undefined ? {} : { tabIndex: 0 })}
        >
          {badges}
        </span>
      ) : (
        <MadeByChip {...madeBy} className="row-reward-icon" label={named}>
          {badges}
        </MadeByChip>
      )}
      {ROW_REWARD_NAMES === 'iconAndName' ? <span aria-hidden="true">{name}</span> : null}
    </span>
  );
}
