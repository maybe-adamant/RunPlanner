import { catalog } from '@run-planner/hades2-catalog';
import { applyProjectCommand, createRouteAddress } from '@run-planner/engine/authored-project';
import { describe, expect, it } from 'vitest';

import type {
  WorkspaceDoorContract,
  WorkspaceInteractionCatalog,
  WorkspaceNode,
} from '@planner/projections/structured-workspace';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import {
  batchDoorChips,
  doorChipArt,
  doorChipName,
  doorChipsAt,
  fixedDestinationChip,
  type DoorChip,
} from '@planner/ui/editor/biome/doorSummary';
import { batchLeaveOptions } from '@planner/ui/editor/biome/leaveOptions';
import {
  authorLegalTraitOffers,
  collectTestRequiredItems,
  stockTestProject,
} from '@run-planner/test-fixtures/shared';
import { createGoldenFGHProject } from '@run-planner/test-fixtures/underworld';
import {
  projectStructuredWorkspaceFixture,
  requireWorkspaceBiome,
} from '@planner-test/fixtures/structuredWorkspace';

describe('door chips at a press', () => {
  it('keeps a door reward shown without a drawn offer, such as a Clockwork countdown', () => {
    const chip: DoorChip = {
      key: 'exit1',
      label: 'Door 1',
      rewards: ['countdown.png'],
      fixedRewards: ['countdown.png'],
    };
    const [after] = doorChipsAt([chip], [{ exitKey: 'exit1', rewards: [null] }]);
    expect(after?.rewards).toEqual(['countdown.png']);
  });

  it("keeps the Onion on the reward Forfeit takes, by that reward's place", () => {
    const chip: DoorChip = {
      key: 'exit1',
      label: 'Door 1',
      rewards: ['hermes.png', 'heart.png'],
      onionReward: 0,
    };
    const [after] = doorChipsAt(
      [chip],
      [
        {
          exitKey: 'exit1',
          rewards: [{ rewardType: 'HermesUpgrade' }, { rewardType: 'MaxHealthDrop' }],
        },
      ],
    );
    expect(after?.onionReward).toBe(0);
  });

  it('drops a drawn reward the press leaves unset', () => {
    const chip: DoorChip = { key: 'exit1', label: 'Door 1', rewards: ['boon.png'] };
    const [after] = doorChipsAt([chip], [{ exitKey: 'exit1', rewards: [null] }]);
    expect(after?.rewards).toEqual([]);
  });
});

describe('fixed continuation chips', () => {
  it("draws a Boss's forced drop over its door's empty rewards", () => {
    const door = {
      offerRewardSurface: { visibility: 'visible', rewards: [] },
      preview: { kind: 'rewards', hiddenInGame: false, forcedRewardType: 'MixerFBossDrop' },
    } as unknown as WorkspaceDoorContract;
    const chip = fixedDestinationChip({
      kind: 'room',
      label: 'Hecate',
      roomIcon: { kind: 'boss', biomeKey: 'F' },
      door,
    });
    expect(doorChipArt(chip!)).toEqual({ kind: 'art', icons: [rewardIcon('MixerFBossDrop')] });
  });
});

describe('the Onion on door chips', () => {
  it('names the door into the Fields room Forfeit takes from and marks its cage', () => {
    const project = stockTestProject(
      collectTestRequiredItems(
        authorLegalTraitOffers(
          collectTestRequiredItems(
            applyProjectCommand(createGoldenFGHProject(), catalog, {
              kind: 'ReplaceFearVowRank',
              route: createRouteAddress('Underworld'),
              vowKey: 'BoonSkipShrineUpgrade',
              rank: 1,
            }),
          ),
        ),
      ),
    );
    const batch = requireWorkspaceBiome(
      projectStructuredWorkspaceFixture(project).workspace,
      'H',
    ).nodes.find(
      (node: WorkspaceNode) =>
        (node.kind === 'ordinaryBatch' || node.kind === 'mixedBatch') &&
        node.targets.some((target) => target.door.room.occurrenceId === 'golden-h-combat09'),
    );
    if (batch?.kind !== 'ordinaryBatch' && batch?.kind !== 'mixedBatch')
      throw new Error('no doors into the Fields room');
    const chips = batchDoorChips(batch);
    const fields = chips.find((chip) => chip.cages === true);
    // Forfeit takes the first cage's Hermes, not the door's last reward.
    expect(fields?.rewards).toHaveLength(2);
    expect(fields?.onionReward).toBe(0);
    const leave = batchLeaveOptions({
      interactions: { exitSelections: new Map() } as unknown as WorkspaceInteractionCatalog,
      node: batch,
    }).options.find((option) => option.key === fields?.key);
    expect(leave?.chip?.onionReward).toBe(0);
    expect(doorChipName(fields!)).toContain('Taken by the Vow of Forfeit');
    for (const other of chips.filter((chip) => chip !== fields))
      expect(doorChipName(other)).not.toContain('Forfeit');
  });
});
