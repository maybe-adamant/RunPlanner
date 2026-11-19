import type { Catalog, RouteDeclaration } from '../catalog-schema';
import { decodeBiomeState } from './biomeState';
import { assessStartingArcanaGrasp } from './loadout';
import { decodeRunModifiers, encodeRunModifiers } from './run-modifiers';
import { decodePracticeStart, samePracticeStart, type RunStartPoint } from './practice-start';
import { decodePlanEnd, samePlanEnd, type PlanEnd } from './plan-end';
import {
  decodePreviousRuns,
  previousRunsDomain,
  samePreviousRuns,
  type PreviousRuns,
} from './previous-runs';
import { decodeDraftSpec } from './draft-spec';
import { normalizeProjectName, PROJECT_NAME_MAX } from './project-name';
import { decodeAuthoredHexTree } from './traits/hex-tree';
import { decodeBiomeTopology } from './topology/codec';
import { decodeKeepsakeEquipResults } from './keepsake-equip-codec';
import {
  PROJECT_DOCUMENT_SCHEMA_REVISION,
  PROJECT_DOCUMENT_SCHEMA_VERSION,
  type AuthoredBiomePlan,
  type AuthoredRoutePlan,
  type ProjectDocument,
} from './model';
import {
  expectArray,
  expectExactKeys,
  expectRecord,
  expectNonBlankString,
  expectNonNegativeInteger,
  expectString,
  failProjectDocument as fail,
} from './validation';
import { reconcileChaosTopology } from './chaos-gate-reconciliation';
import { resolveRoutePosition } from './route-context';
import { decodeResolvedRewardOffer } from './room-state/decoding/reward-acquisition-codec';

export { ProjectDocumentContractError } from './validation';

// Frozen products this decoder built, with the inputs that determined them.
const decodedProducts = new WeakMap<object, readonly unknown[]>();

function attested(value: unknown, inputs: readonly unknown[]): boolean {
  const recorded =
    typeof value === 'object' && value !== null ? decodedProducts.get(value) : undefined;
  return (
    recorded !== undefined &&
    recorded.length === inputs.length &&
    recorded.every((input, index) => input === inputs[index])
  );
}

/** An already-decoded product for the same inputs is returned as is. */
function reuseDecoded<T extends object>(
  value: unknown,
  inputs: readonly unknown[],
  decode: () => T,
): T {
  if (attested(value, inputs)) return value as T;
  const decoded = decode();
  decodedProducts.set(decoded, inputs);
  return decoded;
}

function decodeBiomePlan(
  value: unknown,
  path: string,
  route: Pick<AuthoredRoutePlan, 'routeKey' | 'itineraryBiomeKeys'>,
  expectedBiomeKey: string,
  catalog: Catalog,
  startingReward: import('../reward-kernel/model').ResolvedRewardOffer | null,
): AuthoredBiomePlan {
  const plan = expectRecord(value, path);

  const layout = catalog.biomeLayouts.byKey[expectedBiomeKey];
  if (layout === undefined) {
    fail(path, `catalog has no authored layout for ${expectedBiomeKey}`);
  }

  const biomeKey = expectString(plan.biomeKey, `${path}.biomeKey`);
  if (biomeKey !== expectedBiomeKey) {
    fail(`${path}.biomeKey`, `expected contiguous biome ${expectedBiomeKey}`);
  }

  expectExactKeys(plan, ['biomeKey', 'state', 'topology', 'echoKeepsakeReplayResults'], path);
  const topology =
    plan.topology === null
      ? null
      : decodeBiomeTopology(
          plan.topology,
          catalog,
          layout,
          resolveRoutePosition(catalog, route, expectedBiomeKey),
          startingReward,
          `${path}.topology`,
        );
  return Object.freeze({
    biomeKey,
    state: decodeBiomeState(plan.state, layout, `${path}.state`),
    topology,
    ...(plan.echoKeepsakeReplayResults === undefined
      ? {}
      : {
          echoKeepsakeReplayResults: (() => {
            const results = decodeKeepsakeEquipResults(
              plan.echoKeepsakeReplayResults,
              `${path}.echoKeepsakeReplayResults`,
              catalog,
            );
            if ('jeweledPom' in results && results.jeweledPom !== undefined)
              fail(`${path}.echoKeepsakeReplayResults.jeweledPom`, 'is not supported');
            return results;
          })(),
        }),
  });
}

function decodeRoutePlan(
  value: unknown,
  path: string,
  route: RouteDeclaration,
  catalog: Catalog,
): AuthoredRoutePlan {
  const arcanaCards = catalog.arcanaCards;
  const fearVows = catalog.fearVows;
  const plan = expectRecord(value, path);
  expectExactKeys(
    plan,
    [
      'routeKey',
      'itineraryBiomeKeys',
      'loadout',
      'resourcePlacements',
      ...('practiceStart' in plan ? ['practiceStart'] : []),
      ...('planEnd' in plan ? ['planEnd'] : []),
      ...('previousRuns' in plan ? ['previousRuns'] : []),
      'draft',
      'biomes',
    ],
    path,
  );

  const routeKey = expectString(plan.routeKey, `${path}.routeKey`);
  if (routeKey !== route.key) {
    fail(`${path}.routeKey`, `expected ${route.key}, received ${routeKey}`);
  }
  const itineraryBiomeKeys = expectArray(plan.itineraryBiomeKeys, `${path}.itineraryBiomeKeys`).map(
    (value, index) => expectString(value, `${path}.itineraryBiomeKeys[${index}]`),
  );
  if (itineraryBiomeKeys.length === 0) fail(`${path}.itineraryBiomeKeys`, 'must not be empty');
  if (itineraryBiomeKeys.length > 4) fail(`${path}.itineraryBiomeKeys`, 'exceeds supported bounds');
  const itinerarySet = new Set<string>();
  for (const [index, biomeKey] of itineraryBiomeKeys.entries()) {
    if (catalog.biomes.byKey[biomeKey] === undefined)
      fail(`${path}.itineraryBiomeKeys[${index}]`, `unknown biome ${biomeKey}`);
    if (itinerarySet.has(biomeKey))
      fail(`${path}.itineraryBiomeKeys[${index}]`, `duplicates biome ${biomeKey}`);
    itinerarySet.add(biomeKey);
  }
  if (
    route.key !== 'Dream' &&
    (itineraryBiomeKeys.length !== route.biomeKeys.length ||
      itineraryBiomeKeys.some((biomeKey, index) => biomeKey !== route.biomeKeys[index]))
  )
    fail(`${path}.itineraryBiomeKeys`, 'must equal the route preset declaration');
  const routeContext = Object.freeze({
    routeKey,
    itineraryBiomeKeys: Object.freeze(itineraryBiomeKeys),
  });
  const rawResources = expectRecord(plan.resourcePlacements, `${path}.resourcePlacements`);
  expectExactKeys(
    rawResources,
    ['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'],
    `${path}.resourcePlacements`,
  );

  const loadout = expectRecord(plan.loadout, `${path}.loadout`);
  expectExactKeys(
    loadout,
    [
      'weaponKey',
      'aspectKey',
      'startingReward',
      'manualArcanaKeys',
      'fearRanks',
      'startingKeepsakeKey',
      'familiarKey',
      'keepsakeEquipResults',
      ...(loadout.aspectHexTree === undefined ? [] : ['aspectHexTree']),
      ...('runModifiers' in loadout ? ['runModifiers'] : []),
    ],
    `${path}.loadout`,
  );
  const freshProfile = route.initialProfile.kind === 'freshFile';
  // A fresh profile's actual Staff, keepsake absence and zero progression are
  // fixed profile facts rather than authored selections.
  const fixedAbsent = (field: string): null => {
    if (loadout[field] !== null)
      fail(`${path}.loadout.${field}`, 'must be null for a fresh profile');
    return null;
  };
  const weaponKey = freshProfile
    ? fixedAbsent('weaponKey')
    : expectString(loadout.weaponKey, `${path}.loadout.weaponKey`);
  const aspectKey = freshProfile
    ? fixedAbsent('aspectKey')
    : expectString(loadout.aspectKey, `${path}.loadout.aspectKey`);
  const startingReward =
    loadout.startingReward === null
      ? null
      : reuseDecoded(loadout.startingReward, [catalog], () =>
          decodeResolvedRewardOffer(
            loadout.startingReward,
            catalog,
            `${path}.loadout.startingReward`,
          ),
        );
  if (
    startingReward !== null &&
    !catalog.runStartReward.incomingReward.allowedRewardTypes.includes(startingReward.rewardType)
  ) {
    fail(`${path}.loadout.startingReward.rewardType`, 'is not allowed by the run-start binding');
  }
  if (freshProfile && startingReward !== null)
    fail(`${path}.loadout.startingReward`, 'must be null for a fresh profile');
  const startingKeepsakeKey = freshProfile
    ? fixedAbsent('startingKeepsakeKey')
    : expectString(loadout.startingKeepsakeKey, `${path}.loadout.startingKeepsakeKey`);
  if (startingKeepsakeKey !== null && catalog.keepsakes.byKey[startingKeepsakeKey] === undefined)
    fail(`${path}.loadout.startingKeepsakeKey`, `unknown keepsake ${startingKeepsakeKey}`);
  const familiarKey = freshProfile
    ? fixedAbsent('familiarKey')
    : expectString(loadout.familiarKey, `${path}.loadout.familiarKey`);
  if (familiarKey !== null && catalog.familiars.byKey[familiarKey] === undefined)
    fail(`${path}.loadout.familiarKey`, `unknown familiar ${familiarKey}`);
  if (freshProfile && loadout.keepsakeEquipResults !== undefined)
    fail(`${path}.loadout.keepsakeEquipResults`, 'is not supported by a fresh profile');
  if (weaponKey !== null && aspectKey !== null) {
    const weapon = catalog.weapons.byKey[weaponKey];
    if (weapon === undefined) fail(`${path}.loadout.weaponKey`, `unknown weapon ${weaponKey}`);
    if (!weapon.aspectKeys.includes(aspectKey)) {
      fail(`${path}.loadout.aspectKey`, `${aspectKey} does not belong to ${weaponKey}`);
    }
  }
  const manualArcanaKeys = expectArray(
    loadout.manualArcanaKeys,
    `${path}.loadout.manualArcanaKeys`,
  ).map((value, index) => expectString(value, `${path}.loadout.manualArcanaKeys[${index}]`));
  const manualSet = new Set<string>();
  for (const [index, key] of manualArcanaKeys.entries()) {
    const card = arcanaCards.byKey[key];
    if (card === undefined)
      fail(`${path}.loadout.manualArcanaKeys[${index}]`, `unknown Arcana ${key}`);
    if (card.activation.kind !== 'manual')
      fail(`${path}.loadout.manualArcanaKeys[${index}]`, `${key} is automatic`);
    if (manualSet.has(key)) fail(`${path}.loadout.manualArcanaKeys[${index}]`, `duplicates ${key}`);
    manualSet.add(key);
  }
  const canonicalManualArcanaKeys = arcanaCards.values
    .filter((card) => manualSet.has(card.key))
    .map((card) => card.key);
  const fearRanksRecord = expectRecord(loadout.fearRanks, `${path}.loadout.fearRanks`);
  expectExactKeys(
    fearRanksRecord,
    fearVows.values.map((vow) => vow.key),
    `${path}.loadout.fearRanks`,
  );
  const fearRanks: Record<string, number> = {};
  for (const vow of fearVows.values) {
    const rank = fearRanksRecord[vow.key];
    if (
      !Number.isInteger(rank) ||
      typeof rank !== 'number' ||
      rank < 0 ||
      rank > vow.incrementalFear.length
    )
      fail(
        `${path}.loadout.fearRanks.${vow.key}`,
        `must be an integer from 0 through ${vow.incrementalFear.length}`,
      );
    fearRanks[vow.key] = rank;
  }
  if (freshProfile && canonicalManualArcanaKeys.length > 0)
    fail(`${path}.loadout.manualArcanaKeys`, 'must be empty for a fresh profile');
  if (freshProfile) {
    const ranked = fearVows.values.find((vow) => fearRanks[vow.key] !== 0);
    if (ranked !== undefined)
      fail(`${path}.loadout.fearRanks.${ranked.key}`, 'must be 0 for a fresh profile');
  }
  const grasp = assessStartingArcanaGrasp(catalog, canonicalManualArcanaKeys, fearRanks);
  if (!grasp.legal) {
    fail(
      `${path}.loadout.manualArcanaKeys`,
      `cost ${grasp.cost} exceeds starting Grasp capacity ${grasp.capacity}`,
    );
  }

  const isSeleneAspect =
    aspectKey !== null &&
    catalog.aspects.byKey[aspectKey]?.startingTrait?.traitKey === 'SpellMoonBeamTrait';
  const hasAspectHexTree = 'aspectHexTree' in loadout;
  const aspectHexTree = isSeleneAspect
    ? hasAspectHexTree
      ? decodeAuthoredHexTree(
          loadout.aspectHexTree,
          catalog,
          'SpellMoonBeamTrait',
          `${path}.loadout.aspectHexTree`,
        )
      : fail(`${path}.loadout.aspectHexTree`, 'is required for Aspect of Selene')
    : hasAspectHexTree
      ? fail(`${path}.loadout.aspectHexTree`, 'is supported only for Aspect of Selene')
      : undefined;

  const rawBiomes = expectArray(plan.biomes, `${path}.biomes`);
  if (rawBiomes.length > itineraryBiomeKeys.length) {
    fail(`${path}.biomes`, `exceeds the ${itineraryBiomeKeys.length}-biome itinerary`);
  }

  const biomes = rawBiomes.map((biome, index) => {
    const expectedBiomeKey = itineraryBiomeKeys[index];
    if (expectedBiomeKey === undefined) {
      fail(`${path}.biomes[${index}]`, 'has no matching route biome');
    }
    return reuseDecoded(
      biome,
      [catalog, startingReward, routeKey, JSON.stringify(itineraryBiomeKeys), expectedBiomeKey],
      () =>
        decodeBiomePlan(
          biome,
          `${path}.biomes[${index}]`,
          routeContext,
          expectedBiomeKey,
          catalog,
          startingReward,
        ),
    );
  });
  const decodedResourcePlacements = Object.freeze(
    Object.fromEntries(
      (['Pickaxe', 'Exorcism', 'Shovel', 'Fishing'] as const).map((family) => {
        const value = rawResources[family];
        if (value === null) return [family, null];
        const placement = expectRecord(value, `${path}.resourcePlacements.${family}`);
        expectExactKeys(
          placement,
          ['biomeKey', 'occurrenceId'],
          `${path}.resourcePlacements.${family}`,
        );
        const biomeKey = expectString(
          placement.biomeKey,
          `${path}.resourcePlacements.${family}.biomeKey`,
        );
        const occurrenceId = expectString(
          placement.occurrenceId,
          `${path}.resourcePlacements.${family}.occurrenceId`,
        ) as import('./model').OccurrenceId;
        const biome = biomes.find((candidate) => candidate.biomeKey === biomeKey);
        if (
          biome === undefined ||
          !(biome.topology?.occurrences ?? []).some(
            (candidate) => candidate.occurrenceId === occurrenceId,
          )
        )
          fail(`${path}.resourcePlacements.${family}`, 'must target an existing occurrence');
        return [family, Object.freeze({ biomeKey, occurrenceId })];
      }),
    ) as import('./model').ResourcePlacements,
  );

  const resourcePlacements = reuseDecoded(rawResources, [catalog], () => decodedResourcePlacements);

  const runModifiers =
    'runModifiers' in loadout
      ? encodeRunModifiers(decodeRunModifiers(loadout.runModifiers, `${path}.loadout.runModifiers`))
      : undefined;

  const decodedLoadout = reuseDecoded(loadout, [catalog, route], () =>
    Object.freeze({
      weaponKey,
      aspectKey,
      startingReward,
      manualArcanaKeys: Object.freeze(canonicalManualArcanaKeys),
      fearRanks: Object.freeze(fearRanks),
      startingKeepsakeKey,
      familiarKey,
      ...(runModifiers === undefined ? {} : { runModifiers }),
      ...(loadout.keepsakeEquipResults === undefined
        ? {}
        : {
            keepsakeEquipResults: decodeKeepsakeEquipResults(
              loadout.keepsakeEquipResults,
              `${path}.loadout.keepsakeEquipResults`,
              catalog,
            ),
          }),
      ...(aspectHexTree === undefined ? {} : { aspectHexTree }),
    }),
  );
  const itinerary = reuseDecoded(plan.itineraryBiomeKeys, [catalog, route], () =>
    Object.freeze(itineraryBiomeKeys),
  );
  // A malformed start point heals to absent, like a malformed run modifier.
  const healedStart = decodePracticeStart(plan.practiceStart);
  const practiceStart =
    Object.isFrozen(plan.practiceStart) &&
    samePracticeStart(plan.practiceStart as RunStartPoint, healedStart)
      ? (plan.practiceStart as RunStartPoint | undefined)
      : healedStart;
  const decodedPlanEnd =
    plan.planEnd === undefined ? undefined : decodePlanEnd(plan.planEnd, `${path}.planEnd`, biomes);
  const planEnd =
    Object.isFrozen(plan.planEnd) && samePlanEnd(plan.planEnd as PlanEnd, decodedPlanEnd)
      ? (plan.planEnd as PlanEnd | undefined)
      : decodedPlanEnd;
  const decodedPreviousRuns =
    plan.previousRuns === undefined
      ? undefined
      : decodePreviousRuns(
          plan.previousRuns,
          `${path}.previousRuns`,
          previousRunsDomain(catalog, routeContext),
        );
  const previousRuns =
    Object.isFrozen(plan.previousRuns) &&
    samePreviousRuns(plan.previousRuns as PreviousRuns, decodedPreviousRuns)
      ? (plan.previousRuns as PreviousRuns | undefined)
      : decodedPreviousRuns;
  const draft = reuseDecoded(plan.draft, [catalog, route], () =>
    decodeDraftSpec(plan.draft, catalog, route.key),
  );
  const previous = attested(plan, [catalog, route])
    ? (plan as unknown as AuthoredRoutePlan)
    : undefined;
  if (
    previous !== undefined &&
    previous.itineraryBiomeKeys === itinerary &&
    previous.resourcePlacements === resourcePlacements &&
    previous.loadout === decodedLoadout &&
    previous.practiceStart === practiceStart &&
    previous.planEnd === planEnd &&
    previous.previousRuns === previousRuns &&
    previous.draft === draft &&
    previous.biomes.length === biomes.length &&
    previous.biomes.every((biome, index) => biome === biomes[index])
  )
    return previous;
  const decoded: AuthoredRoutePlan = Object.freeze({
    routeKey,
    itineraryBiomeKeys: itinerary,
    resourcePlacements,
    loadout: decodedLoadout,
    ...(practiceStart === undefined ? {} : { practiceStart }),
    ...(planEnd === undefined ? {} : { planEnd }),
    ...(previousRuns === undefined ? {} : { previousRuns }),
    draft,
    biomes: Object.freeze(biomes),
  });
  decodedProducts.set(decoded, [catalog, route]);
  return decoded;
}

export function decodeProjectDocument(value: unknown, catalog: Catalog): ProjectDocument {
  const document = expectRecord(value, '$');
  expectExactKeys(
    document,
    ['schemaVersion', 'schemaRevision', 'projectId', 'name', 'catalogVersion', 'route'],
    '$',
  );

  if (document.schemaVersion !== PROJECT_DOCUMENT_SCHEMA_VERSION) {
    fail(
      '$.schemaVersion',
      `expected ${PROJECT_DOCUMENT_SCHEMA_VERSION}, received ${String(document.schemaVersion)}`,
    );
  }
  // An absent revision is 0; an earlier revision of the current major loads as is.
  if (document.schemaRevision !== undefined) {
    const revision = expectNonNegativeInteger(document.schemaRevision, '$.schemaRevision');
    if (revision > PROJECT_DOCUMENT_SCHEMA_REVISION) {
      fail(
        '$.schemaRevision',
        `expected at most ${PROJECT_DOCUMENT_SCHEMA_REVISION}, received ${revision}`,
      );
    }
  }

  const projectId = expectNonBlankString(document.projectId, '$.projectId');
  const name = expectString(document.name, '$.name');
  if (normalizeProjectName(name) !== name)
    fail('$.name', `must be a trimmed, non-blank name of at most ${PROJECT_NAME_MAX} characters`);
  const catalogVersion = expectString(document.catalogVersion, '$.catalogVersion');
  if (catalogVersion !== catalog.version) {
    fail(
      '$.catalogVersion',
      `expected compatible catalog ${catalog.version}, received ${catalogVersion}`,
    );
  }

  const rawRoute = expectRecord(document.route, '$.route');
  const routeKey = expectString(rawRoute.routeKey, '$.route.routeKey');
  const route = catalog.routes.byKey[routeKey];
  if (route === undefined) fail('$.route.routeKey', `unknown route ${routeKey}`);
  const decodedRoute = decodeRoutePlan(rawRoute, '$.route', route, catalog);

  return Object.freeze({
    schemaVersion: PROJECT_DOCUMENT_SCHEMA_VERSION,
    projectId,
    name,
    catalogVersion,
    route: decodedRoute,
  });
}

export function parseProjectDocument(json: string, catalog: Catalog): ProjectDocument {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    fail('$', 'must be valid JSON');
  }
  const decoded = decodeProjectDocument(value, catalog);
  const reconciled = reconcileChaosTopology(decoded, catalog);
  return reconciled === decoded ? decoded : decodeProjectDocument(reconciled, catalog);
}

/** Stamps the current major and, when not 0, the current revision. */
export function encodeProjectDocument(document: ProjectDocument): string {
  const { schemaVersion, ...rest } = document;
  const stamped =
    PROJECT_DOCUMENT_SCHEMA_REVISION === 0
      ? document
      : { schemaVersion, schemaRevision: PROJECT_DOCUMENT_SCHEMA_REVISION, ...rest };
  return `${JSON.stringify(stamped, null, 2)}\n`;
}
