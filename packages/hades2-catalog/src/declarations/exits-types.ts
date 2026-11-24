import type { DoorPreviewArrow, ExitBehavior } from '@run-planner/engine/catalog-schema';
import type { RequirementExpression } from '@run-planner/engine/requirements';

export interface RawRoomExitDeclaration {
  readonly index: number;
  readonly type: string;
}

export interface RawExitTypeDeclaration {
  readonly key: string;
  readonly compatibilityPolicyKey: string;
  readonly behavior?: ExitBehavior;
  readonly allowReroll: boolean;
  /** The obstacle name of a door of this type spawned at runtime rather than placed on the map. */
  readonly spawnedObstacleName?: string;
  /** The obstacle's `HideRewardPreview` and `DefaultRewardPreviewOverride`, when set. */
  readonly preview?: {
    readonly hiddenInGame?: true;
    readonly defaultArrow?: DoorPreviewArrow;
  };
}

export interface RawZagreusContractAdditionalExitDeclaration {
  readonly kind: 'zagreusContract';
  readonly key: 'zagreusContract';
  readonly exitType: string;
  readonly targetRoomGameName: string;
  readonly maxEnteredThisRoute: number;
}

export interface RawChaosAdditionalExitDeclaration {
  readonly kind: 'chaos';
  readonly key: 'chaos';
  readonly exitType: string;
  readonly canHost: boolean;
  readonly canSpawn: boolean;
  readonly requirement?: RequirementExpression;
}

export type RawAdditionalExitDeclaration =
  RawZagreusContractAdditionalExitDeclaration | RawChaosAdditionalExitDeclaration;
