import { afterEach, describe, expect, it, vi } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createHubDecisionAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createProjectDocument,
  createRouteAddress,
  createStartingRewardAddress,
  EMPTY_DRAFT_SPEC,
  semanticAddressKey,
  type ProjectCommand,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import {
  settleProjectEdit,
  settleProjectEdits,
  simulateProjectAssembly,
  type ProjectEditSettlement,
} from '@run-planner/engine/simulation';
import {
  createCompleteFGProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenFStartId,
} from '@run-planner/test-fixtures/underworld';
import * as editSettlement from '../../../src/simulation/edit-settlement';

const evaluate = (project: ProjectDocument) => simulateProjectAssembly(catalog, project);
const route = createRouteAddress('Underworld');
const seeded = (seed: number) =>
  ({ kind: 'ReplaceDraftSpec', route, draft: { ...EMPTY_DRAFT_SPEC, seed } }) as const;
const prefix = (configuredBiomeCount: number) =>
  ({ kind: 'ConfigureRoutePrefix', route, configuredBiomeCount }) as const;
const emptyProject = () =>
  createProjectDocument(catalog, {
    projectId: 'edit-sequence',
    routeKey: 'Underworld',
    configuredBiomeCount: 0,
  });

/** Settles each command as the command authority applies it, returning the given extras in turn. */
function settleWith(...extras: readonly Omit<ProjectEditSettlement, 'assembly'>[]) {
  const settle = vi.spyOn(editSettlement, 'settleProjectEdit');
  for (const extra of extras)
    settle.mockImplementationOnce((options) => ({
      assembly: options.evaluate(
        applyProjectCommand(options.before.project, catalog, options.command),
      ),
      ...extra,
    }));
  return settle;
}

describe('several commands settled as one edit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('settles each command against the assembly the one before it left', () => {
    const before = evaluate(emptyProject());
    const settled = settleProjectEdits({
      catalog,
      before,
      commands: [seeded(5), prefix(1)],
      evaluate,
    });
    const first = settleProjectEdit({ catalog, before, command: seeded(5), evaluate });
    const second = settleProjectEdit({
      catalog,
      before: first.assembly,
      command: prefix(1),
      evaluate,
    });
    expect(settled.kind).toBe('settled');
    if (settled.kind !== 'settled') return;
    expect(settled.assembly.project).toEqual(second.assembly.project);
    expect(settled.fault).toBeUndefined();
    expect(settled.removedStaleActions).toBeUndefined();
  });

  it('refuses the whole edit when a later command reaches a locked owner', () => {
    const before = evaluate(
      applyProjectCommand(createCompleteFGProject(), catalog, {
        kind: 'ReplaceStartingReward',
        reward: createStartingRewardAddress('Underworld'),
        value: null,
      }),
    );
    const locked: ProjectCommand = {
      kind: 'ReplaceResourcePlacement',
      route,
      family: 'Pickaxe',
      value: { biomeKey: 'F', occurrenceId: goldenFOccurrenceId(1, 1) },
    };
    const settle = vi.spyOn(editSettlement, 'settleProjectEdit');
    const settled = settleProjectEdits({
      catalog,
      before,
      commands: [seeded(5), locked],
      evaluate,
    });
    expect(settled).toEqual({ kind: 'locked', command: locked, owner: expect.anything() });
    expect(settle).toHaveBeenCalledOnce();
  });

  it('reports the first fault of the edit', () => {
    const owner = createOccurrenceAddress(goldenFBiome, goldenFStartId);
    const first = { key: `first:${semanticAddressKey(owner)}`, owner };
    const second = { key: `second:${semanticAddressKey(owner)}`, owner };
    settleWith({ fault: first }, { fault: second });
    const settled = settleProjectEdits({
      catalog,
      before: evaluate(emptyProject()),
      commands: [seeded(5), prefix(1)],
      evaluate,
    });
    expect(settled.kind === 'settled' && settled.fault).toEqual(first);
  });

  it('merges each room’s and Hub’s removals in first-removal order', () => {
    const roomA = createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
    const roomB = createOccurrenceAddress(goldenFBiome, goldenFStartId);
    const hub = createHubDecisionAddress(createBiomeAddress('Surface', 'N'), 'hub');
    const rack = { kind: 'interactKeepsakeRack' } as const;
    const fountain = { kind: 'useFountain' } as const;
    const door = { exitKey: 'Left', occurrenceId: roomB.occurrenceId, gameName: 'F_Combat01' };
    const press = (rerollId: string) => ({ kind: 'reroll', rerollId, hubSlotKey: 'a' }) as const;
    settleWith(
      {
        removedStaleActions: [{ occurrence: roomA, actions: [rack] }],
        removedHubRerolls: [{ hub, rerolls: [press('1')] }],
      },
      {
        removedStaleActions: [
          { occurrence: roomB, actions: [rack] },
          { occurrence: roomA, actions: [fountain], doors: [door] },
        ],
        removedHubRerolls: [{ hub, rerolls: [press('2')] }],
      },
    );
    const settled = settleProjectEdits({
      catalog,
      before: evaluate(emptyProject()),
      commands: [seeded(5), prefix(1)],
      evaluate,
    });
    if (settled.kind !== 'settled') throw new Error('expected a settled edit');
    expect(settled.removedStaleActions).toEqual([
      { occurrence: roomA, actions: [rack, fountain], doors: [door] },
      { occurrence: roomB, actions: [rack] },
    ]);
    expect(settled.removedHubRerolls).toEqual([{ hub, rerolls: [press('1'), press('2')] }]);
  });

  it('keeps every observation a room lost across the edit, each replaced item once', () => {
    const room = createOccurrenceAddress(goldenFBiome, goldenFStartId);
    const rack = { kind: 'interactKeepsakeRack' } as const;
    const first = { item: createIncomingRewardAddress(goldenFBiome, goldenFStartId) };
    const second = {
      item: createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1)),
    };
    settleWith(
      { removedStaleActions: [{ occurrence: room, actions: [rack], discarded: [first] }] },
      { removedStaleActions: [{ occurrence: room, actions: [], discarded: [second, first] }] },
    );
    const settled = settleProjectEdits({
      catalog,
      before: evaluate(emptyProject()),
      commands: [seeded(5), prefix(1)],
      evaluate,
    });
    if (settled.kind !== 'settled') throw new Error('expected a settled edit');
    expect(settled.removedStaleActions).toEqual([
      { occurrence: room, actions: [rack], discarded: [first, second] },
    ]);
  });

  it('lets a later command’s contract error escape, keeping nothing', () => {
    const before = evaluate(emptyProject());
    expect(() =>
      settleProjectEdits({
        catalog,
        before,
        commands: [seeded(5), { ...seeded(6), route: createRouteAddress('Surface') }],
        evaluate,
      }),
    ).toThrow();
  });
});
