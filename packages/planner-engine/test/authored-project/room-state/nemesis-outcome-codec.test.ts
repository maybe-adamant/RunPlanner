import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';

import { decodeNemesisRandomEventOutcome } from '../../../src/authored-project/room-state/decoding/nemesis-outcome-codec';

describe('Nemesis outcome decoder', () => {
  it('preserves each closed response path', () => {
    expect(
      decodeNemesisRandomEventOutcome(
        { kind: 'goldTrade', response: 'accept' },
        catalog,
        '$.event',
      ),
    ).toEqual({
      kind: 'goldTrade',
      response: 'accept',
    });
    expect(() =>
      decodeNemesisRandomEventOutcome({ kind: 'goldTrade', response: 'later' }, catalog, '$.event'),
    ).toThrow('$.event.response: must be null, accept or decline');
    expect(
      decodeNemesisRandomEventOutcome(
        { kind: 'traitTrade', traitKey: null, response: 'decline' },
        catalog,
        '$.event',
      ),
    ).toEqual({ kind: 'traitTrade', traitKey: null, response: 'decline' });
  });

  it('keeps an unanswered trade response or contest result', () => {
    expect(
      decodeNemesisRandomEventOutcome({ kind: 'damageTrade', response: null }, catalog, '$.event'),
    ).toEqual({ kind: 'damageTrade', response: null });
    expect(
      decodeNemesisRandomEventOutcome({ kind: 'damageContest', result: null }, catalog, '$.event'),
    ).toEqual({ kind: 'damageContest', result: null });
    expect(() =>
      decodeNemesisRandomEventOutcome({ kind: 'damageContest', result: 'tie' }, catalog, '$.event'),
    ).toThrow('$.event.result: must be null, success or failure');
  });
});
