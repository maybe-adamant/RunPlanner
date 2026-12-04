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
  const facts = (gameName: string, routeKey: string, chosenRewardType?: string) =>
    roomOfferFacts(catalog, declaredRoom(gameName), routeKey, chosenRewardType);

  it('carries the gift-boon block of an Anomaly room and C_Boss01', () => {
    expect(facts('B_Combat01', 'Underworld').blockGiftBoons).toBe(true);
    expect(facts('C_Boss01', 'Underworld').blockGiftBoons).toBe(true);
    expect(facts('F_Combat01', 'Underworld').blockGiftBoons).toBe(false);
  });

  it("carries a miniboss room's rarity override", () => {
    const room = declaredRoom('F_MiniBoss01');
    expect(facts('F_MiniBoss01', 'Underworld').boonRarityOverride).toEqual(room.boonRarityOverride);
  });

  it('carries the first-run loot table only on the route its rule names', () => {
    const rule = declaredRoom('F_Combat01').firstRunOffer!;
    expect(facts('F_Combat01', rule.routeKey).firstRunOffer).toEqual({
      traitKeys: rule.traitKeys,
      rarity: rule.rarity,
    });
    expect(facts('F_Combat01', 'Underworld').firstRunOffer).toBeUndefined();
  });

  it('holds the Devotion fact only in a room whose chosen reward is a Trial', () => {
    expect(facts('O_Devotion01', 'Surface', 'Devotion').devotionRoom).toBe(true);
    expect(facts('N_Combat01', 'Surface', 'Devotion').devotionRoom).toBe(true);
    expect(facts('N_Combat01', 'Surface', 'Boon').devotionRoom).toBe(false);
    expect(facts('N_Combat01', 'Surface').devotionRoom).toBe(false);
  });
});

describe('the trait offer build rule', () => {
  const room: RoomOfferFacts = Object.freeze({
    blockGiftBoons: true,
    devotionRoom: true,
    boonRarityOverride: Object.freeze({ Rare: 0.9 }),
    firstRunOffer: Object.freeze({
      traitKeys: Object.freeze(['ApolloWeaponBoon']),
      rarity: 'Common',
    }),
  });

  it('reads every room fact at every build', () => {
    const every = {
      devotionRoom: true,
      blockGiftBoons: true,
      boonRarityRoomOverride: { Rare: 0.9 },
      firstRunTraitKeys: ['ApolloWeaponBoon'],
      freshRarityOverride: 'Common',
    };
    expect(traitOfferBuildSource(roomTraitOfferBuild(room), 'self')).toEqual(every);
    for (const kind of ['spawn', 'closeRebuild', 'openRebuild'] as const)
      expect(traitOfferBuildSource(roomTraitOfferBuild(room), undefined, { kind })).toEqual(every);
  });

  it('drops the room override for a loot that ignores its room, keeping the item override', () => {
    // Build audit, Rarity order: the room and item overrides are alternatives.
    const plain = { blockGiftBoons: false, devotionRoom: false, boonRarityOverride: { Rare: 0.9 } };
    const source = { itemOverride: { Epic: 1 } };
    expect(traitOfferBuildSource({ room: plain, source }, 'self', { kind: 'spawn' })).toEqual({
      boonRarityRoomOverride: { Rare: 0.9 },
      boonRarityItemOverride: { Epic: 1 },
    });
    expect(
      traitOfferBuildSource({ room: plain, source }, 'self', {
        kind: 'closeRebuild',
        ignoresRoomRarity: true,
      }),
    ).toEqual({ boonRarityItemOverride: { Epic: 1 } });
  });

  it("ignores the room only for the roles its source creates ignoring it (a delivered box's god)", () => {
    const build = {
      room: { blockGiftBoons: false, devotionRoom: false, boonRarityOverride: { Rare: 0.9 } },
      source: { rolesIgnoringRoomRarity: ['hiddenSource'] },
    };
    expect(traitOfferBuildSource(build, 'hiddenSource')).toEqual({});
    expect(traitOfferBuildSource(build, 'box')).toEqual({ boonRarityRoomOverride: { Rare: 0.9 } });
  });

  it('blocks the rarities its build in force passes', () => {
    expect(
      traitOfferBuildSource(undefined, 'lootA', { kind: 'spawn', blockRarities: ['Duo'] }),
    ).toEqual({ blockRarities: ['Duo'] });
    expect(traitOfferBuildSource(undefined, 'lootA', { kind: 'closeRebuild' })).toEqual({});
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
        undefined,
      ),
    ).toEqual({
      devotionRoom: true,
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
  const plainRoom: RoomOfferFacts = Object.freeze({ blockGiftBoons: false, devotionRoom: false });

  it('keeps equal builds as one context', () => {
    expect(identity(traitOfferBuildSource(roomTraitOfferBuild(plainRoom), 'self'))).toBe(
      identity(
        traitOfferBuildSource(
          roomTraitOfferBuild({ blockGiftBoons: false, devotionRoom: false }),
          'self',
        ),
      ),
    );
  });

  it('keeps builds with different room facts apart', () => {
    const plain = identity(traitOfferBuildSource(roomTraitOfferBuild(plainRoom), 'self'));
    for (const other of [
      { ...plainRoom, blockGiftBoons: true },
      { ...plainRoom, boonRarityOverride: { Rare: 0.9 } },
      { ...plainRoom, devotionRoom: true },
    ])
      expect(identity(traitOfferBuildSource(roomTraitOfferBuild(other), 'self'))).not.toBe(plain);
  });
});
