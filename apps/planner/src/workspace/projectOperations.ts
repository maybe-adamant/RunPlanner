import {
  applyProjectCommand,
  assessPublicDreamItinerary,
  createProjectAddress,
  createProjectHistory,
  encodeProjectDocument,
  PROJECT_DOCUMENT_SCHEMA_VERSION,
  PROJECT_NAME_MAX,
  reidentifyProjectHistory,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { type Catalog } from '@run-planner/engine/catalog-schema';
import {
  assembleExecutionProduct,
  compileExecutionPlan,
  encodeExecutionPlan,
  ExecutionCompilerError,
  type ExecutionPlan,
} from '@run-planner/engine/execution-plan';

import { createInitialProject } from '../composition/projectBootstrap';
import type { GamePlanPublisher, GamePlanSlotNumber } from '../persistence/gameModuleHost';
import { describePublicationBlocker } from '../projections/gamePanel';
import { projectGameSlotSummary } from '../projections/gameSlotSummary';
import type { LibraryCopyStamp } from '../persistence/projectLibrary';
import { encodeSlotSource } from '../persistence/slotSource';
import {
  previousFileOffered,
  recoveredPlanOfferChanged,
  viewChanged,
} from '../state/librarySessionSlice';
import {
  authoredProjectClosed,
  authoredProjectReplaced,
  authoredProjectReverted,
  type PreparedProjectWorkspace,
} from '../state/projectWorkspaceSlice';
import {
  gamePlanSent,
  gameSendFailed,
  gameSendStarted,
  gameSentSlotNotActivated,
} from '../state/gameSendSessionSlice';
import type { PlannerStore } from '../state/store';
import { projectFileSha256 } from './feedBuild';
import type { LibrarySaver } from './librarySave';
import { compileProjectFile } from './projectFileCompilation';
import {
  childFolder,
  mintRandomProjectId,
  normalizeFolderName,
  parentFolder,
  type DeletedFolder,
  type DeletedPlan,
  type FiledPlan,
  type LibraryItem,
  type LibraryListing,
  type ProjectLibraryOperations,
  type StartupImportOffer,
} from './projectLibrary';

export type ProjectOperation =
  | 'addCopy'
  | 'delete'
  | 'deleteFolder'
  | 'folder'
  | 'move'
  | 'undoDeleteFolder'
  | 'duplicate'
  | 'importPlan'
  | 'importPrevious'
  | 'importRecovered'
  | 'new'
  | 'openCopy'
  | 'openPlan'
  | 'publishGame'
  | 'replaceCopy'
  | 'reveal'
  | 'revert'
  | 'undoDelete'
  | 'undoReplace';

export type CurrentGamePlan =
  | { readonly kind: 'noProject' }
  /** A stored plan that could not be loaded, such as one made by a newer planner. */
  | { readonly kind: 'unreadable'; readonly message: string }
  | {
      readonly kind: 'notPublishable';
      /** The compiler's reason, or null when compiling failed for another reason. */
      readonly code: ExecutionCompilerError['code'] | null;
      readonly startPointReason?: ExecutionCompilerError['startPointReason'];
    }
  | {
      readonly kind: 'publishable';
      readonly projectId: string;
      readonly planFingerprint: string;
    };

const NO_PROJECT_PLAN: CurrentGamePlan = Object.freeze({ kind: 'noProject' });

export type ProjectOperationResult = {
  readonly operation: ProjectOperation;
  readonly status: 'cancelled' | 'failure' | 'success';
  readonly message: string;
};

/**
 * A Library send; `blocked` says why the plan was not sendable, and `activationProblem` why a
 * sent slot was not made active.
 */
export type LibrarySendResult = ProjectOperationResult & {
  readonly blocked: CurrentGamePlan | null;
  readonly activationProblem: string | null;
};

/** A deletion and what undoing it needs; `deleted` is null when nothing was deleted. */
export type DeletePlanResult = ProjectOperationResult & { readonly deleted: DeletedPlan | null };
export type DeleteFolderResult = ProjectOperationResult & {
  readonly deleted: DeletedFolder | null;
};

/** A library copy as it was before a replace, and the stamp it had; kept in memory for undo. */
export interface ReplacedPlan {
  readonly sourceKey: string;
  readonly key: string;
  readonly projectId: string;
  readonly json: string;
  readonly stamp: LibraryCopyStamp | null;
}

/** A replace and what undoing it needs; `replaced` is null when nothing was replaced. */
export type ReplacePlanResult = ProjectOperationResult & {
  readonly replaced: ReplacedPlan | null;
};

/** The names of the plans an import filed, and the files it could not, with their reasons. */
export type ImportPlansResult = ProjectOperationResult & {
  readonly imported: readonly string[];
  readonly failed: readonly { readonly fileName: string; readonly message: string }[];
};

export interface ProjectOperations {
  /** Whether the library is a folder that Open folder can show. */
  readonly libraryRevealable: boolean;
  /** Every library plan, oldest first, and every folder. */
  listLibrary(): Promise<LibraryListing>;
  /**
   * The execution-plan fingerprint of each ready plan holding one of `projectIds`, by key; null
   * for a plan that does not compile. The open plan is read as it is now.
   */
  inspectLibraryGamePlans(
    items: readonly LibraryItem[],
    projectIds: ReadonlySet<string>,
  ): Promise<ReadonlyMap<string, string | null>>;
  /** The open plan's library key, or null. */
  openKey(): string | null;
  revealLibrary(): Promise<ProjectOperationResult>;
  /** Creates a library plan for the route and opens it. */
  createNew(
    routeKey: string,
    itineraryBiomeKeys?: readonly string[],
    folder?: string,
  ): Promise<ProjectOperationResult>;
  /**
   * Imports the files the user picks into a library folder and opens the first copy; used where
   * no library is shown.
   */
  importPlan(folder?: string): Promise<ProjectOperationResult>;
  /** Imports the files the user picks into a library folder without opening any. */
  importPlans(folder: string): Promise<ImportPlansResult>;
  /** Opens a library plan; the plan already open is shown as it is. */
  openPlan(key: string): Promise<ProjectOperationResult>;
  /** Files a library plan as a new plan named as its copy, with its own identity. */
  duplicate(key: string): Promise<ProjectOperationResult>;
  /** Moves a plan to the recycle bin, closing it when open; its content is kept for undo. */
  deletePlan(key: string): Promise<DeletePlanResult>;
  undoDelete(deleted: DeletedPlan): Promise<ProjectOperationResult>;
  /** Moves a plan to another folder, the open plan included. */
  movePlan(key: string, folder: string): Promise<ProjectOperationResult>;
  createFolder(parent: string, name: string): Promise<ProjectOperationResult>;
  renameFolder(folder: string, name: string): Promise<ProjectOperationResult>;
  /** Moves a folder and everything in it to the recycle bin, closing the open plan inside it. */
  deleteFolder(folder: string): Promise<DeleteFolderResult>;
  undoDeleteFolder(deleted: DeletedFolder): Promise<ProjectOperationResult>;
  /** Returns the open plan to the document it was opened as, as one undoable step. */
  revertToOpened(): ProjectOperationResult;
  /**
   * Files a project document as a new plan with its own identity and opens it; a document from
   * before plans had names takes `title`.
   */
  openProjectCopy(json: string, title?: string): Promise<ProjectOperationResult>;
  /**
   * Files a plan from outside the library (a catalog entry or a recorded run) at the top of the
   * library as a copy with its own identity, named `source.title`, and remembers which source
   * it came from, stamped with the import it holds when `source.importStamp` names one; `open`
   * then opens the copy. A source whose copy is still in the library is not copied again.
   */
  addLibraryCopy(
    source: { readonly key: string; readonly title: string; readonly importStamp?: string },
    json: string,
    options?: { readonly open?: boolean },
  ): Promise<ProjectOperationResult>;
  /** The `projectId` of the copy each source was added as, by source key. */
  libraryCopies(): Promise<Readonly<Record<string, string>>>;
  /** What each recorded run's copy was taken from, by source key. */
  libraryCopyStamps(): Promise<Readonly<Record<string, LibraryCopyStamp>>>;
  /**
   * Whether a source's library copy may have changed since it was added or last replaced; a copy
   * without a stamp may have.
   */
  libraryCopyEdited(sourceKey: string): Promise<boolean>;
  /**
   * Files `json` in place of a source's library copy, keeping the copy's identity, name and
   * folder, and stamps it with `source.importStamp`; the open copy is closed first.
   */
  replaceLibraryCopy(
    source: { readonly key: string; readonly importStamp: string },
    json: string,
  ): Promise<ReplacePlanResult>;
  /** Puts a replaced copy back as it was, with its earlier stamp. */
  undoReplace(replaced: ReplacedPlan): Promise<ProjectOperationResult>;
  /** Imports the file open before the library, once offered, and opens it. */
  acceptPreviousFile(): Promise<ProjectOperationResult>;
  declinePreviousFile(): Promise<void>;
  /** Imports the project autosaved before the library, once offered, and opens it. */
  acceptRecoveredPlan(): Promise<ProjectOperationResult>;
  declineRecoveredPlan(): Promise<void>;
  /**
   * Offers the pre-library file and autosave once; the app starts on Home with no plan open.
   */
  restoreStartup(): Promise<void>;
  /** Whether the open plan has edits not yet written. */
  hasUnwrittenEdits(): boolean;
  /** Whether the current project compiles to an execution plan, and its fingerprint. */
  inspectCurrentGamePlan(): CurrentGamePlan;
  publishGame(slotNumber: GamePlanSlotNumber): Promise<ProjectOperationResult>;
  /**
   * Whether a library plan compiles to an execution plan: loaded, simulated and compiled as
   * stored; the open plan as it is now.
   */
  inspectLibraryGamePlan(key: string): Promise<CurrentGamePlan>;
  /** Sends a library plan to a slot, compiled as `inspectLibraryGamePlan` reads it. */
  publishLibraryPlan(key: string, slotNumber: GamePlanSlotNumber): Promise<LibrarySendResult>;
  /** Writes the open plan's pending edits, before the planner closes or updates. */
  flush(): Promise<{ readonly status: 'failure' | 'success'; readonly message: string }>;
}

interface CreateProjectOperationsOptions {
  readonly catalog: Catalog;
  /** Internal-stage run modifiers take part in publication only in a development build. */
  readonly devBuild?: boolean;
  /** The library and the writer of its open plan; absent where nothing is stored. */
  readonly library?: {
    readonly operations: ProjectLibraryOperations;
    readonly saver: LibrarySaver;
  };
  readonly prepareProjectWorkspace: (project: ProjectDocument) => PreparedProjectWorkspace;
  readonly gamePlanPublisher?: GamePlanPublisher;
  /** Mints the identity a copy takes; injectable for deterministic tests. */
  readonly mintProjectId?: () => string;
  readonly store: PlannerStore;
}

const operationLabels: Readonly<Record<ProjectOperation, string>> = Object.freeze({
  addCopy: 'Add to library',
  delete: 'Delete',
  deleteFolder: 'Delete folder',
  folder: 'Folder',
  move: 'Move',
  undoDeleteFolder: 'Undo delete',
  duplicate: 'Duplicate',
  importPlan: 'Open file',
  importPrevious: 'Import',
  importRecovered: 'Import',
  new: 'New plan',
  openCopy: 'Open project',
  openPlan: 'Open plan',
  publishGame: 'Send to game',
  replaceCopy: 'Replace in library',
  reveal: 'Open folder',
  revert: 'Revert to opened',
  undoDelete: 'Undo delete',
  undoReplace: 'Undo replace',
});
const COPY_SUFFIX = ' (copy)';

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown project operation failure';
}

function result(
  operation: ProjectOperation,
  status: ProjectOperationResult['status'],
  message: string,
): ProjectOperationResult {
  return Object.freeze({ operation, status, message });
}

function failure(operation: ProjectOperation, error: unknown): ProjectOperationResult {
  return result(
    operation,
    'failure',
    `${operationLabels[operation]} failed: ${errorDetail(error)}`,
  );
}

function notPublishable(error: unknown): CurrentGamePlan {
  return Object.freeze({
    kind: 'notPublishable',
    code: error instanceof ExecutionCompilerError ? error.code : null,
    ...(error instanceof ExecutionCompilerError && error.startPointReason !== undefined
      ? { startPointReason: error.startPointReason }
      : {}),
  });
}

/** "X (copy)", shortened so it stays a valid plan name. */
function copyName(name: string): string {
  const room = PROJECT_NAME_MAX - Array.from(COPY_SUFFIX).length;
  return `${Array.from(name).slice(0, room).join('').trimEnd()}${COPY_SUFFIX}`;
}

export function createProjectOperations(
  options: CreateProjectOperationsOptions,
): ProjectOperations {
  const currentPlans = new WeakMap<object, CurrentGamePlan>();
  const internalRunModifiers = options.devBuild ?? false;
  const mintProjectId = options.mintProjectId ?? mintRandomProjectId;
  let previousFile: StartupImportOffer | null = null;
  let recoveredPlan: StartupImportOffer | null = null;
  // Library changes run one at a time, so a scan never re-identifies or refiles a plan that
  // another operation is moving, copying or restoring.
  let libraryTail: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(task: () => Promise<T>): Promise<T> => {
    const run = libraryTail.then(task, task);
    libraryTail = run.catch(() => undefined);
    return run;
  };
  /** Fingerprints of stored plans, by key and the modified time they were read at. */
  const storedFingerprints = new Map<
    string,
    { readonly modifiedMs: number; readonly fingerprint: string | null }
  >();
  const library = () => {
    if (options.library === undefined) {
      throw new Error('The plan library is unavailable in this environment');
    }
    return options.library.operations;
  };
  const saver = () => {
    if (options.library === undefined) {
      throw new Error('The plan library is unavailable in this environment');
    }
    return options.library.saver;
  };
  /** Closes the open plan when it is `key`, writing its pending edits first. */
  const closeIfOpen = async (key: string) => {
    if (saver().openKey() !== key) return;
    await saver().flush();
    saver().close();
    options.store.dispatch(authoredProjectClosed());
  };
  /** A source's library copy, as listed now; undefined when it has none or it is gone. */
  const mappedCopy = async (sourceKey: string) => {
    const copies = await library().libraryCopies();
    if (!Object.hasOwn(copies, sourceKey)) return undefined;
    const item = (await library().scan()).items.find(
      (candidate) => candidate.kind === 'ready' && candidate.projectId === copies[sourceKey],
    );
    return item?.kind === 'ready' ? item : undefined;
  };
  const sourceCopy = async (sourceKey: string) => {
    const item = await mappedCopy(sourceKey);
    if (item === undefined) throw new Error('The library plan is no longer there.');
    return item;
  };
  const sourceStamp = async (sourceKey: string): Promise<LibraryCopyStamp | null> => {
    const stamps = await library().libraryCopyStamps();
    return Object.hasOwn(stamps, sourceKey) ? stamps[sourceKey]! : null;
  };
  /** The stamp of a plan as it is stored now, holding the import `importStamp` names. */
  const filedStamp = async (key: string, importStamp: string): Promise<LibraryCopyStamp> => ({
    importStamp,
    planSha256: await projectFileSha256(await library().readJson(key)),
  });
  /** Opens a filed plan, after writing the open one's pending edits. */
  const openFiled = async (
    operation: ProjectOperation,
    plan: FiledPlan,
    message: string,
  ): Promise<ProjectOperationResult> => {
    const prepared = options.prepareProjectWorkspace(plan.project);
    await saver().open(
      plan.key,
      () => options.store.dispatch(authoredProjectReplaced(prepared.project)),
      { preserveOriginal: plan.olderOnDisk },
    );
    return result(
      operation,
      'success',
      plan.migrationProvenance.length === 0
        ? message
        : migratedPlanMessage(plan.project, plan.migrationProvenance),
    );
  };
  /** Opens a stored plan, or shows it when it is the open one. */
  const openStored = async (
    operation: ProjectOperation,
    key: string,
  ): Promise<ProjectOperationResult> => {
    // A plan whose latest edit could not be shown reopens as its item last saved it.
    if (options.library !== undefined && saver().openKey() === key && !saver().refusedPresent()) {
      options.store.dispatch(viewChanged({ kind: 'editor' }));
      return result(operation, 'success', 'Opened the plan.');
    }
    return await openFiled(operation, await library().read(key), 'Opened the plan.');
  };
  /** Writes a compiled plan to a slot, with its document so the slot can be rebuilt. */
  const publishCompiled = async (
    slotNumber: GamePlanSlotNumber,
    plan: ExecutionPlan,
    project: ProjectDocument,
  ): Promise<{
    readonly outcome: ProjectOperationResult;
    readonly activationProblem: string | null;
  }> => {
    if (options.gamePlanPublisher === undefined) {
      throw new Error('Publish to Game is unavailable in this environment');
    }
    // The document and the options it compiled with, so the slot can be rebuilt.
    const source = encodeSlotSource({
      internalRunModifiers,
      projectJson: encodeProjectDocument(project),
    });
    const publication = await options.gamePlanPublisher.publish(
      slotNumber,
      encodeExecutionPlan(plan),
      source,
      projectGameSlotSummary(plan, options.catalog, new Date()),
    );
    if (publication.status !== 'published') {
      return {
        outcome: result(
          'publishGame',
          'failure',
          publication.blockers.length > 0
            ? publication.blockers.map(describePublicationBlocker).join(' ')
            : publication.message,
        ),
        activationProblem: null,
      };
    }
    return {
      outcome: result('publishGame', 'success', `Published to game, Slot ${slotNumber}.`),
      activationProblem: publication.activationProblem,
    };
  };
  const sendToGame = async (slotNumber: GamePlanSlotNumber): Promise<ProjectOperationResult> => {
    try {
      const workspace = options.store.getState().projectWorkspace;
      if (workspace.kind !== 'openProject') throw new Error('No project is open');
      const project = workspace.history.present;
      const plan = compileExecutionPlan({
        product: assembleExecutionProduct({
          assembly: workspace.assembly,
          catalog: options.catalog,
          internalRunModifiers,
        }),
        displayName: project.name,
      });
      const { outcome, activationProblem } = await publishCompiled(slotNumber, plan, project);
      if (outcome.status !== 'success') return outcome;
      options.store.dispatch(gamePlanSent({ slot: slotNumber }));
      if (activationProblem !== null) {
        options.store.dispatch(
          gameSentSlotNotActivated({
            slot: slotNumber,
            message: activationProblem,
            atMs: Date.now(),
          }),
        );
      }
      return outcome;
    } catch (error) {
      return failure('publishGame', error);
    }
  };
  type StoredCompilation =
    | { readonly kind: 'compiled'; readonly plan: ExecutionPlan; readonly project: ProjectDocument }
    | { readonly kind: 'blocked'; readonly blocked: CurrentGamePlan };
  /** The last stored plan compiled, kept while its file is unchanged so a send reuses it. */
  let lastStored: {
    readonly key: string;
    readonly json: string;
    readonly compilation: StoredCompilation;
  } | null = null;
  /** A stored plan compiled as sent, or why it cannot be. */
  const compileStored = async (key: string): Promise<StoredCompilation> => {
    let json: string;
    try {
      json = await library().readJson(key);
    } catch (error) {
      return { kind: 'blocked', blocked: { kind: 'unreadable', message: errorDetail(error) } };
    }
    if (lastStored !== null && lastStored.key === key && lastStored.json === json) {
      return lastStored.compilation;
    }
    let compilation: StoredCompilation;
    try {
      const compiled = compileProjectFile(options.catalog, json, { internalRunModifiers });
      compilation = { kind: 'compiled', plan: compiled.plan, project: compiled.project };
    } catch (error) {
      compilation = {
        kind: 'blocked',
        blocked:
          error instanceof ExecutionCompilerError
            ? notPublishable(error)
            : { kind: 'unreadable', message: errorDetail(error) },
      };
    }
    lastStored = { key, json, compilation };
    return compilation;
  };

  const publishGame = async (slotNumber: GamePlanSlotNumber): Promise<ProjectOperationResult> => {
    options.store.dispatch(gameSendStarted());
    const outcome = await sendToGame(slotNumber);
    if (outcome.status === 'failure') {
      options.store.dispatch(gameSendFailed({ message: outcome.message, atMs: Date.now() }));
    }
    return outcome;
  };
  const isOpenKey = (key: string) => options.library !== undefined && key === saver().openKey();

  const inspectCurrentGamePlan = (): CurrentGamePlan => {
    const workspace = options.store.getState().projectWorkspace;
    if (workspace.kind !== 'openProject') return NO_PROJECT_PLAN;
    const cached = currentPlans.get(workspace.assembly);
    if (cached !== undefined) return cached;
    let current: CurrentGamePlan;
    try {
      const plan = compileExecutionPlan({
        product: assembleExecutionProduct({
          assembly: workspace.assembly,
          catalog: options.catalog,
          internalRunModifiers,
        }),
      });
      current = Object.freeze({
        kind: 'publishable',
        projectId: plan.projectId,
        planFingerprint: plan.planFingerprint,
      });
    } catch (error) {
      current = notPublishable(error);
    }
    currentPlans.set(workspace.assembly, current);
    return current;
  };

  return Object.freeze({
    libraryRevealable: options.library?.operations.revealable ?? false,
    async listLibrary(): Promise<LibraryListing> {
      if (options.library === undefined) return { folders: [], items: [] };
      return exclusive(() => {
        const openKey = saver().openKey();
        return library().list(openKey === null ? {} : { openKey });
      });
    },
    async inspectLibraryGamePlans(
      items: readonly LibraryItem[],
      projectIds: ReadonlySet<string>,
    ): Promise<ReadonlyMap<string, string | null>> {
      const fingerprints = new Map<string, string | null>();
      const openKey = options.library === undefined ? null : saver().openKey();
      for (const item of items) {
        if (item.kind !== 'ready' || !projectIds.has(item.projectId)) continue;
        if (item.key === openKey) {
          const current = inspectCurrentGamePlan();
          fingerprints.set(
            item.key,
            current.kind === 'publishable' ? current.planFingerprint : null,
          );
          continue;
        }
        const cached = storedFingerprints.get(item.key);
        if (cached !== undefined && cached.modifiedMs === item.modifiedMs) {
          fingerprints.set(item.key, cached.fingerprint);
          continue;
        }
        // Each compile simulates the plan, so the page keeps responding between them.
        await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
        let fingerprint: string | null;
        try {
          const json = await options.library!.operations.readJson(item.key);
          fingerprint = compileProjectFile(options.catalog, json, {
            internalRunModifiers,
          }).plan.planFingerprint;
        } catch {
          fingerprint = null;
        }
        storedFingerprints.set(item.key, { modifiedMs: item.modifiedMs, fingerprint });
        fingerprints.set(item.key, fingerprint);
      }
      return fingerprints;
    },
    openKey: () => (options.library === undefined ? null : saver().openKey()),
    async revealLibrary(): Promise<ProjectOperationResult> {
      try {
        await library().reveal();
        return result('reveal', 'success', 'Opened the library folder.');
      } catch (error) {
        return failure('reveal', error);
      }
    },
    async createNew(
      routeKey: string,
      itineraryBiomeKeys?: readonly string[],
      folder = '',
    ): Promise<ProjectOperationResult> {
      try {
        const route = options.catalog.routes.byKey[routeKey];
        if (
          route === undefined ||
          (route.key !== 'Underworld' &&
            route.key !== 'Surface' &&
            route.key !== 'Dream' &&
            route.key !== 'FreshFile')
        )
          throw new Error(`Route ${routeKey} is not available for new projects`);
        if (route.key === 'Dream') {
          const assessment = assessPublicDreamItinerary(options.catalog, itineraryBiomeKeys ?? []);
          if (!assessment.legal) {
            throw new Error('Dream Dive requires four biomes in a valid route order');
          }
        } else if (itineraryBiomeKeys !== undefined) {
          throw new Error(`${route.label} uses a fixed route order`);
        }
        const project = createInitialProject(options.catalog, {
          projectId: mintProjectId(),
          routeKey,
          ...(itineraryBiomeKeys === undefined ? {} : { itineraryBiomeKeys }),
        });
        options.prepareProjectWorkspace(project);
        const plan = await exclusive(() => library().create(project, folder));
        return await openFiled('new', plan, 'Created a new plan.');
      } catch (error) {
        return failure('new', error);
      }
    },
    async importPlan(folder = ''): Promise<ProjectOperationResult> {
      try {
        const { filed, failed } = await exclusive(() => library().importChosenFiles(folder));
        const [plan] = filed;
        if (plan !== undefined) {
          return await openFiled(
            'importPlan',
            plan,
            'Added the file to the library and opened it.',
          );
        }
        const [problem] = failed;
        if (problem !== undefined) return failure('importPlan', new Error(problem.message));
        return result('importPlan', 'cancelled', 'Open file cancelled.');
      } catch (error) {
        return failure('importPlan', error);
      }
    },
    async importPlans(folder: string): Promise<ImportPlansResult> {
      try {
        const { filed, failed } = await exclusive(() => library().importChosenFiles(folder));
        const imported = filed.map((plan) => plan.project.name);
        const status = imported.length === 0 && failed.length === 0 ? 'cancelled' : 'success';
        return Object.freeze({
          ...result(
            'importPlan',
            status,
            status === 'cancelled' ? 'Import cancelled.' : 'Imported the files into the library.',
          ),
          imported: Object.freeze(imported),
          failed,
        });
      } catch (error) {
        return Object.freeze({ ...failure('importPlan', error), imported: [], failed: [] });
      }
    },
    async openPlan(key: string): Promise<ProjectOperationResult> {
      try {
        return await openStored('openPlan', key);
      } catch (error) {
        return failure('openPlan', error);
      }
    },
    async duplicate(key: string): Promise<ProjectOperationResult> {
      try {
        if (saver().openKey() === key) await saver().flush();
        const copy = await exclusive(async () => {
          const { project } = await library().read(key);
          const folder =
            (await library().scan()).items.find((item) => item.key === key)?.folder ?? '';
          const renamed = applyProjectCommand(project, options.catalog, {
            kind: 'RenameProject',
            project: createProjectAddress(),
            name: copyName(project.name),
          });
          const minted = reidentifyProjectHistory(
            createProjectHistory(renamed),
            mintProjectId(),
          ).present;
          await library().create(minted, folder);
          return minted;
        });
        return result('duplicate', 'success', `Added ${copy.name}.`);
      } catch (error) {
        return failure('duplicate', error);
      }
    },
    async deletePlan(key: string): Promise<DeletePlanResult> {
      try {
        await closeIfOpen(key);
        const deleted = await exclusive(() => library().deletePlan(key));
        return Object.freeze({ ...result('delete', 'success', 'Deleted the plan.'), deleted });
      } catch (error) {
        return Object.freeze({ ...failure('delete', error), deleted: null });
      }
    },
    async movePlan(key: string, folder: string): Promise<ProjectOperationResult> {
      try {
        // Writes wait while the file moves, so a pending edit cannot recreate the old key.
        await exclusive(async () => {
          if (saver().openKey() !== key) {
            await library().movePlan(key, folder);
            return;
          }
          await saver().hold(async () => {
            // The pending write may have refiled the plan under its new name.
            const from = saver().openKey() ?? key;
            saver().moved(from, await library().movePlan(from, folder));
          });
        });
        return result('move', 'success', 'Moved the plan.');
      } catch (error) {
        return failure('move', error);
      }
    },
    async createFolder(parent: string, name: string): Promise<ProjectOperationResult> {
      try {
        const normalized = normalizeFolderName(name);
        if (normalized === null) throw new Error(`“${name}” can’t name a folder.`);
        const path = childFolder(parent, normalized);
        await exclusive(async () => {
          if ((await library().scan()).folders.includes(path)) {
            throw new Error(`A folder named “${normalized}” is already here.`);
          }
          await library().createFolder(path);
        });
        return result('folder', 'success', `Added the folder ${normalized}.`);
      } catch (error) {
        return failure('folder', error);
      }
    },
    async renameFolder(folder: string, name: string): Promise<ProjectOperationResult> {
      try {
        const normalized = normalizeFolderName(name);
        if (normalized === null) throw new Error(`“${name}” can’t name a folder.`);
        const target = childFolder(parentFolder(folder), normalized);
        if (target === folder) return result('folder', 'cancelled', 'The name is unchanged.');
        await exclusive(() =>
          saver().hold(async () => {
            await library().moveFolder(folder, target);
            // A key inside the folder moves with it; a key that does not name its folder stays.
            const openKey = saver().openKey();
            if (openKey?.startsWith(`${folder}/`) === true) {
              saver().moved(openKey, `${target}${openKey.slice(folder.length)}`);
            }
          }),
        );
        return result('folder', 'success', `Renamed the folder to ${normalized}.`);
      } catch (error) {
        return failure('folder', error);
      }
    },
    async deleteFolder(folder: string): Promise<DeleteFolderResult> {
      try {
        const inside = (path: string) => path === folder || path.startsWith(`${folder}/`);
        const deleted = await exclusive(async () => {
          const openKey = saver().openKey();
          const openFolder =
            openKey === null
              ? null
              : ((await library().scan()).items.find((item) => item.key === openKey)?.folder ??
                null);
          if (openFolder !== null && inside(openFolder)) {
            await saver().flush();
            saver().close();
            options.store.dispatch(authoredProjectClosed());
          }
          return library().deleteFolder(folder);
        });
        const unkept = deleted.unkept.length;
        return Object.freeze({
          ...result(
            'deleteFolder',
            'success',
            unkept === 0
              ? 'Deleted the folder.'
              : `Deleted the folder; ${unkept === 1 ? '1 file' : `${unkept} files`} could not be read, so only the recycle bin keeps ${unkept === 1 ? 'it' : 'them'}.`,
          ),
          deleted,
        });
      } catch (error) {
        return Object.freeze({ ...failure('deleteFolder', error), deleted: null });
      }
    },
    async undoDeleteFolder(deleted: DeletedFolder): Promise<ProjectOperationResult> {
      try {
        await exclusive(() => library().undoDeleteFolder(deleted));
        return result('undoDeleteFolder', 'success', 'Restored the folder.');
      } catch (error) {
        return failure('undoDeleteFolder', error);
      }
    },
    async undoDelete(deleted: DeletedPlan): Promise<ProjectOperationResult> {
      try {
        const item = await exclusive(() => library().undoDelete(deleted));
        return result(
          'undoDelete',
          'success',
          item.kind === 'unreadable' ? 'Restored the file.' : `Restored ${item.name}.`,
        );
      } catch (error) {
        return failure('undoDelete', error);
      }
    },
    revertToOpened(): ProjectOperationResult {
      try {
        const opened = options.store.getState().librarySession.opened;
        if (opened === null) throw new Error('No plan is open');
        options.store.dispatch(authoredProjectReverted(opened));
        return result('revert', 'success', 'Reverted to the plan as it was opened.');
      } catch (error) {
        return failure('revert', error);
      }
    },
    async openProjectCopy(json: string, title?: string): Promise<ProjectOperationResult> {
      try {
        // A copy never shares the original's identity, so its sends are its own.
        const plan = await exclusive(() =>
          library().importFile(
            { fileName: 'project.runplanner.json', json },
            { newIdentity: true, ...(title === undefined ? {} : { legacyName: title }) },
          ),
        );
        return await openFiled('openCopy', plan, 'Added the project to the library and opened it.');
      } catch (error) {
        return failure('openCopy', error);
      }
    },
    async addLibraryCopy(
      source: { readonly key: string; readonly title: string; readonly importStamp?: string },
      json: string,
      copyOptions: { readonly open?: boolean } = {},
    ): Promise<ProjectOperationResult> {
      try {
        const added = await exclusive(async () => {
          // A source already copied is not copied again: a repeated Open opens the same copy.
          const existing = await mappedCopy(source.key);
          if (existing !== undefined) return { existing } as const;
          const filed = await library().importFile(
            { fileName: `${source.key.replace(/[^\w-]/g, '-')}.runplanner.json`, json },
            { newIdentity: true, name: source.title },
          );
          // The copy is filed: what it was taken from is remembered as far as it can be.
          let unrecorded: unknown = null;
          let stamp: LibraryCopyStamp | undefined;
          if (source.importStamp !== undefined) {
            try {
              stamp = await filedStamp(filed.key, source.importStamp);
            } catch (error) {
              unrecorded = error;
            }
          }
          try {
            await library().recordLibraryCopy(source.key, filed.project.projectId, stamp);
          } catch (error) {
            unrecorded = error;
          }
          return { plan: filed, problem: unrecorded } as const;
        });
        if ('existing' in added) {
          return copyOptions.open === true
            ? await openStored('addCopy', added.existing.key)
            : result('addCopy', 'success', `“${added.existing.name}” is already in the library.`);
        }
        const { plan, problem } = added;
        const message = `Added “${plan.project.name}” to the library.`;
        const opened =
          copyOptions.open === true
            ? await openFiled('addCopy', plan, message)
            : result('addCopy', 'success', message);
        return problem === null
          ? opened
          : result(
              'addCopy',
              'failure',
              `Added “${plan.project.name}” to the library, but couldn’t remember where it came from: ${errorDetail(problem)}`,
            );
      } catch (error) {
        return failure('addCopy', error);
      }
    },
    libraryCopies: async () => (options.library === undefined ? {} : library().libraryCopies()),
    libraryCopyStamps: async () =>
      options.library === undefined ? {} : library().libraryCopyStamps(),
    async libraryCopyEdited(sourceKey: string): Promise<boolean> {
      const item = await sourceCopy(sourceKey);
      const stamp = await sourceStamp(sourceKey);
      if (stamp === null) return true;
      if (saver().openKey() === item.key && saver().hasUnwrittenEdits()) return true;
      // Only the content tells: a quick edit can keep the modified time, and a plan rewritten
      // unchanged, as an undone replace is, still counts as unedited.
      return (await projectFileSha256(await library().readJson(item.key))) !== stamp.planSha256;
    },
    async replaceLibraryCopy(
      source: { readonly key: string; readonly importStamp: string },
      json: string,
    ): Promise<ReplacePlanResult> {
      try {
        const { name, replaced, problem } = await exclusive(async () => {
          const item = await sourceCopy(source.key);
          await closeIfOpen(item.key);
          const earlier = await library().readJson(item.key);
          const stamp = await sourceStamp(source.key);
          const filed = await library().replace(
            item.key,
            { fileName: `${source.key.replace(/[^\w-]/g, '-')}.runplanner.json`, json },
            { projectId: item.projectId, name: item.name },
          );
          // The plan is overwritten: its undo is kept whatever happens to the stamp.
          const replacedPlan: ReplacedPlan = Object.freeze({
            sourceKey: source.key,
            key: filed.key,
            projectId: item.projectId,
            json: earlier,
            stamp,
          });
          try {
            await library().recordCopyStamp(
              source.key,
              await filedStamp(filed.key, source.importStamp),
            );
          } catch (error) {
            return { name: item.name, replaced: replacedPlan, problem: error };
          }
          return { name: item.name, replaced: replacedPlan, problem: null };
        });
        return Object.freeze({
          ...(problem === null
            ? result('replaceCopy', 'success', `Replaced “${name}” in the library.`)
            : result(
                'replaceCopy',
                'failure',
                `Replaced “${name}” in the library, but couldn’t remember which import it holds: ${errorDetail(problem)}`,
              )),
          replaced,
        });
      } catch (error) {
        return Object.freeze({ ...failure('replaceCopy', error), replaced: null });
      }
    },
    async undoReplace(replaced: ReplacedPlan): Promise<ProjectOperationResult> {
      try {
        await exclusive(async () => {
          // A copy deleted, moved or no longer its source's is not written back at its old key.
          const item = await mappedCopy(replaced.sourceKey);
          if (item?.key !== replaced.key || item.projectId !== replaced.projectId)
            throw new Error('The library plan is no longer there.');
          await closeIfOpen(replaced.key);
          await library().restoreJson(replaced.key, replaced.json);
          await library().recordCopyStamp(replaced.sourceKey, replaced.stamp);
        });
        return result('undoReplace', 'success', 'Restored the library plan.');
      } catch (error) {
        return failure('undoReplace', error);
      }
    },
    async acceptPreviousFile(): Promise<ProjectOperationResult> {
      try {
        const offer = previousFile;
        if (offer === null) throw new Error('No earlier file is waiting to be imported');
        const plan = await exclusive(() =>
          library().importFile(offer, { legacyName: offer.legacyName }),
        );
        previousFile = null;
        options.store.dispatch(previousFileOffered(null));
        await library().settlePreviousFileOffer();
        return await openFiled('importPrevious', plan, `Imported ${plan.project.name}.`);
      } catch (error) {
        return failure('importPrevious', error);
      }
    },
    async declinePreviousFile(): Promise<void> {
      previousFile = null;
      options.store.dispatch(previousFileOffered(null));
      await library().settlePreviousFileOffer();
    },
    async acceptRecoveredPlan(): Promise<ProjectOperationResult> {
      try {
        const offer = recoveredPlan;
        if (offer === null) throw new Error('No recovered plan is waiting to be imported');
        const plan = await exclusive(() =>
          library().importFile(offer, { legacyName: offer.legacyName }),
        );
        recoveredPlan = null;
        options.store.dispatch(recoveredPlanOfferChanged(false));
        await library().settleRecoveredPlanOffer();
        return await openFiled('importRecovered', plan, `Imported ${plan.project.name}.`);
      } catch (error) {
        return failure('importRecovered', error);
      }
    },
    async declineRecoveredPlan(): Promise<void> {
      recoveredPlan = null;
      options.store.dispatch(recoveredPlanOfferChanged(false));
      await library().settleRecoveredPlanOffer();
    },
    async restoreStartup(): Promise<void> {
      if (options.library === undefined) return;
      try {
        previousFile = await library().previousFileOffer();
        if (previousFile !== null) {
          options.store.dispatch(previousFileOffered({ fileName: previousFile.fileName }));
        }
      } catch {
        // Without a readable earlier file there is nothing to offer.
        previousFile = null;
      }
      try {
        recoveredPlan = await library().recoveredPlanOffer();
        if (recoveredPlan !== null) options.store.dispatch(recoveredPlanOfferChanged(true));
      } catch {
        recoveredPlan = null;
      }
    },
    hasUnwrittenEdits: () =>
      options.library === undefined ? false : options.library.saver.hasUnwrittenEdits(),
    inspectCurrentGamePlan,
    publishGame,
    async inspectLibraryGamePlan(key: string): Promise<CurrentGamePlan> {
      if (isOpenKey(key)) return inspectCurrentGamePlan();
      const compiled = await compileStored(key);
      return compiled.kind === 'blocked'
        ? compiled.blocked
        : Object.freeze({
            kind: 'publishable',
            projectId: compiled.plan.projectId,
            planFingerprint: compiled.plan.planFingerprint,
          });
    },
    async publishLibraryPlan(
      key: string,
      slotNumber: GamePlanSlotNumber,
    ): Promise<LibrarySendResult> {
      const blockedResult = (blocked: CurrentGamePlan): LibrarySendResult =>
        Object.freeze({
          ...result('publishGame', 'cancelled', 'This plan can’t be sent.'),
          blocked,
          activationProblem: null,
        });
      try {
        if (isOpenKey(key)) {
          const current = inspectCurrentGamePlan();
          if (current.kind !== 'publishable') return blockedResult(current);
          const outcome = await publishGame(slotNumber);
          const activation = options.store.getState().gameSendSession.lastActivationFailure;
          return Object.freeze({
            ...outcome,
            blocked: null,
            activationProblem:
              outcome.status === 'success' && activation?.slot === slotNumber
                ? activation.message
                : null,
          });
        }
        const compiled = await compileStored(key);
        if (compiled.kind === 'blocked') return blockedResult(compiled.blocked);
        const { outcome, activationProblem } = await publishCompiled(
          slotNumber,
          compiled.plan,
          compiled.project,
        );
        return Object.freeze({ ...outcome, blocked: null, activationProblem });
      } catch (error) {
        return Object.freeze({
          ...failure('publishGame', error),
          blocked: null,
          activationProblem: null,
        });
      }
    },
    async flush() {
      if (options.library === undefined) {
        return Object.freeze({ status: 'success' as const, message: 'Nothing to save.' });
      }
      try {
        await options.library.saver.flush();
        if (options.library.saver.refusedPresent()) {
          return Object.freeze({
            status: 'failure' as const,
            message: options.store.getState().librarySession.writeError ?? 'Not saved.',
          });
        }
        return Object.freeze({ status: 'success' as const, message: 'Saved the plan.' });
      } catch (error) {
        return Object.freeze({
          status: 'failure' as const,
          message: `Could not save the plan: ${errorDetail(error)}`,
        });
      }
    },
  });
}

/** Names the repairs a migrated plan may need, by the migrations it went through. */
function migratedPlanMessage(
  project: ProjectDocument,
  provenance: readonly { readonly sourceSchemaVersion: number }[],
): string {
  // Only the 87 -> 88 step gave Hubs the legacy fountain-first placement.
  const crossedHubPlacement = provenance.some((migration) => migration.sourceSchemaVersion <= 87);
  const repairs = [
    ...(crossedHubPlacement &&
    project.route.biomes.some((biome) =>
      biome.topology?.decisions.some((decision) => decision.kind === 'hub'),
    )
      ? ['the Hub fountain use is placed before the first visit, so a Phial target may need repair']
      : []),
    ...(provenance.some((migration) => migration.sourceSchemaVersion === 86)
      ? ['retained encounter choices may need missing fields repaired']
      : []),
  ];
  const migrated = `Migrated the plan to schema ${PROJECT_DOCUMENT_SCHEMA_VERSION}`;
  return repairs.length === 0 ? `${migrated}.` : `${migrated}; ${repairs.join(', and ')}.`;
}
