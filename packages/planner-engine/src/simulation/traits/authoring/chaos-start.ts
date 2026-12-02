import type { Catalog, ChaosNumericOperand } from '../../../catalog-schema';
import type {
  AuthoredChaosTraitOffer,
  TraitOptionKey,
} from '../../../authored-project/traits/state';
import {
  chaosOperandAuthoringValues,
  chaosOperandsAtRarity,
  optionIndex,
} from '../../../authored-project/traits/state';
import type { ResolvedTraitOfferSource } from '../offer-domain';
import {
  assessChaosOfferComposition,
  assessChaosPairRarity,
  chaosOfferPools,
  chaosPairRarities,
  chaosPairRarityOdds,
} from '../offers';
import type { SimulationState } from '../../state/model';
import { seededRandom } from './stage-chooser';

type ChaosRarity = AuthoredChaosTraitOffer['rarity'];

/** One option of a Chaos screen: its curse and the blessing paired with it. */
interface ChaosStartingPair {
  readonly curseKey: string;
  readonly requirementCount: number;
  readonly curseValues: Readonly<Record<string, number>>;
  readonly blessingKey: string;
  readonly rarity: ChaosRarity;
  readonly blessingValues: Readonly<Record<string, number>>;
}

/**
 * A reached Chaos offer's start with `optionKey` selected. Unseeded, every
 * option shows the first available curse beside the first blessing at its first
 * rarity and default values. Seeded, it is a draw of the native screen: each
 * option's own blessing, curse, rarity and values; the same seed at the same
 * state draws the same screen, so each option's pair is that screen's. A draw
 * the Chaos assessment refuses falls back to the unseeded start.
 */
export function chaosStartingOutcome(
  catalog: Catalog,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
  optionKey: TraitOptionKey,
  seed?: string,
): AuthoredChaosTraitOffer | undefined {
  if (seed !== undefined) {
    const pairs = drawnChaosPairs(catalog, state, source, seededRandom(seed));
    const drawn = pairs === undefined ? undefined : chaosOffer(pairs, optionKey);
    if (
      drawn !== undefined &&
      assessChaosOfferComposition(catalog, state, drawn).legal &&
      assessChaosPairRarity(catalog, state, drawn, source).legal
    )
      return drawn;
  }
  const first = firstChaosPair(catalog, state, source);
  return first === undefined ? undefined : chaosOffer([first, first, first], optionKey);
}

function chaosOffer(
  pairs: readonly ChaosStartingPair[],
  optionKey: TraitOptionKey,
): AuthoredChaosTraitOffer | undefined {
  const selected = pairs[optionIndex(optionKey)];
  if (pairs.length !== 3 || selected === undefined) return undefined;
  return Object.freeze({
    kind: 'chaos' as const,
    giverKey: 'Chaos' as const,
    curseOptions: Object.freeze(
      pairs.map((pair) =>
        Object.freeze({ curseKey: pair.curseKey, requirementCount: pair.requirementCount }),
      ),
    ) as AuthoredChaosTraitOffer['curseOptions'],
    selectedOptionKey: optionKey,
    selectedCurseValues: selected.curseValues,
    blessingKey: selected.blessingKey,
    rarity: selected.rarity,
    blessingValues: selected.blessingValues,
  });
}

function firstChaosPair(
  catalog: Catalog,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
): ChaosStartingPair | undefined {
  const { curses, blessings } = chaosOfferPools(catalog, state);
  const curse = curses[0];
  const blessing = blessings[0];
  const rarity = chaosPairRarities(catalog, state, source, curse, blessing)[0] as
    ChaosRarity | undefined;
  if (curse === undefined || blessing === undefined || rarity === undefined) return undefined;
  return Object.freeze({
    curseKey: curse.key,
    requirementCount: curse.duration.authoringDefault,
    curseValues: chaosOperandAuthoringValues(curse.operands),
    blessingKey: blessing.key,
    rarity,
    blessingValues: chaosOperandAuthoringValues(blessing.operands, rarity),
  });
}

/**
 * The native screen (`SetTransformingTraitsOnLoot`): each option takes a
 * distinct blessing; its curse leaves the pool at the catalog's chance while
 * more than one is left, else a later option may repeat it. Each rolled value
 * is a uniform roll over its processed domain, rounded to its step.
 */
function drawnChaosPairs(
  catalog: Catalog,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
  random: () => number,
): readonly ChaosStartingPair[] | undefined {
  const pools = chaosOfferPools(catalog, state);
  const blessings = [...pools.blessings];
  const curses = [...pools.curses];
  const at = (length: number) => Math.min(length - 1, Math.floor(random() * length));
  const pairs: ChaosStartingPair[] = [];
  while (pairs.length < 3 && blessings.length > 0 && curses.length > 0) {
    const blessing = blessings.splice(at(blessings.length), 1)[0]!;
    const removes = random() < catalog.chaos.distinctCurseChance && curses.length > 1;
    const index = at(curses.length);
    const curse = removes ? curses.splice(index, 1)[0]! : curses[index]!;
    const rarity = weighted(chaosPairRarityOdds(catalog, state, source, curse, blessing), random)
      ?.rarity as ChaosRarity | undefined;
    if (rarity === undefined) return undefined;
    pairs.push(
      Object.freeze({
        curseKey: curse.key,
        requirementCount: rolled(curse.duration, random),
        curseValues: rolledValues(curse.operands, random),
        blessingKey: blessing.key,
        rarity,
        blessingValues: rolledValues(chaosOperandsAtRarity(blessing.operands, rarity), random),
      }),
    );
  }
  return pairs.length === 3 ? Object.freeze(pairs) : undefined;
}

function weighted<T extends { readonly odds: number }>(
  entries: readonly T[],
  random: () => number,
): T | undefined {
  const total = entries.reduce((sum, entry) => sum + entry.odds, 0);
  let roll = random() * total;
  return entries.find((entry) => entry.odds > 0 && (roll -= entry.odds) < 0) ?? entries.at(-1);
}

function rolledValues(
  operands: readonly ChaosNumericOperand[],
  random: () => number,
): Readonly<Record<string, number>> {
  return Object.freeze(
    Object.fromEntries(operands.map((operand) => [operand.key, rolled(operand, random)])),
  );
}

/** A uniform roll rounded to the step, so each end holds half a step. */
function rolled(
  domain: { readonly minimum: number; readonly maximum: number; readonly step: number },
  random: () => number,
): number {
  const steps = Math.round((domain.maximum - domain.minimum) / domain.step);
  return Number((domain.minimum + Math.round(random() * steps) * domain.step).toFixed(12));
}
