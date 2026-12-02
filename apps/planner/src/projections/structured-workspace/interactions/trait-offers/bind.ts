import type {
  WorkspaceRejectedBlockRule,
  WorkspaceTraitOfferControl,
  WorkspaceTraitOfferFeedback,
  WorkspaceTraitOfferInlineOption,
  WorkspaceTraitOfferInteraction,
  WorkspaceTimelineChip,
} from '@planner/projections/structured-workspace/contracts/traits';
import {
  TRAIT_OPTION_KEYS,
  optionIndex,
  semanticAddressKey,
  type AuthoredTraitOffer,
  type AuthoredTraitOfferTraits,
  type TraitOfferAddress,
  type TraitOptionKey,
} from '@run-planner/engine/authored-project';
import type { Catalog, TraitRarity } from '@run-planner/engine/catalog-schema';
import type { CandidateProjectionSession } from '@planner/projections/candidates/candidateProjection';

import { traitOfferCommandFor } from '../reward-child-command-binding';
import { StructuredWorkspaceProjectionContractError } from '@planner/projections/structured-workspace/contract';
import { bindChaosOfferInteraction } from './chaos';
import { projectMaxHealthRoll } from './max-health-roll';
import { projectTraitOfferNotes } from './offer-notes';
import { bindTraitOfferOptionDomain } from './option-domain';
import { traitOfferLauncherPresentation } from '../launcher-presentation';

/**
 * The authored screen's rows as chips. A Chaos screen shows its three curses,
 * the picked one leading to the blessing it matures into.
 */
function inlineOptionsFor(
  catalog: Catalog,
  control: WorkspaceTraitOfferControl,
): {
  readonly inlineOptions?: readonly WorkspaceTraitOfferInlineOption[];
  readonly inlineOutcome?: WorkspaceTimelineChip;
} {
  const offer = control.offer;
  if (offer?.kind === 'chaos') {
    return {
      inlineOptions: Object.freeze(
        offer.curseOptions.map((option, index) => {
          const optionKey = TRAIT_OPTION_KEYS[index]!;
          return Object.freeze({
            key: optionKey,
            optionKey,
            label: catalog.chaos.curses.byKey[option.curseKey]?.label ?? option.curseKey,
            icon: option.curseKey,
            state:
              offer.selectedOptionKey === optionKey ? ('picked' as const) : ('offered' as const),
            // Switching curses re-authors the whole Chaos screen.
            pickable: false,
          });
        }),
      ),
      inlineOutcome: Object.freeze({
        key: offer.blessingKey,
        label: catalog.chaos.blessings.byKey[offer.blessingKey]?.label ?? offer.blessingKey,
        icon: offer.blessingKey,
        rarity: offer.rarity,
        state: 'picked' as const,
      }),
    };
  }
  if (offer?.kind !== 'traits') return {};
  return {
    inlineOptions: Object.freeze(
      offer.options.map((option, index) => {
        const optionKey = TRAIT_OPTION_KEYS[index]!;
        const selected = offer.selectedOptionKey === optionKey;
        const rejected = offer.rejectedOptionKey === optionKey;
        return Object.freeze({
          key: optionKey,
          optionKey,
          label: catalog.traits.byKey[option.traitKey]?.label ?? option.traitKey,
          icon: option.traitKey,
          ...(option.rarity === undefined ? {} : { rarity: option.rarity }),
          state: selected
            ? ('picked' as const)
            : rejected
              ? ('rejected' as const)
              : ('offered' as const),
          pickable: !selected && !rejected,
        });
      }),
    ),
  };
}

/** A Gorgon screen persists its whole decision; any other screen changes its selection alone. */
function pickIntentFor(owner: TraitOfferAddress, offer: AuthoredTraitOfferTraits) {
  return (selectedOptionKey: TraitOptionKey) =>
    Object.freeze({
      command:
        owner.owner.kind === 'gorgonPhase'
          ? Object.freeze({
              kind: 'ReplaceGorgonAthenaOffer' as const,
              trait: owner,
              value: Object.freeze({
                traitKeys: Object.freeze(
                  offer.options.map((option) => option.traitKey),
                ) as readonly [string, string, string],
                selectedOptionKey,
              }),
            })
          : Object.freeze({
              kind: 'ReplaceTraitSelection' as const,
              selectedOptionKey,
              trait: owner,
            }),
    });
}

/** Binds the trait-offer aggregate; focused domain and typed child families stay separate. */
export function bindTraitOfferInteractions(input: {
  readonly catalog: Catalog;
  readonly candidates: CandidateProjectionSession;
  readonly showPersephoneBonus: boolean;
  readonly traitControls: ReadonlyMap<string, WorkspaceTraitOfferControl>;
  readonly traitDomain: import('@planner/projections/structured-workspace/contract').StructuredWorkspaceContextualServices['traitDomain'];
}): ReadonlyMap<string, WorkspaceTraitOfferInteraction> {
  const { catalog, candidates, traitControls, traitDomain } = input;
  const traitOffers = new Map<string, WorkspaceTraitOfferInteraction>();
  for (const [key, control] of traitControls) {
    const traitChoices = Object.freeze(
      control.giver.traitKeys.map((traitKey) => {
        const trait = catalog.traits.byKey[traitKey];
        if (trait === undefined) {
          throw new StructuredWorkspaceProjectionContractError(
            `${key} references unknown trait ${traitKey}`,
          );
        }
        return Object.freeze({ label: trait.label, value: trait.key });
      }),
    );
    // Each offer draws its own screen; a later draw seeds on top of the offer's own key.
    const ownSeed = semanticAddressKey(control.address);
    const startingOutcome = (draw = 0) =>
      candidates.traitOfferStartingOutcome(
        control.address,
        control.giver.key,
        draw === 0 ? ownSeed : `${ownSeed}#${draw}`,
      );
    const chaosInteraction = bindChaosOfferInteraction({ catalog, candidates, control });
    const load = (value = control.offer ?? startingOutcome()) =>
      value === undefined ? Object.freeze([]) : candidates.traitOffer(control.address, value);
    const rejectedBlockDomain = (rule: WorkspaceRejectedBlockRule) =>
      Object.freeze({
        required: rule.rejectedBlockRequired,
        canClear: !rule.rejectedBlockRequired,
        needsRepair: rule.rejectedBlockNeedsRepair,
        optionKeys: rule.rejectedBlockableOptionKeys,
      });
    const optionDomain = bindTraitOfferOptionDomain({ catalog, candidates, control, traitDomain });
    traitOffers.set(
      key,
      Object.freeze({
        acquisitionRoleLabel: control.acquisitionRoleLabel,
        ...(control.screenRerolls === undefined ? {} : { screenRerolls: control.screenRerolls }),
        launcher: traitOfferLauncherPresentation(catalog, control.giver, control.offer),
        ...inlineOptionsFor(catalog, control),
        choices: control.giver.providerKind === 'chaos' ? Object.freeze([]) : traitChoices,
        ...(chaosInteraction === undefined ? {} : { chaos: chaosInteraction }),
        giver: control.giver,
        intentFor: (value: AuthoredTraitOffer) =>
          Object.freeze({ command: traitOfferCommandFor(control.address, value) }),
        key,
        feedbackFor: (value: AuthoredTraitOffer) => {
          const feedback: WorkspaceTraitOfferFeedback[] = [];
          if (value.kind === 'traits') {
            const evaluated = candidates.ransomAssessment(control.address, value);
            if (evaluated.kind === 'ransomAssessment') {
              const assessment = evaluated.result.assessment;
              feedback.push(
                Object.freeze({
                  kind: 'ransom' as const,
                  assessment: Object.freeze({
                    buffedTraitKeys: assessment.buffedTraitKeys,
                    levelBonus: assessment.levelBonus,
                    removedCount: assessment.removedCount,
                    removedTraitKeys: assessment.removedTraitKeys,
                  }),
                }),
              );
            }
          }
          return Object.freeze(feedback);
        },
        load,
        owner: control.address,
        showPersephoneBonus: input.showPersephoneBonus,
        maxHealthRoll: (
          value: AuthoredTraitOfferTraits,
          optionKey: TraitOptionKey,
          acquiredRarity: TraitRarity | undefined,
        ) => {
          const option = value.options[optionIndex(optionKey)];
          return option === undefined
            ? undefined
            : projectMaxHealthRoll(catalog, option, acquiredRarity ?? option.rarity);
        },
        rarityEditable: control.rarityEditable !== false,
        rarityEditableFor: (traitKey: string) => {
          const declaration = catalog.traits.byKey[traitKey];
          return (
            declaration?.rarityDomain.kind === 'ranked' &&
            declaration.rarityDomain.equippedRarities.length > 1
          );
        },
        infusionFor: (traitKey: string) => catalog.traits.byKey[traitKey]?.unityTrait === true,
        ...(control.offer !== null &&
        (control.address.owner.kind === 'encounterPhase' ||
          control.address.owner.kind === 'gorgonPhase')
          ? {
              resetIntent: Object.freeze({
                command: Object.freeze({
                  kind: 'ResetEncounterTraitOffer' as const,
                  trait: control.address,
                }),
              }),
            }
          : {}),
        optionDomain,
        rejectedBlockDomain,
        traitLabel: (traitKey: string) => catalog.traits.byKey[traitKey]?.label ?? traitKey,
        offerNotes: (value: AuthoredTraitOffer) => projectTraitOfferNotes(catalog, value),
        selectedIntent: (selectedOptionKey: AuthoredTraitOfferTraits['selectedOptionKey']) =>
          Object.freeze({
            command: Object.freeze({
              kind: 'ReplaceTraitSelection' as const,
              selectedOptionKey,
              trait: control.address,
            }),
          }),
        ...(control.offer?.kind !== 'traits'
          ? {}
          : {
              pickIntent: pickIntentFor(control.address, control.offer),
            }),
        value: control.offer,
        // A reached offer with no authored value also needs a representable start;
        // a seeded draw exists exactly when the unseeded start does.
        contextReached:
          control.contextReached &&
          (control.offer !== null ||
            (chaosInteraction?.startingDraft() ??
              candidates.traitOfferStartingOutcome(control.address, control.giver.key)) !==
              undefined),
        traitOfferStartingOutcome: (draw?: number) => startingOutcome(draw),
        appendTraitOfferDraft: (value: AuthoredTraitOffer) =>
          candidates.appendTraitOfferDraft(control.address, value),
        removeTraitOfferDraft: (value: AuthoredTraitOfferTraits) =>
          candidates.removeTraitOfferDraft(control.address, value),
      }),
    );
  }

  return traitOffers;
}
