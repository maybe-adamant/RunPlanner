import {
  chaosOperandAuthoringValues,
  chaosOperandsAtRarity,
  type AuthoredTranscendentEmbryoOutcome,
} from '@run-planner/engine/authored-project';
import type { InRunTraitRarity } from '@run-planner/engine/catalog-schema';
import { catalog } from '@run-planner/hades2-catalog';
import { declaredChoicesPicker } from '@planner/projections/contextual/contextualPicker';
import type {
  WorkspaceLauncherPresentation,
  WorkspaceTranscendentEmbryoBlessingPick,
} from '@planner/projections/structured-workspace';

/** Revelation (two values) and Strike (one), both possible. */
export const embryoBlessingKeys = ['ChaosExSpeedBlessing', 'ChaosWeaponBlessing'] as const;

/** An Embryo blessing choice over `embryoBlessingKeys` at a rarity, judged with `value`. */
export function embryoBlessingPick(
  value: AuthoredTranscendentEmbryoOutcome | undefined,
  rarity: InRunTraitRarity = 'Epic',
): WorkspaceTranscendentEmbryoBlessingPick {
  const blessings = embryoBlessingKeys.map((key) => catalog.chaos.blessings.byKey[key]!);
  return {
    rarity,
    picker: declaredChoicesPicker(
      blessings.map((blessing) => ({
        key: blessing.key,
        value: blessing.key,
        label: blessing.label,
      })),
      value?.blessingKey,
    ),
    options: blessings.map((blessing) => ({
      blessingKey: blessing.key,
      possible: true,
      operands: chaosOperandsAtRarity(blessing.operands, rarity),
      defaultValues: chaosOperandAuthoringValues(blessing.operands, rarity),
    })),
    selectedPossible: true,
    emptyNoOp: false,
  };
}

/** Revelation at Epic with its two values set off their defaults. */
export const revelation: AuthoredTranscendentEmbryoOutcome = {
  blessingKey: 'ChaosExSpeedBlessing',
  blessingValues: { propertySpeed: 0.76, weaponSpeed: 0.79 },
};

/** An Embryo blessing's launcher, named for the blessing it shows. */
export function embryoLauncher(blessingKey: string | undefined): WorkspaceLauncherPresentation {
  if (blessingKey === undefined)
    return { label: 'Edit Transcendent Embryo · Pick blessing', value: 'Pick', chips: [] };
  const label = catalog.chaos.blessings.byKey[blessingKey]!.label;
  return {
    label: `Edit Transcendent Embryo · ${label}`,
    value: label,
    traitKey: blessingKey,
    chips: [{ key: blessingKey, label, icon: blessingKey, state: 'picked' }],
  };
}
