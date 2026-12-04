import type { Catalog } from '../../catalog-schema';
import type { SimulationState } from '../state/model';
import { traitOfferGenerationInput } from './authoring/assessment';
import { initialOfferFindsReplacement } from './authoring/initial-composition';
import { limitedSwapUses, type TraitOfferSourceContext } from './offer-domain';
import { resolveTraitOfferSource } from './offers';

/**
 * The sticky loot flags a screen's close spends from (build audit, Pickup
 * marks): each only ever turns on, so a loot carries the OR of every build
 * since its spawn.
 */
export interface TraitOfferSpendMarks {
  /** `RarityBoosted`: a build neither forced Common nor ignoring temporary rarity. */
  readonly rarityBoosted: boolean;
  /** `UseSwapTrait`: a build held Hymn and found an exchange. */
  readonly usesSwap: boolean;
}

const NO_MARKS: TraitOfferSpendMarks = Object.freeze({ rarityBoosted: false, usesSwap: false });

/** The flags one build of a giver's loot sets from the state it reads (TraitLogic.lua:1765-1800). */
function buildSpendMarks(
  catalog: Catalog,
  giverKey: string,
  source: TraitOfferSourceContext,
  state: SimulationState,
): TraitOfferSpendMarks {
  const resolved = resolveTraitOfferSource(catalog, state, giverKey, source);
  // Rarity facts exist only for an unforced god or Hermes build.
  const rarityBoosted =
    resolved.boonRarityFacts !== undefined && source.suppressTemporaryBoonRarity !== true;
  // The first-run loot table replaces the Hymn branch (TraitLogic.lua:1794-1797).
  const usesSwap =
    limitedSwapUses(state) > 0 &&
    source.firstRunTraitKeys === undefined &&
    initialOfferFindsReplacement(traitOfferGenerationInput(catalog, giverKey, state, resolved));
  return Object.freeze({ rarityBoosted, usesSwap });
}

/** The flags a giver's loot holds when its screen closes, from each of its builds' states. */
export function traitOfferSpendMarks(
  catalog: Catalog,
  giverKey: string,
  source: TraitOfferSourceContext,
  builds: readonly SimulationState[],
): TraitOfferSpendMarks {
  let marks = NO_MARKS;
  for (const state of builds) {
    if (marks.rarityBoosted && marks.usesSwap) break;
    const build = buildSpendMarks(catalog, giverKey, source, state);
    marks = Object.freeze({
      rarityBoosted: marks.rarityBoosted || build.rarityBoosted,
      usesSwap: marks.usesSwap || build.usesSwap,
    });
  }
  return marks;
}
