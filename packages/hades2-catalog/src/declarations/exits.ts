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

// Each key is the door obstacle a room's map places, or a spawned door's
// obstacle; allowReroll is its AllowReroll, inherited from ExitDoor (true)
// unless overridden; preview is its HideRewardPreview and
// DefaultRewardPreviewOverride. The comment names the obstacle's ObstacleData
// entry where it sets or inherits a fact other than ExitDoor's.
export const exitTypes = [
  { key: 'ErebusExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  // Inherits ErebusExitDoor (ObstacleData.lua:282).
  { key: 'ErebusExitDoor_FBoss', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  { key: 'PostBossDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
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
  { key: 'FieldsBossExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  {
    key: 'H_PostBossDoor',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataH.lua:345.
    preview: { hiddenInGame: true },
  },
  {
    key: 'ShipsExitDoor',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataO.lua:136.
    preview: { defaultArrow: 'ahead' },
  },
  // Inherits PostBossDoor (ObstacleDataO.lua:3).
  { key: 'ShipsPostBossDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  { key: 'CWTartarusExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  {
    key: 'ChronosBossDoor',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataI.lua:19.
    preview: { hiddenInGame: true },
  },
  {
    key: 'ChronosBossExitDoor',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataI.lua:63.
    preview: { hiddenInGame: true },
  },
  { key: 'N_OpeningDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  { key: 'EphyraExitDoor', compatibilityPolicyKey: 'Unconstrained', allowReroll: true },
  {
    key: 'EphyraExitDoorReturn',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
    // ObstacleDataN.lua:90.
    preview: { hiddenInGame: true },
  },
  {
    // Inherits EphyraExitDoorReturn (ObstacleDataN.lua:106).
    key: 'EphyraExitDoorReturnNE',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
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
    // Returns to the main room the side room was entered from (ObstacleDataN.lua:429).
    key: 'N_SubRoomDoorReturn',
    compatibilityPolicyKey: 'Unconstrained',
    allowReroll: false,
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
    // A Chaos room's return door: SecretDoor with its preview and reroll back (ObstacleData.lua:3560).
    key: 'SecretExitDoor',
    compatibilityPolicyKey: 'Unconstrained',
    behavior: { kind: 'playerSelected', rewardPreview: 'visible' },
    allowReroll: true,
  },
] as const satisfies readonly RawExitTypeDeclaration[];
