import type {
  AuthoredTraitOffer,
  AuthoredTraitOfferTraits,
  TraitOfferAddress,
  TraitOptionKey,
} from '@run-planner/engine/authored-project';
import type { Catalog, TraitRarity } from '@run-planner/engine/catalog-schema';
import {
  type EvaluatedTraitOfferCandidate,
  keepsakesAfterCurrentKeepsakeAdvance,
} from '@run-planner/engine/simulation';
import { entrySnapshot, rarifyCharges, recordedEntryStates } from './conformance';
import type { RunImportContext } from './import';

const OPTION_KEYS = ['option1', 'option2', 'option3'] as const;

/**
 * Charges the room's own non-click gain adds to each source: the plan's
 * advance of the current keepsake when the room acquires a trait that
 * advances it (Cherished Heirloom), read from the plan's state at the room's
 * entry save. Undefined while the plan has not reached that state.
 */
function rarifyGains(
  context: RunImportContext,
  roomIndex: number,
): ReadonlyMap<string, number> | undefined {
  const { catalog } = context;
  const advance = context.record.rooms[roomIndex]!.traits.acquired.map(
    (entry) => catalog.traits.byKey[entry.name]?.selectedDisposition,
  ).find((disposition) => disposition?.kind === 'advanceCurrentKeepsake');
  if (advance === undefined) return new Map();
  const keepsakes = entrySnapshot(context.assembly(), context.occurrences, roomIndex)?.keepsakes;
  if (keepsakes === undefined) return undefined;
  const advanced = keepsakesAfterCurrentKeepsakeAdvance(catalog, keepsakes, advance.rankBonus);
  const gains = new Map<string, number>();
  const key = keepsakes.currentKey;
  if (key !== null) {
    const gain =
      (rarifyCharges(catalog, advanced, key) ?? 0) - (rarifyCharges(catalog, keepsakes, key) ?? 0);
    if (gain > 0) gains.set(key, gain);
  }
  return gains;
}

/**
 * Rarify charges a record room spent, by source trait: its
 * `RarityUpgradeData.Uses` at the room's entry save, plus the room's non-click
 * gain, less the next entry save's. Any other rise (an Echo replay, which
 * shares no room with a screen) is not a spend, a slotted source swapped away
 * leaves its spend unknown, and an unslotted one that vanished spent to zero.
 * Choosing a keepsake that opposes Fated zeroes Calling Card without a click.
 * The gain reads the plan's current state, so the spends are read afresh.
 */
export function recordedRarifySpends(
  context: RunImportContext,
  roomIndex: number,
): ReadonlyMap<string, number> {
  const { catalog, record } = context;
  const spent = new Map<string, number>();
  const states = recordedEntryStates(record);
  const before = states[roomIndex];
  const after = states[roomIndex + 1];
  if (before === undefined || after === undefined) return spent;
  const gains = rarifyGains(context, roomIndex);
  if (gains === undefined) return spent;
  const callingCard = catalog.keepsakes.values.find(
    (keepsake) => keepsake.effect?.kind === 'callingCard',
  )?.key;
  const room = record.rooms[roomIndex]!;
  for (const [name, row] of before.traits) {
    if (row.rarityUpgradeUses === undefined) continue;
    const held = row.rarityUpgradeUses + (gains.get(name) ?? 0);
    if (held <= 0) continue;
    const next = after.traits.get(name);
    const left =
      next !== undefined
        ? next.rarityUpgradeUses
        : before.keepsake === name && after.keepsake !== name
          ? undefined
          : 0;
    if (left === undefined || left >= held) continue;
    const swap = room.keepsakeSwap;
    if (
      name === callingCard &&
      left === 0 &&
      swap !== undefined &&
      catalog.keepsakes.byKey[swap.to]?.fatedDisposition === 'opposing'
    )
      continue;
    spent.set(name, held - left);
  }
  return spent;
}

/**
 * The sources a screen of `giverKey` spends from, in the order the game
 * resolves them: its god's Olympian keepsake, then Calling Card.
 */
function screenSources(catalog: Catalog, giverKey: string): readonly string[] {
  const olympian = catalog.keepsakes.values
    .filter(
      (keepsake) =>
        keepsake.effect?.kind === 'olympianRewardPressure' &&
        keepsake.effect.providerKey === giverKey,
    )
    .map((keepsake) => keepsake.key);
  const callingCard =
    catalog.traitGivers.byKey[giverKey]?.callingCardMenu === true
      ? catalog.keepsakes.values
          .filter((keepsake) => keepsake.effect?.kind === 'callingCard')
          .map((keepsake) => keepsake.key)
      : [];
  return [...olympian, ...callingCard];
}

const spentKey = (roomIndex: number, source: string, index: number) =>
  `rarify:${roomIndex}:${source}:${index}`;

/** Charges the room spent on this giver's sources that no authored click has taken yet. */
function unplacedCharges(context: RunImportContext, roomIndex: number, giverKey: string): number {
  const spent = recordedRarifySpends(context, roomIndex);
  let charges = 0;
  for (const source of screenSources(context.catalog, giverKey))
    for (let index = 0; index < (spent.get(source) ?? 0); index += 1)
      if (!context.used.has(spentKey(roomIndex, source, index))) charges += 1;
  return charges;
}

/** Marks `count` of the room's charges for this giver as taken by authored clicks. */
export function takeRarifyCharges(
  context: RunImportContext,
  roomIndex: number,
  giverKey: string,
  count: number,
): void {
  const spent = recordedRarifySpends(context, roomIndex);
  let left = count;
  for (const source of screenSources(context.catalog, giverKey))
    for (let index = 0; left > 0 && index < (spent.get(source) ?? 0); index += 1) {
      const key = spentKey(roomIndex, source, index);
      if (context.used.has(key)) continue;
      context.used.add(key);
      left -= 1;
    }
}

function evaluated(
  context: RunImportContext,
  trait: TraitOfferAddress,
  value: AuthoredTraitOffer,
): EvaluatedTraitOfferCandidate | undefined {
  const evaluation = context.candidates().evaluate({ kind: 'traitOffer', trait, value });
  return evaluation.kind === 'traitOffer' ? evaluation : undefined;
}

/** The replay accepts every click of the offer. */
function clicksHold(evaluation: EvaluatedTraitOfferCandidate | undefined): boolean {
  const replay = evaluation?.result.callingCard;
  return (
    replay !== undefined &&
    replay.invalidActionIndexes.length === 0 &&
    (replay.rerolledScreens ?? []).every((screen) => screen.invalidActionIndexes.length === 0)
  );
}

/** The final screen's Rarify clicks the record's spent charges explain, and the rows they took. */
interface FinalScreenClicks {
  readonly value: AuthoredTraitOfferTraits;
  readonly clicked: ReadonlySet<number>;
}

/**
 * Authors the room's unplaced Rarify charges as clicks on a final screen: the
 * picked row first, as many clicks as its acquired rarity allows above a
 * legal roll, then each other row in order, every click setting the row's
 * rolled rarity one step further under its logged one (`logged`, by trait).
 * Each placement is kept only where the engine replays it and admits the
 * row's rolled rarity.
 */
function withRarifyClicks(
  context: RunImportContext,
  trait: TraitOfferAddress,
  value: AuthoredTraitOffer,
  roomIndex: number,
  logged: ReadonlyMap<string, string | undefined>,
): FinalScreenClicks | undefined {
  if (value.kind !== 'traits') return undefined;
  let charges = unplacedCharges(context, roomIndex, value.giverKey);
  if (charges === 0) return undefined;
  const order = context.catalog.traitRarityOrder as readonly TraitRarity[];
  const level = (rarity: string | undefined) =>
    rarity === undefined ? -1 : (order as readonly string[]).indexOf(rarity);
  const withClicks = (
    offer: AuthoredTraitOfferTraits,
    row: number,
    rarity: TraitRarity,
    clicks: number,
  ): AuthoredTraitOfferTraits => ({
    ...offer,
    options: offer.options.map((option, index) =>
      index === row ? { ...option, rarity } : option,
    ) as unknown as AuthoredTraitOfferTraits['options'],
    rarificationActions: [
      ...(offer.rarificationActions ?? []),
      ...Array.from({ length: clicks }, () => OPTION_KEYS[row]!),
    ],
  });
  const holds = (offer: AuthoredTraitOfferTraits, row: number) => {
    const evaluation = evaluated(context, trait, offer);
    return clicksHold(evaluation) && evaluation!.result.assessments[row]?.legal === true;
  };
  let current = value;
  const clicked = new Set<number>();
  const selected = OPTION_KEYS.indexOf(value.selectedOptionKey);
  const pick = value.options[selected];
  const grants = context.record.rooms[roomIndex]!.traits.acquired.filter(
    (entry) => entry.name === pick?.traitKey,
  );
  const acquired = grants.length === 1 ? level(grants[0]!.rarity) : -1;
  // A hovered pick logs one step above its acquired rarity.
  const pickLogged = level(logged.get(pick?.traitKey ?? ''));
  if (acquired >= 0 && (pickLogged === acquired || pickLogged === acquired + 1))
    for (let clicks = Math.min(charges, acquired); clicks > 0; clicks -= 1) {
      const attempt = withClicks(current, selected, order[acquired - clicks]!, clicks);
      if (!holds(attempt, selected)) continue;
      current = attempt;
      charges -= clicks;
      clicked.add(selected);
      break;
    }
  for (const [row, option] of value.options.entries()) {
    if (row === selected) continue;
    for (
      let rolled = level(logged.get(option.traitKey)) - 1;
      charges > 0 && rolled >= 0;
      rolled -= 1
    ) {
      const attempt = withClicks(current, row, order[rolled]!, 1);
      if (!holds(attempt, row)) break;
      current = attempt;
      charges -= 1;
      clicked.add(row);
    }
  }
  return clicked.size === 0 ? undefined : { value: current, clicked };
}

/** A screen's rows corrected for Rarify clicks and hover, as `withRarifyAndHover` returns them. */
export interface RarifiedScreen {
  readonly value: AuthoredTraitOffer;
  /** The unpicked rows lowered for hover with no click to explain them. */
  readonly lowered: readonly number[];
  /** Another correction the engine accepts as well fits the record. */
  readonly ambiguous: boolean;
}

/** The subsets of `rows`, fewest rows first. */
function subsetsBySize<Row>(rows: readonly Row[]): readonly (readonly Row[])[][] {
  const tiers: Row[][][] = Array.from({ length: rows.length + 1 }, () => []);
  for (let mask = 0; mask < 1 << rows.length; mask += 1) {
    const subset = rows.filter((_row, bit) => (mask & (1 << bit)) !== 0);
    tiers[subset.length]!.push(subset);
  }
  return tiers;
}

/**
 * A final screen's rows with the room's spent Rarify charges and hover judged
 * together, since each needs the other's result. Hovering a row while a
 * rarify source with uses is held logs it one rarity step high, Rarify clicked
 * or not. Each candidate lowers a set of rows one step, fewest rows first, and
 * places the charges as clicks; it holds where the engine finds every row
 * legal, replays every click, and could rarify each lowered row no click
 * explains before any click. A candidate whose pick yields the rarity the room
 * acquired comes first. With none holding, the logged rows are returned.
 */
export function withRarifyAndHover(
  context: RunImportContext,
  trait: TraitOfferAddress,
  value: AuthoredTraitOffer,
  roomIndex: number,
  logged: ReadonlyMap<string, string | undefined>,
): RarifiedScreen {
  const unresolved = { value, lowered: [], ambiguous: false };
  if (value.kind !== 'traits') return unresolved;
  const order = context.catalog.traitRarityOrder as readonly TraitRarity[];
  const lower = (rarity: TraitRarity | undefined): TraitRarity | undefined =>
    rarity === undefined ? undefined : order[order.indexOf(rarity) - 1];
  const selected = OPTION_KEYS.indexOf(value.selectedOptionKey);
  const grants = context.record.rooms[roomIndex]!.traits.acquired.filter(
    (entry) => entry.name === value.options[selected]?.traitKey,
  );
  const acquired = grants.length === 1 ? grants[0]!.rarity : undefined;
  // Each row a hover may have raised, with the rarity one step below its logged one.
  const hoverable = value.options.flatMap((option, index) => {
    const rarity = lower(option.rarity);
    return rarity === undefined ? [] : [{ index, rarity }];
  });
  const judged = (
    lowering: readonly { readonly index: number; readonly rarity: TraitRarity }[],
  ) => {
    const rows = lowering.map((row) => row.index);
    const hovered: AuthoredTraitOfferTraits = {
      ...value,
      options: value.options.map((option, index) => {
        const rarity = lowering.find((row) => row.index === index)?.rarity;
        return rarity === undefined ? option : { ...option, rarity };
      }) as unknown as AuthoredTraitOfferTraits['options'],
    };
    const clicks = withRarifyClicks(context, trait, hovered, roomIndex, logged);
    // A click, not the hover, explains a clicked row.
    if (rows.some((row) => clicks?.clicked.has(row) === true)) return undefined;
    const candidate = clicks?.value ?? hovered;
    const evaluation = evaluated(context, trait, candidate);
    if (
      evaluation === undefined ||
      !evaluation.result.assessments.every((assessment) => assessment.legal) ||
      (clicks !== undefined && !clicksHold(evaluation))
    )
      return undefined;
    if (rows.length > 0) {
      const before = evaluated(context, trait, { ...candidate, rarificationActions: [] });
      const rarifiable = before?.result.callingCard?.rarifiableOptionKeys ?? [];
      if (!rows.every((row) => rarifiable.includes(OPTION_KEYS[row]!))) return undefined;
    }
    const picked =
      evaluation.result.callingCard?.effectiveRarities[selected] ??
      candidate.options[selected]?.rarity;
    return {
      value: candidate,
      lowered: rows.filter((row) => row !== selected),
      pickAcquired: acquired === undefined || picked === acquired,
    };
  };
  let fallback: RarifiedScreen | undefined;
  for (const tier of subsetsBySize(hoverable)) {
    const held = tier.flatMap((lowering) => judged(lowering) ?? []);
    const fitting = held.filter((candidate) => candidate.pickAcquired);
    if (fitting.length > 0)
      return {
        value: fitting[0]!.value,
        lowered: fitting[0]!.lowered,
        ambiguous: fitting.length > 1,
      };
    if (fallback === undefined && held.length > 0)
      fallback = {
        value: held[0]!.value,
        lowered: held[0]!.lowered,
        ambiguous: held.length > 1,
      };
  }
  return fallback ?? unresolved;
}

/**
 * Authors the room's charges still unplaced after the final screen as clicks
 * on its rerolled-away screens, newest first, each on the first row every
 * branch can rarify there, kept only where the plan stays valid.
 */
export function rarifyRerolledScreens(
  context: RunImportContext,
  trait: TraitOfferAddress,
  value: AuthoredTraitOffer,
  roomIndex: number,
): void {
  if (value.kind !== 'traits' || (value.rerolledScreens?.length ?? 0) === 0) return;
  let current: AuthoredTraitOfferTraits = value;
  const screens = value.rerolledScreens!;
  for (let screen = screens.length - 1; screen >= 0; screen -= 1)
    while (unplacedCharges(context, roomIndex, value.giverKey) > 0) {
      const shown = current.rerolledScreens?.[screen];
      const replay = evaluated(context, trait, current)?.result.callingCard;
      if (shown === null || shown === undefined || replay === undefined) break;
      const rarifiable = (key: TraitOptionKey) =>
        replay.rerolledScreens?.[screen]?.rarifiableOptionKeys.includes(key) === true;
      const key = OPTION_KEYS.find(rarifiable);
      if (key === undefined) break;
      const next: AuthoredTraitOfferTraits = {
        ...current,
        rerolledScreens: current.rerolledScreens!.map((entry, index) =>
          index === screen && entry !== null
            ? { ...entry, rarificationActions: [...(entry.rarificationActions ?? []), key] }
            : entry,
        ),
      };
      if (!context.applyValid({ kind: 'ReplaceTraitOffer', trait, value: next })) break;
      current = next;
      takeRarifyCharges(context, roomIndex, value.giverKey, 1);
    }
}
