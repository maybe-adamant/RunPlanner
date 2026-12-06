import { semanticAddressKey, type OccurrenceAddress } from '../../authored-project/addresses';
import type { ProjectCommand } from '../../authored-project/commands/types';
import type {
  HermesShrineDelay,
  HermesShrineGenerationKey,
  RoomActionReference,
} from '../../authored-project/model';
import type { PurchasePriceContext, PurchasePriceUnpriced } from './gold/price-context';
import type { FeatureRerollOption } from './feature-rolls';

type CommandOf<Kind extends ProjectCommand['kind']> = Extract<
  ProjectCommand,
  { readonly kind: Kind }
>;

/**
 * What can be bought at the end of a World Shop's authored sequence, where a
 * new purchase is appended; the Preboss Shop form included.
 */
export interface WorldShopInteraction {
  readonly historySequence: number;
  /** Each stocked item not yet bought, in Shop order. */
  readonly offers: readonly {
    readonly offerKey: string;
    readonly command: CommandOf<'ReplaceShopPurchaseParticipation'>;
  }[];
  /**
   * Travel Deal is held and no purchase has restocked yet: the next item bought
   * restocks its slot, and that purchase settles the restocked item.
   */
  readonly travelDealRestocksNextPurchase: boolean;
  /** The item whose purchase restocked Travel Deal's slot, once one has; its item stands there. */
  readonly travelDealRestockedOfferKey?: string;
  /** The Travel Deal item, once its first purchase made it live and while it is unbought. */
  readonly travelDealRefill?: {
    readonly rewardType: string | null;
    readonly optionKey: string | null;
    readonly command: CommandOf<'PurchaseShopTravelDealRefill'>;
  };
}

/** One unbought Hermes Shrine item that can be bought there. */
export interface HermesShrineInteractionOffer {
  readonly generationKey: HermesShrineGenerationKey;
  readonly rewardType: string | null;
  readonly delay: HermesShrineDelay | null;
  readonly buy: CommandOf<'PurchaseHermesShrineOffer'>;
}

/** One bought, unrushed Hermes Shrine item that can be rushed there. */
export interface HermesShrineInteractionRush {
  readonly generationKey: HermesShrineGenerationKey;
  readonly rewardType: string;
  readonly delay: HermesShrineDelay;
  /** Rushes the item directly after its purchase; an `index` places the rush later. */
  readonly rush: CommandOf<'SetHermesShrineRush'>;
}

/** What can be bought or rushed at the end of a Hermes Shrine's authored sequence. */
export interface HermesShrineInteraction {
  readonly historySequence: number;
  /** Each stocked initial item not yet bought, in slot order. */
  readonly offers: readonly HermesShrineInteractionOffer[];
  /** Each bought item not yet rushed, initial slots in slot order then the refill. */
  readonly rushes: readonly HermesShrineInteractionRush[];
  /** A rush made with Travel Deal has refilled its slot at the reached state. */
  readonly travelDealRefillLive: boolean;
  /**
   * Travel Deal is held and no rush has refilled yet: the next initial item
   * rushed refills its slot, and that rush settles the refilled item.
   */
  readonly travelDealRefillsNextRush: boolean;
  /** The live refill while it is unbought, with the rewards the reached state can stock. */
  readonly travelDealRefill?: HermesShrineInteractionOffer & {
    readonly candidateRewardTypes: readonly string[];
  };
}

/** Why the Pedestal cannot be collected there. */
export type ChampionItemCollectLock =
  /** The pedestal did not spawn: Champion of Elysium is not held. */
  'inactive';

/** Whether the Contract pedestal's item can be collected at the end of the room's sequence. */
export interface ChampionItemInteraction {
  readonly historySequence: number;
  /** Absent once collected. */
  readonly collect?:
    | { readonly command: CommandOf<'SetInfernalContractPedestalCollected'> }
    | { readonly locked: ChampionItemCollectLock };
}

/**
 * The challenge switch a host's entry could hold: each variant, rollable when
 * no shared spawn rule breaks and it has no lock, with the command observing it.
 */
export interface ChallengeSwitchInteraction {
  readonly sharedIssues: import('./challenge-switch').ChallengeSwitchEntryAssessment['sharedIssues'];
  readonly variants: readonly {
    readonly variantKey: string;
    readonly switchKind: import('../../catalog-schema').ChallengeSwitchKind;
    readonly rollable: boolean;
    readonly lock?: import('./challenge-switch').ChallengeSwitchVariantLock;
    /** The variant's own broken gate, with which gate and its numbers. */
    readonly issue?: import('./challenge-switch').ChallengeSwitchEntryAssessment['variants'][number]['issue'];
    readonly command: CommandOf<'ReplaceChallengeSwitch'>;
  }[];
  /**
   * Each kind in catalog order: the command observing it as its default
   * variant when that one is rollable, else its first rollable variant; when
   * none is rollable, the rule that locks it (a shared rule, else its first
   * variant's gate).
   */
  readonly kinds: readonly {
    readonly switchKind: import('../../catalog-schema').ChallengeSwitchKind;
    readonly observe?: CommandOf<'ReplaceChallengeSwitch'>;
    readonly lock?: import('./challenge-switch').ChallengeSwitchPlacementIssue;
  }[];
  /**
   * The Elite kind's encounter here: each elite native can draw with the
   * attributes its first forced draw can take; later draws narrow through
   * `eliteChallengeAttributeOptions`.
   */
  readonly elite: {
    readonly encounterKey: string;
    readonly roomSetKey: string;
    readonly attributeCount: number;
    readonly enemies: readonly {
      readonly enemyKey: string;
      readonly label: string;
      readonly attributeKeys: readonly string[];
    }[];
    readonly attributeLabels: Readonly<Record<string, string>>;
    /**
     * For the observed switch's pinned elite, each forced draw in order with
     * the attributes it can take after the earlier pinned ones; a draw after
     * an unpinned one stays native and offers none.
     */
    readonly pinnedDraws?: readonly { readonly attributeKeys: readonly string[] }[];
  };
  /**
   * The observed switch's encounter, generated at this entry: an
   * `EncounterCompositionPhase` whose customization reads its assessed
   * support. Its capability is `challengeSwitchEncounterSupportForProjectEvaluationAssembly`.
   */
  readonly encounter?: ChallengeSwitchEncounterInteraction;
  /** The observed switch's fight outcome and what each choice of its kind sets. */
  readonly outcome?: ChallengeSwitchOutcomeInteraction;
}

/**
 * The observed switch's claim and the closed list of claims its kind can be
 * authored with, in the kind's outcome order: each outcome, then that outcome
 * with the bonus Nectar where its claim can drop it, each with the command that
 * sets it.
 */
export interface ChallengeSwitchOutcomeInteraction {
  /** Null while the pressed fight's outcome is unanswered. */
  readonly current: import('../../authored-project/model').ChallengeSwitchOutcome | null;
  /** The current claim dropped the bonus Nectar. */
  readonly nectarDropped: boolean;
  readonly choices: readonly {
    readonly outcome: import('../../authored-project/model').ChallengeSwitchOutcome;
    readonly nectarDropped: boolean;
    readonly command: CommandOf<'ReplaceChallengeSwitchOutcome'>;
    /**
     * The claim is opened by pressing the switch again (`UseChallengeSwitch`);
     * a left fight's never is.
     */
    readonly opened: boolean;
    /** The pickups the opened claim leaves to collect, by entry key; none for gushed gold. */
    readonly consumables: readonly { readonly key: string; readonly rewardType: string }[];
  }[];
}

/** The observed switch's encounter and each declared decision with its authored value. */
export interface ChallengeSwitchEncounterInteraction {
  readonly switchKind: import('../../catalog-schema').ChallengeSwitchKind;
  readonly selectedEncounterDefinitionKey: string;
  readonly label: string;
  readonly customization: readonly {
    readonly key: string;
    readonly label: string;
    readonly selection: import('../../catalog-schema').EncounterCustomizationDecision['selection'];
    readonly value?: import('../../authored-project/model').AuthoredEncounterCustomization;
    readonly valueSupported: boolean;
    /** Restores the native roll; present while a value is authored. */
    readonly reset?: CommandOf<'ReplaceChallengeSwitchCustomization'>;
  }[];
}

/**
 * A lock host's doors: which can lock and how each is set, and each locked
 * door's press. Door locks are an Overview fact of entry; a press is placed
 * where the room's actions end, before any reroll of its door.
 */
export interface LockedDoorsInteraction {
  /** Each door that can lock, in exit order; never the first. */
  readonly doors: readonly {
    readonly exitKey: string;
    readonly locked: boolean;
    /** Flips the lock; absent while the door cannot lock in this room. */
    readonly command?: CommandOf<'ReplaceLockedExit'>;
    /** Why the door cannot lock: the room holds a challenge switch. */
    readonly lock?: 'challengeSwitch';
  }[];
  /**
   * The doors still locked when the room is left, which the room cannot be
   * left through: locked and never pressed.
   */
  readonly lockedAtLeave: readonly string[];
  /** Each locked door's press, in exit order; absent while the room's Timeline is unreached. */
  readonly unlocks?: readonly {
    readonly exitKey: string;
    readonly action: import('../../authored-project/addresses').RoomActionSemanticAddress;
    /**
     * Places the press where the room's actions end, or before the door's
     * first reroll, which its fight must open (`CheckExitPreUnlock`); absent
     * once it is pressed.
     */
    readonly place?: CommandOf<'InsertRoomAction'>;
    /**
     * The door's fight: generated at its press once pressed, or where the
     * room's actions end before then; absent while that point is unreached.
     */
    readonly encounter?: UnlockExitEncounterInteraction;
  }[];
}

/** A locked door's fight and each declared decision with the door's authored value. */
export interface UnlockExitEncounterInteraction {
  readonly selectedEncounterDefinitionKey: string;
  readonly label: string;
  readonly customization: readonly {
    readonly key: string;
    readonly label: string;
    readonly selection: import('../../catalog-schema').EncounterCustomizationDecision['selection'];
    readonly value?: import('../../authored-project/model').AuthoredEncounterCustomization;
    readonly valueSupported: boolean;
    /** Restores the native roll; present while a value is authored. */
    readonly reset?: CommandOf<'ReplaceLockedExitCustomization'>;
  }[];
}

/** A room's object interactions; an object whose sequence is unreached has none. */
export interface RoomObjectInteractions {
  readonly worldShop?: WorldShopInteraction;
  readonly hermesShrine?: HermesShrineInteraction;
  readonly championItem?: ChampionItemInteraction;
  /** Present at every entered switch host. */
  readonly challengeSwitch?: ChallengeSwitchInteraction;
  /** Present at every entered lock host. */
  readonly lockedDoors?: LockedDoorsInteraction;
}

/** Where a new reroll of a room would settle, read at one point of its actions. */
export interface RoomRerollPoint {
  /** The last history event settled there. */
  readonly historySequence: number;
  readonly stygianWell?: FeatureRerollOption;
  readonly purgingPool?: FeatureRerollOption;
}

/** A purchase not yet in the plan, read where a new action of its room would settle. */
export interface CandidatePurchasePriceContext {
  /** The last history event settled there. */
  readonly historySequence: number;
  readonly price: PurchasePriceContext | PurchasePriceUnpriced;
}

export interface RoomObjectInteractionArtifacts {
  readonly at: (occurrence: OccurrenceAddress) => RoomObjectInteractions | undefined;
  /**
   * The price context a purchase action not yet in the plan would read placed
   * just before the row `before` where the walk reached it, or, else, where
   * the room's reached actions end. Undefined for an action that buys nothing, or where
   * that point was not reached.
   */
  readonly candidatePurchasePriceAt: (
    occurrence: OccurrenceAddress,
    reference: RoomActionReference,
    before?: string,
  ) => CandidatePurchasePriceContext | undefined;
  /**
   * Where a new reroll of the room would settle placed just before the row
   * `before` where the walk reached it, or, else, where the room's reached
   * actions end: the last history event settled there and its Well's and
   * Pool's reroll there. Undefined where that point was not reached.
   */
  readonly rerollPointAt: (
    occurrence: OccurrenceAddress,
    before?: string,
  ) => RoomRerollPoint | undefined;
  /** The observed switch's encounter generation capability at its room's entry. */
  readonly challengeSwitchEncounterAt: (
    occurrence: OccurrenceAddress,
  ) => import('../encounters').GeneratedEncounterCandidateCapability | undefined;
  /** A locked door's fight generation capability at its press, or where an unplaced press would append. */
  readonly unlockExitEncounterAt: (
    action: import('../../authored-project/addresses').RoomActionSemanticAddress,
  ) => import('../encounters').GeneratedEncounterCandidateCapability | undefined;
}

export function createRoomObjectInteractionArtifacts(
  interactions: ReadonlyMap<string, RoomObjectInteractions>,
  challengeSwitchEncounters: ReadonlyMap<
    string,
    import('../encounters/challenge-switch').PreparedChallengeSwitchEncounter
  >,
  unlockExitEncounters: ReadonlyMap<
    string,
    import('../encounters/unlock-exit').PreparedUnlockExitEncounter
  >,
  candidatePurchasePriceAt: RoomObjectInteractionArtifacts['candidatePurchasePriceAt'],
  rerollPointAt: RoomObjectInteractionArtifacts['rerollPointAt'],
): RoomObjectInteractionArtifacts {
  const privateInteractions = new Map(interactions);
  const privateEncounters = new Map(challengeSwitchEncounters);
  const privateUnlocks = new Map(unlockExitEncounters);
  return Object.freeze({
    at: (occurrence: OccurrenceAddress) => privateInteractions.get(semanticAddressKey(occurrence)),
    candidatePurchasePriceAt,
    rerollPointAt,
    challengeSwitchEncounterAt: (occurrence: OccurrenceAddress) =>
      privateEncounters.get(semanticAddressKey(occurrence))?.capability,
    unlockExitEncounterAt: (
      action: import('../../authored-project/addresses').RoomActionSemanticAddress,
    ) => privateUnlocks.get(semanticAddressKey(action))?.capability,
  });
}

export function createEmptyRoomObjectInteractionArtifacts(): RoomObjectInteractionArtifacts {
  return Object.freeze({
    at: () => undefined,
    candidatePurchasePriceAt: () => undefined,
    rerollPointAt: () => undefined,
    challengeSwitchEncounterAt: () => undefined,
    unlockExitEncounterAt: () => undefined,
  });
}
