import type {
  WorkspaceFightGold,
  WorkspaceGoldAmount,
  WorkspacePurchaseAffordability,
} from '@planner/projections/structured-workspace';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { hintProps } from '@planner/ui/controls/hint';
import { rewardArtwork } from '@planner/ui/artwork/rewards/rewardArtwork';

/** A gold amount with the game's gold icon. */
export function GoldAmount({
  amount,
  className,
}: {
  readonly amount: WorkspaceGoldAmount;
  readonly className?: string;
}) {
  return (
    <span
      className={className === undefined ? 'gold-amount' : `gold-amount ${className}`}
      {...(amount.hint === undefined ? {} : { ...hintProps(amount.hint), tabIndex: 0 })}
    >
      <ArtworkIcon
        className="artwork-label-icon-small"
        source={rewardArtwork.Currency ?? undefined}
      />
      <span className="gold-amount-value">{amount.label}</span>
      <span className="visually-hidden"> gold</span>
    </span>
  );
}

/** A fight's gold, its breakdown by source on hover and focus. */
export function FightGoldAmount({ gold }: { readonly gold: WorkspaceFightGold }) {
  return (
    <span
      className={`gold-amount timeline-gold-gained timeline-fight-gold${gold.loss ? ' timeline-gold-lost' : ''}`}
      {...hintProps(gold.breakdown)}
      tabIndex={0}
    >
      <ArtworkIcon
        className="artwork-label-icon-small"
        source={rewardArtwork.Currency ?? undefined}
      />
      <span className="gold-amount-value">{gold.label}</span>
      <span className="visually-hidden"> gold</span>
    </span>
  );
}

/**
 * A purchase's price and the chance the gold held covers it: at the end of its row, or on a
 * picker's option or under a map mark, whose host says them as its description, so the chance
 * there takes no focus of its own.
 */
export function PurchaseCost({
  affordability,
  presentation = 'row',
  price,
}: {
  readonly affordability?: WorkspacePurchaseAffordability;
  readonly presentation?: 'row' | 'option' | 'mark';
  readonly price?: WorkspaceGoldAmount;
}) {
  if (affordability === undefined && price === undefined) return null;
  return (
    <span
      aria-hidden={presentation === 'row' ? undefined : true}
      className="purchase-cost"
      data-presentation={presentation}
    >
      {price === undefined ? null : <GoldAmount amount={price} className="purchase-cost-price" />}
      {affordability === undefined ? null : (
        <span
          className="purchase-affordability"
          data-tone={affordability.tone}
          {...hintProps(`${affordability.balanceBefore.label} gold before this purchase`)}
          {...(presentation === 'row' ? { tabIndex: 0 } : {})}
        >
          {affordability.label}
          <span className="visually-hidden"> chance to afford</span>
        </span>
      )}
    </span>
  );
}
