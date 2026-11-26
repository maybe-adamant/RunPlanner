import { useCallback, useEffect, useState } from 'react';

import type { RecordingController } from '@planner/workspace/run-recording/recordingController';
import { ConfirmationDialog } from '../controls/ConfirmationDialog';
import { IconActionButton } from '../controls/IconActionButton';
import { HomeToast } from './HomeToast';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  const megabytes = bytes / (1024 * 1024);
  return megabytes < 1024
    ? `${megabytes.toFixed(megabytes < 10 ? 1 : 0)} MB`
    : `${(megabytes / 1024).toFixed(1)} GB`;
}

/**
 * Whether recording starts with the app, and whether recorded runs keep every save, with the
 * kept saves' folder and size.
 */
export function RecordingSettings({ controller }: { readonly controller: RecordingController }) {
  const [onOpen, setOnOpen] = useState(() => controller.recordsOnOpen());
  const [keep, setKeep] = useState(() => controller.keepsRawSaves());
  const [size, setSize] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const measure = useCallback(
    () => controller.rawSavesSize().then(setSize, () => setSize(null)),
    [controller],
  );
  useEffect(() => {
    void measure();
  }, [measure]);

  const clear = async () => {
    setPending(true);
    try {
      await controller.clearRawSaves();
    } catch (error) {
      setProblem(message(error));
    }
    setPending(false);
    setConfirming(false);
    await measure();
  };

  return (
    <section aria-labelledby="settings-recording-title" className="home-panel home-card">
      <h3 className="home-panel-title" id="settings-recording-title">
        Recording
      </h3>
      <label className="home-setting-row">
        <span className="home-setting-label">Record runs when the app opens</span>
        <input
          checked={onOpen}
          onChange={(event) => {
            controller.setRecordOnOpen(event.target.checked);
            setOnOpen(event.target.checked);
          }}
          type="checkbox"
        />
      </label>
      <div className="home-setting-row">
        <label className="home-setting-label" htmlFor="settings-keep-raw-saves">
          Keep full recordings
        </label>
        <span className="home-setting-row-spacer" />
        {keep || (size ?? 0) > 0 ? (
          <>
            <span className="home-setting-hint">{size === null ? '' : formatBytes(size)}</span>
            <div className="library-row-actions">
              <IconActionButton
                hint="Open folder"
                icon="folder"
                label="Open the full recordings folder"
                onClick={() =>
                  void controller
                    .revealRawSaves()
                    .then(measure)
                    .catch((error: unknown) => setProblem(message(error)))
                }
              />
              <IconActionButton
                disabled={size === 0}
                hint="Clear"
                icon="trash"
                label="Clear full recordings"
                onClick={() => setConfirming(true)}
                tone="danger"
              />
            </div>
          </>
        ) : null}
        <input
          checked={keep}
          id="settings-keep-raw-saves"
          onChange={(event) => {
            controller.setKeepRawSaves(event.target.checked);
            setKeep(event.target.checked);
          }}
          type="checkbox"
        />
      </div>
      {confirming ? (
        <ConfirmationDialog
          confirmLabel="Delete"
          id="settings-recording-clear-title"
          onCancel={() => setConfirming(false)}
          onConfirm={() => void clear()}
          pending={pending}
          title="Delete the full recordings of all kept runs?"
        >
          <p className="game-publication-message">Recorded runs stay.</p>
        </ConfirmationDialog>
      ) : null}
      {problem === null ? null : (
        <HomeToast lasting onDismiss={() => setProblem(null)} text={problem} />
      )}
    </section>
  );
}
