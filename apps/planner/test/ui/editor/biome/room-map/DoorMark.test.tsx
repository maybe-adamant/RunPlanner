// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { DoorMarkFace } from '@planner/ui/editor/biome/room-map/DoorMark';
import type { DoorChip } from '@planner/ui/editor/biome/doorSummary';
import { DoorChipFace } from '@planner/ui/editor/biome/DecisionWorkbench';
import { doorArrowArtwork } from '@planner/ui/artwork/door-arrows/doorArrowArtwork';
import { clockworkCountdownArtwork } from '@planner/ui/artwork/clockwork/clockworkCountdownArtwork';
import { rewardIcon } from '@planner/ui/artwork/rewardIcon';
import { roomKindIcon } from '@planner/ui/editor/biome/roomIcon';

afterEach(() => cleanup());

const chip = (overrides: Partial<DoorChip> = {}): DoorChip => ({
  key: 'exit1',
  label: 'Door 1',
  roomIcon: { kind: 'combat', biomeKey: 'F' },
  roomNumber: '07',
  rewards: ['boon.png'],
  preview: { kind: 'rewards', hiddenInGame: false },
  ...overrides,
});

function noNumber(): DoorChip {
  const { roomNumber: _number, ...rest } = chip();
  void _number;
  return rest;
}

function noPreview(overrides: Partial<DoorChip> = {}): DoorChip {
  const { preview: _preview, ...rest } = chip(overrides);
  void _preview;
  return rest;
}

const combatIcon = roomKindIcon({ kind: 'combat', biomeKey: 'F' });

function face(door: DoorChip | undefined, open: boolean, number?: number | string) {
  const { container } = render(<DoorMarkFace chip={door} number={number} open={open} />);
  return {
    rewards: [...container.querySelectorAll('.room-map-door-face img')].map((icon) =>
      icon.getAttribute('src'),
    ),
    badge: container.querySelector('.room-map-door-room'),
    number: container.querySelector('.room-map-door-number')?.textContent,
  };
}

describe('door mark face', () => {
  it('holds an open door’s reward in its ring, its room kind alone on the corner and its number under it', () => {
    const { rewards, badge, number } = face(chip(), true, 2);
    expect(rewards).toEqual(['boon.png']);
    expect(badge?.querySelector('img')?.getAttribute('src')).toBe(combatIcon);
    expect(badge?.textContent).toBe('');
    expect(number).toBe('2');
  });

  it('shows a named room by its icon on the corner', () => {
    const { badge } = face({ ...noNumber(), roomIcon: { kind: 'shop' } }, true);
    expect(badge?.querySelector('img')).not.toBeNull();
  });

  it('keeps a shut door’s ring empty with its room on the corner', () => {
    const { rewards, badge } = face(chip(), false);
    expect(rewards).toEqual([]);
    expect(badge?.querySelector('img')?.getAttribute('src')).toBe(combatIcon);
  });
});

describe('Fields door mark', () => {
  function cagesIn(rewards: readonly string[], onionReward: number) {
    const { container } = render(
      <DoorMarkFace
        chip={chip({
          cages: true,
          rewards,
          preview: { kind: 'rewards', hiddenInGame: false, onion: true },
          onionReward,
        })}
        number={1}
        open
      />,
    );
    const rings = container.querySelectorAll('.room-map-door-cages');
    return {
      rings: rings.length,
      faces: container.querySelectorAll('.room-map-door-face').length,
      count: rings[0]?.getAttribute('data-count') ?? undefined,
      cages: [...(rings[0]?.children ?? [])].map((cage) => ({
        reward: (cage.matches('img') ? cage : cage.querySelector('.onion-host-icon'))?.getAttribute(
          'src',
        ),
        onion: cage.querySelector('.onion-mark') !== null,
      })),
    };
  }

  it.each([
    [['boon.png', 'hermes.png'], 1, '2'],
    [['boon.png', 'hammer.png', 'hermes.png'], 2, '3'],
  ] as const)(
    'holds %j in one ring in draw order, the Onion on the cage Forfeit takes',
    (rewards, onionReward, count) => {
      expect(cagesIn(rewards, onionReward)).toEqual({
        rings: 1,
        faces: 0,
        count,
        cages: rewards.map((reward, index) => ({ reward, onion: index === onionReward })),
      });
    },
  );
});

describe('door previews', () => {
  function shown(door: DoorChip) {
    const { container } = render(<DoorMarkFace chip={door} open />);
    const mark = container.querySelector('.door-modifier');
    return {
      ring: [...container.querySelectorAll('.room-map-door-face img')].map((icon) =>
        icon.getAttribute('src'),
      ),
      badge: container.querySelector('.room-map-door-room img')?.getAttribute('src'),
      modifier: mark?.getAttribute('data-modifier') ?? undefined,
    };
  }

  it('draws each preview in the ring and keeps the room on the corner', () => {
    expect(shown(chip({ preview: { kind: 'rewards', hiddenInGame: false } }))).toMatchObject({
      ring: ['boon.png'],
      badge: combatIcon,
    });
    expect(
      shown(chip({ preview: { kind: 'arrow', direction: 'down', hiddenInGame: false } })),
    ).toMatchObject({ ring: [doorArrowArtwork.down], badge: combatIcon });
    expect(
      shown(chip({ preview: { kind: 'countdown', remaining: 3, hiddenInGame: false } })),
    ).toMatchObject({ ring: [clockworkCountdownArtwork['3']], badge: combatIcon });
    expect(shown(chip({ preview: { kind: 'story', hiddenInGame: false } }))).toMatchObject({
      ring: [rewardIcon('Story')],
      badge: combatIcon,
    });
  });

  it('stands the room in the ring where the game draws nothing, unmarked', () => {
    const standIn = shown(chip({ rewards: [], preview: { kind: 'standIn', hiddenInGame: true } }));
    // The room in the ring is not repeated on the corner.
    expect(standIn.ring).toEqual([combatIcon]);
    expect(standIn.badge).toBeUndefined();
    expect(standIn.modifier).toBeUndefined();
  });

  it('marks a preview the game hides, and one the Enshrouded curse hides', () => {
    const hidden = shown(chip({ preview: { kind: 'rewards', hiddenInGame: true } }));
    expect(hidden).toMatchObject({
      ring: ['boon.png'],
      modifier: 'hiddenInGame',
    });
    const enshrouded = shown(
      chip({ preview: { kind: 'rewards', hiddenInGame: true, enshrouded: true } }),
    );
    expect(enshrouded).toMatchObject({
      ring: ['boon.png'],
      modifier: 'enshrouded',
    });
  });

  it("draws the reward a door's room forces in place of its offers", () => {
    expect(
      shown(
        chip({
          rewards: [],
          preview: { kind: 'rewards', hiddenInGame: false, forcedRewardType: 'MixerFBossDrop' },
        }),
      ).ring,
    ).toEqual([rewardIcon('MixerFBossDrop')]);
  });

  it('stands the room in on a door the engine gives no preview: unset or not in the catalog', () => {
    expect(shown(noPreview()).ring).toEqual([roomKindIcon({ kind: 'combat', biomeKey: 'F' })]);
    expect(shown(noPreview({ rewards: [] })).ring).toEqual([
      roomKindIcon({ kind: 'combat', biomeKey: 'F' }),
    ]);
  });

  it('shows a wheel offer, which is no door, by its reward', () => {
    const { roomIcon: _room, roomNumber: _number, ...offer } = noPreview({ wheelOffer: true });
    void _room;
    void _number;
    const { container } = render(<DoorChipFace chip={offer} />);
    expect([...container.querySelectorAll('img')].map((icon) => icon.getAttribute('src'))).toEqual([
      'boon.png',
    ]);
  });

  it('draws a door chip from the same preview, marked hidden where the game hides it', () => {
    const { container } = render(
      <DoorChipFace
        chip={chip({ preview: { kind: 'arrow', direction: 'ahead', hiddenInGame: true } })}
      />,
    );
    const icons = [...container.querySelectorAll('img')].map((icon) => icon.getAttribute('src'));
    expect(icons).toContain(doorArrowArtwork.ahead);
    expect(icons).not.toContain('boon.png');
    expect(container.querySelector('[data-modifier="hiddenInGame"]')).not.toBeNull();
  });
});
