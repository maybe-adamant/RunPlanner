import { isReleaseVersion, type WhatsNewSeenPreference } from '@planner/workspace/whatsNew';

const storageKey = 'run-planner.whats-new-seen';
const appKeyPrefix = 'run-planner.';

/** The last version whose What's new was seen: a device-local preference. */
export function createBrowserWhatsNewPreference(
  storage: () => Pick<Storage, 'getItem' | 'key' | 'length' | 'setItem'>,
): WhatsNewSeenPreference {
  return {
    read() {
      try {
        const store = storage();
        const value = store.getItem(storageKey);
        if (value !== null && isReleaseVersion(value)) return { kind: 'seen', version: value };
        // Any other preference means the app ran before it recorded a seen version.
        for (let index = 0; index < store.length; index += 1) {
          if (store.key(index)?.startsWith(appKeyPrefix)) {
            return { kind: 'unrecorded', earlierUse: true };
          }
        }
        return { kind: 'unrecorded', earlierUse: false };
      } catch {
        // Restricted storage reads as a first install, so nothing is shown.
        return { kind: 'unrecorded', earlierUse: false };
      }
    },
    write(version) {
      try {
        storage().setItem(storageKey, version);
      } catch {
        // The notes may show again on a later launch.
      }
    },
  };
}
