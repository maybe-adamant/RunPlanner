import {
  semanticAddressKey,
  type AuthoredTraitOfferTraits,
} from '@run-planner/engine/authored-project';
import type { TraitRarity } from '@run-planner/engine/catalog-schema';
import { useMemo, type ReactNode } from 'react';

import type { TraitOptionDomainProjection } from '@planner/projections/rewards/traitDomainProjection';
import type { TraitOfferOptionFeedback } from '@planner/projections/rewards/traitProjection';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import type { WorkspaceTraitOfferInteraction } from '@planner/projections/structured-workspace';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { useWorkspaceInteractionController } from '@planner/ui/controls/useWorkspaceInteraction';
import { spellOfferSlotPresentation } from './spellOfferPresentation';
import { TraitOfferOption, type TraitOfferRarifySource } from './TraitOfferOption';
import { replaceTraitOfferOption } from './traitOfferOptions';

const emptyTraitPicker: ContextualPickerModel<string> = Object.freeze({
  sections: Object.freeze([]),
});

export function TraitOfferOrdinaryOption({
  index,
  interaction,
  optionKey,
  rejected,
  effectiveRarity,
  effectiveLevel,
  persephoneLevelRolls,
  jeweledPomLevels,
  replacedTraitKey,
  spellOffer = false,
  rarifySupported,
  rarifySource,
  pickless = false,
  noneSelected = false,
  onPick,
  readOnly = false,
  headerAction,
  value,
  domainValue = value,
  onUpdate,
}: {
  readonly index: number;
  readonly interaction: WorkspaceTraitOfferInteraction;
  readonly optionKey: AuthoredTraitOfferTraits['selectedOptionKey'];
  /** Rejected keeps this generated row visible but unavailable. */
  readonly rejected: boolean;
  readonly effectiveRarity?: TraitRarity;
  readonly effectiveLevel?: number;
  readonly persephoneLevelRolls?: TraitOfferOptionFeedback['persephoneLevelRolls'];
  readonly jeweledPomLevels?: number;
  /** The trait this row replaces, whose level it carries. */
  readonly replacedTraitKey?: string;
  readonly spellOffer?: boolean;
  readonly rarifySupported: boolean;
  readonly rarifySource?: TraitOfferRarifySource;
  /** A screen rerolled away: its rows and Rarify clicks, with no pick or Persephone roll. */
  readonly pickless?: boolean;
  /** No row is picked yet, whatever the draft's selection holds. */
  readonly noneSelected?: boolean;
  /** Takes the draft this row's pick makes; edits other than the pick go to `onUpdate`. */
  readonly onPick?: (value: AuthoredTraitOfferTraits) => void;
  /** Shows the row's values without editing them. */
  readonly readOnly?: boolean;
  /** A control at the right end of the option's header line, such as Reject. */
  readonly headerAction?: ReactNode;
  readonly value: AuthoredTraitOfferTraits;
  /** The draft whose candidate query lists this row's choices; an earlier screen uses the final one. */
  readonly domainValue?: AuthoredTraitOfferTraits;
  readonly onUpdate: (value: AuthoredTraitOfferTraits) => void;
}) {
  const option = value.options[index];
  if (option === undefined) throw new Error(`Trait offer is missing ${optionKey}`);
  const loadable = useMemo(
    () => interaction.optionDomain(domainValue, optionKey),
    [interaction, optionKey, domainValue],
  );
  const controller = useWorkspaceInteractionController<TraitOptionDomainProjection>();
  const loaded = controller.observe(loadable);
  const domain = loaded.result;
  const traitPicker = domain?.traitPicker ?? emptyTraitPicker;
  const rarityPicker = domain?.rarityPickerFor(option.traitKey);
  const hasEditableRarity =
    interaction.rarityEditable &&
    interaction.giver.rarityPolicy.kind === 'selectable' &&
    interaction.rarityEditableFor(option.traitKey);
  const idPrefix = `${semanticAddressKey(interaction.owner)}-${optionKey}`;
  // Rarify is the Calling Card's offer-menu action; only its declared menus take it.
  const rarifiable = !spellOffer && interaction.giver.callingCardMenu;
  const spellSlot = spellOffer ? spellOfferSlotPresentation(interaction.giver, index) : undefined;
  const withSelectedHexDefault = (
    nextValue: AuthoredTraitOfferTraits,
  ): AuthoredTraitOfferTraits => {
    if (pickless || !spellOffer || nextValue.selectedOptionKey !== optionKey) return nextValue;
    const { hexTree: _hexTree, ...withoutTree } = nextValue;
    void _hexTree;
    const selectedDomain = interaction
      .optionDomain(withoutTree, optionKey)
      .children.find(
        (child): child is Extract<typeof child, { readonly child: { readonly kind: 'hexTree' } }> =>
          child.child.kind === 'hexTree',
      );
    return selectedDomain === undefined
      ? Object.freeze(withoutTree)
      : Object.freeze({ ...withoutTree, hexTree: selectedDomain.defaultFor(withoutTree) });
  };
  const selectTrait = (traitKey: string): void => {
    const preferred = domain?.preferredOptionFor(traitKey);
    if (preferred === undefined) return;
    const nextOption =
      preferred.traitKey === option.traitKey
        ? Object.freeze({ ...option, ...preferred })
        : Object.freeze({
            ...preferred,
            ...(option.persephoneLevelBonus === undefined
              ? {}
              : { persephoneLevelBonus: option.persephoneLevelBonus }),
          });
    const nextValue = replaceTraitOfferOption(value, index, nextOption);
    onUpdate(withSelectedHexDefault(nextValue));
  };
  const selectRarity = (rarity: TraitRarity): void => {
    onUpdate(replaceTraitOfferOption(value, index, { ...option, rarity }));
  };
  const selectPersephoneBonus = (bonus: number): void => {
    if (bonus === 0) {
      const { persephoneLevelBonus, ...withoutBonus } = option;
      void persephoneLevelBonus;
      onUpdate(replaceTraitOfferOption(value, index, withoutBonus));
      return;
    }
    const nextOption = { ...option, persephoneLevelBonus: bonus };
    onUpdate(replaceTraitOfferOption(value, index, nextOption));
  };
  return (
    <TraitOfferOption
      controlId={idPrefix}
      infusion={interaction.infusionFor(option.traitKey)}
      {...(effectiveLevel === undefined ? {} : { effectiveLevel })}
      {...(effectiveRarity === undefined ? {} : { effectiveRarity })}
      {...(!hasEditableRarity && option.rarity !== undefined ? { fixedRarity: option.rarity } : {})}
      {...(!hasEditableRarity && option.rarity !== undefined
        ? { fixedRarityAriaLabel: `${optionKey} fixed rarity` }
        : {})}
      legend={optionKey.replace('option', spellOffer ? 'Spell ' : 'Option ')}
      loading={loaded.pending}
      {...(!rarifiable || (pickless && readOnly)
        ? {}
        : {
            onRarify: () =>
              onUpdate(
                Object.freeze({
                  ...value,
                  rarificationActions: Object.freeze([
                    ...(value.rarificationActions ?? []),
                    optionKey,
                  ]),
                }),
              ),
            ...(!(value.rarificationActions ?? []).includes(optionKey)
              ? {}
              : {
                  onUnrarify: () => {
                    const actions = value.rarificationActions ?? [];
                    const last = actions.lastIndexOf(optionKey);
                    onUpdate(
                      Object.freeze({
                        ...value,
                        rarificationActions: Object.freeze(
                          actions.filter((_, index) => index !== last),
                        ),
                      }),
                    );
                  },
                }),
          })}
      {...(!hasEditableRarity
        ? {}
        : {
            onSelectRarity: selectRarity,
            ...(rarityPicker === undefined ? {} : { rarityPicker }),
            ...(option.rarity === undefined ? {} : { rarityValue: option.rarity }),
          })}
      onPersephoneLevelBonusChange={selectPersephoneBonus}
      onRarityOpenChange={(open) => {
        if (open) controller.activate(loadable);
      }}
      onSelectTrait={selectTrait}
      onSelectedChange={() =>
        (onPick ?? onUpdate)(
          withSelectedHexDefault(Object.freeze({ ...value, selectedOptionKey: optionKey })),
        )
      }
      onTraitOpenChange={(open) => {
        if (open) controller.activate(loadable);
      }}
      persephoneAriaLabel={`${optionKey} Persephone roll`}
      pickable={!pickless}
      readOnly={readOnly}
      rarifiable={rarifiable && rarifySupported}
      rarified={(value.rarificationActions ?? []).includes(optionKey)}
      {...(rarifySource === undefined ? {} : { rarifySource })}
      {...(headerAction === undefined ? {} : { headerAction })}
      showPersephoneBonus={interaction.showPersephoneBonus}
      {...(option.persephoneLevelBonus === undefined
        ? {}
        : { persephoneLevelBonus: option.persephoneLevelBonus })}
      {...(persephoneLevelRolls === undefined ? {} : { persephoneLevelRolls })}
      {...(jeweledPomLevels === undefined ? {} : { jeweledPomLevels })}
      {...(replacedTraitKey === undefined
        ? {}
        : {
            replacedTraitIcon: traitIcon(replacedTraitKey),
            replacedTraitLabel: interaction.traitLabel(replacedTraitKey),
          })}
      levelLine={!spellOffer && interaction.giver.providerKind === 'olympian'}
      selected={!noneSelected && value.selectedOptionKey === optionKey}
      selectedDisabled={rejected}
      selectedLabel={rejected ? 'Blocked by Rejected' : 'Selected'}
      selectedName={`${semanticAddressKey(interaction.owner)}-selected`}
      {...(spellSlot === undefined ? {} : { spellSlot })}
      traitAriaLabel={`${spellOffer ? optionKey.replace('option', 'Spell ') : optionKey} trait`}
      traitIcon={traitIcon}
      traitTriggerIcon={traitIcon(option.traitKey)}
      traitLabel={interaction.traitLabel(option.traitKey)}
      traitPicker={traitPicker}
      rarityAriaLabel={`${optionKey} rarity`}
      rarifyDisabled={rejected}
    />
  );
}
