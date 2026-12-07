import {
  NO_PREVIOUS_RUNS,
  normalizePreviousRuns,
  parseProjectDocument,
  previousRunsDomain,
  routePreviousRuns,
  storyRoomForcedByPreviousRuns,
  toolPointForcedByPreviousRuns,
  TRAIT_OPTION_KEYS,
  type AuthoredTraitOffer,
  type AuthoredTraitOption,
  type PreviousRuns,
  type PreviousRunsDomain,
  type ProjectCommand,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import type { RunImportArea, RunImportReason, RunImportReportEntry } from '@run-planner/run-import';

import type { HomeContextPart } from '@planner/projections/homeContext';
import { ownEntry } from '@planner/projections/gameSlotSummary';
import type { RecordingStatus } from '@planner/state/recordingSessionSlice';
import type { LibraryCopyStamp } from '@planner/persistence/projectLibrary';
import type { LibraryItem } from '@planner/workspace/projectLibrary';
import type { ProfileGate } from '@planner/workspace/run-recording/profileGates';
import {
  retryLevel,
  type RecentRunEntry,
  type RecentRunPreviousRuns,
  type RecentRunSummary,
  type RecordedRoom,
} from '@planner/workspace/run-recording/recentRuns';
import { RUN_IMPORT_BUDGETS } from '@planner/workspace/run-recording/runImport';
import type { RunImportActivity } from '@planner/state/recordingSessionSlice';

/** The library-copy key a recorded run is remembered under, beside catalog entries. */
export function recentRunCopyKey(id: string): string {
  return `recent-run:${id}`;
}

/** The `projectId`s of the library copies of recorded runs, from the library's copy record. */
export function recordedPlanIds(copies: Readonly<Record<string, string>>): ReadonlySet<string> {
  return new Set(
    Object.entries(copies).flatMap(([key, projectId]) =>
      key.startsWith(recentRunCopyKey('')) ? [projectId] : [],
    ),
  );
}

export type RecentRunRowAction =
  | { readonly kind: 'add' }
  | { readonly kind: 'inLibrary'; readonly key: string }
  /** No plan was built, so there is nothing to add. */
  | { readonly kind: 'none' };

export type RecentRunStatusKind =
  'imported' | 'partial' | 'notImported' | 'cancelled' | 'notRecorded' | 'importing';

/** The row's status chip and the reason its details give. */
export interface RecentRunStatus {
  readonly kind: RecentRunStatusKind;
  /** Such as "Imported · 2 guesses", "Partial · modded" or "Importing…". */
  readonly label: string;
  /** Why the import stopped or the plan ends early, when it did. */
  readonly reason: string | null;
}

/** What importing the run again offers. */
export type RecentRunRetry =
  /** Import again within the budget the run last took. */
  | { readonly kind: 'rebuild'; readonly searchLevel: number }
  /** Import again after a cancel, within the same budget. */
  | { readonly kind: 'retry'; readonly searchLevel: number }
  /** Search longer than before, naming the time it can take. */
  | { readonly kind: 'longer'; readonly searchLevel: number; readonly minutes: number }
  /** Nothing to import from; why, when the status reason does not already say it. */
  | { readonly kind: 'unavailable'; readonly reason: string | null };

export interface RecentRunRow {
  readonly id: string;
  readonly runCount: number;
  readonly played: { readonly text: string; readonly iso: string };
  /** Such as "Profile 2 · Run 1001 · Attempt 1". */
  readonly identity: string;
  /** The aspect the run was played with, null when the record names none the catalog knows. */
  readonly aspect: { readonly key: string; readonly label: string } | null;
  /** The biomes the run walked, in visit order. */
  readonly biomes: readonly { readonly key: string; readonly label: string }[];
  readonly rooms: string;
  readonly outcome: { readonly text: string; readonly tone: 'ok' | 'error' | 'attention' | null };
  readonly guesses: number;
  readonly status: RecentRunStatus;
  /** What mods running while the run was recorded mean for its plan, for a run they marked. */
  readonly moddedNote: string | null;
  readonly action: RecentRunRowAction;
  /**
   * The run holds an import its library copy was not taken from, or one not known for a copy
   * added before copies were stamped, so the copy can be replaced with it.
   */
  readonly replaceable: boolean;
  /** Why the library copy can't take the run's import, where the row does not already say it. */
  readonly replaceReason: string | null;
  readonly retry: RecentRunRetry;
  /** The name a library copy takes. */
  readonly planName: string;
}

export interface RecentRunsView {
  readonly rows: readonly RecentRunRow[];
  readonly context: readonly HomeContextPart[];
}

const OUTCOME_TEXT: Readonly<Record<RecentRunSummary['outcome'], string>> = {
  victory: 'Victory',
  death: 'Death',
  reset: 'Reset',
  unfinished: 'Unfinished',
};

function played(startedAt: number, now: number): { readonly text: string; readonly iso: string } {
  const date = new Date(startedAt * 1000);
  const today = new Date(now);
  const yesterday = new Date(now - 86_400_000);
  const sameDay = (left: Date, right: Date) => left.toDateString() === right.toDateString();
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const day = sameDay(date, today)
    ? 'Today'
    : sameDay(date, yesterday)
      ? 'Yesterday'
      : date.toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
        });
  return { text: `${day}, ${time}`, iso: date.toISOString() };
}

function biomeLabel(catalog: Catalog, biomeKey: string | undefined): string | null {
  return ownEntry(catalog.biomes.byKey, biomeKey)?.label ?? null;
}

/** A recorded room by game name, with its biome, such as "Erebus · Combat 01". */
export function recordedRoomLabel(catalog: Catalog, gameName: string): string {
  const room = ownEntry(catalog.rooms.byKey, gameName);
  if (room === undefined) return gameName;
  const biome = biomeLabel(catalog, room.roomSetKey);
  return biome === null ? room.label : `${biome} · ${room.label}`;
}

function recordedAspect(catalog: Catalog, summary: RecentRunSummary): RecentRunRow['aspect'] {
  const key = summary.loadout?.aspect;
  const label = ownEntry(catalog.aspects.byKey, key)?.label;
  return key === undefined || label === undefined ? null : { key, label };
}

const OUTCOME_TONE: Readonly<Record<RecentRunSummary['outcome'], RecentRunRow['outcome']['tone']>> =
  { victory: 'ok', death: 'error', reset: 'attention', unfinished: null };

/** What a refused run's profile still needs, as the hint lists it. */
const GATE_TEXT: Readonly<Record<ProfileGate, string>> = {
  trueEnding: 'the true ending',
  arcanaRanks: 'every Arcana at rank III',
  aspectRank: 'this aspect at rank V',
  keepsakeRanks: 'every keepsake used at rank III',
  familiarRank: 'this familiar fully upgraded',
  autoHarvestOnExit: 'Greatest Gift of Gaia',
};

function listed(items: readonly string[]): string {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]!}`;
}

const gatesText = (gates: readonly ProfileGate[]) => listed(gates.map((gate) => GATE_TEXT[gate]));

function roomText(catalog: Catalog, room: RecordedRoom): string {
  return `Room ${room.order}, ${recordedRoomLabel(catalog, room.name)}`;
}

const guessCount = (count: number) => `${count} ${count === 1 ? 'guess' : 'guesses'}`;

function status(catalog: Catalog, summary: RecentRunSummary, importing: boolean): RecentRunStatus {
  if (importing) return { kind: 'importing', label: 'Importing…', reason: null };
  const label = (word: string, guesses = 0) =>
    [word, ...(guesses === 0 ? [] : [guessCount(guesses)])].join(' · ');
  if (summary.unmetGates !== undefined)
    return {
      kind: 'notRecorded',
      label: label('Not recorded'),
      reason: `This profile needs ${gatesText(summary.unmetGates)}.`,
    };
  if (summary.halt?.kind === 'cancelled')
    return { kind: 'cancelled', label: label('Cancelled'), reason: null };
  if (summary.halt?.kind === 'stalled')
    return {
      kind: 'notImported',
      label: label('Not imported'),
      reason:
        summary.halt.room === undefined
          ? 'The search took too long.'
          : `${roomText(catalog, summary.halt.room)} took too long to search.`,
    };
  if (summary.failure !== undefined)
    return { kind: 'notImported', label: label('Not imported'), reason: summary.failure };
  if (summary.olderRecord === true)
    return {
      kind: 'notImported',
      label: label('Not imported'),
      reason: summary.hasRawSaves
        ? 'Recorded by an older version; rebuild it from its saves.'
        : 'Recorded by an older version.',
    };
  // A modded partial run names its mods in place of its guess count.
  const partial = (reason: string): RecentRunStatus => ({
    kind: 'partial',
    label: summary.modded ? 'Partial · modded' : label('Partial', summary.reportCount),
    reason,
  });
  // A capped room that still found a sequence matching the record is an unsettled order, a
  // guess like any other; one that found none stops the plan.
  if (summary.gap) return partial('A room was missed; the plan ends before it.');
  if (summary.gameClosed) return partial('The game was closed during the run.');
  if (summary.importKind === 'stopped') return partial('The plan ends early.');
  return {
    kind: 'imported',
    label: label('Imported', summary.reportCount),
    reason: null,
  };
}

const MODDED_NOTE = 'Mods were running; changes they made can’t be reconstructed.';

function retry(summary: RecentRunSummary): RecentRunRetry {
  // The status names what a refused run's profile needs.
  if (summary.unmetGates !== undefined) return { kind: 'unavailable', reason: null };
  if ((!summary.hasRecord || summary.olderRecord === true) && !summary.hasRawSaves)
    return { kind: 'unavailable', reason: 'No saves were kept, so this run can’t be imported.' };
  const searchLevel = retryLevel(summary, RUN_IMPORT_BUDGETS.length);
  if (summary.halt?.kind === 'cancelled') return { kind: 'retry', searchLevel };
  if (summary.failure !== undefined || summary.cappedRooms.length > 0)
    return {
      kind: 'longer',
      searchLevel,
      minutes: Math.round(RUN_IMPORT_BUDGETS[searchLevel]!.stallMs / 60_000),
    };
  return { kind: 'rebuild', searchLevel };
}

/** Recorded runs, newest first, each with what it offers the library. */
export function projectRecentRunsView(
  catalog: Catalog,
  runs: readonly RecentRunSummary[],
  library: {
    readonly items: readonly LibraryItem[] | null;
    readonly copies: Readonly<Record<string, string>>;
    readonly stamps: Readonly<Record<string, LibraryCopyStamp>>;
  },
  now: number,
  activity: RunImportActivity | null = null,
): RecentRunsView {
  const keyByProjectId = new Map(
    (library.items ?? []).flatMap((item) =>
      item.kind === 'ready' ? [[item.projectId, item.key] as const] : [],
    ),
  );
  const rows = runs.map((summary): RecentRunRow => {
    const copyKey = recentRunCopyKey(summary.id);
    const copy = Object.hasOwn(library.copies, copyKey)
      ? keyByProjectId.get(library.copies[copyKey]!)
      : undefined;
    const stamp = Object.hasOwn(library.stamps, copyKey) ? library.stamps[copyKey] : undefined;
    const importing = activity?.id === summary.id;
    const replaceable =
      copy !== undefined &&
      !importing &&
      summary.importStamp !== undefined &&
      summary.importStamp !== stamp?.importStamp;
    const identity = `Profile ${summary.profile} · Run ${summary.runCount} · Attempt ${summary.attempt}`;
    return {
      id: summary.id,
      runCount: summary.runCount,
      played: played(summary.startedAt, now),
      identity,
      aspect: recordedAspect(catalog, summary),
      biomes: summary.route.biomes.map((key) => ({ key, label: biomeLabel(catalog, key) ?? key })),
      rooms: `${summary.route.rooms} ${summary.route.rooms === 1 ? 'room' : 'rooms'}`,
      outcome: { text: OUTCOME_TEXT[summary.outcome], tone: OUTCOME_TONE[summary.outcome] },
      guesses: summary.reportCount,
      status: status(catalog, summary, importing),
      moddedNote: summary.modded ? MODDED_NOTE : null,
      action:
        copy !== undefined
          ? { kind: 'inLibrary', key: copy }
          : summary.failure === undefined &&
              summary.unmetGates === undefined &&
              summary.olderRecord !== true
            ? { kind: 'add' }
            : { kind: 'none' },
      replaceable,
      replaceReason:
        replaceable || importing || summary.importStamp === undefined
          ? null
          : copy === undefined
            ? 'Not in the library'
            : 'The library plan has this import',
      retry: retry(summary),
      planName: `${identity} (${OUTCOME_TEXT[summary.outcome]})`,
    };
  });
  return Object.freeze({
    rows,
    context: [{ text: `${rows.length} ${rows.length === 1 ? 'run' : 'runs'}`, tone: null }],
  });
}

/**
 * A save folder as shown on screen: inside the home folder it starts at `%USERPROFILE%` on
 * Windows or `~` elsewhere, so the user name stays off screen.
 */
export function shownSaveFolder(folder: string, home: string | null): string {
  // A drive letter or UNC share marks a Windows home, whose paths ignore case and take either
  // separator.
  const windows = home !== null && /^([A-Za-z]:[\\/]|\\\\)/.test(home);
  const base = home?.replace(/[\\/]+$/, '') ?? '';
  if (base === '') return folder;
  const comparable = (path: string) => (windows ? path.replaceAll('/', '\\').toLowerCase() : path);
  const rest = folder.slice(base.length);
  if (comparable(folder.slice(0, base.length)) !== comparable(base)) return folder;
  if (rest !== '' && !(windows ? /^[\\/]/ : /^\//).test(rest)) return folder;
  return `${windows ? '%USERPROFILE%' : '~'}${rest}`;
}

/** What clicking the recording control does. */
export type RecordingControlAction = 'start' | 'stop' | 'cancelImport';

/**
 * The recording control: its label, the dot's tone, what a click does and the hover hint, given
 * only where the label does not already say what the click does.
 */
export function recordingIndicator(
  status: RecordingStatus,
  activity: RunImportActivity | null = null,
): {
  readonly text: string;
  readonly tone: 'off' | 'waiting' | 'recording' | 'importing' | 'error';
  readonly action: RecordingControlAction;
  readonly hint: string | null;
} {
  // An import underway, even a rebuild while recording is off, is what a click cancels.
  if (activity !== null || status.kind === 'importing') {
    const rooms = activity?.rooms ?? null;
    const index = activity?.roomIndex ?? null;
    return {
      text: rooms === null || index === null ? 'Importing…' : `Importing · ${index + 1}/${rooms}`,
      tone: 'importing',
      action: 'cancelImport',
      hint: 'Cancel import',
    };
  }
  switch (status.kind) {
    case 'off':
      return { text: 'Record runs', tone: 'off', action: 'start', hint: null };
    case 'watching':
      return { text: 'Waiting for a run', tone: 'waiting', action: 'stop', hint: 'Stop recording' };
    case 'runOpen': {
      const [only] = status.runs;
      return {
        text:
          status.runs.length === 1 && only !== undefined
            ? `Recording · ${only.rooms} ${only.rooms === 1 ? 'room' : 'rooms'}`
            : `Recording ${status.runs.length} runs`,
        tone: 'recording',
        action: 'stop',
        hint: 'Stop recording',
      };
    }
    case 'error':
      return { text: 'Recording stopped', tone: 'error', action: 'start', hint: 'Start recording' };
  }
}

const AREA_LABELS: Readonly<Record<RunImportArea, string>> = {
  loadout: 'Loadout',
  route: 'Route',
  doors: 'Doors',
  hub: 'Hub',
  reward: 'Rewards',
  encounter: 'Encounters',
  traitOffer: 'Boon offers',
  conversion: 'Reward swaps',
  roomActionOrder: 'Pickup order',
  shop: 'Shops',
  well: 'Wells',
  pool: 'Purging Pools',
  anvil: 'Anvils',
  embryo: 'Embryo',
  pathOfStars: 'Path of Stars',
  chaosGate: 'Chaos gates',
  rack: 'Keepsake racks',
  fountain: 'Fountains',
  wheel: 'Ship wheels',
  fields: 'Fields cages',
  resource: 'Gathering points',
  npc: 'NPCs',
  menace: 'Menace',
  reroll: 'Rerolls',
  dream: 'Dream',
  traits: 'Traits',
  keepsake: 'Keepsake',
  stores: 'Reward stores',
  denial: 'Vow of Denial',
  chaos: 'Chaos',
  forfeit: 'Vow of Forfeit',
  elements: 'Elements',
  challengeSwitch: 'Challenge switches',
  previousRuns: 'Previous runs',
  lockedDoors: 'Locked doors',
  other: 'Other',
};

const REASON_TEXT: Readonly<Record<RunImportReason, string>> = {
  notInRecord: 'Guessed',
  refused: 'Replaced',
  inverseMismatch: 'Default foes',
  unsupportedArea: 'Not supported',
  assumption: 'Assumed',
  searchCapped: 'Search cut short',
  equivalent: 'Same run either way',
  stopped: 'Plan ends here',
  mismatch: 'Differs',
  engineFault: 'Planner error',
  recordPredatesEntrySaves: 'Recorded by an older version',
};

/** The trait a trait offer selected, when it offers traits. */
function selectedTraitKey(offer: AuthoredTraitOffer): string | undefined {
  if (offer.kind !== 'traits') return undefined;
  const options: readonly AuthoredTraitOption[] = offer.options;
  return options[TRAIT_OPTION_KEYS.indexOf(offer.selectedOptionKey)]?.traitKey;
}

const rewardLabel = (catalog: Catalog, key: string) =>
  ownEntry(catalog.rewards.rewardTypes.byKey, key)?.label ?? key;

/** A reward offer by its type, with the god or gods it names. */
function rewardOfferLabel(catalog: Catalog, offer: ResolvedRewardOffer): string {
  const type = rewardLabel(catalog, offer.rewardType);
  if (offer.payload === undefined) return type;
  return offer.payload.kind === 'BoonSource'
    ? `${type} · ${rewardLabel(catalog, offer.payload.source)}`
    : `${type} · ${rewardLabel(catalog, offer.payload.gods[0])} / ${rewardLabel(catalog, offer.payload.gods[1])}`;
}

/** The value an applied command chose, by its catalog name, when it names one. */
export function appliedValue(catalog: Catalog, command: ProjectCommand | undefined): string | null {
  if (command === undefined) return null;
  switch (command.kind) {
    case 'CreateTarget':
      return ownEntry(catalog.rooms.byKey, command.gameName)?.label ?? command.gameName;
    case 'ReplaceAcquisitionEntryOffer':
    case 'ReplaceLocalReward':
      return rewardLabel(catalog, command.value.rewardType);
    case 'ReplaceRewardWheelOffer':
      return rewardOfferLabel(catalog, command.value);
    case 'ReplaceRewardWheelOfferCount':
      return command.offerCount === 1 ? 'one offer' : 'two offers';
    case 'ReplaceRewardWheelPicked':
      return command.pickedOfferIndex === 1 ? 'left pick' : 'right pick';
    case 'ReplaceLockedExit': {
      const ordinal = /^exit(\d+)$/.exec(command.exitKey)?.[1];
      const door = ordinal === undefined ? command.exitKey : `Exit ${ordinal}`;
      return command.locked ? `${door} locked` : `${door} open`;
    }
    case 'ReplaceTraitOffer': {
      const traitKey = selectedTraitKey(command.value);
      return traitKey === undefined
        ? null
        : (ownEntry(catalog.traits.byKey, traitKey)?.label ?? traitKey);
    }
    default:
      return null;
  }
}

/** A run-state value by its catalog name, when it names a trait, keepsake or reward. */
function runStateName(catalog: Catalog, key: string): string {
  return (
    ownEntry(catalog.traits.byKey, key)?.label ??
    ownEntry(catalog.keepsakes.byKey, key)?.label ??
    ownEntry(catalog.rewards.rewardTypes.byKey, key)?.label ??
    key
  );
}

/** Differing counts shown by name; the rest are counted. */
const SHOWN_COUNTS = 2;
const SHOWN_NAMES = 3;

/** The engine's words for an empty value or an empty set difference. */
const shownValue = (value: string) =>
  value === 'absent' || value === 'none other' ? 'none' : value;

/** `name count` pairs, when the whole value is such a list. */
function countPairs(value: string): readonly (readonly [string, string])[] | null {
  const pairs = value.split(', ').map((part) => /^(\S+) (-?\d+)$/.exec(part));
  return pairs.every((pair) => pair !== null)
    ? pairs.map((pair) => [pair![1]!, pair![2]!] as const)
    : null;
}

const more = (shown: string, hidden: number) => (hidden > 0 ? `${shown}, +${hidden} more` : shown);

/**
 * A mismatch as the game's value, then the plan's: counts per differing name, a grade with
 * its shared words said once ("level 4 vs plan 3"), names by their catalog label.
 */
function mismatchText(
  catalog: Catalog,
  area: RunImportArea,
  mismatch: NonNullable<RunImportReportEntry['mismatch']>,
): string {
  const name = runStateName(catalog, mismatch.field);
  const field = name === AREA_LABELS[area] ? '' : `${name} `;
  const game = countPairs(mismatch.expected);
  const plan = countPairs(mismatch.actual);
  if (
    game !== null &&
    plan !== null &&
    game.length === plan.length &&
    game.every(([key], index) => plan[index]![0] === key)
  ) {
    const shown = game
      .slice(0, SHOWN_COUNTS)
      .map(
        ([key, count], index) =>
          `${runStateName(catalog, key)} ${count} vs plan ${plan[index]![1]}`,
      )
      .join(', ');
    return `${field}${more(shown, game.length - SHOWN_COUNTS)}`;
  }
  const words = (value: string) => shownValue(value).split(' ');
  const left = words(mismatch.expected);
  const right = words(mismatch.actual);
  let shared = 0;
  while (shared < left.length - 1 && shared < right.length - 1 && left[shared] === right[shared])
    shared += 1;
  const list = (value: string) => {
    const names = value.split(', ').map((key) => runStateName(catalog, key));
    return more(names.slice(0, SHOWN_NAMES).join(', '), names.length - SHOWN_NAMES);
  };
  const lead = left.slice(0, shared).join(' ');
  return `${field}${lead === '' ? '' : `${lead} `}${list(left.slice(shared).join(' '))} vs plan ${list(right.slice(shared).join(' '))}`;
}

export interface RunGuessLine {
  readonly key: string;
  /** The record room's place in the run, from 1. */
  readonly order: number | null;
  readonly room: string | null;
  readonly text: string;
  /** The plan's run state differs from the game's here. */
  readonly mismatch: boolean;
}

/** What an area's unrecorded value means for the plan, where `Guessed` would mislead. */
const NOT_RECORDED_TEXT: Partial<Record<RunImportArea, string>> = {
  previousRuns: "Not recorded: a Story room or tool point an earlier run forced can't be matched",
};

/** The decision an area's value-less assumptions concern, where it differs from the area. */
const ASSUMED_LABELS: Partial<Record<RunImportArea, string>> = {
  doors: 'Door order',
};

export interface RunGuessGroup {
  readonly area: RunImportArea;
  readonly label: string;
  /** The area's assumptions that name no value, as one line, such as "Door order assumed in 19 rooms". */
  readonly assumed: string | null;
  /** Entries that name a value or are not plain assumptions, each on its own line. */
  readonly lines: readonly RunGuessLine[];
}

/** Alternatives by value; a wheel's offer count and the side picked on it read as one. */
function alternativeValues(catalog: Catalog, commands: readonly ProjectCommand[]): string[] {
  const values: string[] = [];
  for (const [index, command] of commands.entries()) {
    const next = commands[index + 1];
    if (
      command.kind === 'ReplaceRewardWheelOfferCount' &&
      next?.kind === 'ReplaceRewardWheelPicked'
    )
      continue;
    const value = appliedValue(catalog, command);
    if (value === null) continue;
    const previous = commands[index - 1];
    values.push(
      command.kind === 'ReplaceRewardWheelPicked' &&
        previous?.kind === 'ReplaceRewardWheelOfferCount'
        ? `${value} of ${appliedValue(catalog, previous)}`
        : value,
    );
  }
  return values;
}

/**
 * A run's import report, by area in first-seen order. Lines name their room; an area's
 * value-less assumptions collapse into one line.
 */
export function projectRunGuesses(
  catalog: Catalog,
  entry: RecentRunEntry,
): readonly RunGuessGroup[] {
  const groups = new Map<
    RunImportArea,
    { lines: RunGuessLine[]; assumedRooms: Set<number>; assumedCount: number }
  >();
  for (const [position, reported] of (entry.report?.entries ?? []).entries()) {
    const roomIndex = reported.record?.roomIndex;
    const value = appliedValue(catalog, reported.applied);
    const alternatives = alternativeValues(catalog, reported.alternatives ?? []);
    const group = groups.get(reported.area) ?? {
      lines: [],
      assumedRooms: new Set<number>(),
      assumedCount: 0,
    };
    groups.set(reported.area, group);
    if (reported.reason === 'assumption' && value === null) {
      group.assumedCount += 1;
      if (roomIndex !== undefined) group.assumedRooms.add(roomIndex);
      continue;
    }
    const room = roomIndex === undefined ? undefined : entry.record?.rooms[roomIndex];
    group.lines.push({
      key: String(position),
      order: roomIndex === undefined ? null : roomIndex + 1,
      room: room === undefined ? null : recordedRoomLabel(catalog, room.name),
      text:
        reported.mismatch !== undefined
          ? `${REASON_TEXT[reported.reason]}: ${mismatchText(catalog, reported.area, reported.mismatch)}`
          : value === null
            ? ((reported.reason === 'notInRecord' ? NOT_RECORDED_TEXT[reported.area] : undefined) ??
              REASON_TEXT[reported.reason])
            : `${REASON_TEXT[reported.reason]} ${value}${
                alternatives.length === 0 ? '' : ` or ${alternatives.join(', ')}`
              }`,
      mismatch: reported.mismatch !== undefined,
    });
  }
  return [...groups].map(([area, group]) => {
    // The run's earlier rooms first; lines without a room keep their place after them.
    const rank = (line: RunGuessLine) => line.order ?? Number.MAX_SAFE_INTEGER;
    group.lines.sort((left, right) => rank(left) - rank(right));
    const rooms = group.assumedRooms.size;
    const noun = ASSUMED_LABELS[area] ?? AREA_LABELS[area];
    return {
      area,
      label: AREA_LABELS[area],
      assumed:
        group.assumedCount === 0
          ? null
          : rooms === 0
            ? `${noun} assumed`
            : `${noun} assumed in ${rooms} ${rooms === 1 ? 'room' : 'rooms'}`,
      lines: group.lines,
    };
  });
}

/** One previous-run flag a run's route can hold. */
type PreviousRunFlag =
  | { readonly kind: 'storyRoom'; readonly gameName: string }
  | {
      readonly kind: 'toolPoint';
      readonly biomeKey: string;
      readonly family: 'Shovel' | 'Pickaxe';
    };

/** A run's previous-run flags as read from its stored import, before any choice. */
export interface RunPreviousRuns {
  readonly domain: PreviousRunsDomain;
  readonly flags: readonly {
    readonly key: string;
    readonly label: string;
    readonly flag: PreviousRunFlag;
  }[];
  /** The flags the run's plan holds. */
  readonly current: PreviousRuns;
  /** The flags the record's history gives. */
  readonly recorded: PreviousRuns;
}

/**
 * The previous-run flags a retry of the run can set: each one its route can hold, the ones its
 * plan holds and the record's. Null without a readable plan or for a route that holds none.
 */
export function readRunPreviousRuns(
  catalog: Catalog,
  entry: RecentRunEntry,
): RunPreviousRuns | null {
  if (entry.project === undefined) return null;
  let route;
  try {
    route = parseProjectDocument(entry.project, catalog).route;
  } catch {
    return null;
  }
  const domain = previousRunsDomain(catalog, route);
  const flags = [
    ...domain.storyRooms.map((room) => ({
      key: `story:${room.gameName}`,
      label: `${ownEntry(catalog.rooms.byKey, room.gameName)?.label ?? room.gameName} forced`,
      flag: { kind: 'storyRoom' as const, gameName: room.gameName },
    })),
    ...domain.toolPoints.flatMap((point) =>
      point.families.map((family) => ({
        key: `tool:${point.biomeKey}:${family}`,
        label: `${biomeLabel(catalog, point.biomeKey) ?? point.biomeKey} ${family} point forced`,
        flag: { kind: 'toolPoint' as const, biomeKey: point.biomeKey, family },
      })),
    ),
  ];
  if (flags.length === 0) return null;
  const current = routePreviousRuns(route);
  return Object.freeze({
    domain,
    flags,
    current,
    recorded: entry.previousRuns?.recorded ?? current,
  });
}

/** What a retry's previous-run flags offer, given the flags chosen since the details opened. */
export interface RunPreviousRunsSetting {
  readonly options: readonly {
    readonly key: string;
    readonly label: string;
    readonly on: boolean;
    /** The chosen flags once this one is switched. */
    readonly toggled: PreviousRuns;
  }[];
  /** The shown flags are the record's. */
  readonly asRecorded: boolean;
  /** The record's flags, which `Use recorded` chooses. */
  readonly recorded: PreviousRuns;
  /** What the retry takes: the shown flags, the record's, or, untouched, the ones last used. */
  readonly choice: RecentRunPreviousRuns | 'recorded' | undefined;
}

const flagOn = (previousRuns: PreviousRuns, flag: PreviousRunFlag) =>
  flag.kind === 'storyRoom'
    ? storyRoomForcedByPreviousRuns(previousRuns, flag.gameName)
    : toolPointForcedByPreviousRuns(previousRuns, flag.biomeKey, flag.family);

function toggledFlag(previousRuns: PreviousRuns, flag: PreviousRunFlag, on: boolean): PreviousRuns {
  if (flag.kind === 'storyRoom') {
    const others = (previousRuns.forcedStoryRooms ?? []).filter((name) => name !== flag.gameName);
    return { ...previousRuns, forcedStoryRooms: on ? others : [...others, flag.gameName] };
  }
  const held = previousRuns.forcedToolPoints?.[flag.biomeKey] ?? [];
  return {
    ...previousRuns,
    forcedToolPoints: {
      ...previousRuns.forcedToolPoints,
      [flag.biomeKey]: on
        ? held.filter((family) => family !== flag.family)
        : [...held, flag.family],
    },
  };
}

export function projectRunPreviousRuns(
  read: RunPreviousRuns,
  chosen: PreviousRuns | undefined,
): RunPreviousRunsSetting {
  const canonical = (value: PreviousRuns) =>
    normalizePreviousRuns(value, read.domain) ?? NO_PREVIOUS_RUNS;
  const shown = canonical(chosen ?? read.current);
  const recorded = canonical(read.recorded);
  const asRecorded = JSON.stringify(shown) === JSON.stringify(recorded);
  return Object.freeze({
    options: read.flags.map(({ key, label, flag }) => {
      const on = flagOn(shown, flag);
      return { key, label, on, toggled: canonical(toggledFlag(shown, flag, on)) };
    }),
    asRecorded,
    recorded,
    choice: chosen === undefined ? undefined : asRecorded ? 'recorded' : { set: shown, recorded },
  });
}
