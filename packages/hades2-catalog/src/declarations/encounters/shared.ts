import type { EncounterGate } from '@run-planner/engine/catalog-schema';
import type { RequirementExpression } from '@run-planner/engine/requirements';
import type {
  RawEncounterDefinitionDeclaration,
  RawEncounterEnvelopeDeclaration,
  RawEncounterFixedSpawn,
  RawEncounterSetDeclaration,
} from './types';

/** One native fixed spawn in an all-fixed roster. */
export function spawn(enemyKey: string, count: number): RawEncounterFixedSpawn {
  return { enemyKey, count };
}

/**
 * A Trial's gate: StartDevotionTest starts combat once either god's loot is
 * used (EncounterData_Devotion.lua:52; EncounterLogic.lua:1698-1729), and
 * gives lootA at (-85, 35) and lootB at (85, -35) from the loot point
 * (EncounterLogic.lua:1686, 1692), with no mirror in a flipped room (scripts
 * negate their own offsets there, PresentationBiomeQ.lua:873-876).
 */
export const devotionGate: EncounterGate = {
  kind: 'useItemRole',
  roles: ['lootA', 'lootB'],
  spawnOffsets: { lootA: { x: -85, y: 35 }, lootB: { x: 85, y: -35 } },
};

const roomReward = {
  kind: 'countedChoice',
  storeKeys: ['RunProgress', 'MetaProgress'],
  eligibleRewardTypes: [],
  ineligibleRewardTypes: [],
  producerLifecycleKey: 'RoomReward',
} as const;

function rewardWheel(key: string) {
  return {
    kind: 'rewardWheel' as const,
    key,
    reward: roomReward,
    defaultStoreKey: 'RunProgress',
    offerKeys: ['offer1', 'offer2'],
    offerCount: { min: 1, max: 2, defaultValue: 1 },
    picked: 'exactlyOne' as const,
  };
}

export const sharedEncounterEnvelopes = [
  { key: 'EmptyEncounter', kind: 'none', slots: [] },
  {
    key: 'SingleEncounter',
    // StartRoom starts the room's one encounter (RoomLogic.lua:1336).
    kind: 'single',
    slots: [{ key: 'Encounter', activation: 'always' }],
  },
  {
    key: 'ShipEncounter',
    // StartRoom starts each phase once the previous returns (RoomLogic.lua:1318-1328); each
    // combat phase's first event rolls its wheels (ShipsEncounterSetup, RoomLogic.lua:1375).
    kind: 'wheelPhases',
    slots: [
      { key: 'Intro', activation: 'always' },
      {
        key: 'Combat1',
        activation: 'always',
        rewardAttachment: rewardWheel('wheel1'),
      },
      {
        key: 'Combat2',
        activation: 'templateControlled',
        activationRequirement: {
          kind: 'counterRange',
          axis: 'biomeEncounterDepth',
          range: { min: 2, max: 5 },
        },
        rewardAttachment: rewardWheel('wheel2'),
      },
    ],
  },
  {
    key: 'PEncounter',
    // StartRoom starts each encounter once the previous returns (RoomLogic.lua:1318-1328).
    kind: 'sequential',
    slots: [
      { key: 'Intro', activation: 'always' },
      { key: 'Combat', activation: 'always' },
    ],
  },
  {
    key: 'FieldsEncounter',
    // Each cage's encounter starts when the player uses the cage (StartFieldsEncounter,
    // EncounterLogic.lua:2890, 2939).
    kind: 'playerActivatedCages',
    // StartFieldsEncounter (EncounterLogic.lua:2890-2938) starts a cage as
    // MapState.EncounterOverride and never makes it CurrentRoom.Encounter, whose
    // store CheckMoneyDrop drains (RoomLogic.lua:2361-2376): cage kills drain the
    // room's Passive encounter store.
    slots: [
      { key: 'Passive', activation: 'always' },
      {
        key: 'Cage01',
        activation: 'templateControlled',
        rewardAttachment: { kind: 'localReward', groupKey: 'cages', slotKey: 'cage1' },
        moneyStoreSlotKey: 'Passive',
      },
      {
        key: 'Cage02',
        activation: 'templateControlled',
        rewardAttachment: { kind: 'localReward', groupKey: 'cages', slotKey: 'cage2' },
        moneyStoreSlotKey: 'Passive',
      },
      {
        key: 'Cage03',
        activation: 'templateControlled',
        rewardAttachment: { kind: 'localReward', groupKey: 'cages', slotKey: 'cage3' },
        moneyStoreSlotKey: 'Passive',
      },
    ],
  },
] as const satisfies readonly RawEncounterEnvelopeDeclaration[];

export const sharedEncounterDefinitions = [
  { key: 'Empty', label: 'Empty', kind: 'nonCombat', countsEncounterDepth: false },
  { key: 'OpeningEmpty', label: 'Opening empty', kind: 'nonCombat', countsEncounterDepth: false },
  {
    key: 'PIntroDreamRunEmpty',
    label: 'Dream entrance',
    kind: 'nonCombat',
    countsEncounterDepth: false,
  },
  {
    key: 'HealthRestore',
    label: 'Health Restore',
    kind: 'nonCombat',
    countsEncounterDepth: false,
  },
  {
    key: 'Shop',
    label: 'Shop',
    kind: 'nonCombat',
    countsEncounterDepth: false,
    hostsNpcShoppingEvents: true,
  },
] as const satisfies readonly RawEncounterDefinitionDeclaration[];

export const sharedEncounterSets = [] as const satisfies readonly RawEncounterSetDeclaration[];

/** Artemis route exclusion is permanently limited to its three concrete variants. */
export const artemisEncounterKeys = ['ArtemisCombatF', 'ArtemisCombatG', 'ArtemisCombatN'] as const;

export const heraclesEncounterKeys = [
  'HeraclesCombatN',
  'HeraclesCombatO',
  'HeraclesCombatP',
] as const;

/**
 * BaseHeraclesCombat HeraclesBountyValue 20, HeraclesBountyPerWaveMin/Max 2/3
 * (EncounterData_Heracles.lua:8-10) over its three waves (EncounterLogic.lua:2314-2378).
 * After combat Heracles drops the credited total as one required `RoomMoneyDrop`
 * with a bare `CreateConsumableItem` (EnemyAILogic.lua:5332-5338).
 */
export const heraclesKillBounty = {
  goldPerMark: 20,
  marksPerWave: { min: 2, max: 3 },
  waves: 3,
  rewardType: 'RoomMoneyDrop',
  producerLifecycleKey: 'HeraclesBountyPickup',
  // Credited marks pay 0 (Heracles takes every kill, EncounterLogic.lua:2342-2378)
  // to 3 × 3 × 20; who kills is play, so a fixed 100 stands for it (GOLD_ESTIMATE_ASSUMPTIONS.md).
  goldEstimate: { value: 100, range: { min: 0, max: 180 } },
} as const;

export const icarusEncounterKeys = ['IcarusCombatO', 'IcarusCombatP'] as const;

export const athenaEncounterKeys = ['AthenaCombatP'] as const;

/** One route-wide Nemesis occurrence rule covers clean combat and the ordinary event. */
export const nemesisEncounterKeys = [
  'NemesisCombatF',
  'NemesisCombatG',
  'NemesisCombatH',
  'NemesisCombatI',
  'NemesisRandomEvent',
] as const;

/**
 * The supported field-NPC spacing identities. Later delivery
 * gates extend this exact list when they add their own declared combat encounters.
 */
export const supportedFieldNpcEncounterKeys = [
  ...artemisEncounterKeys,
  ...heraclesEncounterKeys,
  ...icarusEncounterKeys,
  ...athenaEncounterKeys,
  ...nemesisEncounterKeys,
] as const;

export const arachneEncounterKeys = ['ArachneCombatF', 'ArachneCombatG'] as const;

export const fieldNpcIncomingRewardExclusions = [
  'Boon',
  'SpellDrop',
  'Devotion',
  'HermesUpgrade',
  'WeaponUpgrade',
] as const;

export const artemisIncomingRewardExclusions = fieldNpcIncomingRewardExclusions;

export const heraclesIncomingRewardExclusions = ['Devotion'] as const;

export const arachneIncomingRewardExclusions = [
  ...fieldNpcIncomingRewardExclusions,
  'StackUpgrade',
  'TalentDrop',
] as const;

export const nemesisIncomingRewardExclusions = arachneIncomingRewardExclusions;

/**
 * EncounterData_Arachne.lua SetupArachneCombatEncounter CocoonCountMin/Max: BaseArachneCombat
 * (~28) and ArachneCombatG's own StartRoomUnthreadedEvents override (~251) both declare 8-14.
 */
export const arachneCombatCocoonCount = {
  key: 'cocoonCount',
  label: 'Cocoons',
  selection: { kind: 'cocoonCount', minimum: 8, maximum: 14 },
} as const;

export const arachneCombatCocoonRewardPoint = {
  key: 'cocoonRewardPoint',
  label: 'Reward position',
  selection: { kind: 'cocoonRewardPoint' },
} as const;

/**
 * The native gate of an enemy-triggered introduction on a fresh profile. Native
 * SetupEncounter replaces the drawn encounter only while the introduction is
 * uncompleted (RunLogic.lua:1125-1148); mature saves have completed every one.
 */
export function introductionGate(
  encounterKey: string,
  requirements: readonly RequirementExpression[],
): RequirementExpression {
  return {
    kind: 'all',
    requirements: [
      { kind: 'routeKeyEquals', routeKey: 'FreshFile' },
      { kind: 'encounterCompletionCount', encounterKeys: [encounterKey], range: { max: 0 } },
      ...requirements,
    ],
  };
}
