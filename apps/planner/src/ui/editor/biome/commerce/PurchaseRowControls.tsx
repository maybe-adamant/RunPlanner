import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import type { ReactNode } from 'react';
import {
  requireWorkspaceInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomActionRow,
} from '@planner/projections/structured-workspace';
import { RewardControlEditor } from '@planner/ui/editor/rewards/RewardControlEditor';
import { TimelineRow } from '../TimelineRow';
import { HermesShrineSlotEditor, StygianWellSlotEditor } from './RoomInventoryPanel';
import { OfferConditionMark } from '@planner/ui/feedback/OfferConditionMark';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';

/**
 * The Travel Deal item authored as the continuation of the purchase that
 * triggers it: its own decision after that purchase, set here or from the
 * restocked slot's map mark; buying it is its own timeline action.
 */
export function TravelDealLine({
  interactions,
  line,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly line: NonNullable<WorkspaceRoomActionRow['travelDealLine']>;
}) {
  return (
    <TimelineRow
      aria-label="Restock"
      hooked
      notice
      editors={<TravelDealRestock interactions={interactions} line={line} />}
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

/**
 * The restocked item with its offer condition: the Restock line's control and its moment's chip.
 * Away from its line, the item carries the Travel Deal boon on its corner, as a Travel Deal
 * purchase does.
 */
export function TravelDealRestock({
  interactions,
  line,
  presentation = 'row',
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly line: NonNullable<WorkspaceRoomActionRow['travelDealLine']>;
  readonly presentation?: ControlPresentation;
}) {
  const editor = travelDealLineEditor(interactions, line);
  return (
    <span className="offer-condition-line">
      {presentation === 'row' ? (
        editor
      ) : (
        <span className="travel-deal-restock-badged">
          {editor}
          <ArtworkIcon
            className="corner-badge timeline-slot-badge timeline-travel-deal-badge"
            source={traitIcon('RestockBoon')}
          />
        </span>
      )}
      <OfferConditionMark conditions={[travelDealLineCondition(interactions, line)]} />
    </span>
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
