import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createIncomingRewardAddress,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  seaStarDuplicateSiteKey,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { loadUnderworldFGHICheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { goldenFBiome, goldenFOccurrenceId } from '@run-planner/test-fixtures/underworld';

import type { ProgressiveRoomHistoryViews } from '../../../../../src/simulation/history';
import { materializeAuthoredRoom } from '../../../../../src/simulation/materialization/rooms/assemble';
import type { AcquisitionRoleFrontier } from '../../../../../src/simulation/rewards/acquisition/contracts';
import type { BiomeRewardSnapshot } from '../../../../../src/simulation/rewards/biome/evaluation-contract';
import { settleAuthoredAcquisitionSite } from '../../../../../src/simulation/rewards/biome/generation/authored-site-settlement';
import { initializeTestRewardBranch } from '../../../../support/arcana-fear';
import { ordinaryPositionFor } from '../../../../support/route-position';

describe('a Sea Star copy judged at its own row', () => {
  const occurrenceId = goldenFOccurrenceId(1, 1);
  const source = createAcquisitionRoleAddress(
    createIncomingRewardAddress(goldenFBiome, occurrenceId),
    'self',
  );
  const siteKey = seaStarDuplicateSiteKey(source);
  const project = applyProjectCommand(loadUnderworldFGHICheckpoint(), catalog, {
    kind: 'ReplaceSeaStarResult',
    acquisition: source,
    procced: true,
  });
  const plan = project.route.biomes.find((biome) => biome.biomeKey === 'F')!;
  const occurrence = plan.topology!.occurrences.find(
    (candidate) => candidate.occurrenceId === occurrenceId,
  )!;
  const declaration = catalog.rooms.byKey[occurrence.gameName]!;
  const room = materializeAuthoredRoom({
    catalog,
    biome: goldenFBiome,
    topology: plan.topology!,
    routePosition: ordinaryPositionFor(catalog, goldenFBiome),
    room: declaration,
    occurrence,
    role: 'ordinary',
    entered: true,
    loadout: project.route.loadout,
  });
  const branch = initializeTestRewardBranch();
  const settle = (seaStarSourceFrontier?: AcquisitionRoleFrontier) =>
    settleAuthoredAcquisitionSite({
      catalog,
      snapshot: { decisions: [] } as unknown as BiomeRewardSnapshot,
      room,
      declaration,
      roomView: {} as ProgressiveRoomHistoryViews,
      sourceBranch: branch,
      historySequence: 1,
      authoredSeaStarDuplicateSiteKeys: new Set([siteKey]),
      onlyEntry: { siteKey, entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY },
      completeShopAfterOrder: true,
      ...(seaStarSourceFrontier === undefined ? {} : { seaStarSourceFrontier }),
    });
  const frontier = (beforeRole: AcquisitionRoleFrontier['beforeRole']) =>
    ({
      address: source,
      beforeRole,
      source: { origin: source.owner },
      lifecyclePoint: 'roomRewardPickup',
    }) as unknown as AcquisitionRoleFrontier;

  it.each([
    ['whose source the walk never settled', undefined],
    ['whose source role the walk never reached', frontier(undefined)],
  ])('refuses a copy %s and settles nothing', (_, sourceFrontier) => {
    expect(room.acquisitionSites[siteKey]).toBeDefined();
    const settled = settle(sourceFrontier);
    expect(settled.branch).toBe(branch);
    expect(settled.emissions.acquisitionRoleFrontiers).toEqual([]);
    expect(settled.emissions.findings.map((entry) => entry.finding)).toEqual([
      expect.objectContaining({
        code: 'seaStarDuplicationUnavailable',
        origin: source,
        evidence: { reason: 'sourceFrontierNotReached' },
      }),
    ]);
  });

  it("refuses to judge a copy from another role's frontier", () => {
    const other = createAcquisitionRoleAddress(
      createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(2, 1)),
      'self',
    );
    expect(semanticAddressKey(other)).not.toBe(semanticAddressKey(source));
    expect(() =>
      settle({ ...frontier(branch), address: other } as AcquisitionRoleFrontier),
    ).toThrow(/foreign source role/);
  });
});
