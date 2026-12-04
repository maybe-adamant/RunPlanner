import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';

import {
  roomOfferFacts,
  roomTraitOfferBuild,
  traitOfferBuildSource,
  type RoomOfferFacts,
} from '../../../src/simulation/traits/offer-build';
import { traitOfferContextIdentity } from '../../../src/simulation/traits';
import { traitFrontierState, openTimeTraitOfferContext } from '../../support/simulation-state';

function declaredRoom(gameName: string) {
  const room = catalog.rooms.byKey[gameName];
  if (room === undefined) throw new Error(`missing room ${gameName}`);
  return room;
}

describe('room offer facts', () => {
  it('carries the gift-boon block of an Anomaly room and C_Boss01', () => {
    expect(roomOfferFacts(declaredRoom('B_Combat01'), 'Underworld').blockGiftBoons).toBe(true);
    expect(roomOfferFacts(declaredRoom('C_Boss01'), 'Underworld').blockGiftBoons).toBe(true);
    expect(roomOfferFacts(declaredRoom('F_Combat01'), 'Underworld').blockGiftBoons).toBe(false);
  });

  it("carries a miniboss room's rarity override", () => {
    const room = declaredRoom('F_MiniBoss01');
    expect(roomOfferFacts(room, 'Underworld').boonRarityOverride).toEqual(room.boonRarityOverride);
  });

  it('carries the first-run loot table only on the route its rule names', () => {
    const room = declaredRoom('F_Combat01');
    const rule = room.firstRunOffer!;
    expect(roomOfferFacts(room, rule.routeKey).firstRunOffer).toEqual({
      traitKeys: rule.traitKeys,
      rarity: rule.rarity,
    });
    expect(roomOfferFacts(room, 'Underworld').firstRunOffer).toBeUndefined();
  });
});

describe('the trait offer build rule', () => {
  const room: RoomOfferFacts = Object.freeze({
    blockGiftBoons: true,
    boonRarityOverride: Object.freeze({ Rare: 0.9 }),
    firstRunOffer: Object.freeze({
      traitKeys: Object.freeze(['ApolloWeaponBoon']),
      rarity: 'Common',
    }),
  });

  it('reads every room fact by default', () => {
    expect(traitOfferBuildSource(roomTraitOfferBuild(room), false)).toEqual({
      blockGiftBoons: true,
      boonRarityRoomOverride: { Rare: 0.9 },
      firstRunTraitKeys: ['ApolloWeaponBoon'],
      freshRarityOverride: 'Common',
    });
  });

  it('reads only the room facts its source names', () => {
    expect(
      traitOfferBuildSource({ room, source: { roomFactsRead: ['boonRarityOverride'] } }, false),
    ).toEqual({ boonRarityRoomOverride: { Rare: 0.9 } });
    expect(traitOfferBuildSource({ room, source: { roomFactsRead: [] } }, false)).toEqual({});
  });

  it('drops the room override for a loot that ignores its room, keeping the item override', () => {
    // Build audit, Rarity order: the room and item overrides are alternatives.
    const read = { roomFactsRead: ['boonRarityOverride'] as const, itemOverride: { Epic: 1 } };
    expect(traitOfferBuildSource({ room, source: read }, false, { kind: 'spawn' })).toEqual({
      boonRarityRoomOverride: { Rare: 0.9 },
      boonRarityItemOverride: { Epic: 1 },
    });
    for (const ignored of [
      traitOfferBuildSource({ room, source: read }, false, {
        kind: 'closeRebuild',
        ignoresRoomRarity: true,
      }),
      traitOfferBuildSource({ room, source: { ...read, ignoresRoomRarity: true } }, false),
    ])
      expect(ignored).toEqual({ boonRarityItemOverride: { Epic: 1 } });
  });

  it("blocks the rarities its build in force passes, beside the room's Devotion", () => {
    expect(
      traitOfferBuildSource(undefined, true, { kind: 'spawn', blockRarities: ['Duo'] }),
    ).toEqual({ devotionNoDuo: true, blockRarities: ['Duo'] });
    expect(traitOfferBuildSource(undefined, true, { kind: 'closeRebuild' })).toEqual({
      devotionNoDuo: true,
    });
  });

  it('applies the Devotion argument whatever the room', () => {
    expect(traitOfferBuildSource(undefined, true)).toEqual({ devotionNoDuo: true });
    expect(traitOfferBuildSource({ source: { roomFactsRead: [] } }, true)).toEqual({
      devotionNoDuo: true,
    });
  });

  it("joins the loot's own facts, its own fresh rarity before the first-run one", () => {
    expect(
      traitOfferBuildSource(
        {
          room,
          source: {
            providerKey: 'Athena',
            itemOverride: { Epic: 1 },
            suppressTemporaryBoonRarity: true,
            freshRarityOverride: 'Epic',
            gorgonResolvedRarity: 'Rare',
            stackBoostsSuppressed: true,
            ordinarySlotReplacement: 'forbidden',
          },
        },
        false,
      ),
    ).toEqual({
      blockGiftBoons: true,
      boonRarityRoomOverride: { Rare: 0.9 },
      boonRarityItemOverride: { Epic: 1 },
      firstRunTraitKeys: ['ApolloWeaponBoon'],
      freshRarityOverride: 'Epic',
      gorgonResolvedRarity: 'Rare',
      resolvedProviderKey: 'Athena',
      ordinarySlotReplacement: 'forbidden',
      stackBoostsSuppressed: true,
      suppressTemporaryBoonRarity: true,
    });
  });
});

describe('trait offer context identity over the build', () => {
  const state = traitFrontierState();
  const identity = (source: ReturnType<typeof traitOfferBuildSource>) =>
    JSON.stringify(traitOfferContextIdentity(openTimeTraitOfferContext({ state, source })));
  const plainRoom: RoomOfferFacts = Object.freeze({ blockGiftBoons: false });

  it('keeps equal builds as one context', () => {
    expect(identity(traitOfferBuildSource(roomTraitOfferBuild(plainRoom), false))).toBe(
      identity(traitOfferBuildSource(roomTraitOfferBuild({ blockGiftBoons: false }), false)),
    );
  });

  it('keeps builds with different room facts or Devotion apart', () => {
    const plain = identity(traitOfferBuildSource(roomTraitOfferBuild(plainRoom), false));
    for (const other of [
      traitOfferBuildSource(roomTraitOfferBuild({ blockGiftBoons: true }), false),
      traitOfferBuildSource(
        roomTraitOfferBuild({ blockGiftBoons: false, boonRarityOverride: { Rare: 0.9 } }),
        false,
      ),
      traitOfferBuildSource(roomTraitOfferBuild(plainRoom), true),
    ])
      expect(identity(other)).not.toBe(plain);
  });
});
