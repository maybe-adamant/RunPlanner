import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { projectFromRunRecord, type RunImport } from '../src/import';
import type { RunRecord, RunRecordRoom } from '../src/run-record';
import {
  describeEntry,
  fixture,
  occurrence,
  throughRoom,
  withKeepsake,
} from './support/run-import';

describe('run import of a Time Piece in a Fields room', () => {
  /**
   * The Underworld capture as if F's rack had taken the Time Piece, held through its first
   * Fields room, H_Combat15, which `edit` changes.
   */
  function timePieceFields(edit: (room: RunRecordRoom) => RunRecordRoom): RunRecord {
    const record = fixture('underworld');
    return {
      ...record,
      rooms: record.rooms.map((room, index) => {
        if (index === F_POSTBOSS)
          return { ...room, keepsakeSwap: { ...room.keepsakeSwap!, to: 'GoldifyKeepsake' } };
        const held =
          index > F_POSTBOSS
            ? withKeepsake(room, 'RandomBlessingKeepsake', 'GoldifyKeepsake')
            : room;
        return index === CAPTURE_FIELDS ? edit(held) : held;
      }),
    };
  }
  const F_POSTBOSS = 13;
  const CAPTURE_FIELDS = 26;
  /** Each Fields reward's conversion, cages then optional rewards by slot. */
  const fieldsDispositions = (imported: RunImport) => {
    const state = occurrence(imported.project, 'H-r26').state;
    return state.kind === 'fieldsCombat'
      ? [...Object.values(state.cages), ...Object.values(state.optionalRewards)].flatMap(
          (reward) =>
            reward === null
              ? []
              : [
                  `${reward.offer.rewardType} ${Object.values(reward.dispositionByAcquisitionRole)
                    .map(({ kind }) => kind)
                    .join(',')}`,
                ],
        )
      : [];
  };
  const fieldsConversionEntries = (imported: RunImport) =>
    imported.report.entries
      .filter((entry) => entry.record?.roomIndex === CAPTURE_FIELDS && entry.area === 'conversion')
      .map(describeEntry);

  it('reports a Time Piece on a Fields cage refused where the next entry save still holds its boon', () => {
    // H_Combat15's Hermes cage as if turned to Gold: no use shows it, but the saves still hold
    // its Hermes boon, so the save accepts the cage taken and the Time Piece is reported.
    const imported = projectFromRunRecord(
      catalog,
      throughRoom(
        timePieceFields((room) => {
          const { HermesUpgrade: _goldified, ...uses } = room.uses;
          void _goldified;
          return { ...room, conversions: { timePiece: 1 }, uses };
        }),
        CAPTURE_FIELDS,
      ),
    );
    expect(fieldsDispositions(imported)).toEqual([
      'WeaponUpgrade normal',
      'HermesUpgrade normal',
      'MaxManaDropSmall normal',
      'MetaCardPointsCommonDrop normal',
    ]);
    expect(fieldsConversionEntries(imported)).toEqual(['refused conversion r26 occurrence@H-r26']);
  });

  it('never converts an optional reward the run left in the room', () => {
    // Every cage's use is recorded and both optional rewards stayed listed: the Time Piece has
    // nothing to take.
    const imported = projectFromRunRecord(
      catalog,
      throughRoom(
        timePieceFields((room) => ({ ...room, conversions: { timePiece: 1 } })),
        CAPTURE_FIELDS,
      ),
    );
    expect(fieldsDispositions(imported)).toEqual([
      'WeaponUpgrade normal',
      'HermesUpgrade normal',
      'MaxManaDropSmall normal',
      'MetaCardPointsCommonDrop normal',
    ]);
    expect(fieldsConversionEntries(imported)).toEqual(['refused conversion r26 occurrence@H-r26']);
  });
});
