import type {
  WorkspaceCommandIntent,
  WorkspaceCommandsIntent,
  WorkspaceFeatureAssessment,
  WorkspaceFeatureLock,
  WorkspaceFeaturePresence,
  WorkspaceRoomChoice,
} from '@planner/projections/structured-workspace/contract';
import type {
  AcquisitionEntryAddress,
  AdditionalExitAddress,
  OccurrenceAddress,
  ProjectCommand,
  RoomFeatureAddress,
} from '@run-planner/engine/authored-project';
import type { ContextualPickerModel } from '@planner/projections/contextual/contextualPicker';
import type { WorkspaceMarker } from './navigation';
import type { WorkspaceDoorContract } from './structure';
import type { WorkspaceExplicitRewardControl } from './rewards';

export type WorkspaceRoomFeature =
  | {
      readonly kind: 'zagreusContract';
      readonly action: 'add';
      readonly presence: Extract<WorkspaceFeaturePresence, { readonly kind: 'optionalAbsent' }>;
      readonly control: WorkspaceZagreusSpawnControl;
    }
  | {
      readonly kind: 'zagreusContract';
      readonly action: 'remove';
      readonly presence: Extract<WorkspaceFeaturePresence, { readonly kind: 'optionalPresent' }>;
      readonly owner: AdditionalExitAddress;
    }
  | {
      readonly kind: 'chaos';
      readonly action: 'add';
      readonly presence: Extract<WorkspaceFeaturePresence, { readonly kind: 'optionalAbsent' }>;
      readonly control: WorkspaceChaosSpawnControl;
    }
  | {
      readonly kind: 'chaos';
      readonly action: 'remove';
      readonly marker: WorkspaceMarker;
      readonly position?: {
        /** The stored point; absent until the walk reaches the room. */
        readonly value?: number;
        readonly choices: readonly number[];
        readonly invalid: boolean;
      };
      readonly presence:
        | Extract<WorkspaceFeaturePresence, { readonly kind: 'optionalPresent' }>
        | Extract<WorkspaceFeaturePresence, { readonly kind: 'forcedPresent' }>;
      readonly owner: AdditionalExitAddress;
    }
  | {
      /** Fixed Postboss inventory; candidates are produced by the engine assessment. */
      readonly kind: 'purgingPool';
      readonly assessment: WorkspaceFeatureAssessment;
      readonly inventoryAddress: RoomFeatureAddress;
      readonly inventoryMarker: WorkspaceMarker;
      /** The list the Pool shows on entry. */
      readonly slots: readonly WorkspacePurgingPoolSlot[];
    }
  | {
      /** Shrine inventory is always visible and authored once present. */
      readonly kind: 'hermesShrine';
      readonly assessment: WorkspaceFeatureAssessment;
      readonly presence: WorkspaceFeaturePresence;
      readonly presenceAddress: RoomFeatureAddress;
      readonly presenceMarker: WorkspaceMarker;
      readonly inventoryAddress?: RoomFeatureAddress;
      readonly inventoryMarker?: WorkspaceMarker;
      readonly slots: readonly {
        readonly key: import('@run-planner/engine/authored-project').HermesShrineSlotKey;
        readonly address: RoomFeatureAddress;
        readonly marker: WorkspaceMarker;
        readonly label: string;
        readonly rewardType: string | null;
        readonly rewardLabel?: string;
        readonly candidateRewardTypes: readonly string[];
        readonly candidateRewards: readonly {
          readonly rewardType: string;
          readonly label: string;
        }[];
        readonly offerInteractionKey: string;
        /** The delay rolled with the stocked item; null while unstocked. */
        readonly delay: import('@run-planner/engine/authored-project').HermesShrineDelay | null;
      }[];
      /** Refill inventory, authored on the timeline under the purchase that triggers it. */
      readonly travelDealRefill?: {
        readonly address: RoomFeatureAddress;
        readonly marker: WorkspaceMarker;
        readonly rewardType: string | null;
        readonly rewardLabel?: string;
        readonly candidateRewardTypes: readonly string[];
        readonly candidateRewards: readonly {
          readonly rewardType: string;
          readonly label: string;
        }[];
        readonly offerInteractionKey: string;
        /** The delay rolled with the stocked item; null while unstocked. */
        readonly delay: import('@run-planner/engine/authored-project').HermesShrineDelay | null;
        /** The rushed item whose rush triggers the refill; absent while Travel Deal does not apply. */
        readonly sourceGenerationKey?: import('@run-planner/engine/authored-project').HermesShrineGenerationKey;
      };
    }
  | {
      /** The Preboss Contract pedestal's one free item; collecting it is a timeline action. */
      readonly kind: 'infernalContractPedestal';
      readonly rewardControl: WorkspaceExplicitRewardControl;
      readonly collect: {
        /** The collected item's acquisition, which owns its availability findings. */
        readonly address: AcquisitionEntryAddress;
        readonly marker: WorkspaceMarker;
      };
    }
  | {
      readonly kind: 'stygianWell';
      readonly assessment: WorkspaceFeatureAssessment;
      readonly presence: WorkspaceFeaturePresence;
      readonly presenceAddress: RoomFeatureAddress;
      readonly presenceMarker: WorkspaceMarker;
      readonly inventoryAddress?: RoomFeatureAddress;
      readonly inventoryMarker?: WorkspaceMarker;
      /** The initial stock. */
      readonly slots: readonly WorkspaceStygianWellSlot[];
      /** Refill inventory, authored on the timeline under the purchase that triggers it. */
      readonly travelDealRefill?: Omit<WorkspaceStygianWellSlot, 'key'> & {
        readonly key: 'travelDealRefill';
        /** The first purchase that triggers the refill; absent while Travel Deal does not apply. */
        readonly sourceGenerationKey?: import('@run-planner/engine/authored-project').StygianWellGenerationKey;
      };
    };

/** One slot of a Pool of Purging list: its entry list or the list it regenerates. */
export interface WorkspacePurgingPoolSlot {
  readonly candidateTraitKeys: readonly string[];
  readonly candidateTraits: readonly { readonly key: string; readonly label: string }[];
  readonly interactionKey: string;
  readonly key: 'left' | 'middle' | 'right';
  readonly label: string;
  readonly address: RoomFeatureAddress;
  readonly marker: WorkspaceMarker;
  readonly traitLabel?: string;
  readonly traitKey: string | null;
}

export interface WorkspaceStygianWellSlot {
  readonly key: import('@run-planner/engine/authored-project').StygianWellSlotKey;
  readonly generationKey: import('@run-planner/engine/authored-project').StygianWellGenerationKey;
  readonly address: RoomFeatureAddress;
  readonly marker: WorkspaceMarker;
  readonly label: string;
  readonly itemKey: string | null;
  readonly itemLabel?: string;
  readonly candidateItemKeys: readonly string[];
  readonly candidateItems: readonly { readonly key: string; readonly label: string }[];
  readonly offerInteractionKey: string;
  /** Bought on the room's timeline. */
  readonly purchased: boolean;
}

/** One restocked slot of a Well or Pool reroll, optionally pinned on its Timeline row. */
export interface WorkspaceFeatureRollSlot {
  readonly slotKey: string;
  readonly label: string;
  readonly address: RoomFeatureAddress;
  readonly marker: WorkspaceMarker;
  readonly interactionKey: string;
  readonly value: string | null;
  readonly valueLabel?: string;
  /** The items or traits the roll can restock here; empty while it is unreached. */
  readonly candidates: readonly { readonly key: string; readonly label: string }[];
  readonly assessed: boolean;
  /** The reached roll restocks this slot; a pin on a slot it does not restock is stale. */
  readonly restocked: boolean;
}

/** One restocked slot's pin on a Well or Pool reroll. */
export interface WorkspaceFeatureRollSlotInteraction {
  readonly key: string;
  /** The reroll whose slot this pins. */
  readonly owner: import('@run-planner/engine/authored-project').RoomActionAddress;
  /** The walk reached the roll: its slots are stocked and can be overridden. */
  readonly contextReached: boolean;
  /** A stale pin's picker also offers clearing it, as the null value. */
  readonly load: () => ContextualPickerModel<string | null>;
  /** Pins the slot, or with null clears its pin. */
  readonly intentFor: (
    value: string | null,
  ) => WorkspaceCommandIntent<
    Extract<
      ProjectCommand,
      { readonly kind: 'ReplaceStygianWellRollOffer' | 'ReplacePurgingPoolRollSlot' }
    >
  >;
}

export type WorkspaceHermesShrineTravelDealRefill = NonNullable<
  Extract<WorkspaceRoomFeature, { readonly kind: 'hermesShrine' }>['travelDealRefill']
>;
export type WorkspaceStygianWellTravelDealRefill = NonNullable<
  Extract<WorkspaceRoomFeature, { readonly kind: 'stygianWell' }>['travelDealRefill']
>;

export interface WorkspaceZagreusContractControl {
  readonly door: WorkspaceDoorContract;
  readonly exitTypeLabel: string;
  /** The destination room's declared fixed reward. */
  readonly fixedRewardLabel: string;
  readonly fixedRewardType: string;
  readonly marker: WorkspaceMarker;
  readonly owner: AdditionalExitAddress;
  readonly selected: boolean;
}

/** Availability is source-room-local; the additional exit remains decision-owned. */
export interface WorkspaceZagreusSpawnControl {
  readonly marker: WorkspaceMarker;
  readonly materialized: boolean;
  readonly owner: AdditionalExitAddress;
}

export interface WorkspaceChaosExitControl {
  readonly door: WorkspaceDoorContract;
  readonly exitTypeLabel: string;
  /** The destination room's declared fixed reward. */
  readonly fixedRewardLabel: string;
  readonly fixedRewardType: string;
  readonly forced: boolean;
  readonly kind: 'chaos';
  readonly mapChoices: readonly WorkspaceRoomChoice[];
  readonly marker: WorkspaceMarker;
  readonly owner: AdditionalExitAddress;
  readonly selected: boolean;
}

export interface WorkspaceChaosSpawnControl {
  readonly authorable: boolean;
  readonly marker: WorkspaceMarker;
  readonly owner: AdditionalExitAddress;
}

/** A complete route command bound to one resource-family control at its host room. */
export interface WorkspaceResourcePlacementInteraction {
  readonly intent: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'ReplaceResourcePlacement' }>
  >;
  readonly key: string;
  readonly owner: OccurrenceAddress;
}

/** The Midshop workbench presents the declared additional door without making it a normal target. */
export interface WorkspaceZagreusContractInteraction {
  readonly key: string;
  readonly owner: AdditionalExitAddress;
  readonly removeIntent: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'RemoveZagreusContract' }>
  >;
  readonly selectIntent: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'SetExitSelection' }>
  >;
}

/** Source-room availability binds only the creation command. */
export interface WorkspaceZagreusSpawnInteraction {
  readonly key: string;
  readonly owner: AdditionalExitAddress;
  readonly spawnIntent: () => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'AddZagreusContract' }>
  >;
}

/** A Chaos gate is authored at its source and selected at its outgoing decision. */
export interface WorkspaceChaosExitInteraction {
  readonly key: string;
  readonly owner: AdditionalExitAddress;
  readonly positionIntent: (
    spawnPointIndex: number,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'SetChaosSpawnPoint' }>>;
  readonly mapIntent: (
    gameName: string,
  ) => WorkspaceCommandIntent<Extract<ProjectCommand, { readonly kind: 'ReplaceChaosMap' }>>;
  readonly removeIntent?: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'RemoveChaos' }>
  >;
  readonly selectIntent: WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'SetExitSelection' }>
  >;
}

/** Availability belongs to the active source room; the authored gate remains occurrence-owned. */
export interface WorkspaceChaosSpawnInteraction {
  readonly key: string;
  readonly owner: AdditionalExitAddress;
  readonly spawnIntent: () => WorkspaceCommandIntent<
    Extract<ProjectCommand, { readonly kind: 'AddChaos' }>
  >;
}

type RoomObjectCommand = Extract<
  ProjectCommand,
  {
    readonly kind: 'ReplaceLockedExit';
  }
>;

export interface WorkspaceRoomObjectEntryInteraction {
  readonly key: string;
  readonly owner: OccurrenceAddress;
  /** The action an option appends when it needs no choice. */
  readonly intentFor: (optionKey: string) => WorkspaceCommandIntent<RoomObjectCommand>;
}

/** An object native spawns on a room's challenge switch anchors, in its spawn order. */
export type WorkspaceAnchorObject = import('@run-planner/engine/simulation').RoomAnchorObjectKind;

/**
 * A physical anchor by id, or `none` for a Hermes Shrine whose store stands
 * without its object because no anchor is free for it.
 */
export type WorkspaceObjectAnchorId = number | 'none';

/** A present object's anchor: stored or pinned, and where it can move. */
export interface WorkspaceRoomObjectAnchor {
  /** The stored anchor; absent until the walk reaches the room. */
  readonly anchorId?: WorkspaceObjectAnchorId;
  /** The Well always stands on the room's pin; nothing moves it. */
  readonly pinned?: number;
  /** Each free anchor it can move to, and `none` where the engine offers it. */
  readonly choices: readonly { readonly key: string; readonly anchorId: WorkspaceObjectAnchorId }[];
}

/** One object a room can hold on its anchors: whether it stands here, and where. */
export interface WorkspaceRoomAnchorObject {
  readonly object: WorkspaceAnchorObject;
  /** The observed type of a challenge switch. */
  readonly switchKind?: import('@run-planner/engine/catalog-schema').ChallengeSwitchKind;
  /** The observed type's in-game name. */
  readonly switchKindLabel?: string;
  /** The owner of its presence findings. */
  readonly address: RoomFeatureAddress;
  /** The owner of its anchor findings. */
  readonly anchorAddress: RoomFeatureAddress;
  readonly anchorMarker: WorkspaceMarker;
  readonly present: boolean;
  /** Present on entry whatever is authored; nothing adds or removes it. */
  readonly fixed: boolean;
  /** The choice adding it while absent, or removing it while present. */
  readonly toggleKey?: string;
  /** Why an absent object cannot be added now. */
  readonly lock?: WorkspaceFeatureLock;
  /** A present object's anchor. */
  readonly anchor?: WorkspaceRoomObjectAnchor;
  /**
   * A switch host's kinds, one toggle each: the observed kind's removes the
   * switch, another kind's observes it in place of the current one.
   */
  readonly switchKinds?: readonly {
    readonly switchKind: import('@run-planner/engine/catalog-schema').ChallengeSwitchKind;
    /** The type's in-game name. */
    readonly label: string;
    readonly toggleKey?: string;
    /** Why this kind cannot be observed now. */
    readonly lock?: WorkspaceFeatureLock;
  }[];
}

/** A point on the room's unflipped map, in world units. */
export interface WorkspaceRoomMapPoint {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

/** The room's map things its map shows, each at its world position. */
export interface WorkspaceRoomMap {
  /**
   * Each exit door, with the Door number the game realizes there where it is known. A door
   * that is one place with an entry for planning (an Ephyra hidden return door and its Hub
   * entry) stands at that entry and names it.
   */
  readonly doors: readonly (WorkspaceRoomMapPoint & {
    readonly doorIndex?: number;
    readonly entryId?: number;
  })[];
  /** Each Ephyra side door, by the local slot whose side room lies behind it. */
  readonly sideDoors: readonly (WorkspaceRoomMapPoint & { readonly slotKey: string })[];
  readonly entries: readonly WorkspaceRoomMapPoint[];
  readonly anchors: readonly WorkspaceRoomMapPoint[];
  /** Every SecretPoint a Chaos gate can spawn at. */
  readonly chaosPoints: readonly WorkspaceRoomMapPoint[];
  /** The SecretPoint an authored Chaos gate is placed at. */
  readonly chaosGate?: WorkspaceRoomMapPoint;
  /** Where an authored Midshop Contract door spawns. */
  readonly contractExit?: WorkspaceRoomMapPoint;
  /** Fields cage and optional reward points. */
  readonly fieldsCagePoints: readonly WorkspaceRoomMapPoint[];
  readonly fieldsOptionalPoints: readonly WorkspaceRoomMapPoint[];
  /** The point each stocked World Shop item stands on; a Travel Deal refill takes its source's. */
  readonly shopItems: readonly (WorkspaceRoomMapPoint & { readonly offerKey: string })[];
  /** Where the Infernal Contract pedestal's item stands, in a room holding one. */
  readonly contractPedestal?: WorkspaceRoomMapPoint;
  /** A Ship's wheel: one offer stands on it, two on its left and right spots. */
  readonly wheel?: WorkspaceRoomMapPoint & {
    readonly leftOffer: { readonly x: number; readonly y: number };
    readonly rightOffer: { readonly x: number; readonly y: number };
  };
}

/** A room's anchor objects and its physical anchors, numbered A1..An by ascending id. */
export interface WorkspaceRoomObjectSlots {
  readonly interactionKey: string;
  readonly anchors: readonly {
    readonly anchorId: number;
    readonly number: number;
    /** The object standing on it, with a switch's observed type. */
    readonly occupant?: {
      readonly object: WorkspaceAnchorObject;
      readonly switchKind?: import('@run-planner/engine/catalog-schema').ChallengeSwitchKind;
      readonly switchKindLabel?: string;
    };
  }[];
  /** Each object present, or one the room can hold on its route, in native spawn order. */
  readonly objects: readonly WorkspaceRoomAnchorObject[];
}

/** A room's keyed choices, each applying its commands as one edit. */
export interface WorkspaceRoomChoicesInteraction {
  readonly key: string;
  readonly owner: OccurrenceAddress;
  readonly intentFor: (choiceKey: string) => WorkspaceCommandsIntent;
}

/** An entry point with the way the room faces when entered there. */
export interface WorkspaceRoomEntryPair {
  readonly pointId: number;
  readonly flipped: boolean;
}

/** The room's entry with its orientation, as its entry settles them. */
export type WorkspaceRoomEntryState =
  /** The room's entry is not reached yet. */
  | { readonly kind: 'unreached' }
  /** The room has no entry points on record. */
  | { readonly kind: 'unknown' }
  /** One pair only: the room fixes it or the previous door decides it. */
  | {
      readonly kind: 'settled';
      readonly by: 'fixed' | 'door';
      readonly value: WorkspaceRoomEntryPair;
      /** A held entry or flip the room cannot take, with the choice clearing it. */
      readonly stale?: {
        readonly clearKey: string;
        readonly pointId?: number;
        readonly flipped?: boolean;
      };
    }
  | {
      readonly kind: 'choice';
      /** The settled pair; absent while part of it is unknown. */
      readonly value?: WorkspaceRoomEntryPair;
      /** A held entry or flip outside the choices. */
      readonly stale?: { readonly pointId?: number; readonly flipped?: boolean };
      readonly choices: readonly {
        readonly key: string;
        readonly pair: WorkspaceRoomEntryPair;
      }[];
    };

/** A room's entry, numbered E1..En by ascending `HeroStart` id. */
export interface WorkspaceRoomLayout {
  readonly interactionKey: string;
  readonly entries: readonly { readonly pointId: number; readonly number: number }[];
  /** Each entry point a pair names. */
  readonly eligible: readonly number[];
  /** The settled entry point, whatever the flip; absent while the game picks among entries. */
  readonly entryId?: number;
  /** The flip the room is shown with; unknown while the game rolls it. */
  readonly flipped?: boolean;
  /** The owner of entry findings; flip findings mark the same control. */
  readonly address: RoomFeatureAddress;
  readonly flipAddress: RoomFeatureAddress;
  readonly marker: WorkspaceMarker;
  readonly flipMarker: WorkspaceMarker;
  readonly state: WorkspaceRoomEntryState;
}

/** Why a challenge switch kind or variant cannot be observed at its host's entry. */
export type WorkspaceChallengeSwitchLock =
  | import('@run-planner/engine/simulation').ChallengeSwitchInteraction['sharedIssues'][number]
  | Extract<
      import('@run-planner/engine/simulation').ChallengeSwitchPlacementIssue,
      { readonly reason: 'kindUnavailable' | 'variantUnavailable' }
    >
  /** The host's entry is not assessed yet. */
  | { readonly reason: 'unreached' };

type ChallengeSwitchKind = import('@run-planner/engine/catalog-schema').ChallengeSwitchKind;

/** One switch variant: the reward its clean claim spawns. */
export interface WorkspaceChallengeSwitchVariant {
  readonly variantKey: string;
  readonly rewardType: string;
  readonly label: string;
  readonly selected: boolean;
  readonly lock?: WorkspaceChallengeSwitchLock;
}

/** One switch type on the Overview's type picker; at most one is observed per room. */
export interface WorkspaceChallengeSwitchKindRow {
  readonly kind: ChallengeSwitchKind;
  readonly label: string;
  readonly selected: boolean;
  /** Why this type is unavailable; absent when a variant can be rolled. */
  readonly lock?: WorkspaceChallengeSwitchLock;
  readonly variants: readonly WorkspaceChallengeSwitchVariant[];
}

/**
 * A lock host's doors: each door that can lock, toggled on its door row, and
 * the presses its Doors object can add. Each toggle and press is an option
 * of a room object entry.
 */
export interface WorkspaceLockedDoors {
  readonly address: RoomFeatureAddress;
  readonly marker: WorkspaceMarker;
  /** The lock toggles' entry: one option per door, keyed by exit. */
  readonly interactionKey: string;
  readonly doors: readonly {
    readonly exitKey: string;
    readonly label: string;
    readonly locked: boolean;
    /** Why the door cannot be toggled. */
    readonly lock?: 'unreached' | 'challengeSwitch';
  }[];
  /** The doors the room cannot be left through: locked and never pressed. */
  readonly lockedAtLeave: readonly string[];
}

/**
 * A locked door's fight, customized on its press row. The decisions belong to
 * the door; findings go to its press.
 */
export interface WorkspaceUnlockExitEncounter {
  readonly address: import('@run-planner/engine/authored-project').RoomActionAddress;
  readonly occurrence: import('@run-planner/engine/authored-project').OccurrenceAddress;
  readonly exitKey: string;
  readonly interactionKey: string;
  readonly definitionKey: string;
  readonly label: string;
  readonly customization?: readonly import('./locals').WorkspaceEncounterCustomizationDecision[];
  readonly composition?: import('./locals').WorkspaceEncounterComposition;
}

/** The observed Time or Perfect Clear switch's generated encounter. */
export interface WorkspaceChallengeSwitchEncounter {
  readonly definitionKey: string;
  readonly label: string;
  readonly customization?: readonly import('./locals').WorkspaceEncounterCustomizationDecision[];
  readonly composition?: import('./locals').WorkspaceEncounterComposition;
}

/** The observed Elite switch's pinned elite and each forced attribute draw's options. */
export interface WorkspaceChallengeSwitchElite {
  readonly enemies: readonly { readonly key: string; readonly label: string }[];
  readonly enemyKey?: string;
  readonly enemyLabel?: string;
  /** One entry per forced draw: the pinned attribute and what that draw can take. */
  readonly attributes: readonly {
    readonly key?: string;
    readonly label?: string;
    readonly choices: readonly { readonly key: string; readonly label: string }[];
  }[];
}

/** How a pressed switch's fight ended and whether its claim dropped the bonus Nectar, picked on its use row. */
export interface WorkspaceChallengeSwitchOutcome {
  readonly interactionKey: string;
  /** The current choice's key; null while the pressed fight's outcome is unanswered. */
  readonly current: string | null;
  /** Each outcome, followed by the same outcome with the Nectar where its claim can drop it. */
  readonly choices: readonly {
    readonly key: string;
    readonly outcome: NonNullable<
      import('@run-planner/engine/simulation').ChallengeSwitchOutcomeInteraction['current']
    >;
    readonly nectar: boolean;
    readonly label: string;
  }[];
}

/** A challenge switch host's Overview rows and the observed switch's encounter. */
export interface WorkspaceChallengeSwitch {
  readonly address: RoomFeatureAddress;
  readonly marker: WorkspaceMarker;
  readonly interactionKey: string;
  readonly kinds: readonly WorkspaceChallengeSwitchKindRow[];
  readonly encounter?: WorkspaceChallengeSwitchEncounter;
  readonly elite?: WorkspaceChallengeSwitchElite;
  /** The observed switch's fight outcome, once it is reached. */
  readonly outcome?: WorkspaceChallengeSwitchOutcome;
}

type ChallengeSwitchCommand = Extract<
  ProjectCommand,
  {
    readonly kind:
      | 'ReplaceChallengeSwitch'
      | 'ReplaceChallengeSwitchElite'
      | 'ReplaceChallengeSwitchCustomization'
      | 'ReplaceChallengeSwitchOutcome';
  }
>;
type OutcomeCommand = Extract<
  ChallengeSwitchCommand,
  { readonly kind: 'ReplaceChallengeSwitchOutcome' }
>;

/** The commands a challenge switch host's Overview rows dispatch. */
export interface WorkspaceChallengeSwitchInteraction {
  readonly key: string;
  readonly owner: OccurrenceAddress;
  /** Observes the switch as this variant; null clears it. */
  readonly observeIntentFor: (
    variantKey: string | null,
  ) => WorkspaceCommandIntent<
    Extract<ChallengeSwitchCommand, { readonly kind: 'ReplaceChallengeSwitch' }>
  >;
  /** Pins the elite and an attribute prefix; null leaves both native. */
  readonly eliteIntentFor: (
    elite: { readonly enemyKey: string; readonly attributeKeys: readonly string[] } | null,
  ) => WorkspaceCommandIntent<
    Extract<ChallengeSwitchCommand, { readonly kind: 'ReplaceChallengeSwitchElite' }>
  >;
  /** The observed Time or Perfect Clear switch's encounter customization. */
  readonly customization?: import('./locals').WorkspaceEncounterCustomizationInteraction;
  /** Sets the fight's outcome and its bonus Nectar; absent for a claim the kind cannot be authored with. */
  readonly outcomeIntentFor: (
    outcome: import('@run-planner/engine/simulation').ChallengeSwitchOutcomeInteraction['current'],
    nectarDropped: boolean,
  ) => WorkspaceCommandIntent<OutcomeCommand> | undefined;
}
