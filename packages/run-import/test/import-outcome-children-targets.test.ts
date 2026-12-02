import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createTraitOfferAddress,
  type OccurrenceId,
} from '@run-planner/engine/authored-project';
import { simulateProjectAssembly } from '@run-planner/engine/simulation';
import { projectFromRunRecord } from '../src/import';
import type { RunImportReportEntry } from '../src/report';
import type { RunRecord } from '../src/run-record';
import { answerCarrierChild } from '../src/carrier-children';
import { RunImportWalk } from '../src/import';
import {
  fixture,
  describeEntry,
  occurrence,
  authoredOptions,
  throughRoom,
} from './support/run-import';

describe('run import of selected-outcome children', () => {
  /** A record with one room's trait rows edited. */
  function withRoomTraits(
    record: RunRecord,
    roomIndex: number,
    edit: (traits: RunRecord['rooms'][number]['traits']) => RunRecord['rooms'][number]['traits'],
  ): RunRecord {
    return {
      ...record,
      rooms: record.rooms.map((room, index) =>
        index === roomIndex ? { ...room, traits: edit(room.traits) } : room,
      ),
    };
  }

  // F_Combat22's Hera screen gave Bridal Glow, which raised Apollo's attack boon to Heroic.
  const BRIDAL_GLOW = 3;
  const throughBridalGlow = () => throughRoom(fixture('underworld-circe'), BRIDAL_GLOW);

  it("takes Bridal Glow's saved target when its room shows no upgrade, as for a target already Heroic", () => {
    const record = withRoomTraits(throughBridalGlow(), BRIDAL_GLOW, (traits) => ({
      ...traits,
      upgraded: [],
    }));
    const imported = projectFromRunRecord(catalog, record);
    expect(imported.kind).toBe('complete');
    expect(authoredOptions(occurrence(imported.project, 'F-r3'), 'BoonDecayBoon')).toEqual([
      expect.objectContaining({ targetTraitKey: 'ApolloWeaponBoon' }),
    ]);
    expect(
      imported.report.entries.filter(
        (entry) => entry.area === 'traitOffer' && entry.record?.roomIndex === BRIDAL_GLOW,
      ),
    ).toEqual([]);
  });

  it("takes the Bridal Glow target the next entry save accepts when an older record shows no upgrade at the pick's time", () => {
    const record = withRoomTraits(throughBridalGlow(), BRIDAL_GLOW, (traits) => ({
      ...traits,
      acquired: traits.acquired.map((trait) => {
        const legacy = { ...trait };
        delete legacy.upgradedTrait;
        return legacy;
      }),
      upgraded: [],
    }));
    const imported = projectFromRunRecord(catalog, record);
    expect(imported.kind).toBe('complete');
    expect(
      imported.report.entries
        .filter((entry) => entry.area === 'traitOffer' && entry.record?.roomIndex === BRIDAL_GLOW)
        .map(describeEntry),
    ).toEqual([
      'notInRecord traitOffer r3 traitAcquisitionTarget@F-r3 -> ReplaceTraitOffer(F-r3 HeraCastBoon|OmegaHeraProjectileBoon|BoonDecayBoon#option3)',
    ]);
  });

  // The Bridge's Echo gave Echo Pom, which doubled the Poseidon attack boon's level.
  const BRIDGE = 28;

  it('takes the Echo Pom target the next entry save accepts when its room shows no level doubled', () => {
    const record = withRoomTraits(
      throughRoom(fixture('underworld-933'), BRIDGE),
      BRIDGE,
      (traits) => ({
        ...traits,
        upgraded: [],
      }),
    );
    const imported = projectFromRunRecord(catalog, record);
    expect(imported.kind).toBe('complete');
    expect(
      occurrence(imported.project, `H-r${BRIDGE}`).encounters.traitOffersByPhase?.['Encounter']?.[
        'Story_Echo_01'
      ],
    ).toMatchObject({ options: [{ echoPomTarget: 'PoseidonWeaponBoon' }, {}, {}] });
    expect(
      imported.report.entries
        .filter((entry) => entry.area === 'traitOffer' && entry.record?.roomIndex === BRIDGE)
        .map(describeEntry),
    ).toEqual([
      'notInRecord traitOffer r28 echoPomTarget@H-r28 -> ReplaceTraitOffer(H-r28 EchoDoubleLevelBoon|EchoLastReward|EchoDoubleShop#option1)',
    ]);
    expect(imported.report.rooms?.[BRIDGE]).toMatchObject({ verdict: 'accepted' });
  });

  it('answers a child an earlier change left unavailable from the record again', () => {
    const record = throughRoom(fixture('underworld-933'), BRIDGE);
    const imported = projectFromRunRecord(catalog, record);
    const trait = createTraitOfferAddress(
      createEncounterPhaseAddress(
        createBiomeAddress(imported.project.route.routeKey, 'H'),
        { kind: 'occurrence', occurrenceId: `H-r${BRIDGE}` as OccurrenceId },
        'Encounter',
      ),
      'selection',
    );
    const echo = occurrence(imported.project, `H-r${BRIDGE}`).encounters.traitOffersByPhase?.[
      'Encounter'
    ]?.['Story_Echo_01'];
    if (echo?.kind !== 'traits') throw new Error('the Bridge has no Echo offer');
    const stale = applyProjectCommand(imported.project, catalog, {
      kind: 'ReplaceTraitOffer',
      trait,
      value: {
        ...echo,
        options: echo.options.map((option) =>
          option.echoPomTarget === undefined
            ? option
            : { ...option, echoPomTarget: 'ZeusWeaponBoon' },
        ) as unknown as typeof echo.options,
      },
    });
    const entries: RunImportReportEntry[] = [];
    const walk = new RunImportWalk(
      catalog,
      record,
      simulateProjectAssembly(catalog, stale),
      entries,
    );
    walk.standAt(BRIDGE);
    const reason = walk.assembly.evaluation.issue?.reasons[0];
    expect(reason).toMatchObject({ code: 'echoPomTargetUnavailable' });
    expect(answerCarrierChild(walk.context, reason!)).toBe(true);
    const repaired = occurrence(walk.assembly.project, `H-r${BRIDGE}`).encounters
      .traitOffersByPhase?.['Encounter']?.['Story_Echo_01'];
    expect(repaired?.kind === 'traits' && repaired.options[0]?.echoPomTarget).toBe(
      'PoseidonWeaponBoon',
    );
    expect(entries).toEqual([]);
  });
});
