import type { ChaosNumericOperand, TraitRarity } from '@run-planner/engine/catalog-schema';
import { ValueSlider } from './ValueSlider';
import { effectiveChaosOperand, reconcileChaosOperandValues } from './chaos-blessing-values';

type ChaosBlessingRarity = Exclude<TraitRarity, 'Duo'>;

/** The single numeric editor for a declared Chaos blessing result. */
export function ChaosBlessingValueFields({
  inline = false,
  operands,
  rarity,
  values,
  onChange,
}: {
  /** Label beside the slider, as a selected-outcome row. */
  readonly inline?: boolean;
  readonly operands: readonly ChaosNumericOperand[];
  /** Resolves declared operands at a rarity; absent for operands already resolved. */
  readonly rarity?: ChaosBlessingRarity;
  readonly values: Readonly<Record<string, number>>;
  readonly onChange: (values: Readonly<Record<string, number>>) => void;
}) {
  return operands.map((operand) => {
    const effective = effectiveChaosOperand(operand, rarity);
    const current = values[operand.key] ?? effective.authoringDefault;
    return (
      <label
        className={
          inline ? 'field-control field-control-inline trait-outcome-row' : 'field-control'
        }
        key={operand.key}
      >
        <span>{effective.label}</span>
        <ValueSlider
          ariaLabel={effective.label}
          maximum={effective.maximum}
          minimum={effective.minimum}
          onChange={(value) =>
            onChange(
              reconcileChaosOperandValues(operands, { ...values, [operand.key]: value }, rarity),
            )
          }
          step={effective.step}
          value={current}
        />
      </label>
    );
  });
}
