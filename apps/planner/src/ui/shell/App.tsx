import { ProjectFindings } from '@planner/ui/feedback/EvaluationFeedback';
import { type Catalog, type CatalogSummary } from '@run-planner/engine/catalog-schema';
import { semanticAddressKey } from '@run-planner/engine/authored-project';
import { useMemo, useState } from 'react';

import {
  catalogFindingLabels,
  projectFindingLabels,
  nextRepairSelection,
  projectFeedbackHierarchy,
} from '@planner/projections/evaluationProjection';
import {
  projectRouteNavigation,
  type EditorNavigation,
} from '@planner/projections/editorNavigation';
import {
  selectEditorShown,
  selectPresentProject,
  selectProjectEvaluation,
  type RootState,
  useAppDispatch,
  useAppSelector,
} from '@planner/state/store';
import { findingSelected } from '@planner/state/editorSessionSlice';
import type { ProjectOperations } from '@planner/workspace/projectOperations';
import type { StructuredWorkspaceProjection } from '@planner/projections/structured-workspace';
import type { AppScalePreference } from '@planner/persistence/appScalePreference';
import type { NavigationPinPreference } from '@planner/persistence/navigationPinPreference';
import type { BiomeRailPinPreference } from '@planner/persistence/biomeRailPinPreference';
import type { LoadoutPresetController } from '@planner/persistence/loadoutPresets';
import type { BuildIdentity } from '@planner/composition/buildIdentity';
import type { ReleaseUpdateController } from '@planner/persistence/releaseUpdates';
import type { GameStatusController } from '@planner/persistence/gameModuleHost';
import type { BugReportOperations } from '@planner/workspace/bugReport';
import type { CatalogFeedController } from '@planner/workspace/catalogFeed';
import type { RecordingController } from '@planner/workspace/run-recording/recordingController';
import type { CommunityEventController } from '@planner/workspace/communityEvents';
import type { SlotRebuildController } from '@planner/workspace/slotRebuild';
import type { DraftRunController } from '@planner/workspace/draftRun';
import type { CloseRequestController } from '@planner/workspace/closeRequest';
import type { WhatsNew } from '@planner/workspace/whatsNew';
import { PomResolutionDialog } from '../editor/rewards/PomResolutionEditor';
import { TraitOfferDialog } from '../editor/rewards/TraitOfferEditor';
import { StagedEditDialog } from '../editor/StagedEditDialog';
import { WorkspaceStageContext } from '../editor/workspaceStage';
import { HintLayer } from '../controls/HintLayer';
import { HomeScreen } from '../home/HomeScreen';
import { RouteWorkspace } from './RouteWorkspace';
import { FindingTargetScope } from '../feedback/useFindingTarget';
import { RemovedActionsNotice } from '../feedback/RemovedActionsNotice';
import { useAppScale } from './useAppScale';
import { LoadoutPresetsContext } from './loadoutPresetsContext';
import { NoticeArea } from './NoticeArea';
import { EditorHeader } from './EditorHeader';
import { CloseConfirmDialog } from './CloseConfirmDialog';
import { WhatsNewDialog } from './WhatsNewDialog';
import { routeBannerArtwork } from '@planner/ui/artwork/route-banners/routeBannerArtwork';

interface AppProps {
  readonly appScalePreference?: AppScalePreference;
  readonly navigationPinPreference?: NavigationPinPreference;
  readonly biomeRailPinPreference?: BiomeRailPinPreference;
  /** The planner's Arcana and Vow presets; absent where none are kept. */
  readonly loadoutPresets?: LoadoutPresetController;
  /** Present only in the desktop application. */
  readonly bugReport?: BugReportOperations;
  readonly buildIdentity: BuildIdentity;
  readonly catalog: Catalog;
  readonly catalogSummary: CatalogSummary;
  /** Asks before closing while the open plan's latest edits could not be saved. */
  readonly closeRequest?: CloseRequestController;
  readonly draftRun: DraftRunController;
  readonly editorNavigation: EditorNavigation;
  /** Present only in the desktop application. */
  readonly communityEvents?: CommunityEventController;
  readonly gameStatus?: GameStatusController;
  /** Present only in the desktop application. */
  readonly planCatalog?: CatalogFeedController;
  readonly projectOperations: ProjectOperations;
  /** Present only in the desktop application. */
  readonly recording?: RecordingController;
  readonly releaseUpdates?: ReleaseUpdateController;
  /** Present only in the desktop application. */
  readonly slotRebuild?: SlotRebuildController;
  readonly selectStructuredWorkspace: (
    state: RootState,
  ) => StructuredWorkspaceProjection | undefined;
  /** The release notes and those unseen at launch; absent where none are bundled. */
  readonly whatsNew?: WhatsNew;
}

export function App({
  appScalePreference,
  navigationPinPreference,
  biomeRailPinPreference,
  loadoutPresets,
  bugReport,
  buildIdentity,
  catalog,
  catalogSummary,
  closeRequest,
  draftRun,
  editorNavigation,
  communityEvents,
  gameStatus,
  planCatalog,
  projectOperations,
  recording,
  releaseUpdates,
  slotRebuild,
  selectStructuredWorkspace,
  whatsNew,
}: AppProps) {
  useAppScale(appScalePreference);
  const [whatsNewShown, setWhatsNewShown] = useState<'all' | 'unseen' | null>(() =>
    (whatsNew?.unseen.length ?? 0) > 0 ? 'unseen' : null,
  );
  const project = useAppSelector(selectPresentProject);
  const view = useAppSelector((state) => state.librarySession.view);
  const dispatch = useAppDispatch();
  const evaluation = useAppSelector(selectProjectEvaluation);
  const workspace = useAppSelector(selectStructuredWorkspace);
  const traitDialogTarget = useAppSelector(
    (state) => state.editorSession.traitDialogTarget ?? null,
  );
  const stagedEdit = useAppSelector((state) => state.editorSession.stagedEdit ?? null);
  const levelResolutionDialogTarget = useAppSelector(
    (state) => state.editorSession.levelResolutionDialogTarget ?? null,
  );
  const feedback = evaluation === undefined ? undefined : projectFeedbackHierarchy(evaluation);
  const roomActionLabel = workspace?.roomActionLabel;
  const roomEventPointName = workspace?.roomEventPointName;
  const findingLabels = useMemo(
    () =>
      project === undefined
        ? catalogFindingLabels(catalog)
        : {
            ...projectFindingLabels(catalog, project),
            ...(roomActionLabel === undefined ? {} : { roomAction: roomActionLabel }),
            ...(roomEventPointName === undefined ? {} : { roomEventPoint: roomEventPointName }),
          },
    [catalog, project, roomActionLabel, roomEventPointName],
  );
  const activeRouteNavigation =
    project === undefined ? undefined : projectRouteNavigation(catalog, project.route);
  const activeRouteFeedback = feedback?.route;
  const activeWorkspaceRoute = workspace?.route;
  const showEditor = useAppSelector(selectEditorShown) && project !== undefined;
  const routeBanner =
    activeRouteNavigation === undefined
      ? null
      : (routeBannerArtwork[activeRouteNavigation.routeKey] ?? null);
  const repairIssue = evaluation?.route.issue;
  // A running draft holds the workspace on the Draft panel.
  const drafting = useAppSelector((state) => state.draftSession.run.kind === 'running');
  const showFindings =
    repairIssue === undefined || workspace === undefined || drafting
      ? undefined
      : () => dispatch(findingSelected(nextRepairSelection(repairIssue, workspace.focusByOwner)));

  if (workspace !== undefined && activeRouteNavigation === undefined) {
    throw new Error(`Editor navigation references unavailable route ${workspace.route.routeKey}`);
  }

  const notices = <NoticeArea communityEvents={communityEvents} releaseUpdates={releaseUpdates} />;

  return (
    <LoadoutPresetsContext.Provider value={loadoutPresets ?? null}>
      <FindingTargetScope
        {...(workspace === undefined ? {} : { authoringReadiness: workspace.authoringReadiness })}
        findings={workspace?.findingsByRepairTarget}
        labels={findingLabels}
        walkStop={workspace?.walkStop}
      >
        <main className="app-shell" data-view={showEditor ? 'editor' : 'home'}>
          {showEditor &&
          activeRouteFeedback !== undefined &&
          activeRouteNavigation !== undefined ? (
            <EditorHeader
              banner={
                routeBanner === null
                  ? null
                  : { routeKey: activeRouteNavigation.routeKey, url: routeBanner }
              }
              gameStatus={gameStatus}
              name={project.name}
              onShowFindings={showFindings}
              operations={projectOperations}
              readiness={activeRouteFeedback.status}
              {...(repairIssue === undefined || workspace === undefined
                ? {}
                : {
                    repair: (
                      <ProjectFindings
                        catalog={catalog}
                        focusByOwner={workspace.focusByOwner}
                        issue={repairIssue}
                        labels={findingLabels}
                        // The plan's findings beyond those of the repair shown.
                        otherFindings={Math.max(
                          0,
                          (evaluation?.findings.length ?? 0) - repairIssue.reasons.length,
                        )}
                        route={workspace.route}
                      />
                    ),
                  })}
              {...(activeWorkspaceRoute?.runModifiers.startPointBlock === undefined
                ? {}
                : { startPointBlock: activeWorkspaceRoute.runModifiers.startPointBlock })}
            />
          ) : null}

          {/* Notices sit under the screen's own header: the editor's here, Home's in Home. */}
          {showEditor ? notices : null}

          {showEditor ? null : (
            <HomeScreen
              notices={notices}
              bugReport={bugReport}
              buildIdentity={buildIdentity}
              catalog={catalog}
              catalogSummary={catalogSummary}
              communityEvents={communityEvents}
              gameStatus={gameStatus}
              operations={projectOperations}
              planCatalog={planCatalog}
              recording={recording}
              releaseUpdates={releaseUpdates}
              routes={editorNavigation.routes.values}
              slotRebuild={slotRebuild}
              tab={view.kind === 'home' ? view.tab : 'library'}
              {...(whatsNew === undefined || whatsNew.entries.length === 0
                ? {}
                : { onShowWhatsNew: () => setWhatsNewShown('all') })}
            />
          )}

          {showEditor &&
            evaluation !== undefined &&
            workspace !== undefined &&
            activeRouteNavigation !== undefined &&
            activeRouteFeedback !== undefined &&
            activeWorkspaceRoute !== undefined && (
              <WorkspaceStageContext.Provider value={workspace.stage}>
                <RouteWorkspace
                  catalog={catalog}
                  draftRun={draftRun}
                  feedback={activeRouteFeedback}
                  interactions={workspace.interactions}
                  navigation={activeRouteNavigation}
                  {...(navigationPinPreference === undefined ? {} : { navigationPinPreference })}
                  {...(biomeRailPinPreference === undefined ? {} : { biomeRailPinPreference })}
                  project={project}
                  projectEvaluation={evaluation}
                  workspace={workspace}
                  workspaceRoute={activeWorkspaceRoute}
                />
              </WorkspaceStageContext.Provider>
            )}

          {!showEditor || stagedEdit === null || workspace === undefined ? null : (
            <StagedEditDialog staged={stagedEdit} workspace={workspace} />
          )}
          {!showEditor ||
          traitDialogTarget === null ||
          workspace === undefined ||
          stagedEdit !== null ? null : (
            <TraitOfferDialog
              findings={workspace.traitDialogFindings(traitDialogTarget)}
              interactions={workspace.interactions}
              key={semanticAddressKey(traitDialogTarget)}
              target={traitDialogTarget}
            />
          )}
          {!showEditor ||
          levelResolutionDialogTarget === null ||
          workspace === undefined ||
          stagedEdit !== null ? null : (
            <PomResolutionDialog
              interactions={workspace.interactions}
              key={semanticAddressKey(levelResolutionDialogTarget)}
              target={levelResolutionDialogTarget}
            />
          )}
          {!showEditor || workspace === undefined ? null : (
            <RemovedActionsNotice catalog={catalog} workspace={workspace} />
          )}
          {closeRequest === undefined ? null : <CloseConfirmDialog controller={closeRequest} />}
          {whatsNew === undefined || whatsNewShown === null ? null : (
            <WhatsNewDialog
              entries={whatsNewShown === 'all' ? whatsNew.entries : whatsNew.unseen}
              onClose={() => setWhatsNewShown(null)}
            />
          )}
          <HintLayer />
        </main>
      </FindingTargetScope>
    </LoadoutPresetsContext.Provider>
  );
}
