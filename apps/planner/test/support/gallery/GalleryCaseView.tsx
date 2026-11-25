import { Component, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Provider } from 'react-redux';

import { catalog } from '@run-planner/hades2-catalog';
import { semanticAddressKey } from '@run-planner/engine/authored-project';
import { createApplication, type PlannerApplication } from '@planner/composition/createApplication';
import { projectFindingLabels, walkStopOpening } from '@planner/projections/evaluationProjection';
import {
  findingSelected,
  routePanelSelected,
  semanticOwnerFocused,
  semanticOwnerOpened,
} from '@planner/state/editorSessionSlice';
import {
  authoredProjectCommandDispatched,
  authoredProjectReplaced,
} from '@planner/state/projectWorkspaceSlice';
import {
  selectPresentProject,
  selectProjectEvaluation,
  useAppSelector,
} from '@planner/state/store';
import { BiomeWorkspace } from '@planner/ui/editor/biome/BiomeWorkspace';
import { PomResolutionDialog } from '@planner/ui/editor/rewards/PomResolutionEditor';
import { StagedEditDialog } from '@planner/ui/editor/StagedEditDialog';
import { WorkspaceStageContext } from '@planner/ui/editor/workspaceStage';
import { FindingTargetScope } from '@planner/ui/feedback/useFindingTarget';
import { ProjectFindings } from '@planner/ui/feedback/EvaluationFeedback';
import { RemovedActionsNotice } from '@planner/ui/feedback/RemovedActionsNotice';
import { RouteLoadoutPanel } from '@planner/ui/shell/RouteLoadoutPanel';
import { useNavigationAutoFold } from '@planner/ui/shell/useNavigationAutoFold';
import { buildGalleryProject, galleryTargetOwner, type GalleryCase } from './galleryCase';

type CaseView = 'timeline' | 'overview';

/**
 * One case's own application, opened on its target as the editor opens it: on its Timeline, or
 * focused on the room so it shows its default Overview tab.
 */
function openCaseApplication(entry: GalleryCase, view: CaseView): PlannerApplication {
  const project = buildGalleryProject(entry);
  const application = createApplication();
  application.store.dispatch(authoredProjectReplaced(project));
  if (entry.edit !== undefined)
    application.store.dispatch(
      authoredProjectCommandDispatched(
        typeof entry.edit === 'function' ? entry.edit(project) : entry.edit,
      ),
    );
  if (entry.opensBiome === true) {
    // As the biome's tab opens it: on the walk's stop when the biome holds it.
    const workspace = application.selectStructuredWorkspace(application.store.getState());
    const stop = walkStopOpening(workspace?.walkStop, entry.target.biomeKey);
    if (stop !== undefined) application.store.dispatch(findingSelected(stop));
    return application;
  }
  if (entry.panel === 'loadout' && view === 'timeline') {
    application.store.dispatch(
      routePanelSelected({ routeKey: project.route.routeKey, panel: { kind: 'loadout' } }),
    );
    return application;
  }
  if (view === 'overview') {
    application.store.dispatch(semanticOwnerFocused(galleryTargetOwner(project, entry.target)));
    return application;
  }
  application.store.dispatch(
    semanticOwnerOpened({
      owner: galleryTargetOwner(project, entry.target),
      presentation:
        entry.target.kind === 'room'
          ? { kind: 'roomTimeline' }
          : { kind: 'hubSegment', segment: entry.target.segment ?? 0 },
    }),
  );
  return application;
}

function CaseWorkspace({
  application,
  entry,
}: {
  readonly application: PlannerApplication;
  readonly entry: GalleryCase;
}) {
  const workspace = useAppSelector(application.selectStructuredWorkspace);
  const project = useAppSelector(selectPresentProject);
  const activePanel = useAppSelector((state) => state.editorSession.activePanel);
  const evaluation = useAppSelector(selectProjectEvaluation);
  const levelResolutionTarget = useAppSelector(
    (state) => state.editorSession.levelResolutionDialogTarget ?? null,
  );
  const stagedEdit = useAppSelector((state) => state.editorSession.stagedEdit ?? null);
  const roomActionLabel = workspace?.roomActionLabel;
  const workspaceElement = useRef<HTMLDivElement>(null);
  const navigationAutoFolded = useNavigationAutoFold(workspaceElement);
  const labels = useMemo(
    () =>
      project === undefined
        ? undefined
        : {
            ...projectFindingLabels(catalog, project),
            ...(roomActionLabel === undefined ? {} : { roomAction: roomActionLabel }),
          },
    [project, roomActionLabel],
  );
  if (workspace === undefined) throw new Error('the project has no workspace projection');
  // A link to another biome opens it, as the editor's panel does.
  const biomeKey = activePanel.kind === 'biome' ? activePanel.biomeKey : entry.target.biomeKey;
  const biome = workspace.route.biomes.find((candidate) => candidate.biomeKey === biomeKey);
  if (biome === undefined) throw new Error(`the route has no biome ${biomeKey}`);
  const issue = evaluation?.route.issue;
  return (
    <FindingTargetScope
      authoringReadiness={workspace.authoringReadiness}
      findings={workspace.findingsByRepairTarget}
      {...(labels === undefined ? {} : { labels })}
      walkStop={workspace.walkStop}
    >
      {/* The editor's own frame, its panel list folding as the app's does, so every container
          width matches the app in the same window. */}
      <div
        className="editor-workspace"
        data-navigation-pinned={!navigationAutoFolded}
        ref={workspaceElement}
      >
        <div className="panel-navigation-column" aria-hidden />
        <div className="editor-panel">
          {entry.findingPill !== true || issue === undefined ? null : (
            <ProjectFindings
              catalog={catalog}
              focusByOwner={workspace.focusByOwner}
              issue={issue}
              {...(labels === undefined ? {} : { labels })}
              route={workspace.route}
            />
          )}
          {activePanel.kind === 'loadout' && project !== undefined ? (
            <div className="editor-panel-content" data-editor-layout="loadout">
              <RouteLoadoutPanel
                catalog={catalog}
                interactions={workspace.interactions}
                project={project}
                workspaceRoute={workspace.route}
              />
            </div>
          ) : (
            <div className="editor-panel-content" data-editor-layout="biome">
              <WorkspaceStageContext.Provider value={workspace.stage}>
                <BiomeWorkspace
                  biome={biome}
                  focusByOwner={workspace.focusByOwner}
                  interactions={workspace.interactions}
                  runStateLaunchers={workspace.runStateLaunchers}
                />
              </WorkspaceStageContext.Provider>
            </div>
          )}
        </div>
      </div>
      {entry.edit === undefined ? null : (
        <RemovedActionsNotice catalog={catalog} workspace={workspace} />
      )}
      {/* A Pom choice opens as the app opens it, so a chip that opens one can be seen. */}
      {stagedEdit === null ? null : <StagedEditDialog staged={stagedEdit} workspace={workspace} />}
      {levelResolutionTarget === null || stagedEdit !== null ? null : (
        <PomResolutionDialog
          interactions={workspace.interactions}
          key={semanticAddressKey(levelResolutionTarget)}
          target={levelResolutionTarget}
        />
      )}
    </FindingTargetScope>
  );
}

class CaseBoundary extends Component<
  { readonly children: ReactNode },
  { readonly error: string | null }
> {
  override state = { error: null as string | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? (error.stack ?? error.message) : String(error) };
  }

  override render() {
    return this.state.error === null ? (
      this.props.children
    ) : (
      <pre className="gallery-case-error" data-gallery-error>
        {this.state.error}
      </pre>
    );
  }
}

/** The Loadout panel's picker its field label names. */
function loadoutPicker(root: HTMLElement | null, name: string): HTMLButtonElement | null {
  const label = [
    ...(root?.querySelectorAll<HTMLLabelElement>('.route-overview label[for]') ?? []),
  ].find((candidate) => candidate.textContent?.trim() === name);
  return label === undefined
    ? null
    : (root?.querySelector<HTMLButtonElement>(`button#${CSS.escape(label.htmlFor)}`) ?? null);
}

// Built once per case and view, outside render, so Strict Mode's repeated renders reuse it.
const applications = new Map<GalleryCase, Map<CaseView, PlannerApplication>>();

function caseApplication(entry: GalleryCase, view: CaseView): PlannerApplication {
  const views = applications.get(entry) ?? new Map<CaseView, PlannerApplication>();
  applications.set(entry, views);
  let application = views.get(view);
  if (application === undefined) {
    application = openCaseApplication(entry, view);
    views.set(view, application);
  }
  return application;
}

function OpenedCase({
  entry,
  pickersClosed,
  view,
}: {
  readonly entry: GalleryCase;
  readonly pickersClosed: boolean;
  readonly view: CaseView;
}) {
  const application = caseApplication(entry, view);
  const frame = useRef<HTMLDivElement>(null);
  // Some rooms open on another tab; the Overview pane switches to its tab as a user would.
  useEffect(() => {
    if (view !== 'overview') return;
    frame.current
      ?.querySelector<HTMLButtonElement>('[data-room-tab="overview"][aria-selected="false"]')
      ?.click();
  }, [view]);
  // A case showing another room tab opens it as a user would.
  useEffect(() => {
    if (view !== 'timeline' || entry.roomTab === undefined) return;
    frame.current
      ?.querySelector<HTMLButtonElement>(
        `[data-room-tab="${CSS.escape(entry.roomTab)}"][aria-selected="false"]`,
      )
      ?.click();
  }, [entry, view]);
  // A case showing the door rows expands the door editor as a user would.
  useEffect(() => {
    if (view !== 'timeline' || entry.doorsExpanded !== true) return;
    frame.current
      ?.querySelector<HTMLButtonElement>(
        '.doors-moment-trigger[aria-label="Edit doors"][aria-expanded="false"]',
      )
      ?.click();
  }, [entry, view]);
  // A case showing the waiting rows opens them as a user would.
  useEffect(() => {
    if (view !== 'timeline' || entry.notReachedExpanded !== true) return;
    const timer = window.setInterval(() => {
      const toggle = frame.current?.querySelector<HTMLButtonElement>(
        '.room-action-not-reached-toggle[aria-expanded="false"]',
      );
      if (toggle === null || toggle === undefined) return;
      window.clearInterval(timer);
      toggle.click();
    }, 50);
    const stop = window.setTimeout(() => window.clearInterval(timer), 3000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [entry, view]);
  // A case showing a live thing's verbs, a Leave row's or a Loadout picker, opens its list, then a verb's values, as a user would.
  const pickerOpened = useRef(false);
  useEffect(() => {
    if (view !== 'timeline' || pickersClosed || entry.openPicker === undefined) return;
    const name = entry.openPicker;
    const verb = entry.openVerb;
    let verbOpened = verb === undefined;
    const timer = window.setInterval(() => {
      if (!pickerOpened.current) {
        const trigger =
          frame.current?.querySelector<HTMLButtonElement>(
            `:is(.timeline-live-row, .timeline-leave-row, .hub-segment) button[aria-label="${CSS.escape(name)}"]`,
          ) ?? loadoutPicker(frame.current, name);
        if (trigger === null || trigger === undefined) return;
        pickerOpened.current = true;
        trigger.click();
        if (verbOpened) window.clearInterval(timer);
        return;
      }
      const item = [...document.querySelectorAll<HTMLElement>('[cmdk-item]')].find((candidate) =>
        candidate.textContent?.startsWith(verb ?? ''),
      );
      if (verbOpened || item === undefined) return;
      verbOpened = true;
      window.clearInterval(timer);
      item.click();
    }, 50);
    const stop = window.setTimeout(() => window.clearInterval(timer), 3000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [entry, pickersClosed, view]);
  // A case showing a gap's `+` focuses it, then opens its menu, as a user would.
  const gapShown = useRef(false);
  useEffect(() => {
    if (view !== 'timeline' || pickersClosed || entry.gap === undefined) return;
    const gap = entry.gap;
    const timer = window.setInterval(() => {
      const control = [
        ...(frame.current?.querySelectorAll<HTMLButtonElement>(
          gap.index === undefined
            ? '.timeline-gap-control'
            : `.timeline-gap-control[data-live-gap="${gap.index}"]`,
        ) ?? []),
      ].at(-1);
      if (gapShown.current || control === undefined) return;
      gapShown.current = true;
      window.clearInterval(timer);
      control.focus();
      if (gap.open) control.click();
    }, 50);
    const stop = window.setTimeout(() => window.clearInterval(timer), 3000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [entry, pickersClosed, view]);
  // A case showing the Timeline legend opens it as a user would.
  useEffect(() => {
    if (view !== 'timeline' || pickersClosed || entry.legendOpen !== true) return;
    const timer = window.setInterval(() => {
      const trigger = frame.current?.querySelector<HTMLButtonElement>('.timeline-legend-trigger');
      if (trigger === null || trigger === undefined) return;
      window.clearInterval(timer);
      trigger.click();
    }, 50);
    const stop = window.setTimeout(() => window.clearInterval(timer), 3000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [entry, pickersClosed, view]);
  // A case showing its map at a Timeline row, or a Hub reroll, focuses it as working on it does.
  useEffect(() => {
    if (view !== 'timeline' || entry.mapRow === undefined) return;
    const index = entry.mapRow;
    const timer = window.setInterval(() => {
      const row = frame.current?.querySelectorAll<HTMLElement>(
        entry.target.kind === 'hub'
          ? '.hub-segment .room-rerolls-list button'
          : '.room-action-list > li[data-room-action-key]',
      )[index];
      if (row === undefined) return;
      window.clearInterval(timer);
      row.focus();
    }, 50);
    const stop = window.setTimeout(() => window.clearInterval(timer), 3000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [entry, view]);
  // A case showing an Overview list opens that picker once the Overview shows it.
  const overviewPickerOpened = useRef(false);
  useEffect(() => {
    if (view !== 'overview' || pickersClosed || entry.openOverviewPicker === undefined) return;
    const name = entry.openOverviewPicker;
    const timer = window.setInterval(() => {
      const trigger = frame.current?.querySelector<HTMLButtonElement>(
        `.room-overview-workbench button[aria-label="${CSS.escape(name)}"]`,
      );
      if (overviewPickerOpened.current || trigger === null || trigger === undefined) return;
      overviewPickerOpened.current = true;
      window.clearInterval(timer);
      trigger.click();
    }, 50);
    const stop = window.setTimeout(() => window.clearInterval(timer), 3000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [entry, pickersClosed, view]);
  return (
    <Provider store={application.store}>
      <div ref={frame}>
        <CaseWorkspace application={application} entry={entry} />
      </div>
    </Provider>
  );
}

export function GalleryCaseView({
  entry,
  everyOverview = false,
  pickersClosed = false,
}: {
  readonly entry: GalleryCase;
  /** Shows the Overview under the Timeline even where the case does not ask for it. */
  readonly everyOverview?: boolean;
  /** Leaves every picker the case would open closed. */
  readonly pickersClosed?: boolean;
}) {
  return (
    <section className="gallery-case" data-gallery-case={entry.id} id={entry.id}>
      <header className="gallery-case-heading">
        <h2>
          <a href={`?case=${encodeURIComponent(entry.id)}`}>{entry.label}</a>
        </h2>
        <p>
          <code>{entry.id}</code> · {entry.shows.join(' · ')}
        </p>
      </header>
      <CaseBoundary>
        <OpenedCase entry={entry} pickersClosed={pickersClosed} view="timeline" />
      </CaseBoundary>
      {entry.overview === true || everyOverview ? (
        <CaseBoundary>
          <OpenedCase entry={entry} pickersClosed={pickersClosed} view="overview" />
        </CaseBoundary>
      ) : null}
    </section>
  );
}
