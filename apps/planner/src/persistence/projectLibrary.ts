/** What the library reads from a stored plan without opening it as a project. */
export interface ProjectLibrarySummary {
  readonly schemaVersion: number | null;
  readonly schemaRevision: number | null;
  readonly projectId: string | null;
  readonly name: string | null;
  readonly routeKey: string | null;
  readonly weaponKey: string | null;
  readonly aspectKey: string | null;
  readonly biomeCount: number | null;
}

export type ProjectLibraryEntryContent =
  | { readonly status: 'summarized'; readonly summary: ProjectLibrarySummary }
  | { readonly status: 'unreadable'; readonly message: string };

/**
 * One stored plan. Its key addresses it in the library and changes when a rename or move
 * refiles it.
 */
export interface ProjectLibraryEntry {
  readonly key: string;
  /** The folder holding it, a `/`-separated path; `""` is the top level. */
  readonly folder: string;
  readonly modifiedMs: number;
  readonly content: ProjectLibraryEntryContent;
}

/** A folder the host could not read while listing, and why; its plans are not listed. */
export interface UnreadableLibraryFolder {
  readonly folder: string;
  readonly message: string;
}

/** Every stored plan and every folder, nested folders as `/`-separated paths. */
export interface ProjectLibraryListing {
  readonly folders: readonly string[];
  readonly entries: readonly ProjectLibraryEntry[];
  /** Absent when every folder could be read. */
  readonly unreadableFolders?: readonly UnreadableLibraryFolder[];
}

/** A plan file from outside the library, by its own file name. */
export interface OutsideProjectFile {
  readonly fileName: string;
  readonly json: string;
}

/** A file picked for import: its text, or why it could not be read. */
export type ChosenImportFile =
  OutsideProjectFile | { readonly fileName: string; readonly problem: string };

/** What the planner remembers about the library between launches. */
export interface LibrarySession {
  /** The file open before the library was offered once, and imported or declined. */
  readonly previousFileOffered: boolean;
  /**
   * The `projectId` of the copy each outside source was added as: a catalog entry by its id,
   * a recorded run by `recent-run:` and its id. The key keeps its first name for saved sessions.
   */
  readonly catalogCopies: Readonly<Record<string, string>>;
  /** What each recorded run's copy was added or last replaced from, by the same source key. */
  readonly copyStamps: Readonly<Record<string, LibraryCopyStamp>>;
}

/**
 * The import a library copy was taken from and the plan as filed, so a newer import and later
 * edits can be told apart.
 */
export interface LibraryCopyStamp {
  /** The run's import result the copy holds. */
  readonly importStamp: string;
  /** The stored plan's modified time as filed; equal means unedited. */
  readonly modifiedMs: number;
  /** SHA-256 of the plan as filed, for a plan touched without changing it. */
  readonly planSha256: string;
}

export const EMPTY_LIBRARY_SESSION: LibrarySession = Object.freeze({
  previousFileOffered: false,
  catalogCopies: Object.freeze({}),
  copyStamps: Object.freeze({}),
});

/**
 * The host's store of library plans. It files complete documents and never edits their
 * content; a document must carry a project identity and a name to be filed.
 */
export interface ProjectLibraryAdapter {
  /** Whether the library is a folder the system file manager can show. */
  readonly supportsReveal: boolean;
  list(): Promise<ProjectLibraryListing>;
  read(key: string): Promise<string>;
  /** A stored file's bytes as they are, whether or not it reads as a plan. */
  readBytes(key: string): Promise<Uint8Array>;
  /**
   * Puts a deleted file back at its key with exactly these bytes, creating its folder; never
   * replaces a file and asks nothing of the content.
   */
  restore(key: string, folder: string, bytes: Uint8Array): Promise<ProjectLibraryEntry>;
  /** Files a new plan in `folder`, which is created when missing. */
  create(json: string, folder: string): Promise<ProjectLibraryEntry>;
  /** Moves a plan to another folder under the same file name. */
  movePlan(key: string, folder: string): Promise<ProjectLibraryEntry>;
  /** Creates a folder with any missing parents; an existing one is kept. */
  createFolder(folder: string): Promise<void>;
  /** Renames or moves a folder with everything in it. */
  moveFolder(from: string, to: string): Promise<void>;
  /** Moves a folder with everything in it to the system recycle bin where there is one. */
  deleteFolder(folder: string): Promise<void>;
  /** Replaces the plan; the returned entry carries its key after any rename. */
  write(key: string, json: string): Promise<ProjectLibraryEntry>;
  /** Moves the plan to the system recycle bin where there is one, else removes it. */
  delete(key: string): Promise<void>;
  /**
   * Keeps the plan as it is now, before its first rewrite from an older schema: a copy goes to
   * the system recycle bin where there is one.
   */
  preserveOriginal(key: string): Promise<void>;
  reveal(): Promise<void>;
  /** Asks the user for plan files to import; empty when they cancel. */
  chooseImportFiles(): Promise<readonly ChosenImportFile[]>;
  /** The file the planner had open before it kept a library, when one is remembered. */
  previousActiveFile(): Promise<OutsideProjectFile | null>;
  readSession(): Promise<LibrarySession>;
  writeSession(session: LibrarySession): Promise<void>;
}

const PROJECT_FILE_SUFFIX = '.runplanner.json';

/** A file's name without its extension; it names a plan saved before plans carried names. */
export function projectFileStem(fileName: string): string {
  const base = fileName.split(/[\\/]/).at(-1) ?? fileName;
  const stem = base.toLowerCase().endsWith(PROJECT_FILE_SUFFIX)
    ? base.slice(0, -PROJECT_FILE_SUFFIX.length)
    : base.replace(/\.[^.]+$/, '');
  return stem.trim().length === 0 ? base : stem.trim();
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Reads a stored plan's head as the desktop host does, for hosts without a native reader. */
export function summarizeProjectJson(json: string): ProjectLibraryEntryContent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    return Object.freeze({
      status: 'unreadable' as const,
      message: `Not a plan file: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
  const head = record(parsed);
  if (head === null) {
    return Object.freeze({
      status: 'unreadable' as const,
      message: 'Not a plan file: the content is not a JSON object.',
    });
  }
  const route = record(head.route);
  const loadout = record(route?.loadout);
  return Object.freeze({
    status: 'summarized' as const,
    summary: Object.freeze({
      schemaVersion: nullableNumber(head.schemaVersion),
      schemaRevision: nullableNumber(head.schemaRevision),
      projectId: nullableString(head.projectId),
      name: nullableString(head.name),
      routeKey: nullableString(route?.routeKey),
      weaponKey: nullableString(loadout?.weaponKey),
      aspectKey: nullableString(loadout?.aspectKey),
      biomeCount: Array.isArray(route?.biomes) ? route.biomes.length : null,
    }),
  });
}
