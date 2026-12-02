import type { Catalog } from '../../../catalog-schema';
import type {
  AuthoredRerolledChaosScreen,
  AuthoredRerolledTraitScreen,
  AuthoredTraitOffer,
  AuthoredTraitOfferTraits,
  AuthoredTraitOption,
} from '../../../authored-project/traits/state';
import {
  optionIndex,
  TRAIT_OPTION_KEYS,
  traitOfferSupportsShortScreen,
  traitScreenFallsBackToGold,
} from '../../../authored-project/traits/state';
import { createDefaultAuthoredHexTree } from '../../../authored-project/traits/hex-tree';
import { targetedAcquisitionTargetKeys } from '../level-effects';
import { assessTraitOffer, traitCandidates, traitOfferGenerationInput } from './assessment';
import {
  guessRerolledScreens,
  initialOfferStartingOptions,
  stagedTraitGeneration,
} from './initial-composition';
import {
  firstSupportedChooser,
  seededStageChooser,
  uniform,
  type StageChooser,
} from './stage-chooser';
import { hasActiveChaosSemanticTag, isChaosGodScreenGiver } from '../offers';
import { chaosStartingOutcome } from './chaos-start';
import {
  assessTraitOfferComposition,
  type ResolvedTraitOfferSource,
  type TraitCandidateAssessment,
} from '../offer-domain';
import type { SimulationState } from '../../state/model';
import type { TraitHistoryState } from '../history/model';

function ordinaryStartingOutcome(
  catalog: Catalog,
  giverKey: string,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
  choose: StageChooser,
): AuthoredTraitOffer | undefined {
  const history = state.traitHistory;
  const options = initialOfferStartingOptions(
    traitOfferGenerationInput(catalog, giverKey, state, source),
    choose,
  );
  if (options === undefined) return undefined;
  if (options.length === 0) return Object.freeze({ kind: 'fallbackGold' as const, giverKey });
  const selectedIndex = options.findIndex((option) => {
    const trait = catalog.traits.byKey[option.traitKey];
    return !(
      (trait?.targetedAcquisition !== undefined &&
        targetedAcquisitionTargetKeys(catalog, option.traitKey, history).length > 0) ||
      trait?.selectedDisposition.kind === 'circe'
    );
  });
  return Object.freeze({
    kind: 'traits' as const,
    giverKey,
    options: Object.freeze(
      options.map((option) => candidateToOption(option)),
    ) as AuthoredTraitOfferTraits['options'],
    selectedOptionKey: TRAIT_OPTION_KEYS[Math.max(0, selectedIndex)]!,
    rarificationActions: Object.freeze([]),
  });
}

function fixedTraitOfferStartingDraft(
  catalog: Catalog,
  giverKey: string,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
  choose: StageChooser,
): AuthoredTraitOfferTraits | undefined {
  const history = state.traitHistory;
  const giver = catalog.traitGivers.byKey[giverKey];
  if (giver === undefined) return undefined;
  const allCandidates = traitCandidates(catalog, giverKey, state, source).filter(
    (candidate) => candidate.available,
  );
  const variants = automaticDraftCandidates(allCandidates);
  const selfContained = selfContainedDraftCandidates(catalog, variants, history);
  const chosen = fixedStartingCandidates(variants, selfContained, choose);
  if (chosen.length !== 3) return undefined;
  const draft = traitDraft(giverKey, chosen);
  const completeDraft =
    giver.providerKind === 'spell'
      ? Object.freeze({
          ...draft,
          hexTree: createDefaultAuthoredHexTree(catalog, draft.options[0]!.traitKey),
        })
      : draft;
  // Candidate domains establish leaf legality. Keep the authoritative complete
  // offer checks at this boundary, once, rather than evaluating every variant.
  const accepted =
    assessTraitOfferComposition(catalog, completeDraft).legal &&
    assessTraitOffer(catalog, completeDraft, state, source).every((assessment) => assessment.legal);
  if (accepted) return completeDraft;
  return undefined;
}

/**
 * The initial outcome of a reached offer: a valid one, including the native
 * empty terminal Gold branch, when it exists; otherwise its repairable draft.
 * Unseeded, the valid start is the first supported terminal; with a seed it
 * is a draw at the game's generation odds, or that first terminal when the
 * draw is not supported. Chaos starts with its first option selected.
 */
export function traitOfferStartingOutcome(
  catalog: Catalog,
  giverKey: string,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
  seed?: string,
): AuthoredTraitOffer | undefined {
  const giver = catalog.traitGivers.byKey[giverKey];
  if (giver === undefined) return undefined;
  // A Chaos outcome starts from its own envelope, not trait rows.
  if (giver.providerKind === 'chaos')
    return chaosStartingOutcome(catalog, state, source, 'option1', seed);
  const ordinary = giver.providerKind === 'olympian' || giver.providerKind === 'hermes';
  const start = (choose: StageChooser) =>
    ordinary
      ? ordinaryStartingOutcome(catalog, giverKey, state, source, choose)
      : fixedTraitOfferStartingDraft(catalog, giverKey, state, source, choose);
  if (seed !== undefined) {
    const drawn = start(seededStageChooser(seed));
    // The fixed start already checks its complete offer.
    if (drawn !== undefined && (!ordinary || ordinaryStartSupported(catalog, drawn, state, source)))
      return drawn;
  }
  const valid = start(firstSupportedChooser);
  return valid ?? repairableStartingDraft(catalog, giverKey, state, source);
}

/** Whether a drawn ordinary start holds only legal rows in a legal composition. */
function ordinaryStartSupported(
  catalog: Catalog,
  offer: AuthoredTraitOffer,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
): boolean {
  return (
    assessTraitOfferComposition(catalog, offer).legal &&
    assessTraitOffer(catalog, offer, state, source).every((assessment) => assessment.legal)
  );
}

/**
 * Without a valid start, a repairable draft. A giver whose screen may run short
 * keeps its available rows (up to three, an actionable row first) or the empty
 * Gold outcome. Any other giver shows Gold when nothing is available and its
 * screen falls back to it, and otherwise three rows: its available rows, then
 * unavailable declared ones to repair; with fewer than three declared rows it
 * has no representable offer.
 */
function repairableStartingDraft(
  catalog: Catalog,
  giverKey: string,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
): AuthoredTraitOffer | undefined {
  const giver = catalog.traitGivers.byKey[giverKey];
  if (giver === undefined) return undefined;
  const candidates = traitCandidates(catalog, giverKey, state, source);
  const declared = automaticDraftCandidates(candidates);
  const available = automaticDraftCandidates(candidates.filter((candidate) => candidate.available));
  const first =
    selfContainedDraftCandidates(catalog, available, state.traitHistory)[0] ??
    available[0] ??
    declared[0];
  if (traitOfferSupportsShortScreen(giver)) {
    if (first === undefined || available.length === 0)
      return Object.freeze({ kind: 'fallbackGold' as const, giverKey });
    return traitDraft(giverKey, [
      first,
      ...available.filter((candidate) => candidate.traitKey !== first.traitKey).slice(0, 2),
    ]);
  }
  if (traitScreenFallsBackToGold(giver) && !candidates.some((candidate) => candidate.available))
    return Object.freeze({ kind: 'fallbackGold' as const, giverKey });
  if (first === undefined) return undefined;
  const rows = [
    first,
    ...available.filter((candidate) => candidate.traitKey !== first.traitKey),
    ...declared.filter(
      (candidate) =>
        candidate.traitKey !== first.traitKey &&
        !available.some((entry) => entry.traitKey === candidate.traitKey),
    ),
  ].slice(0, 3);
  if (rows.length !== 3) return undefined;
  const draft = traitDraft(giverKey, rows);
  return giver.providerKind === 'spell'
    ? Object.freeze({
        ...draft,
        hexTree: createDefaultAuthoredHexTree(catalog, draft.options[0]!.traitKey),
      })
    : draft;
}

/** Returns one exact supported draft with the next materialized option appended. */
function appendTraitOfferOption(
  catalog: Catalog,
  draft: AuthoredTraitOfferTraits,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
): AuthoredTraitOfferTraits | undefined {
  if (draft.options.length >= 3) return undefined;
  const giver = catalog.traitGivers.byKey[draft.giverKey];
  if (giver === undefined) return undefined;
  const offered = new Set(draft.options.map((option) => option.traitKey));
  const candidate = automaticDraftCandidates(
    traitCandidates(catalog, draft.giverKey, state, source).filter(
      (entry) => entry.available && !offered.has(entry.traitKey),
    ),
  )[0];
  return candidate === undefined
    ? undefined
    : Object.freeze({
        ...draft,
        options: Object.freeze([
          ...draft.options,
          candidateToOption(candidate),
        ]) as AuthoredTraitOfferTraits['options'],
      });
}

/** Structural ordinary-offer append.  It intentionally permits repairable,
 * composition-invalid drafts and is the sole Gold-to-traits transition. */
export function appendTraitOfferDraft(
  catalog: Catalog,
  value: AuthoredTraitOffer,
  state: SimulationState,
  source: ResolvedTraitOfferSource,
): AuthoredTraitOfferTraits | undefined {
  const giver = catalog.traitGivers.byKey[value.giverKey];
  if (giver?.providerKind !== 'olympian' && giver?.providerKind !== 'hermes') return undefined;
  if (value.kind === 'traits') return appendTraitOfferOption(catalog, value, state, source);
  const candidate = automaticDraftCandidates(
    traitCandidates(catalog, value.giverKey, state, source).filter((entry) => entry.available),
  )[0];
  if (candidate === undefined) return undefined;
  const draft = traitDraft(value.giverKey, [candidate]);
  // Earlier rerolled screens belong to the offer, not to its final screen's shape.
  return value.kind !== 'fallbackGold' || value.rerolledScreens === undefined
    ? draft
    : Object.freeze({ ...draft, rerolledScreens: value.rerolledScreens });
}

/** Structural ordinary-offer removal.  Removing the final row is Gold. */
export function removeTraitOfferDraft(
  catalog: Catalog,
  value: AuthoredTraitOfferTraits,
): AuthoredTraitOffer | undefined {
  const giver = catalog.traitGivers.byKey[value.giverKey];
  if (giver?.providerKind !== 'olympian' && giver?.providerKind !== 'hermes') return undefined;
  if (value.options.length <= 1)
    return Object.freeze({
      kind: 'fallbackGold' as const,
      giverKey: value.giverKey,
      ...(value.rerolledScreens === undefined ? {} : { rerolledScreens: value.rerolledScreens }),
    });
  const options = Object.freeze(value.options.slice(0, -1)) as AuthoredTraitOfferTraits['options'];
  const selectedOptionKey =
    TRAIT_OPTION_KEYS[Math.min(optionIndex(value.selectedOptionKey), options.length - 1)]!;
  const residual = value.concaveStoneResult;
  const clearsResidual =
    residual?.kind === 'proc' &&
    (optionIndex(residual.optionKey) >= options.length || residual.optionKey === selectedOptionKey);
  const { concaveStoneResult: _concaveStoneResult, ...withoutResidual } = value;
  void _concaveStoneResult;
  return Object.freeze({
    ...(clearsResidual ? withoutResidual : value),
    options,
    selectedOptionKey,
  });
}

function traitDraft(
  giverKey: string,
  candidates: readonly TraitCandidateAssessment[],
): AuthoredTraitOfferTraits {
  return Object.freeze({
    kind: 'traits',
    giverKey,
    options: Object.freeze(
      candidates.map(candidateToOption),
    ) as AuthoredTraitOfferTraits['options'],
    selectedOptionKey: 'option1',
    rarificationActions: Object.freeze([]),
  });
}

/** The selected first row is self-contained; the chooser draws which rows show. */
function fixedStartingCandidates(
  variants: readonly TraitCandidateAssessment[],
  selfContained: readonly TraitCandidateAssessment[],
  choose: StageChooser,
): readonly TraitCandidateAssessment[] {
  const selected = choose(selfContained, uniform)[0];
  if (selected === undefined) return [];
  return [
    selected,
    ...choose(
      variants.filter((candidate) => candidate.traitKey !== selected.traitKey),
      uniform,
    ).slice(0, 2),
  ];
}

function candidateToOption(
  candidate: Pick<TraitCandidateAssessment, 'traitKey' | 'rarity'>,
): AuthoredTraitOption {
  return Object.freeze({
    traitKey: candidate.traitKey,
    ...(candidate.rarity === undefined ? {} : { rarity: candidate.rarity }),
  });
}

/** De-duplicates rarity variants to one deterministic row per trait key. */
function automaticDraftCandidates(
  candidates: readonly TraitCandidateAssessment[],
): readonly TraitCandidateAssessment[] {
  const seen = new Set<string>();
  return Object.freeze(
    candidates.filter((candidate) => {
      if (seen.has(candidate.traitKey)) return false;
      seen.add(candidate.traitKey);
      return true;
    }),
  );
}

/** Only the selected first row must be independently actionable. */
function selfContainedDraftCandidates(
  catalog: Catalog,
  candidates: readonly TraitCandidateAssessment[],
  history: TraitHistoryState,
): readonly TraitCandidateAssessment[] {
  return Object.freeze(
    candidates.filter((candidate) => {
      const trait = catalog.traits.byKey[candidate.traitKey];
      return !(
        (trait?.targetedAcquisition !== undefined &&
          targetedAcquisitionTargetKeys(catalog, candidate.traitKey, history).length > 0) ||
        trait?.selectedDisposition.kind === 'circe'
      );
    }),
  );
}

/**
 * A guessed chain of `count` screens shown and rerolled away before these
 * final rows: for staged givers the first legal chain the generation search
 * finds; Chaos screens are independent, so each repeats the final curses;
 * other givers repeat the final rows. Rejected blocks the first row of a full
 * screen. Undefined when no chain is found.
 */
export function rerolledTraitScreensGuess(
  catalog: Catalog,
  value: AuthoredTraitOffer,
  count: number,
  /** Where the screens are built. */
  state: SimulationState,
  /** Where the screens open, for Rejected. */
  openState: SimulationState,
  source: ResolvedTraitOfferSource,
): readonly AuthoredRerolledTraitScreen[] | readonly AuthoredRerolledChaosScreen[] | undefined {
  if (count < 1) return undefined;
  if (value.kind === 'chaos')
    return Object.freeze(
      Array.from({ length: count }, () => Object.freeze({ curseOptions: value.curseOptions })),
    );
  const giver = catalog.traitGivers.byKey[value.giverKey];
  if (giver === undefined) return undefined;
  const npc = giver.providerKind === 'npc';
  const finalOptions = value.kind === 'traits' ? value.options : [];
  const finalRarity = new Map(finalOptions.map((option) => [option.traitKey, option.rarity]));
  // NPC generation decides only which traits show; each row takes a rarity its giver offers.
  const npcRarity = (traitKey: string) => {
    if (finalRarity.has(traitKey)) return finalRarity.get(traitKey);
    if (giver.rarityPolicy.kind === 'fixed') return giver.rarityPolicy.rarity;
    const domain = catalog.traits.byKey[traitKey]?.rarityDomain;
    return domain?.kind !== 'ranked'
      ? undefined
      : domain.freshOfferRarities.includes('Common')
        ? 'Common'
        : domain.freshOfferRarities[0];
  };
  const rows = stagedTraitGeneration(catalog, { ...value, rerolledScreens: [null] })
    ? guessRerolledScreens(
        traitOfferGenerationInput(catalog, value.giverKey, state, source),
        finalOptions,
        count,
      )?.map((screen) =>
        npc
          ? screen.options.map((option) => {
              const rarity = npcRarity(option.traitKey);
              return rarity === undefined
                ? { traitKey: option.traitKey }
                : { traitKey: option.traitKey, rarity };
            })
          : screen.options,
      )
    : Array.from({ length: count }, () => finalOptions);
  if (rows === undefined) return undefined;
  const rejected =
    isChaosGodScreenGiver(catalog, value.giverKey) &&
    hasActiveChaosSemanticTag(openState.traitHistory, 'Rejected');
  return Object.freeze(
    rows.map((options) =>
      Object.freeze({
        options: Object.freeze(
          options.map((option) =>
            Object.freeze(
              option.rarity === undefined ||
                catalog.traits.byKey[option.traitKey]?.rarityDomain.kind === 'none'
                ? { traitKey: option.traitKey }
                : { traitKey: option.traitKey, rarity: option.rarity },
            ),
          ),
        ),
        ...(rejected && options.length === 3 ? { rejectedOptionKey: 'option1' as const } : {}),
      }),
    ),
  );
}
