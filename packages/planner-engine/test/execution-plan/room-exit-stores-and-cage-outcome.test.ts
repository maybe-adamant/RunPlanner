import { describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import { semanticAddressKey, type ProjectDocument } from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { loadUnderworldFGHCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { createCompleteFGProject } from '@run-planner/test-fixtures/underworld';
import { createFreshFileRouteProject } from '@run-planner/test-fixtures/fresh-file';

import { assembleExecutionProduct } from '../../src/execution-plan/assembler';
import { compileExecutionPlan } from '../../src/execution-plan/compiler';
import type { ExecutionPlan } from '../../src/execution-plan/model';
import { underworldFCutEndProject } from './support/plan-end-switch-fixtures';

function publish(project: ProjectDocument): ExecutionPlan {
  return compileExecutionPlan({
    product: assembleExecutionProduct({
      assembly: simulateProjectAssembly(catalog, project),
      catalog,
    }),
  });
}

function compared(plan: ExecutionPlan, name: string) {
  return plan.rewardStoreComparison.find((store) => store.name === name)?.rewardTypes;
}

describe('reward store comparison', () => {
  it('names each store once per plan with the reward types both sides count alike', () => {
    const plan = publish(createCompleteFGProject());
    expect(plan.rewardStoreComparison.map((store) => store.name)).not.toContain('Secrets');
    const declared = catalog.rewards.stores.byKey.RunProgress!.entries.map(
      (entry) => entry.rewardType,
    );
    expect(compared(plan, 'RunProgress')).toEqual([...new Set(declared)].sort());
    for (const store of plan.rewardStoreComparison) {
      expect(store.rewardTypes.length).toBeGreaterThan(0);
      expect(store.rewardTypes).toEqual([...store.rewardTypes].sort());
    }
    // No room carries its own store fact: every exit compares the plan's stores.
    expect(JSON.stringify(plan.occurrences)).not.toContain('"rewardStores","stores"');
  });

  it('leaves a store type declared for another route out of the comparison', () => {
    // MetaProgress declares its MetaCurrencyDrop entries for the Fresh File route only.
    expect(compared(publish(createCompleteFGProject()), 'MetaProgress')).not.toContain(
      'MetaCurrencyDrop',
    );
    expect(compared(publish(createFreshFileRouteProject()), 'MetaProgress')).toContain(
      'MetaCurrencyDrop',
    );
  });

  it('publishes the same comparison for a plan that ends early; its end room opens its doors', () => {
    const plan = publish(underworldFCutEndProject());
    const complete = publish(createCompleteFGProject());
    expect(plan.rewardStoreComparison).toEqual(complete.rewardStoreComparison);
    const end = plan.occurrences.find((occurrence) => occurrence.id === 'golden-f-b5-e1')!;
    // Its doors draw as in the full plan, so its exit's stores are the same frame.
    expect(end.doors).toEqual(
      complete.occurrences.find((occurrence) => occurrence.id === 'golden-f-b5-e1')!.doors,
    );
    expect(end.diagnostics?.beforeRoomExit).toEqual(
      complete.occurrences.find((occurrence) => occurrence.id === 'golden-f-b5-e1')!.diagnostics
        ?.beforeRoomExit,
    );
  });
});

describe('Fields cage count outcome', () => {
  it('publishes every Fields batch’s authored roll outcome, with or without a Fields target', () => {
    const project = loadUnderworldFGHCheckpoint();
    const plan = publish(project);
    const authored = new Map(
      project.route.biomes.flatMap((biome) =>
        (biome.topology?.decisions ?? []).flatMap((decision) =>
          decision.kind !== 'exit' ||
          decision.source.kind !== 'occurrence' ||
          decision.normal.batchState === null
            ? []
            : [
                [
                  decision.source.occurrenceId as string,
                  decision.normal.batchState.cageOutcome,
                ] as const,
              ],
        ),
      ),
    );
    let fieldsBatches = 0;
    for (const occurrence of plan.occurrences) {
      if (occurrence.doors.kind !== 'batch') continue;
      if (!authored.has(occurrence.id)) {
        expect(occurrence.doors).not.toHaveProperty('cageCountOutcome');
        continue;
      }
      fieldsBatches += 1;
      expect(occurrence.doors.cageCountOutcome).toBe(authored.get(occurrence.id));
    }
    expect(fieldsBatches).toBeGreaterThan(0);
  });

  it('publishes the roll of an exit into a miniboss and the Bridge, and checks its counter there', () => {
    // As in run 1069: at depth 4 a Max is required while the counter is under the
    // ceiling, so the exit rolls Max although no door carries cages.
    const plan = publish(loadUnderworldFGHCheckpoint());
    const exit = plan.occurrences.find((occurrence) => occurrence.id === 'golden-h-combat09')!;
    expect(exit.doors.kind === 'batch' && exit.doors.targets.map((t) => t.room.gameName)).toEqual([
      'H_MiniBoss01',
      'H_Bridge01',
    ]);
    expect(exit.doors).toMatchObject({ cageCountOutcome: 'max' });
    expect(exit.diagnostics?.roomEntered?.counters.fieldsMaxDoorsRolled).toBe(0);
    expect(exit.diagnostics?.beforeRoomExit?.counters.fieldsMaxDoorsRolled).toBe(1);
    expect(exit.roomExitConformance?.facts).toContainEqual({ kind: 'fieldsMaxDoorsRolled' });
  });

  it('checks the counter only where the room’s own doors roll it', () => {
    const plan = publish(loadUnderworldFGHCheckpoint());
    for (const occurrence of plan.occurrences) {
      const rolls =
        occurrence.doors.kind === 'batch' && occurrence.doors.cageCountOutcome !== undefined;
      const checked =
        occurrence.roomExitConformance?.facts.some(
          (fact) => fact.kind === 'fieldsMaxDoorsRolled',
        ) ?? false;
      expect(checked, occurrence.id).toBe(rolls && occurrence.roomExitConformance !== undefined);
    }
    // A Preboss takeover's doors roll no planned count, so its exit checks none.
    const takeover = plan.occurrences.find((occurrence) => occurrence.id === 'golden-h-combat05')!;
    expect(takeover.doors).not.toHaveProperty('cageCountOutcome');
  });
});

describe('fixed door store', () => {
  it('publishes the authored store of every rolling boss door and none where the door does not roll', () => {
    const project = loadUnderworldFGHCheckpoint();
    const plan = publish(project);
    const authored = new Map(
      project.route.biomes.flatMap((biome) =>
        (biome.topology?.fixedRoomLinks ?? []).map(
          (link) => [link.sourceOccurrenceId as string, link.rewardStoreKey] as const,
        ),
      ),
    );
    const fixed = plan.occurrences.filter(
      (occurrence) => occurrence.doors.kind === 'fixed' && authored.has(occurrence.id),
    );
    const stores = fixed.map((occurrence) => [
      occurrence.doors.kind === 'fixed' ? occurrence.doors.target.gameName : undefined,
      occurrence.doors.kind === 'fixed' ? occurrence.doors.resolvedSharedRewardStoreKey : undefined,
    ]);
    // G's boss door rolls (RoomLogic.lua:3880); F's boss and H's pinned boss, and every
    // Postboss link, carry none.
    expect(stores).toContainEqual(['G_Boss01', authored.get('golden-g-preboss-shop')]);
    expect(authored.get('golden-g-preboss-shop')).toBeDefined();
    for (const [gameName, store] of stores)
      if (gameName !== 'G_Boss01') expect(store, gameName).toBeUndefined();
  });
});

describe('room-exit store tally and run history', () => {
  const project = loadUnderworldFGHCheckpoint();
  const assembly = simulateProjectAssembly(catalog, project);
  const plan = compileExecutionPlan({ product: assembleExecutionProduct({ assembly, catalog }) });
  const snapshots = new Map(
    assembly.evaluation.route.biomes.flatMap((biome) =>
      'rewards' in biome
        ? biome.rewards.runStateSnapshots.map(
            (snapshot) => [semanticAddressKey(snapshot.owner), snapshot] as const,
          )
        : [],
    ),
  );
  const exits = plan.occurrences.flatMap((occurrence) =>
    occurrence.diagnostics?.beforeRoomExit === undefined
      ? []
      : [{ occurrence, frame: occurrence.diagnostics.beforeRoomExit }],
  );

  it('checks the tally at every exit, as the store controller counts it there', () => {
    expect(exits.length).toBeGreaterThan(0);
    for (const { occurrence, frame } of exits) {
      const controller = snapshots.get(frame.owner)!.rewardStoreController;
      expect(frame.rewardStoreTally, occurrence.id).toEqual({
        counted: controller.enteredStoreCount,
        meta: controller.enteredMetaStoreCount,
      });
      expect(occurrence.roomExitConformance?.facts, occurrence.id).toContainEqual({
        kind: 'rewardStoreTally',
      });
    }
    // The run counts MetaProgress rooms, and G's boss counts with its door's store.
    expect(exits.some(({ frame }) => frame.rewardStoreTally.meta > 0)).toBe(true);
    const boss = exits.find(({ occurrence }) => occurrence.gameName === 'G_Boss01')!;
    const preboss = exits.find(
      ({ occurrence }) =>
        occurrence.doors.kind === 'fixed' && occurrence.doors.target.id === boss.occurrence.id,
    )!;
    expect(boss.frame.rewardStoreTally.counted).toBe(preboss.frame.rewardStoreTally.counted + 1);
  });

  it('checks the run records at the keys requirements read, zero included', () => {
    for (const { occurrence, frame } of exits) {
      const history = snapshots.get(frame.owner)!.runHistory;
      expect(occurrence.roomExitConformance?.facts, occurrence.id).toContainEqual({
        kind: 'runHistory',
      });
      for (const record of ['lootTypeHistory', 'useRecord', 'biomeUseRecord'] as const)
        for (const [key, count] of Object.entries(frame.runHistory[record]))
          expect(count, `${occurrence.id} ${record}.${key}`).toBe(history[record][key] ?? 0);
    }
    const keys = exits[0]!.frame.runHistory;
    // Gods and the Hammer gate offers by LootTypeHistory; the Hex by UseRecord; Hermes,
    // his Shop item and Talents by BiomeUseRecord.
    expect(Object.keys(keys.lootTypeHistory)).toEqual(
      expect.arrayContaining(['ZeusUpgrade', 'HermesUpgrade', 'WeaponUpgrade']),
    );
    expect(Object.keys(keys.useRecord)).toEqual(['SpellDrop']);
    expect(Object.keys(keys.biomeUseRecord)).toEqual([
      'HermesUpgrade',
      'ShopHermesUpgrade',
      'TalentDrop',
    ]);
  });
});
