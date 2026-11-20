import { beforeAll, describe, expect, it } from 'vitest';

import {
  nemesisGeneratedPickupSiteKey,
  type RoomOccurrence,
} from '@run-planner/engine/authored-project';
import { catalog } from '@run-planner/hades2-catalog';
import type { SemanticFinding } from '@run-planner/engine/simulation';
import { projectFromRunRecord, RunImportWalk, type RunImport } from '../src/import';
import type { RunRecord } from '../src/run-record';
import { describeEntry, entryLines, fixture, occurrence, throughRoom } from './support/run-import';

/** The free item Nemesis's event left, as the plan holds it. */
const freeItem = (room: RoomOccurrence, phaseKey: string) =>
  room.acquisitionSites?.[nemesisGeneratedPickupSiteKey(phaseKey)]?.pickupEntries?.['result']?.offer
    .rewardType;

const npcLines = (imported: RunImport, roomIndex: number) =>
  imported.report.entries
    .filter((entry) => entry.area === 'npc' && entry.record?.roomIndex === roomIndex)
    .map(describeEntry);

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
    // A cage's Max Mana is also a trade or contest reward, so her reward alone fits several families.
    expect(npcLines(probed, 29)).toEqual([
      'notInRecord npc r29 nemesisRandomEvent@H-r29 -> ReplaceNemesisRandomEventInteraction(H-r29 freeItem)',
    ]);
    expect(entryLines(probed.report).filter((line) => line.includes(' r29 '))).toEqual([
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
                : '',
        );
      }
      return answered;
    };
    let imported: RunImport;
    try {
      imported = projectFromRunRecord(catalog, nemesisInFields(['NemesisGiveTraitForItem01']));
    } finally {
      proto.answer = answer;
    }
    // Before the walk reaches her the answer waits; reached, the record refuses it.
    expect([...outcomes].sort()).toEqual(['refused', 'waits']);
    const room = occurrence(imported.project, 'H-r29');
    expect(room.encounters.nemesisRandomEventByPhase?.['Passive']?.kind).toBe('traitTrade');
  });

  it('writes a spoken trade the room took nothing from as declined, its offer unanswered', () => {
    const gold =
      catalog.encounterDefinitions.byKey.NemesisRandomEvent!.nemesisRandomEvent!.goldTrade;
    const record = nemesisInFields([gold.textLines[0]!]);
    const declined: RunRecord = {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === 29) {
          const { ArmorBoost: _armor, ...uses } = room.uses;
          void _armor;
          return {
            ...room,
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
    const imported = projectFromRunRecord(catalog, declined);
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

  it('reads the family of an event outside the Fields from the set she spoke', () => {
    const record = throughRoom(fixture('underworld'), 18);
    const imported = projectFromRunRecord(catalog, {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === 18 ? { ...room, textLines: ['NemesisGetFreeItem07'] } : room,
      ),
    });
    const room = occurrence(imported.project, 'G-r18');
    expect(room.encounters.nemesisRandomEventByPhase).toEqual({
      Encounter: { kind: 'freeItem' },
    });
    expect(freeItem(room, 'Encounter')).toBe('HealDrop');
    expect(npcLines(imported, 18)).toEqual([]);
  });
});
