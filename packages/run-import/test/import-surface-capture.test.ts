import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  createBiomeAddress,
  createHubSlotAddress,
  createRewardWheelOfferAddress,
  occurrenceTrialPick,
  type OccurrenceId,
  type ProjectCommand,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { projectFromRunRecord, type RunImport } from '../src/import';
import type { RunImportReportEntry } from '../src/report';
import type { RunRecord, RunRecordWheel } from '../src/run-record';
import { RunImportWalk } from '../src/import';
import {
  fixture,
  describeEntry,
  occurrence,
  reward,
  grouped,
  entryLines,
  mismatchLines,
  enteredRooms,
  generatedCustomizations,
  throughRoom,
} from './support/run-import';

/** An occurrence's Artificer replacement pickups. */
const replacementEntries = (project: ProjectDocument, occurrenceId: string) =>
  Object.entries(occurrence(project, occurrenceId).acquisitionSites ?? {})
    .filter(([siteKey]) => siteKey.includes('artificerSource:'))
    .flatMap(([, site]) => Object.values(site.pickupEntries ?? {}));

/** The reward types an occurrence's Artificer replacements hold. */
const artificerReplacements = (project: ProjectDocument, occurrenceId: string) =>
  replacementEntries(project, occurrenceId).map((entry) => entry?.offer.rewardType);

describe('run import of the Surface capture', () => {
  const record = fixture('surface');
  let imported: RunImport;
  beforeAll(() => {
    imported = projectFromRunRecord(catalog, record);
  });

  it('pins every Ephyra phantom exit to the return door of its first visit', () => {
    const exits = imported.project.route.biomes
      .flatMap((biome) => biome.topology?.occurrences ?? [])
      .flatMap((occurrence) =>
        occurrence.phantomExit === undefined
          ? []
          : [[occurrence.gameName, occurrence.phantomExit] as const],
      );
    expect(Object.fromEntries(exits)).toMatchObject({
      N_Sub01: { placeholderRoomGameName: 'N_Sub04', rewardType: 'RoomMoneyTinyDrop' },
      N_Combat02: { placeholderRoomGameName: 'N_PreBoss01', rewardType: null },
      N_Combat14: { placeholderRoomGameName: 'N_Combat19', rewardType: 'Boon' },
      N_MiniBoss02: { placeholderRoomGameName: 'N_Shop01', rewardType: null },
    });
  });

  it('enters every recorded room, Hub returns included, and ends before the fatal O_Boss02', () => {
    // The run died in O_Boss02, so the plan ends after its Preboss and its later
    // questions, such as the Postboss Shrine's unseen stock, are past the plan's end.
    expect(imported).toMatchObject({
      kind: 'complete',
      report: { end: { cause: 'death', record: { roomIndex: record.rooms.length - 2 } } },
    });
    expect(enteredRooms(imported.project)).toEqual(
      record.rooms.slice(0, -1).map((room) => room.name),
    );
  });

  it('imports the Hub board, its visit order and the fountain use', () => {
    const hub = imported.project.route.biomes[0]!.topology!.decisions.find(
      (decision) => decision.kind === 'hub',
    );
    expect(
      hub?.kind === 'hub' && hub.openTargets.map((target) => target.hubSlotKey).sort(),
    ).toEqual([
      'combat01',
      'combat02',
      'combat04',
      'combat06',
      'combat10',
      'combat14',
      'combat16',
      'combat22',
      'combat23',
      'miniBoss02',
    ]);
    expect(hub?.kind === 'hub' && hub.actions).toEqual([
      { kind: 'roomVisit', hubSlotKey: 'combat02' },
      { kind: 'roomVisit', hubSlotKey: 'combat14' },
      { kind: 'roomVisit', hubSlotKey: 'combat06' },
      { kind: 'useFountain' },
      { kind: 'roomVisit', hubSlotKey: 'combat10' },
      { kind: 'roomVisit', hubSlotKey: 'combat01' },
      { kind: 'roomVisit', hubSlotKey: 'miniBoss02' },
    ]);
  });

  it('imports Hermes Shrine purchases, rushes and the Reprieve fountain', () => {
    const reprieve = occurrence(imported.project, 'O-r24');
    expect(reprieve.hermesShrine).toMatchObject({
      // A delayed purchase's recorded delay belongs to its item.
      offerBySlot: {
        first: { rewardType: 'ArmorBoost', delay: 8 },
        secondLeft: { rewardType: 'MaxHealthDrop' },
        secondRight: { rewardType: 'ShopHermesUpgrade' },
      },
    });
    // The rush is its own row after the purchase; the rushed item is picked up after it.
    const shrine = reprieve.roomActions.order.filter(
      (action) =>
        action.kind === 'purchaseHermesShrineOffer' ||
        action.kind === 'rushHermesShrineOffer' ||
        action.kind === 'interactAcquisitionEntry',
    );
    expect(reprieve.roomActions.order).toContainEqual({ kind: 'useFountain' });
    expect(shrine.slice(-3)).toMatchObject([
      { kind: 'purchaseHermesShrineOffer', generationKey: 'initial:secondRight' },
      { kind: 'rushHermesShrineOffer', generationKey: 'initial:secondRight' },
      { kind: 'interactAcquisitionEntry', siteKey: 'hermesShrineDelivery' },
    ]);
  });

  it('places gathering points and reads an offered side room reward from its door', () => {
    expect(imported.project.route.resourcePlacements).toMatchObject({
      Pickaxe: { biomeKey: 'O', occurrenceId: 'O-r23' },
      Fishing: { biomeKey: 'N', occurrenceId: 'N:start' },
    });
    // N_Combat10 offered its N_Sub09 door (sideDoor2) without entering it; N_Sub05 stayed shut.
    expect(reward(imported.project, 'N-r2-d617151-sideDoor2').offer).toEqual({
      rewardType: 'RoomMoneyDrop',
    });
  });

  it('generates every side room its main room offered, entered or not', () => {
    // N_Combat06 as if its save had also offered N_Sub10's door.
    const offered = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 9
          ? {
              ...room,
              doors: [
                ...room.doors,
                { door: 558378, room: 'N_Sub10', reward: { type: 'RoomMoneyDrop' } },
              ],
            }
          : room,
      ),
    });
    const sideRooms = offered.project.route.biomes
      .flatMap((biome) => biome.topology?.decisions ?? [])
      .find(
        (decision) =>
          decision.kind === 'localVisit' && decision.sourceOccurrenceId === 'N-r2-d560708',
      );
    expect(sideRooms?.kind === 'localVisit' && sideRooms.targetsBySlot).toMatchObject({
      sideDoor1: { generation: 'generated' },
      sideDoor2: { generation: 'notGenerated' },
    });
  });

  it("keeps the Trial door's pair in door order and takes the god whose screen opened first", () => {
    // The door lists Poseidon then Apollo; Apollo's screen opened before the fight.
    expect(reward(imported.project, 'O-r26').offer).toEqual({
      rewardType: 'Devotion',
      payload: { kind: 'DevotionPair', gods: ['PoseidonUpgrade', 'ApolloUpgrade'] },
    });
    const biome = imported.project.route.biomes.find((entry) => entry.biomeKey === 'O')!;
    expect(
      occurrenceTrialPick(
        catalog,
        createBiomeAddress('Surface', 'O'),
        biome.topology!,
        occurrence(imported.project, 'O-r26'),
      ),
    ).toEqual({
      chosen: { acquisitionRole: 'lootB', god: 'ApolloUpgrade' },
      spurned: { acquisitionRole: 'remainingGod', god: 'PoseidonUpgrade' },
    });
  });

  it('leaves the report and its retractions as they were after a probe', () => {
    const entries: RunImportReportEntry[] = [];
    const walk = new RunImportWalk(
      catalog,
      record,
      simulateProjectAssembly(catalog, imported.project),
      entries,
    );
    const { context } = walk;
    const before = walk.assembly;
    const offer = createRewardWheelOfferAddress(
      createBiomeAddress('Surface', 'O'),
      'O-r25' as OccurrenceId,
      'wheel1',
      'offer2',
    );
    const ship = occurrence(imported.project, 'O-r25').state;
    const solved = ship.kind === 'shipCombat' ? ship.wheels['wheel1']?.offers['offer2'] : undefined;
    const withdrawal: RunImportReportEntry = {
      area: 'wheel',
      reason: 'assumption',
      address: offer,
      record: { roomIndex: 25, visit: 0 },
    };
    context.retractable(
      [offer],
      { kind: 'ReplaceRewardWheelOffer', offer, value: solved!.offer },
      withdrawal,
    );
    // The MetaProgress wheel cannot offer Gold: the finding it reveals is withdrawn as registered.
    const unavailable: ProjectCommand = {
      kind: 'ReplaceRewardWheelOffer',
      offer,
      value: { rewardType: 'RoomMoneyDrop' },
    };
    expect(context.probe(() => context.transaction(() => context.apply(unavailable)))).toBe(true);
    expect(walk.assembly).toBe(before);
    expect(entries).toEqual([]);
    // The retraction survives the probe: outside one, the same finding still withdraws it.
    expect(context.transaction(() => context.apply(unavailable))).toBe(true);
    expect(entries).toEqual([{ ...withdrawal, reason: 'refused' }]);
  });

  it("uses N_PostBoss01's fountain after the Phial its rack equipped there", () => {
    // The rack's keepsake as the Phial, whose fountain then raised a Common boon.
    const postBoss = record.rooms[19]!;
    const { exit: _exit, ...last } = record.rooms[20]!;
    void _exit;
    const result = projectFromRunRecord(catalog, {
      ...record,
      outcome: { kind: 'abandoned', endingRoom: last.name },
      rooms: [
        ...record.rooms.slice(0, 19),
        {
          ...postBoss,
          keepsakeSwap: { from: 'HadesAndPersephoneKeepsake', to: 'FountainRarityKeepsake' },
          traits: {
            ...postBoss.traits,
            acquired: postBoss.traits.acquired.map((trait) =>
              trait.name === 'GoldifyKeepsake'
                ? { ...trait, name: 'FountainRarityKeepsake' }
                : trait,
            ),
            upgraded: [
              {
                name: 'HighHealthOffenseBoon',
                from: { rarity: 'Common', level: 4 },
                to: { rarity: 'Rare', level: 4 },
                worldTime: 490,
              },
            ],
          },
        },
        last,
      ],
    });
    const room = occurrence(result.project, 'N-preboss:postboss');
    const kinds = room.roomActions.order.map((action) => action.kind);
    expect(kinds.indexOf('interactKeepsakeRack')).toBeLessThan(kinds.indexOf('useFountain'));
    expect(room.fountainRarityResult).toEqual({ targetTraitKey: 'HighHealthOffenseBoon' });
  });

  it('imports ship wheels, their conversions and Menace', () => {
    const ship = occurrence(imported.project, 'O-r25').state;
    expect(ship.kind === 'shipCombat' && ship.wheels['wheel1']).toMatchObject({
      storeKey: 'MetaProgress',
      offerCount: 2,
      pickedOfferIndex: 1,
      offers: {
        offer1: { offer: { rewardType: 'MetaCardPointsCommonBigDrop' } },
        offer2: { offer: { rewardType: 'GiftDrop' } },
      },
    });
    expect(ship.kind === 'shipCombat' && ship.wheels['wheel2']?.offers['offer1']).toMatchObject({
      offer: { rewardType: 'SpellDrop' },
      dispositionByAcquisitionRole: { self: { kind: 'timePiece' } },
    });
    // The Artificer replacement is the RunProgress draw the next entry save accepts.
    expect(artificerReplacements(imported.project, 'O-r21')).toEqual(['StackUpgrade']);
    expect(artificerReplacements(imported.project, 'O-r25')).toEqual(['MaxHealthDrop']);
    // N_PreHub01: 10 Carrion and 2 Mudmen rolled, 4 and 1 of them replaced.
    expect(
      occurrence(imported.project, 'N-r1').encounters.customizationByPhase?.['Encounter']?.[
        'generatedComposition'
      ],
    ).toMatchObject({
      menace: [{ waveIndex: 1, conversions: { Carrion: { count: 4 }, Mudman: { count: 1 } } }],
    });
  });

  // N_Combat02 is visited at rooms 3 and 5: as if the return visit had saved its fight, in a
  // record whose walk ends before that visit's turn.
  it('matches Menace on a phase once it ran, from the kills of the visit that recorded it', () => {
    const { encounters, kills } = record.rooms[3]!;
    const moved = throughRoom(
      {
        ...record,
        rooms: record.rooms.map((room, index) =>
          index === 3
            ? { ...room, encounters: [], kills: {} }
            : index === 5
              ? { ...room, encounters, kills: kills ?? {} }
              : room,
        ),
      },
      5,
    );
    const result = projectFromRunRecord(catalog, moved);
    expect(
      occurrence(result.project, 'N-r2-d560725').encounters.customizationByPhase?.['Encounter']?.[
        'generatedComposition'
      ],
    ).toMatchObject({ menace: [{ waveIndex: 1 }] });
    expect(
      result.report.entries
        .filter(
          (entry) =>
            entry.area === 'menace' &&
            entry.address?.kind === 'encounterPhase' &&
            entry.address.owner.occurrenceId === 'N-r2-d560725',
        )
        .map(describeEntry),
    ).toEqual([
      'assumption menace r5 encounterPhase@N-r2-d560725:Encounter -> ReplaceEncounterCustomization(N-r2-d560725 generated)',
      'assumption menace r5 encounterPhase@N-r2-d560725:Encounter -> ReplaceEncounterCustomization(N-r2-d560725 generated)',
    ]);
  });

  it("takes the Artificer replacement the saved stores and next entry save accept, not the room's first used type", () => {
    // O_Combat01's Artificer replaced its Meta pickup with StackUpgrade; a Gold use the room
    // also shows comes first in RunProgress order, but the stores lost no Gold.
    const withGold: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 21 ? { ...room, uses: { ...room.uses, RoomMoneyDrop: 1 } } : room,
      ),
    };
    const result = projectFromRunRecord(catalog, withGold);
    expect(artificerReplacements(result.project, 'O-r21')).toEqual(['StackUpgrade']);
    expect(
      result.report.entries
        .filter((entry) => entry.record?.roomIndex === 21 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual([]);
    expect(result.report.rooms?.[21]).toMatchObject({ verdict: 'accepted' });
  });

  it("takes a ship's Artificer replacement its next entry save shows, reporting the use the room lacks", () => {
    // O_Combat01 without its StackUpgrade use: the room spent no Time Piece, and the save
    // still holds the replacement's Pom, so it is taken and the missing use is reported.
    const unused: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index !== 21) return room;
        const { StackUpgrade: _used, ...uses } = room.uses;
        void _used;
        return { ...room, uses };
      }),
    };
    const result = projectFromRunRecord(catalog, unused);
    expect(result.kind).toBe('complete');
    expect(artificerReplacements(result.project, 'O-r21')).toEqual(['StackUpgrade']);
    expect(result.report.rooms?.[21]).toMatchObject({ verdict: 'accepted' });
    expect(
      result.report.entries
        .filter((entry) => entry.record?.roomIndex === 21 && entry.area !== 'menace')
        .map(describeEntry),
    ).toEqual(['refused reward r21 occurrence@O-r21']);
  });

  it('turns an Artificer replacement to Gold by a later Time Piece of the same ship', () => {
    // O_Combat05 as if its Max Health replacement had been goldified, not taken: a second Time
    // Piece charge is spent in the room, and no use or Max Health trait shows the pickup.
    const goldified: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === 25) {
          const { MaxHealthDrop: _used, ...uses } = room.uses;
          void _used;
          return {
            ...room,
            uses,
            conversions: { artificer: 1, timePiece: 2 },
            traits: {
              ...room.traits,
              acquired: room.traits.acquired.filter(
                (trait) => trait.name !== 'RoomRewardMaxHealthTrait',
              ),
            },
          };
        }
        const timePiece = room.entry?.traits?.['GoldifyKeepsake'];
        if (index < 26 || room.entry === undefined) return room;
        return {
          ...room,
          entry: {
            ...room.entry,
            ...(room.entry.maxHealth === undefined ? {} : { maxHealth: room.entry.maxHealth - 25 }),
            ...(timePiece?.boonConversionUses === undefined
              ? {}
              : {
                  traits: {
                    ...room.entry.traits,
                    GoldifyKeepsake: {
                      ...timePiece,
                      boonConversionUses: timePiece.boonConversionUses - 1,
                    },
                  },
                }),
          },
        };
      }),
    };
    const result = projectFromRunRecord(catalog, goldified);
    expect(result.kind).toBe('complete');
    expect(result.report.rooms?.[25]).toMatchObject({ verdict: 'accepted' });
    const ship = occurrence(result.project, 'O-r25');
    expect(ship.state.kind === 'shipCombat' && ship.state.wheels['wheel1']).toMatchObject({
      offers: {
        offer1: {
          offer: { rewardType: 'MetaCardPointsCommonBigDrop' },
          dispositionByAcquisitionRole: { self: { kind: 'artificer' } },
        },
      },
    });
    expect(
      ship.state.kind === 'shipCombat' && ship.state.wheels['wheel2']?.offers['offer1'],
    ).toMatchObject({
      offer: { rewardType: 'SpellDrop' },
      dispositionByAcquisitionRole: { self: { kind: 'timePiece' } },
    });
    // The replacement is a pickup of its own, which the second charge takes. With no use left
    // to tell the Max pickups apart the saves accept either, and the search's first is authored.
    expect(replacementEntries(result.project, 'O-r25')).toMatchObject([
      {
        offer: { rewardType: 'MaxHealthDrop' },
        dispositionByAcquisitionRole: { self: { kind: 'timePiece' } },
      },
    ]);
    expect(
      result.report.entries
        .filter((entry) => entry.record?.roomIndex === 25 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual([]);
  });

  it('leaves a taken Artificer replacement alone when the Time Piece converts another wheel', () => {
    // O_Combat05 as captured: the Artificer replaced the Meta pickup with the Max Health it
    // used, and its one Time Piece charge took the Spell of the other phase.
    const ship = occurrence(imported.project, 'O-r25');
    expect(
      ship.state.kind === 'shipCombat' && ship.state.wheels['wheel2']?.offers['offer1'],
    ).toMatchObject({ dispositionByAcquisitionRole: { self: { kind: 'timePiece' } } });
    expect(replacementEntries(imported.project, 'O-r25')).toMatchObject([
      {
        offer: { rewardType: 'MaxHealthDrop' },
        dispositionByAcquisitionRole: { self: { kind: 'normal' } },
      },
    ]);
    expect(imported.report.rooms?.[25]).toMatchObject({ verdict: 'accepted' });
    expect(
      imported.report.entries
        .filter((entry) => entry.record?.roomIndex === 25 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual([]);
  });

  it("turns a one-wheel ship's Artificer replacement to Gold by the room's Time Piece", () => {
    // O_Combat01 as if its Pom replacement had been goldified, not taken: no use or level-up
    // shows it, and one more Time Piece charge is gone from the next entry save on.
    const goldified: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === 21) {
          const { StackUpgrade: _used, ...uses } = room.uses;
          void _used;
          return {
            ...room,
            uses,
            conversions: { artificer: 1, timePiece: 1 },
            traits: { ...room.traits, upgraded: [] },
          };
        }
        if (index < 22 || room.entry === undefined) return room;
        const { AphroditeCastBoon: _pom, ...traits } = room.entry.traits ?? {};
        void _pom;
        const charges = index === 22 ? 4 : traits['GoldifyKeepsake']?.boonConversionUses;
        return {
          ...room,
          entry: {
            ...room.entry,
            traits:
              charges === undefined
                ? traits
                : {
                    ...traits,
                    GoldifyKeepsake: { rarity: 'Epic', boonConversionUses: charges - 1 },
                  },
          },
        };
      }),
    };
    const result = projectFromRunRecord(catalog, goldified);
    expect(result.kind).toBe('complete');
    expect(result.report.rooms?.[21]).toMatchObject({ verdict: 'accepted' });
    const ship = occurrence(result.project, 'O-r21');
    expect(
      ship.state.kind === 'shipCombat' && ship.state.wheels['wheel1']?.offers['offer1'],
    ).toMatchObject({ dispositionByAcquisitionRole: { self: { kind: 'artificer' } } });
    expect(replacementEntries(result.project, 'O-r21')).toMatchObject([
      { dispositionByAcquisitionRole: { self: { kind: 'timePiece' } } },
    ]);
    expect(
      result.report.entries
        .filter((entry) => entry.record?.roomIndex === 21 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual([]);
  });

  it("turns a room's Boon reward to Gold by the room's Time Piece", () => {
    // O_MiniBoss01 as if its Poseidon Boon had been goldified: no use, screen or boon shows it,
    // and one more Time Piece charge is gone from the next entry save on.
    const goldified: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === 23) {
          const { PoseidonUpgrade: _used, ...uses } = room.uses;
          void _used;
          const { npcInteractions: _talked, bannedTraits: _banned, ...rest } = room;
          void _talked;
          void _banned;
          return {
            ...rest,
            uses,
            conversions: { timePiece: 1 },
            traitScreens: [],
            traits: {
              ...room.traits,
              acquired: room.traits.acquired.filter(
                (trait) => trait.name !== 'EncounterStartOffenseBuffBoon',
              ),
            },
          };
        }
        if (index < 24 || room.entry === undefined) return room;
        const { EncounterStartOffenseBuffBoon: _boon, ...traits } = room.entry.traits ?? {};
        void _boon;
        const charges = index === 24 ? 3 : traits['GoldifyKeepsake']?.boonConversionUses;
        return {
          ...room,
          entry: {
            ...room.entry,
            elements: { ...room.entry.elements, Water: (room.entry.elements?.['Water'] ?? 1) - 1 },
            bannedTraits: (room.entry.bannedTraits ?? []).filter(
              (name) => name !== 'PoseidonExCastBoon' && name !== 'PoseidonWeaponBoon',
            ),
            traits:
              charges === undefined
                ? traits
                : {
                    ...traits,
                    GoldifyKeepsake: { rarity: 'Epic', boonConversionUses: charges - 1 },
                  },
          },
        };
      }),
    };
    const result = projectFromRunRecord(catalog, goldified);
    expect(result.report.rooms?.[23]).toMatchObject({ verdict: 'accepted' });
    expect(reward(result.project, 'O-r23')).toMatchObject({
      offer: { rewardType: 'Boon' },
      dispositionByAcquisitionRole: { source: { kind: 'timePiece' } },
    });
    expect(
      result.report.entries
        .filter((entry) => entry.record?.roomIndex === 23 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual([]);
  });

  it("converts each of a room's recorded Artificer and Time Piece on its room reward in turn", () => {
    // O_Reprieve01 as if it also recorded an Artificer: both are tried, in order. The Artificer
    // cannot take the Magick reward, which is no Meta reward; the Time Piece still turns it to Gold.
    const both: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 24 ? { ...room, conversions: { artificer: 1, timePiece: 1 } } : room,
      ),
    };
    const result = projectFromRunRecord(catalog, both);
    expect(reward(result.project, 'O-r24')).toMatchObject({
      offer: { rewardType: 'MaxManaDrop' },
      dispositionByAcquisitionRole: { self: { kind: 'timePiece' } },
    });
    expect(
      result.report.entries
        .filter((entry) => entry.record?.roomIndex === 24 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual(['refused conversion r24 occurrence@O-r24']);
  });

  it("turns a Devotion's second god to Gold by the room's Time Piece once it spawns", () => {
    // O_Devotion01 as if its Apollo loot had been goldified: no use or screen shows it.
    const goldified: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 26
          ? {
              ...room,
              conversions: { timePiece: 1 },
              uses: Object.fromEntries(
                Object.entries(room.uses).filter(([name]) => name !== 'ApolloUpgrade'),
              ),
              traitScreens: room.traitScreens.filter((screen) => screen.giver !== 'ApolloUpgrade'),
            }
          : room,
      ),
    };
    const result = projectFromRunRecord(catalog, goldified);
    // Poseidon's screen is now the room's first, so Poseidon is taken and Apollo remains.
    expect(reward(result.project, 'O-r26')).toMatchObject({
      offer: { payload: { gods: ['PoseidonUpgrade', 'ApolloUpgrade'] } },
      dispositionByAcquisitionRole: {
        lootA: { kind: 'normal' },
        remainingGod: { kind: 'timePiece' },
      },
    });
    expect(occurrence(result.project, 'O-r26').roomActions.order).toContainEqual(
      expect.objectContaining({ kind: 'interactIncomingReward', acquisitionRole: 'lootA' }),
    );
    expect(
      result.report.entries
        .filter((entry) => entry.record?.roomIndex === 26 && entry.area === 'conversion')
        .map(describeEntry),
    ).toEqual([]);
  });

  /** O_Combat05 as if its wheels, in `order`, had used one side each: the record no longer says which. */
  const mixedCombat05 = (order: readonly number[]): RunRecord => ({
    ...record,
    rooms: record.rooms.map((room, index) =>
      index === 25
        ? {
            ...room,
            uses: {
              ...Object.fromEntries(
                Object.entries(room.uses).filter(([name]) => name !== 'ShipsSteeringWheelLeft'),
              ),
              ShipsSteeringWheelLeft: 1,
              ShipsSteeringWheelRight: 1,
            },
            wheels: order.map((at): RunRecordWheel => {
              const { store, picked, offers } = room.wheels![at]!;
              return { store, picked, ...(offers === undefined ? {} : { offers }) };
            }),
          }
        : room,
    ),
  });

  it.each([
    ['the converted MetaProgress wheel first', [0, 1]],
    ['the RunProgress wheel first', [1, 0]],
  ])(
    "splits O_Combat05's sides with %s, reporting each wheel's side as an assumption",
    (_name, order) => {
      // Neither side is saved: the room search tries each split, the next entry save accepts
      // one exit state, and the side each wheel took is reported, not hidden.
      const result = projectFromRunRecord(catalog, mixedCombat05(order));
      expect(result.kind).toBe('complete');
      expect(result.report.rooms?.[25]).toMatchObject({ verdict: 'accepted' });
      expect(
        result.report.entries
          .filter((entry) => entry.record?.roomIndex === 25 && entry.area === 'wheel')
          .map((entry) => [
            entry.reason,
            entry.address?.kind === 'rewardWheel' && entry.address.wheelKey,
          ]),
      ).toEqual([
        ['assumption', 'wheel1'],
        ['assumption', 'wheel2'],
      ]);
    },
  );

  it('imports the inverse customization and the recorded boon screen', () => {
    expect(
      occurrence(imported.project, 'N-r2-d617151').encounters.customizationByPhase?.['Encounter']?.[
        'generatedComposition'
      ],
    ).toMatchObject({ kind: 'generated', waveCount: 3, highlightKey: 'Mudman' });
    expect(reward(imported.project, 'N-r2-d560725').traitOffersByAcquisitionRole['source']).toEqual(
      {
        kind: 'traits',
        giverKey: 'Zeus',
        options: [
          { traitKey: 'ZeusSprintBoon', rarity: 'Common' },
          { traitKey: 'ZeusManaBoltBoon', rarity: 'Common' },
          { traitKey: 'BoltRetaliateBoon', rarity: 'Common' },
        ],
        selectedOptionKey: 'option3',
        rarificationActions: [],
      },
    );
    expect(generatedCustomizations(imported.project)).toBe(16);
  });

  it('reports every value the record did not answer exactly', () => {
    expect(grouped(imported.report)).toEqual({
      // O_Combat01, O_Combat02 and O_Combat05 hold one play each: their wheel choices, rewards
      // and replacements follow one another, so the room search finds no other order.
      assumption: { menace: 14, roomActionOrder: 2 },
      // The record predates the previous-run history.
      notInRecord: { menace: 17, previousRuns: 1 },
    });
    expect(entryLines(imported.report)).toEqual([
      'assumption menace r1 encounterPhase@N-r1:Encounter -> ReplaceEncounterCustomization(N-r1 generated)',
      'assumption menace r1 encounterPhase@N-r1:Encounter -> ReplaceEncounterCustomization(N-r1 generated)',
      'assumption menace r3 encounterPhase@N-r2-d560725:Encounter -> ReplaceEncounterCustomization(N-r2-d560725 generated)',
      'assumption menace r3 encounterPhase@N-r2-d560725:Encounter -> ReplaceEncounterCustomization(N-r2-d560725 generated)',
      'assumption menace r9 encounterPhase@N-r2-d560708:Encounter -> ReplaceEncounterCustomization(N-r2-d560708 generated)',
      'assumption menace r11 encounterPhase@N-r2-d617151:Encounter -> ReplaceEncounterCustomization(N-r2-d617151 generated)',
      'assumption menace r11 encounterPhase@N-r2-d617151:Encounter -> ReplaceEncounterCustomization(N-r2-d617151 generated)',
      'assumption menace r13 encounterPhase@N-r2-d617113:Encounter -> ReplaceEncounterCustomization(N-r2-d617113 generated)',
      'assumption menace r13 encounterPhase@N-r2-d617113:Encounter -> ReplaceEncounterCustomization(N-r2-d617113 generated)',
      'assumption roomActionOrder r19 occurrence@N-preboss:postboss',
      'assumption menace r21 encounterPhase@O-r21:Combat1 -> ReplaceEncounterCustomization(O-r21 generated)',
      'assumption menace r22 encounterPhase@O-r22:Combat1 -> ReplaceEncounterCustomization(O-r22 generated)',
      'assumption roomActionOrder r24 occurrence@O-r24',
      'assumption menace r25 encounterPhase@O-r25:Combat1 -> ReplaceEncounterCustomization(O-r25 generated)',
      'assumption menace r25 encounterPhase@O-r25:Combat2 -> ReplaceEncounterCustomization(O-r25 generated)',
      'assumption menace r26 encounterPhase@O-r26:Encounter -> ReplaceEncounterCustomization(O-r26 generated)',
    ]);
    // Each Ephyra room's return door draws what the record shows, so the stores agree.
    expect(mismatchLines(imported.report)).toEqual([]);
  });
});

describe('run import of a death in an Ephyra side room', () => {
  it('ends the plan after the main room, without the side room the run never settled', () => {
    const record = fixture('surface');
    const side = record.rooms.findIndex((room) => room.name === 'N_Sub01');
    const died = {
      ...record,
      rooms: record.rooms.slice(0, side + 1),
      outcome: { ...record.outcome, kind: 'death' as const, endingRoom: 'N_Sub01' },
    } as RunRecord;
    const imported = projectFromRunRecord(catalog, died);
    expect(record.rooms[side - 1]?.name).toBe('N_Combat02');
    expect(imported).toMatchObject({
      kind: 'complete',
      report: { end: { cause: 'death', record: { roomIndex: side - 1 } } },
    });
    // The main room's visit returns to the Hub; the fatal side room is not entered.
    expect(enteredRooms(imported.project)).toEqual([
      'N_Opening01',
      'N_PreHub01',
      'N_Hub',
      'N_Combat02',
      'N_Hub',
    ]);
  });
});

describe('run import of Ephyra side rooms', () => {
  type Room = RunRecord['rooms'][number];
  const record = fixture('surface');
  /** Ephyra's first board visits, abandoned in the last of `rooms`. */
  const ephyra = (rooms: readonly Room[]): RunRecord => ({
    ...record,
    route: { biomes: ['N'], dream: false },
    outcome: { kind: 'abandoned', endingRoom: rooms.at(-1)!.name },
    rooms,
  });
  /** A main room's visit that enters a side room through `door` and returns. */
  const withSideRoom = (main: Room, door: number, side: string): Room[] => {
    const doors = [...main.doors, { door, room: side, reward: { type: 'RoomMoneyDrop' } }];
    const sideRoom = record.rooms[4]!;
    return [
      { ...main, doors, exit: side },
      { ...sideRoom, name: side, exit: main.name },
      { ...record.rooms[5]!, name: main.name, doors, exit: 'N_Hub' },
    ];
  };

  it('gives a side room two main rooms share its own room under each', () => {
    // N_Combat06 (sideDoor2) and N_Combat10 (sideDoor1) both host N_Sub05.
    const rooms = record.rooms;
    const imported = projectFromRunRecord(
      catalog,
      ephyra([
        ...rooms.slice(0, 9),
        ...withSideRoom(rooms[9]!, 560794, 'N_Sub05'),
        rooms[10]!,
        ...withSideRoom(rooms[11]!, 558352, 'N_Sub05'),
        rooms[12]!,
      ]),
    );
    const topology = imported.project.route.biomes[0]!.topology!;
    const hub = topology.decisions.find((decision) => decision.kind === 'hub');
    expect(hub?.kind === 'hub' && hub.openTargets).toHaveLength(10);
    const sideRooms = (source: string) =>
      topology.decisions.find(
        (decision) => decision.kind === 'localVisit' && decision.sourceOccurrenceId === source,
      );
    expect(sideRooms('N-r2-d560708')).toMatchObject({ visitOrder: ['N-r2-d560708-sideDoor2'] });
    // The walk stops in N_Sub05 under N_Combat06 and authors nothing past it, so the later
    // main room holds its own N_Sub05 without a visit order.
    expect(sideRooms('N-r2-d617151')).toMatchObject({
      targetsBySlot: { sideDoor1: { occurrenceId: 'N-r2-d617151-sideDoor1' } },
    });
    expect(imported.report.entries.filter((entry) => entry.area === 'hub')).toEqual([]);
  });

  it('reports a board door the engine refuses to open', () => {
    // Both Ephyra minibosses on one board: only one of them may open.
    const board = record.rooms[2]!;
    const doors = [
      ...board.doors.filter((door) => door.room !== 'N_Combat04'),
      { door: 617043, room: 'N_MiniBoss01', reward: { type: 'RoomMoneyDrop' } },
    ];
    const imported = projectFromRunRecord(
      catalog,
      ephyra([...record.rooms.slice(0, 2), { ...board, doors }, ...record.rooms.slice(3, 7)]),
    );
    expect(imported.report.entries.filter((entry) => entry.area === 'hub')).toContainEqual({
      area: 'hub',
      reason: 'refused',
      address: createHubSlotAddress(createBiomeAddress('Surface', 'N'), 'hub', 'miniBoss01'),
      record: { roomIndex: 2, visit: 0, door: 617043 },
    });
  });
});
