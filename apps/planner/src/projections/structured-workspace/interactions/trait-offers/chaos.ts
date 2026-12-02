import type {
  WorkspaceChaosOfferDomain,
  WorkspaceChaosOfferInteraction,
  WorkspaceTraitOfferControl,
} from '@planner/projections/structured-workspace/contracts/traits';
import type { AuthoredChaosTraitOffer, TraitOptionKey } from '@run-planner/engine/authored-project';
import type { Catalog, TraitRarity } from '@run-planner/engine/catalog-schema';
import type { CandidateProjectionSession } from '@planner/projections/candidates/candidateProjection';
import { projectDirectTraitOutcomePicker } from '@planner/projections/contextual/directTraitOutcomeProjection';

function chaosDomainFromCandidate(
  candidate: import('@run-planner/engine/simulation').ChaosOfferDomain,
  catalog: Catalog,
  value: AuthoredChaosTraitOffer,
): WorkspaceChaosOfferDomain {
  const evaluatedPickerCandidates = (
    keys: readonly string[],
    availableKeys: readonly string[],
    selectedKey: string,
  ) =>
    keys.map((key) => ({
      value: key,
      support: availableKeys.includes(key) ? ('possible' as const) : ('impossible' as const),
      selected: key === selectedKey,
      ...(availableKeys.includes(key) ? {} : { reason: 'unavailable' as const }),
    }));
  return Object.freeze({
    curseOptions: Object.freeze(
      candidate.curseOptions.map((option, index) =>
        Object.freeze({
          optionKey: option.optionKey,
          cursePicker: projectDirectTraitOutcomePicker(
            evaluatedPickerCandidates(
              option.curseKeys,
              option.availableCurseKeys,
              value.curseOptions[index]!.curseKey,
            ),
            (key) => catalog.chaos.curses.byKey[key]?.label ?? key,
            (key) => key,
          ),
          requirements: option.requirements,
        }),
      ),
    ) as WorkspaceChaosOfferDomain['curseOptions'],
    ...(candidate.selectedCurseKey === undefined
      ? {}
      : { selectedCurseKey: candidate.selectedCurseKey }),
    selectedCurseOperands: candidate.selectedCurseOperands,
    blessingPicker: projectDirectTraitOutcomePicker(
      evaluatedPickerCandidates(
        candidate.blessingKeys,
        candidate.availableBlessingKeys,
        value.blessingKey,
      ),
      (key) => catalog.chaos.blessings.byKey[key]?.label ?? key,
      (key) => key,
    ),
    rarities: candidate.rarities as readonly Exclude<TraitRarity, 'Duo'>[],
    blessingOperands: candidate.blessingOperands,
  });
}

/** Binds the complete Chaos offer envelope for one Chaos trait control. */
export function bindChaosOfferInteraction(input: {
  readonly catalog: Catalog;
  readonly candidates: CandidateProjectionSession;
  readonly control: WorkspaceTraitOfferControl;
  /** The offer's seed for a draw of its start. */
  readonly seed: (draw: number) => string;
}): WorkspaceChaosOfferInteraction | undefined {
  const { catalog, candidates, control, seed } = input;
  if (control.giver.providerKind !== 'chaos') return undefined;
  const chaosDomainFor = (value: AuthoredChaosTraitOffer) => {
    const candidate = candidates.chaosOfferDomain(control.address, value);
    return candidate === undefined
      ? undefined
      : chaosDomainFromCandidate(candidate, catalog, value);
  };
  return Object.freeze({
    blessingLabel: (blessingKey: string) =>
      catalog.chaos.blessings.byKey[blessingKey]?.label ?? blessingKey,
    blessingInfusion: (blessingKey: string) =>
      catalog.traits.byKey[blessingKey]?.unityTrait === true,
    curseLabel: (curseKey: string) => catalog.chaos.curses.byKey[curseKey]?.label ?? curseKey,
    domainFor: chaosDomainFor,
    startingPick: (draw: number, optionKey: TraitOptionKey) =>
      candidates.chaosStartingOutcome(control.address, optionKey, seed(draw)),
  });
}
