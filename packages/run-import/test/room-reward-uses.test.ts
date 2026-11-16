import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { roomRewardUseCount } from '../src/vocabulary';
import type { RunRecordRoom } from '../src/run-record/model';

const room = (reward: RunRecordRoom['reward'], uses: Record<string, number>) =>
  ({ reward, uses }) as unknown as RunRecordRoom;

describe('a room reward counted by its record uses', () => {
  it('counts every reward type under its own name and each name its roles are used by', () => {
    for (const type of catalog.rewards.rewardTypes.values) {
      if (type.payloadDomain !== undefined) continue;
      expect(
        roomRewardUseCount(catalog, room({ type: type.gameName }, { [type.gameName]: 1 })),
      ).toBe(1);
      for (const role of type.acquisitionRoles.values) {
        if (role.resolution.kind !== 'fixed') continue;
        const name = role.resolution.acquisition.gameName;
        expect(roomRewardUseCount(catalog, room({ type: type.gameName }, { [name]: 2 }))).toBe(2);
      }
    }
  });

  it("counts a god's reward under its god, and leaves one naming no god uncounted", () => {
    expect(
      roomRewardUseCount(
        catalog,
        room({ type: 'Boon', lootName: 'ZeusUpgrade' }, { ZeusUpgrade: 1 }),
      ),
    ).toBe(1);
    expect(
      roomRewardUseCount(
        catalog,
        room(
          { type: 'BlindBoxLoot', lootName: 'HeraUpgrade' },
          { BlindBoxLoot: 1, HeraUpgrade: 1 },
        ),
      ),
    ).toBe(2);
    expect(roomRewardUseCount(catalog, room({ type: 'Boon' }, { ZeusUpgrade: 1 }))).toBeUndefined();
    expect(
      roomRewardUseCount(catalog, room({ type: 'Devotion' }, { ZeusUpgrade: 1 })),
    ).toBeUndefined();
    expect(roomRewardUseCount(catalog, room({ type: 'Boon', lootName: 'ZeusUpgrade' }, {}))).toBe(
      0,
    );
  });
});
