import type {
  RawSavesHost,
  RecentRunsHost,
  RecordHost,
  SaveFileDelivery,
  WatchedSave,
} from '@planner/persistence/recordHost';

/** A record host whose save folder the test drives and whose recent runs live in memory. */
export interface MemoryRecordHost extends RecordHost {
  readonly recentRuns: RecentRunsHost & { readonly files: Map<string, string> };
  /** Raw-save folders by name, each its files by name. */
  readonly rawSaves: RawSavesHost & {
    readonly folderFiles: Map<string, Map<string, Uint8Array>>;
    /** How often the folders were shown. */
    readonly reveals: () => number;
  };
  /** Files a re-read returns, by name; a read of any other name fails. */
  readonly folder: Map<string, Uint8Array>;
  readonly watched: () => string | null;
  /** Delivers a save to the current watch, as the host's poller would; no mods by default. */
  deliver(delivery: SaveFileDelivery & { readonly modsRunning?: boolean }): void;
  startFailure: string | null;
  /** What the folder picker returns. */
  chosenFolder: string | null;
}

export function createMemoryRecordHost(
  discovered = '/saves/Hades II',
  home: string | null = null,
): MemoryRecordHost {
  const files = new Map<string, string>();
  const folder = new Map<string, Uint8Array>();
  const raw = new Map<string, Map<string, Uint8Array>>();
  let reveals = 0;
  let watch: { folder: string; onSave: (delivery: WatchedSave) => void } | null = null;
  const host: MemoryRecordHost = {
    folder,
    startFailure: null,
    chosenFolder: null,
    watched: () => watch?.folder ?? null,
    deliver: (delivery) => watch?.onSave({ modsRunning: false, ...delivery }),
    discoverFolder: () => Promise.resolve(discovered),
    start(chosen, onSave) {
      if (host.startFailure !== null) return Promise.reject(new Error(host.startFailure));
      watch = { folder: chosen ?? discovered, onSave };
      return Promise.resolve(watch.folder);
    },
    stop() {
      watch = null;
      return Promise.resolve();
    },
    chooseFolder: () => Promise.resolve(host.chosenFolder),
    homeFolder: () => Promise.resolve(home),
    readSave(fileName) {
      const bytes = folder.get(fileName);
      return bytes === undefined
        ? Promise.reject(new Error(`${fileName} is missing`))
        : Promise.resolve(bytes);
    },
    recentRuns: {
      files,
      list: () => Promise.resolve([...files.keys()].sort()),
      read: (id) => {
        const json = files.get(id);
        return json === undefined
          ? Promise.reject(new Error(`${id} is missing`))
          : Promise.resolve(json);
      },
      write: (id, json) => Promise.resolve(void files.set(id, json)),
      delete: (id) => Promise.resolve(void files.delete(id)),
    },
    rawSaves: {
      folderFiles: raw,
      folders: () => Promise.resolve([...raw.keys()].sort()),
      list: (name) => Promise.resolve([...(raw.get(name)?.keys() ?? [])].sort()),
      read: (name, file) => {
        const bytes = raw.get(name)?.get(file);
        return bytes === undefined
          ? Promise.reject(new Error(`${name}/${file} is missing`))
          : Promise.resolve(bytes);
      },
      write: (name, file, bytes) => {
        const files = raw.get(name) ?? new Map<string, Uint8Array>();
        raw.set(name, files.set(file, bytes));
        return Promise.resolve();
      },
      move: (from, to) => {
        const files = raw.get(from);
        raw.delete(to);
        if (files !== undefined) {
          raw.delete(from);
          raw.set(to, files);
        }
        return Promise.resolve();
      },
      delete: (name) => Promise.resolve(void raw.delete(name)),
      size: () =>
        Promise.resolve(
          [...raw.values()].reduce(
            (total, files) => [...files.values()].reduce((sum, bytes) => sum + bytes.length, total),
            0,
          ),
        ),
      reveals: () => reveals,
      reveal: () => Promise.resolve(void (reveals += 1)),
    },
  };
  return host;
}
