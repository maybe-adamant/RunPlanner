import { describe, expect, it } from 'vitest';

import { doorChipsAt, type DoorChip } from '@planner/ui/editor/biome/doorSummary';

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
