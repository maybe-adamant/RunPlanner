import * as Popover from '@radix-ui/react-popover';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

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

/** The retry's previous-run flags, collapsed until opened; each is prefilled from the plan. */
function PreviousRunsChoice({
  disabled,
  onChoose,
  setting,
}: {
  readonly disabled: boolean;
  readonly onChoose: (chosen: PreviousRuns) => void;
  readonly setting: RunPreviousRunsSetting;
}) {
  return (
    <details className="recent-run-previous-runs">
      <summary>
        Previous runs
        {setting.asRecorded ? null : <span className="home-muted"> · Changed</span>}
      </summary>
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
          className="text-action"
          disabled={disabled}
          onClick={() => onChoose(setting.recorded)}
          type="button"
        >
          Use recorded
        </button>
      )}
    </details>
  );
}

/**
 * The details' actions: importing the run again as offered (a rebuild, a retry, or a longer
 * search), then `replace` when the library copy can take the run's import.
 */
function DetailsActions({
  disabled,
  onRetry,
  replace,
  retry,
}: {
  readonly disabled: boolean;
  readonly onRetry: () => void;
  readonly replace: ReactNode;
  readonly retry: RecentRunRetry;
}) {
  switch (retry.kind) {
    case 'rebuild':
    case 'retry':
      return (
        <div className="recent-run-details-action">
          <IconActionButton
            disabled={disabled}
            hint={retry.kind === 'rebuild' ? 'Rebuild' : 'Retry'}
            icon="reset"
            label={retry.kind === 'rebuild' ? 'Rebuild' : 'Retry'}
            onClick={onRetry}
          />
          {replace}
        </div>
      );
    case 'longer':
      return (
        <div className="recent-run-details-action">
          <span>
            Search longer — up to {retry.minutes} {retry.minutes === 1 ? 'minute' : 'minutes'}
          </span>
          <button
            className="secondary-action action-compact"
            disabled={disabled}
            onClick={onRetry}
            type="button"
          >
            Start
          </button>
          {replace}
        </div>
      );
    case 'unavailable':
      return (
        <>
          {retry.reason === null ? null : (
            <p className="recent-run-details-reason">{retry.reason}</p>
          )}
          {replace === null ? null : <div className="recent-run-details-action">{replace}</div>}
        </>
      );
  }
}

/**
 * The row's status chip, which opens the run's guesses, reason, retry and library replace
 * unless it is importing.
 */
function RunStatus({
  confirmingReplace,
  details,
  disabled,
  onCancelReplace,
  onChoosePreviousRuns,
  onOpenChange,
  onReplace,
  onRetry,
  previousRuns,
  row,
}: {
  /** The library copy holds edits, so its replace waits for a confirmation. */
  readonly confirmingReplace: boolean;
  readonly details: readonly RunGuessGroup[] | null | undefined;
  readonly disabled: boolean;
  readonly onCancelReplace: () => void;
  readonly onChoosePreviousRuns: (chosen: PreviousRuns) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onReplace: (confirmed: boolean) => void;
  readonly onRetry: () => void;
  /** The retry's previous-run flags, once read, for a run whose route holds any. */
  readonly previousRuns: RunPreviousRunsSetting | null;
  readonly row: RecentRunRow;
}) {
  const { status } = row;
  if (status.kind === 'importing')
    return (
      <span className="recent-run-status" data-kind={status.kind}>
        <span className="recent-run-status-text">{status.label}</span>
      </span>
    );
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
          {row.moddedNote === null ? null : (
            <p className="recent-run-details-reason">{row.moddedNote}</p>
          )}
          {row.guesses === 0 ? null : details === null || details === undefined ? (
            <p className="home-muted recent-run-guesses-empty">Loading…</p>
          ) : (
            <GuessList groups={details} />
          )}
          {confirmingReplace ? (
            <div className="recent-run-details-action" role="group" aria-label="Replace in library">
              <span>Any edits to the library plan will be lost.</span>
              <button
                className="danger-action action-compact"
                disabled={disabled}
                onClick={() => onReplace(true)}
                type="button"
              >
                Replace
              </button>
              <button
                className="quiet-action action-compact"
                onClick={onCancelReplace}
                type="button"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              {previousRuns === null || row.retry.kind === 'unavailable' ? null : (
                <PreviousRunsChoice
                  disabled={disabled}
                  onChoose={onChoosePreviousRuns}
                  setting={previousRuns}
                />
              )}
              <DetailsActions
                disabled={disabled}
                onRetry={onRetry}
                replace={
                  row.replaceable ? (
                    <IconActionButton
                      disabled={disabled}
                      hint="Replace in library"
                      icon="replace"
                      label="Replace in library"
                      onClick={() => onReplace(false)}
                    />
                  ) : null
                }
                retry={row.retry}
              />
            </>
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
  /** The open run's previous-run flags as read, and those chosen since it opened. */
  const [previousRuns, setPreviousRuns] = useState<{
    readonly id: string;
    readonly read: RunPreviousRuns;
    readonly chosen: PreviousRuns | undefined;
  } | null>(null);
  /** The run whose details were opened last, so a late read for another is dropped. */
  const opened = useRef<string | null>(null);
  const previousRunsOf = (id: string) =>
    previousRuns?.id === id && details?.id === id
      ? projectRunPreviousRuns(previousRuns.read, previousRuns.chosen)
      : null;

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
  const rebuild = (row: RecentRunRow) => {
    if (row.retry.kind === 'unavailable') return;
    const { searchLevel } = row.retry;
    const flags = previousRunsOf(row.id)?.choice;
    // The open guesses belong to the plan being replaced.
    setDetails(null);
    setPreviousRuns(null);
    setActionProblem(null);
    setRebuilding(row.id);
    // Only the chip follows a rebuild, so the row's other actions stay as they are.
    void controller
      .rebuildRun(row.id, searchLevel, flags)
      .catch((error: unknown) => setActionProblem(message(error)))
      .finally(() => setRebuilding(null));
  };
  const showDetails = (row: RecentRunRow, shown: boolean) => {
    setConfirmingReplace(null);
    setPreviousRuns(null);
    opened.current = shown ? row.id : null;
    if (!shown) {
      setDetails((current) => (current?.id === row.id ? null : current));
      return;
    }
    setDetails({ id: row.id, groups: null });
    if (row.guesses === 0 && row.retry.kind === 'unavailable') return;
    controller.readRun(row.id).then(
      (entry) => {
        setDetails((current) =>
          current?.id === row.id
            ? { id: row.id, groups: projectRunGuesses(catalog, entry) }
            : current,
        );
        const read = row.retry.kind === 'unavailable' ? null : readRunPreviousRuns(catalog, entry);
        if (read !== null && opened.current === row.id)
          setPreviousRuns({ id: row.id, read, chosen: undefined });
      },
      (error: unknown) => {
        setDetails(null);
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
                    confirmingReplace={confirmingReplace === row.id}
                    details={details?.id === row.id ? details.groups : undefined}
                    disabled={busy !== null || importUnderway}
                    onCancelReplace={() => setConfirmingReplace(null)}
                    onChoosePreviousRuns={(chosen) =>
                      setPreviousRuns((current) =>
                        current?.id === row.id ? { ...current, chosen } : current,
                      )
                    }
                    onOpenChange={(shown) => showDetails(row, shown)}
                    onReplace={(confirmed) => replace(row, confirmed)}
                    onRetry={() => rebuild(row)}
                    previousRuns={previousRunsOf(row.id)}
                    row={row}
                  />
                </td>
                <td>
                  <div className="library-row-actions">
                    <IconActionButton
                      disabled={busy !== null || row.action.kind === 'none'}
                      hint="Open"
                      icon="openInEditor"
                      label={`Open ${row.identity}`}
                      onClick={() => open(row)}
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
