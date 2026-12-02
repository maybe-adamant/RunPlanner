import type { AuthoredChaosTraitOffer, TraitOptionKey } from '@run-planner/engine/authored-project';
import type { ChaosNumericOperand, TraitRarity } from '@run-planner/engine/catalog-schema';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import type { WorkspaceChaosOfferInteraction } from '@planner/projections/structured-workspace';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import { declaredChoicesPicker } from '@planner/projections/contextual/contextualPicker';
import { ContextualPicker } from '@planner/ui/controls/ContextualPicker';
import { ChaosBlessingValueFields } from './ChaosBlessingValueFields';
import { SelectedOutcomeBlock } from './SelectedOutcomeBlock';
import { ValueSlider } from './ValueSlider';
import { traitRarityPresentation } from './traitRarityPresentation';
import { reconcileChaosOperandValues } from './chaos-blessing-values';

const OPTION_KEYS = ['option1', 'option2', 'option3'] as const;

function selectedCurseKey(value: AuthoredChaosTraitOffer): string {
  return value.curseOptions[OPTION_KEYS.indexOf(value.selectedOptionKey)]!.curseKey;
}

function selectablePickerValues<T>(model: ContextualPickerModel<T>): readonly T[] {
  return model.sections.flatMap((section) =>
    section.items.filter((item) => !item.disabled).map((item) => item.value),
  );
}

function resetSelectedDetails(
  value: AuthoredChaosTraitOffer,
  selectedOptionKey: TraitOptionKey,
  interaction: WorkspaceChaosOfferInteraction,
): AuthoredChaosTraitOffer {
  const next = Object.freeze({ ...value, selectedOptionKey });
  const domain = interaction.domainFor(next);
  if (domain === undefined) return next;
  const blessingKeys = selectablePickerValues(domain.blessingPicker);
  const blessingKey = blessingKeys.includes(value.blessingKey)
    ? value.blessingKey
    : blessingKeys[0];
  if (blessingKey === undefined) return next;
  const rarity = domain.rarities.includes(value.rarity) ? value.rarity : domain.rarities[0];
  if (rarity === undefined) return next;
  const blessingOperands = domain.blessingOperands[blessingKey] ?? [];
  return Object.freeze({
    ...next,
    selectedCurseValues: reconcileChaosOperandValues(
      domain.selectedCurseOperands,
      value.selectedCurseValues,
    ),
    blessingKey,
    rarity,
    blessingValues: reconcileChaosOperandValues(blessingOperands, value.blessingValues, rarity),
  });
}

export function ChaosTraitOfferEditor({
  value,
  interaction,
  onUpdate,
  pending,
  pickless = false,
  readOnly = false,
  domainValue = value,
}: {
  /** Shows the curse rows' values without editing them. */
  readonly readOnly?: boolean;
  /** The draft whose candidate query lists the curses; an earlier screen uses the final one. */
  readonly domainValue?: AuthoredChaosTraitOffer;
  /** A screen rerolled away: its curse rows only, with no pick or blessing. */
  readonly pickless?: boolean;
  readonly value: AuthoredChaosTraitOffer;
  readonly interaction: WorkspaceChaosOfferInteraction;
  readonly onUpdate: (value: AuthoredChaosTraitOffer) => void;
  /**
   * A drawn screen with no option picked yet: picking takes the engine's drawn
   * pair for that option while its curse is still the drawn one.
   */
  readonly pending?: {
    readonly drawnPick: (optionKey: TraitOptionKey) => AuthoredChaosTraitOffer | undefined;
    readonly onPick: (value: AuthoredChaosTraitOffer) => void;
  };
}) {
  const domain = interaction.domainFor(domainValue);
  // The dialog closes when its offer context is lost, so a reached Chaos offer always has a domain.
  if (domain === undefined) throw new Error('Chaos offer editor rendered without a reached domain');
  const updateCurse = (index: number, curseKey: string): void => {
    const options = [...value.curseOptions] as AuthoredChaosTraitOffer['curseOptions'][number][];
    const current = options[index]!;
    const requirement = domain.curseOptions[index]!.requirements[curseKey];
    if (requirement === undefined) return;
    options[index] = Object.freeze({
      ...current,
      curseKey,
      requirementCount: requirement.authoringDefault,
    });
    const next = Object.freeze({
      ...value,
      curseOptions: Object.freeze(options) as AuthoredChaosTraitOffer['curseOptions'],
    });
    onUpdate(
      !pickless && index === OPTION_KEYS.indexOf(value.selectedOptionKey)
        ? resetSelectedDetails(next, value.selectedOptionKey, interaction)
        : next,
    );
  };
  const updateRequirement = (index: number, requirementCount: number): void => {
    const options = [...value.curseOptions] as AuthoredChaosTraitOffer['curseOptions'][number][];
    options[index] = Object.freeze({ ...options[index]!, requirementCount });
    onUpdate(
      Object.freeze({
        ...value,
        curseOptions: Object.freeze(options) as AuthoredChaosTraitOffer['curseOptions'],
      }),
    );
  };
  const selectOption = (selectedOptionKey: TraitOptionKey): void => {
    if (pending !== undefined) {
      const index = OPTION_KEYS.indexOf(selectedOptionKey);
      const drawn = pending.drawnPick(selectedOptionKey);
      pending.onPick(
        drawn !== undefined &&
          drawn.curseOptions[index]!.curseKey === value.curseOptions[index]!.curseKey
          ? Object.freeze({
              ...value,
              selectedOptionKey,
              selectedCurseValues: drawn.selectedCurseValues,
              blessingKey: drawn.blessingKey,
              rarity: drawn.rarity,
              blessingValues: drawn.blessingValues,
            })
          : resetSelectedDetails(value, selectedOptionKey, interaction),
      );
      return;
    }
    if (selectedOptionKey === value.selectedOptionKey) return;
    onUpdate(resetSelectedDetails(value, selectedOptionKey, interaction));
  };
  const selectedOperands = domain.selectedCurseOperands;
  const blessingOperands = domain.blessingOperands[value.blessingKey] ?? [];
  // A saved source-impossible rarity remains visible for repair alongside the
  // exact legal domain supplied by the engine.
  const rarityOptions = domain.rarities.includes(value.rarity)
    ? domain.rarities
    : [value.rarity, ...domain.rarities];
  const blessingInfusion = interaction.blessingInfusion(value.blessingKey);
  const updateSelectedCurseValue = (operand: ChaosNumericOperand, nextValue: number): void => {
    onUpdate(
      Object.freeze({
        ...value,
        selectedCurseValues: reconcileChaosOperandValues(selectedOperands, {
          ...value.selectedCurseValues,
          [operand.key]: nextValue,
        }),
      }),
    );
  };
  const changeBlessing = (blessingKey: string): void => {
    const operands = domain.blessingOperands[blessingKey] ?? [];
    const candidate = Object.freeze({ ...value, blessingKey });
    const nextDomain = interaction.domainFor(candidate);
    const rarity = nextDomain?.rarities.includes(value.rarity)
      ? value.rarity
      : (nextDomain?.rarities[0] ?? value.rarity);
    onUpdate(
      Object.freeze({
        ...candidate,
        blessingKey,
        rarity,
        blessingValues: reconcileChaosOperandValues(operands, value.blessingValues, rarity),
      }),
    );
  };
  const changeRarity = (rarity: Exclude<TraitRarity, 'Duo'>): void => {
    onUpdate(
      Object.freeze({
        ...value,
        rarity,
        blessingValues: reconcileChaosOperandValues(blessingOperands, value.blessingValues, rarity),
      }),
    );
  };
  return (
    <div className="chaos-trait-offer-editor">
      <div aria-label="Chaos curse options" className="trait-offer-options" role="group">
        {OPTION_KEYS.map((optionKey, index) => {
          const option = value.curseOptions[index]!;
          const optionDomain = domain.curseOptions[index]!;
          const requirement = optionDomain.requirements[option.curseKey];
          return (
            <div key={optionKey}>
              <fieldset className={`trait-offer-option${readOnly ? ' trait-offer-readonly' : ''}`}>
                <legend>{`Option ${index + 1}`}</legend>
                <ContextualPicker
                  ariaLabel={`${optionKey} curse`}
                  id={`chaos-${optionKey}-curse`}
                  label="Curse"
                  locked={readOnly}
                  model={optionDomain.cursePicker}
                  onSelect={(curseKey) => updateCurse(index, curseKey)}
                  placeholder="Choose a curse"
                  itemIcon={(item) => traitIcon(item.value)}
                  triggerIcon={traitIcon(option.curseKey)}
                  triggerLabel={interaction.curseLabel(option.curseKey)}
                />
                <label className="field-control">
                  <span>{requirement?.unit}</span>
                  <ValueSlider
                    ariaLabel={`${optionKey} requirement`}
                    disabled={readOnly}
                    maximum={requirement?.maximum ?? option.requirementCount}
                    minimum={requirement?.minimum ?? option.requirementCount}
                    onChange={(requirementCount) => updateRequirement(index, requirementCount)}
                    step={requirement?.step ?? 1}
                    value={option.requirementCount}
                  />
                </label>
                {/* A rerolled-away screen shows the pick disabled, with none chosen. */}
                <label className="trait-option-selected">
                  <input
                    aria-label={`${optionKey} selected`}
                    checked={
                      !pickless && pending === undefined && value.selectedOptionKey === optionKey
                    }
                    disabled={pickless}
                    name="chaos-selected-option"
                    onChange={() => selectOption(optionKey)}
                    type="radio"
                  />
                  Selected
                </label>
              </fieldset>
            </div>
          );
        })}
      </div>
      {pickless || pending !== undefined ? null : (
        <SelectedOutcomeBlock
          icon={traitIcon(selectedCurseKey(value))}
          name="Selected Chaos outcome"
          traitLabel={`${interaction.curseLabel(selectedCurseKey(value))} → ${interaction.blessingLabel(value.blessingKey)}`}
        >
          <ContextualPicker
            ariaLabel="Chaos blessing"
            id="chaos-selected-blessing"
            label="Blessing"
            layout="inline"
            model={domain.blessingPicker}
            onSelect={changeBlessing}
            placeholder="Choose a blessing"
            itemIcon={(item) => traitIcon(item.value)}
            triggerIcon={traitIcon(value.blessingKey)}
            triggerLabel={interaction.blessingLabel(value.blessingKey)}
          />
          <ContextualPicker
            id="chaos-blessing-rarity"
            label="Rarity"
            layout="inline"
            placeholder="Choose a rarity"
            model={declaredChoicesPicker(
              rarityOptions.map((rarity) => {
                const presentation = traitRarityPresentation(blessingInfusion, rarity);
                return {
                  key: rarity,
                  value: rarity,
                  label: presentation.label,
                  ...(presentation.accessibleLabel === presentation.label
                    ? {}
                    : { ariaLabel: presentation.accessibleLabel }),
                  disabled: !domain.rarities.includes(rarity),
                };
              }),
              value.rarity,
            )}
            ariaLabel="Chaos blessing rarity"
            onSelect={changeRarity}
          />
          {selectedOperands.map((operand) => {
            const current = value.selectedCurseValues[operand.key] ?? operand.authoringDefault;
            return (
              <label
                className="field-control field-control-inline trait-outcome-row"
                key={operand.key}
              >
                <span>{operand.label}</span>
                <ValueSlider
                  ariaLabel={operand.label}
                  maximum={operand.maximum}
                  minimum={operand.minimum}
                  onChange={(nextValue) => updateSelectedCurseValue(operand, nextValue)}
                  step={operand.step}
                  value={current}
                />
              </label>
            );
          })}
          <ChaosBlessingValueFields
            inline
            onChange={(blessingValues) => onUpdate(Object.freeze({ ...value, blessingValues }))}
            operands={blessingOperands}
            rarity={value.rarity}
            values={value.blessingValues}
          />
        </SelectedOutcomeBlock>
      )}
    </div>
  );
}
