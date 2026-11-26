import { recordingIndicator } from '@planner/projections/recentRunsHome';
import { viewChanged } from '@planner/state/librarySessionSlice';
import { recordingProblemReported } from '@planner/state/recordingSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import type { RecordingController } from '@planner/workspace/run-recording/recordingController';
import { IconActionButton } from '../controls/IconActionButton';

/**
 * Recording, beside About on every Home tab: Record runs while it is off, else its status, which
 * opens Recent runs, and Stop. It is the one place an import underway shows its progress and can
 * be cancelled.
 */
export function RecordingControl({ controller }: { readonly controller: RecordingController }) {
  const dispatch = useAppDispatch();
  const { status, importing } = useAppSelector((state) => state.recordingSession);
  const indicator = recordingIndicator(status, importing);
  const turn = (on: boolean) =>
    void controller
      .setEnabled(on)
      .catch((error: unknown) =>
        dispatch(recordingProblemReported(error instanceof Error ? error.message : String(error))),
      );
  if (indicator.tone === 'off') {
    return (
      <div className="recording-control" data-tone="off">
        <button className="recording-status" onClick={() => turn(true)} type="button">
          <span aria-hidden="true" className="recording-dot" />
          <span className="recording-status-text">{indicator.text}</span>
        </button>
      </div>
    );
  }
  return (
    <div className="recording-control" data-tone={indicator.tone}>
      <button
        aria-label={`Recording status: ${indicator.text}. Open Recent runs`}
        className="recording-status"
        onClick={() => dispatch(viewChanged({ kind: 'home', tab: 'runs' }))}
        type="button"
      >
        <span aria-hidden="true" className="recording-dot" />
        <span className="recording-status-text">{indicator.text}</span>
      </button>
      {importing === null ? null : (
        <button
          aria-label="Cancel import"
          className="text-action recording-cancel"
          onClick={() => controller.cancelImport()}
          type="button"
        >
          Cancel
        </button>
      )}
      {indicator.on ? (
        <IconActionButton
          hint="Stop recording"
          icon="stop"
          label="Stop recording"
          onClick={() => turn(false)}
        />
      ) : (
        <IconActionButton
          hint="Record runs"
          icon="record"
          label="Record runs"
          onClick={() => turn(true)}
        />
      )}
    </div>
  );
}
