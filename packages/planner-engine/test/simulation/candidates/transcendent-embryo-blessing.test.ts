import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';
import {
  applyProjectCommand,
  chaosOperandsAtRarity,
  createKeepsakeEquipResultAddress,
  createRouteStartKeepsakeSelectionAddress,
  type ProjectDocument,
} from '../../../src/authored-project';
import {
  createPreparedProjectCandidateSession,
  simulateProjectAssembly,
  type TranscendentEmbryoBlessingDomain,
} from '../../../src/simulation';
import { transcendentEmbryoLanding } from '../../support/timed-outcomes';

const selection = createRouteStartKeepsakeSelectionAddress('Underworld');
const equipResult = createKeepsakeEquipResultAddress(selection, 'transcendentEmbryo');
const weaponBlessing = { blessingKey: 'ChaosWeaponBlessing', blessingValues: { damageBonus: 0.7 } };

function embryoProject(): ProjectDocument {
  let project = applyProjectCommand(createCompleteFGProject(), catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection,
    keepsakeKey: 'RandomBlessingKeepsake',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceTranscendentEmbryoEquipResult',
    result: equipResult,
    value: weaponBlessing,
  });
  return project;
}

function session(project: ProjectDocument) {
  return createPreparedProjectCandidateSession(catalog, simulateProjectAssembly(catalog, project));
}

function equipBlessing(project: ProjectDocument): TranscendentEmbryoBlessingDomain {
  const evaluated = session(project).evaluate({ kind: 'keepsakeEquipResult', result: equipResult });
  if (evaluated.kind !== 'keepsakeEquipResult' || evaluated.result.blessing === undefined)
    throw new Error('expected an Embryo equip result');
  return evaluated.result.blessing;
}

const inRunBlessings = catalog.chaos.blessings.values.filter(
  (blessing) => blessing.fixedRarity === undefined,
);

describe('Transcendent Embryo blessing domain', () => {
  it('lists every in-run blessing at the equip rarity with its values there', () => {
    const blessing = equipBlessing(embryoProject());
    expect(blessing.rarity).toBe('Epic');
    expect(blessing.options.map((option) => option.blessingKey)).toEqual(
      inRunBlessings.map((candidate) => candidate.key),
    );
    for (const option of blessing.options) {
      const operands = chaosOperandsAtRarity(
        catalog.chaos.blessings.byKey[option.blessingKey]!.operands,
        'Epic',
      );
      expect(option.operands).toEqual(operands);
      expect(option.defaultValues).toEqual(
        Object.fromEntries(operands.map((operand) => [operand.key, operand.authoringDefault])),
      );
    }
    expect(blessing.eligibleBlessingKeys).toEqual(
      blessing.options.filter((option) => option.possible).map((option) => option.blessingKey),
    );
    expect(blessing.selected).toEqual(weaponBlessing);
    expect(blessing.selectedPossible).toBe(true);
  });

  it('judges an authored roll that is not the default, and refuses one off its rarity', () => {
    const project = embryoProject();
    const judged = (blessingValues: Readonly<Record<string, number>>) => {
      const evaluated = session(project).evaluate({
        kind: 'keepsakeEquipResult',
        result: equipResult,
        value: { blessingKey: 'ChaosWeaponBlessing', blessingValues },
      });
      if (evaluated.kind !== 'keepsakeEquipResult') throw new Error('expected an equip result');
      return evaluated.result;
    };
    const [operand] = equipBlessing(project).options.find(
      (option) => option.blessingKey === 'ChaosWeaponBlessing',
    )!.operands;
    expect(judged({ damageBonus: operand!.maximum })).toMatchObject({
      selectedPossible: true,
      blessing: { selectedPossible: true },
    });
    expect(judged({ damageBonus: operand!.maximum + operand!.step })).toMatchObject({
      selectedPossible: false,
      blessing: { selectedPossible: false },
    });
  });

  it('gives a matured transformation the same blessing domain shape at its own state', () => {
    const project = embryoProject();
    const outcome = transcendentEmbryoLanding(project, selection, 1);
    const evaluated = session(project).evaluate({
      kind: 'transcendentEmbryoOutcome',
      outcome,
      value: { blessingKey: 'ChaosElementalBlessing', blessingValues: {} },
    });
    if (evaluated.kind !== 'transcendentEmbryoOutcome')
      throw new Error('expected a reached outcome');
    const equip = equipBlessing(project);
    const { emptyNoOp, ...matured } = evaluated.result;
    expect(matured.rarity).toBe(equip.rarity);
    // Same blessings, values and defaults; only what is possible follows each moment's state.
    const values = (domain: TranscendentEmbryoBlessingDomain) =>
      domain.options.map((option) => [option.blessingKey, option.operands, option.defaultValues]);
    expect(values(matured)).toEqual(values(equip));
    expect(matured.eligibleBlessingKeys).toEqual(
      matured.options.filter((option) => option.possible).map((option) => option.blessingKey),
    );
    expect(matured.selected).toEqual({ blessingKey: 'ChaosElementalBlessing', blessingValues: {} });
    expect(matured.selectedPossible).toBe(true);
    expect(emptyNoOp).toBe(matured.eligibleBlessingKeys.length === 0);
  });
});
