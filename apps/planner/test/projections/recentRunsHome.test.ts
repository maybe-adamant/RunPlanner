import { readFileSync } from 'node:fs';

import { catalog } from '@run-planner/hades2-catalog';
import { decodeRunRecord } from '@run-planner/run-import/run-record';
import type { RunImportReportEntry } from '@run-planner/run-import';
import { createGoldenFGHProject } from '@run-planner/test-fixtures/underworld';
import { describe, expect, it } from 'vitest';

import {
  createAcquisitionEntryAddress,
  createAcquisitionSiteAddress,
  createBiomeAddress,
  createExitDecisionAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createTargetAddress,
  createTraitOfferAddress,
  encodeProjectDocument,
  type PreviousRuns,
  type ProjectCommand,
} from '@run-planner/engine/authored-project';
import {
  appliedValue,
  projectRecentRunsView,
  projectRunGuesses,
  projectRunPreviousRuns,
  readRunPreviousRuns,
  recentRunCopyKey,
  recordedRoomLabel,
  recordingIndicator,
  shownSaveFolder,
} from '@planner/projections/recentRunsHome';
import { RUN_IMPORT_BUDGETS } from '@planner/workspace/run-recording/runImport';
import type { LibraryCopyStamp } from '@planner/persistence/projectLibrary';
import type { LibraryItem } from '@planner/workspace/projectLibrary';
import type { RecentRunEntry, RecentRunSummary } from '@planner/workspace/run-recording/recentRuns';

const record = decodeRunRecord(
  JSON.parse(
    readFileSync(
      new URL(
        '../../../../packages/run-import/test/run-record/fixtures/underworld-933.run-record.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ),
);

const NOW = Date.UTC(2026, 9, 27, 12);

function summary(values: Partial<RecentRunSummary> = {}): RecentRunSummary {
  return {
    id: 'p2-1793000000-1001',
    profile: 2,
    runCount: 1001,
    attempt: 1,
    startedAt: NOW / 1000 - 3_600,
    outcome: 'death',
    route: { biomes: ['F', 'G'], dream: false, rooms: 18, endingRoom: 'G_Boss01' },
    importKind: 'complete',
    loadout: { weapon: 'WeaponStaffSwing', aspect: 'StaffClearCastAspect' },
    reportCount: 4,
    hasRecord: true,
    hasRawSaves: false,
    gap: false,
    gameClosed: false,
    modded: false,
    cappedRooms: [],
    searchLevel: 0,
    ...values,
  };
}

function item(key: string, projectId: string): LibraryItem {
  return {
    kind: 'ready',
    key,
    folder: '',
    modifiedMs: 0,
    projectId,
    name: 'Renamed',
    routeKey: 'Underworld',
    weaponKey: null,
    aspectKey: null,
    biomeCount: 2,
  };
}

const view = (
  runs: readonly RecentRunSummary[],
  library: {
    items?: readonly LibraryItem[];
    copies?: Record<string, string>;
    stamps?: Record<string, LibraryCopyStamp>;
  } = {},
  activity: Parameters<typeof projectRecentRunsView>[4] = null,
) =>
  projectRecentRunsView(
    catalog,
    runs,
    { items: library.items ?? [], copies: library.copies ?? {}, stamps: library.stamps ?? {} },
    NOW,
    activity,
  );

describe('recent runs view', () => {
  it('names each run by profile, run count and attempt, with its aspect and biomes', () => {
    const [row] = view([summary({ attempt: 2, outcome: 'reset' })]).rows;
    expect(row).toMatchObject({
      identity: 'Profile 2 · Run 1001 · Attempt 2',
      aspect: {
        key: 'StaffClearCastAspect',
        label: catalog.aspects.byKey.StaffClearCastAspect!.label,
      },
      biomes: [
        { key: 'F', label: 'Erebus' },
        { key: 'G', label: 'Oceanus' },
      ],
      rooms: '18 rooms',
      outcome: { text: 'Reset', tone: 'attention' },
      planName: 'Profile 2 · Run 1001 · Attempt 2 (Reset)',
      guesses: 4,
      status: { kind: 'imported', label: 'Imported · 4 guesses', reason: null },
      action: { kind: 'add' },
    });
    expect(row!.played.text).toMatch(/^Today, /);
    // The first attempt is named too, so every row reads the same.
    expect(view([summary()]).rows[0]!.identity).toBe('Profile 2 · Run 1001 · Attempt 1');
    expect(view([summary({ loadout: { weapon: 'WeaponStaffSwing' } })]).rows[0]!.aspect).toBeNull();
    expect(view([summary()]).context).toEqual([{ text: '1 run', tone: null }]);
  });

  it('gives a failed, cut or partial run its status and reason, and offers no opening without a plan', () => {
    const rows = view([
      summary({ failure: 'no entry save' }),
      summary({ gap: true }),
      summary({ gameClosed: true, reportCount: 1 }),
      summary({ importKind: 'stopped', reportCount: 0 }),
      summary({ reportCount: 0 }),
      summary({ failure: 'cancelled', halt: { kind: 'cancelled' } }),
    ]).rows;
    expect(rows.map((row) => row.status)).toEqual([
      { kind: 'notImported', label: 'Not imported', reason: 'no entry save' },
      {
        kind: 'partial',
        label: 'Partial · 4 guesses',
        reason: 'A room was missed; the plan ends before it.',
      },
      {
        kind: 'partial',
        label: 'Partial · 1 guess',
        reason: 'The game was closed during the run.',
      },
      { kind: 'partial', label: 'Partial', reason: 'The plan ends early.' },
      { kind: 'imported', label: 'Imported', reason: null },
      { kind: 'cancelled', label: 'Cancelled', reason: null },
    ]);
    expect(rows.map((row) => row.action.kind)).toEqual([
      'none',
      'add',
      'add',
      'add',
      'add',
      'none',
    ]);
  });

  it('notes a modded run in its details, naming the mods in its status only when partial', () => {
    const rows = view([
      summary({ reportCount: 0 }),
      summary({ modded: true, reportCount: 2 }),
      summary({ modded: true, reportCount: 2, importKind: 'stopped' }),
      summary({ modded: true, reportCount: 0, gameClosed: true }),
      summary({ modded: true, failure: 'no entry save' }),
      summary({ modded: true, hasRecord: false, unmetGates: ['trueEnding'] }),
    ]).rows;
    expect(rows.map((row) => row.status.label)).toEqual([
      'Imported',
      'Imported · 2 guesses',
      'Partial · modded',
      'Partial · modded',
      'Not imported',
      'Not recorded',
    ]);
    expect(rows.map((row) => row.moddedNote !== null)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
    ]);
    // The note sits beside the status reason, which is unchanged.
    expect(rows.slice(2).map((row) => row.status.reason)).toEqual([
      'The plan ends early.',
      'The game was closed during the run.',
      'no entry save',
      'This profile needs the true ending.',
    ]);
  });

  it("marks a run its profile's gates refused with what it needs, offering nothing", () => {
    const rows = view([
      summary({ hasRecord: false, unmetGates: ['trueEnding'] }),
      summary({
        hasRecord: false,
        unmetGates: ['aspectRank', 'keepsakeRanks', 'autoHarvestOnExit'],
      }),
    ]).rows;
    expect(rows.map((row) => [row.status.label, row.status.reason])).toEqual([
      ['Not recorded', 'This profile needs the true ending.'],
      [
        'Not recorded',
        'This profile needs this aspect at rank V, every keepsake used at rank III and Greatest Gift of Gaia.',
      ],
    ]);
    // The status already says why, so the retry adds no second reason.
    expect(rows.map((row) => [row.action.kind, row.retry])).toEqual([
      ['none', { kind: 'unavailable', reason: null }],
      ['none', { kind: 'unavailable', reason: null }],
    ]);
  });

  it('offers a rebuild from a stored record or kept saves, and says why there is nothing to import', () => {
    const rows = view([
      summary(),
      summary({ hasRecord: false, hasRawSaves: true, failure: 'no entry save' }),
      summary({ hasRecord: false, failure: 'no entry save' }),
    ]).rows;
    expect(rows.map((row) => row.retry.kind)).toEqual(['rebuild', 'longer', 'unavailable']);
    expect(rows[2]!.retry).toMatchObject({ reason: expect.stringContaining('No saves') });
  });

  it('offers a run an older version recorded only a rebuild from its saves, and nothing to add', () => {
    const rows = view([
      summary({ importKind: 'stopped', reportCount: 1, olderRecord: true, hasRawSaves: true }),
      summary({ importKind: 'stopped', reportCount: 1, olderRecord: true }),
    ]).rows;
    expect(rows.map((row) => [row.status.label, row.status.reason, row.retry.kind])).toEqual([
      ['Not imported', 'Recorded by an older version; rebuild it from its saves.', 'rebuild'],
      ['Not imported', 'Recorded by an older version.', 'unavailable'],
    ]);
    expect(rows[1]!.retry).toMatchObject({ reason: expect.stringContaining('No saves') });
    expect(rows.map((row) => row.action.kind)).toEqual(['none', 'none']);
  });

  it('escalates the search after a failure, a stall or a capped room, up to the longest budget', () => {
    const last = RUN_IMPORT_BUDGETS.length - 1;
    const rows = view([
      summary({ failure: 'the importer broke' }),
      summary({ failure: 'stalled', halt: { kind: 'stalled' }, searchLevel: 1 }),
      summary({ cappedRooms: [{ order: 31, name: 'O_PostBoss01' }], searchLevel: last }),
      summary({ failure: 'cancelled', halt: { kind: 'cancelled' }, searchLevel: 1 }),
      summary({ searchLevel: 1 }),
    ]).rows;
    expect(rows.map((row) => row.retry)).toEqual([
      {
        kind: 'longer',
        searchLevel: 1,
        minutes: RUN_IMPORT_BUDGETS[1]!.stallMs / 60_000,
      },
      {
        kind: 'longer',
        searchLevel: Math.min(2, last),
        minutes: RUN_IMPORT_BUDGETS[Math.min(2, last)]!.stallMs / 60_000,
      },
      { kind: 'longer', searchLevel: last, minutes: RUN_IMPORT_BUDGETS[last]!.stallMs / 60_000 },
      { kind: 'retry', searchLevel: 1 },
      { kind: 'rebuild', searchLevel: 1 },
    ]);
  });

  it('names the room whose search stalled in the status reason', () => {
    const postBoss = recordedRoomLabel(catalog, 'O_PostBoss01');
    const rows = view([
      summary({
        failure: 'stalled',
        halt: { kind: 'stalled', room: { order: 31, name: 'O_PostBoss01' } },
      }),
      summary({ failure: 'cancelled', halt: { kind: 'cancelled' } }),
    ]).rows;
    expect(rows.map((row) => row.status)).toEqual([
      {
        kind: 'notImported',
        label: 'Not imported',
        reason: `Room 31, ${postBoss} took too long to search.`,
      },
      { kind: 'cancelled', label: 'Cancelled', reason: null },
    ]);
    expect(rows.map((row) => row.action.kind)).toEqual(['none', 'none']);
  });

  it('counts a capped room among the guesses of a complete import, offering a longer search', () => {
    const capped = { order: 29, name: 'H_Combat05' };
    const rows = view([
      summary({ modded: true, reportCount: 7, cappedRooms: [capped] }),
      // A capped room no sequence fits ends the plan there.
      summary({ importKind: 'stopped', reportCount: 3, cappedRooms: [capped] }),
    ]).rows;
    expect(rows.map((row) => row.status)).toEqual([
      { kind: 'imported', label: 'Imported · 7 guesses', reason: null },
      { kind: 'partial', label: 'Partial · 3 guesses', reason: 'The plan ends early.' },
    ]);
    expect(rows.map((row) => row.retry)).toEqual([
      { kind: 'longer', searchLevel: 1, minutes: RUN_IMPORT_BUDGETS[1]!.stallMs / 60_000 },
      { kind: 'longer', searchLevel: 1, minutes: RUN_IMPORT_BUDGETS[1]!.stallMs / 60_000 },
    ]);
  });

  it('shows the import underway as its row status, and its room progress on the indicator', () => {
    const activity = {
      id: 'p2-1793000000-1001',
      runCount: 1001,
      searchLevel: 1,
      rooms: 50,
      roomIndex: 30,
    };
    const shown = view([summary()], {}, activity);
    expect(shown.rows[0]!.status).toEqual({
      kind: 'importing',
      label: 'Importing…',
      reason: null,
    });
    // Nothing else in the row changes while it imports.
    const withoutStatus = (row: object) => ({ ...row, status: null });
    expect(withoutStatus(shown.rows[0]!)).toEqual(withoutStatus(view([summary()]).rows[0]!));
    expect(recordingIndicator({ kind: 'watching', folder: '/f' }, activity)).toEqual({
      text: 'Importing · 31/50',
      tone: 'importing',
      action: 'cancelImport',
      hint: 'Cancel import',
    });
    // A rebuild imports while recording is off; a click still cancels the import.
    expect(recordingIndicator({ kind: 'off' }, activity)).toMatchObject({ action: 'cancelImport' });
    expect(
      recordingIndicator({ kind: 'importing', folder: '/f' }, { ...activity, rooms: null }).text,
    ).toBe('Importing…');
  });

  it('shows a run in the library while the copy it was added as is still there', () => {
    const copies = { [recentRunCopyKey('p2-1793000000-1001')]: 'copy-id' };
    expect(view([summary()], { copies }).rows[0]!.action).toEqual({ kind: 'add' });
    expect(
      view([summary()], { copies, items: [item('Run.runplanner.json', 'copy-id')] }).rows[0]!
        .action,
    ).toEqual({ kind: 'inLibrary', key: 'Run.runplanner.json' });
  });

  it('offers replacing the library copy only when the run holds an import the copy was not taken from', () => {
    const key = recentRunCopyKey('p2-1793000000-1001');
    const linked = {
      copies: { [key]: 'copy-id' },
      items: [item('Run.runplanner.json', 'copy-id')],
    };
    const stamped = (importStamp: string) => ({
      ...linked,
      stamps: { [key]: { importStamp, planSha256: 'aa' } },
    });
    /** Whether the copy can take the run's import, and why not where the row does not say. */
    const replace = (
      run: RecentRunSummary,
      library: Parameters<typeof view>[1],
      activity: Parameters<typeof view>[2] = null,
    ) => {
      const row = view([run], library, activity).rows[0]!;
      return [row.replaceable, row.replaceReason];
    };
    const rebuilt = summary({ importStamp: '10:new' });
    expect(replace(rebuilt, stamped('10:old'))).toEqual([true, null]);
    expect(replace(rebuilt, stamped('10:new'))).toEqual([
      false,
      'The library plan has this import',
    ]);
    // A copy added before copies were stamped may hold any import.
    expect(replace(rebuilt, linked)).toEqual([true, null]);
    expect(replace(rebuilt, {})).toEqual([false, 'Not in the library']);
    // The status already says there is no import, and the chip that it is importing.
    expect(replace(summary({ failure: 'stopped' }), stamped('10:old'))).toEqual([false, null]);
    expect(
      replace(rebuilt, stamped('10:old'), {
        id: rebuilt.id,
        runCount: 1001,
        searchLevel: 0,
        rooms: null,
        roomIndex: null,
      }),
    ).toEqual([false, null]);
  });

  it('tones each outcome', () => {
    const toneOf = (outcome: RecentRunSummary['outcome']) =>
      view([summary({ outcome })]).rows[0]!.outcome;
    expect(toneOf('victory')).toEqual({ text: 'Victory', tone: 'ok' });
    expect(toneOf('death')).toEqual({ text: 'Death', tone: 'error' });
    expect(toneOf('reset')).toEqual({ text: 'Reset', tone: 'attention' });
    expect(toneOf('unfinished')).toEqual({ text: 'Unfinished', tone: null });
  });
});

describe('recording indicator', () => {
  it('labels the control by what the watch is doing, and what a click does', () => {
    const shown = (status: Parameters<typeof recordingIndicator>[0]) => {
      const { text, tone, action, hint } = recordingIndicator(status);
      return [text, tone, action, hint];
    };
    expect(shown({ kind: 'off' })).toEqual(['Record runs', 'off', 'start', null]);
    expect(shown({ kind: 'watching', folder: '/f' })).toEqual([
      'Waiting for a run',
      'waiting',
      'stop',
      'Stop recording',
    ]);
    expect(shown({ kind: 'runOpen', folder: '/f', runs: [{ profile: 2, rooms: 1 }] })).toEqual([
      'Recording · 1 room',
      'recording',
      'stop',
      'Stop recording',
    ]);
    expect(
      shown({
        kind: 'runOpen',
        folder: '/f',
        runs: [
          { profile: 1, rooms: 4 },
          { profile: 2, rooms: 1 },
        ],
      }),
    ).toEqual(['Recording 2 runs', 'recording', 'stop', 'Stop recording']);
    expect(shown({ kind: 'importing', folder: '/f' })).toEqual([
      'Importing…',
      'importing',
      'cancelImport',
      'Cancel import',
    ]);
    expect(shown({ kind: 'error', message: 'x' })).toEqual([
      'Recording stopped',
      'error',
      'start',
      'Start recording',
    ]);
  });
});

const biome = createBiomeAddress('Underworld', 'F');
const occurrence = createOccurrenceAddress(biome, createOccurrenceId('F-r2'));
const cage = createLocalRewardAddress(biome, createOccurrenceId('H-r29'), 'cage', 'cage1');
const ship = createBiomeAddress('Surface', 'O');
const wheelOffer = (value: {
  rewardType: string;
  payload?: { kind: 'BoonSource'; source: string };
}) =>
  ({
    kind: 'ReplaceRewardWheelOffer',
    offer: createRewardWheelOfferAddress(ship, createOccurrenceId('O-r3'), 'wheel1', 'offer2'),
    value,
  }) satisfies ProjectCommand;
const COMMANDS = {
  target: {
    kind: 'CreateTarget',
    target: createTargetAddress(biome, occurrence, 'exit1'),
    occurrenceId: createOccurrenceId('F-r3'),
    gameName: 'F_Combat21',
  },
  acquisition: {
    kind: 'ReplaceAcquisitionEntryOffer',
    entry: createAcquisitionEntryAddress(createAcquisitionSiteAddress(occurrence, 'reward'), 'e1'),
    value: { rewardType: 'StackUpgrade' },
  },
  localReward: {
    kind: 'ReplaceLocalReward',
    reward: cage,
    value: { rewardType: 'MaxManaDrop' },
  },
  traits: {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(cage, 'self'),
    value: {
      kind: 'traits',
      giverKey: 'ZeusUpgrade',
      options: [
        { traitKey: 'ZeusWeaponBoon', rarity: 'Common' },
        { traitKey: 'ZeusManaBoon', rarity: 'Common' },
      ],
      selectedOptionKey: 'option2',
    },
  },
  wheelBoon: wheelOffer({
    rewardType: 'Boon',
    payload: { kind: 'BoonSource', source: 'ZeusUpgrade' },
  }),
  wheelGold: wheelOffer({ rewardType: 'RoomMoneyDrop' }),
  fallbackGold: {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(cage, 'self'),
    value: { kind: 'fallbackGold', giverKey: 'ZeusUpgrade' },
  },
  locked: {
    kind: 'ReplaceLockedExit',
    occurrence,
    exitKey: 'exit3',
    locked: true,
  },
  opened: {
    kind: 'ReplaceLockedExit',
    occurrence,
    exitKey: 'exit2',
    locked: false,
  },
  other: {
    kind: 'InitializeExitDecision',
    decision: createExitDecisionAddress(biome, occurrence),
    edit: { kind: 'rewardStore', storeKey: 'RunProgress' },
  },
} satisfies Record<string, ProjectCommand>;

describe('applied values', () => {
  it('name the value each typed command chose, by its catalog name', () => {
    const label = (command: ProjectCommand | undefined) => appliedValue(catalog, command);
    expect(label(COMMANDS.target)).toBe(catalog.rooms.byKey.F_Combat21!.label);
    expect(label(COMMANDS.acquisition)).toBe(catalog.rewards.rewardTypes.byKey.StackUpgrade!.label);
    expect(label(COMMANDS.localReward)).toBe(catalog.rewards.rewardTypes.byKey.MaxManaDrop!.label);
    expect(label(COMMANDS.traits)).toBe(catalog.traits.byKey.ZeusManaBoon!.label);
    expect(label(COMMANDS.wheelBoon)).toBe(
      `${catalog.rewards.rewardTypes.byKey.Boon!.label} · ${catalog.rewards.rewardTypes.byKey.ZeusUpgrade!.label}`,
    );
    expect(label(COMMANDS.locked)).toBe('Exit 3 locked');
    expect(label(COMMANDS.opened)).toBe('Exit 2 open');
    expect(label(COMMANDS.fallbackGold)).toBeNull();
    expect(label(COMMANDS.other)).toBeNull();
    expect(label(undefined)).toBeNull();
  });
});

describe('run guesses', () => {
  const entry = (entries: readonly RunImportReportEntry[]): RecentRunEntry => ({
    entryVersion: 1,
    id: 'p2-1-933',
    profile: 2,
    runCount: 933,
    attempt: 1,
    startedAt: 1,
    outcome: 'victory',
    route: { biomes: ['F'], dream: false, rooms: 6, endingRoom: 'F_Story01' },
    record,
    report: { entries },
  });

  it('collapses value-less assumptions into one line per area and names other guesses', () => {
    const at = (roomIndex: number) => ({ record: { roomIndex, visit: 1 } });
    const groups = projectRunGuesses(
      catalog,
      entry([
        { area: 'doors', reason: 'assumption', ...at(2) },
        { area: 'doors', reason: 'assumption', ...at(3) },
        { area: 'doors', reason: 'assumption', ...at(3) },
        { area: 'roomActionOrder', reason: 'assumption', ...at(4) },
        { area: 'roomActionOrder', reason: 'searchCapped', ...at(4) },
        {
          area: 'conversion',
          reason: 'assumption',
          ...at(2),
          applied: COMMANDS.acquisition,
        },
        {
          area: 'doors',
          reason: 'refused',
          ...at(3),
          applied: COMMANDS.target,
        },
        { area: 'traitOffer', reason: 'notInRecord', ...at(1) },
        { area: 'shop', reason: 'unsupportedArea', ...at(5) },
        { area: 'encounter', reason: 'inverseMismatch', ...at(4) },
        {
          area: 'traits',
          reason: 'mismatch',
          ...at(5),
          mismatch: { field: 'ZeusWeaponBoon', expected: 'Rare', actual: 'Common' },
        },
        {
          area: 'wheel',
          reason: 'notInRecord',
          ...at(5),
          applied: COMMANDS.wheelGold,
          alternatives: [COMMANDS.wheelBoon, wheelOffer({ rewardType: 'MaxHealthDrop' })],
        },
        { area: 'wheel', reason: 'notInRecord', ...at(5), applied: COMMANDS.wheelBoon },
        { area: 'route', reason: 'stopped' },
      ]),
    );
    const room = (gameName: string) => catalog.rooms.byKey[gameName]!.label;
    const reward = (key: string) => catalog.rewards.rewardTypes.byKey[key]!.label;
    expect(groups.map((group) => [group.label, group.assumed])).toEqual([
      ['Doors', 'Door order assumed in 2 rooms'],
      ['Pickup order', 'Pickup order assumed in 1 room'],
      ['Reward swaps', null],
      ['Boon offers', null],
      ['Shops', null],
      ['Encounters', null],
      ['Traits', null],
      ['Ship wheels', null],
      ['Route', null],
    ]);
    expect(
      groups.flatMap((group) => group.lines.map((line) => [line.order, line.room, line.text])),
    ).toEqual([
      [4, `Erebus · ${room('F_Combat10')}`, `Replaced ${room('F_Combat21')}`],
      [5, `Erebus · ${room('F_Combat19')}`, 'Search cut short'],
      [3, `Erebus · ${room('F_Combat03')}`, 'Assumed Pom of Power'],
      [2, `Erebus · ${room('F_Combat09')}`, 'Guessed'],
      [6, `Erebus · ${room('F_Story01')}`, 'Not supported'],
      [5, `Erebus · ${room('F_Combat19')}`, 'Default foes'],
      [
        6,
        `Erebus · ${room('F_Story01')}`,
        `Differs: ${catalog.traits.byKey.ZeusWeaponBoon!.label} Rare vs plan Common`,
      ],
      [
        6,
        `Erebus · ${room('F_Story01')}`,
        `Guessed ${reward('RoomMoneyDrop')} or ${reward('Boon')} · ${reward('ZeusUpgrade')}, ${reward('MaxHealthDrop')}`,
      ],
      [6, `Erebus · ${room('F_Story01')}`, `Guessed ${reward('Boon')} · ${reward('ZeusUpgrade')}`],
      [null, null, 'Plan ends here'],
    ]);
    expect(
      groups.flatMap((group) =>
        group.lines.filter((line) => line.mismatch).map((line) => line.key),
      ),
    ).toEqual(['10']);
  });

  it("names a ship wheel's guessed side and the side that fits as well", () => {
    const wheel = createRewardWheelAddress(ship, createOccurrenceId('O-r3'), 'wheel1');
    const picked = (pickedOfferIndex: number): ProjectCommand => ({
      kind: 'ReplaceRewardWheelPicked',
      wheel,
      pickedOfferIndex,
    });
    const groups = projectRunGuesses(
      catalog,
      entry([
        {
          area: 'wheel',
          reason: 'notInRecord',
          record: { roomIndex: 5, visit: 1 },
          address: wheel,
          applied: picked(1),
          alternatives: [picked(2)],
        },
      ]),
    );
    expect(groups.flatMap((group) => group.lines.map((line) => line.text))).toEqual([
      'Guessed left pick or right pick',
    ]);
  });

  it("names a ship wheel's guessed offer count with the sides of two offers that fit as well", () => {
    const wheel = createRewardWheelAddress(ship, createOccurrenceId('O-r3'), 'wheel1');
    const count = (offerCount: number): ProjectCommand => ({
      kind: 'ReplaceRewardWheelOfferCount',
      wheel,
      offerCount,
    });
    const picked = (pickedOfferIndex: number): ProjectCommand => ({
      kind: 'ReplaceRewardWheelPicked',
      wheel,
      pickedOfferIndex,
    });
    const groups = projectRunGuesses(
      catalog,
      entry([
        {
          area: 'wheel',
          reason: 'assumption',
          record: { roomIndex: 5, visit: 1 },
          address: wheel,
          applied: count(1),
          alternatives: [count(2), picked(1), count(2), picked(2)],
        },
      ]),
    );
    expect(groups.flatMap((group) => group.lines.map((line) => line.text))).toEqual([
      'Assumed one offer or left pick of two offers, right pick of two offers',
    ]);
  });

  it('says what a record without earlier runs leaves unmatched', () => {
    const groups = projectRunGuesses(
      catalog,
      entry([{ area: 'previousRuns', reason: 'notInRecord' }]),
    );
    expect(groups.map((group) => [group.label, group.lines.map((line) => line.text)])).toEqual([
      [
        'Previous runs',
        ["Not recorded: a Story room or tool point an earlier run forced can't be matched"],
      ],
    ]);
  });

  it('words a mismatch as the game value, then the plan value, in room order', () => {
    const at = (roomIndex: number) => ({ record: { roomIndex, visit: 1 } });
    const mismatch = (
      area: RunImportReportEntry['area'],
      roomIndex: number | null,
      field: string,
      expected: string,
      actual: string,
    ): RunImportReportEntry => ({
      area,
      reason: 'mismatch',
      ...(roomIndex === null ? {} : at(roomIndex)),
      mismatch: { field, expected, actual },
    });
    const reward = (key: string) => catalog.rewards.rewardTypes.byKey[key]!.label;
    const trait = (key: string) => catalog.traits.byKey[key]!.label;
    const groups = projectRunGuesses(
      catalog,
      entry([
        mismatch(
          'stores',
          4,
          'HubRewards',
          'Boon 4, HermesUpgrade 1, SpellDrop 1',
          'Boon 1, HermesUpgrade 0, SpellDrop 0',
        ),
        mismatch('stores', null, 'RunProgress', 'Boon 2', 'Boon 3'),
        mismatch('stores', 1, 'HubRewards', 'Boon 0', 'Boon 1'),
        mismatch('traits', 2, 'ZeusWeaponBoon', 'Heroic level 7', 'Heroic level 8'),
        mismatch('traits', 3, 'ZeusManaBoon', 'Epic level 4', 'absent'),
        mismatch(
          'denial',
          3,
          'BannedTraits',
          'ZeusWeaponBoon, ZeusManaBoon, ZeusSpecialBoon, ZeusCastBoon',
          'none other',
        ),
        mismatch('elements', 4, 'Elements', 'Air 6', 'Air 5'),
        mismatch('wheel', 2, 'RunProgress', 'Boon 2, MaxHealthDrop 0', 'Boon 1, MaxHealthDrop 1'),
      ]),
    );
    const lines = (area: string) =>
      groups.find((group) => group.area === area)!.lines.map((line) => [line.order, line.text]);
    expect(lines('stores')).toEqual([
      [2, `Differs: HubRewards ${reward('Boon')} 0 vs plan 1`],
      [
        5,
        `Differs: HubRewards ${reward('Boon')} 4 vs plan 1, ${reward('HermesUpgrade')} 1 vs plan 0, +1 more`,
      ],
      [null, `Differs: RunProgress ${reward('Boon')} 2 vs plan 3`],
    ]);
    expect(lines('traits')).toEqual([
      [3, `Differs: ${trait('ZeusWeaponBoon')} Heroic level 7 vs plan 8`],
      [4, `Differs: ${trait('ZeusManaBoon')} Epic level 4 vs plan none`],
    ]);
    expect(lines('denial')).toEqual([
      [
        4,
        `Differs: BannedTraits ${trait('ZeusWeaponBoon')}, ${trait('ZeusManaBoon')}, ${trait('ZeusSpecialBoon')}, +1 more vs plan none`,
      ],
    ]);
    expect(lines('elements')).toEqual([[5, 'Differs: Air 6 vs plan 5']]);
    expect(lines('wheel')).toEqual([
      [
        3,
        `Differs: RunProgress ${reward('Boon')} 2 vs plan 1, ${reward('MaxHealthDrop')} 0 vs plan 1`,
      ],
    ]);
    expect(groups.every((group) => group.lines.every((line) => line.mismatch))).toBe(true);
  });

  it('shows a save folder inside the home folder from the home marker', () => {
    const windowsHome = 'C:\\Users\\Melinoe';
    expect(
      [
        'C:\\Users\\Melinoe\\Saved Games\\Hades II',
        'c:\\users\\MELINOE\\Saved Games\\Hades II',
        'C:/Users/Melinoe/Saved Games/Hades II',
        'C:\\Users\\Melinoe',
        'C:\\Users\\MelinoeOld\\Saved Games',
        'D:\\Games\\Hades II',
      ].map((folder) => shownSaveFolder(folder, windowsHome)),
    ).toEqual([
      '%USERPROFILE%\\Saved Games\\Hades II',
      '%USERPROFILE%\\Saved Games\\Hades II',
      '%USERPROFILE%/Saved Games/Hades II',
      '%USERPROFILE%',
      'C:\\Users\\MelinoeOld\\Saved Games',
      'D:\\Games\\Hades II',
    ]);
    expect(shownSaveFolder('C:\\Users\\Melinoe\\Saves', 'C:\\Users\\Melinoe\\')).toBe(
      '%USERPROFILE%\\Saves',
    );
    expect(
      [
        '/home/melinoe/.local/share/Steam/Hades II',
        '/home/melinoe',
        '/home/Melinoe/.local/share',
        '/home/melinoe-old/saves',
        '/mnt/games/Hades II',
      ].map((folder) => shownSaveFolder(folder, '/home/melinoe/')),
    ).toEqual([
      '~/.local/share/Steam/Hades II',
      '~',
      '/home/Melinoe/.local/share',
      '/home/melinoe-old/saves',
      '/mnt/games/Hades II',
    ]);
    expect(shownSaveFolder('/home/melinoe/saves', null)).toBe('/home/melinoe/saves');
    expect(shownSaveFolder('/saves', '/')).toBe('/saves');
  });
});

describe('retry previous runs', () => {
  const planless: RecentRunEntry = {
    entryVersion: 1,
    id: 'p2-1793000000-933',
    profile: 2,
    runCount: 933,
    attempt: 1,
    startedAt: 1793000000,
    outcome: 'victory',
    route: { biomes: ['F', 'G', 'H', 'I'], dream: false, rooms: 41, endingRoom: 'I_Boss01' },
    record,
  };
  /** A stored run whose plan holds `planned`, imported with `override` when given. */
  function storedRun(planned: PreviousRuns | undefined, override?: RecentRunEntry['previousRuns']) {
    const project = createGoldenFGHProject();
    const entry: RecentRunEntry = {
      ...planless,
      project: encodeProjectDocument({
        ...project,
        route: {
          ...project.route,
          ...(planned === undefined ? {} : { previousRuns: planned }),
        },
      }),
      ...(override === undefined ? {} : { previousRuns: override }),
    };
    return readRunPreviousRuns(catalog, entry)!;
  }
  const shown = (setting: ReturnType<typeof projectRunPreviousRuns>) =>
    setting.options.filter((option) => option.on).map((option) => option.key);

  it('offers each flag the route holds, prefilled from the plan the record gave', () => {
    const read = storedRun({ forcedStoryRooms: ['G_Story01'] });
    const setting = projectRunPreviousRuns(read, undefined);
    // The engine's domain for the route, in its order.
    expect(setting.options.map((option) => option.key)).toEqual([
      'story:F_Story01',
      'story:G_Story01',
      ...['F', 'G', 'H', 'I'].flatMap((biome) => [`tool:${biome}:Shovel`, `tool:${biome}:Pickaxe`]),
    ]);
    expect(shown(setting)).toEqual(['story:G_Story01']);
    expect(setting.asRecorded).toBe(true);
    // Untouched, a retry keeps the flags the run was last imported with.
    expect(setting.choice).toBeUndefined();
  });

  it('sets the switched flags for the retry, keeping the record’s beside them', () => {
    const read = storedRun({ forcedStoryRooms: ['G_Story01'] });
    const story = projectRunPreviousRuns(read, undefined).options[0]!;
    const switched = projectRunPreviousRuns(read, story.toggled);
    const shovel = switched.options.find((option) => option.key === 'tool:F:Shovel')!;
    const both = projectRunPreviousRuns(read, shovel.toggled);
    expect(both.asRecorded).toBe(false);
    expect(both.choice).toEqual({
      set: { forcedStoryRooms: ['F_Story01', 'G_Story01'], forcedToolPoints: { F: ['Shovel'] } },
      recorded: { forcedStoryRooms: ['G_Story01'] },
    });
  });

  it('prefills a run imported with set flags from them, and Use recorded returns to the record’s', () => {
    const set = { forcedStoryRooms: ['F_Story01'] };
    const read = storedRun(set, { set, recorded: {} });
    const setting = projectRunPreviousRuns(read, undefined);
    expect(shown(setting)).toEqual(['story:F_Story01']);
    expect(setting.asRecorded).toBe(false);
    expect(setting.recorded).toEqual({});
    const recorded = projectRunPreviousRuns(read, setting.recorded);
    expect(shown(recorded)).toEqual([]);
    expect(recorded.asRecorded).toBe(true);
    expect(recorded.choice).toBe('recorded');
  });

  it('offers nothing without a plan', () => {
    expect(readRunPreviousRuns(catalog, planless)).toBeNull();
  });
});
