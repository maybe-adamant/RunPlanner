import { parseProjectDocument } from '@run-planner/engine/authored-project';
import { decodeRunRecord } from '@run-planner/run-import/run-record';
import type { RunImportReport } from '@run-planner/run-import';
import { catalog } from '@run-planner/hades2-catalog';
import { describe, expect, it, vi } from 'vitest';

import { sampleSaveBytes } from '@planner-test/support/syntheticSave';
import {
  createInProcessRunImporter,
  createWorkerRunImporter,
  RUN_IMPORT_BUDGETS,
  type RunImportBudget,
  type RunImportProgress,
} from '@planner/workspace/run-recording/runImport';
import {
  answerRunImportRequest,
  type RunImportRequest,
  type RunImportResponse,
  type RunImportUpdate,
} from '@planner/workspace/run-recording/runImportProtocol';
import { observeSave, type ClosedRun } from '@planner/workspace/run-recording/runRecorder';
import type { SaveCheckpoint } from '@planner/workspace/run-recording/saveCheckpoint';

function sampleCheckpoints(): readonly SaveCheckpoint[] {
  return ['002', '004', '006', '009', '011'].map((id) => {
    const observation = observeSave(
      'Profile1_Temp.sav',
      sampleSaveBytes(`surface-${id}`),
      new Map(),
      new Set(),
    );
    if (observation?.kind !== 'checkpoint') throw new Error('sample is not a checkpoint');
    return observation.checkpoint;
  });
}

const ROOM_NODES = RUN_IMPORT_BUDGETS[0]!.roomNodes;

describe('run import protocol', () => {
  it('builds the record and imports it as a plan with its report, telling each step', () => {
    const updates: RunImportUpdate[] = [];
    const { id, result } = answerRunImportRequest(
      catalog,
      { id: 4, source: 'saves', checkpoints: sampleCheckpoints(), roomNodes: ROOM_NODES },
      (update) => updates.push(update),
    );
    expect(id).toBe(4);
    expect(updates[0]).toMatchObject({ kind: 'record', rooms: expect.any(Number) });
    expect(updates.slice(1).every((update) => update.kind === 'room')).toBe(true);
    if (result.kind !== 'imported') throw new Error(result.message);
    const record = decodeRunRecord(JSON.parse(result.recordJson));
    expect(record.run).toEqual({ runCount: 1002, startedAt: 1_793_057_328 });
    expect(record.outcome).toEqual({ kind: 'abandoned', endingRoom: 'N_Hub' });
    expect(parseProjectDocument(result.projectJson, catalog).route.routeKey).toBe('Surface');
    expect(['complete', 'stopped']).toContain(result.importKind);
    expect(Array.isArray(result.report.entries)).toBe(true);
  });

  it('reports a record that cannot be built, without a plan', () => {
    const checkpoints = sampleCheckpoints();
    expect(
      answerRunImportRequest(catalog, {
        id: 1,
        source: 'saves',
        checkpoints: checkpoints.slice(1),
        roomNodes: ROOM_NODES,
      }),
    ).toEqual({
      id: 1,
      result: {
        kind: 'failed',
        message: 'a run starts with an entry save and an empty room history',
      },
    });
  });

  it('imports a stored record again, under given previous-run flags, and reports one the codec refuses', () => {
    const built = answerRunImportRequest(catalog, {
      id: 1,
      source: 'saves',
      checkpoints: sampleCheckpoints(),
      roomNodes: ROOM_NODES,
    }).result;
    if (built.kind !== 'imported') throw new Error(built.message);
    const { result } = answerRunImportRequest(catalog, {
      id: 2,
      source: 'record',
      recordJson: built.recordJson,
      roomNodes: ROOM_NODES,
    });
    expect(result).toEqual(built);
    const flagged = answerRunImportRequest(catalog, {
      id: 4,
      source: 'record',
      recordJson: built.recordJson,
      roomNodes: ROOM_NODES,
      previousRuns: { forcedToolPoints: { N: ['Shovel'] } },
    }).result;
    if (flagged.kind !== 'imported') throw new Error(flagged.message);
    expect(parseProjectDocument(flagged.projectJson, catalog).route.previousRuns).toEqual({
      forcedToolPoints: { N: ['Shovel'] },
    });
    expect(
      answerRunImportRequest(catalog, {
        id: 3,
        source: 'record',
        recordJson: '{}',
        roomNodes: ROOM_NODES,
      }).result,
    ).toMatchObject({ kind: 'failed' });
  });
});

class FakeWorker {
  readonly posted: RunImportRequest[] = [];
  terminated = false;
  onmessage: ((message: MessageEvent<RunImportResponse>) => void) | null = null;
  onerror: ((error: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  refuse = false;

  postMessage(message: RunImportRequest): void {
    if (this.refuse) throw new Error('could not clone');
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  answer(response: RunImportResponse): void {
    this.onmessage?.({ data: response } as MessageEvent<RunImportResponse>);
  }

  crash(message: string): void {
    this.onerror?.({ message, preventDefault() {} } as ErrorEvent);
  }
}

const BUDGET: RunImportBudget = { roomNodes: 5, stallMs: 1_000 };

describe('worker run importer', () => {
  const run = (end?: SaveCheckpoint): ClosedRun => ({
    profile: 1,
    runCount: 1002,
    attempt: 1,
    startedAt: 1,
    checkpoints: sampleCheckpoints().slice(0, 1),
    ...(end === undefined ? {} : { end }),
    outcome: 'unfinished',
    gap: false,
    gameClosed: false,
  });

  it('posts each run to one worker and settles it with the matching answer', async () => {
    const workers: FakeWorker[] = [];
    const importer = createWorkerRunImporter(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const first = importer.importRun(run(), BUDGET);
    const second = importer.importRun(run(), BUDGET);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.posted.map((request) => request.id)).toEqual([1, 2]);
    expect(workers[0]!.posted[0]).not.toHaveProperty('end');
    expect(workers[0]!.posted[0]).toMatchObject({ roomNodes: BUDGET.roomNodes });
    workers[0]!.answer({ id: 2, result: { kind: 'failed', message: 'second' } });
    workers[0]!.answer({ id: 1, result: { kind: 'failed', message: 'first' } });
    expect(await first).toEqual({ kind: 'failed', message: 'first' });
    expect(await second).toEqual({ kind: 'failed', message: 'second' });
  });

  it('fails pending runs when the worker crashes and starts a new worker after', async () => {
    const workers: FakeWorker[] = [];
    const importer = createWorkerRunImporter(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const pending = importer.importRun(run(), BUDGET);
    workers[0]!.crash('out of memory');
    expect(await pending).toEqual({ kind: 'failed', message: 'out of memory' });
    expect(workers[0]!.terminated).toBe(true);
    void importer.importRun(run(), BUDGET);
    expect(workers).toHaveLength(2);
  });

  it('fails runs whose answer cannot be read, that stall, or that cannot be posted', async () => {
    vi.useFakeTimers();
    try {
      const workers: FakeWorker[] = [];
      const importer = createWorkerRunImporter(() => {
        const worker = new FakeWorker();
        workers.push(worker);
        return worker as unknown as Worker;
      });
      const unreadable = importer.importRun(run(), BUDGET);
      workers[0]!.onmessageerror?.();
      expect(await unreadable).toEqual({
        kind: 'failed',
        message: 'The run import answer could not be read.',
      });
      const slow = importer.importRun(run(), BUDGET);
      expect(workers).toHaveLength(2);
      vi.advanceTimersByTime(BUDGET.stallMs);
      expect(await slow).toMatchObject({ kind: 'failed', halt: { kind: 'stalled' } });
      expect(workers[1]!.terminated).toBe(true);
      const refused = importer.importRun(run(), BUDGET);
      workers[2]!.refuse = true;
      const unposted = importer.importRun(run(), BUDGET);
      expect(await unposted).toEqual({ kind: 'failed', message: 'could not clone' });
      workers[2]!.answer({ id: 3, result: { kind: 'failed', message: 'answered' } });
      expect(await refused).toEqual({ kind: 'failed', message: 'answered' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('worker run importer progress', () => {
  const run: ClosedRun = {
    profile: 1,
    runCount: 1002,
    attempt: 1,
    startedAt: 1,
    checkpoints: [],
    outcome: 'unfinished',
    gap: false,
    gameClosed: false,
  };
  const spawn = () => {
    const workers: FakeWorker[] = [];
    const importer = createWorkerRunImporter(() => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    return { workers, importer };
  };

  it('keeps the record it was told of when the import stalls, naming the room searched', async () => {
    vi.useFakeTimers();
    try {
      const { workers, importer } = spawn();
      const progress: RunImportProgress[] = [];
      const pending = importer.importRun(run, BUDGET, (shown) => progress.push(shown));
      workers[0]!.answer({ id: 1, update: { kind: 'record', recordJson: '{"r":1}', rooms: 9 } });
      vi.advanceTimersByTime(BUDGET.stallMs - 1);
      workers[0]!.answer({ id: 1, update: { kind: 'room', roomIndex: 3 } });
      // Each room's search restarts the limit.
      vi.advanceTimersByTime(BUDGET.stallMs - 1);
      workers[0]!.answer({ id: 1, update: { kind: 'room', roomIndex: 4 } });
      vi.advanceTimersByTime(BUDGET.stallMs);
      expect(await pending).toEqual({
        kind: 'failed',
        message: expect.any(String),
        recordJson: '{"r":1}',
        halt: { kind: 'stalled', roomIndex: 4 },
      });
      expect(progress).toEqual([
        { rooms: 9, roomIndex: null },
        { rooms: 9, roomIndex: 3 },
        { rooms: 9, roomIndex: 4 },
      ]);
      expect(workers[0]!.terminated).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not stop a room searched in several passes that each end within the limit', async () => {
    vi.useFakeTimers();
    try {
      const { workers, importer } = spawn();
      const pending = importer.importRun(run, BUDGET);
      workers[0]!.answer({ id: 1, update: { kind: 'record', recordJson: '{"r":1}', rooms: 9 } });
      // Room 4's search reaches its node cap and is searched again, then once more.
      for (let pass = 0; pass < 3; pass += 1) {
        workers[0]!.answer({ id: 1, update: { kind: 'room', roomIndex: 4 } });
        vi.advanceTimersByTime(BUDGET.stallMs - 1);
      }
      workers[0]!.answer({ id: 1, update: { kind: 'room', roomIndex: 5 } });
      const report: RunImportReport = {
        entries: [
          { area: 'roomActionOrder', reason: 'searchCapped', record: { roomIndex: 4, visit: 0 } },
        ],
      };
      workers[0]!.answer({
        id: 1,
        result: {
          kind: 'imported',
          recordJson: '{"r":1}',
          projectJson: '{}',
          report,
          importKind: 'complete',
        },
      });
      expect(await pending).toMatchObject({ kind: 'imported', report });
      expect(workers[0]!.terminated).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the import underway, keeping its record, and starts a new worker after', async () => {
    const { workers, importer } = spawn();
    const pending = importer.importRun(run, BUDGET);
    workers[0]!.answer({ id: 1, update: { kind: 'record', recordJson: '{"r":2}', rooms: 9 } });
    importer.cancel();
    expect(await pending).toEqual({
      kind: 'failed',
      message: expect.any(String),
      recordJson: '{"r":2}',
      halt: { kind: 'cancelled' },
    });
    expect(workers[0]!.terminated).toBe(true);
    void importer.importRecord('{"r":2}', BUDGET);
    expect(workers).toHaveLength(2);
  });

  it('keeps the record it was told of when the plan import fails or the worker crashes', async () => {
    const { workers, importer } = spawn();
    const failed = importer.importRun(run, BUDGET);
    workers[0]!.answer({ id: 1, update: { kind: 'record', recordJson: '{"r":3}', rooms: 9 } });
    workers[0]!.answer({ id: 1, result: { kind: 'failed', message: 'broke' } });
    expect(await failed).toEqual({ kind: 'failed', message: 'broke', recordJson: '{"r":3}' });
    const crashed = importer.importRun(run, BUDGET);
    workers[0]!.answer({ id: 2, update: { kind: 'record', recordJson: '{"r":4}', rooms: 9 } });
    workers[0]!.crash('out of memory');
    expect(await crashed).toEqual({
      kind: 'failed',
      message: 'out of memory',
      recordJson: '{"r":4}',
    });
  });
});

describe('in-process run importer', () => {
  it('cancels an import not yet begun, keeping the record it was given', async () => {
    const importer = createInProcessRunImporter(catalog);
    const pending = importer.importRecord('{"r":5}', BUDGET);
    importer.cancel();
    expect(await pending).toMatchObject({
      kind: 'failed',
      recordJson: '{"r":5}',
      halt: { kind: 'cancelled' },
    });
  });
});
