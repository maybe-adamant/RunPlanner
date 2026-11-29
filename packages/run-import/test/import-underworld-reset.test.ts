import { beforeAll, describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import type { ProjectDocument, RoomOccurrence } from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { projectFromRunRecord, RunImportWalk, type RunImport } from '../src/import';
import {
  fixture,
  describeEntry,
  occurrence,
  reward,
  grouped,
  entryLines,
  mismatchLines,
  enteredRooms,
} from './support/run-import';

/** A Fields room's state with its first cage's Path of Stars nodes unchosen. */
function withoutCage1Hex(state: RoomOccurrence['state']): RoomOccurrence['state'] {
  const cage = state.kind === 'fieldsCombat' ? state.cages['cage1'] : undefined;
  if (state.kind !== 'fieldsCombat' || cage == null) return state;
  const { hexActivationsByAcquisitionRole: _hex, ...rest } = cage;
  void _hex;
  return { ...state, cages: { ...state.cages, cage1: rest } };
}

describe('run import of the Underworld attempt reset at H_Combat04', () => {
  const record = fixture('underworld-1010');
  let imported: RunImport;
  beforeAll(() => {
    imported = projectFromRunRecord(catalog, record);
  });

  it('ends the plan after the last room before the reset in H_Combat04', () => {
    // The run was abandoned in H_Combat04, so its open questions are past the plan's end.
    expect(imported).toMatchObject({
      kind: 'complete',
      report: { end: { cause: 'abandoned', record: { roomIndex: record.rooms.length - 2 } } },
    });
    expect(enteredRooms(imported.project)).toEqual(
      record.rooms.slice(0, -1).map((room) => room.name),
    );
  });

  it("imports each Artificer boon from its god's screen", () => {
    const boon = (occurrenceId: string) =>
      Object.values(occurrence(imported.project, occurrenceId).acquisitionSites ?? {}).flatMap(
        (site) => Object.values(site.pickupEntries ?? {}),
      )[0];
    expect(boon('F-r1')).toMatchObject({
      offer: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ZeusUpgrade' } },
      traitOffersByAcquisitionRole: { source: { giverKey: 'Zeus', selectedOptionKey: 'option2' } },
    });
    expect(boon('F-r8')).toMatchObject({
      offer: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'AresUpgrade' } },
      traitOffersByAcquisitionRole: { source: { giverKey: 'Ares', selectedOptionKey: 'option1' } },
    });
  });

  it('splits the boss Arcana between Judgment and the Crystal Figurine', () => {
    const fBoss = occurrence(imported.project, 'F-r11:boss').encounters;
    expect([...(fBoss.judgmentArcanaKeysByPhase?.['Encounter'] ?? [])].sort()).toEqual([
      'BonusHealth',
      'DoorReroll',
      'ScreenReroll',
      'StatusVulnerability',
      'TradeOff',
    ]);
    expect([...(fBoss.figurineArcanaKeysByPhase?.['Encounter'] ?? [])].sort()).toEqual([
      'EpicRarityBoost',
      'StartingGold',
    ]);
    expect(
      occurrence(imported.project, 'G-r22:boss').encounters.judgmentArcanaKeysByPhase?.[
        'Encounter'
      ],
    ).toHaveLength(5);
  });

  it("imports the racked Gorgon Amulet's Athena at H_Combat07's first cage", () => {
    // The passive encounter starts late (`DelayedStart`), so it never runs encounter-start effects.
    // The cage the record opened first fights first: its slot is a draw order no save shows, and
    // the search fills Cage01's, so Cage01's Unlock row leads the room.
    expect(occurrence(imported.project, 'H-r26').encounters.gorgonResultByPhase).toMatchObject({
      Passive: { athenaTriggerConditionMet: false },
      Cage02: { athenaTriggerConditionMet: false },
      Cage01: {
        athenaTriggerConditionMet: true,
        athenaOffer: {
          traitKeys: [
            'InvulnerabilityCastBoon',
            'FocusLastStandBoon',
            'RetaliateInvulnerabilityBoon',
          ],
          selectedOptionKey: 'option1',
        },
      },
    });
  });

  it("imports Gorgon's Athena into a Fields room whose cage order is already authored", () => {
    // The room as authored before its Athena screen: the cage order without the Gorgon's action.
    const withoutAthena: ProjectDocument = {
      ...imported.project,
      route: {
        ...imported.project.route,
        biomes: imported.project.route.biomes.map((biome) => ({
          ...biome,
          topology: biome.topology && {
            ...biome.topology,
            occurrences: biome.topology.occurrences.map((entry) =>
              entry.occurrenceId !== 'H-r26'
                ? entry
                : {
                    ...entry,
                    state: withoutCage1Hex(entry.state),
                    encounters: {
                      ...entry.encounters,
                      gorgonResultByPhase: {
                        ...entry.encounters.gorgonResultByPhase,
                        Cage01: { athenaTriggerConditionMet: false },
                      },
                    },
                    roomActions: {
                      ...entry.roomActions,
                      order: entry.roomActions.order.filter(
                        (action) => action.kind !== 'interactGorgon',
                      ),
                    },
                  },
            ),
          },
        })),
      },
    };
    const room = occurrence(withoutAthena, 'H-r26');
    expect(room.encounters.gorgonResultByPhase?.['Cage01']?.athenaOffer).toBeUndefined();
    expect(room.roomActions.order.some((action) => action.kind === 'interactGorgon')).toBe(false);
    expect(room.roomActions.order.length).toBeGreaterThan(0);
    const walk = new RunImportWalk(
      catalog,
      record,
      simulateProjectAssembly(catalog, withoutAthena),
      [],
    );
    walk.sweepRoom(26);
    // Athena follows the first cage in fight order, Cage01's Unlock row before Cage02's;
    // its Gorgon row joins the authored order.
    expect(
      room.roomActions.order.flatMap((action) =>
        action.kind === 'completeFieldsCage' ? [action.phaseKey] : [],
      ),
    ).toEqual(['Cage01', 'Cage02']);
    const restored = occurrence(walk.assembly.project, 'H-r26');
    const athena = Object.entries(restored.encounters.gorgonResultByPhase ?? {}).filter(
      ([, result]) => result.athenaOffer != null,
    );
    expect(athena).toEqual([
      [
        'Cage01',
        expect.objectContaining({
          athenaTriggerConditionMet: true,
          athenaOffer: expect.objectContaining({ selectedOptionKey: 'option1' }),
        }),
      ],
    ]);
    expect(restored.roomActions.order).toContainEqual({
      kind: 'interactGorgon',
      phaseKey: 'Cage01',
    });
  });

  it("buys G_PreBoss01's Travel Deal refill as the Poseidon boon its room used", () => {
    const preboss = occurrence(imported.project, 'G-r22');
    expect(preboss.state.kind === 'shop' && preboss.state.shop?.travelDealRefill).toMatchObject({
      optionKey: 'RandomLoot',
      reward: {
        offer: {
          rewardType: 'RandomLoot',
          payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' },
        },
        traitOffersByAcquisitionRole: {
          source: { giverKey: 'Poseidon', selectedOptionKey: 'option3' },
        },
      },
    });
    expect(preboss.roomActions.order).toContainEqual(
      expect.objectContaining({
        kind: 'interactAcquisitionEntry',
        siteKey: 'roomExit',
        entryKey: 'travelDealRefill',
      }),
    );
  });

  it("imports Aspect of Selene's rolled tree without its God Sent nodes", () => {
    expect(imported.project.route.loadout.aspectHexTree).toMatchObject({ layoutKey: 'Pyramid' });
    expect(imported.project.route.loadout.aspectHexTree?.nodes['4:3']).toBeUndefined();
  });

  it('reports every value the record did not answer exactly', () => {
    expect(grouped(imported.report)).toEqual({
      // G_PreBoss01's Travel Deal refill is the one value its room's uses and save fit: no assumption.
      // Artificer replacements follow from the rooms' uses and saves through the room search.
      assumption: {
        fields: 4,
        reroll: 1,
        // G_Shop01's two purchases leave no stamp to order them.
        roomActionOrder: 4,
        traitOffer: 1,
      },
      notInRecord: {
        fields: 1,
        // The record predates the locked-door fight count and the previous-run history.
        lockedDoors: 1,
        previousRuns: 1,
        // Each rerolled screen's earlier screen is a guess: the record keeps the final one.
        reroll: 2,
      },
    });
    expect(entryLines(imported.report)).toEqual([
      'assumption roomActionOrder r6 occurrence@F-r6',
      'assumption roomActionOrder r13 occurrence@F-r11:postboss',
      'assumption roomActionOrder r17 occurrence@G-r17',
      'assumption traitOffer r22 traitOffer@G-r22:source -> ReplaceTraitOffer(G-r22 ZeusManaBoon|CastAnywhereBoon|ElementalDamageFloorBoon#option3)',
      // Its one screen reroll names a loot object id; the first rerollable screen takes it.
      'assumption reroll r22 traitOffer@G-r22:source -> ReplaceTraitOffer(G-r22 ZeusManaBoon|CastAnywhereBoon|ElementalDamageFloorBoon#option3)',
      // An optional reward collected in combat has no saved point.
      'assumption fields r26 fieldsSpatial@H-r26 -> ReplaceFieldsSpatialPoint(H-r26)',
      'assumption fields r26 localReward@H-r26-d564448:cage1 -> ReplaceLocalReward(H-r26-d564448 MaxManaDrop)',
      // Only orders another sequence of the same moves also fits are order assumptions.
      'assumption roomActionOrder r26 occurrence@H-r26',
      'assumption fields r27 localReward@H-r27-d621470:cage1 -> ReplaceLocalReward(H-r27-d621470 HermesUpgrade)',
      'assumption fields r28 localReward@H-r28-d565616:cage1 -> ReplaceLocalReward(H-r28-d565616 HermesUpgrade)',
    ]);
    expect(mismatchLines(imported.report)).toEqual([]);
  });

  it("authors each screen's recorded rerolls on its final rows", () => {
    // The record keeps only the final screen; the rerolled one is a guessed legal screen.
    expect(reward(imported.project, 'G-r18').traitOffersByAcquisitionRole['source']).toMatchObject({
      giverKey: 'Zeus',
      rerolledScreens: [{ options: expect.any(Array) }],
    });
    const preboss = occurrence(imported.project, 'G-r22').state;
    expect(
      preboss.kind === 'shop' &&
        preboss.shop?.offers['Boon']?.reward?.traitOffersByAcquisitionRole['source'],
    ).toMatchObject({ giverKey: 'Zeus', rerolledScreens: [{ options: expect.any(Array) }] });
  });

  it('reports door rerolls the stores do not show as an unsupported area', () => {
    const rerolled = projectFromRunRecord(catalog, {
      ...record,
      route: { ...record.route, biomes: ['F'] },
      rooms: record.rooms
        .slice(0, 14)
        .map((room, index) => (index === 5 ? { ...room, rerolls: 2 } : room)),
    });
    expect(
      rerolled.report.entries.filter((entry) => entry.area === 'reroll').map(describeEntry),
    ).toEqual([
      // The recorded count against the plan's pool, which no saved spend moved.
      'mismatch reroll r5 -',
      'unsupportedArea reroll r5 -',
      'unsupportedArea reroll r5 -',
    ]);
  });
});
