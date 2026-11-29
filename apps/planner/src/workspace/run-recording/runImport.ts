import type { PreviousRuns } from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import { ROOM_MOVES_LIMIT } from '@run-planner/run-import';

import {
  answerRunImportRequest,
  type RunImportHalt,
  type RunImportRequest,
  type RunImportResponse,
  type RunImportResult,
} from './runImportProtocol';
import type { ClosedRun } from './runRecorder';

/** How far one import may search: each room's node cap, and how long it may go without progress. */
export interface RunImportBudget {
  /** Nodes each room's search expands at most. */
  readonly roomNodes: number;
  /** How long the import may go without beginning another room search pass before it stops. */
  readonly stallMs: number;
}

/**
 * The import's budgets, normal first; each retry of a run whose search fell short takes the
 * next. The normal one ends a capped room in about a minute.
 */
export const RUN_IMPORT_BUDGETS: readonly RunImportBudget[] = Object.freeze([
  Object.freeze({ roomNodes: ROOM_MOVES_LIMIT, stallMs: 180_000 }),
  Object.freeze({ roomNodes: 1_000, stallMs: 300_000 }),
  Object.freeze({ roomNodes: 2_000, stallMs: 600_000 }),
]);

/** An import's progress: the record's room count once it is built, and the room being searched. */
export interface RunImportProgress {
  readonly rooms: number;
  readonly roomIndex: number | null;
}

/**
 * Builds a closed run's record and imports it as a plan, away from the caller; never rejects.
 * Given `previousRuns`, the route takes those flags in place of the record's history.
 */
export interface RunImporter {
  importRun(
    run: ClosedRun,
    budget: RunImportBudget,
    onProgress?: (progress: RunImportProgress) => void,
    previousRuns?: PreviousRuns,
  ): Promise<RunImportResult>;
  /** Imports a stored run's record, as canonical JSON, again. */
  importRecord(
    recordJson: string,
    budget: RunImportBudget,
    onProgress?: (progress: RunImportProgress) => void,
    previousRuns?: PreviousRuns,
  ): Promise<RunImportResult>;
  /** Stops every import underway; each settles as cancelled, with its record when it was built. */
  cancel(): void;
}

type RunImportSource = (
  | { readonly source: 'saves'; readonly run: ClosedRun }
  | { readonly source: 'record'; readonly recordJson: string }
) & { readonly previousRuns?: PreviousRuns | undefined };

const withFlags = (previousRuns: PreviousRuns | undefined) =>
  previousRuns === undefined ? {} : { previousRuns };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const request = (id: number, from: RunImportSource, budget: RunImportBudget): RunImportRequest =>
  from.source === 'record'
    ? {
        id,
        source: 'record',
        recordJson: from.recordJson,
        roomNodes: budget.roomNodes,
        ...withFlags(from.previousRuns),
      }
    : {
        id,
        source: 'saves',
        checkpoints: from.run.checkpoints,
        ...(from.run.end === undefined ? {} : { end: from.run.end }),
        ...(from.run.modded === true ? { moddedSession: true as const } : {}),
        roomNodes: budget.roomNodes,
        ...withFlags(from.previousRuns),
      };

const HALT_MESSAGES: Readonly<Record<RunImportHalt['kind'], string>> = {
  stalled: 'The run import stopped making progress.',
  cancelled: 'The run import was cancelled.',
};

/**
 * Imports on the calling thread after the current task, with no progress limit; for tests and
 * hosts without workers. A cancel stops only imports not yet begun.
 */
export function createInProcessRunImporter(catalog: Catalog): RunImporter {
  const waiting = new Set<() => void>();
  const answer = (
    from: RunImportSource,
    budget: RunImportBudget,
    onProgress?: (progress: RunImportProgress) => void,
  ) =>
    new Promise<RunImportResult>((resolve) => {
      const cancel = () => {
        clearTimeout(timer);
        resolve({
          kind: 'failed',
          message: HALT_MESSAGES.cancelled,
          ...(from.source === 'record' ? { recordJson: from.recordJson } : {}),
          halt: { kind: 'cancelled' },
        });
      };
      const timer = setTimeout(() => {
        waiting.delete(cancel);
        let rooms = 0;
        resolve(
          answerRunImportRequest(catalog, request(0, from, budget), (update) => {
            if (update.kind === 'record') rooms = update.rooms;
            onProgress?.({ rooms, roomIndex: update.kind === 'room' ? update.roomIndex : null });
          }).result,
        );
      }, 0);
      waiting.add(cancel);
    });
  return {
    importRun: (run, budget, onProgress, previousRuns) =>
      answer({ source: 'saves', run, previousRuns }, budget, onProgress),
    importRecord: (recordJson, budget, onProgress, previousRuns) =>
      answer({ source: 'record', recordJson, previousRuns }, budget, onProgress),
    cancel() {
      for (const cancel of waiting) cancel();
      waiting.clear();
    },
  };
}

interface PendingImport {
  readonly resolve: (result: RunImportResult) => void;
  readonly budget: RunImportBudget;
  readonly onProgress: ((progress: RunImportProgress) => void) | undefined;
  /** The record's canonical JSON once the worker built it, or the one sent. */
  recordJson: string | undefined;
  rooms: number;
  roomIndex: number | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
}

/**
 * Imports in one dedicated worker, started on first use and replaced after a crash, a stall
 * or a cancel. An import that begins no room search pass within its budget's limit is stopped.
 */
export function createWorkerRunImporter(createWorker: () => Worker): RunImporter {
  let worker: Worker | undefined;
  let nextId = 1;
  const pending = new Map<number, PendingImport>();
  const settle = (id: number, result: RunImportResult) => {
    const entry = pending.get(id);
    if (entry === undefined) return;
    clearTimeout(entry.timer);
    pending.delete(id);
    entry.resolve(result);
  };
  /** Settles a pending import as failed, keeping the record it built. */
  const fail = (id: number, failure: string, halt?: RunImportHalt) => {
    const recordJson = pending.get(id)?.recordJson;
    settle(id, {
      kind: 'failed',
      message: failure,
      ...(recordJson === undefined ? {} : { recordJson }),
      ...(halt === undefined ? {} : { halt }),
    });
  };
  /** Fails every pending import and drops the worker; the next import starts a new one. */
  const discard = (failure: (id: number) => readonly [string, RunImportHalt?]) => {
    for (const id of [...pending.keys()]) fail(id, ...failure(id));
    worker?.terminate();
    worker = undefined;
  };
  /** Restarts the import's progress limit. */
  const watch = (id: number) => {
    const entry = pending.get(id);
    if (entry === undefined) return;
    clearTimeout(entry.timer);
    entry.timer = setTimeout(
      () =>
        discard((other) =>
          other === id
            ? [
                HALT_MESSAGES.stalled,
                {
                  kind: 'stalled',
                  ...(entry.roomIndex === undefined ? {} : { roomIndex: entry.roomIndex }),
                },
              ]
            : ['The run import was interrupted by another import.'],
        ),
      entry.budget.stallMs,
    );
  };
  const receive = (response: RunImportResponse) => {
    const entry = pending.get(response.id);
    if (entry === undefined) return;
    if ('result' in response) {
      const { result } = response;
      // A plan import that failed keeps the record its worker reported before.
      settle(
        response.id,
        result.kind === 'failed' &&
          result.recordJson === undefined &&
          entry.recordJson !== undefined
          ? { ...result, recordJson: entry.recordJson }
          : result,
      );
      return;
    }
    const { update } = response;
    if (update.kind === 'record') {
      entry.recordJson = update.recordJson;
      entry.rooms = update.rooms;
    } else entry.roomIndex = update.roomIndex;
    watch(response.id);
    entry.onProgress?.({ rooms: entry.rooms, roomIndex: entry.roomIndex ?? null });
  };
  const ensureWorker = (): Worker => {
    if (worker !== undefined) return worker;
    const created = createWorker();
    created.onmessage = (event: MessageEvent<RunImportResponse>) => receive(event.data);
    created.onmessageerror = () => {
      if (worker === created) discard(() => ['The run import answer could not be read.']);
    };
    created.onerror = (error) => {
      error.preventDefault();
      if (worker === created) discard(() => [error.message]);
    };
    worker = created;
    return created;
  };
  const post = (
    from: RunImportSource,
    budget: RunImportBudget,
    onProgress?: (progress: RunImportProgress) => void,
  ) => {
    const id = nextId++;
    return new Promise<RunImportResult>((resolve) => {
      pending.set(id, {
        resolve,
        budget,
        onProgress,
        recordJson: from.source === 'record' ? from.recordJson : undefined,
        rooms: 0,
        roomIndex: undefined,
        timer: undefined,
      });
      watch(id);
      try {
        ensureWorker().postMessage(request(id, from, budget));
      } catch (error) {
        fail(id, message(error));
      }
    });
  };
  return {
    importRun: (run, budget, onProgress, previousRuns) =>
      post({ source: 'saves', run, previousRuns }, budget, onProgress),
    importRecord: (recordJson, budget, onProgress, previousRuns) =>
      post({ source: 'record', recordJson, previousRuns }, budget, onProgress),
    cancel() {
      if (pending.size > 0) discard(() => [HALT_MESSAGES.cancelled, { kind: 'cancelled' }]);
    },
  };
}
