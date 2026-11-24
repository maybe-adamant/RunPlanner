import { describe, expect, it } from 'vitest';

import type {
  WorkspaceDoorContract,
  WorkspaceDoorReward,
} from '@planner/projections/structured-workspace';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import {
  doorChipArt,
  doorChipsAt,
  fixedDestinationChip,
  type DoorChip,
} from '@planner/ui/editor/biome/doorSummary';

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

  it('drops a drawn reward the press leaves unset', () => {
    const chip: DoorChip = { key: 'exit1', label: 'Door 1', rewards: ['boon.png'] };
    const [after] = doorChipsAt([chip], [{ exitKey: 'exit1', rewards: [null] }]);
    expect(after?.rewards).toEqual([]);
  });
});

describe('fixed continuation chips', () => {
  it("draws a fixed room's door rewards where its preview shows rewards", () => {
    const shop = { offer: null, rewardType: 'Shop' } as unknown as WorkspaceDoorReward;
    const door = {
      offerRewardSurface: { visibility: 'visible', rewards: [shop] },
      preview: { kind: 'rewards', hiddenInGame: false },
    } as unknown as WorkspaceDoorContract;
    const chip = fixedDestinationChip({
      kind: 'room',
      label: 'Shop',
      roomIcon: { kind: 'shop' },
      door,
    });
    expect(chip).toMatchObject({ key: 'fixed', doorIndex: 1, rewards: [rewardIcon('Shop')] });
    expect(doorChipArt(chip!)).toEqual({ kind: 'art', icons: [rewardIcon('Shop')] });
  });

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
