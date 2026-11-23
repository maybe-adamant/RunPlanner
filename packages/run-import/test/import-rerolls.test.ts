import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { countedStoreProfile } from '@run-planner/engine/reward-kernel';
import {
  createBiomeAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createRewardWheelOfferAddress,
  hubRerollOwner,
  rerolledRewardOf,
  rerollResult,
  resolveRerollTarget,
  roomRerollOwner,
  createOccurrenceAddress,
  createRewardWheelAddress,
  type OccurrenceId,
  type ProjectDocument,
  type RerollSurface,
} from '@run-planner/engine/authored-project';
import {
  rerollSurfaceForProjectEvaluationAssembly,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import { projectFromRunRecord, type RunImport } from '../src/import';
import type { RunRecord } from '../src/run-record';
import {
  fixture,
  describeEntry,
  occurrence,
  oceanus1010,
  reward,
  mismatchLines,
  throughRoom,
  withReroll,
} from './support/run-import';

describe('run import of door, wheel, cage and Hub rerolls', () => {
  /** One complete on-route fill of a store, by reward type. */
  const fill = (store: string, routeKey: string) =>
    countedStoreProfile(catalog.rewards.stores.byKey[store]!, routeKey).refill;

  /**
   * The Surface victory with The Enchantress held from the start in The Lovers'
   * place, its Epic rank's three rerolls kept in every entry save.
   */
  function surfaceWithEnchantress(roomCount?: number): RunRecord {
    const fixtureRecord = fixture('surface-victory');
    const record: RunRecord = {
      ...fixtureRecord,
      rooms: fixtureRecord.rooms.map((room) => ({
        ...room,
        entry: { ...room.entry, numRerolls: 3 },
      })),
    };
    const loadout = {
      ...record.loadout,
      arcana: record.loadout.arcana.map((card) =>
        card.name === 'ChanneledBlock' ? { name: 'DoorReroll', level: 3 } : card,
      ),
    };
    if (roomCount === undefined) return { ...record, loadout };
    const rooms = record.rooms.slice(0, roomCount);
    const { exit: _exit, ...last } = rooms[roomCount - 1]!;
    void _exit;
    return {
      ...record,
      loadout,
      route: { biomes: ['N'], dream: false },
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [...rooms.slice(0, -1), last],
    };
  }

  const rerollLines = (imported: RunImport, roomIndex: number) =>
    imported.report.entries
      .filter(
        (entry) =>
          entry.record?.roomIndex === roomIndex ||
          (entry.reason === 'mismatch' && entry.record?.roomIndex === roomIndex + 1),
      )
      .filter(
        (entry) =>
          entry.area === 'reroll' ||
          entry.reason === 'mismatch' ||
          (entry.area === 'wheel' && entry.address?.kind === 'rewardWheel'),
      )
      .map(describeEntry);

  /** A room's order, each press with its resolved target and the reward its rerolled item drew. */
  const resolvedOrder = (project: ProjectDocument, occurrenceId: string) => {
    const biome = project.route.biomes.find((entry) =>
      entry.topology?.occurrences.some((candidate) => candidate.occurrenceId === occurrenceId),
    )!;
    const topology = biome.topology!;
    return occurrence(project, occurrenceId).roomActions.order.map((action) => {
      if (action.kind !== 'reroll') return action;
      const owner = roomRerollOwner(
        createBiomeAddress(project.route.routeKey, biome.biomeKey),
        topology,
        occurrenceId as OccurrenceId,
        action,
      );
      const reward = rerollResult(topology, owner, action.rerollId);
      return {
        ...action,
        target: resolveRerollTarget(topology, action) ?? action.target,
        ...(reward === undefined ? {} : { reward }),
      };
    });
  };

  /** The targets the engine publishes on a reroll surface of the plan. */
  const publishedTargets = (project: ProjectDocument, surface: RerollSurface) =>
    rerollSurfaceForProjectEvaluationAssembly(
      simulateProjectAssembly(catalog, project),
      surface,
    )?.targets.map(({ target }) => target);

  const pressesOf = (project: ProjectDocument, occurrenceId: string) =>
    resolvedOrder(project, occurrenceId).filter((action) => action.kind === 'reroll');

  /** A biome's Hub actions, each press with the reward its rerolled board door drew. */
  const hubActions = (project: ProjectDocument) => {
    const biome = project.route.biomes[0]!;
    const hub = biome.topology!.decisions.find((decision) => decision.kind === 'hub');
    if (hub?.kind !== 'hub') return [];
    return hub.actions.map((action) => {
      if (action.kind !== 'reroll') return action;
      const reward = rerollResult(
        biome.topology!,
        hubRerollOwner(createBiomeAddress(project.route.routeKey, biome.biomeKey), hub, action),
        action.rerollId,
      );
      return { ...action, ...(reward === undefined ? {} : { reward }) };
    });
  };

  /** What an owner's rerolled item holds: the drawn reward with its outcomes. */
  const rerolledAt = (
    project: ProjectDocument,
    occurrenceId: string,
    owner: Parameters<typeof rerolledRewardOf>[1],
  ) => rerolledRewardOf(occurrence(project, occurrenceId), owner);

  it("redraws the first door that can have drawn the store's lost reward", () => {
    const imported = projectFromRunRecord(
      catalog,
      withReroll(oceanus1010(), 20, 'RunProgress', { MaxHealthDrop: -1 }),
    );
    expect(rerollLines(imported, 20)).toEqual(['assumption reroll r20 occurrence@G-r20']);
    expect(pressesOf(imported.project, 'G-r20')).toEqual([
      {
        kind: 'reroll',
        rerollId: 'r1',
        target: { kind: 'door', exitKey: 'exit1', occurrenceId: 'G-r20-d609581' },
        reward: { rewardType: 'StackUpgrade' },
      },
    ]);
    expect(reward(imported.project, 'G-r20-d609581').offer).toEqual({
      rewardType: 'MaxHealthDrop',
    });
  });

  it('finds a press a gain hid from the recorded count by the pool the plan runs ahead', () => {
    const imported = projectFromRunRecord(
      catalog,
      withReroll(oceanus1010(), 20, 'RunProgress', { MaxHealthDrop: -1 }, false),
    );
    expect(rerollLines(imported, 20)).toEqual(['assumption reroll r20 occurrence@G-r20']);
    expect(pressesOf(imported.project, 'G-r20')).toHaveLength(1);
  });

  /**
   * Erebus of run 1010 through F_MiniBoss02 with The Enchantress held from
   * the start in Channeled Cast's place, its three rerolls kept in every
   * entry save.
   */
  function erebusWithEnchantress(): RunRecord {
    const record = fixture('underworld-1010');
    const rooms = record.rooms.slice(0, 6).map((room) => ({
      ...room,
      entry: { ...room.entry, numRerolls: 3 },
    }));
    const { exit: _exit, ...last } = rooms[5]!;
    void _exit;
    return {
      ...record,
      loadout: {
        ...record.loadout,
        arcana: record.loadout.arcana.map((card) =>
          card.name === 'ChanneledCast' ? { name: 'DoorReroll', level: 3 } : card,
        ),
      },
      route: { biomes: ['F'], dream: false },
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [...rooms.slice(0, 5), last],
    };
  }

  it("searches a room's door press with its Artificer replacement, not the room's first used type", () => {
    // F_Combat22's Artificer replaced its Gift with Magick; a Max Health use the
    // room also shows would otherwise take the replacement.
    const base = withReroll(erebusWithEnchantress(), 3, 'RunProgress', { MaxHealthDrop: -1 });
    const record: RunRecord = {
      ...base,
      rooms: base.rooms.map((room, index) =>
        index === 3 ? { ...room, uses: { MaxHealthDrop: 1, ...room.uses } } : room,
      ),
    };
    const imported = projectFromRunRecord(catalog, record);
    expect(rerollLines(imported, 3)).toEqual(['assumption reroll r3 occurrence@F-r3']);
    expect(pressesOf(imported.project, 'F-r3')).toEqual([
      {
        kind: 'reroll',
        rerollId: 'r1',
        target: { kind: 'door', exitKey: 'exit1', occurrenceId: 'F-r3-d786704' },
        reward: { rewardType: 'MaxManaDrop' },
      },
    ]);
    expect(
      Object.values(occurrence(imported.project, 'F-r3').acquisitionSites ?? {}).flatMap((site) =>
        Object.values(site?.pickupEntries ?? {}).map((entry) => entry?.offer.rewardType),
      ),
    ).toEqual(['MaxManaDrop']);
    expect(imported.report.rooms?.[3]).toMatchObject({ verdict: 'accepted' });
    expect(mismatchLines(imported.report)).toEqual([]);
  });

  it('stops at a pool spend the stores do not show, reporting the pool it leaves ahead', () => {
    const record = oceanus1010();
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index > 20 && room.entry?.numRerolls !== undefined
          ? { ...room, entry: { ...room.entry, numRerolls: room.entry.numRerolls - 1 } }
          : room,
      ),
    });
    expect(imported).toMatchObject({
      kind: 'stopped',
      stop: { area: 'reroll', code: 'entryMismatch', record: { roomIndex: 20 } },
    });
    expect(rerollLines(imported, 20)).toEqual([
      'mismatch reroll r20 -',
      'unsupportedArea reroll r20 -',
      'mismatch reroll r21 -',
      'stopped reroll r20 -',
    ]);
    expect(mismatchLines(imported.report)).toEqual([
      'reroll r20 rerolls: 1 | 0',
      'reroll r21 NumRerolls: 8 | 9',
    ]);
  });

  it('authors recorded Well and Pool rerolls unpinned, placing purchases and sales on the last', () => {
    const record = fixture('underworld');
    const rooms = record.rooms.slice(0, 14);
    const { exit: _exit, ...last } = rooms[13]!;
    void _exit;
    const imported = projectFromRunRecord(catalog, {
      ...record,
      route: { biomes: ['F'], dream: false },
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [...rooms.slice(0, 13), { ...last, spentRerolls: { WellShop: 1, SellTraits: 1 } }],
    });
    const postboss = occurrence(imported.project, 'F-r11:postboss');
    // The opening stock stays the initial roll; the record keeps no later roll's content.
    expect(postboss.stygianWell?.offerKeyBySlot.secondRight).toBe('TemporaryForcedSecretDoorTrait');
    expect(postboss.roomActions.order.slice(2)).toEqual([
      { kind: 'rerollStygianWell', rerollId: 'r1' },
      { kind: 'rerollPurgingPool', rerollId: 'r1' },
      // Placed rows record the item content they act on.
      {
        kind: 'purchaseStygianWellOffer',
        generationKey: 'r1:secondRight',
        content: ['TemporaryForcedSecretDoorTrait'],
      },
      { kind: 'sellPurgingPoolTrait', slotKey: 'left', rollKey: 'r1', content: ['BoonDecayBoon'] },
    ]);
    expect(postboss.stygianWell?.rerollOfferKeyBySlot).toEqual({
      r1: { secondRight: 'TemporaryForcedSecretDoorTrait' },
    });
    expect(postboss.purgingPool?.rerollTraitKeyBySlot).toEqual({ r1: { left: 'BoonDecayBoon' } });
    expect(
      imported.report.entries
        .filter((entry) => entry.reason === 'assumption' && entry.record?.roomIndex === 13)
        .map(describeEntry),
    ).toEqual(
      expect.arrayContaining([
        'assumption well r13 roomFeature@F-r11:postboss',
        'assumption pool r13 roomFeature@F-r11:postboss',
      ]),
    );
  });

  it('reports a Well reroll in a room whose plan holds no Well', () => {
    const record = oceanus1010();
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 20 ? { ...room, spentRerolls: { WellShop: 1 } } : room,
      ),
    });
    expect(rerollLines(imported, 20)).toEqual(['unsupportedArea reroll r20 -']);
  });

  it("solves a bracket whose stores refilled, and keeps the taken door's screen", () => {
    // G_Shop01's MiniBoss doors refill RunProgress; the extra Boon is the taken door's first draw.
    const imported = projectFromRunRecord(
      catalog,
      withReroll(oceanus1010(), 17, 'RunProgress', { Boon: -1 }),
    );
    expect(rerollLines(imported, 17)).toEqual(['assumption reroll r17 occurrence@G-r17']);
    expect(reward(imported.project, 'G-r18').offer).toEqual({
      rewardType: 'Boon',
      payload: { kind: 'BoonSource', source: 'AresUpgrade' },
    });
    const g = createBiomeAddress('Underworld', 'G');
    expect(
      rerolledAt(
        imported.project,
        'G-r18',
        createIncomingRewardAddress(g, 'G-r18' as OccurrenceId),
      ),
    ).toMatchObject({
      offer: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
      traitOffersByAcquisitionRole: {
        source: { giverKey: 'Zeus', rerolledScreens: [{ options: expect.any(Array) }] },
      },
    });
  });

  it('leaves the press unplaced and unresolved when no owner reproduces the saved stores', () => {
    // The saves claim a refill the plan's press, with its reward still in store, does not make,
    // whichever door it redrew: no press is guessed.
    const imported = projectFromRunRecord(
      catalog,
      withReroll(oceanus1010(), 20, 'RunProgress', {
        ...fill('RunProgress', 'Underworld'),
        MaxHealthDrop: fill('RunProgress', 'Underworld')['MaxHealthDrop']! - 1,
      }),
    );
    expect(rerollLines(imported, 20)).toEqual([
      'unsupportedArea reroll r20 -',
      expect.stringMatching(/^mismatch stores r21 /),
      expect.stringMatching(/^mismatch reroll r21 /),
    ]);
    expect(pressesOf(imported.project, 'G-r20')).toEqual([]);
  });

  it('leaves every press unplaced where no press of any door reproduces the saved stores', () => {
    // Four presses over G_Combat15's three doors; the saves claim a refill none makes. The room
    // search takes each press as a move, every door and order judged within its guard, so
    // nothing is cut short: no press is placed, each reported, and the next save refuses the room.
    const pressed = [{ MaxManaDrop: -1 }, { MaxManaDrop: -1 }, { MaxHealthDrop: -1 }].reduce(
      (record, delta) => withReroll(record, 20, 'RunProgress', delta),
      withReroll(oceanus1010(), 20, 'RunProgress', {
        ...fill('RunProgress', 'Underworld'),
        MaxHealthDrop: fill('RunProgress', 'Underworld')['MaxHealthDrop']! - 1,
      }),
    );
    const imported = projectFromRunRecord(catalog, pressed);
    expect(rerollLines(imported, 20)).toEqual([
      ...Array<string>(4).fill('unsupportedArea reroll r20 -'),
      expect.stringMatching(/^mismatch stores r21 /),
      expect.stringMatching(/^mismatch reroll r21 /),
    ]);
    expect(pressesOf(imported.project, 'G-r20')).toEqual([]);
  });

  it("redraws the first exit's Fields cage that can have drawn the bracket's lost Boon", () => {
    const imported = projectFromRunRecord(
      catalog,
      withReroll(fixture('underworld-1010'), 28, 'RunProgress', { Boon: -1 }),
    );
    expect(rerollLines(imported, 28)).toEqual(['assumption reroll r28 occurrence@H-r28']);
    expect(pressesOf(imported.project, 'H-r28')).toMatchObject([
      {
        target: { kind: 'cage', occurrenceId: 'H-r28-d565616', slotKey: 'cage1' },
        reward: { rewardType: 'HermesUpgrade' },
      },
    ]);
    // The press takes the cage target the engine publishes on the Bridge's doors.
    expect(
      publishedTargets(imported.project, {
        kind: 'doors',
        occurrence: createOccurrenceAddress(
          createBiomeAddress('Underworld', 'H'),
          'H-r28' as OccurrenceId,
        ),
      }),
    ).toContainEqual(pressesOf(imported.project, 'H-r28')[0]?.target);
    const fields = occurrence(imported.project, 'H-r28-d565616').state;
    expect(fields.kind === 'fieldsCombat' && fields.cages['cage1']?.offer).toMatchObject({
      rewardType: 'Boon',
    });
    // The bracket's first exit is H_Combat05, never entered, so its redrawn cage shows no screen.
    expect(
      rerolledAt(
        imported.project,
        'H-r28-d565616',
        createLocalRewardAddress(
          createBiomeAddress('Underworld', 'H'),
          'H-r28-d565616' as OccurrenceId,
          'cages',
          'cage1',
        ),
      ),
    ).toMatchObject({
      offer: { rewardType: 'HermesUpgrade' },
      traitOffersByAcquisitionRole: { self: null },
    });
  });

  it("redraws a ship wheel's offer before the wheel is used, either offer an assumption", () => {
    const imported = projectFromRunRecord(
      catalog,
      throughRoom(
        withReroll(surfaceWithEnchantress(), 22, 'MetaProgress', { MetaCurrencyBigDrop: -1 }),
        22,
      ),
    );
    // A two-wheel ship: the wheel's unpicked offer and the press's replaced draw are solved
    // together. A press of either offer, each first drawn as the store's lost Darkness, leaves
    // the saves alike, so which offer was pressed is an assumption.
    expect(rerollLines(imported, 22)).toEqual(['assumption reroll r22 occurrence@O-r22']);
    const [press] = pressesOf(imported.project, 'O-r22');
    // The press takes an offer target the engine publishes on the wheel.
    expect(
      publishedTargets(imported.project, {
        kind: 'rewardWheel',
        wheel: createRewardWheelAddress(
          createBiomeAddress('Surface', 'O'),
          'O-r22' as OccurrenceId,
          'wheel1',
        ),
      }),
    ).toContainEqual(press?.target);
    expect(resolvedOrder(imported.project, 'O-r22').slice(0, 2)).toMatchObject([
      { kind: 'reroll', rerollId: 'r1', target: { kind: 'wheelOffer', wheelKey: 'wheel1' } },
      { kind: 'chooseRewardWheel', wheelKey: 'wheel1' },
    ]);
    const pressed = press?.target.kind === 'wheelOffer' ? press.target.offerKey : 'offer1';
    const ship = occurrence(imported.project, 'O-r22');
    expect(ship.state.kind === 'shipCombat' && ship.state.wheels['wheel1']?.offers).toMatchObject({
      [pressed]: { offer: { rewardType: 'MetaCurrencyBigDrop' } },
    });
    expect(
      rerolledAt(
        imported.project,
        'O-r22',
        createRewardWheelOfferAddress(
          createBiomeAddress('Surface', 'O'),
          'O-r22' as OccurrenceId,
          'wheel1',
          pressed,
        ),
      )?.offer,
    ).toEqual(press?.reward);
  });

  it("redraws a Hub board door before the Hub's first visit", () => {
    const imported = projectFromRunRecord(
      catalog,
      withReroll(surfaceWithEnchantress(4), 2, 'HubRewards', { WeaponUpgrade: -1 }),
    );
    expect(rerollLines(imported, 2)).toEqual(['assumption reroll r2 hubDecision@N:hub']);
    // The first board door, in the order the engine's stay lists them, that the saves accept.
    expect(hubActions(imported.project).slice(0, 2)).toEqual([
      {
        kind: 'reroll',
        rerollId: 'r1',
        hubSlotKey: 'combat02',
        reward: { rewardType: 'MaxHealthDropBig' },
      },
      { kind: 'roomVisit', hubSlotKey: 'combat03' },
    ]);
    expect(reward(imported.project, 'N-r2-d560725').offer).toEqual({
      rewardType: 'WeaponUpgrade',
    });
  });
  it('redraws a Hub board door in the restored stay whose bracket shows the spend', () => {
    // N_Combat19, never entered, shows MaxManaDropBig until the fourth Hub visit's press.
    const base = withReroll(surfaceWithEnchantress(10), 8, 'HubRewards', { WeaponUpgrade: -1 });
    const record: RunRecord = {
      ...base,
      rooms: base.rooms.map((room, index) =>
        index < 8 || room.name !== 'N_Hub'
          ? room
          : {
              ...room,
              doors: room.doors.map((door) =>
                door.door === 560620 ? { ...door, reward: { type: 'WeaponUpgrade' } } : door,
              ),
            },
      ),
    };
    const imported = projectFromRunRecord(catalog, record);
    expect(rerollLines(imported, 8)).toEqual(['assumption reroll r8 hubDecision@N:hub']);
    expect(hubActions(imported.project).slice(3, 5)).toEqual([
      { kind: 'roomVisit', hubSlotKey: 'combat21' },
      {
        kind: 'reroll',
        rerollId: 'r1',
        hubSlotKey: 'combat19',
        reward: { rewardType: 'WeaponUpgrade' },
      },
    ]);
    expect(reward(imported.project, 'N-r2-d560620').offer).toEqual({
      rewardType: 'MaxManaDropBig',
    });
  });
  it('keeps the first board offer of a Hub board door pressed in a later stay and entered', () => {
    // N_Combat15 shows WeaponUpgrade until the sixth Hub visit presses it to Hera and enters
    // it, so the first board drew WeaponUpgrade where the entry names a Boon, and N_Combat03's
    // own door the Boon it gave N_Combat05.
    const base = withReroll(surfaceWithEnchantress(14), 12, 'HubRewards', { Boon: -1 });
    const record: RunRecord = {
      ...base,
      rooms: base.rooms.map((room, index) => {
        const changed = (door: number, reward: { readonly type: string; lootName?: string }) => ({
          ...room,
          doors: room.doors.map((entry) => (entry.door === door ? { ...entry, reward } : entry)),
        });
        if (index < 12 && room.name === 'N_Hub') return changed(560705, { type: 'WeaponUpgrade' });
        if (index !== 3) return room;
        const side = changed(560755, { type: 'Boon', lootName: 'HeraUpgrade' });
        return {
          ...side,
          entry: {
            ...side.entry!,
            rewardStores: { ...side.entry!.rewardStores, HubRewards: { SpellDrop: 1, Boon: 1 } },
          },
        };
      }),
    };
    const imported = projectFromRunRecord(catalog, record);
    // The walk reaches the last room; only the press's door is assumed.
    expect(imported.report.entries.map(describeEntry)).toEqual([
      'notInRecord previousRuns r- route@-',
      'assumption reroll r12 hubDecision@N:hub',
    ]);
    expect(hubActions(imported.project)).toContainEqual(
      expect.objectContaining({ kind: 'reroll', hubSlotKey: 'combat15' }),
    );
    expect(reward(imported.project, 'N-r13').offer).toEqual({ rewardType: 'WeaponUpgrade' });
  });
  it('reports a door pressed twice in one restored Hub stay', () => {
    // The visit saves one door change, but the stores lose two draws: the first press's is lost.
    const base = withReroll(
      withReroll(surfaceWithEnchantress(10), 8, 'HubRewards', { WeaponUpgrade: -1 }),
      8,
      'HubRewards',
      { MaxHealthDropBig: -1 },
    );
    const record: RunRecord = {
      ...base,
      rooms: base.rooms.map((room, index) =>
        index < 8 || room.name !== 'N_Hub'
          ? room
          : {
              ...room,
              doors: room.doors.map((door) =>
                door.door === 560620 ? { ...door, reward: { type: 'WeaponUpgrade' } } : door,
              ),
            },
      ),
    };
    const imported = projectFromRunRecord(catalog, record);
    // Neither press is placed, so the stay's departure keeps both draws and both spends.
    expect(rerollLines(imported, 8)).toEqual([
      'unsupportedArea reroll r8 -',
      'unsupportedArea reroll r8 -',
      'mismatch stores r9 -',
      'mismatch reroll r9 -',
    ]);
    const hub = imported.project.route.biomes[0]!.topology!.decisions.find(
      (decision) => decision.kind === 'hub',
    );
    expect(hub?.kind === 'hub' && hub.actions.some((action) => action.kind === 'reroll')).toBe(
      false,
    );
  });
  it("authors a rerolled screen's final rows no first screen shows after a guessed earlier screen", () => {
    // The Surface victory through N_Combat03 with The Champions held in
    // Strength's place, N_Combat03's Hub board door showing Apollo, and its
    // Apollo screen rerolled once to Back Burner and two other non-core boons:
    // a first screen would show one of Apollo's unheld core boons.
    const record = throughRoom(fixture('surface-victory'), 3);
    const apolloDoor = (doors: RunRecord['rooms'][number]['doors']) =>
      doors.map((door) =>
        door.room === 'N_Combat03'
          ? { ...door, reward: { type: 'Boon', lootName: 'ApolloUpgrade' } }
          : door,
      );
    const row = (name: string, chosen = false) => ({ name, rarity: 'Common', chosen });
    const imported = projectFromRunRecord(catalog, {
      ...record,
      loadout: {
        ...record.loadout,
        arcana: record.loadout.arcana.map((card) =>
          card.name === 'LowHealthBonus' ? { name: 'ScreenReroll', level: 3 } : card,
        ),
      },
      rooms: record.rooms.map((room, index) => {
        const entry = { ...room.entry, numRerolls: index > 3 ? 2 : 3 };
        if (index === 2) return { ...room, doors: apolloDoor(room.doors), entry };
        if (index === 4)
          return {
            ...room,
            doors: apolloDoor(room.doors),
            entry: {
              ...entry,
              traits: { ApolloBlindBoon: { rarity: 'Common' } },
              elements: { Fire: 2 },
            },
          };
        if (index !== 3) return { ...room, entry };
        return {
          ...room,
          spentRerolls: { '2000001': 1 },
          reward: { ...room.reward, lootName: 'ApolloUpgrade' },
          uses: { EphyraExitDoorReturn: 1, ApolloUpgrade: 1 },
          npcInteractions: { ApolloUpgrade: 1 },
          traitScreens: [
            {
              giver: 'ApolloUpgrade',
              options: [
                row('ApolloBlindBoon', true),
                row('PerfectDamageBonusBoon'),
                row('ApolloCastAreaBoon'),
              ],
            },
          ],
          traits: {
            ...room.traits,
            acquired: room.traits.acquired.map((trait) => ({
              ...trait,
              name: 'ApolloBlindBoon',
              rarity: 'Common',
            })),
          },
          entry,
        };
      }),
    });
    expect(imported.kind).toBe('complete');
    expect(imported.report.rooms?.[3]).toMatchObject({ verdict: 'accepted' });
    const state = occurrence(imported.project, 'N-r3').state;
    expect(
      'reward' in state ? state.reward?.traitOffersByAcquisitionRole['source'] : undefined,
    ).toMatchObject({
      options: [
        { traitKey: 'ApolloBlindBoon', rarity: 'Common' },
        { traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
        { traitKey: 'ApolloCastAreaBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option1',
      rerolledScreens: [expect.anything()],
    });
    // The guessed screen is reported once; the reroll is not authored again.
    expect(rerollLines(imported, 3)).toEqual([
      'notInRecord reroll r3 traitOffer@N-r3:source -> ReplaceTraitOffer(N-r3 ApolloBlindBoon|PerfectDamageBonusBoon|ApolloCastAreaBoon#option1)',
    ]);
    expect(mismatchLines(imported.report)).toEqual([]);
  });

  it("authors a bought boon's rerolled final rows no first screen shows after a guessed earlier screen", () => {
    // The live Underworld recording through F_PreBoss01 with The Champions held
    // in Strength's place, and the World Shop's bought Apollo boon rerolled once
    // to rows without Apollo's unheld core boons, Vow of Denial banning the rest.
    const record = throughRoom(fixture('underworld-live'), 11);
    const row = (name: string, rarity: string, chosen = false) => ({ name, rarity, chosen });
    const imported = projectFromRunRecord(catalog, {
      ...record,
      loadout: {
        ...record.loadout,
        arcana: record.loadout.arcana.map((card) =>
          card.name === 'LowHealthBonus' ? { name: 'ScreenReroll', level: 3 } : card,
        ),
      },
      rooms: record.rooms.map((room, index) =>
        index !== 11
          ? room
          : {
              ...room,
              spentRerolls: { '1': 1 },
              bannedTraits: ['PerfectDamageBonusBoon', 'ElementalRallyBoon'],
              traitScreens: [
                {
                  giver: 'ApolloUpgrade',
                  options: [
                    row('ApolloExCastBoon', 'Common', true),
                    row('PerfectDamageBonusBoon', 'Common'),
                    row('ElementalRallyBoon', 'Epic'),
                  ],
                },
              ],
              traits: {
                ...room.traits,
                acquired: room.traits.acquired.map((trait) =>
                  trait.name === 'ApolloSprintBoon'
                    ? { ...trait, name: 'ApolloExCastBoon', rarity: 'Common' }
                    : trait,
                ),
              },
            },
      ),
    });
    expect(imported.kind).toBe('complete');
    const state = occurrence(imported.project, 'F-r11').state;
    expect(
      'shop' in state
        ? state.shop?.offers['Boon']?.reward?.traitOffersByAcquisitionRole['source']
        : undefined,
    ).toMatchObject({
      options: [
        { traitKey: 'ApolloExCastBoon', rarity: 'Common' },
        { traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
        { traitKey: 'ElementalRallyBoon', rarity: 'Epic' },
      ],
      selectedOptionKey: 'option1',
      rerolledScreens: [expect.anything()],
    });
    expect(
      imported.report.entries
        .filter((entry) => entry.record?.roomIndex === 11)
        .filter((entry) => entry.area === 'traitOffer' || entry.area === 'reroll')
        .map(describeEntry),
    ).toEqual([
      'notInRecord reroll r11 traitOffer@F-r11:source -> ReplaceTraitOffer(F-r11 ApolloExCastBoon|PerfectDamageBonusBoon|ElementalRallyBoon#option1)',
    ]);
  });
});
