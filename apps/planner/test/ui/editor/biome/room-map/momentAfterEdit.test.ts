import { describe, expect, it } from 'vitest';

import type { RoomMoment } from '@planner/projections/timelineSequence';
import {
  momentAfterEdit,
  survivingMoment,
} from '@planner/ui/editor/biome/room-map/momentAfterEdit';

const event = (name: string, gap: number): RoomMoment => ({
  key: `event:${name}`,
  kind: 'event',
  label: name,
  caption: `At: ${name}`,
  gap,
  controls: [],
});
const row = (name: string, gap: number): RoomMoment => ({
  key: `action:${name}`,
  kind: 'action',
  label: name,
  caption: `After: ${name}`,
  gap,
  row: name,
  controls: [],
});
const doors: RoomMoment = {
  key: 'doorsOpened',
  kind: 'event',
  label: 'Doors opened',
  caption: 'At: Doors opened',
  controls: [],
};
const leave: RoomMoment = {
  key: 'leave',
  kind: 'event',
  label: 'Leave',
  caption: 'At: Leave',
  end: true,
  controls: [],
};

// Entered, cleared, two rows taken; the walk's frontier is after the second row (gap 2).
const before = [event('entered', 0), event('cleared', 0), row('a', 1), row('b', 2), doors, leave];

describe('the moment selected after an edit', () => {
  it('advances exactly one moment when a frontier pick makes the next one', () => {
    const after = [...before.slice(0, 4), row('c', 3), event('opened', 3), doors, leave];
    expect(
      momentAfterEdit(
        { before, at: { kind: 'gap', index: 2, moment: 'action:b' }, frontier: true },
        after,
      ),
    ).toBe('action:c');
    // From Now, the gap is the frontier's: the pick lands on its own row.
    expect(momentAfterEdit({ before, at: { kind: 'gap', index: 2 }, frontier: true }, after)).toBe(
      'action:c',
    );
  });

  it('lands on a frontier pick’s own new row past the new events it reaches', () => {
    // The collect lets the walk reach an encounter, which is drawn ahead of the collect's row.
    const after = [...before.slice(0, 4), event('encounter', 2), row('c', 3), doors, leave];
    expect(momentAfterEdit({ before, at: { kind: 'gap', index: 2 }, frontier: true }, after)).toBe(
      'action:c',
    );
    // A known moment between them keeps the one-moment step.
    const between = [...before.slice(0, 4), event('encounter', 2), doors, row('c', 3), leave];
    expect(
      momentAfterEdit({ before, at: { kind: 'gap', index: 2 }, frontier: true }, between),
    ).toBe('event:encounter');
  });

  it('stays on a repair made earlier in the room', () => {
    const after = [before[0]!, before[1]!, row('x', 1), row('a', 2), row('b', 3), doors, leave];
    expect(
      momentAfterEdit(
        { before, at: { kind: 'gap', index: 0, moment: 'event:cleared' }, frontier: false },
        after,
      ),
    ).toBe('event:cleared');
    // A row's verb replaced in place keeps that row.
    expect(
      momentAfterEdit({ before, at: { kind: 'row', rowKey: 'a' }, frontier: false }, before),
    ).toBe('action:a');
  });

  it('falls back to the nearest earlier moment when the edited one goes', () => {
    const after = [before[0]!, before[1]!, row('b', 1), doors, leave];
    expect(
      momentAfterEdit({ before, at: { kind: 'row', rowKey: 'a' }, frontier: false }, after),
    ).toBe('event:cleared');
    expect(survivingMoment(before, 'action:a', after)).toBe('event:cleared');
  });

  it('keeps the edited moment when its edit removes the next row', () => {
    const after = [before[0]!, before[1]!, row('a', 1), doors, leave];
    expect(
      momentAfterEdit({ before, at: { kind: 'row', rowKey: 'a' }, frontier: false }, after),
    ).toBe('action:a');
  });

  it('moves on onto a frontier row replaced under a new key', () => {
    const after = [before[0]!, before[1]!, row('a', 1), row('b2', 2), doors, leave];
    expect(
      momentAfterEdit({ before, at: { kind: 'row', rowKey: 'b' }, frontier: true }, after),
    ).toBe('action:b2');
  });
});
