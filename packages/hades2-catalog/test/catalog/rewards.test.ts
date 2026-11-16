import { catalog, CatalogContractError } from '@run-planner/hades2-catalog';
import {
  createRewardKernelCatalog,
  rawInput,
  replaceRewardType,
  rewardKernelCatalog,
  rewardKernelDeclarations,
} from './support/reward-kernel';
import { describe, expect, it } from 'vitest';
import type { RawRewardKernelInput } from '../../src/declarations/rewards';

describe('reward-kernel compiler closure', () => {
  it('keeps the assembled reward kernel as one immutable compiler product', () => {
    expect(Object.keys(rewardKernelCatalog)).toEqual([
      'payloadDomains',
      'acquisitions',
      'rewardTypes',
      'stores',
      'shops',
      'producerLifecycles',
      'countedStoreFallbackRewardType',
      'artificerRedraw',
    ]);
    expect(rewardKernelCatalog.countedStoreFallbackRewardType).toBe('RoomRewardHealDrop');
    expect(rewardKernelCatalog.artificerRedraw).toEqual({
      storeKey: 'RunProgress',
      ineligibleRewardTypes: ['Devotion', 'SpellDrop'],
    });
    expect(
      rewardKernelCatalog.stores.values.filter((store) => store.countsUntracked).map((s) => s.key),
    ).toEqual(['Secrets']);
    for (const product of Object.values(rewardKernelCatalog)) {
      if (typeof product === 'object') expect(Object.isFrozen(product)).toBe(true);
    }
    for (const binding of catalog.rooms.values.flatMap((room) =>
      room.incomingReward.kind === 'countedChoice' ? [room.incomingReward] : [],
    ))
      expect(binding.allowedRewardTypes).toContain('RoomRewardHealDrop');
  });

  it('rejects every malformed closed semantic family at catalog construction', () => {
    const cases: readonly [string, RawRewardKernelInput][] = [
      [
        'payload domain kind',
        rawInput({
          ...rewardKernelDeclarations,
          payloadDomains: rewardKernelDeclarations.payloadDomains.map((domain) =>
            domain.key === 'BoonSource' ? { ...domain, kind: 'unknownDomain' } : domain,
          ),
        }),
      ],
      [
        'acquisition kind',
        rawInput({
          ...rewardKernelDeclarations,
          acquisitions: rewardKernelDeclarations.acquisitions.map((acquisition) =>
            acquisition.gameName === 'ApolloUpgrade'
              ? { ...acquisition, kind: 'unknownAcquisition' }
              : acquisition,
          ),
        }),
      ],
      [
        'history projection',
        rawInput({
          ...rewardKernelDeclarations,
          acquisitions: rewardKernelDeclarations.acquisitions.map((acquisition) =>
            acquisition.gameName === 'ApolloUpgrade'
              ? { ...acquisition, historyProjection: 'unknownProjection' }
              : acquisition,
          ),
        }),
      ],
      [
        'role resolution kind',
        replaceRewardType('Boon', (rewardType) => ({
          ...rewardType,
          acquisitionRoles: [{ key: 'source', resolution: { kind: 'unknownResolution' } }],
        })),
      ],
      [
        'payload source field',
        replaceRewardType('Boon', (rewardType) => ({
          ...rewardType,
          acquisitionRoles: [
            {
              key: 'source',
              resolution: {
                kind: 'payloadSource',
                acquisitionKind: 'loot',
                field: 'unknownField',
              },
            },
          ],
        })),
      ],
      [
        'source support policy',
        replaceRewardType('Boon', (rewardType) => ({
          ...rewardType,
          sourceSupport: 'unknownSupport',
        })),
      ],
      [
        'source resolution kind',
        replaceRewardType('RandomLoot', (rewardType) => ({
          ...rewardType,
          sourceResolution: { kind: 'unknownSourceResolution' },
        })),
      ],
      [
        'offer projection',
        replaceRewardType('Boon', (rewardType) => ({
          ...rewardType,
          offerProjection: 'unknownOfferProjection',
        })),
      ],
      [
        'producer lifecycle point',
        rawInput({
          ...rewardKernelDeclarations,
          shops: rewardKernelDeclarations.shops.map((shop) =>
            shop.key === 'WorldShop'
              ? {
                  ...shop,
                  groups: shop.groups.map((group) =>
                    group.key === 'Boon'
                      ? {
                          ...group,
                          options: group.options.map((option) =>
                            option.key === 'RandomLoot'
                              ? {
                                  ...option,
                                  acquisitionLifecycle: [
                                    { role: 'source', lifecyclePoint: 'unknownPoint' },
                                  ],
                                }
                              : option,
                          ),
                        }
                      : group,
                  ),
                }
              : shop,
          ),
        }),
      ],
      [
        'Hermes Shrine shop profile',
        rawInput({
          ...rewardKernelDeclarations,
          shops: rewardKernelDeclarations.shops.filter((shop) => shop.key !== 'SurfaceShop'),
        }),
      ],
      [
        'Stygian Well shop profile',
        rawInput({
          ...rewardKernelDeclarations,
          shops: rewardKernelDeclarations.shops.filter((shop) => shop.key !== 'RoomShop'),
        }),
      ],
      [
        'untracked store counts flag',
        rawInput({
          ...rewardKernelDeclarations,
          stores: rewardKernelDeclarations.stores.map((store) =>
            store.key === 'Secrets' ? { ...store, countsUntracked: false } : store,
          ),
        }),
      ],
      [
        'Artificer redraw store',
        rawInput({
          ...rewardKernelDeclarations,
          artificerRedraw: { storeKey: 'UnknownStore', ineligibleRewardTypes: [] },
        }),
      ],
      [
        'Artificer ineligible reward type',
        rawInput({
          ...rewardKernelDeclarations,
          artificerRedraw: { storeKey: 'RunProgress', ineligibleRewardTypes: ['UnknownReward'] },
        }),
      ],
    ];

    for (const [name, input] of cases) {
      expect(() => createRewardKernelCatalog(input), name).toThrow(CatalogContractError);
    }
  });
});
