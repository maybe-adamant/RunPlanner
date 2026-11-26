import type { RecordingController } from '@planner/workspace/run-recording/recordingController';
import { RecordingSettings } from './RecordingSettings';

/** Home's Settings: recording's device-local settings. */
export function SettingsScreen({ controller }: { readonly controller: RecordingController }) {
  return (
    <section aria-label="Settings" className="home-page">
      <div className="home-settings">
        <RecordingSettings controller={controller} />
      </div>
    </section>
  );
}
