import { describe, expect, it } from 'vitest';

import type { RunRecordRoom, RunRecordWheel } from '../src/run-record';
import { wheelReadings } from '../src/wheels';
import { fixture } from './support/run-import';

const SINGLE = { offers: 1, picked: 1 };
const LEFT = { offers: 2, picked: 1 };
const RIGHT = { offers: 2, picked: 2 };

describe("reading a ship's wheel offers and sides from its use record", () => {
  // A recorded Ship room, its wheels and wheel uses replaced.
  const shipRoom = (
    wheels: readonly Omit<RunRecordWheel, 'picked'>[],
    uses: Readonly<Record<string, number>>,
  ): RunRecordRoom => {
    const room = fixture('dream').rooms[25]!;
    const others = Object.fromEntries(
      Object.entries(room.uses).filter(([name]) => !name.startsWith('ShipsSteeringWheel')),
    );
    return {
      ...room,
      uses: { ...others, ...uses },
      wheels: wheels.map((wheel) => ({ ...wheel, picked: { type: 'MaxManaDrop' } })),
    };
  };

  it('spreads one single and one Left use over two wheels, either wheel the single one', () => {
    // The record states neither wheel's offers when a room mixes one- and two-offer wheels.
    const room = shipRoom([{ store: 'MetaProgress' }, { store: 'RunProgress' }], {
      ShipsSteeringWheel: 1,
      ShipsSteeringWheelLeft: 1,
    });
    expect(wheelReadings(room)).toEqual([
      [SINGLE, LEFT],
      [LEFT, SINGLE],
    ]);
  });

  it('spreads single, Left and Right uses over three wheels', () => {
    const room = shipRoom(
      [{ store: 'RunProgress' }, { store: 'RunProgress' }, { store: 'MetaProgress' }],
      { ShipsSteeringWheel: 1, ShipsSteeringWheelLeft: 1, ShipsSteeringWheelRight: 1 },
    );
    expect(wheelReadings(room)).toEqual([
      [SINGLE, LEFT, RIGHT],
      [SINGLE, RIGHT, LEFT],
      [LEFT, SINGLE, RIGHT],
      [LEFT, RIGHT, SINGLE],
      [RIGHT, SINGLE, LEFT],
      [RIGHT, LEFT, SINGLE],
    ]);
  });

  it('splits the Left and Right uses of two-offer wheels, the Left picks first in setup order first', () => {
    const twoOffers = (count: number, left: number) =>
      wheelReadings(
        shipRoom(
          Array.from({ length: count }, () => ({ store: 'RunProgress', offers: 2 as const })),
          { ShipsSteeringWheelLeft: left, ShipsSteeringWheelRight: count - left },
        ),
      );
    expect(twoOffers(2, 1)).toEqual([
      [LEFT, RIGHT],
      [RIGHT, LEFT],
    ]);
    expect(twoOffers(3, 1)).toEqual([
      [LEFT, RIGHT, RIGHT],
      [RIGHT, LEFT, RIGHT],
      [RIGHT, RIGHT, LEFT],
    ]);
    expect(twoOffers(3, 2)).toEqual([
      [LEFT, LEFT, RIGHT],
      [LEFT, RIGHT, LEFT],
      [RIGHT, LEFT, LEFT],
    ]);
  });

  it('leaves a room whose record states each wheel to the record', () => {
    const room = shipRoom(
      [
        { store: 'MetaProgress', offers: 1 },
        { store: 'RunProgress', offers: 2, side: 'left' },
      ],
      { ShipsSteeringWheel: 1, ShipsSteeringWheelLeft: 1 },
    );
    expect(room.wheels?.map((wheel) => wheel.offers)).toEqual([1, 2]);
    expect(wheelReadings(room)).toBeUndefined();
  });
});
