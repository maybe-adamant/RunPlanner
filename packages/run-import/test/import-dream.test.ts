import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord } from '../src/import';
import { recordPrologueLength } from '../src/vocabulary';
import { expectReachesLastRoom, fixture, occurrence } from './support/run-import';

describe('run import of a Dream run', () => {
  it('walks the visited biomes from the Dream prologue, filling the itinerary unconfigured', () => {
    // The capture's first biome through Q's MiniBoss, as an abandoned run leaves it.
    const record = fixture('dream');
    const imported = projectFromRunRecord(catalog, {
      ...record,
      route: { biomes: ['Q'], dream: true },
      rooms: record.rooms.slice(0, 8),
    });
    expectReachesLastRoom(imported);
    const route = imported.project.route;
    expect(route.routeKey).toBe('Dream');
    expect(route.itineraryBiomeKeys).toHaveLength(4);
    expect(route.itineraryBiomeKeys[0]).toBe('Q');
    expect(route.biomes.map((biome) => biome.biomeKey)).toEqual(['Q']);
    // The prologue holds no occurrence; the first biome opens with the run's starting reward.
    expect(imported.report.rooms![0]).toMatchObject({ verdict: 'accepted' });
    expect(imported.report.rooms!.slice(0, 7).map((room) => room.verdict)).toEqual(
      Array(7).fill('accepted'),
    );
    const topology = route.biomes[0]!.topology!;
    expect(
      topology.occurrences.find((entry) => entry.occurrenceId === topology.startOccurrenceId)
        ?.gameName,
    ).toBe('Q_Intro');
  });

  it("counts the record's first room as prologue only when it is the Dream route's declared one", () => {
    const record = fixture('dream');
    expect(record.rooms[0]?.name).toBe('Dream_Intro');
    expect(recordPrologueLength(catalog, record)).toBe(1);
    expect(recordPrologueLength(catalog, { ...record, rooms: record.rooms.slice(1) })).toBe(0);
    expect(
      recordPrologueLength(catalog, { ...record, route: { ...record.route, dream: false } }),
    ).toBe(0);
  });

  it("opens a bought blind box on the god whose screen the Shop's named boons leave", () => {
    // Q's Preboss sold two Hera boons, one Aphrodite boon and a blind box; four screens, two each.
    const imported = projectFromRunRecord(catalog, fixture('dream'));
    expect(imported.kind).toBe('complete');
    const shop = occurrence(imported.project, 'Q-r8');
    const box = shop.acquisitionSites?.['roomExit']?.pickupEntries?.['MixedProgress1'];
    expect(box?.offer.payload).toEqual({ kind: 'BoonSource', source: 'AphroditeUpgrade' });
    // The box opens after the Hera boons, whose screens are stamped first. Which Aphrodite screen
    // came from the box and which from the stocked boon is not saved: the first order the
    // search takes, the box first, stands, and the other is reported as an order assumption.
    expect(shop.roomActions.order.map((action) => 'offerKey' in action && action.offerKey)).toEqual(
      ['MixedProgress2', 'LargeSurvival', 'MixedProgress1', 'PremiumProgress'],
    );
    expect(
      imported.report.entries.find(
        (entry) => entry.record?.roomIndex === 8 && entry.area === 'roomActionOrder',
      ),
    ).toMatchObject({
      reason: 'assumption',
      alternatives: expect.arrayContaining([
        expect.objectContaining({ kind: 'ReplaceShopPurchaseParticipation', index: 2 }),
      ]),
    });
    // Each Dream PostBoss room is the route's postboss link after its biome's boss.
    expect(
      imported.project.route.biomes.flatMap((biome) =>
        (biome.topology?.occurrences ?? [])
          .filter((entry) => entry.gameName.startsWith('Dream_PostBoss'))
          .map((entry) => entry.gameName),
      ),
    ).toEqual(['Dream_PostBoss01', 'Dream_PostBoss02', 'Dream_PostBoss03']);
    // P_Boss01 rolled Shrine stock it has no anchor to offer; it is ignored, not refused.
    expect(
      imported.report.entries.filter(
        (entry) => entry.record?.roomIndex === 21 && entry.area === 'shop',
      ),
    ).toEqual([]);
  });

  it('stops where stock on a room that cannot host it was used', () => {
    const record = fixture('dream');
    const rooms = record.rooms.map((room, index) =>
      index === 21 && room.store !== undefined
        ? { ...room, store: { ...room.store, purchaseCount: 1 } }
        : room,
    );
    const imported = projectFromRunRecord(catalog, { ...record, rooms });
    expect(imported.kind === 'stopped' && imported.stop).toEqual({
      area: 'shop',
      code: 'stockOnNonHost',
      record: { roomIndex: 21, visit: 0 },
    });
  });
});
