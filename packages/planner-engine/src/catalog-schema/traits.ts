import type { CatalogCollection } from '../normalized/collection';

export type TraitProviderKind = 'olympian' | 'hermes' | 'hammer' | 'npc' | 'spell' | 'chaos';

/** The two hero maxima `ValidateMaxHealth` and `GetExpectedMaxMana` recompute. */
export type MaxStatKey = 'maxHealth' | 'maxMana';

/** Closed numeric operand metadata for the paired Chaos result.  This is
 * deliberately declaration data, rather than a reusable modifier language. */
export interface ChaosNumericOperand {
  readonly key: string;
  readonly label: string;
  readonly minimum: number;
  readonly maximum: number;
  readonly step: number;
  /** Catalog-owned legal starting value for authoring this operand. */
  readonly authoringDefault: number;
  readonly integer?: true;
  /** Where the game keeps the rolled value in the hero's saved trait table. */
  readonly saveField?: ChaosOperandSaveField;
  /** Blessing values are processed against the selected shared rarity. */
  readonly byRarity?: Readonly<
    Partial<
      Record<
        Extract<TraitRarity, 'Common' | 'Rare' | 'Epic' | 'Heroic' | 'Legendary'>,
        ChaosNumericOperandDomain
      >
    >
  >;
}

/** A rolled operand's processed native field in a saved `Hero.Traits` entry. */
export interface ChaosOperandSaveField {
  /** Dotted path from the trait table; a numeric segment is a 1-based Lua array key. */
  readonly path: string;
  /** The operand as the saved number: the number itself, its excess over 1, or 1 less it. */
  readonly relation: 'value' | 'deltaFromOne' | 'oneMinus';
}

export interface ChaosNumericOperandDomain {
  readonly minimum: number;
  readonly maximum: number;
  readonly step: number;
  /** Catalog-owned legal starting value for authoring this rarity domain. */
  readonly authoringDefault: number;
  readonly integer?: true;
}

export type ChaosClockKind = 'encounters' | 'locations' | 'godBoonScreens';
export type ChaosSemanticTag = 'Creation' | 'Favor' | 'Ordinary' | 'Rejected' | 'Barren';
/** Closed source eligibility facts for a selected Chaos pair. */
export type ChaosOfferRequirement =
  | { readonly kind: 'matureChaosBlessing' }
  | { readonly kind: 'elementMinimum'; readonly element: TraitElement; readonly minimum: number }
  | { readonly kind: 'notKeepsake'; readonly keepsakeKey: string }
  | { readonly kind: 'notAspect'; readonly aspectKey: string }
  | { readonly kind: 'routeKey'; readonly routeKey: 'Underworld' }
  | { readonly kind: 'routeKeyNot'; readonly routeKey: string };

export interface ChaosCurseDeclaration {
  readonly key: string;
  readonly label: string;
  readonly clock: ChaosClockKind;
  readonly duration: ChaosNumericOperand;
  readonly operands: readonly ChaosNumericOperand[];
  readonly semanticTag?: ChaosSemanticTag;
  readonly offerRequirements?: readonly ChaosOfferRequirement[];
  readonly maxStatOperand?: ChaosMaxStatOperand;
  /** Native `BlockMoney`: while held, the gold sources it blocks pay nothing. */
  readonly blocksGold?: true;
  /** Native `HiddenRoomReward`: while held, doors draw a Chaos mark over their reward. */
  readonly hidesDoorRewards?: true;
}

/** The named operand's authored value is a flat addition to one maximum while held. */
export interface ChaosMaxStatOperand {
  readonly operandKey: string;
  readonly stat: MaxStatKey;
}

export interface ChaosBlessingDeclaration {
  readonly key: string;
  readonly label: string;
  readonly operands: readonly ChaosNumericOperand[];
  readonly semanticTag?: ChaosSemanticTag;
  readonly fixedRarity?: 'Legendary';
  /** Closed, game-owned outcome facts for the small Chaos set whose values are
   * fixed/derived rather than authored rolls. */
  readonly derivedOutcome?: ChaosDerivedOutcome;
  readonly offerRequirements?: readonly ChaosOfferRequirement[];
  readonly maxStatOperand?: ChaosMaxStatOperand;
  /** The named operand's authored value is added to the money multiplier while held. */
  readonly moneyMultiplierOperandKey?: string;
}

export type ChaosDerivedOutcome =
  | {
      readonly kind: 'creation';
      readonly elementsPerElementByRarity: Readonly<
        Record<'Common' | 'Rare' | 'Epic' | 'Heroic', number>
      >;
    }
  | {
      readonly kind: 'celerity';
      readonly moveSpeedPercentByRarity: Readonly<
        Record<'Common' | 'Rare' | 'Epic' | 'Heroic', number>
      >;
      readonly sprintVelocityByRarity: Readonly<
        Record<'Common' | 'Rare' | 'Epic' | 'Heroic', number>
      >;
      readonly sprintCapByRarity: Readonly<Record<'Common' | 'Rare' | 'Epic' | 'Heroic', number>>;
    }
  | {
      readonly kind: 'chant';
      readonly damagePerAetherPercentByRarity: Readonly<
        Record<'Common' | 'Rare' | 'Epic' | 'Heroic', number>
      >;
    }
  | { readonly kind: 'defiance'; readonly healthPercent: 40; readonly magickPercent: 40 };

export interface ChaosTraitCatalog {
  readonly curses: CatalogCollection<ChaosCurseDeclaration>;
  readonly blessings: CatalogCollection<ChaosBlessingDeclaration>;
  /** Path in a picked curse's saved trait table to its pending blessing's table. */
  readonly pendingBlessingSavePath: string;
  /** The chance an option's curse leaves the pool, so later options cannot repeat it. */
  readonly distinctCurseChance: number;
  /** TrialUpgrade's sparse source override and exact low-to-high roll checks. */
  readonly rarity: {
    readonly itemOverride: BoonRarityOverride;
    readonly rollOrder: BoonRarityRollOrder;
  };
}

/** Rarities that can exist on an equipped trait or a fresh offer. */
export type TraitRarity = 'Common' | 'Rare' | 'Epic' | 'Heroic' | 'Legendary' | 'Duo';
export type InRunTraitRarity = Extract<TraitRarity, 'Common' | 'Rare' | 'Epic' | 'Heroic'>;

/** Ordered non-Common checks used by fresh god-trait boon rolls. */
export type BoonRarityCheck = 'Rare' | 'Epic' | 'Heroic' | 'Duo' | 'Legendary';
export type BoonRarityValues = Readonly<Record<BoonRarityCheck, number>>;
export type BoonRarityOverride = Readonly<Partial<BoonRarityValues>>;
export type BoonRarityRollOrder = readonly TraitRarity[];
export interface BoonRarityContribution {
  readonly additive?: BoonRarityOverride;
  readonly multiplicative?: BoonRarityOverride;
}

/** The player-facing boon-rarity vocabulary a declaration participates in.
 *
 * `none` is explicit for every planner-rarityless trait. It covers Hammers,
 * whose independent Rank I/II state is not rarity, and NPC traits whose source
 * uses internal scaling tiers without exposing or mutating boon rarity.
 */
export type TraitRarityDomain =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'ranked';
      readonly freshOfferRarities: readonly TraitRarity[];
      readonly equippedRarities: readonly TraitRarity[];
    };

export type TraitElement = 'Aether' | 'Earth' | 'Air' | 'Fire' | 'Water';

/** The elements a highest-count requirement compares; Aether is not one. */
export const BASE_TRAIT_ELEMENTS: readonly TraitElement[] = Object.freeze([
  'Earth',
  'Air',
  'Fire',
  'Water',
]);

/** The largest base-element count, which a `highestBaseElementCount` requirement reads. */
export function highestBaseElementCount(
  elementCounts: Readonly<Record<TraitElement, number>>,
): number {
  return Math.max(...BASE_TRAIT_ELEMENTS.map((element) => elementCounts[element]));
}

/**
 * One number for a rarityless trait, one per acquisition ordinal for a
 * rarityless NPC menu trait, else one per equipped rarity.
 */
export type TraitMaxStatValue =
  number | TraitAcquisitionOrdinalValues | Readonly<Record<InRunTraitRarity, number>>;

/** Source max-stat properties of an equipped trait beyond flat `PropertyChanges`. */
export type TraitMaxStatEffect =
  | {
      /** `MaxHealthMultiplier`/`MaxManaMultiplier`: each adds its excess over one. */
      readonly kind: 'multiplier';
      readonly maxHealth?: TraitMaxStatValue;
      readonly maxMana?: TraitMaxStatValue;
    }
  /** `MaxManaToMaxHealthConversion`: this fraction of `ceil(max Magick)` as flat health. */
  | { readonly kind: 'manaToHealthConversion'; readonly fraction: TraitMaxStatValue }
  /** `MultipliedByElement`: a flat amount per current count of the trait's `elementalMultiplier`. */
  | {
      readonly kind: 'perElement';
      readonly element: TraitElement;
      readonly stat: MaxStatKey;
      readonly amount: number;
    }
  /** `CircePetMultiplier`: multiplies the equipped familiar's stacks. */
  | {
      readonly kind: 'familiarStackMultiplier';
      /** By acquisition ordinal; each acquisition multiplies the stacks. */
      readonly multiplier: TraitAcquisitionOrdinalValues;
    };

/**
 * Lasting hero armor a held trait sets (`CostumeArmor`, `HephaestusArmor`),
 * full under the no-damage assumption.
 */
export interface TraitArmor {
  /** Native armor `Source`: only the first held trait of one source sets armor. */
  readonly source: string;
  readonly amount:
    | {
        readonly kind: 'byRarity';
        readonly byRarity: Readonly<Record<InRunTraitRarity, number>>;
        /** `AbsoluteStackValues`: unscaled armor per Pom level above 1; the last repeats. */
        readonly levelBonuses: readonly number[];
      }
    /** Rarityless NPC traits; Dream menus grant the entered-biome rarity. */
    | {
        readonly kind: 'byAcquisitionOrdinal';
        readonly byAcquisitionOrdinal: TraitAcquisitionOrdinalValues;
      };
}

/**
 * Source `ActivationRequirements` over element counts: the trait's effect
 * applies only while the requirement holds.
 */
export type TraitActivationRequirement =
  | {
      /** Every listed element at or above its minimum. */
      readonly kind: 'elementMinimums';
      readonly minimums: Readonly<Partial<Record<TraitElement, number>>>;
    }
  /** `HighestBaseElementCount`: the largest of Earth, Air, Fire and Water. */
  | { readonly kind: 'highestBaseElementCount'; readonly minimum: number };

/**
 * One declaration-owned, scalable god-trait rarity floor, applied while its
 * trait's activation requirement holds.  This intentionally
 * remains a closed product rather than a general trait-effect language.
 */
export interface ScalableGodTraitRarityFloorEffect {
  readonly fromRarity: 'Common';
  readonly minimumRarity: 'Rare';
}

export interface ProperUpbringingEffect extends ScalableGodTraitRarityFloorEffect {
  readonly boonRarityContribution: BoonRarityContribution;
}

/** One acquisition-time transition targeting exactly one equipped trait. */
export interface PromoteGodTraitToHeroicAcquisition {
  readonly kind: 'promoteGodTraitToHeroic';
  readonly target: 'superchargeableGodTrait';
}

/** Player-facing Rank II progression for one eligible equipped Daedalus Hammer. */
export interface UpgradeHammerToRank2Acquisition {
  readonly kind: 'upgradeHammerToRank2';
  readonly target: 'upgradableHammer';
  readonly targetCountByAcquisitionOrdinal: readonly [number, number, number, number];
}

export type TargetedTraitAcquisition =
  PromoteGodTraitToHeroicAcquisition | UpgradeHammerToRank2Acquisition;

export type TraitOrdinaryBoonSlot = 'Melee' | 'Secondary' | 'Ranged' | 'Rush' | 'Mana';
export type TraitEquipmentSlot = TraitOrdinaryBoonSlot | 'Spell';

export type DirectTraitSetKey = 'earth' | 'fire' | 'air' | 'water';

/** One closed source-owned direct-grant pair. This is deliberately narrower
 * than a generic trait callback/effect language. */
export interface DirectTraitSetDeclaration {
  readonly key: DirectTraitSetKey;
  readonly traitKeys: readonly [string, string];
}

/** Selection either equips, produces declared concrete pickups, or has no
 * modeled run effect. Pickup detail remains owned by the acquisition entry. */
export type TraitSelectedDisposition =
  | { readonly kind: 'equip' }
  | {
      /** Icarus equips the source, then increases the eligible trait occupying this slot. */
      readonly kind: 'upgradeOccupiedBoonSlot';
      readonly slot: 'Melee' | 'Secondary';
      readonly levelCountByAcquisitionOrdinal: TraitAcquisitionOrdinalValues;
    }
  | {
      readonly kind: 'naturalSelection';
      readonly slots: readonly [
        TraitOrdinaryBoonSlot,
        TraitOrdinaryBoonSlot,
        TraitOrdinaryBoonSlot,
        TraitOrdinaryBoonSlot,
        TraitOrdinaryBoonSlot,
      ];
      readonly levelCount: 8;
    }
  | {
      readonly kind: 'ransom';
      readonly removeGiverKey: 'Hera' | 'Zeus';
      readonly buffGiverKey: 'Hera' | 'Zeus';
      readonly levelsPerRemovedIdentity: 4;
    }
  | {
      readonly kind: 'steadyGrowth';
      readonly intervalsByRarity: Readonly<Record<'Common' | 'Rare' | 'Epic' | 'Heroic', number>>;
    }
  | {
      /** Equips the outer trait, then resolves one direct rarityless grant per set. */
      readonly kind: 'directTraitSets';
      readonly sets: readonly [
        DirectTraitSetDeclaration,
        DirectTraitSetDeclaration,
        DirectTraitSetDeclaration,
        DirectTraitSetDeclaration,
      ];
    }
  | {
      /** Echo always equips the outer rarityless identity before this closed effect settles. */
      readonly kind: 'echo';
      readonly effect: 'numericNoOp' | 'survive' | 'doubleLevel' | 'lastRunBoon' | 'lastReward';
    }
  | {
      /**
       * Fight Fight Fight's acquired fraction loses `decay` at each room departure
       * after the first; the trait is removed once it is no longer positive.
       */
      readonly kind: 'echo';
      readonly effect: 'roomDecay';
      readonly startFractionByAcquisitionOrdinal: TraitAcquisitionOrdinalValues;
      readonly decay: number;
    }
  | {
      /** Gift Gift Gift snapshots the current eligible keepsake into this equipped identity. */
      readonly kind: 'echo';
      readonly effect: 'repeatKeepsake';
      readonly excludedKeepsakeKeys: readonly string[];
    }
  | {
      /** One equipped Echo trait duplicates the first eligible World Shop acquisition. */
      readonly kind: 'echo';
      readonly effect: 'doubleShop';
      readonly excludedRewardTypes: readonly string[];
    }
  | {
      /** Hermes Travel Deal: numeric discount is catalog truth while simulation uses one refill. */
      readonly kind: 'worldShopRestock';
      readonly refillCount: 1;
      readonly discountByRarity: Readonly<Record<'Common' | 'Rare' | 'Epic' | 'Heroic', number>>;
    }
  | { readonly kind: 'advanceCurrentKeepsake'; readonly rankBonus: 1 }
  | {
      readonly kind: 'circe';
      readonly effect: 'activateArcana' | 'promoteArcana' | 'disableFear';
      readonly selectionCountByAcquisitionOrdinal: TraitAcquisitionOrdinalValues;
    }
  | {
      readonly kind: 'producePickups';
      readonly producerLifecycleKey: string;
      readonly pickups: readonly TraitPickupDeclaration[];
      /**
       * Its pickups spawn through `GiveRandomConsumables` with `NotRequiredPickup`,
       * which a Dream run's `CanSpawnDreamReward` room still makes required objects.
       */
      readonly dreamRewardRoomRequired?: true;
      /** Repeating producers defer these pickups to each qualifying encounter-end threshold. */
      readonly clock?: {
        readonly kind: 'qualifyingEncounterEndEffects';
        readonly intervalByAcquisitionOrdinal: TraitAcquisitionOrdinalValues;
      };
    }
  | { readonly kind: 'seaStar' }
  | { readonly kind: 'noOp' };

export interface TraitPickupDeclaration {
  readonly key: string;
  readonly rewardType: string;
  /** This physical pickup appears only at and after the declared acquisition position. */
  readonly minimumAcquisitionOrdinal?: 2 | 3 | 4;
  /** Buried Treasure's Bones drop does not exist when the source is a Story reward. */
  readonly excludeStorySource?: true;
  /** Gold this `Currency` pickup pays before the money multiplier, by the trait's acquisition ordinal. */
  readonly goldByAcquisitionOrdinal?: TraitAcquisitionOrdinalValues;
  /** Rerolls this `RerollDrop` pickup adds when collected (`AddRerolls`), by the trait's acquisition ordinal. */
  readonly rerollsByAcquisitionOrdinal?: TraitAcquisitionOrdinalValues;
}

/** The only acquisition-ordinal matrix supported for the audited NPC effects. */
export type TraitAcquisitionOrdinalValues = readonly [number, number, number, number];

/**
 * A held trait's gold effect: a money multiplier term (`MoneyMultiplier`), a
 * money-reward bonus term on non-NPC money pickups (`MoneyRewardBonus`), or a
 * loan that takes the held gold at acquisition and returns it with interest at
 * the next non-final boss (`ReturnGold`), or a chance per kill to drop an NPC
 * money pickup, at most `dropCap` per room (`DropOnKill`, Wealth from the Dead).
 */
export type TraitGoldEffect =
  | {
      readonly kind: 'moneyMultiplier' | 'moneyRewardBonus';
      readonly byRarity: Readonly<Record<InRunTraitRarity, number>>;
    }
  | {
      readonly kind: 'goldOnKill';
      /** Per kill, before the luck multiplier. */
      readonly chance: number;
      readonly dropCap: number;
      readonly goldByAcquisitionOrdinal: TraitAcquisitionOrdinalValues;
    }
  | { readonly kind: 'loan'; readonly returnByRarity: Readonly<Record<InRunTraitRarity, number>> };

/** Complete selected-disposition facts resolved once at an exact acquisition ordinal. */
export interface ResolvedTraitAcquisitionOrdinalEffect {
  readonly pickups: readonly TraitPickupDeclaration[];
  readonly levelCount?: number;
  readonly clockInterval?: number;
  readonly circeSelectionCount?: number;
  readonly roomDecayStartFraction?: number;
  readonly roomsPerUpgradeMaxMana?: number;
  readonly armor?: number;
}

/** Native Stone procs on `GodLoot or TreatAsGodLootByShops` loot without `BlockDoubleBoon`. */
export function concaveStoneProcGiver(giver: TraitGiverDeclaration | undefined): boolean {
  return giver?.shopAwareGodTrait === true && giver.blocksConcaveStone !== true;
}

export function acquisitionOrdinalValue(
  values: TraitAcquisitionOrdinalValues,
  ordinal: number,
): number {
  if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > values.length)
    throw new Error(`unsupported acquisition ordinal ${ordinal}`);
  return values[ordinal - 1]!;
}

/** Resolves only the declaration-backed NPC values which vary by acquisition position. */
export function resolveTraitAcquisitionOrdinalEffect(
  disposition: TraitSelectedDisposition,
  ordinal: number,
  roomsPerUpgradeGrowth?: TraitDeclaration['roomsPerUpgradeGrowth'],
  armor?: TraitDeclaration['armor'],
): ResolvedTraitAcquisitionOrdinalEffect {
  const resolved = resolveDispositionOrdinalEffect(disposition, ordinal);
  return roomsPerUpgradeGrowth === undefined && armor?.amount.kind !== 'byAcquisitionOrdinal'
    ? resolved
    : Object.freeze({
        ...resolved,
        ...(roomsPerUpgradeGrowth === undefined
          ? {}
          : {
              roomsPerUpgradeMaxMana: acquisitionOrdinalValue(
                roomsPerUpgradeGrowth.maxManaByAcquisitionOrdinal,
                ordinal,
              ),
            }),
        ...(armor?.amount.kind === 'byAcquisitionOrdinal'
          ? { armor: acquisitionOrdinalValue(armor.amount.byAcquisitionOrdinal, ordinal) }
          : {}),
      });
}

function resolveDispositionOrdinalEffect(
  disposition: TraitSelectedDisposition,
  ordinal: number,
): ResolvedTraitAcquisitionOrdinalEffect {
  if (disposition.kind === 'circe')
    return Object.freeze({
      pickups: Object.freeze([]),
      circeSelectionCount: acquisitionOrdinalValue(
        disposition.selectionCountByAcquisitionOrdinal,
        ordinal,
      ),
    });
  if (disposition.kind === 'echo' && disposition.effect === 'roomDecay')
    return Object.freeze({
      pickups: Object.freeze([]),
      roomDecayStartFraction: acquisitionOrdinalValue(
        disposition.startFractionByAcquisitionOrdinal,
        ordinal,
      ),
    });
  if (disposition.kind === 'upgradeOccupiedBoonSlot')
    return Object.freeze({
      pickups: Object.freeze([]),
      levelCount: acquisitionOrdinalValue(disposition.levelCountByAcquisitionOrdinal, ordinal),
    });
  if (disposition.kind !== 'producePickups') return Object.freeze({ pickups: Object.freeze([]) });
  if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > 4)
    throw new Error(`unsupported acquisition ordinal ${ordinal}`);
  const pickups = disposition.pickups.filter(
    (pickup) =>
      pickup.minimumAcquisitionOrdinal === undefined || ordinal >= pickup.minimumAcquisitionOrdinal,
  );
  return Object.freeze({
    pickups: Object.freeze(pickups),
    ...(disposition.clock === undefined
      ? {}
      : {
          clockInterval: acquisitionOrdinalValue(
            disposition.clock.intervalByAcquisitionOrdinal,
            ordinal,
          ),
        }),
  });
}

export type HexLayoutKey = 'Lung' | 'Pyramid' | 'Maze' | 'Nacelle';

/** Source pool of a tree node: Keystone is Rare, Legendary is Epic, Olympian nodes are God Sent. */
export type HexNodeKind =
  'repeatable' | 'keystone' | 'legendary' | 'olympianSpell' | 'olympianCount';

/** One `Structure[depth][slot]` node, keyed `depth:slot`. */
export interface HexLayoutNodeDeclaration {
  readonly key: string;
  readonly depth: number;
  readonly slot: number;
  readonly kind: HexNodeKind;
  /** Slots at the next depth. */
  readonly linkTo: readonly number[];
  /** Slots at the previous depth linking here; derived from `linkTo`. */
  readonly linkFrom: readonly number[];
  /** Also available from an invested or queued `linkTo` node. */
  readonly bidirectional: boolean;
  readonly gridOffsetX: number;
  readonly gridOffsetY: number;
}

export interface HexLayoutDeclaration {
  readonly key: HexLayoutKey;
  readonly label: string;
  /** Ordered by depth, then slot. */
  readonly nodes: CatalogCollection<HexLayoutNodeDeclaration>;
  /** Derived: nodes other than the God Sent pair. */
  readonly baseCapacity: number;
  /** Derived: keystone nodes. */
  readonly rareCount: number;
  /** Derived: legendary nodes. */
  readonly epicCount: number;
}

export interface HexTalentCandidateDeclaration {
  readonly key: string;
  readonly label: string;
}

/** Common talent drawn by repeatable nodes; `MaxCount` caps its refills. */
export interface HexRepeatableTalentDeclaration {
  readonly key: string;
  readonly label: string;
  readonly maxCount?: number;
}

export interface HexGodSentDeclaration {
  readonly providerKey: string;
  readonly forceKeepsakeKey: string;
  readonly olympianTalentKey: string;
  readonly olympianTalentLabel: string;
  readonly lineageTalentKey: string;
  readonly lineageTalentLabel: string;
  readonly capacityDelta: 2;
}

/** Frozen high-value outcome data for one generated Hex tree. */
export interface HexDeclaration {
  readonly spellTraitKey: string;
  readonly label: string;
  readonly layouts: CatalogCollection<HexLayoutDeclaration>;
  readonly rareCandidates: CatalogCollection<HexTalentCandidateDeclaration>;
  readonly epicCandidates: CatalogCollection<HexTalentCandidateDeclaration>;
  /** Source `Talents.Repeatable` in draw-list order. */
  readonly repeatableCandidates: CatalogCollection<HexRepeatableTalentDeclaration>;
  readonly godSent: HexGodSentDeclaration;
}

export type TraitOfferContextKey = 'devotionRoom' | 'blockGiftBoons' | 'circeRemovableFearVow';

/** Source `HeroData.BoonData`: the ordinary replacement roll and its save-progress gate. */
export interface BoonReplacementDeclaration {
  /** `ReplaceChance`. */
  readonly chance: number;
  /** Routes whose save profile fails `GameStateRequirements`; they never roll. */
  readonly excludedRouteKeys: readonly string[];
}

export type TraitRequirementExpression =
  | {
      readonly kind: 'all';
      readonly requirements: readonly TraitRequirementExpression[];
    }
  | {
      /** The Hex God Sent Olympian talent is invested; a folded Hex fact. */
      readonly kind: 'investedHexOlympianTalent';
    }
  | {
      readonly kind: 'anyEquippedTrait';
      readonly traitKeys: readonly string[];
    }
  | {
      readonly kind: 'notEquippedTrait';
      readonly traitKeys: readonly string[];
    }
  | {
      readonly kind: 'elementCount';
      readonly element: TraitElement;
      readonly minimum: number;
    }
  | {
      readonly kind: 'highestBaseElementCount';
      readonly minimum: number;
    }
  | {
      readonly kind: 'godBoonRarityCount';
      readonly rarity: TraitRarity;
      readonly minimum: number;
      readonly maximum?: number;
    }
  | {
      readonly kind: 'rarifiableTrait';
    }
  | {
      readonly kind: 'upgradableTrait';
    }
  | {
      readonly kind: 'offerContext';
      readonly context: TraitOfferContextKey;
      readonly required: boolean;
    }
  | {
      readonly kind: 'anyActiveArcana';
      readonly traitKeys: readonly string[];
    }
  | {
      readonly kind: 'manualArcanaGraspCost';
      readonly minimum: number;
    }
  | {
      readonly kind: 'routeKeyNot';
      readonly routeKey: string;
    };

export interface WeaponDeclaration {
  readonly key: string;
  readonly label: string;
  /** The weapon's one-word name, used where the full label does not fit. */
  readonly shortLabel: string;
  readonly aspectKeys: readonly string[];
  readonly defaultAspectKey: string;
}

export interface AspectDeclaration {
  readonly key: string;
  readonly label: string;
  readonly weaponKey: string;
  readonly startingTrait?: { readonly traitKey: string; readonly giverKey: string };
  /** Bounds in the stable authored Persephone encoding, not native roll values; upgraded at Perfect. */
  readonly traitOfferLevelBonus?: {
    readonly maximumBonus: number;
    readonly upgradedMaximumBonus: number;
  };
  /** Flat maximum at the planner's rank V, and at rank VI (Perfect). */
  readonly maxStatBonus?: {
    readonly stat: MaxStatKey;
    readonly amount: number;
    readonly upgradedAmount: number;
  };
}

export interface HammerCompatibility {
  readonly weaponKey: string;
  readonly aspectKeys: readonly string[];
  /** Source-declared internal Legendary level, presented by the planner as Rank II. */
  readonly supportsRankII: boolean;
}

export interface TraitDeclaration {
  readonly key: string;
  readonly label: string;
  /** A shorter name where the label is too long for a compact line; absent, the label serves. */
  readonly shortLabel?: string;
  readonly rarityDomain: TraitRarityDomain;
  /** Current-state and offer-context predicates used by every offer source. */
  readonly eligibilityRequirements: readonly TraitRequirementExpression[];
  /** Native boon prerequisite groups used by ordinary generation only. */
  readonly linkedBoonRequirements: readonly TraitRequirementExpression[];
  readonly equipmentSlot?: TraitEquipmentSlot;
  readonly elementContributions: Readonly<Partial<Record<TraitElement, number>>>;
  readonly usesBoonRarity: boolean;
  /** A linked priority seed of the initial offer, inserted at this chance or skipped. */
  readonly linkedPriorityChance?: number;
  readonly isCoreGodTrait: boolean;
  readonly blockStacking: boolean;
  /** Source `BlockOfferIfPreviouslyPicked`; survives later trait removal. */
  readonly blockOfferIfPreviouslyPicked: boolean;
  readonly blockInRunRarify: boolean;
  /** A qualifying non-final boss payout blocks this equipped instance from later rarification. */
  readonly nonFinalBossRarityBlock?: true;
  readonly excludeFromRarityCount: boolean;
  /** Source `InheritFrom UnityTrait`: native presents this trait as an Infusion. */
  readonly unityTrait?: true;
  readonly activationRequirement?: TraitActivationRequirement;
  /** Source `ElementalMultipliers`: the element whose current count scales this trait. */
  readonly elementalMultiplier?: TraitElement;
  readonly rarityFloorEffect?: ProperUpbringingEffect;
  readonly targetedAcquisition?: TargetedTraitAcquisition;
  /**
   * The largest current level from which an in-run level or rarity upgrade
   * still changes this trait. This is intentionally declaration-owned so
   * Pom-derived effects and generic in-run rarity promotion agree.
   */
  readonly maximumEligibleLevelByRarity?: Readonly<Record<InRunTraitRarity, number>>;
  readonly selectedDisposition: TraitSelectedDisposition;
  readonly selfExclusion?: string;
  readonly hammerCompatibility?: HammerCompatibility;
  /**
   * Source `RoomRewardBonus`: the multiplier this equipped trait applies to a
   * produced pickup's resources, by resource key and equipped rarity.
   */
  readonly resourceRewardBonus?: Readonly<
    Record<string, Readonly<Record<InRunTraitRarity, number>>>
  >;
  /** What holding this trait does to gold, by its equipped rarity. */
  readonly gold?: TraitGoldEffect;
  /** Source `LuckMultiplier` by equipped rarity: it scales chance-on-kill drops. */
  readonly luckMultiplierByRarity?: Readonly<Record<InRunTraitRarity, number>>;
  /** Source `RoomsPerUpgrade` max Magick growth at every `interval` qualifying encounter ends. */
  readonly roomsPerUpgradeGrowth?: {
    readonly interval: number;
    /** Dream menus grant the entered-biome rarity; ordinary routes reach only the first. */
    readonly maxManaByAcquisitionOrdinal: TraitAcquisitionOrdinalValues;
  };
  /**
   * Source `GrantRandomMaxHealth`: an integer max-health roll from the acquired
   * rarity's minimum through that minimum plus `width`, equal at every rarity.
   */
  readonly acquisitionMaxHealthRoll?: {
    readonly minimumByRarity: Readonly<Record<InRunTraitRarity, number>>;
    readonly width: number;
  };
  readonly maxStatEffect?: TraitMaxStatEffect;
  readonly armor?: TraitArmor;
  /** Acquiring it permanently re-adds the equipped aspect at Perfect (rank VI). */
  readonly raisesAspectToPerfect?: true;
  /** Its native offer requirement reads Death Defiance state, which the planner does not model. */
  readonly offerDependsOnDeathDefiance?: true;
  /**
   * The game removes it in combat, which the planner assumes undamaged: as its
   * armor breaks, or as each dodge decays its chance away.
   */
  readonly combatRemoval?: 'armorBreak' | 'dodgeDecay';
}

/** The rarity controls a giver exposes while authoring a fresh offer. */
export type TraitGiverRarityPolicy =
  | { readonly kind: 'none' }
  | { readonly kind: 'fixed'; readonly rarity: TraitRarity }
  | { readonly kind: 'selectable'; readonly rarities: readonly TraitRarity[] };

export interface TraitGiverDeclaration {
  readonly key: string;
  readonly label: string;
  readonly providerKind: TraitProviderKind;
  /** Exact `IsGodTrait(_, { ForShop = true })` giver membership; not provider-kind inference. */
  readonly shopAwareGodTrait: boolean;
  /** Source `BlockDoubleBoon`: this giver's screens never proc Concave Stone. */
  readonly blocksConcaveStone?: true;
  readonly traitKeys: readonly string[];
  /** Source-declared priority/core traits used by first Olympian offers. */
  readonly priorityTraitKeys: readonly string[];
  readonly rarityPolicy: TraitGiverRarityPolicy;
  /** Source `RarityRollOrder`; absent means the catalog-wide boon default. */
  readonly boonRarityRollOrder?: BoonRarityRollOrder;
  /** Closed source-menu participation normalized for Calling Card. */
  readonly callingCardMenu: boolean;
  readonly denialParticipates?: boolean;
  /**
   * On Dream runs its menu sets each option to `RarityUpgradeOrder[EnteredBiomes]`
   * (EventLogic.lua); standard menus are Common, equal in value at their
   * positions. An acquired trait retains its acquisition ordinal.
   */
  readonly acquisitionOrdinalMenu?: true;
  /** Its offer screen shows the native reroll button (no `BlockReroll`, not a Hammer). */
  readonly screenReroll: boolean;
  /** Ordered initial-spell button bonuses, owned by the SpellDrop giver. */
  readonly selectedOptionPathPointBonuses?: readonly [0, 1, 2];
}

/** One giver-preserving source variant in Echo's audited previous-run approximation. */
export interface EchoLastRunBoonVariantDeclaration {
  readonly key: string;
  readonly giverKey: string;
  readonly traitKey: string;
  /** Present only when source `GetLootSourceName` records this provider. */
  readonly lootHistorySource?: string;
}

export interface EchoLastRunBoonCatalog {
  readonly variants: CatalogCollection<EchoLastRunBoonVariantDeclaration>;
}

export interface TraitOfferContextDeclaration {
  readonly key: TraitOfferContextKey;
  readonly kind: 'roomRewardType' | 'roomFlag' | 'authoredCondition';
  /** The room's `ChosenRewardType` this context holds in. */
  readonly roomRewardType?: string;
  readonly roomFlag?: 'BlockGiftBoons';
  readonly authoredCondition?: 'circeRemovableFearVow';
}

/** What a reward's producer passes to its loot's spawn build alone. */
export interface TraitOfferSpawnArgumentsDeclaration {
  readonly rewardType: string;
  /** `BlockRarities`: rarities the spawn build writes as present zero chances. */
  readonly blockRarities: readonly TraitRarity[];
}

export interface TraitCatalog {
  readonly rarityOrder: readonly ['Common', 'Rare', 'Epic', 'Heroic'];
  readonly elements: readonly TraitElement[];
  readonly baseElements: readonly ['Earth', 'Air', 'Fire', 'Water'];
  readonly offerContexts: CatalogCollection<TraitOfferContextDeclaration>;
  readonly offerSpawnArguments: CatalogCollection<TraitOfferSpawnArgumentsDeclaration>;
  readonly weapons: CatalogCollection<WeaponDeclaration>;
  readonly aspects: CatalogCollection<AspectDeclaration>;
  readonly traits: CatalogCollection<TraitDeclaration>;
  readonly givers: CatalogCollection<TraitGiverDeclaration>;
  /** Source `TraitRarityData.BoonRarityRollOrder`. */
  readonly boonRarityRollOrder: BoonRarityRollOrder;
  /** Complete source base ledgers for the only fresh-roll providers this slice supports. */
  readonly boonRarityBases: Readonly<Record<'olympian' | 'hermes', BoonRarityValues>>;
  readonly boonReplacement: BoonReplacementDeclaration;
  readonly chaos: ChaosTraitCatalog;
  readonly echoLastRunBoon: EchoLastRunBoonCatalog;
  readonly hexes: CatalogCollection<HexDeclaration>;
}
