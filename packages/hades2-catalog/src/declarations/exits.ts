import type { ExitCompatibilityPolicy } from '@run-planner/engine/catalog-schema';
import type { RawExitTypeDeclaration } from './exits-types';

export const exitCompatibilityPolicies = [
  {
    key: 'Unconstrained',
    kind: 'unconstrained',
  },
  {
    key: 'TargetOutdoor',
    kind: 'targetHasTag',
    targetTag: 'Outdoor',
  },
  {
    key: 'OutdoorSourceTargetsIndoor',
    kind: 'sourceTagRequiresTargetTag',
    sourceTag: 'Outdoor',
    targetTag: 'Indoor',
  },
] as const satisfies readonly ExitCompatibilityPolicy[];

// allowReroll is the obstacle's AllowReroll, inherited from ExitDoor (true) unless overridden.
// Each key names its door obstacle, except where a comment names it; preview
// is the obstacle's HideRewardPreview and DefaultRewardPreviewOverride.
export const exitTypes = [
  { key: 'ErebusExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  { key: 'OceanusExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  { key: 'OlympusOutdoorExitDoor', compatibilityPolicyKey: 'TargetOutdoor', allowReroll: true },
  {
    key: 'OlympusIndoorExitDoor',
    compatibilityPolicyKey: 'OutdoorSourceTargetsIndoor',
    allowReroll: true,
  },
  {
    key: 'TyphonExitDoor',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataQ.lua:32.
    preview: { defaultArrow: 'up' },
  },
  {
    key: 'FortressMainDoor',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataQ.lua:133.
    preview: { hiddenInGame: true },
  },
  { key: 'FieldsExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  {
    key: 'ShipsExitDoor',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataO.lua:136.
    preview: { defaultArrow: 'ahead' },
  },
  // CWTartarusExitDoor.
  { key: 'TartarusExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  { key: 'N_OpeningDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  { key: 'EphyraExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  {
    // Also EphyraExitDoorReturnNE, which inherits it (ObstacleDataN.lua:106-110).
    key: 'EphyraExitDoorReturn',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataN.lua:99.
    preview: { hiddenInGame: true },
  },
  { key: 'EphyraExitBossDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  {
    key: 'N_SubRoomDoor',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataN.lua:393.
    preview: { hiddenInGame: true },
  },
  {
    key: 'AnomalyAutoExitDoor',
    compatibilityPolicyKey: 'Unconstrained',
    behavior: { kind: 'automaticHostContinuation', rewardPreview: 'hidden' },
    allowReroll: true,
    // ObstacleData.lua:260.
    preview: { hiddenInGame: true },
  },
  {
    key: 'ZagContract',
    compatibilityPolicyKey: 'Unconstrained',
    behavior: { kind: 'playerSelected', rewardPreview: 'hidden' },
    // The spawned contract door has its RerollFunctionName cleared.
    allowReroll: false,
    spawnedObstacleName: 'ZagContract',
    // ObstacleData.lua:3468.
    preview: { hiddenInGame: true },
  },
  {
    key: 'ChaosExitDoor',
    compatibilityPolicyKey: 'Unconstrained',
    behavior: { kind: 'playerSelected', rewardPreview: 'hidden' },
    allowReroll: false,
    spawnedObstacleName: 'SecretDoor',
    // ObstacleData.lua:3502.
    preview: { hiddenInGame: true },
  },
  {
    // SecretExitDoor, which shows its preview again (ObstacleData.lua:3563).
    key: 'ChaosReturnExitDoor',
    compatibilityPolicyKey: 'Unconstrained',
    behavior: { kind: 'playerSelected', rewardPreview: 'visible' },
    allowReroll: true,
  },
] as const satisfies readonly RawExitTypeDeclaration[];
