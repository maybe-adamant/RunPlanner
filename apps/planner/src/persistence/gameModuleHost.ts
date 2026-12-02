import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

export type GameTargetKind = 'discovered' | 'manual';

export interface GameTarget {
  readonly path: string;
  readonly location: string;
  readonly label: string;
  readonly kind: GameTargetKind;
}

export interface DiscoveredGameProfile {
  readonly path: string;
  readonly location: string;
  readonly label: string;
  /** The Run Planner copy the profile already holds, from cheap folder checks. */
  readonly module: 'none' | 'plannerInstalled' | 'modListUnreadable' | 'thunderstore';
}

export interface GameTargetDiscovery {
  readonly supported: boolean;
  readonly profiles: readonly DiscoveredGameProfile[];
}

export type GameModuleState = 'absent' | 'plannerInstalled' | 'unrecognized';
export type GameModuleSource = 'bundled' | 'checkout';
export type R2modmanState = 'notApplicable' | 'unmanaged' | 'managed' | 'unreadable';
export type ModpackLibState =
  'missing' | 'unreadable' | 'older' | 'compatible' | 'incompatibleMajor';
export type GameModuleInstallAction = 'install' | 'update' | 'current';

export type GamePublicationBlockerCode =
  | 'noTarget'
  | 'targetUnavailable'
  | 'moduleMissing'
  | 'moduleMismatch'
  | 'modpackLibMissing'
  | 'modpackLibUnreadable'
  | 'modpackLibOlder'
  | 'modpackLibIncompatibleMajor';

export interface GamePublicationBlocker {
  readonly code: GamePublicationBlockerCode;
  readonly found: string | null;
  readonly required: string | null;
}

export interface GameTargetInspection {
  readonly module: {
    readonly state: GameModuleState;
    readonly version: string | null;
    readonly source: GameModuleSource | null;
    readonly matchesBundled: boolean;
    readonly modified: boolean;
  };
  readonly r2modman: {
    readonly state: R2modmanState;
    readonly moduleEnabled: boolean | null;
  };
  readonly modpackLib: {
    readonly state: ModpackLibState;
    readonly found: string | null;
    readonly required: string;
    /** ModpackLib's store page, the only page the host opens for it. */
    readonly pageUrl: string;
  };
  /** `Namespace-Name` of each package in the declared dependency closure that is not installed. */
  readonly missingDependencies: readonly string[];
  readonly coordinator: { readonly present: boolean; readonly managed: boolean };
  readonly install: {
    readonly action: GameModuleInstallAction;
    readonly consentRequired: boolean;
    /** The installed module's manifest version is older than this planner's module. */
    readonly updateAvailable: boolean;
  };
  readonly removable: boolean;
  /** A previous install left beside `plugins/` after a failed restore. */
  readonly strandedInstall: string | null;
  readonly planSlots: readonly GamePlanSlot[];
  /** The read-only community event slot, slot 0. */
  readonly eventSlot: GameEventSlot;
  /** `active-slot.json`; a missing or invalid file names no slot. */
  readonly activeSlot: GameActiveSlot;
  /**
   * `settings.json`, the player's game module options, or while it is missing the earlier
   * ModpackLib ticks the module seeds it from; a missing or invalid file holds none.
   */
  readonly settings: GameSettingsFile;
}

/** The game module options the player sets in the game or here. */
export type GameSettingOption =
  'showRoomGuide' | 'highlightPlannedChoices' | 'snapMode' | 'verbGuard';

export type GameSettings = { readonly [Option in GameSettingOption]: boolean };

export type GameSettingsFile =
  | { readonly state: 'present'; readonly settings: GameSettings }
  | { readonly state: 'missing' }
  | { readonly state: 'invalid' };

export interface GameSettingChange {
  readonly status: 'saved' | 'blocked' | 'nativeWrite';
  readonly message: string;
  readonly blockers: readonly GamePublicationBlocker[];
}

export type GameActiveSlot =
  | { readonly state: 'present'; readonly slot: GameActiveSlotNumber }
  | { readonly state: 'missing' }
  | { readonly state: 'invalid' };

/** One plan slot, identified only by fields the execution-plan wire already carries. */
export interface GamePlanSlot {
  readonly slot: GamePlanSlotNumber;
  /** `stale`: a readable plan made for another catalog or schema pair than the module admits. */
  readonly state: 'empty' | 'present' | 'stale' | 'unreadable';
  readonly modifiedAtMs: number | null;
  readonly routeKey: string | null;
  readonly biomeKeys: readonly string[];
  readonly planFingerprint: string | null;
  readonly projectId: string | null;
  /** The saved file's name at send time; absent in older plans. */
  readonly displayName: string | null;
  readonly weaponKey: string | null;
  readonly aspectKey: string | null;
  /** A planner-owned source sits beside the slot, so it can be rebuilt. */
  readonly hasSource: boolean;
}

/** The event the event slot's plan belongs to, as its slot overview entry names it. */
export interface GameEventSummary {
  readonly id: string;
  readonly title: string;
  /** UTC ISO 8601 end time. */
  readonly endsAt: string;
}

/** The event slot as found on disk, with its event while the overview still describes it. */
export interface GameEventSlot extends Omit<GamePlanSlot, 'slot'> {
  readonly slot: typeof GAME_EVENT_SLOT;
  readonly event: GameEventSummary | null;
}

/** Host-reported facts about the established game target. */
export interface GameModuleStatus {
  readonly bundledVersion: string;
  readonly developmentInstallAvailable: boolean;
  readonly target: GameTarget | null;
  readonly targetProblem: string | null;
  readonly inspection: GameTargetInspection | null;
  readonly publicationBlockers: readonly GamePublicationBlocker[];
}

export interface GameModuleInstallResult {
  readonly outcome: 'installed' | 'unchanged' | 'consentRequired';
  readonly status: GameModuleStatus;
}

export interface GameModuleRemoveResult {
  readonly outcome:
    'removed' | 'absent' | 'notPlannerInstalled' | 'managedByR2modman' | 'r2modmanUnreadable';
  readonly status: GameModuleStatus;
}

export interface GamePlanPublication {
  readonly status: 'published' | 'blocked' | 'nativeWrite';
  readonly message: string;
  readonly blockers: readonly GamePublicationBlocker[];
  /** Why a published plan's slot was not made active; the plan stays written. */
  readonly activationProblem: string | null;
}

/**
 * A sent plan's display summary, which the host records in the slot overview
 * `slots.runplanner.json` beside the slots, with the plan's catalog, schema pair and fingerprint.
 */
export interface GamePlanSlotSummary {
  /** Picker text, such as "Circe - Surface". */
  readonly label: string;
  readonly planName?: string;
  /** ISO 8601 send time. */
  readonly sentAt: string;
  /** Such as "Circe (Staff)". */
  readonly aspect: string;
  readonly route: string;
  readonly endBiome: string;
  readonly startingKeepsake?: string;
  /** The configured Fear total the Oath shows. */
  readonly startingFear: number;
  /** Such as "Thessaly · Boss"; absent for a run from the start. */
  readonly practiceStart?: string;
}

export interface GameActiveSlotSetting {
  /** `notPresent`: the slot holds no readable plan. */
  readonly status: 'activated' | 'invalidSlot' | 'blocked' | 'notPresent' | 'nativeWrite';
  readonly message: string;
  readonly blockers: readonly GamePublicationBlocker[];
}

/** What clearing a plan slot removed, as stored, which restoring writes back unchanged. */
export interface GameClearedSlot {
  readonly slot: GamePlanSlotNumber;
  readonly plan: string;
  readonly source: string | null;
  readonly summary: GamePlanSlotSummary | null;
  /** The cleared slot was the one the game module plays next. */
  readonly wasActive: boolean;
}

export interface GameSlotClearing {
  /** `alreadyEmpty`: the slot had no file and no summary. */
  readonly status: 'cleared' | 'alreadyEmpty' | 'invalidSlot' | 'blocked' | 'nativeWrite';
  readonly message: string;
  readonly blockers: readonly GamePublicationBlocker[];
  /** Null when nothing was cleared, or the slot file was not text that can be restored. */
  readonly cleared: GameClearedSlot | null;
  /** The cleared slot was active, so slot 1 is active now. */
  readonly activeSlotMoved: boolean;
  /** Why the cleared slot stayed active although it is now empty. */
  readonly activationProblem: string | null;
}

export interface GameSlotRestoration {
  /** `occupied`: the slot holds a plan written since it was cleared and is left as it is. */
  readonly status: 'restored' | 'invalidSlot' | 'occupied' | 'blocked' | 'nativeWrite';
  readonly message: string;
  readonly blockers: readonly GamePublicationBlocker[];
  /** Why a restored slot that was active was not made active again; the plan stays written. */
  readonly activationProblem: string | null;
}

/** What a bug report includes; the host adds its own facts and files. */
export interface BugReportRequest {
  readonly appFacts: Readonly<Record<string, unknown>>;
  /** The open plan document's JSON, when included. */
  readonly openPlan: string | null;
  readonly includePlanSlots: boolean;
  readonly includeLogs: boolean;
}

export type BugReportCreation =
  | { readonly kind: 'cancelled' }
  | {
      readonly kind: 'saved';
      readonly fileName: string;
      readonly entries: readonly string[];
      /** The host-allowlisted page where the report can be attached. */
      readonly issuePageUrl: string;
    };

export const GAME_PLAN_SLOT_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
/** The plan slots a plan may be sent to. */
export type GamePlanSlotNumber = (typeof GAME_PLAN_SLOT_NUMBERS)[number];
/** The read-only slot the community event plan is written to; never a send destination. */
export const GAME_EVENT_SLOT = 0;
/** Any slot the game module may play next, the event slot included. */
export type GameActiveSlotNumber = typeof GAME_EVENT_SLOT | GamePlanSlotNumber;

export interface GamePlanPublisher {
  /** Writes the plan, its source and its summary together, then makes the slot active. */
  readonly publish: (
    slotNumber: GamePlanSlotNumber,
    planJson: string,
    sourceJson: string,
    summary: GamePlanSlotSummary,
  ) => Promise<GamePlanPublication>;
}

/** Reads and rewrites sent slots from their stored sources. */
export interface GameSlotRebuildHost {
  /** The slot's stored source, or null when it has none; rejects when it is invalid. */
  readonly readSlotSource: (slotNumber: GamePlanSlotNumber) => Promise<string | null>;
  /** Writes a rebuilt plan with its source and summary; the active slot is left as it is. */
  readonly rebuildSlot: (
    slotNumber: GamePlanSlotNumber,
    planJson: string,
    sourceJson: string,
    summary: GamePlanSlotSummary,
  ) => Promise<GamePlanPublication>;
}

export interface GameModuleHost extends GamePlanPublisher, GameSlotRebuildHost {
  readonly status: () => Promise<GameModuleStatus>;
  /** Opens a host-allowlisted page in the default browser. */
  readonly openExternalPage: (url: string) => Promise<void>;
  readonly discoverTargets: () => Promise<GameTargetDiscovery>;
  readonly useDiscoveredTarget: (path: string) => Promise<GameModuleStatus>;
  /** Resolves null when the folder picker is cancelled. */
  readonly pickTargetFolder: () => Promise<string | null>;
  readonly useChosenTarget: (path: string) => Promise<GameModuleStatus>;
  /** Resolves a candidate by the rules of setting it, without saving; rejects with the reason. */
  readonly validateTarget: (path: string, kind: GameTargetKind) => Promise<GameTarget>;
  /** Clears the saved target without touching any files. */
  readonly forgetTarget: () => Promise<GameModuleStatus>;
  readonly install: (overwriteConsent: boolean) => Promise<GameModuleInstallResult>;
  readonly installFromCheckout: (overwriteConsent: boolean) => Promise<GameModuleInstallResult>;
  readonly remove: () => Promise<GameModuleRemoveResult>;
  /** Makes a slot that holds a plan the one the game module plays next. */
  readonly setActiveSlot: (slotNumber: GameActiveSlotNumber) => Promise<GameActiveSlotSetting>;
  /** Turns one game module option on or off, keeping the others as the file holds them. */
  readonly setGameSetting: (
    option: GameSettingOption,
    enabled: boolean,
  ) => Promise<GameSettingChange>;
  /** Removes a plan slot with its source and summary; an active slot hands over to slot 1. */
  readonly clearSlot: (slotNumber: GamePlanSlotNumber) => Promise<GameSlotClearing>;
  /** Writes a cleared slot back while it is still empty, active again when it was. */
  readonly restoreSlot: (cleared: GameClearedSlot) => Promise<GameSlotRestoration>;
  /** Asks where to save through the host's own dialog, then writes the report there. */
  readonly createBugReport: (
    defaultFileName: string,
    request: BugReportRequest,
  ) => Promise<BugReportCreation>;
  /** Shows the last report written this session in the system file manager. */
  readonly revealBugReport: () => Promise<void>;
}

export interface TauriGameModuleEnvironment {
  readonly invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
  readonly chooseDirectory: () => Promise<string | null>;
}

export function createTauriGameModuleHost(
  environment: TauriGameModuleEnvironment = {
    invoke: tauriInvoke,
    chooseDirectory: () =>
      open({
        directory: true,
        multiple: false,
        title: 'Choose a Folder Containing ReturnOfModding',
      }),
  },
): GameModuleHost {
  return Object.freeze({
    status: () => environment.invoke<GameModuleStatus>('game_module_status'),
    openExternalPage: (url: string) => environment.invoke<void>('external_open_url', { url }),
    discoverTargets: () => environment.invoke<GameTargetDiscovery>('game_target_discover'),
    useDiscoveredTarget: (path: string) =>
      environment.invoke<GameModuleStatus>('game_target_use_discovered', { path }),
    pickTargetFolder: () => environment.chooseDirectory(),
    useChosenTarget: (path: string) =>
      environment.invoke<GameModuleStatus>('game_target_choose', { path }),
    validateTarget: (path: string, kind: GameTargetKind) =>
      environment.invoke<GameTarget>('game_target_validate', { path, kind }),
    forgetTarget: () => environment.invoke<GameModuleStatus>('game_target_clear'),
    install: (overwriteConsent: boolean) =>
      environment.invoke<GameModuleInstallResult>('game_module_install', { overwriteConsent }),
    installFromCheckout: (overwriteConsent: boolean) =>
      environment.invoke<GameModuleInstallResult>('game_module_install_from_checkout', {
        overwriteConsent,
      }),
    remove: () => environment.invoke<GameModuleRemoveResult>('game_module_remove'),
    publish: (
      slotNumber: GamePlanSlotNumber,
      planJson: string,
      sourceJson: string,
      summary: GamePlanSlotSummary,
    ) =>
      environment.invoke<GamePlanPublication>('game_plan_publish', {
        slotNumber,
        planJson,
        sourceJson,
        summary,
      }),
    readSlotSource: (slotNumber: GamePlanSlotNumber) =>
      environment.invoke<string | null>('game_slot_source_read', { slotNumber }),
    rebuildSlot: (
      slotNumber: GamePlanSlotNumber,
      planJson: string,
      sourceJson: string,
      summary: GamePlanSlotSummary,
    ) =>
      environment.invoke<GamePlanPublication>('game_plan_rebuild', {
        slotNumber,
        planJson,
        sourceJson,
        summary,
      }),
    setActiveSlot: (slotNumber: GameActiveSlotNumber) =>
      environment.invoke<GameActiveSlotSetting>('game_active_slot_set', { slotNumber }),
    setGameSetting: (option: GameSettingOption, enabled: boolean) =>
      environment.invoke<GameSettingChange>('game_setting_set', { option, enabled }),
    clearSlot: (slotNumber: GamePlanSlotNumber) =>
      environment.invoke<GameSlotClearing>('game_slot_clear', { slotNumber }),
    restoreSlot: (cleared: GameClearedSlot) =>
      environment.invoke<GameSlotRestoration>('game_slot_restore', { cleared }),
    createBugReport: (defaultFileName: string, request: BugReportRequest) =>
      environment.invoke<BugReportCreation>('bug_report_create', { defaultFileName, request }),
    revealBugReport: () => environment.invoke<void>('bug_report_reveal'),
  });
}

/** The latest host status, or why the last refresh failed, and when it was read. */
export interface GameStatusSnapshot {
  readonly status: GameModuleStatus | null;
  readonly error: string | null;
  readonly readAt: number;
}

/** Shares the latest host status between the header indicator and the Game panel. */
export interface GameStatusController {
  readonly host: GameModuleHost;
  readonly getSnapshot: () => GameStatusSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly refresh: () => Promise<GameModuleStatus>;
  readonly publish: (status: GameModuleStatus) => void;
}

export function createGameStatusController(host: GameModuleHost): GameStatusController {
  let snapshot: GameStatusSnapshot = Object.freeze({ status: null, error: null, readAt: 0 });
  // Each refresh or publish takes a generation; only the newest may replace the snapshot.
  let generation = 0;
  const listeners = new Set<() => void>();
  const replace = (next: GameStatusSnapshot) => {
    snapshot = Object.freeze(next);
    for (const listener of listeners) listener();
  };
  const publish = (status: GameModuleStatus) => {
    generation += 1;
    replace({ status, error: null, readAt: Date.now() });
  };
  return Object.freeze({
    host,
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh: async () => {
      generation += 1;
      const requested = generation;
      try {
        const status = await host.status();
        if (requested === generation) replace({ status, error: null, readAt: Date.now() });
        return status;
      } catch (error) {
        if (requested === generation) {
          replace({
            status: snapshot.status,
            error: error instanceof Error ? error.message : String(error),
            readAt: snapshot.readAt,
          });
        }
        throw error;
      }
    },
    publish,
  });
}
