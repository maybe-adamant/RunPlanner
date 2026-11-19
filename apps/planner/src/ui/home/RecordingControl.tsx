import { recordingIndicator } from '@planner/projections/recentRunsHome';
import { viewChanged } from '@planner/state/librarySessionSlice';
import { recordingProblemReported } from '@planner/state/recordingSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import type { RecordingController } from '@planner/workspace/run-recording/recordingController';

/**
 * The recording toggle and status, beside About on every Home tab; the status opens Recent runs.
 * It is the one place an import underway shows its progress and can be cancelled.
 */
export function RecordingControl({ controller }: { readonly controller: RecordingController }) {
  const dispatch = useAppDispatch();
  const { status, importing } = useAppSelector((state) => state.recordingSession);
  const indicator = recordingIndicator(status, importing);
  const recording = status.kind !== 'off' && status.kind !== 'error';
  return (
    <div className="recording-control">
      <button
        aria-label={`Recording status: ${indicator.text}. Open Recent runs`}
        className="recording-indicator"
        data-tone={indicator.tone ?? undefined}
        onClick={() => dispatch(viewChanged({ kind: 'home', tab: 'runs' }))}
        type="button"
      >
        <span aria-hidden="true" className="recording-dot" />
        <span className="recording-status-text">{indicator.text}</span>
      </button>
      {importing === null ? null : (
        <button
          aria-label="Cancel import"
          className="quiet-action action-compact"
          onClick={() => controller.cancelImport()}
          type="button"
        >
          Cancel
        </button>
      )}
      <button
        aria-pressed={recording}
        className="library-chip recording-toggle"
        onClick={() =>
          void controller
            .setEnabled(!recording)
            .catch((error: unknown) =>
              dispatch(
                recordingProblemReported(error instanceof Error ? error.message : String(error)),
              ),
            )
        }
        type="button"
      >
        Record runs
      </button>
    </div>
  );
}
