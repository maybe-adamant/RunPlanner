// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { WorkspaceNode } from '@planner/projections/structured-workspace';
import { doorArtwork } from '@planner/ui/artwork/doors/doorArtwork';
import { rerollDieArtwork } from '@planner/ui/artwork/rerolls/rerollArtwork';
import { DoorChipFace } from '@planner/ui/editor/biome/DecisionWorkbench';
import { batchDoorChips, type DoorChip } from '@planner/ui/editor/biome/doorSummary';
import { loadSurfaceNOPProject } from '@run-planner/test-fixtures/surface';
import {
  createCompleteFGIxionChaosProject,
  createGoldenFGHProject,
} from '@run-planner/test-fixtures/underworld';
import type { ProjectDocument } from '@run-planner/engine/authored-project';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';

afterEach(cleanup);

type BatchNode = Extract<
  WorkspaceNode,
  { readonly kind: 'ordinaryBatch' | 'mixedBatch' | 'takeoverBatch' }
>;

/** Every door batch of one biome of the project, in workspace order. */
function batches(project: ProjectDocument, biomeKey: string): readonly BatchNode[] {
  return requireWorkspaceBiome(
    projectStructuredWorkspaceFixture(project).workspace,
    biomeKey,
  ).nodes.filter(
    (node): node is BatchNode =>
      node.kind === 'ordinaryBatch' || node.kind === 'mixedBatch' || node.kind === 'takeoverBatch',
  );
}

/** The first door chip of the biome's batches that the predicate picks. */
function chipWhere(
  project: ProjectDocument,
  biomeKey: string,
  pick: (chip: DoorChip) => boolean,
): DoorChip {
  const chip = batches(project, biomeKey)
    .flatMap((batch) => batchDoorChips(batch))
    .find(pick);
  if (chip === undefined) throw new Error(`no such door in ${biomeKey}`);
  return chip;
}

/** The face as its parts show it: the door's kind and number, and how many icons stand behind it. */
function face(chip: DoorChip, form: 'compact' | 'expanded' = 'expanded') {
  const { container } = render(<DoorChipFace chip={chip} form={form} />);
  const door = container.querySelector<HTMLElement>('.door-chip-door');
  const content = container.querySelector<HTMLElement>('.door-chip-content');
  return {
    kind: door?.dataset.doorKind,
    number: door?.querySelector('.door-chip-number')?.textContent,
    doorModifier: door?.querySelector<HTMLElement>('.door-modifier')?.dataset.modifier,
    content: content === null ? undefined : content.querySelectorAll('.artwork-label-icon').length,
    contentModifier: content?.querySelector<HTMLElement>('.door-modifier')?.dataset.modifier,
    doorArt: door?.querySelector(':scope > img')?.getAttribute('src'),
  };
}

describe('a door chip draws its door by its catalog type', () => {
  it('stands an Erebus door upright with its number before its room and reward', () => {
    const chip = chipWhere(createGoldenFGHProject(), 'F', (candidate) => candidate.doorIndex === 2);
    expect(chip.exitType).toBe('ErebusExitDoor');
    // Its room's icon and its one reward.
    expect(face(chip)).toEqual({
      kind: 'upright',
      number: '2',
      doorModifier: undefined,
      content: 2,
      contentModifier: undefined,
      doorArt: undefined,
    });
  });

  it("sits a Surface outdoor door on the floor, beside the indoor door's upright one", () => {
    const project = loadSurfaceNOPProject();
    const outdoor = chipWhere(
      project,
      'P',
      (candidate) => candidate.exitType === 'OlympusOutdoorExitDoor',
    );
    const indoor = chipWhere(
      project,
      'P',
      (candidate) => candidate.exitType === 'OlympusIndoorExitDoor',
    );
    expect([face(outdoor).kind, face(indoor).kind]).toEqual(['sitting', 'upright']);
  });

  it('draws a door into a Fields room as its tree, with each cage reward behind it', () => {
    const chip = chipWhere(createGoldenFGHProject(), 'H', (candidate) => candidate.cages === true);
    expect(chip.exitType).toBe('FieldsExitDoor');
    // Its room's icon, then one reward per cage.
    expect(face(chip)).toMatchObject({ kind: 'fields', content: 1 + chip.rewards.length });
    expect(chip.rewards.length).toBeGreaterThan(1);
  });

  it('shows the Chaos gate by its art alone, without a number', () => {
    const chip = chipWhere(
      createCompleteFGIxionChaosProject(),
      'G',
      (candidate) => candidate.additionalExit === 'chaos',
    );
    expect(face(chip)).toMatchObject({
      kind: 'chaos',
      number: undefined,
      doorArt: doorArtwork.ChaosExitDoor,
    });
  });

  it("shows a Chaos room's way back by the Chaos gate's art, without a number", () => {
    const project = createCompleteFGIxionChaosProject();
    const chaosRoom = project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .find((occurrence) => occurrence.gameName === 'Chaos_01')!.occurrenceId;
    const batch = batches(project, 'G').find(
      (candidate) =>
        candidate.source.kind === 'occurrence' && candidate.source.occurrenceId === chaosRoom,
    );
    if (batch === undefined) throw new Error("no Chaos room's doors");
    const [chip] = batchDoorChips(batch);
    expect(chip!.exitType).toBe('ChaosReturnExitDoor');
    expect(face(chip!)).toMatchObject({
      kind: 'chaos',
      number: undefined,
      doorArt: doorArtwork.ChaosExitDoor,
    });
  });
});

describe('a door chip’s forms and modifiers', () => {
  const door: DoorChip = {
    key: 'exit3',
    label: 'Door 3',
    exitType: 'OceanusExitDoor',
    doorIndex: 3,
    roomIcon: { kind: 'combat', biomeKey: 'G' },
    rewards: ['reward.png'],
    preview: { kind: 'rewards', hiddenInGame: false },
    locked: true,
    rerolled: true,
  };

  it('wears the lock on its door and the reroll on what stands behind it', () => {
    expect(face(door)).toEqual({
      kind: 'sitting',
      number: '3',
      doorModifier: 'locked',
      // Its room and its reward, then the reroll's die.
      content: 2,
      contentModifier: 'rerolled',
      doorArt: undefined,
    });
    const { container } = render(<DoorChipFace chip={door} />);
    expect(
      container.querySelector('.door-chip-content .door-modifier img')?.getAttribute('src'),
    ).toBe(rerollDieArtwork);
  });

  it('stands alone, compact, as the door a row names', () => {
    expect(face(door, 'compact')).toEqual({
      kind: 'sitting',
      number: '3',
      doorModifier: 'locked',
      content: undefined,
      contentModifier: undefined,
      doorArt: undefined,
    });
  });
});
