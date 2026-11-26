/** One release's player-facing notes; an unreleased entry has no version. */
export interface WhatsNewEntry {
  readonly version?: string;
  readonly markdown: string;
}

/** Every bundled entry, newest first, and those to show at launch. */
export interface WhatsNew {
  readonly entries: readonly WhatsNewEntry[];
  readonly unseen: readonly WhatsNewEntry[];
}

/** The last version whose notes were seen, or whether the app ran before recording one. */
export type WhatsNewSeen =
  | { readonly kind: 'seen'; readonly version: string }
  | { readonly kind: 'unrecorded'; readonly earlierUse: boolean };

export interface WhatsNewSeenPreference {
  read(): WhatsNewSeen;
  write(version: string): void;
}

const STABLE_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const UNRELEASED = 'UNRELEASED';

function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index]! - b[index]!;
  }
  return 0;
}

export function isReleaseVersion(version: string): boolean {
  return STABLE_SEMVER.test(version);
}

/**
 * The bundled notes keyed by file path, newest version first. Unreleased notes
 * lead only when asked for, as in a development build.
 */
export function whatsNewEntries(
  files: Readonly<Record<string, string>>,
  options: { readonly includeUnreleased: boolean },
): readonly WhatsNewEntry[] {
  const released: { version: string; markdown: string }[] = [];
  let unreleased: WhatsNewEntry | undefined;
  for (const [path, text] of Object.entries(files)) {
    const markdown = text.trim();
    if (markdown === '') continue;
    const name = /([^/\\]+)\.md$/.exec(path)?.[1];
    if (name === UNRELEASED) {
      if (options.includeUnreleased) unreleased = { markdown };
    } else if (name !== undefined && isReleaseVersion(name)) {
      released.push({ version: name, markdown });
    }
  }
  released.sort((a, b) => compareVersions(b.version, a.version));
  return Object.freeze([...(unreleased === undefined ? [] : [unreleased]), ...released]);
}

/**
 * Decides the notes shown at launch and records this version as seen. A first
 * install shows nothing; a build without a release version neither shows nor
 * records. An app that ran before versions were recorded shows this version's notes.
 */
export function openWhatsNew(options: {
  readonly version: string;
  readonly entries: readonly WhatsNewEntry[];
  readonly preference: WhatsNewSeenPreference;
}): WhatsNew {
  const { entries, preference, version } = options;
  if (!isReleaseVersion(version)) return Object.freeze({ entries, unseen: [] });
  const seen = preference.read();
  const unseen = entries.filter((entry) => {
    if (entry.version === undefined || compareVersions(entry.version, version) > 0) return false;
    return seen.kind === 'seen'
      ? compareVersions(entry.version, seen.version) > 0
      : seen.earlierUse && entry.version === version;
  });
  preference.write(version);
  return Object.freeze({ entries, unseen: Object.freeze(unseen) });
}
