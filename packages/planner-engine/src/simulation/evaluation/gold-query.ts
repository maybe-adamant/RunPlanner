import type { Catalog } from '../../catalog-schema';
import {
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createOccurrenceAddress,
  createRoomRunStateCheckpointAddress,
  semanticAddressKey,
  type OccurrenceAddress,
  type SemanticAddress,
} from '../../authored-project/addresses';
import { biomeGoldPrices, type BiomeGoldPrices } from '../commerce/gold/ledger';
import {
  goldBalanceThrough,
  routeGoldLedger,
  type GoldBalance,
  type GoldPurchasePrice,
  type GoldRoomSpending,
  type GoldRunStart,
  type RouteGoldLedger,
} from '../commerce/gold/route-ledger';
import type { BiomeRewardSimulation } from '../rewards/model';
import type { ProjectEvaluationAssembly } from './evaluation-products';
import { ZERO_GOLD } from '../commerce/gold/prices';
import { routeRunModifiers } from '../../authored-project/run-modifiers';
import { runStateSnapshotForProjectEvaluationAssembly } from './run-state-query';

/**
 * Why a price is unavailable: coverage did not reach it, or the plan leaves
 * what a purchase buys unresolved, which its own finding reports.
 */
export type GoldUnavailableReason = 'coverageNotReached' | 'itemUnresolved';

export type GoldPurchaseAvailability =
  | { readonly availability: 'available'; readonly purchase: GoldPurchasePrice }
  | { readonly availability: 'unavailable'; readonly reason: GoldUnavailableReason };

export type GoldRoomAvailability =
  | { readonly availability: 'available'; readonly room: GoldRoomSpending }
  | { readonly availability: 'unavailable'; readonly reason: GoldUnavailableReason };

/**
 * Gold guidance over one evaluated project: what each reached purchase costs,
 * the gold held before it and the chance that gold covers it, and what each
 * fully reached room gains and spends with its balances and each of its
 * fights' gold. Enemy, urn and Medea gold are estimates under the run
 * modifiers. Never a finding; past coverage a value is unavailable, never zero.
 */
export interface GoldLedger {
  /** Gold the run starts with, before its first room. */
  runStart(): GoldRunStart;
  /**
   * A purchase by the owner of its row; a Shop offer's own address also finds a purchase whose
   * row its pickup's acquisition entry owns, such as a Mystery boon's.
   */
  purchaseAt(owner: SemanticAddress): GoldPurchaseAvailability;
  roomAt(room: OccurrenceAddress): GoldRoomAvailability;
  /**
   * The gold held once the route has settled every history event through
   * `throughSequence`, inclusive; through 0, the run-start gold.
   */
  balanceAt(throughSequence: number): GoldBalance;
}

const UNREACHED = Object.freeze({
  availability: 'unavailable' as const,
  reason: 'coverageNotReached' as const,
});
const UNRESOLVED = Object.freeze({
  availability: 'unavailable' as const,
  reason: 'itemUnresolved' as const,
});

const pricesByCatalog = new WeakMap<Catalog, WeakMap<BiomeRewardSimulation, BiomeGoldPrices>>();
const ledgersByCatalog = new WeakMap<Catalog, WeakMap<ProjectEvaluationAssembly, GoldLedger>>();
const routeLedgersByCatalog = new WeakMap<
  Catalog,
  WeakMap<ProjectEvaluationAssembly, RouteGoldLedger>
>();

function memoized<K extends object, V>(
  outer: WeakMap<Catalog, WeakMap<K, V>>,
  catalog: Catalog,
  key: K,
  build: () => V,
): V {
  let inner = outer.get(catalog);
  if (inner === undefined) {
    inner = new WeakMap();
    outer.set(catalog, inner);
  }
  let value = inner.get(key);
  if (value === undefined) {
    value = build();
    inner.set(key, value);
  }
  return value;
}

/** The route's gold walk over an evaluated project, priced per biome and walked once. */
function routeLedgerFor(catalog: Catalog, assembly: ProjectEvaluationAssembly): RouteGoldLedger {
  const biomePrices = (rewards: BiomeRewardSimulation): BiomeGoldPrices =>
    memoized(pricesByCatalog, catalog, rewards, () =>
      biomeGoldPrices(catalog, rewards.purchasePriceContexts),
    );
  // The balance carries across biomes, so the route walks once.
  return memoized(routeLedgersByCatalog, catalog, assembly, () =>
    routeGoldLedger(
      catalog,
      assembly.evaluation.route.biomes.flatMap((biome) =>
        'rewards' in biome
          ? [
              {
                prices: biomePrices(biome.rewards),
                purchases: biome.rewards.purchasePriceContexts,
                events: biome.rewards.goldEvents,
              },
            ]
          : [],
      ),
      routeRunModifiers(assembly.project.route.loadout),
    ),
  );
}

/**
 * The gold a loan stores once the route has settled every history event
 * through `throughSequence`; undefined when it stores none (untaken or paid back).
 */
export function loanStoredGoldForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
  traitKey: string,
  throughSequence: number,
): GoldBalance | undefined {
  return routeLedgerFor(catalog, assembly).loans.findLast(
    (loan) => loan.traitKey === traitKey && loan.sequence <= throughSequence,
  )?.stored;
}

/**
 * The gold ledger of an evaluated project, priced lazily per biome. A lookup
 * throws `GoldLedgerContractError` for a purchase, or its room, whose price
 * facts break a contract.
 */
export function goldLedgerForProjectEvaluationAssembly(
  catalog: Catalog,
  assembly: ProjectEvaluationAssembly,
): GoldLedger {
  return memoized(ledgersByCatalog, catalog, assembly, () => {
    const ledger = (): RouteGoldLedger => routeLedgerFor(catalog, assembly);
    const sameRoute = (owner: { readonly routeKey: string }) =>
      owner.routeKey === assembly.project.route.routeKey;
    return Object.freeze({
      runStart(): GoldRunStart {
        const start = ledger().runStart;
        if (start.kind === 'fault') throw start.error;
        return start.runStart;
      },
      purchaseAt(owner: SemanticAddress): GoldPurchaseAvailability {
        if (!('biomeKey' in owner) || !('routeKey' in owner) || !sameRoute(owner)) return UNREACHED;
        const purchases = ledger().purchases;
        const outcome =
          purchases.get(semanticAddressKey(owner)) ??
          (owner.kind === 'shopOffer'
            ? purchases.get(
                semanticAddressKey(
                  createAcquisitionEntryAddress(
                    createAcquisitionSiteAddress(
                      createOccurrenceAddress(
                        createBiomeAddress(owner.routeKey, owner.biomeKey),
                        owner.occurrenceId,
                      ),
                      'roomExit',
                    ),
                    owner.offerKey,
                  ),
                ),
              )
            : undefined);
        switch (outcome?.kind) {
          case undefined:
            return UNREACHED;
          case 'fault':
            throw outcome.error;
          case 'itemUnresolved':
            return UNRESOLVED;
          case 'priced':
            return Object.freeze({ availability: 'available', purchase: outcome.purchase });
        }
      },
      roomAt(room: OccurrenceAddress): GoldRoomAvailability {
        if (!sameRoute(room)) return UNREACHED;
        const outcome = ledger().rooms.get(semanticAddressKey(room));
        if (outcome?.kind === 'fault') throw outcome.error;
        const exited = runStateSnapshotForProjectEvaluationAssembly(
          assembly,
          createRoomRunStateCheckpointAddress(room, { kind: 'beforeRoomExit' }),
        );
        if (exited === undefined) return UNREACHED;
        if (outcome === undefined) {
          // A reached room the walk recorded no point in pays and spends nothing.
          const notWalked = Object.freeze({
            availability: 'unavailable' as const,
            reason: 'notWalked' as const,
          });
          return Object.freeze({
            availability: 'available',
            room: Object.freeze({
              room,
              purchases: Object.freeze([]),
              spending: ZERO_GOLD,
              gains: Object.freeze([]),
              doorsOpenBalance: notWalked,
              balanceAfter: notWalked,
              fights: Object.freeze([]),
              rows: Object.freeze([]),
              bets: Object.freeze([]),
            }),
          });
        }
        if (outcome.kind === 'itemUnresolved') return UNRESOLVED;
        return Object.freeze({ availability: 'available', room: outcome.room });
      },
      balanceAt(throughSequence: number): GoldBalance {
        return goldBalanceThrough(ledger(), throughSequence);
      },
    });
  });
}
