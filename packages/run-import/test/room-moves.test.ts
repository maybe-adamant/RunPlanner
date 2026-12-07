import { describe, expect, it } from 'vitest';

import {
  createBiomeAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRewardWheelAddress,
  type ProjectCommand,
} from '@run-planner/engine/authored-project';
import { chooseRoomSequence, drawsFit, roomSearchEntries, type RoomLeaf } from '../src/room-moves';

const room = createOccurrenceAddress(
  createBiomeAddress('Surface', 'O'),
  createOccurrenceId('O-r1'),
);
const wheel = createRewardWheelAddress(
  createBiomeAddress('Surface', 'O'),
  room.occurrenceId,
  'wheel1',
);
const pick = (pickedOfferIndex: number): ProjectCommand => ({
  kind: 'ReplaceRewardWheelPicked',
  wheel,
  pickedOfferIndex,
});

const count = (offerCount: number): ProjectCommand => ({
  kind: 'ReplaceRewardWheelOfferCount',
  wheel,
  offerCount,
});
const SINGLE = { offerCount: 1, pickedOfferIndex: 1 };
const LEFT = { offerCount: 2, pickedOfferIndex: 1 };
const RIGHT = { offerCount: 2, pickedOfferIndex: 2 };

const leaf = (overrides: Partial<RoomLeaf> & { readonly label: string }): RoomLeaf => ({
  steps: [{ op: 'apply', label: overrides.label, commands: [] }],
  nodes: [],
  checked: true,
  accepted: true,
  counted: true,
  uncounted: [],
  exitState: 'exit',
  visible: overrides.label,
  picks: {},
  ...overrides,
});

const quiet = { capped: false, reordered: new Set<string>() };

describe('the draws a store bracket leaves unknown', () => {
  const solutions = [
    [
      { storeKey: 'RunProgress', rewardType: 'Boon' },
      { storeKey: 'MetaProgress', rewardType: 'GiftDrop' },
    ],
  ];

  it('admits a multiset inside a solution', () => {
    expect(drawsFit([{ storeKey: 'MetaProgress', rewardType: 'GiftDrop' }], solutions)).toBe(true);
  });

  it('refuses a draw the saves never lost, and one drawn twice', () => {
    expect(drawsFit([{ storeKey: 'RunProgress', rewardType: 'MaxHealthDrop' }], solutions)).toBe(
      false,
    );
    expect(
      drawsFit(
        [
          { storeKey: 'RunProgress', rewardType: 'Boon' },
          { storeKey: 'RunProgress', rewardType: 'Boon' },
        ],
        solutions,
      ),
    ).toBe(false);
  });
});

describe('choosing the sequence a room search authors', () => {
  it('authors the first sequence the save accepts that does what the record counts', () => {
    const choice = chooseRoomSequence([
      leaf({ label: 'a', accepted: false }),
      leaf({ label: 'b', counted: false }),
      leaf({ label: 'c' }),
    ]);
    expect(choice?.chosen.visible).toBe('c');
    expect(choice?.resolved).toBe(true);
  });

  it('judges by the record alone when no save compares the room', () => {
    const choice = chooseRoomSequence([
      leaf({ label: 'a', checked: false, accepted: false, counted: false }),
      leaf({ label: 'b', checked: false, accepted: false }),
    ]);
    expect(choice).toMatchObject({ resolved: true, chosen: { visible: 'b' } });
  });

  it('stands in the first counted sequence when none fits, unresolved', () => {
    const choice = chooseRoomSequence([
      leaf({
        label: 'a',
        accepted: false,
        counted: false,
        uncounted: [{ area: 'shop', count: 1 }],
      }),
      leaf({ label: 'b', accepted: false }),
    ]);
    expect(choice).toMatchObject({ resolved: false, chosen: { visible: 'b' } });
    // The stand-in is an assumption, besides its next entry save's verdict.
    expect(roomSearchEntries(room, quiet, choice)).toEqual([
      { area: 'roomActionOrder', reason: 'assumption', address: room },
    ]);
  });

  it('reports a stand-in no save judges by the record counts it leaves undone', () => {
    const choice = chooseRoomSequence([
      leaf({
        label: 'a',
        checked: false,
        accepted: false,
        counted: false,
        uncounted: [
          { area: 'shop', count: 1 },
          { area: 'reward', count: 2 },
        ],
      }),
    ]);
    expect(choice?.resolved).toBe(false);
    expect(roomSearchEntries(room, quiet, choice)).toEqual([
      { area: 'shop', reason: 'assumption', address: room },
      { area: 'reward', reason: 'assumption', address: room, count: 2 },
    ]);
  });

  it('stands in the sequence leaving fewest counts undone besides presses, pressing nothing first', () => {
    const undone = (count: number, presses?: number): RoomLeaf['uncounted'] => [
      ...(count > 0 ? [{ area: 'shop' as const, count }] : []),
      ...(presses === undefined
        ? []
        : [{ area: 'reroll' as const, count: presses, presses: true as const }]),
    ];
    const standIn = (...leaves: RoomLeaf[]) => chooseRoomSequence(leaves)?.chosen.visible;
    const unresolved = { accepted: false, counted: false };
    // Pressing nothing does not outweigh a count left undone.
    expect(
      standIn(
        leaf({ label: 'free', ...unresolved, uncounted: undone(1) }),
        leaf({ label: 'pressed', ...unresolved, presses: 1, uncounted: undone(0, 1) }),
      ),
    ).toBe('pressed');
    // Leaving as much undone, the sequence pressing nothing stands in.
    expect(
      standIn(
        leaf({ label: 'pressed', ...unresolved, presses: 1, uncounted: undone(1) }),
        leaf({ label: 'free', ...unresolved, uncounted: undone(1, 1) }),
      ),
    ).toBe('free');
  });
});

describe('what a room search reports', () => {
  it('reports a wheel side the save cannot tell apart as an assumption', () => {
    const choice = chooseRoomSequence([
      leaf({ label: 'left', picks: { wheel1: LEFT } }),
      leaf({ label: 'right', picks: { wheel1: RIGHT } }),
    ]);
    expect(choice?.otherPlays.map((other) => other.visible)).toEqual(['right']);
    expect(roomSearchEntries(room, quiet, choice)).toEqual([
      {
        area: 'wheel',
        reason: 'assumption',
        address: wheel,
        applied: pick(1),
        alternatives: [pick(2)],
      },
    ]);
  });

  it("reports a wheel's offer count the save cannot tell apart with alternatives that apply to it", () => {
    // One offer chosen: each two-offer reading sets the count before its pick.
    const single = chooseRoomSequence([
      leaf({ label: 'single', picks: { wheel1: SINGLE } }),
      leaf({ label: 'left', picks: { wheel1: LEFT } }),
      leaf({ label: 'right', picks: { wheel1: RIGHT } }),
    ]);
    expect(single?.otherPlays.map((other) => other.visible)).toEqual(['left', 'right']);
    expect(roomSearchEntries(room, quiet, single)).toEqual([
      {
        area: 'wheel',
        reason: 'assumption',
        address: wheel,
        applied: count(1),
        alternatives: [count(2), pick(1), count(2), pick(2)],
      },
    ]);
    // Two offers chosen: the one-offer reading is its count alone.
    const right = chooseRoomSequence([
      leaf({ label: 'right', picks: { wheel1: RIGHT } }),
      leaf({ label: 'single', picks: { wheel1: SINGLE } }),
    ]);
    expect(roomSearchEntries(room, quiet, right)).toEqual([
      {
        area: 'wheel',
        reason: 'assumption',
        address: wheel,
        applied: pick(2),
        alternatives: [count(1)],
      },
    ]);
  });

  it('reports another exit state the save accepts as an assumption', () => {
    const choice = chooseRoomSequence([
      leaf({ label: 'a', exitState: 'x' }),
      leaf({ label: 'b', exitState: 'y' }),
    ]);
    expect(choice?.otherStates.map((other) => other.visible)).toEqual(['b']);
    expect(roomSearchEntries(room, quiet, choice)).toMatchObject([
      { area: 'roomActionOrder', reason: 'assumption', address: room },
    ]);
  });

  it('reports another play on the same sides the save cannot tell apart as an assumption', () => {
    const choice = chooseRoomSequence([
      leaf({ label: 'a', nodes: ['state'] }),
      leaf({ label: 'b', nodes: ['state'] }),
    ]);
    expect(choice?.otherPlays.map((other) => other.visible)).toEqual(['b']);
    // An order reaching the chosen state's outcome is no guess; the other play is.
    expect(roomSearchEntries(room, quiet, choice)).toEqual([
      { area: 'roomActionOrder', reason: 'assumption', address: room },
    ]);
  });

  it('reports a capped search, and an order another path reached the same state in with another outcome', () => {
    const choice = chooseRoomSequence([leaf({ label: 'a', nodes: ['state'] })]);
    expect(
      roomSearchEntries(room, { capped: true, reordered: new Set(['state']) }, choice),
    ).toEqual([
      { area: 'roomActionOrder', reason: 'searchCapped', address: room },
      { area: 'roomActionOrder', reason: 'assumption', address: room },
    ]);
  });

  it('reports nothing for one fitting sequence', () => {
    expect(roomSearchEntries(room, quiet, chooseRoomSequence([leaf({ label: 'a' })]))).toEqual([]);
  });
});
