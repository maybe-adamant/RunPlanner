import { Channel, invoke as tauriInvoke } from '@tauri-apps/api/core';
import { homeDir } from '@tauri-apps/api/path';
import { open } from '@tauri-apps/plugin-dialog';

/** One changed profile save, read when its change was seen. */
export interface SaveFileDelivery {
  readonly fileName: string;
  readonly bytes: Uint8Array;
}

/** A watched save, with whether a modded game was seen running as it arrived. */
export interface WatchedSave extends SaveFileDelivery {
  readonly modsRunning: boolean;
}

/** The recent-runs documents, by id; their meaning and limit are the planner's. */
export interface RecentRunsHost {
  list(): Promise<readonly string[]>;
  read(id: string): Promise<string>;
  write(id: string, json: string): Promise<void>;
  delete(id: string): Promise<void>;
}

/**
 * Raw save bytes in named folders beside the recent-runs documents; a byte store with no
 * meaning of its own.
 */
export interface RawSavesHost {
  folders(): Promise<readonly string[]>;
  /** The folder's file names, sorted; a missing folder holds none. */
  list(folder: string): Promise<readonly string[]>;
  read(folder: string, name: string): Promise<Uint8Array>;
  write(folder: string, name: string, bytes: Uint8Array): Promise<void>;
  /** Renames `from` over `to`, replacing it; a missing `from` only clears `to`. */
  move(from: string, to: string): Promise<void>;
  /** Removes a folder with its files; one already gone counts as removed. */
  delete(folder: string): Promise<void>;
  /** The bytes of every save in every folder. */
  size(): Promise<number>;
  /** Shows the folders in the system file manager. */
  reveal(): Promise<void>;
}

/** The desktop host's Hades II save watch; the web build has none. */
export interface RecordHost {
  /** The save folder found on this computer, if any. */
  discoverFolder(): Promise<string | null>;
  /**
   * Watches `folder`, or the discovered folder when null, and delivers each changed
   * save in write order, starting with the saves already there; a delivery that
   * cannot be read goes to `onProblem`. Resolves with the folder.
   */
  start(
    folder: string | null,
    onSave: (delivery: WatchedSave) => void,
    onProblem: (problem: string) => void,
  ): Promise<string>;
  stop(): Promise<void>;
  /** Reads a save of the watched folder again. */
  readSave(fileName: string): Promise<Uint8Array>;
  /** Asks for a save folder, starting at `current`; null when the user cancels. */
  chooseFolder(current: string | null): Promise<string | null>;
  /** The user's home folder, or null when it cannot be read. */
  homeFolder(): Promise<string | null>;
  readonly recentRuns: RecentRunsHost;
  readonly rawSaves: RawSavesHost;
}

type Invoke = <T>(
  command: string,
  args?: Record<string, unknown> | Uint8Array,
  options?: { readonly headers: Record<string, string> },
) => Promise<T>;

const utf8 = new TextDecoder('utf-8');

/**
 * Reads the host's save frame: a flags byte (bit 0: mods running), a `u16` name length, the
 * UTF-8 name, then the file.
 */
export function readSaveFrame(frame: ArrayBuffer): WatchedSave {
  const bytes = new Uint8Array(frame);
  if (bytes.length < 3) throw new Error('save frame is too short');
  const nameLength = bytes[1]! | (bytes[2]! << 8);
  if (bytes.length < 3 + nameLength) throw new Error('save frame name is cut short');
  return {
    fileName: utf8.decode(bytes.subarray(3, 3 + nameLength)),
    bytes: bytes.subarray(3 + nameLength),
    modsRunning: (bytes[0]! & 1) === 1,
  };
}

type OpenFolderDialog = (current: string | null) => Promise<string | null>;

const openFolderDialog: OpenFolderDialog = async (current) => {
  const chosen = await open({
    directory: true,
    multiple: false,
    title: 'Hades II save folder',
    ...(current === null ? {} : { defaultPath: current }),
  });
  return typeof chosen === 'string' ? chosen : null;
};

export function createTauriRecordHost(
  invoke: Invoke = tauriInvoke,
  createChannel: (onMessage: (frame: ArrayBuffer) => void) => unknown = (onMessage) =>
    new Channel<ArrayBuffer>(onMessage),
  chooseFolder: OpenFolderDialog = openFolderDialog,
  readHome: () => Promise<string> = homeDir,
): RecordHost {
  let home: Promise<string | null> | null = null;
  return Object.freeze({
    discoverFolder: () => invoke<string | null>('record_save_folder_discover'),
    start: (
      folder: string | null,
      onSave: (delivery: WatchedSave) => void,
      onProblem: (problem: string) => void,
    ) =>
      invoke<string>('record_watch_start', {
        folder,
        onSave: createChannel((frame) => {
          let delivery: WatchedSave;
          try {
            delivery = readSaveFrame(frame);
          } catch (error) {
            onProblem(error instanceof Error ? error.message : String(error));
            return;
          }
          onSave(delivery);
        }),
      }),
    stop: () => invoke<void>('record_watch_stop'),
    readSave: async (fileName: string) =>
      new Uint8Array(await invoke<ArrayBuffer>('record_save_read', { fileName })),
    chooseFolder,
    homeFolder: () => (home ??= readHome().catch(() => null)),
    recentRuns: Object.freeze({
      list: () => invoke<readonly string[]>('recent_runs_list'),
      read: (id: string) => invoke<string>('recent_runs_read', { id }),
      write: (id: string, json: string) => invoke<void>('recent_runs_write', { id, json }),
      delete: (id: string) => invoke<void>('recent_runs_delete', { id }),
    }),
    rawSaves: Object.freeze({
      folders: () => invoke<readonly string[]>('raw_saves_folders'),
      list: (folder: string) => invoke<readonly string[]>('raw_saves_list', { folder }),
      read: async (folder: string, name: string) =>
        new Uint8Array(await invoke<ArrayBuffer>('raw_saves_read', { folder, name })),
      // The bytes travel as the raw request body; the folder and name as headers.
      write: (folder: string, name: string, bytes: Uint8Array) =>
        invoke<void>('raw_saves_write', bytes, {
          headers: { 'x-raw-folder': folder, 'x-raw-name': name },
        }),
      move: (from: string, to: string) => invoke<void>('raw_saves_move', { from, to }),
      delete: (folder: string) => invoke<void>('raw_saves_delete', { folder }),
      size: () => invoke<number>('raw_saves_size'),
      reveal: () => invoke<void>('raw_saves_reveal'),
    }),
  });
}

/** Recording's device-local settings, like the app scale. */
export interface RecordingSettings {
  /** Whether recording starts when the app opens. */
  readonly recordOnOpen: boolean;
  /** The chosen save folder; null watches the one found on this computer. */
  readonly folder: string | null;
  /** Whether each run started from now on keeps every save it was recorded from. */
  readonly keepRawSaves: boolean;
}

export interface RecordingPreference {
  read(): RecordingSettings;
  write(value: RecordingSettings): void;
}

const preferenceKey = 'run-planner.recording';

export const DEFAULT_RECORDING_SETTINGS: RecordingSettings = Object.freeze({
  recordOnOpen: true,
  folder: null,
  keepRawSaves: false,
});

export function createBrowserRecordingPreference(
  storage: () => Pick<Storage, 'getItem' | 'setItem'>,
): RecordingPreference {
  let memory: RecordingSettings = DEFAULT_RECORDING_SETTINGS;
  return {
    read() {
      try {
        const raw = storage().getItem(preferenceKey);
        if (raw === null) return memory;
        const value = JSON.parse(raw) as {
          recordOnOpen?: unknown;
          enabled?: unknown;
          folder?: unknown;
          keepRawSaves?: unknown;
        };
        return {
          // Settings saved before the choice existed resumed recording as it was left.
          recordOnOpen:
            typeof value.recordOnOpen === 'boolean' ? value.recordOnOpen : value.enabled === true,
          folder: typeof value.folder === 'string' && value.folder !== '' ? value.folder : null,
          keepRawSaves: value.keepRawSaves === true,
        };
      } catch {
        // Restricted or damaged storage keeps this session's choice.
        return memory;
      }
    },
    write(value) {
      memory = {
        recordOnOpen: value.recordOnOpen,
        folder: value.folder,
        keepRawSaves: value.keepRawSaves,
      };
      try {
        storage().setItem(preferenceKey, JSON.stringify(memory));
      } catch {
        // Recording still follows the choice for this session.
      }
    },
  };
}
