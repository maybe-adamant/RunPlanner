import * as Popover from '@radix-ui/react-popover';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { PreviousRuns } from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  projectRecentRunsView,
  projectRunGuesses,
  projectRunPreviousRuns,
  readRunPreviousRuns,
  recentRunCopyKey,
  shownSaveFolder,
  type RecentRunRetry,
  type RecentRunRow,
  type RunGuessGroup,
  type RunPreviousRuns,
  type RunPreviousRunsSetting,
} from '@planner/projections/recentRunsHome';
import { recordingProblemReported } from '@planner/state/recordingSessionSlice';
import { useAppDispatch, useAppSelector } from '@planner/state/store';
import type { ProjectOperations, ReplacedPlan } from '@planner/workspace/projectOperations';
import type { RecordingController } from '@planner/workspace/run-recording/recordingController';
import {
  recentRunImportStamp,
  type RecentRunEntry,
} from '@planner/workspace/run-recording/recentRuns';
import { biomeIcon } from '@planner/ui/artwork/roomArtwork';
import { aspectArtwork } from '@planner/ui/controls/aspects/aspectArtwork';
import { IconActionButton } from '@planner/ui/controls/IconActionButton';
import { HomeContext } from './HomeContext';
import { HomeToast } from './HomeToast';
import { useLibraryCopies } from './useLibraryCopies';
import type { LibrarySlotIndex } from './useLibrarySlotLinks';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The save folder recording uses, read again whenever the watch changes and on request. */
function useSaveFolder(controller: RecordingController, status: unknown) {
  const [folder, setFolder] = useState<{
    readonly folder: string | null;
    readonly chosen: boolean;
    readonly home: string | null;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    controller.saveFolder().then(
      (read) => {
        if (live) setFolder(read);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [controller, status, revision]);
  return { folder, refresh: useCallback(() => setRevision((current) => current + 1), []) };
}

/** An aspect or biome shown by its icon alone, named on hover and to screen readers. */
function RunIcon({
  label,
  source,
}: {
  readonly label: string;
  readonly source: string | undefined;
}) {
  return (
    <span className="recent-run-icon" data-hint={label}>
      {source === undefined ? (
        <span aria-label={label} className="recent-run-icon-missing" role="img">
          {label.slice(0, 1)}
        </span>
      ) : (
        <img alt={label} src={source} />
      )}
    </span>
  );
}

function GuessList({ groups }: { readonly groups: readonly RunGuessGroup[] }) {
  if (groups.length === 0)
    return <p className="home-muted recent-run-guesses-empty">No guesses.</p>;
  const oneLine = groups.filter((group) => group.lines.length === 0);
  const listed = groups.filter((group) => group.lines.length > 0);
  return (
    <div className="recent-run-guesses">
      {oneLine.length === 0 ? null : (
        <ul aria-label="Assumed" className="recent-run-guess-group recent-run-assumed">
          {oneLine.map((group) => (
            <li key={group.area}>{group.assumed}</li>
          ))}
        </ul>
      )}
      {listed.map((group) => (
        <section aria-label={group.label} className="recent-run-guess-group" key={group.area}>
          <h4>
            {group.label}
            <span className="catalog-tab-count">{group.lines.length}</span>
          </h4>
          <ul>
            {group.assumed === null ? null : (
              <li className="recent-run-guess-assumed">{group.assumed}</li>
            )}
            {group.lines.map((line) => (
              <li key={line.key}>
                {line.order === null ? null : (
                  <span className="recent-run-guess-order">{line.order}</span>
                )}
                {line.room === null ? null : (
                  <span className="recent-run-guess-room">{line.room}</span>
                )}
                <span
                  className="recent-run-guess-text"
                  data-kind={line.mismatch ? 'mismatch' : undefined}
                >
                  {line.text}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const retryWord = (retry: RecentRunRetry) =>
  retry.kind === 'retry' ? 'Retry' : retry.kind === 'longer' ? 'Search longer' : 'Rebuild';

const minutesText = (minutes: number) => `Up to ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;

/**
 * The row's import again: a rebuild, a retry, or a longer search naming the time it can take;
 * disabled when there is nothing to import, which the status says.
 */
function RetryAction({
  disabled,
  identity,
  onRetry,
  retry,
}: {
  readonly disabled: boolean;
  readonly identity: string;
  readonly onRetry: () => void;
  readonly retry: RecentRunRetry;
}) {
  const word = retryWord(retry);
  return (
    <IconActionButton
      disabled={disabled || retry.kind === 'unavailable'}
      hint={retry.kind === 'longer' ? `${word} · ${minutesText(retry.minutes)}` : word}
      icon="reset"
      label={`${word} ${identity}`}
      onClick={onRetry}
    />
  );
}

/** The retry's previous-run flags, each prefilled from the plan, above the retry itself. */
function RetrySettings({
  disabled,
  identity,
  onChoose,
  onOpenChange,
  onRetry,
  open,
  retry,
  setting,
}: {
  readonly disabled: boolean;
  readonly identity: string;
  readonly onChoose: (chosen: PreviousRuns) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onRetry: () => void;
  readonly open: boolean;
  /** Settings open only for a run that can be imported again. */
  readonly retry: RecentRunRetry;
  /** The flags once read; null for a route that holds none. */
  readonly setting: RunPreviousRunsSetting | null | undefined;
}) {
  return (
    <Popover.Root onOpenChange={onOpenChange} open={open}>
      <Popover.Anchor asChild>
        <span className="recent-run-action-slot">
          <IconActionButton
            disabled={(disabled && !open) || retry.kind === 'unavailable'}
            hint="Import settings"
            icon="settings"
            label={`Import settings for ${identity}`}
            onClick={() => onOpenChange(!open)}
          />
        </span>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="end"
          aria-label={`Import settings for ${identity}`}
          className="recent-run-details recent-run-settings"
          collisionPadding={12}
          sideOffset={6}
        >
          <h4 className="recent-run-settings-title">Previous runs</h4>
          {setting === undefined ? (
            <p className="home-muted recent-run-guesses-empty">Loading…</p>
          ) : setting === null ? (
            <p className="home-muted recent-run-guesses-empty">Nothing to set for this run.</p>
          ) : (
            <>
              <div className="recent-run-previous-runs-flags">
                {setting.options.map((option) => (
                  <label key={option.key}>
                    <input
                      checked={option.on}
                      disabled={disabled}
                      onChange={() => onChoose(option.toggled)}
                      type="checkbox"
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
              {setting.asRecorded ? null : (
                <button
                  className="text-action recent-run-settings-recorded"
                  disabled={disabled}
                  onClick={() => onChoose(setting.recorded)}
                  type="button"
                >
                  Use recorded
                </button>
              )}
            </>
          )}
          <div className="recent-run-details-action">
            {retry.kind === 'longer' ? (
              <span className="home-muted">{minutesText(retry.minutes)}</span>
            ) : null}
            <button
              className="secondary-action action-compact"
              disabled={disabled || setting === undefined}
              onClick={onRetry}
              type="button"
            >
              {retryWord(retry)}
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * Replaces the library copy with the run's import, asking first when the copy holds edits;
 * disabled with `reason` as its hint when the copy can't take it.
 */
function ReplaceAction({
  confirming,
  disabled,
  identity,
  onCancel,
  onReplace,
  reason,
  replaceable,
}: {
  readonly confirming: boolean;
  readonly disabled: boolean;
  readonly identity: string;
  readonly onCancel: () => void;
  readonly onReplace: (confirmed: boolean) => void;
  readonly reason: string | null;
  readonly replaceable: boolean;
}) {
  return (
    <Popover.Root onOpenChange={(shown) => (shown ? undefined : onCancel())} open={confirming}>
      <Popover.Anchor asChild>
        <span className="recent-run-action-slot">
          <IconActionButton
            disabled={disabled || !replaceable}
            hint={replaceable ? 'Replace in library' : (reason ?? 'Replace in library')}
            icon="replace"
            label={`Replace ${identity} in library`}
            onClick={() => onReplace(false)}
          />
        </span>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="end"
          aria-label="Replace in library"
          className="recent-run-details"
          collisionPadding={12}
          sideOffset={6}
        >
          <div className="recent-run-details-action">
            <span>Any edits to the library plan will be lost.</span>
            <button
              className="danger-action action-compact"
              disabled={disabled}
              onClick={() => onReplace(true)}
              type="button"
            >
              Replace
            </button>
            <button className="quiet-action action-compact" onClick={onCancel} type="button">
              Cancel
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** The row's status chip, which opens why the import stopped and its guesses unless importing. */
function RunStatus({
  details,
  onOpenChange,
  row,
}: {
  readonly details: readonly RunGuessGroup[] | null | undefined;
  readonly onOpenChange: (open: boolean) => void;
  readonly row: RecentRunRow;
}) {
  const { status } = row;
  if (status.kind === 'importing')
    return (
      <span className="recent-run-status" data-kind={status.kind}>
        <span className="recent-run-status-text">{status.label}</span>
      </span>
    );
  const unavailable = row.retry.kind === 'unavailable' ? row.retry.reason : null;
  return (
    <Popover.Root onOpenChange={onOpenChange} open={details !== undefined}>
      <Popover.Trigger asChild>
        <button className="recent-run-status" data-kind={status.kind} type="button">
          <span className="recent-run-status-text">{status.label}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          aria-label={`${row.identity} import`}
          className="recent-run-details"
          data-wide={row.guesses > 0 || undefined}
          collisionPadding={12}
          sideOffset={6}
        >
          {status.reason === null ? null : (
            <p className="recent-run-details-reason">{status.reason}</p>
          )}
          {unavailable === null ? null : <p className="recent-run-details-reason">{unavailable}</p>}
          {row.moddedNote === null ? null : (
            <p className="recent-run-details-reason">{row.moddedNote}</p>
          )}
          {row.guesses === 0 ? (
            status.reason === null && unavailable === null && row.moddedNote === null ? (
              <p className="home-muted recent-run-guesses-empty">No guesses.</p>
            ) : null
          ) : details === null || details === undefined ? (
            <p className="home-muted recent-run-guesses-empty">Loading…</p>
          ) : (
            <GuessList groups={details} />
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Runs recorded from the game, each added to the library as a plan. */
export function RecentRunsScreen({
  catalog,
  controller,
  index,
  operations,
}: {
  readonly catalog: Catalog;
  readonly controller: RecordingController;
  readonly index: LibrarySlotIndex;
  readonly operations: ProjectOperations;
}) {
  const dispatch = useAppDispatch();
  const { status, recentRuns, unreadableRuns, problem, importing } = useAppSelector(
    (state) => state.recordingSession,
  );
  const { copies, stamps, refresh: refreshCopies } = useLibraryCopies(operations);
  const { folder, refresh: refreshFolder } = useSaveFolder(controller, status);
  const [busy, setBusy] = useState<string | null>(null);
  /** The run whose rebuild was asked for, until it settles. */
  const [rebuilding, setRebuilding] = useState<string | null>(null);
  const [actionProblem, setActionProblem] = useState<string | null>(null);
  /** Deleted runs whose Undo is still offered, oldest first; each toast shows in turn. */
  const [deleted, setDeleted] = useState<
    readonly { readonly entry: RecentRunEntry; readonly text: string; readonly id: number }[]
  >([]);
  const undoable = deleted[0];
  // A fresh toast key per deletion, so each Undo keeps its own timer.
  const undoCount = useRef(0);
  const nextUndo = () => (undoCount.current += 1);
  const settleUndo = (id: number) =>
    setDeleted((current) => current.filter((pending) => pending.id !== id));
  /** The run whose library replace waits for a confirmation. */
  const [confirmingReplace, setConfirmingReplace] = useState<string | null>(null);
  /** The latest replace, while its Undo is offered. */
  const [replaced, setReplaced] = useState<{
    readonly replaced: ReplacedPlan;
    readonly text: string;
    readonly id: number;
  } | null>(null);
  /** The run whose details are open, with its guesses once read. */
  const [details, setDetails] = useState<{
    readonly id: string;
    readonly groups: readonly RunGuessGroup[] | null;
  } | null>(null);
  /**
   * The run whose import settings are open, with its previous-run flags once read (null for a
   * route that holds none) and those chosen since it opened.
   */
  const [settings, setSettings] = useState<{
    readonly id: string;
    readonly read: RunPreviousRuns | null | undefined;
    readonly chosen: PreviousRuns | undefined;
  } | null>(null);
  const settingOf = (id: string) =>
    settings?.id !== id || settings.read === undefined
      ? undefined
      : settings.read === null
        ? null
        : projectRunPreviousRuns(settings.read, settings.chosen);

  const view = projectRecentRunsView(
    catalog,
    recentRuns ?? [],
    { items: index.items, copies, stamps },
    index.readAt,
    importing,
  );
  const recording = status.kind !== 'off' && status.kind !== 'error';
  const importUnderway = importing !== null || status.kind === 'importing' || rebuilding !== null;
  const shownProblem = actionProblem ?? (status.kind === 'error' ? status.message : problem);

  /** Changes the save folder, reporting a failure with recording's problems. */
  const changeFolder = (task: () => Promise<void>) => {
    void task()
      .catch((error: unknown) => dispatch(recordingProblemReported(message(error))))
      .finally(refreshFolder);
  };
  const act = (id: string, task: () => Promise<void>) => {
    setBusy(id);
    setActionProblem(null);
    void task()
      .catch((error: unknown) => setActionProblem(message(error)))
      .finally(() => setBusy(null));
  };
  /** Opens the run's library copy, adding it to the library first when it has none. */
  const open = (row: RecentRunRow) => {
    const { action } = row;
    if (action.kind === 'none') return;
    act(row.id, async () => {
      if (action.kind === 'inLibrary') {
        const result = await operations.openPlan(action.key);
        if (result.status === 'failure') setActionProblem(result.message);
        return;
      }
      const entry = await controller.readRun(row.id);
      if (entry.project === undefined) {
        setActionProblem('This run has no plan to open.');
        return;
      }
      const importStamp = recentRunImportStamp(entry);
      const result = await operations.addLibraryCopy(
        {
          key: recentRunCopyKey(row.id),
          title: row.planName,
          ...(importStamp === undefined ? {} : { importStamp }),
        },
        entry.project,
        { open: true },
      );
      if (result.status === 'failure') setActionProblem(result.message);
      refreshCopies();
      index.refresh();
    });
  };
  /** Replaces the run's library copy with its import, once confirmed when the copy holds edits. */
  const replace = (row: RecentRunRow, confirmed: boolean) => {
    const key = recentRunCopyKey(row.id);
    act(row.id, async () => {
      if (!confirmed && (await operations.libraryCopyEdited(key))) {
        setConfirmingReplace(row.id);
        return;
      }
      const entry = await controller.readRun(row.id);
      const importStamp = recentRunImportStamp(entry);
      if (entry.project === undefined || importStamp === undefined) {
        setActionProblem('This run has no plan to open.');
        return;
      }
      const result = await operations.replaceLibraryCopy({ key, importStamp }, entry.project);
      setConfirmingReplace(null);
      refreshCopies();
      index.refresh();
      if (result.replaced === null) {
        setActionProblem(result.message);
        return;
      }
      // Replaced, though its stamp may not be: the problem shows beside the undo.
      if (result.status === 'failure') setActionProblem(result.message);
      setDetails(null);
      setReplaced({
        replaced: result.replaced,
        text: `Replaced ${row.identity} in the library`,
        id: nextUndo(),
      });
    });
  };
  const undoReplace = (target: ReplacedPlan) => {
    setReplaced(null);
    act(target.sourceKey, async () => {
      const result = await operations.undoReplace(target);
      refreshCopies();
      index.refresh();
      if (result.status === 'failure') setActionProblem(result.message);
    });
  };
  /** Imports the run again, with the settings' flags when they are open, else those last used. */
  const rebuild = (row: RecentRunRow) => {
    if (row.retry.kind === 'unavailable') return;
    const { searchLevel } = row.retry;
    const flags = settingOf(row.id)?.choice;
    // The open guesses belong to the plan being replaced.
    setDetails(null);
    setSettings(null);
    setActionProblem(null);
    setRebuilding(row.id);
    // Only the chip follows a rebuild, so the row's other actions stay as they are.
    void controller
      .rebuildRun(row.id, searchLevel, flags)
      .catch((error: unknown) => setActionProblem(message(error)))
      .finally(() => setRebuilding(null));
  };
  const showDetails = (row: RecentRunRow, shown: boolean) => {
    if (!shown) {
      setDetails((current) => (current?.id === row.id ? null : current));
      return;
    }
    setDetails({ id: row.id, groups: null });
    if (row.guesses === 0) return;
    controller.readRun(row.id).then(
      (entry) =>
        setDetails((current) =>
          current?.id === row.id
            ? { id: row.id, groups: projectRunGuesses(catalog, entry) }
            : current,
        ),
      (error: unknown) => {
        setDetails(null);
        setActionProblem(message(error));
      },
    );
  };
  const showSettings = (row: RecentRunRow, shown: boolean) => {
    if (!shown) {
      setSettings((current) => (current?.id === row.id ? null : current));
      return;
    }
    setSettings({ id: row.id, read: undefined, chosen: undefined });
    controller.readRun(row.id).then(
      (entry) =>
        setSettings((current) =>
          current?.id === row.id
            ? { ...current, read: readRunPreviousRuns(catalog, entry) }
            : current,
        ),
      (error: unknown) => {
        setSettings(null);
        setActionProblem(message(error));
      },
    );
  };

  return (
    <section aria-label="Recent runs" className="home-page">
      {shownProblem === null ? null : (
        <p className="home-problem recent-runs-problem" role="alert">
          <span>{shownProblem}</span>
          {actionProblem === null && status.kind !== 'error' ? (
            <button
              className="text-action"
              onClick={() => dispatch(recordingProblemReported(null))}
              type="button"
            >
              Dismiss
            </button>
          ) : null}
        </p>
      )}

      <div className="home-panel library-panel">
        <div className="library-toolbar">
          <h3 className="home-panel-title">Recent runs</h3>
          <HomeContext parts={view.context} />
          <span className="library-toolbar-spacer" />
          <div className="recent-runs-folder">
            <span className="home-muted">Save folder</span>
            <span className="recent-runs-folder-path">
              {folder === null ? (
                '…'
              ) : folder.folder === null ? (
                'Not found'
              ) : (
                // The container is right-to-left so long paths truncate from the start;
                // isolate the path as left-to-right so its punctuation stays in place.
                <bdi dir="ltr">{shownSaveFolder(folder.folder, folder.home)}</bdi>
              )}
            </span>
            <button
              aria-label="Change save folder"
              className="quiet-action action-compact"
              onClick={() => changeFolder(() => controller.chooseFolder())}
              type="button"
            >
              Change…
            </button>
            {folder?.chosen === true ? (
              <button
                className="text-action"
                onClick={() => changeFolder(() => controller.setFolder(null))}
                type="button"
              >
                Use default
              </button>
            ) : null}
          </div>
        </div>
        <table className="library-table recent-runs-table">
          <colgroup>
            <col className="recent-runs-identity-column" />
            <col className="recent-runs-played-column" />
            <col className="recent-runs-aspect-column" />
            <col className="recent-runs-biomes-column" />
            <col className="recent-runs-outcome-column" />
            <col className="recent-runs-status-column" />
            <col className="recent-runs-actions-column" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Run</th>
              <th scope="col">Played</th>
              <th scope="col">Aspect</th>
              <th scope="col">Biomes</th>
              <th scope="col">Outcome</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {recentRuns === null ? null : view.rows.length === 0 ? (
              <tr>
                <td className="library-empty" colSpan={7}>
                  {recording
                    ? 'Play a run to see it here.'
                    : 'Turn on Record runs, then play a run.'}
                </td>
              </tr>
            ) : null}
            {view.rows.map((row) => (
              <tr aria-label={row.identity} className="recent-run-row" key={row.id}>
                <td className="recent-run-identity">{row.identity}</td>
                <td className="recent-run-played">
                  <time dateTime={row.played.iso}>{row.played.text}</time>
                </td>
                <td>
                  {row.aspect === null ? null : (
                    <RunIcon label={row.aspect.label} source={aspectArtwork[row.aspect.key]} />
                  )}
                </td>
                <td>
                  <span className="recent-run-biomes">
                    {row.biomes.map((biome, index) => (
                      <RunIcon key={index} label={biome.label} source={biomeIcon(biome.key)} />
                    ))}
                  </span>
                </td>
                <td>
                  <span className="recent-run-outcome" data-tone={row.outcome.tone ?? undefined}>
                    {row.outcome.text}
                  </span>
                  <span className="home-muted"> · {row.rooms}</span>
                </td>
                <td>
                  <RunStatus
                    details={details?.id === row.id ? details.groups : undefined}
                    onOpenChange={(shown) => showDetails(row, shown)}
                    row={row}
                  />
                </td>
                <td>
                  <div className="library-row-actions">
                    <RetrySettings
                      disabled={busy !== null || importUnderway}
                      identity={row.identity}
                      onChoose={(chosen) =>
                        setSettings((current) =>
                          current?.id === row.id ? { ...current, chosen } : current,
                        )
                      }
                      onOpenChange={(shown) => showSettings(row, shown)}
                      onRetry={() => rebuild(row)}
                      open={settings?.id === row.id}
                      retry={row.retry}
                      setting={settingOf(row.id)}
                    />
                    <RetryAction
                      disabled={busy !== null || importUnderway}
                      identity={row.identity}
                      onRetry={() => rebuild(row)}
                      retry={row.retry}
                    />
                    <IconActionButton
                      disabled={busy !== null || row.action.kind === 'none'}
                      hint="Open"
                      icon="openInEditor"
                      label={`Open ${row.identity}`}
                      onClick={() => open(row)}
                    />
                    <ReplaceAction
                      confirming={confirmingReplace === row.id}
                      disabled={busy !== null || importUnderway}
                      identity={row.identity}
                      onCancel={() => setConfirmingReplace(null)}
                      onReplace={(confirmed) => replace(row, confirmed)}
                      reason={row.replaceReason}
                      replaceable={row.replaceable}
                    />
                    <IconActionButton
                      disabled={
                        busy !== null || row.status.kind === 'importing' || rebuilding === row.id
                      }
                      hint="Delete"
                      icon="trash"
                      label={`Delete ${row.identity}`}
                      onClick={() =>
                        act(row.id, async () => {
                          const entry = await controller.deleteRun(row.id);
                          setDetails((current) => (current?.id === row.id ? null : current));
                          setSettings((current) => (current?.id === row.id ? null : current));
                          if (entry !== null)
                            setDeleted((current) => [
                              ...current,
                              { entry, text: `Deleted ${row.identity}`, id: nextUndo() },
                            ]);
                        })
                      }
                      tone="danger"
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {unreadableRuns.length === 0 ? null : (
          <p className="library-footer recent-runs-unreadable">
            <span>
              {unreadableRuns.length === 1
                ? '1 run can’t be read.'
                : `${unreadableRuns.length} runs can’t be read.`}
            </span>
            <button
              className="text-action"
              disabled={busy !== null}
              onClick={() =>
                act('unreadable', async () => {
                  for (const { id } of unreadableRuns) await controller.deleteRun(id);
                })
              }
              type="button"
            >
              {unreadableRuns.length === 1 ? 'Delete it' : 'Delete them'}
            </button>
          </p>
        )}
      </div>
      {undoable === undefined ? null : (
        <HomeToast
          action={{
            label: 'Undo',
            run: () => {
              settleUndo(undoable.id);
              act(undoable.entry.id, () => controller.restoreRun(undoable.entry));
            },
          }}
          key={undoable.id}
          onDismiss={() => settleUndo(undoable.id)}
          text={undoable.text}
        />
      )}
      {replaced === null || undoable !== undefined ? null : (
        <HomeToast
          action={{ label: 'Undo', run: () => undoReplace(replaced.replaced) }}
          key={replaced.id}
          onDismiss={() => setReplaced((current) => (current?.id === replaced.id ? null : current))}
          text={replaced.text}
        />
      )}
    </section>
  );
}
