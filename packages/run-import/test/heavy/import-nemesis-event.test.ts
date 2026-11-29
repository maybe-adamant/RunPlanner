import { beforeAll, describe, expect, it } from 'vitest';

import {
  nemesisGeneratedPickupSiteKey,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import type { SemanticFinding } from '@run-planner/engine/simulation';
import { projectFromRunRecord, RunImportWalk, type RunImport } from '../../src/import';
import type { RunRecord, RunRecordRoom } from '../../src/run-record';
import {
  describeEntry,
  entryLines,
  fixture,
  occurrence,
  throughRoom,
  withNemesisBet,
} from '../support/run-import';

/** The free item Nemesis's event left, as the plan holds it. */
const freeItem = (room: RoomOccurrence, phaseKey: string) =>
  room.acquisitionSites?.[nemesisGeneratedPickupSiteKey(phaseKey)]?.pickupEntries?.['result']?.offer
    .rewardType;

const npcLines = (imported: RunImport, roomIndex: number) =>
  imported.report.entries
    .filter((entry) => entry.area === 'npc' && entry.record?.roomIndex === roomIndex)
    .map(describeEntry);

/**
 * Imports a record noting how the record answered each Nemesis question:
 * `answered`, `refused`, `waits`, or `open` when it does not say.
 */
function importObservingNemesisAnswers(record: RunRecord): {
  readonly imported: RunImport;
  readonly outcomes: ReadonlySet<string>;
} {
  const proto = RunImportWalk.prototype as unknown as {
    answer: (this: RunImportWalk, reason: SemanticFinding) => boolean;
  };
  const { answer } = proto;
  const outcomes = new Set<string>();
  proto.answer = function (this: RunImportWalk, reason) {
    const answered = answer.call(this, reason);
    if (reason.code.startsWith('nemesis')) {
      const walk = this as unknown as { refusedAnswer: boolean; waitingAnswer: boolean };
      outcomes.add(
        answered
          ? 'answered'
          : walk.refusedAnswer
            ? 'refused'
            : walk.waitingAnswer
              ? 'waits'
              : 'open',
      );
    }
    return answered;
  };
  try {
    return { imported: projectFromRunRecord(catalog, record), outcomes };
  } finally {
    proto.answer = answer;
  }
}

/**
 * The Circe capture's H_Combat10 as if Nemesis's event had been its Passive
 * encounter and given her free Armor, an item the Fields optional store also
 * holds; the room's two listed optional rewards stay. Her H cage combat two
 * rooms earlier becomes an ordinary one, so the event is eligible.
 */
function nemesisInFields(textLines?: readonly string[]): RunRecord {
  const record = throughRoom(fixture('underworld-circe'), 29);
  return {
    ...record,
    rooms: record.rooms.map((room, index) => {
      if (index === 26)
        return {
          ...room,
          fields: {
            ...room.fields!,
            cages: room.fields!.cages.map((cage, cageIndex) =>
              cageIndex === 0
                ? {
                    ...cage,
                    encounter: { ...cage.encounter, name: 'GeneratedH' },
                  }
                : cage,
            ),
          },
        };
      if (index === 29)
        return {
          ...room,
          encounters: [{ name: 'NemesisRandomEvent' }],
          uses: { ...room.uses, NPC_Nemesis_01: 1, ArmorBoost: 1 },
          npcInteractions: { NPC_Nemesis_01: 1 },
          traits: {
            ...room.traits,
            acquired: [...room.traits.acquired, { name: 'MinorArmorBoon', worldTime: 560 }],
          },
          ...(textLines === undefined ? {} : { textLines }),
        };
      if (index === 30)
        return {
          ...room,
          entry: {
            ...room.entry!,
            traits: { ...room.entry!.traits, MinorArmorBoon: {} },
          },
        };
      return room;
    }),
  };
}

/** The Nemesis record without her free Armor, with the room's recorded facts for her event. */
function withoutHerArmor(
  record: RunRecord,
  facts: Pick<RunRecordRoom, 'objectivesCompleted' | 'tradeScreenViews' | 'moneySpent'> = {},
): RunRecord {
  return {
    ...record,
    rooms: record.rooms.map((room, index) => {
      if (index === 29) {
        const { ArmorBoost: _armor, ...uses } = room.uses;
        void _armor;
        return {
          ...room,
          ...facts,
          uses,
          traits: {
            ...room.traits,
            acquired: room.traits.acquired.filter((trait) => trait.name !== 'MinorArmorBoon'),
          },
        };
      }
      if (index === 30) {
        const { MinorArmorBoon: _boon, ...traits } = room.entry!.traits!;
        void _boon;
        return { ...room, entry: { ...room.entry!, traits } };
      }
      return room;
    }),
  };
}

const BET_ROOM = 36;

describe('run import of a Nemesis combat bet', () => {
  // Run 1049's I_Combat07 fought her kill race and won it; here without the objectives and
  // winnings the room marked.
  const won = throughRoom(fixture('underworld-1049'), BET_ROOM);
  const record: RunRecord = {
    ...won,
    rooms: won.rooms.map((room, index) => {
      if (index !== BET_ROOM) return room;
      const { objectivesCompleted: _objectives, nemesisBetWinnings: _winnings, ...unmarked } = room;
      void _objectives;
      void _winnings;
      return unmarked;
    }),
  };
  const betOf = (imported: RunImport) =>
    occurrence(imported.project, `I-r${BET_ROOM}`).encounters.nemesisBetOutcomeByPhase;

  it.each(['win', 'tie', 'loss'] as const)(
    'writes a %s from the objectives the room marked',
    (outcome) => {
      const imported = projectFromRunRecord(catalog, withNemesisBet(record, BET_ROOM, outcome));
      expect(imported.kind).toBe('complete');
      expect(Object.values(betOf(imported))).toEqual([outcome]);
    },
  );

  it('writes the win the room marked, beside her winnings', () => {
    const imported = projectFromRunRecord(catalog, won);
    expect(imported.kind).toBe('complete');
    expect(Object.values(betOf(imported))).toEqual(['win']);
  });

  it('writes a win from her winnings when the room marked no objective', () => {
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === BET_ROOM ? { ...room, nemesisBetWinnings: 100 } : room,
      ),
    });
    expect(imported.kind).toBe('complete');
    expect(Object.values(betOf(imported))).toEqual(['win']);
  });

  it.each(['tie', 'loss'] as const)(
    'refuses a %s marked beside her winnings, answering neither',
    (outcome) => {
      const marked = withNemesisBet(record, BET_ROOM, outcome);
      const { imported, outcomes } = importObservingNemesisAnswers({
        ...marked,
        rooms: marked.rooms.map((room, index) =>
          index === BET_ROOM ? { ...room, nemesisBetWinnings: 100 } : room,
        ),
      });
      expect([...outcomes]).toEqual(['refused']);
      expect(imported.kind === 'stopped' && imported.stop.code).toBe('nemesisBetOutcomeMissing');
      expect(Object.values(betOf(imported))).toEqual([null]);
    },
  );

  it('leaves the bet unanswered when the room marked none of its objectives', () => {
    const imported = projectFromRunRecord(catalog, record);
    expect(imported.kind === 'stopped' && imported.stop.code).toBe('nemesisBetOutcomeMissing');
    expect(Object.values(betOf(imported))).toEqual([null]);
  });
});

describe('run import of Nemesis random events', () => {
  let probed: RunImport;
  let spoken: RunImport;
  beforeAll(() => {
    probed = projectFromRunRecord(catalog, nemesisInFields());
  });
  beforeAll(() => {
    spoken = projectFromRunRecord(catalog, nemesisInFields(['NemesisGetFreeItem03']));
  });

  it('answers the Fields optional rewards before her event, whose reward waits for the walk', () => {
    // Without the spoken set her family is probed, which only her reached interaction can judge.
    expect(probed.kind).toBe('complete');
    expect(probed.report.rooms?.[29]).toMatchObject({ verdict: 'accepted' });
    const room = occurrence(probed.project, 'H-r29');
    expect(room.encounters.nemesisRandomEventByPhase).toEqual({
      Passive: { kind: 'freeItem' },
    });
    expect(freeItem(room, 'Passive')).toBe('ArmorBoost');
    // The room's Max Mana is a contest reward too, but no contest objective was marked, so
    // only her free item fits: an inferred family.
    expect(npcLines(probed, 29)).toEqual([
      'assumption npc r29 nemesisRandomEvent@H-r29 -> ReplaceNemesisRandomEventInteraction(H-r29 freeItem)',
    ]);
    expect(entryLines(probed.report).filter((line) => line.includes(' r29 '))).toEqual([
      'assumption npc r29 nemesisRandomEvent@H-r29 -> ReplaceNemesisRandomEventInteraction(H-r29 freeItem)',
      'assumption roomActionOrder r29 occurrence@H-r29',
    ]);
  });

  it('fills the family from the set she spoke', () => {
    expect(spoken.kind).toBe('complete');
    const room = occurrence(spoken.project, 'H-r29');
    expect(room.encounters.nemesisRandomEventByPhase).toEqual({
      Passive: { kind: 'freeItem' },
    });
    expect(freeItem(room, 'Passive')).toBe('ArmorBoost');
    expect(npcLines(spoken, 29)).toEqual([]);
  });

  it("counts the optional rewards by the optional store's draws, not her free Armor", () => {
    for (const imported of [probed, spoken]) {
      const state = occurrence(imported.project, 'H-r29').state;
      expect(state.kind === 'fieldsCombat' && state.optionalRewardCount).toBe(2);
      expect(
        state.kind === 'fieldsCombat' &&
          Object.values(state.optionalRewards).map((reward) => reward?.offer.rewardType ?? null),
      ).toEqual(['RoomRewardHealDrop', 'MaxManaDropSmall', null, null]);
    }
  });

  it('refuses her reward once reached when the spoken family does not grant it', () => {
    // She spoke a trait trade, but the room lost no trait: the record contradicts her free Armor.
    const { imported, outcomes } = importObservingNemesisAnswers(
      nemesisInFields(['NemesisGiveTraitForItem01']),
    );
    // Before the walk reaches her the answer waits; reached, the record refuses it.
    expect([...outcomes].sort()).toEqual(['refused', 'waits']);
    const room = occurrence(imported.project, 'H-r29');
    expect(room.encounters.nemesisRandomEventByPhase?.['Passive']?.kind).toBe('traitTrade');
  });

  it('writes a spoken trade declined when her screen opened and the room paid and took nothing', () => {
    const gold =
      catalog.encounterDefinitions.byKey.NemesisRandomEvent!.nemesisRandomEvent!.goldTrade;
    const { imported, outcomes } = importObservingNemesisAnswers(
      withoutHerArmor(nemesisInFields([gold.textLines[0]!]), { tradeScreenViews: 1 }),
    );
    expect(outcomes).toContain('answered');
    const room = occurrence(imported.project, 'H-r29');
    expect(room.encounters.nemesisRandomEventByPhase).toEqual({
      Passive: { kind: 'goldTrade', response: 'decline' },
    });
    // What she offered is not saved: the next entry save's accepted offer is reported as such.
    expect(imported.kind).toBe('complete');
    expect(
      imported.report.entries.filter(
        (entry) => entry.area === 'npc' && entry.record?.roomIndex === 29,
      ),
    ).toEqual([
      expect.objectContaining({
        reason: 'notInRecord',
        applied: expect.objectContaining({
          value: expect.objectContaining({ kind: 'goldTrade', response: 'decline' }),
        }),
      }),
    ]);
  });

  it('leaves a spoken trade unanswered by the record when her screen never opened or gold was spent', () => {
    const gold =
      catalog.encounterDefinitions.byKey.NemesisRandomEvent!.nemesisRandomEvent!.goldTrade;
    for (const facts of [{}, { tradeScreenViews: 1, moneySpent: 60 }]) {
      const { imported, outcomes } = importObservingNemesisAnswers(
        withoutHerArmor(nemesisInFields([gold.textLines[0]!]), facts),
      );
      expect(outcomes).not.toContain('answered');
      // Her response is never searched: the plan keeps the spoken family and stops at her event.
      expect(imported.kind === 'stopped' && imported.stop).toMatchObject({
        code: 'nemesisOutcomeMissing',
        record: { roomIndex: 29 },
      });
      expect(npcLines(imported, 29)).toEqual(['stopped npc r29 roomAction@H-r29']);
      expect(
        occurrence(imported.project, 'H-r29').encounters.nemesisRandomEventByPhase?.['Passive'],
      ).toEqual({ kind: 'goldTrade', response: null });
    }
  });

  it('writes a contest succeeded from its marked objective and its reward', () => {
    const contest =
      catalog.encounterDefinitions.byKey.NemesisRandomEvent!.nemesisRandomEvent!.damageContest;
    const record = withoutHerArmor(nemesisInFields([contest.textLines[0]!]), {
      objectivesCompleted: { NemesisDamageContest: 1 },
    });
    const { imported, outcomes } = importObservingNemesisAnswers(record);
    expect(outcomes).toContain('answered');
    expect(occurrence(imported.project, 'H-r29').encounters.nemesisRandomEventByPhase).toEqual({
      Passive: { kind: 'damageContest', result: 'success' },
    });
    // Her reward alone, without the objective, does not say the contest succeeded.
    const unmarked = importObservingNemesisAnswers(
      withoutHerArmor(nemesisInFields([contest.textLines[0]!])),
    );
    expect(unmarked.outcomes).not.toContain('answered');
  });

  it('writes a declined gold trade outside the Fields from the set she spoke and her opened screen', () => {
    // G_Combat17's Nemesis offered an item for gold; her screen opened and the room paid nothing.
    const imported = projectFromRunRecord(catalog, throughRoom(fixture('underworld-930'), 21));
    expect(imported.kind).toBe('complete');
    expect(occurrence(imported.project, 'G-r21').encounters.nemesisRandomEventByPhase).toEqual({
      Encounter: expect.objectContaining({ kind: 'goldTrade', response: 'decline' }),
    });
    // What she offered is not saved: the next entry save's accepted offer is reported as such.
    expect(
      imported.report.entries.filter(
        (entry) => entry.area === 'npc' && entry.record?.roomIndex === 21,
      ),
    ).toEqual([expect.objectContaining({ reason: 'notInRecord' })]);
  });
});
