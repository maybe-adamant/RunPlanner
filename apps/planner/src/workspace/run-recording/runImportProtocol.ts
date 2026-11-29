import { encodeProjectDocument, type PreviousRuns } from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  decodeRunRecord,
  encodeRunRecord,
  type RunRecord,
} from '@run-planner/run-import/run-record';
import { projectFromRunRecord, type RunImportReport } from '@run-planner/run-import';

import { buildRunRecord } from './runRecordBuilder';
import type { SaveCheckpoint } from './saveCheckpoint';

/**
 * A closed run's saves, or a stored run's record to import again, structured-cloned to the
 * import worker.
 */
export type RunImportRequest = (
  | {
      readonly id: number;
      readonly source: 'saves';
      readonly checkpoints: readonly SaveCheckpoint[];
      readonly end?: SaveCheckpoint;
      readonly moddedSession?: true;
    }
  | { readonly id: number; readonly source: 'record'; readonly recordJson: string }
) & {
  /** Nodes each room's search expands at most. */
  readonly roomNodes: number;
  /** The route's previous-run flags as the player set them, in place of the record's history. */
  readonly previousRuns?: PreviousRuns;
};

/** Why an import was stopped before it answered. */
export type RunImportHalt =
  /** No room search pass began within the budget's progress limit; `roomIndex` is the one searched. */
  { readonly kind: 'stalled'; readonly roomIndex?: number } | { readonly kind: 'cancelled' };

/**
 * The import of one run. `failed` keeps the record whenever it was built, so a
 * later importer can rebuild it, and `halt` says why an import was stopped.
 */
export type RunImportResult =
  | {
      readonly kind: 'imported';
      /** The record's canonical JSON. */
      readonly recordJson: string;
      readonly projectJson: string;
      readonly report: RunImportReport;
      readonly importKind: 'complete' | 'stopped';
    }
  | {
      readonly kind: 'failed';
      readonly message: string;
      readonly recordJson?: string;
      readonly halt?: RunImportHalt;
    };

/**
 * What an import has done so far: its record is built, then each room search pass begins; a
 * room its first pass does not fit is searched again.
 */
export type RunImportUpdate =
  | { readonly kind: 'record'; readonly recordJson: string; readonly rooms: number }
  | { readonly kind: 'room'; readonly roomIndex: number };

/** The worker's messages for one request: its updates, then its result. */
export type RunImportResponse =
  | { readonly id: number; readonly update: RunImportUpdate }
  | { readonly id: number; readonly result: RunImportResult };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Builds the run record, or reads the given one through the strict codec, then imports it as
 * a plan within the request's room budget, telling `update` as it goes; shared by the worker
 * and in-process runners.
 */
export function answerRunImportRequest(
  catalog: Catalog,
  request: RunImportRequest,
  update: (update: RunImportUpdate) => void = () => undefined,
): { readonly id: number; readonly result: RunImportResult } {
  let record: RunRecord;
  let recordJson: string;
  try {
    record =
      request.source === 'saves'
        ? buildRunRecord(request.checkpoints, request.end, request.moddedSession === true)
        : decodeRunRecord(JSON.parse(request.recordJson));
    recordJson = encodeRunRecord(record);
  } catch (error) {
    return { id: request.id, result: { kind: 'failed', message: message(error) } };
  }
  update({ kind: 'record', recordJson, rooms: record.rooms.length });
  try {
    const imported = projectFromRunRecord(catalog, record, {
      limit: request.roomNodes,
      onRoomSearch: (roomIndex) => update({ kind: 'room', roomIndex }),
      ...(request.previousRuns === undefined ? {} : { previousRuns: request.previousRuns }),
    });
    return {
      id: request.id,
      result: {
        kind: 'imported',
        recordJson,
        projectJson: encodeProjectDocument(imported.project),
        // Reports carry commands and addresses, plain JSON values.
        report: JSON.parse(JSON.stringify(imported.report)) as RunImportReport,
        importKind: imported.kind,
      },
    };
  } catch (error) {
    return { id: request.id, result: { kind: 'failed', message: message(error), recordJson } };
  }
}
