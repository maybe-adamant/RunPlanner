import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createIncomingRewardAddress,
  createRoomActionAddress,
  createTraitOfferAddress,
  createOccurrenceId,
  roomActionKey,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { assembleExecutionProduct } from '@run-planner/engine/execution-plan';
import { loadSurfaceNOCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';

/**
 * A Trial publishes its pair in stored order and the god its Timeline takes
 * beside it; its guide shows only the entry pickup the plan takes. The
 * checkpoint's Trial pairs Ares, taken, with Hephaestus.
 */
const oBiome = createBiomeAddress('Surface', 'O');
const devotionId = createOccurrenceId('surface-o-devotion');
const reward = createIncomingRewardAddress(oBiome, devotionId);
const pickup = (acquisitionRole: string): RoomActionReference => ({
  kind: 'interactIncomingReward',
  producerPoint: 'beforeCombat',
  acquisitionRole,
});
const actionOf = (reference: RoomActionReference) =>
  createRoomActionAddress(oBiome, devotionId, roomActionKey(reference));

function trialRoom(project: ProjectDocument) {
  const product = assembleExecutionProduct({
    assembly: simulateProjectAssembly(catalog, project),
    catalog,
  });
  const room = product.occurrences.find((occurrence) => occurrence.gameName === 'O_Devotion01');
  if (room === undefined) throw new Error('the Trial room is not published');
  return room;
}

function screensOf(project: ProjectDocument) {
  const plan = project.route.biomes.find((biome) => biome.biomeKey === 'O')!;
  const state = plan.topology!.occurrences.find(
    (occurrence) => occurrence.occurrenceId === devotionId,
  )!.state;
  if ((state.kind !== 'fixed' && state.kind !== 'counted') || state.reward == null)
    throw new Error('Trial room lost its reward');
  return state.reward.traitOffersByAcquisitionRole;
}

const guideRows = (room: ReturnType<typeof trialRoom>) =>
  room.roomGuide
    .filter((row) => row.subject.kind === 'reward' && row.subject.rewardType === 'Devotion')
    .map((row) => ({
      key: row.key,
      god: row.subject.kind === 'reward' ? row.subject.source : undefined,
      taken: row.transactionOwner !== undefined,
    }));

describe('a Trial on the plan wire', () => {
  it('publishes its pair, the god it takes, and only that entry pickup', () => {
    const room = trialRoom(loadSurfaceNOCheckpoint());
    expect(room.overview.incomingReward?.gods).toEqual(['AresUpgrade', 'HephaestusUpgrade']);
    expect(room.overview.incomingReward?.source).toBeUndefined();
    expect(room.overview.takenGod).toBe('AresUpgrade');
    expect(guideRows(room)).toEqual([
      { key: roomActionKey(pickup('lootA')), god: 'AresUpgrade', taken: true },
      {
        key: roomActionKey({
          kind: 'interactIncomingReward',
          producerPoint: 'afterCombat',
          acquisitionRole: 'remainingGod',
        }),
        god: 'HephaestusUpgrade',
        taken: true,
      },
    ]);
  });

  it('keeps the pair in stored order when the Timeline takes the other god', () => {
    const before = loadSurfaceNOCheckpoint();
    const screens = screensOf(before);
    // Take Hephaestus on entry with his screen; Ares remains with his.
    let project = applyProjectCommand(before, catalog, {
      kind: 'RemoveRoomAction',
      action: actionOf(pickup('lootA')),
    });
    project = applyProjectCommand(project, catalog, {
      kind: 'InsertRoomAction',
      action: actionOf(pickup('lootB')),
      reference: pickup('lootB'),
      index: 0,
    });
    for (const [role, value] of [
      ['lootB', screens.remainingGod],
      ['remainingGod', screens.lootA],
    ] as const) {
      if (value == null) throw new Error(`the checkpoint holds no screen for ${role}`);
      project = applyProjectCommand(project, catalog, {
        kind: 'ReplaceTraitOffer',
        trait: createTraitOfferAddress(reward, role),
        value,
      });
    }
    const room = trialRoom(project);
    expect(room.overview.incomingReward?.gods).toEqual(['AresUpgrade', 'HephaestusUpgrade']);
    expect(room.overview.takenGod).toBe('HephaestusUpgrade');
    expect(guideRows(room).map(({ god, taken }) => [god, taken])).toEqual([
      ['HephaestusUpgrade', true],
      ['AresUpgrade', true],
    ]);
  });
});
