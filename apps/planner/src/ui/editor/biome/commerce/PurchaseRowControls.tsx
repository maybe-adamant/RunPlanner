import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import type { ReactNode } from 'react';
import {
  requireWorkspaceInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomActionRow,
  type WorkspaceRoomLive,
} from '@planner/projections/structured-workspace';
import { shopItemIcon } from '@planner/ui/artwork/rewardIcon';
import { VerbPicker } from '../VerbPicker';
import { hintProps } from '@planner/ui/controls/hint';
import { RewardControlEditor } from '@planner/ui/editor/rewards/RewardControlEditor';
import { TimelineRow } from '../TimelineRow';
import { useTimelineVerbApplied } from '../timelineMapStage';
import { HermesShrineSlotEditor, StygianWellSlotEditor } from './RoomInventoryPanel';
import { OfferConditionMark } from '@planner/ui/feedback/OfferConditionMark';

/** The purchase row a World Shop restock reopens at its restock step. */
export interface TravelDealPurchase {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly live: WorkspaceRoomLive;
  readonly row: WorkspaceRoomActionRow;
}

/**
 * The Travel Deal item authored as the continuation of the purchase that
 * triggers it; buying it is its own timeline action. A World Shop restock is a
 * step of its purchase's picker, which its chip reopens at that step.
 */
export function TravelDealLine({
  interactions,
  line,
  purchase,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly line: NonNullable<WorkspaceRoomActionRow['travelDealLine']>;
  /** The purchase row restocking it, once placed. */
  readonly purchase?: TravelDealPurchase | undefined;
}) {
  return (
    <TimelineRow
      aria-label="Restock"
      hooked
      notice
      editors={
        <span className="offer-condition-line">
          {line.kind === 'worldShop' && purchase !== undefined && purchase.row.rank !== null ? (
            <WorldShopRestock interactions={interactions} line={line} purchase={purchase} />
          ) : (
            travelDealLineEditor(interactions, line)
          )}
          <OfferConditionMark conditions={[travelDealLineCondition(interactions, line)]} />
        </span>
      }
      data-travel-deal-line=""
      kind="continuation"
      label={
        <>
          <ArtworkIcon className="artwork-label-icon" source={traitIcon('RestockBoon')} />
          <strong>Restock</strong>
        </>
      }
    />
  );
}

/** The World Shop's restocked item as a chip opening its purchase's picker at the restock. */
function WorldShopRestock({
  interactions,
  line,
  purchase,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly line: Extract<
    NonNullable<WorkspaceRoomActionRow['travelDealLine']>,
    { readonly kind: 'worldShop' }
  >;
  readonly purchase: TravelDealPurchase;
}) {
  const control = line.offer.rewardControl;
  const optionKey = control.shopOption?.selectedOptionKey ?? null;
  const option = control.shopOption?.options.find((candidate) => candidate.key === optionKey);

  const { row } = purchase;
  const edited = useTimelineVerbApplied({ kind: 'row', rowKey: row.key });
  return (
    <VerbPicker
      announce={purchase.announce}
      applied={(label) => `${row.labelParts?.name ?? row.label}: ${label}.`}
      biomeKey={purchase.biomeKey}
      interactions={interactions}
      label="Restock"
      menu={purchase.live.menuAt({ kind: 'row', rowKey: row.key })}
      {...(edited === undefined ? {} : { onApplied: edited })}
      restock
    >
      <button
        aria-label="Travel Deal Item"
        className="timeline-chip"
        type="button"
        {...hintProps(option?.label, undefined, 'Travel Deal Item')}
      >
        {optionKey === null || control.offer === null ? (
          <span aria-hidden="true">?</span>
        ) : (
          <ArtworkIcon
            className="artwork-label-icon"
            source={shopItemIcon(optionKey, control.offer)}
          />
        )}
      </button>
    </VerbPicker>
  );
}

function travelDealLineCondition(
  interactions: WorkspaceInteractionCatalog,
  line: NonNullable<WorkspaceRoomActionRow['travelDealLine']>,
) {
  switch (line.kind) {
    case 'hermesShrine':
      return interactions.hermesShrineOffers.get(line.refill.offerInteractionKey)
        ?.selectedOfferCondition;
    case 'stygianWell':
      return interactions.stygianWellOffers.get(line.refill.offerInteractionKey)
        ?.selectedOfferCondition;
    case 'worldShop': {
      const shopOption = line.offer.rewardControl.shopOption;
      return shopOption?.options.find((option) => option.key === shopOption.selectedOptionKey)
        ?.offerCondition;
    }
    default: {
      const unreachable: never = line;
      return unreachable;
    }
  }
}

function travelDealLineEditor(
  interactions: WorkspaceInteractionCatalog,
  line: NonNullable<WorkspaceRoomActionRow['travelDealLine']>,
): ReactNode {
  switch (line.kind) {
    case 'hermesShrine':
      return (
        <HermesShrineSlotEditor
          label="Travel Deal"
          marker={line.refill.marker}
          rewardType={line.refill.rewardType}
          {...(line.refill.rewardLabel === undefined
            ? {}
            : { rewardLabel: line.refill.rewardLabel })}
          offer={requireWorkspaceInteraction(
            interactions.hermesShrineOffers,
            line.refill.offerInteractionKey,
          )}
        />
      );
    case 'stygianWell':
      return <StygianWellSlotEditor fieldLabel="" interactions={interactions} slot={line.refill} />;
    case 'worldShop':
      return (
        <RewardControlEditor
          ariaLabel="Travel Deal Item"
          control={line.offer.rewardControl}
          idPrefix={`shop-${line.offer.rewardControl.marker.focusKey}`}
          interactions={interactions}
          label=""
          triggerSize="icon"
        />
      );
    default: {
      const unreachable: never = line;
      return unreachable;
    }
  }
}
