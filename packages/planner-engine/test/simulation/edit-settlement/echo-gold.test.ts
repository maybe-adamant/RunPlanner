import { authorLegalTraitOffers, replaceTestPlacedItem } from '@run-planner/test-fixtures/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { catalog } from '@run-planner/hades2-catalog';
import {
  createEchoGoldHPrebossProject,
  goldenFBiome,
  goldenFOccurrenceId,
  goldenHBiome,
} from '@run-planner/test-fixtures/underworld';
import {
  applyProjectCommand,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createShopOfferAddress,
  createStartingRewardAddress,
  createRoomActionAddress,
  roomActionKey,
  seaStarDuplicateSourceIsActive,
  createIncomingRewardAddress,
  createTraitOfferAddress,
  type ProjectDocument,
  type ProjectCommand,
  type RoomActionReference,
  seaStarDuplicateSiteKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
} from '@run-planner/engine/authored-project';
import {
  derivedAcquisitionEntriesForProjectEvaluationAssembly,
  settleProjectEdit,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';

const owner = createOccurrenceAddress(goldenHBiome, createOccurrenceId('golden-h-preboss-shop'));
const site = createAcquisitionSiteAddress(owner, 'roomExit');
const entry = createAcquisitionEntryAddress(site, 'echoDoubleShopReward');
const offer = createShopOfferAddress(goldenHBiome, owner.occurrenceId, 'Boon');
const purchase = { kind: 'ReplaceShopPurchaseParticipation', offer, purchased: true } as const;
const evaluate = (project: ProjectDocument) => simulateProjectAssembly(catalog, project);
const settle = (project: ProjectDocument, command: ProjectCommand) =>
  settleProjectEdit({ catalog, before: evaluate(project), command, evaluate }).assembly;
const shop = (project: ProjectDocument) =>
  project.route.biomes
    .find((biome) => biome.biomeKey === 'H')!
    .topology!.occurrences.find((room) => room.occurrenceId === owner.occurrenceId)!;
const gold = (project: ProjectDocument) =>
  shop(project).roomActions.order.find(
    (reference) =>
      reference.kind === 'interactAcquisitionEntry' && reference.entryKey === entry.entryKey,
  );
const goldPayload = (project: ProjectDocument) =>
  shop(project).acquisitionSites?.roomExit?.pickupEntries?.echoDoubleShopReward;
/** The purchase the walk copies: the room's first eligible one. */
const goldSource = (assembly: ReturnType<typeof evaluate>) =>
  derivedAcquisitionEntriesForProjectEvaluationAssembly(assembly, site).find(
    (candidate) => candidate.kind === 'echoDoubleShopReward',
  )?.sourceOfferKey;
const slot = (offerKey: string) =>
  createShopOfferAddress(goldenHBiome, owner.occurrenceId, offerKey);
const buy = (offerKey: string): ProjectCommand => ({
  kind: 'ReplaceShopPurchaseParticipation',
  offer: slot(offerKey),
  purchased: true,
});
const placeFrom = (sourceOfferKey: string): ProjectCommand => ({
  kind: 'PlaceEchoGoldPickup',
  entry,
  sourceOfferKey,
});
const moveTo = (reference: RoomActionReference, toIndex: number): ProjectCommand => ({
  kind: 'MoveRoomAction',
  action: createRoomActionAddress(goldenHBiome, owner.occurrenceId, roomActionKey(reference)),
  toIndex,
});
const bought = (offerKey: string): RoomActionReference => ({
  kind: 'interactShopOffer',
  offerKey,
});
const settleAll = (start: ProjectDocument, commands: readonly ProjectCommand[]) =>
  commands.reduce((plan, command) => settle(plan, command).project, start);
let project: ProjectDocument;
beforeAll(() => {
  project = createEchoGoldHPrebossProject();
});

describe('required Echo Gold activation', () => {
  it('places no required duplicate while the paid source child is unresolved', () => {
    const beforeOrder = shop(project).roomActions.order;
    const settled = settle(project, purchase);
    expect(gold(settled.project)).toBeUndefined();
    expect(
      shop(settled.project).roomActions.order.filter((reference) =>
        beforeOrder.some((old) => roomActionKey(old) === roomActionKey(reference)),
      ),
    ).toEqual(beforeOrder);
    expect(
      settled.evaluation.findings.some((finding) => finding.code === 'traitOfferMissing'),
    ).toBe(true);
    const before = evaluate(settled.project);
    expect(settleProjectEdit({ catalog, before, evaluate, command: purchase }).assembly).toBe(
      before,
    );
  });
  it('keeps an existing imported required omission through a source edit and allows Restore', () => {
    const imported = applyProjectCommand(project, catalog, purchase);
    expect(gold(imported)).toBeUndefined();
    const changed = settle(imported, {
      kind: 'ReplaceShopOffer',
      offer,
      value: { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
    });
    expect(gold(changed.project)).toBeUndefined();
    const restored = settle(changed.project, {
      kind: 'PlaceEchoGoldPickup',
      entry: createAcquisitionEntryAddress(site, 'echoDoubleShopReward'),
      sourceOfferKey: 'Boon',
    });
    expect(gold(restored.project)).toBeDefined();
  });
  it('does not normalize an old omission merely because an earlier blocker is repaired', () => {
    const imported = applyProjectCommand(project, catalog, purchase);
    const initial = imported.route.loadout.startingReward;
    const blocked = applyProjectCommand(imported, catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: null,
    });
    const settled = settle(blocked, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: initial,
    });
    expect(gold(settled.project)).toBeUndefined();
  });
  it('keeps a duplicated consumable optional', () => {
    const optional = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShopOffer',
      offer,
      value: { rewardType: 'BlindBoxLoot' },
    });
    expect(gold(settle(optional, purchase).project)).toBeUndefined();
  });
  it('never lets Sea Star duplicate the Echo Gold copy', () => {
    const minor = createShopOfferAddress(goldenHBiome, owner.occurrenceId, 'Minor');
    let placed = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer: minor,
      purchased: true,
    });
    placed = applyProjectCommand(placed, catalog, {
      kind: 'PlaceEchoGoldPickup',
      entry: createAcquisitionEntryAddress(site, 'echoDoubleShopReward'),
      sourceOfferKey: 'Minor',
    });
    const acquisition = createAcquisitionRoleAddress(entry, 'self');
    // The copy is spawned with CanDuplicate cleared.
    expect(() =>
      applyProjectCommand(placed, catalog, {
        kind: 'ReplaceSeaStarResult',
        acquisition,
        procced: true,
      }),
    ).toThrow(/its pickup cannot be copied by Sea Star/);
    // A result a plan already holds stays dormant.
    const siteKey = seaStarDuplicateSiteKey(acquisition);
    const retained = Object.freeze({
      ...shop(placed),
      acquisitionSites: Object.freeze({
        ...shop(placed).acquisitionSites,
        [siteKey]: Object.freeze({
          pickupEntries: Object.freeze({
            [SEA_STAR_DUPLICATE_ENTRY_KEY]:
              shop(placed).acquisitionSites!.roomExit!.pickupEntries!.echoDoubleShopReward!,
          }),
        }),
      }),
    });
    expect(seaStarDuplicateSourceIsActive(catalog, goldenHBiome, retained, [], siteKey)).toBe(
      false,
    );
  });
  it('leaves a newly required duplicate live when an optional source becomes loot', () => {
    let optional = applyProjectCommand(project, catalog, {
      kind: 'ReplaceShopOffer',
      offer,
      value: { rewardType: 'BlindBoxLoot' },
    });
    optional = applyProjectCommand(optional, catalog, purchase);
    const swapped = settle(optional, {
      kind: 'ReplaceShopOffer',
      offer,
      value: { rewardType: 'RandomLoot', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
    });
    // The loot is a new item: its purchase goes, and the owner buys it again.
    expect(shop(swapped.project).roomActions.order.map(roomActionKey)).not.toContain(
      roomActionKey({ kind: 'interactShopOffer', offerKey: 'Boon' }),
    );
    const settled = settle(swapped.project, purchase);
    expect(gold(settled.project)).toBeUndefined();
    // Once the Boon's offer is authored, the unplaced duplicate stands with its finding.
    expect(evaluate(authorLegalTraitOffers(settled.project)).evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'echoGoldPickupPlacementRequired' }),
    );
  });
  it('replaces the copy, children and all, when another purchase becomes the source', () => {
    const second = createShopOfferAddress(goldenHBiome, owner.occurrenceId, 'Minor');
    let initial = applyProjectCommand(settle(project, purchase).project, catalog, {
      kind: 'PlaceEchoGoldPickup',
      entry: createAcquisitionEntryAddress(site, 'echoDoubleShopReward'),
      sourceOfferKey: 'Boon',
    });
    initial = applyProjectCommand(initial, catalog, {
      kind: 'ReplaceShopOffer',
      offer: second,
      value: { rewardType: 'StackUpgrade' },
    });
    initial = applyProjectCommand(initial, catalog, {
      kind: 'ReplaceShopPurchaseParticipation',
      offer: second,
      purchased: true,
    });
    initial = applyProjectCommand(initial, catalog, {
      kind: 'MoveRoomAction',
      action: createRoomActionAddress(
        goldenHBiome,
        owner.occurrenceId,
        roomActionKey(gold(initial)!),
      ),
      toIndex: shop(initial).roomActions.order.length - 1,
    });
    initial = authorLegalTraitOffers(initial);
    const previous = shop(initial);
    expect(
      previous.acquisitionSites?.roomExit?.pickupEntries?.echoDoubleShopReward
        ?.traitOffersByAcquisitionRole.source,
    ).toEqual(expect.objectContaining({ selectedOptionKey: expect.any(String) }));
    const command = { kind: 'ReplaceShopPurchaseParticipation', offer, purchased: false } as const;
    const settled = settle(initial, command);
    expect(shop(settled.project).roomActions.order).toEqual(
      previous.roomActions.order.filter(
        (reference) =>
          !(reference.kind === 'interactShopOffer' && reference.offerKey === 'Boon') &&
          roomActionKey(reference) !== roomActionKey(gold(initial)!),
      ),
    );
    expect(goldPayload(settled.project)).toBeUndefined();
    expect(goldSource(settled)).toBe('Minor');
    expect(settled.evaluation.findings.filter((finding) => finding.origin === entry)).toEqual([]);
    // A copy retained unplaced goes the same way.
    const omitted = applyProjectCommand(initial, catalog, {
      kind: 'RemoveRoomAction',
      action: createRoomActionAddress(
        goldenHBiome,
        owner.occurrenceId,
        roomActionKey(gold(initial)!),
      ),
    });
    expect(goldPayload(omitted)).toBeDefined();
    const unplaced = settle(omitted, command).project;
    expect(gold(unplaced)).toBeUndefined();
    expect(goldPayload(unplaced)).toBeUndefined();
  });
  it('takes a placed duplicate with its purchase', () => {
    const placed = authorLegalTraitOffers(
      settle(settle(project, purchase).project, {
        kind: 'PlaceEchoGoldPickup',
        entry: createAcquisitionEntryAddress(site, 'echoDoubleShopReward'),
        sourceOfferKey: 'Boon',
      }).project,
    );
    expect(gold(placed)).toBeDefined();

    const unbought = settle(placed, { ...purchase, purchased: false });

    expect(gold(unbought.project)).toBeUndefined();
    expect(unbought.evaluation.findings.map((finding) => finding.code)).not.toContain(
      'echoGoldPickupPlacementRequired',
    );
  });
  it('removes a placed required duplicate, which lies live again with its finding', () => {
    const placed = evaluate(
      authorLegalTraitOffers(
        settle(settle(project, purchase).project, {
          kind: 'PlaceEchoGoldPickup',
          entry: createAcquisitionEntryAddress(site, 'echoDoubleShopReward'),
          sourceOfferKey: 'Boon',
        }).project,
      ),
    );
    const reference = gold(placed.project);
    if (reference === undefined) throw new Error('required Gold missing');
    const removed = settleProjectEdit({
      catalog,
      before: placed,
      evaluate,
      command: {
        kind: 'RemoveRoomAction',
        action: createRoomActionAddress(goldenHBiome, owner.occurrenceId, roomActionKey(reference)),
      },
    }).assembly;
    expect(gold(removed.project)).toBeUndefined();
    expect(removed.evaluation.findings.map((finding) => finding.code)).toContain(
      'echoGoldPickupPlacementRequired',
    );
  });
});

describe('a changed Gold Gold Gold source', () => {
  it('moves the copy to a purchase reordered first, leaving no stale row', () => {
    const placed = settleAll(project, [buy('Minor'), placeFrom('Minor'), buy('Boon')]);
    expect(goldPayload(placed)?.offer).toEqual({ rewardType: 'MaxManaDrop' });
    const settled = settleProjectEdit({
      catalog,
      before: evaluate(placed),
      command: moveTo(bought('Boon'), 0),
      evaluate,
    });
    expect(settled.fault).toBeUndefined();
    const moved = settled.assembly;
    expect(shop(moved.project).roomActions.order.map(roomActionKey)).toEqual([
      roomActionKey(bought('Boon')),
      roomActionKey(bought('Minor')),
    ]);
    expect(goldPayload(moved.project)).toBeUndefined();
    expect(goldSource(moved)).toBe('Boon');
    // The Boon's copy lies live, unresolved, until the owner places it.
    const authored = authorLegalTraitOffers(moved.project);
    expect(evaluate(authored).evaluation.findings).toContainEqual(
      expect.objectContaining({ code: 'echoGoldPickupPlacementRequired' }),
    );
    const replaced = settle(authored, placeFrom('Boon')).project;
    const state = shop(replaced).state;
    expect(goldPayload(replaced)?.offer).toEqual(
      state.kind === 'shop' ? state.shop?.offers.Boon?.reward?.offer : undefined,
    );
  });

  it('deletes the copy with its source purchase', () => {
    const placed = settleAll(project, [buy('Minor'), placeFrom('Minor')]);
    const unbought = settle(placed, { ...buy('Minor'), purchased: false } as ProjectCommand);
    expect(shop(unbought.project).roomActions.order).toEqual([]);
    expect(goldPayload(unbought.project)).toBeUndefined();
    expect(unbought.evaluation.findings.filter((finding) => finding.origin === entry)).toEqual([]);
  });

  it('copies the purchase after a Spell Drop, which never becomes the source', () => {
    const spell = settle(project, {
      kind: 'ReplaceShopOffer',
      offer: slot('Minor'),
      value: { rewardType: 'SpellDrop' },
    }).project;
    const placed = authorLegalTraitOffers(
      settleAll(authorLegalTraitOffers(settleAll(spell, [buy('Minor'), buy('Boon')])), [
        placeFrom('Boon'),
        buy('MajorNonBoon'),
      ]),
    );
    expect(goldSource(evaluate(placed))).toBe('Boon');
    const payload = goldPayload(placed);
    expect(payload).toBeDefined();
    // Moving the Spell Drop after the Boon leaves the Boon first eligible.
    const spellMoved = settle(placed, moveTo(bought('Minor'), 1)).project;
    expect(gold(spellMoved)).toBeDefined();
    expect(goldPayload(spellMoved)).toEqual(payload);
    // An eligible purchase moved ahead of the Boon becomes the source.
    const replaced = settle(spellMoved, moveTo(bought('MajorNonBoon'), 0));
    expect(gold(replaced.project)).toBeUndefined();
    expect(goldPayload(replaced.project)).toBeUndefined();
    expect(goldSource(replaced)).toBe('MajorNonBoon');
  });

  it('copies a Travel Deal restock bought first, and follows a purchase moved before it', () => {
    // F's Hermes gives Travel Deal before the H Shop, whose first purchase is a Spell Drop.
    const hermes = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(8, 1));
    const weapon = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(8, 2));
    let travel = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward: weapon,
      value: { rewardType: 'WeaponUpgrade' },
    });
    travel = applyProjectCommand(travel, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(weapon, 'self'),
      value: {
        kind: 'traits',
        giverKey: 'WeaponUpgrade',
        options: [
          { traitKey: 'StaffDoubleAttackTrait' },
          { traitKey: 'StaffLongAttackTrait' },
          { traitKey: 'StaffDashAttackTrait' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    travel = replaceTestPlacedItem(travel, {
      kind: 'ReplaceIncomingReward',
      reward: hermes,
      value: { rewardType: 'HermesUpgrade' },
    });
    travel = applyProjectCommand(travel, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(hermes, 'self'),
      value: {
        kind: 'traits',
        giverKey: 'Hermes',
        options: [
          { traitKey: 'RestockBoon', rarity: 'Epic' },
          { traitKey: 'HermesWeaponBoon', rarity: 'Rare' },
          { traitKey: 'SprintShieldBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option1',
      },
    });
    const restock: RoomActionReference = {
      kind: 'interactAcquisitionEntry',
      siteKey: 'roomExit',
      entryKey: 'travelDealRefill',
    };
    travel = authorLegalTraitOffers(
      settleAll(authorLegalTraitOffers(travel), [
        { kind: 'ReplaceShopOffer', offer: slot('Minor'), value: { rewardType: 'SpellDrop' } },
        buy('Minor'),
      ]),
    );
    travel = settleAll(travel, [
      {
        kind: 'ReplaceShopOffer',
        offer: slot('travelDealRefill'),
        value: { rewardType: 'MaxManaDrop' },
      },
      {
        kind: 'InsertRoomAction',
        action: createRoomActionAddress(goldenHBiome, owner.occurrenceId, roomActionKey(restock)),
        reference: restock,
        index: 1,
      },
      placeFrom('travelDealRefill'),
      buy('Boon'),
    ]);
    const placed = evaluate(travel);
    expect(goldSource(placed)).toBe('travelDealRefill');
    expect(goldPayload(travel)?.offer).toEqual({ rewardType: 'MaxManaDrop' });
    const moved = settleProjectEdit({
      catalog,
      before: placed,
      command: moveTo(bought('Boon'), 1),
      evaluate,
    }).assembly;
    expect(shop(moved.project).roomActions.order.map(roomActionKey)).toEqual([
      roomActionKey(bought('Minor')),
      roomActionKey(bought('Boon')),
      roomActionKey(restock),
    ]);
    expect(goldPayload(moved.project)).toBeUndefined();
    expect(goldSource(moved)).toBe('Boon');
  });
});
