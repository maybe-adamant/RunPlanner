import {
  createHubDecisionAddress,
  createHubSlotAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createRoomActionAddress,
  createTargetAddress,
  createTraitOfferAddress,
  decodeProjectDocument,
  effectiveRewardAt,
  encodeProjectDocument,
  roomActionKey,
  semanticAddressKey,
  type ProjectCommand,
} from '@run-planner/engine/authored-project';
import {
  createPreparedProjectCandidateSession,
  settleProjectEdits,
  simulateProject,
  simulateProjectAssembly,
} from '@run-planner/engine/simulation';
import {
  createApplication,
  type ApplicationEvaluationEvent,
  type PlannerApplication,
} from '@planner/composition/createApplication';
import {
  authoredProjectCommandDispatched,
  authoredProjectReplaced,
  authoredProjectUndoRequested,
} from '@planner/state/projectWorkspaceSlice';
import {
  createGoldenFGHIProject,
  goldenGBiome,
  goldenGOccurrenceId,
  goldenGStartId,
} from '@run-planner/test-fixtures/underworld';
import { loadSurfaceNOPQProject, nBiome } from '@run-planner/test-fixtures/surface';
import { writeFileSync } from 'node:fs';
import performanceSnapshotContract from './performance-snapshot-contract.json';
import { hubVisitActions } from '@run-planner/test-fixtures/shared';

export const performanceSnapshotFormat = performanceSnapshotContract.format;
export const performanceSnapshotSampleCount = performanceSnapshotContract.sampleCount;
export const performanceProductTargetsMs = Object.freeze(performanceSnapshotContract.targetsMs);

export const performanceMetricNames = Object.freeze(performanceSnapshotContract.metrics);

export type PerformanceMetricName = (typeof performanceMetricNames)[number];
export type PerformanceRoute = 'underworld' | 'surface';

export interface TimedPerformanceSample {
  readonly durationMs: number;
  readonly events: readonly ApplicationEvaluationEvent[];
  readonly result: unknown;
}

export interface RoutePerformanceSamples {
  readonly project:
    ReturnType<typeof createGoldenFGHIProject> | ReturnType<typeof loadSurfaceNOPQProject>;
  readonly baseline: unknown;
  readonly rebuilds: readonly TimedPerformanceSample[];
  readonly candidates: readonly TimedPerformanceSample[];
  readonly edits: readonly TimedPerformanceSample[];
  readonly undos: readonly TimedPerformanceSample[];
}

/** Staging a boon's collect and binding its trait offer on the staged edit, as its popup opens. */
export interface StagedTraitOfferSample extends TimedPerformanceSample {
  readonly result: { readonly kind: string };
}

export interface RawPerformanceSnapshot {
  readonly format: typeof performanceSnapshotFormat;
  readonly sampleCount: typeof performanceSnapshotSampleCount;
  readonly targetsMs: typeof performanceProductTargetsMs;
  readonly metrics: Readonly<Record<PerformanceMetricName, number>>;
}

interface RouteDefinition {
  readonly createProject: () => RoutePerformanceSamples['project'];
  readonly prepareCandidate: (application: PlannerApplication) => () => unknown;
  readonly applyEdit: (application: PlannerApplication) => void;
}

interface ObservedApplication {
  readonly application: PlannerApplication;
  readonly events: ApplicationEvaluationEvent[];
}

function measure<T>(operation: () => T): { readonly durationMs: number; readonly result: T } {
  const started = performance.now();
  const result = operation();
  return Object.freeze({ durationMs: performance.now() - started, result });
}

function medianDuration(samples: readonly TimedPerformanceSample[]): number {
  const orderedDurations = samples.map(({ durationMs }) => durationMs).sort((a, b) => a - b);
  return orderedDurations[Math.floor(orderedDurations.length / 2)]!;
}

function observedApplication(): ObservedApplication {
  const events: ApplicationEvaluationEvent[] = [];
  return {
    application: createApplication({ observeEvaluationWork: (event) => events.push(event) }),
    events,
  };
}

function currentWorkspace(application: PlannerApplication) {
  const workspace = application.store.getState().projectWorkspace;
  if (workspace.kind !== 'openProject') throw new Error('expected an open project');
  return workspace;
}

function snapshotEvents(
  events: readonly ApplicationEvaluationEvent[],
): readonly ApplicationEvaluationEvent[] {
  return Object.freeze([...events]);
}

const routeDefinitions: Readonly<Record<PerformanceRoute, RouteDefinition>> = Object.freeze({
  underworld: {
    createProject: createGoldenFGHIProject,
    prepareCandidate: (application) => {
      const target = createTargetAddress(
        goldenGBiome,
        { kind: 'occurrence', occurrenceId: goldenGStartId },
        'exit1',
      );
      const workspace = application.selectStructuredWorkspace(application.store.getState());
      if (workspace === undefined) throw new Error('workspace projection is unavailable');
      const roomCandidates = workspace.interactions.rooms.get(semanticAddressKey(target));
      if (roomCandidates === undefined) {
        throw new Error('G cold room-candidate interaction is missing');
      }
      return () => roomCandidates.load();
    },
    applyEdit: (application) => {
      application.store.dispatch(
        authoredProjectCommandDispatched({
          kind: 'ReplaceOccurrenceRoom',
          occurrence: createOccurrenceAddress(goldenGBiome, goldenGOccurrenceId(1, 1)),
          gameName: 'G_Combat02',
        }),
      );
    },
  },
  surface: {
    createProject: loadSurfaceNOPQProject,
    prepareCandidate: (application) => {
      const hubSlot = createHubSlotAddress(nBiome, 'hub', 'miniBoss02');
      const workspace = application.selectStructuredWorkspace(application.store.getState());
      if (workspace === undefined) throw new Error('workspace projection is unavailable');
      const hubCandidates = workspace.interactions.hubSlots.get(semanticAddressKey(hubSlot));
      if (hubCandidates === undefined || hubCandidates.selected) {
        throw new Error('N cold Hub-slot candidate interaction is missing');
      }
      return () => hubCandidates.beginOpeningAttempt().load();
    },
    applyEdit: (application) => {
      application.store.dispatch(
        authoredProjectCommandDispatched({
          hub: createHubDecisionAddress(nBiome, 'hub'),
          actions: hubVisitActions([
            'combat02',
            'combat01',
            'combat03',
            'combat05',
            'combat09',
            'combat10',
          ]),
          kind: 'ReplaceHubActionOrder',
        }),
      );
    },
  },
});

function runFullRebuildSamples(definition: RouteDefinition): {
  readonly project: RoutePerformanceSamples['project'];
  readonly baseline: unknown;
  readonly rebuilds: readonly TimedPerformanceSample[];
} {
  const { application, events } = observedApplication();
  const project = definition.createProject();
  application.store.dispatch(authoredProjectReplaced(project));
  const baseline = currentWorkspace(application).assembly.evaluation;
  events.length = 0;
  // A fresh decode shares no biome plan with a cached simulation, so each rebuild is cold.
  const freshProject = () =>
    decodeProjectDocument(
      JSON.parse(encodeProjectDocument(project)) as unknown,
      application.catalog,
    );
  simulateProject(application.catalog, freshProject());
  const rebuilds = Object.freeze(
    Array.from({ length: performanceSnapshotSampleCount }, () => {
      const fresh = freshProject();
      const measured = measure(() => simulateProject(application.catalog, fresh));
      return Object.freeze({
        ...measured,
        events: snapshotEvents(events),
      });
    }),
  );
  application.dispose();
  return Object.freeze({ project, baseline, rebuilds });
}

function runCandidateSamples(definition: RouteDefinition): readonly TimedPerformanceSample[] {
  return Object.freeze(
    Array.from({ length: performanceSnapshotSampleCount }, () => {
      const { application, events } = observedApplication();
      const project = definition.createProject();
      application.store.dispatch(authoredProjectReplaced(project));
      events.length = 0;
      const candidateOperation = definition.prepareCandidate(application);
      const candidate = measure(candidateOperation);
      application.dispose();
      return Object.freeze({ ...candidate, events: snapshotEvents(events) });
    }),
  );
}

function runEditSamples(definition: RouteDefinition): readonly TimedPerformanceSample[] {
  return Object.freeze(
    Array.from({ length: performanceSnapshotSampleCount }, () => {
      const { application, events } = observedApplication();
      const project = definition.createProject();
      application.store.dispatch(authoredProjectReplaced(project));
      events.length = 0;
      const edit = measure(() => definition.applyEdit(application));
      const present = currentWorkspace(application).history.present;
      application.dispose();
      return Object.freeze({
        ...edit,
        events: snapshotEvents(events),
        result: Object.freeze({ present, project }),
      });
    }),
  );
}

function runUndoSamples(definition: RouteDefinition): readonly TimedPerformanceSample[] {
  return Object.freeze(
    Array.from({ length: performanceSnapshotSampleCount }, () => {
      const { application, events } = observedApplication();
      const project = definition.createProject();
      application.store.dispatch(authoredProjectReplaced(project));
      const baseline = currentWorkspace(application).assembly.evaluation;
      definition.applyEdit(application);
      events.length = 0;
      const undo = measure(() => application.store.dispatch(authoredProjectUndoRequested()));
      const present = currentWorkspace(application).history.present;
      const evaluation = currentWorkspace(application).assembly.evaluation;
      application.dispose();
      return Object.freeze({
        ...undo,
        events: snapshotEvents(events),
        result: Object.freeze({ present, project, baseline, evaluation }),
      });
    }),
  );
}

/**
 * The Underworld plan with one boon's pickup taken back, then, measured: its
 * collect settled as an unpublished edit and its trait offer read there, the
 * work a Collect click does before its popup shows.
 */
export function runStagedTraitOfferSamples(): readonly StagedTraitOfferSample[] {
  return Object.freeze(
    Array.from({ length: performanceSnapshotSampleCount }, () => {
      const { application, events } = observedApplication();
      application.store.dispatch(authoredProjectReplaced(createGoldenFGHIProject()));
      const published = currentWorkspace(application).assembly;
      const biome = published.project.route.biomes[0]!;
      const biomeAddress = {
        kind: 'biome' as const,
        routeKey: 'Underworld',
        biomeKey: biome.biomeKey,
      };
      // A room whose reward row takes a boon with its trait offer authored.
      const boonOffer = (occurrence: NonNullable<typeof biome.topology>['occurrences'][number]) =>
        effectiveRewardAt(
          occurrence,
          createIncomingRewardAddress(biomeAddress, occurrence.occurrenceId),
        )?.traitOffersByAcquisitionRole.source ?? undefined;
      const room = biome.topology!.occurrences.find(
        (occurrence) =>
          boonOffer(occurrence) !== undefined &&
          occurrence.roomActions.order.some(
            (reference) =>
              reference.kind === 'interactIncomingReward' && reference.acquisitionRole === 'source',
          ),
      )!;
      const offer = boonOffer(room)!;
      const index = room.roomActions.order.findIndex(
        (reference) =>
          reference.kind === 'interactIncomingReward' && reference.acquisitionRole === 'source',
      );
      const reference = room.roomActions.order[index]!;
      const action = createRoomActionAddress(
        biomeAddress,
        room.occurrenceId,
        roomActionKey(reference),
      );
      application.store.dispatch(
        authoredProjectCommandDispatched({ kind: 'RemoveRoomAction', action }),
      );
      const before = currentWorkspace(application).assembly;
      const trait = createTraitOfferAddress(
        createIncomingRewardAddress(biomeAddress, room.occurrenceId),
        'source',
      );
      const collect: ProjectCommand = { kind: 'InsertRoomAction', action, reference, index };
      events.length = 0;
      const sample = measure(() => {
        const staged = settleProjectEdits({
          catalog: application.catalog,
          before,
          commands: [collect],
          evaluate: (project) => simulateProjectAssembly(application.catalog, project),
        });
        if (staged.kind !== 'settled') throw new Error('the collect was refused');
        return createPreparedProjectCandidateSession(application.catalog, staged.assembly).evaluate(
          {
            kind: 'traitOffer',
            trait,
            value: offer,
          },
        );
      });
      if (currentWorkspace(application).assembly !== before)
        throw new Error('staging published an edit');
      application.dispose();
      return Object.freeze({ ...sample, events: snapshotEvents(events) });
    }),
  );
}

export function runPerformanceRoute(route: PerformanceRoute): RoutePerformanceSamples {
  const definition = routeDefinitions[route];
  const rebuild = runFullRebuildSamples(definition);
  return Object.freeze({
    ...rebuild,
    candidates: runCandidateSamples(definition),
    edits: runEditSamples(definition),
    undos: runUndoSamples(definition),
  });
}

export function createRawPerformanceSnapshot(
  routes: Readonly<Record<PerformanceRoute, RoutePerformanceSamples>>,
  stagedTraitOffers: readonly StagedTraitOfferSample[],
): RawPerformanceSnapshot {
  const metrics = {
    'underworld.fullRebuildMs': medianDuration(routes.underworld.rebuilds),
    'underworld.coldCandidateProjectionMs': medianDuration(routes.underworld.candidates),
    'underworld.representativeEditPublicationMs': medianDuration(routes.underworld.edits),
    'underworld.cachedUndoPublicationMs': medianDuration(routes.underworld.undos),
    'surface.fullRebuildMs': medianDuration(routes.surface.rebuilds),
    'surface.coldCandidateProjectionMs': medianDuration(routes.surface.candidates),
    'surface.representativeEditPublicationMs': medianDuration(routes.surface.edits),
    'surface.cachedUndoPublicationMs': medianDuration(routes.surface.undos),
    'underworld.stagedTraitOfferMs': medianDuration(stagedTraitOffers),
  } satisfies Record<PerformanceMetricName, number>;
  return Object.freeze({
    format: performanceSnapshotFormat,
    sampleCount: performanceSnapshotSampleCount,
    targetsMs: performanceProductTargetsMs,
    metrics: Object.freeze(metrics),
  });
}

export function writeRawPerformanceSnapshot(path: string, snapshot: RawPerformanceSnapshot): void {
  writeFileSync(path, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
}
