import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRoomActionAddress,
  createRoomFeatureAddress,
  roomActionKey,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { placeTestLivePickupsAtSite } from '@run-planner/test-fixtures/shared';
import { createGoldenFGHIProject } from '@run-planner/test-fixtures/underworld';
import { loadSurfaceNOPQProject } from '@run-planner/test-fixtures/surface';
import type {
  StructuredWorkspaceProjection,
  WorkspaceOccurrenceWorkbenchNode,
} from '@planner/projections/structured-workspace';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';

const use = Object.freeze({ kind: 'interactChallengeSwitch' as const });

function host(project: ProjectDocument, biomeKey: string, occurrenceId: string) {
  return createOccurrenceAddress(
    createBiomeAddress(project.route.routeKey, biomeKey),
    createOccurrenceId(occurrenceId),
  );
}

function observed(
  project: ProjectDocument,
  biomeKey: string,
  occurrenceId: string,
  variantKey: string,
  used = false,
): ProjectDocument {
  const occurrence = host(project, biomeKey, occurrenceId);
  let next = applyProjectCommand(project, catalog, {
    kind: 'ReplaceChallengeSwitch',
    occurrence,
    variantKey,
  });
  if (!used) return next;
  // A used switch's fight ends with its clean claim.
  const kind =
    catalog.challengeSwitches.kinds.byKey[
      catalog.challengeSwitches.variants.byKey[variantKey]!.switchKind
    ]!;
  next = applyProjectCommand(next, catalog, {
    kind: 'ReplaceChallengeSwitchOutcome',
    occurrence,
    outcome: kind.hitRewardType === undefined ? 'finished' : 'hitless',
    nectarDropped: false,
  });
  const room = next.route.biomes
    .find((biome) => biome.biomeKey === biomeKey)!
    .topology!.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId)!;
  next = applyProjectCommand(next, catalog, {
    kind: 'InsertRoomAction',
    action: createRoomActionAddress(
      createBiomeAddress(project.route.routeKey, biomeKey),
      occurrence.occurrenceId,
      roomActionKey(use),
    ),
    reference: use,
    index: room.roomActions.order.length,
  });
  return next;
}

function room(
  workspace: StructuredWorkspaceProjection,
  biomeKey: string,
  occurrenceId: string,
): WorkspaceOccurrenceWorkbenchNode['room'] {
  const node = requireWorkspaceBiome(workspace, biomeKey).nodes.find(
    (candidate): candidate is WorkspaceOccurrenceWorkbenchNode =>
      candidate.kind === 'occurrenceWorkbench' && candidate.room.occurrenceId === occurrenceId,
  );
  if (node === undefined) throw new Error(`${occurrenceId} has no room workbench`);
  return node.room;
}

const kindsOf = (summary: WorkspaceOccurrenceWorkbenchNode['room']) =>
  summary.challengeSwitch?.kinds.map((row) => ({
    kind: row.kind,
    selected: row.selected,
    lock: row.lock?.reason,
  }));

describe('challenge switch in the structured workspace', () => {
  it('offers each kind its rollable variant at a host and nothing at a non-host', () => {
    const { workspace } = projectStructuredWorkspaceFixture(createGoldenFGHIProject());

    expect(kindsOf(room(workspace, 'F', 'golden-f-b5-e1'))).toEqual([
      { kind: 'perfectClear', selected: false, lock: undefined },
      { kind: 'time', selected: false, lock: undefined },
      { kind: 'elite', selected: false, lock: 'kindUnavailable' },
    ]);
    // A shared spawn rule locks every kind.
    expect(kindsOf(room(workspace, 'F', 'golden-f-b1-e1'))?.map((row) => row.lock)).toEqual([
      'biomeDepth',
      'biomeDepth',
      'biomeDepth',
    ]);
    expect(room(workspace, 'F', 'golden-f-start').challengeSwitch).toBeUndefined();
  });

  it('binds observing, clearing and the observed encounter to the switch commands', () => {
    const project = observed(
      createGoldenFGHIProject(),
      'F',
      'golden-f-b5-e1',
      'PerfectClearChallengeSwitch_MaxHealth',
    );
    const { workspace } = projectStructuredWorkspaceFixture(project);
    const summary = room(workspace, 'F', 'golden-f-b5-e1');
    const owner = host(project, 'F', 'golden-f-b5-e1');
    const interaction = workspace.interactions.challengeSwitches.get(
      summary.challengeSwitch!.interactionKey,
    )!;

    expect(summary.challengeSwitch?.address).toEqual(
      createRoomFeatureAddress(owner, { kind: 'challengeSwitch' }),
    );
    expect(
      summary.challengeSwitch?.kinds[0]?.variants.map((variant) => [
        variant.variantKey,
        variant.selected,
      ]),
    ).toEqual([
      ['PerfectClearChallengeSwitch_Pom', false],
      ['PerfectClearChallengeSwitch_MaxHealth', true],
    ]);
    expect(interaction.observeIntentFor(null).command).toEqual({
      kind: 'ReplaceChallengeSwitch',
      occurrence: owner,
      variantKey: null,
    });
    expect(summary.challengeSwitch?.encounter?.definitionKey).toBe('PerfectClearChallengeF');
    expect(summary.challengeSwitch?.encounter?.composition).toBeDefined();
    const decision = summary.challengeSwitch?.encounter?.customization?.[0];
    expect(decision?.selection.kind).toBe('generated');
    expect(interaction.customization?.intentFor(decision!.key, null).command).toEqual({
      kind: 'ReplaceChallengeSwitchCustomization',
      occurrence: owner,
      decisionKey: decision!.key,
      value: null,
    });
    // The engine's composition capability assesses the switch encounter.
    expect(interaction.customization?.generatedAssessment).toBeDefined();
  });

  it('names the switch use by its kind and groups its claim pickups under the switch', () => {
    const { workspace } = projectStructuredWorkspaceFixture(
      observed(createGoldenFGHIProject(), 'F', 'golden-f-b5-e1', 'TimeChallengeSwitch_Money', true),
    );
    const rows = room(workspace, 'F', 'golden-f-b5-e1').roomActions!.rows;
    const claim = rows.find((row) => row.sourceFamily?.kind === 'challengeSwitch');

    const use = rows.find((row) => row.reference.kind === 'interactChallengeSwitch');
    expect(use?.label).toBe('Use Infernal Trove');
    expect(use?.challengeSwitchKind).toBe('time');
    expect(claim?.labelParts?.origin).toBe('Claimed from the challenge switch');
  });

  it("marks a pressed switch's fight with one Encounter marker right after its press", () => {
    const { workspace } = projectStructuredWorkspaceFixture(
      observed(createGoldenFGHIProject(), 'F', 'golden-f-b5-e1', 'TimeChallengeSwitch_Money', true),
    );
    const entries = room(workspace, 'F', 'golden-f-b5-e1').roomActions!.timeline.entries;
    const press = entries.findIndex(
      (entry) => entry.kind === 'action' && entry.actionKey === roomActionKey(use),
    );
    expect(press).toBeGreaterThanOrEqual(0);
    // Begun and started merge into one Encounter marker; its end follows with no Combat.
    expect(entries[press + 1]).toMatchObject({
      kind: 'boundary',
      boundary: { kind: 'encounterStarted', phaseKey: 'challengeSwitch' },
      label: 'Encounter started',
      beginsEncounter: true,
    });
    expect(entries[press + 2]).toMatchObject({
      kind: 'boundary',
      boundary: { kind: 'encounterEnd', phaseKey: 'challengeSwitch' },
      label: 'Encounter ended',
    });
  });

  it("keeps a Ship room's phase tabs and stands a pressed switch's fight on its press row's tab", () => {
    const surface = loadSurfaceNOPQProject();
    let placed = 0;
    for (const occurrenceId of ['surface-o-combat04', 'surface-o-combat02']) {
      const plain = room(projectStructuredWorkspaceFixture(surface).workspace, 'O', occurrenceId);
      if (plain.workbench.kind !== 'ship') throw new Error(`${occurrenceId} is no Ship room`);
      const tabs = plain.workbench.phases.map((phase) => phase.tab);
      for (const variant of catalog.challengeSwitches.variants.values) {
        const summary = room(
          projectStructuredWorkspaceFixture(observed(surface, 'O', occurrenceId, variant.key, true))
            .workspace,
          'O',
          occurrenceId,
        );
        if (summary.workbench.kind !== 'ship') throw new Error(`${occurrenceId} is no Ship room`);
        expect(summary.workbench.phases.map((phase) => phase.tab)).toEqual(tabs);
        // An Elite switch's Overview choice can hold the walk at entry.
        if (summary.roomActions?.timeline.waitsOn?.kind === 'overview') continue;
        placed += 1;
        const pressTab = summary.workbench.phases.find((phase) =>
          phase.actionRows.some((row) => row.key === roomActionKey(use)),
        );
        expect(pressTab, `${occurrenceId} ${variant.key}`).toBeDefined();
        const fight = pressTab!.timeline.find(
          (entry) =>
            entry.kind === 'boundary' &&
            entry.boundary.kind === 'encounterStarted' &&
            entry.boundary.phaseKey === 'challengeSwitch',
        );
        expect(fight, `${occurrenceId} ${variant.key}`).toMatchObject({
          label: 'Encounter started',
        });
        expect(fight).not.toHaveProperty('runState');
      }
    }
    expect(placed).toBeGreaterThanOrEqual(catalog.challengeSwitches.variants.values.length);
  });

  it("narrows each Elite attribute draw by the earlier ones and binds the elite's pin", () => {
    const surface = loadSurfaceNOPQProject();
    const owner = host(surface, 'P', 'surface-p-6-1-p_combat10');
    const pinned = applyProjectCommand(
      observed(surface, 'P', 'surface-p-6-1-p_combat10', 'EliteChallengeSwitch_MaxMana'),
      catalog,
      {
        kind: 'ReplaceChallengeSwitchElite',
        occurrence: owner,
        elite: { enemyKey: 'Dragon_Elite', attributeKeys: ['Frenzy'] },
      },
    );
    const { workspace } = projectStructuredWorkspaceFixture(pinned);
    const summary = room(workspace, 'P', 'surface-p-6-1-p_combat10').challengeSwitch!;
    const [first, second] = summary.elite!.attributes;

    expect(summary.encounter).toBeUndefined();
    expect(summary.elite?.enemyKey).toBe('Dragon_Elite');
    expect(first?.key).toBe('Frenzy');
    expect(first?.choices.map((choice) => choice.key)).toContain('Frenzy');
    expect(second?.key).toBeUndefined();
    expect(second?.choices.map((choice) => choice.key)).not.toContain('Frenzy');
    expect(
      workspace.interactions.challengeSwitches
        .get(summary.interactionKey)!
        .eliteIntentFor({ enemyKey: 'Dragon_Elite', attributeKeys: ['Frenzy', 'Blink'] }).command,
    ).toEqual({
      kind: 'ReplaceChallengeSwitchElite',
      occurrence: owner,
      elite: { enemyKey: 'Dragon_Elite', attributeKeys: ['Frenzy', 'Blink'] },
    });
  });

  it("binds a pressed switch's per-kind outcome and Nectar on its use row", () => {
    const project = observed(
      createGoldenFGHIProject(),
      'F',
      'golden-f-b5-e1',
      'TimeChallengeSwitch_Money',
      true,
    );
    const { workspace } = projectStructuredWorkspaceFixture(project);
    const row = room(workspace, 'F', 'golden-f-b5-e1').roomActions!.rows.find(
      (candidate) => candidate.reference.kind === 'interactChallengeSwitch',
    )!;
    const outcome = row.challengeSwitchOutcome!;
    const interaction = workspace.interactions.challengeSwitches.get(outcome.interactionKey)!;

    // The engine's claim list, in its order, each keyed with its Nectar.
    expect(outcome.choices.map((choice) => [choice.outcome, choice.nectar])).toEqual([
      ['left', false],
      ['finished', false],
      ['finished', true],
    ]);
    expect(outcome.choices.find((choice) => choice.key === outcome.current)).toMatchObject({
      outcome: 'finished',
      nectar: false,
    });
    // A press whose fight is not answered yet binds no current outcome.
    const unansweredProject = observed(
      createGoldenFGHIProject(),
      'F',
      'golden-f-b5-e1',
      'TimeChallengeSwitch_Money',
    );
    const pressed = applyProjectCommand(unansweredProject, catalog, {
      kind: 'InsertRoomAction',
      action: createRoomActionAddress(
        createBiomeAddress(unansweredProject.route.routeKey, 'F'),
        createOccurrenceId('golden-f-b5-e1'),
        roomActionKey(use),
      ),
      reference: use,
      index: room(
        projectStructuredWorkspaceFixture(unansweredProject).workspace,
        'F',
        'golden-f-b5-e1',
      ).roomActions!.rows.filter((candidate) => candidate.rank !== null).length,
    });
    const unanswered = room(
      projectStructuredWorkspaceFixture(pressed).workspace,
      'F',
      'golden-f-b5-e1',
    ).roomActions!.rows.find(
      (candidate) => candidate.reference.kind === 'interactChallengeSwitch',
    )!.challengeSwitchOutcome!;
    expect(unanswered.current).toBeNull();
    expect(unanswered.choices).toEqual(outcome.choices);
    expect(interaction.outcomeIntentFor('left', false)?.command).toMatchObject({
      kind: 'ReplaceChallengeSwitchOutcome',
      outcome: 'left',
      nectarDropped: false,
    });
    expect(interaction.outcomeIntentFor('finished', true)?.command).toMatchObject({
      outcome: 'finished',
      nectarDropped: true,
    });
    expect(interaction.outcomeIntentFor('hitless', false)).toBeUndefined();
    expect(interaction.outcomeIntentFor('left', true)).toBeUndefined();
    const withNectar = projectStructuredWorkspaceFixture(
      applyProjectCommand(
        project,
        catalog,
        interaction.outcomeIntentFor('finished', true)!.command,
      ),
    ).workspace;
    const nectarOutcome = room(withNectar, 'F', 'golden-f-b5-e1').roomActions!.rows.find(
      (candidate) => candidate.reference.kind === 'interactChallengeSwitch',
    )!.challengeSwitchOutcome!;
    expect(
      nectarOutcome.choices.find((choice) => choice.key === nectarOutcome.current),
    ).toMatchObject({ outcome: 'finished', nectar: true });
    // The claim's gold sits on its Collect row with the estimate's hover, not on the use row.
    expect(row.goldGained).toBeUndefined();
    const claimed = projectStructuredWorkspaceFixture(
      placeTestLivePickupsAtSite(project, host(project, 'F', 'golden-f-b5-e1'), 'challengeSwitch'),
    ).workspace;
    const claim = room(claimed, 'F', 'golden-f-b5-e1').roomActions!.rows.find(
      (candidate) => candidate.sourceFamily?.kind === 'challengeSwitch',
    );
    expect(claim?.rank).not.toBeNull();
    expect(claim?.goldGained?.hint).toEqual(expect.any(String));

    const left = projectStructuredWorkspaceFixture(
      applyProjectCommand(project, catalog, interaction.outcomeIntentFor('left', false)!.command),
    ).workspace;
    const leftRows = room(left, 'F', 'golden-f-b5-e1').roomActions!.rows;
    const leftOutcome = leftRows.find(
      (candidate) => candidate.reference.kind === 'interactChallengeSwitch',
    )!.challengeSwitchOutcome!;
    expect(leftOutcome.choices.find((choice) => choice.key === leftOutcome.current)).toMatchObject({
      outcome: 'left',
      nectar: false,
    });
    // A left fight claims nothing.
    expect(leftRows.some((candidate) => candidate.sourceFamily?.kind === 'challengeSwitch')).toBe(
      false,
    );
  });
});
