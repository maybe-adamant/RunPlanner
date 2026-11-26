import { recordingIndicator } from '@planner/projections/recentRunsHome';
import { recordingProblemReported } from '@planner/state/recordingSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import type { RecordingController } from '@planner/workspace/run-recording/recordingController';
import { hintProps } from '../controls/hint';

/**
 * Recording, beside About on every Home tab: one button whose dot and label follow the watch and
 * whose click starts or stops recording, or cancels the import underway.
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
  const act = () => {
    switch (indicator.action) {
      case 'start':
        return turn(true);
      case 'stop':
        return turn(false);
      case 'cancelImport':
        return controller.cancelImport();
    }
  };
  const name = indicator.hint === null ? undefined : `${indicator.text}. ${indicator.hint}`;
  return (
    <button
      aria-label={name}
      className="recording-control"
      data-tone={indicator.tone}
      onClick={act}
      type="button"
      {...hintProps(indicator.hint ?? undefined, undefined, name)}
    >
      <span aria-hidden="true" className="recording-dot" />
      <span className="recording-status-text">{indicator.text}</span>
    </button>
  );
}
