import { readFileSync } from 'node:fs';

import { expect } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createBiomeAddress,
  createOccurrenceAddress,
  createRewardWheelOfferAddress,
  createRoomActionAddress,
  roomActionKey,
  type OccurrenceId,
  type ProjectCommand,
  type ProjectDocument,
  type RoomOccurrence,
  type SemanticAddress,
} from '@run-planner/engine/authored-project';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import { runStateStores, simulateProjectAssembly } from '@run-planner/engine/simulation';
import type { RunImport } from '../../src/import';
import type { RunImportReport, RunImportReportEntry } from '../../src/report';
import { decodeRunRecord, type RunRecord, type RunRecordRoom } from '../../src/run-record';
import { occurrenceSnapshot, recordedEntryStates } from '../../src/conformance';
import { recordRoomBiomeKeys } from '../../src/vocabulary';

/**
 * The plan reaches the record's last room: complete, or stopped at a question
 * of that room or past the record, which no later entry save can judge.
 */
export function expectReachesLastRoom(imported: RunImport): void {
  if (imported.kind === 'complete' || imported.stop.record === undefined) return;
  expect(imported.stop.record.roomIndex).toBe((imported.report.rooms?.length ?? 0) - 1);
}

export function fixture(name: string): RunRecord {
  return decodeRunRecord(
    JSON.parse(
      readFileSync(
        new URL(`../run-record/fixtures/${name}.run-record.json`, import.meta.url),
        'utf8',
      ),
    ),
  );
}

/**
 * The record cut after room `roomIndex`: the next room stays, its entry save
 * judging the room, and the run is abandoned there, so the plan ends before it.
 * Every kept save is unchanged; the route keeps the biomes the kept rooms visit.
 */
export function throughRoom(record: RunRecord, roomIndex: number): RunRecord {
  const rooms = record.rooms.slice(0, roomIndex + 2);
  const { exit: _exit, ...last } = rooms[rooms.length - 1]!;
  void _exit;
  const visited = new Set(recordRoomBiomeKeys(catalog, { ...record, rooms }));
  return {
    ...record,
    route: { ...record.route, biomes: record.route.biomes.filter((biome) => visited.has(biome)) },
    outcome: { kind: 'abandoned', endingRoom: last.name },
    rooms: [...rooms.slice(0, -1), last],
  };
}

/** Erebus and Oceanus of run 1010, whose F Boss Arcana draw added The Enchantress. */
export function oceanus1010(): RunRecord {
  const record = fixture('underworld-1010');
  const rooms = record.rooms.slice(0, 25);
  const { exit: _exit, ...last } = rooms[24]!;
  void _exit;
  return {
    ...record,
    route: { biomes: ['F', 'G'], dream: false },
    outcome: { kind: 'abandoned', endingRoom: last.name },
    rooms: [...rooms.slice(0, 24), last],
  };
}

/**
 * The record as if room `roomIndex` had pressed one more door, wheel or cage
 * reroll: its count rises unless a gain hid it from the recorder, the pool
 * falls by one in every later entry save,
 * and `store` changes by `delta` from the next entry save on wherever a save
 * holds it.
 */
export function withReroll(
  record: RunRecord,
  roomIndex: number,
  store: string,
  delta: Readonly<Record<string, number>>,
  counted = true,
): RunRecord {
  const states = recordedEntryStates(record);
  return {
    ...record,
    rooms: record.rooms.map((room, index) => {
      if (index === roomIndex)
        return counted ? { ...room, rerolls: (room.rerolls ?? 0) + 1 } : room;
      if (index < roomIndex || room.entry === undefined) return room;
      const entry = {
        ...room.entry,
        ...(room.entry.numRerolls === undefined ? {} : { numRerolls: room.entry.numRerolls - 1 }),
      };
      if (index !== roomIndex + 1 && room.entry.rewardStores?.[store] === undefined)
        return { ...room, entry };
      const counts: Record<string, number> = { ...states[index]!.rewardStores.get(store) };
      for (const [name, change] of Object.entries(delta)) {
        counts[name] = (counts[name] ?? 0) + change;
        if (counts[name]! < 0) throw new Error(`${store} ${name} below zero at room ${index}`);
      }
      return {
        ...room,
        entry: { ...entry, rewardStores: { ...entry.rewardStores, [store]: counts } },
      };
    }),
  };
}

/** The objectives `HandleNemesisEncounterReward` marks for each kill-race outcome. */
const NEMESIS_BET_OBJECTIVES = {
  win: { PlayerKills: 1, NemesisBet: 1 },
  tie: { PlayerKills: 1, NemesisKills: 1, NemesisBet: 1 },
  loss: { NemesisKills: 1 },
} as const;

/**
 * The record as if room `roomIndex` had marked the objectives of its Nemesis
 * combat's `outcome`, for a capture recorded before the recorder read them.
 */
export function withNemesisBet(
  record: RunRecord,
  roomIndex: number,
  outcome: keyof typeof NEMESIS_BET_OBJECTIVES,
): RunRecord {
  return {
    ...record,
    rooms: record.rooms.map((room, index) =>
      index === roomIndex
        ? {
            ...room,
            objectivesCompleted: {
              ...room.objectivesCompleted,
              ...NEMESIS_BET_OBJECTIVES[outcome],
            },
          }
        : room,
    ),
  };
}

export function occurrence(project: ProjectDocument, occurrenceId: string): RoomOccurrence {
  for (const biome of project.route.biomes)
    for (const entry of biome.topology?.occurrences ?? [])
      if (entry.occurrenceId === occurrenceId) return entry;
  throw new Error(`missing occurrence ${occurrenceId}`);
}

/**
 * The project with an occurrence's Hermes Shrine play taken back, last row
 * first, each by its own command: its purchases, rushes and the pickups they
 * delivered, as if the Shrine was not yet used.
 */
export function withoutShrinePlay(project: ProjectDocument, occurrenceId: string): ProjectDocument {
  const biomeKey = project.route.biomes.find((biome) =>
    biome.topology?.occurrences.some((entry) => entry.occurrenceId === occurrenceId),
  )!.biomeKey;
  const biome = createBiomeAddress(project.route.routeKey, biomeKey);
  const room = createOccurrenceAddress(biome, occurrenceId as OccurrenceId);
  return [...occurrence(project, occurrenceId).roomActions.order]
    .reverse()
    .reduce((document, action): ProjectDocument => {
      switch (action.kind) {
        case 'rushHermesShrineOffer':
          return applyProjectCommand(document, catalog, {
            kind: 'SetHermesShrineRush',
            occurrence: room,
            generationKey: action.generationKey,
            rushed: false,
          });
        case 'purchaseHermesShrineOffer':
          return applyProjectCommand(document, catalog, {
            kind: 'SetHermesShrinePurchase',
            occurrence: room,
            generationKey: action.generationKey,
            purchased: false,
          });
        case 'interactAcquisitionEntry':
          return action.siteKey === 'hermesShrineDelivery'
            ? applyProjectCommand(document, catalog, {
                kind: 'RemoveRoomAction',
                action: createRoomActionAddress(
                  biome,
                  occurrenceId as OccurrenceId,
                  roomActionKey(action),
                ),
              })
            : document;
        default:
          return document;
      }
    }, project);
}

/** Each timed outcome a room holds, by the room, as `occurrenceId: value` for one source kind. */
export function timedOutcomesBySource(
  project: ProjectDocument,
  field: 'steadyGrowthOutcomes' | 'transcendentEmbryoOutcomes',
  source: (key: string) => boolean,
): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    project.route.biomes.flatMap((biome) =>
      (biome.topology?.occurrences ?? []).flatMap((room) =>
        Object.entries((room[field] ?? {}) as Readonly<Record<string, unknown>>)
          .filter(([key]) => source(key))
          .map(([, value]) => [room.occurrenceId as string, value] as const),
      ),
    ),
  );
}

export function reward(project: ProjectDocument, occurrenceId: string) {
  const state = occurrence(project, occurrenceId).state;
  if (!('reward' in state) || state.reward === null)
    throw new Error(`${occurrenceId} has no reward`);
  return state.reward;
}

/** Report entries counted by reason, then area, so coverage changes show as a diff. */
export function grouped(report: RunImportReport) {
  const counts: Record<string, Record<string, number>> = {};
  for (const entry of report.entries) {
    const byArea = (counts[entry.reason] ??= {});
    byArea[entry.area] = (byArea[entry.area] ?? 0) + 1;
  }
  return counts;
}

/** The occurrence an address or command names, found through its nested owners. */
export function occurrenceOf(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  for (const field of ['occurrenceId', 'sourceOccurrenceId'])
    if (typeof record[field] === 'string') return record[field];
  for (const nested of Object.values(record)) {
    const found = occurrenceOf(nested);
    if (found !== undefined) return found;
  }
  return undefined;
}

function describeAddress(address: SemanticAddress | undefined): string {
  if (address === undefined) return '-';
  const record = address as unknown as Record<string, unknown>;
  const detail = ['exitKey', 'phaseKey', 'slotKey', 'acquisitionRole', 'hubKey']
    .flatMap((field) => (typeof record[field] === 'string' ? [record[field]] : []))
    .join('/');
  return `${address.kind}@${occurrenceOf(address) ?? ('biomeKey' in address ? address.biomeKey : '-')}${detail === '' ? '' : `:${detail}`}`;
}

function describeCommand(command: ProjectCommand | undefined): string {
  if (command === undefined) return '';
  const record = command as unknown as Record<string, unknown>;
  const value = record['value'] as Record<string, unknown> | undefined;
  const shown =
    record['gameName'] ??
    record['encounterKey'] ??
    (typeof value?.['rewardType'] === 'string' ? value['rewardType'] : undefined) ??
    (Array.isArray(value?.['options'])
      ? `${(value['options'] as { traitKey: string }[]).map((option) => option.traitKey).join('|')}#${String(value['selectedOptionKey'])}`
      : undefined) ??
    (typeof value?.['kind'] === 'string' ? value['kind'] : undefined) ??
    '';
  return ` -> ${command.kind}(${occurrenceOf(command) ?? ''}${shown === '' ? '' : ` ${String(shown)}`})`;
}

/** One stable line per entry: reason, area, record room and door, owner and applied value. */
export function describeEntry(entry: RunImportReportEntry): string {
  const where =
    entry.record === undefined
      ? 'r-'
      : `r${entry.record.roomIndex}${entry.record.door === undefined ? '' : `d${entry.record.door}`}`;
  return `${entry.reason} ${entry.area} ${where} ${describeAddress(entry.address)}${describeCommand(entry.applied)}`;
}

/** The refused and assumed values, one stable line each, so a swapped door or encounter shows. */
export function entryLines(report: RunImportReport): readonly string[] {
  return report.entries
    .filter((entry) => entry.reason === 'refused' || entry.reason === 'assumption')
    .map(describeEntry);
}

/** The run-state differences from the entry saves, one stable line each. */
export function mismatchLines(report: RunImportReport): readonly string[] {
  return report.entries
    .filter((entry) => entry.reason === 'mismatch')
    .map(
      (entry) =>
        `${entry.area} r${entry.record?.roomIndex ?? '-'} ${entry.mismatch?.field}: ${entry.mismatch?.expected} | ${entry.mismatch?.actual}`,
    );
}

/** The project with a ship's unpicked wheel offers replaced, by wheel. */
export function withWheelOffers(
  project: ProjectDocument,
  occurrenceId: string,
  values: Readonly<Record<string, ResolvedRewardOffer>>,
): ProjectDocument {
  const ship = occurrence(project, occurrenceId);
  const biome = project.route.biomes.find((entry) =>
    entry.topology?.occurrences.some((candidate) => candidate.occurrenceId === occurrenceId),
  )!;
  return Object.entries(values).reduce((current, [wheelKey, value]) => {
    const wheel = ship.state.kind === 'shipCombat' ? ship.state.wheels[wheelKey] : undefined;
    if (wheel === undefined) throw new Error(`${occurrenceId} has no ${wheelKey}`);
    return applyProjectCommand(current, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(
        createBiomeAddress(project.route.routeKey, biome.biomeKey),
        ship.occurrenceId,
        wheelKey,
        `offer${3 - wheel.pickedOfferIndex}`,
      ),
      value,
    });
  }, project);
}

/** What later rooms read of a ship's draws as it is left: stores, priorities, god pool and rerolls. */
export function shipExitState(project: ProjectDocument, occurrenceId: string) {
  const assembly = simulateProjectAssembly(catalog, project);
  const biomeKey = project.route.biomes.find((entry) =>
    entry.topology?.occurrences.some((candidate) => candidate.occurrenceId === occurrenceId),
  )!.biomeKey;
  const snapshot = occurrenceSnapshot(
    assembly,
    { biomeKey, occurrenceId: occurrenceId as OccurrenceId },
    'beforeRoomExit',
  );
  if (snapshot === undefined) throw new Error(`${occurrenceId} was not left`);
  return {
    stores: Object.fromEntries(
      [...runStateStores(catalog, snapshot)].map(([key, { remaining }]) => [key, remaining]),
    ),
    priorities: snapshot.rewardPriorities,
    godPool: snapshot.godPool,
    rerolls: snapshot.rerolls.remaining,
  };
}

/**
 * Rooms the imported plan enters, in order, read from the evaluated route
 * history; the plan is valid, or `incomplete` when the import stopped.
 */
export function enteredRooms(
  project: ProjectDocument,
  status: 'valid' | 'incomplete' = 'valid',
): readonly string[] {
  const evaluation = simulateProjectAssembly(catalog, project).evaluation;
  expect(evaluation.status).toBe(status);
  const last = [...evaluation.route.biomes].reverse().find((biome) => 'history' in biome);
  if (last === undefined || !('history' in last)) throw new Error('no evaluated history');
  return last.history.ledgers.roomAppearances.map((appearance) => appearance.gameName);
}

/** The Sea Star duplicate pickups authored in an occurrence. */
export function seaStarDuplicates(project: ProjectDocument, occurrenceId: string) {
  return Object.entries(occurrence(project, occurrenceId).acquisitionSites ?? {})
    .flatMap(([siteKey, site]) =>
      siteKey.startsWith('seaStarDuplicate:') ? Object.values(site.pickupEntries ?? {}) : [],
    )
    .flatMap((entry) => (entry === null ? [] : [entry]));
}

export function generatedCustomizations(project: ProjectDocument): number {
  return project.route.biomes
    .flatMap((biome) => biome.topology?.occurrences ?? [])
    .flatMap((entry) => Object.values(entry.encounters.customizationByPhase ?? {}))
    .flatMap((byDecision) => Object.values(byDecision))
    .filter((value) => value.kind === 'generated').length;
}

/** Every authored trait option of `traitKey` within a value, however deeply its owner nests it. */
export function authoredOptions(
  value: unknown,
  traitKey: string,
): readonly Record<string, unknown>[] {
  if (typeof value !== 'object' || value === null) return [];
  const record = value as Record<string, unknown>;
  return [
    ...(record['traitKey'] === traitKey ? [record] : []),
    ...Object.values(record).flatMap((nested) => authoredOptions(nested, traitKey)),
  ];
}

/** A record room as if `keepsake` were held on entry in place of `replaced`. */
export const withKeepsake = (
  room: RunRecordRoom,
  replaced: string,
  keepsake: string,
): RunRecordRoom => {
  const entry = room.entry;
  if (entry === undefined) return room;
  const { [replaced]: held, ...traits } = entry.traits ?? {};
  return {
    ...room,
    entry: {
      ...entry,
      keepsake,
      ...(entry.traits === undefined
        ? {}
        : { traits: held === undefined ? entry.traits : { ...traits, [keepsake]: held } }),
    },
  };
};
