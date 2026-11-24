import type {
  CatalogCollection,
  DoorPreviewArrow,
  ExitBehavior,
  ExitDoorPreview,
  ExitCompatibilityPolicy,
  ExitTypeDeclaration,
  RoomStructuralTag,
} from '@run-planner/engine/catalog-schema';
import type { RawExitTypeDeclaration } from '../declarations';

import { createCollection, requireBoolean, requireNonEmpty } from './common';
import { fail } from './errors';

const structuralTags = new Set<RoomStructuralTag>(['Indoor', 'Outdoor']);

function requireStructuralTag(value: RoomStructuralTag, path: string): RoomStructuralTag {
  if (!structuralTags.has(value)) {
    fail(path, `unknown structural tag ${String(value)}`);
  }
  return value;
}

export function normalizeExitTypes(
  rawExitTypes: readonly RawExitTypeDeclaration[],
  policies: CatalogCollection<ExitCompatibilityPolicy>,
): CatalogCollection<ExitTypeDeclaration> {
  const exitTypes = rawExitTypes.map((exitType, index): ExitTypeDeclaration => {
    const path = `exitTypes[${index}]`;
    const key = requireNonEmpty(exitType.key, `${path}.key`);
    const compatibilityPolicyKey = requireNonEmpty(
      exitType.compatibilityPolicyKey,
      `${path}.compatibilityPolicyKey`,
    );
    if (policies.byKey[compatibilityPolicyKey] === undefined) {
      fail(
        `${path}.compatibilityPolicyKey`,
        `unknown exit compatibility policy ${compatibilityPolicyKey}`,
      );
    }
    const behavior = normalizeExitBehavior(exitType.behavior, `${path}.behavior`);
    const allowReroll = requireBoolean(exitType.allowReroll, `${path}.allowReroll`);
    const preview = normalizeExitDoorPreview(exitType.preview, `${path}.preview`);
    // A door the editor treats as hidden is one the game draws no preview on.
    if (behavior.rewardPreview === 'hidden' && !preview.hiddenInGame)
      fail(`${path}.preview.hiddenInGame`, 'a hidden reward preview must be hidden in game');
    return Object.freeze({
      key,
      compatibilityPolicyKey,
      behavior,
      allowReroll,
      preview,
      ...(exitType.spawnedObstacleName === undefined
        ? {}
        : {
            spawnedObstacleName: requireNonEmpty(
              exitType.spawnedObstacleName,
              `${path}.spawnedObstacleName`,
            ),
          }),
    });
  });
  return createCollection(exitTypes, 'exitTypes', (exitType) => exitType.key, 'key');
}

const doorPreviewArrows = new Set<DoorPreviewArrow>(['ahead', 'up', 'down']);

export function requireDoorPreviewArrow(value: DoorPreviewArrow, path: string): DoorPreviewArrow {
  if (!doorPreviewArrows.has(value)) fail(path, `unknown door preview arrow ${String(value)}`);
  return value;
}

function normalizeExitDoorPreview(
  raw: { readonly hiddenInGame?: true; readonly defaultArrow?: DoorPreviewArrow } | undefined,
  path: string,
): ExitDoorPreview {
  if (raw?.hiddenInGame !== undefined && (raw.hiddenInGame as unknown) !== true)
    fail(`${path}.hiddenInGame`, 'may only declare a hidden preview');
  return Object.freeze({
    hiddenInGame: raw?.hiddenInGame === true,
    ...(raw?.defaultArrow === undefined
      ? {}
      : { defaultArrow: requireDoorPreviewArrow(raw.defaultArrow, `${path}.defaultArrow`) }),
  });
}

function normalizeExitBehavior(raw: ExitBehavior | undefined, path: string): ExitBehavior {
  if (raw === undefined) {
    return Object.freeze({ kind: 'playerSelected', rewardPreview: 'visible' });
  }
  if (raw.kind === 'playerSelected') {
    if (raw.rewardPreview !== 'visible' && raw.rewardPreview !== 'hidden') {
      fail(`${path}.rewardPreview`, `unknown reward preview ${String(raw.rewardPreview)}`);
    }
    return Object.freeze({ kind: 'playerSelected', rewardPreview: raw.rewardPreview });
  }
  if (raw.kind === 'automaticHostContinuation') {
    if (raw.rewardPreview !== 'hidden') {
      fail(`${path}.rewardPreview`, 'automatic host continuations must hide reward preview');
    }
    return Object.freeze({ kind: 'automaticHostContinuation', rewardPreview: 'hidden' });
  }
  fail(`${path}.kind`, `unknown exit behavior ${String((raw as { kind?: unknown }).kind)}`);
}

export function normalizeExitCompatibilityPolicies(
  rawPolicies: readonly ExitCompatibilityPolicy[],
): CatalogCollection<ExitCompatibilityPolicy> {
  const policies = rawPolicies.map((policy, index): ExitCompatibilityPolicy => {
    const path = `exitCompatibilityPolicies[${index}]`;
    const key = requireNonEmpty(policy.key, `${path}.key`);
    const receivedKind: unknown = (policy as { readonly kind?: unknown }).kind;
    if (policy.kind === 'unconstrained') {
      return Object.freeze({ key, kind: 'unconstrained' });
    }
    if (policy.kind === 'targetHasTag') {
      return Object.freeze({
        key,
        kind: 'targetHasTag',
        targetTag: requireStructuralTag(policy.targetTag, `${path}.targetTag`),
      });
    }
    if (policy.kind === 'sourceTagRequiresTargetTag') {
      return Object.freeze({
        key,
        kind: 'sourceTagRequiresTargetTag',
        sourceTag: requireStructuralTag(policy.sourceTag, `${path}.sourceTag`),
        targetTag: requireStructuralTag(policy.targetTag, `${path}.targetTag`),
      });
    }
    fail(`${path}.kind`, `unknown exit compatibility policy ${String(receivedKind)}`);
  });

  return createCollection(policies, 'exitCompatibilityPolicies', (policy) => policy.key, 'key');
}
