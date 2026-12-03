import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createAdditionalExitAddress,
  createBiomeAddress,
  createEncounterPhaseAddress,
  createShopOfferAddress,
  createExitDecisionAddress,
  createExitSelectionAddress,
  createFountainRarityOutcomeAddress,
  createHubDecisionAddress,
  createIncomingRewardAddress,
  createLocalRewardAddress,
  createLocalVisitOrderAddress,
  createLocalVisitSlotAddress,
  createNemesisRandomEventAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createPostbossKeepsakeSelectionAddress,
  createKeepsakeEquipResultAddress,
  createRouteAddress,
  createRouteStartKeepsakeSelectionAddress,
  createStartingRewardAddress,
  createRoomActionAddress,
  createRewardWheelAddress,
  createRewardWheelOfferAddress,
  createTraitOfferAddress,
  rerollAppendIndex,
  roomActionKey,
  type AuthoredNemesisRandomEventOutcome,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  loadDreamHeraArtificerEchoCheckpoint,
  loadDreamMixedHandoffCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/dream';
import {
  loadSurfaceAnvilCheckpoint,
  loadSurfaceEncounterShowcaseCheckpoint,
  loadSurfaceNCheckpoint,
  loadSurfaceNQuickBuckCheckpoint,
  loadSurfaceNOPQCheckpoint,
  loadSurfaceNOHermesShrineDeliveryCheckpoint,
  loadSurfaceNPhialIntermediateFountainCheckpoint,
  loadSurfacePSteadyGrowthShrineFrontierCheckpoint,
  loadSurfaceNResourcesCheckpoint,
  loadSurfaceScheduledLifecycleCheckpoint,
  loadSurfaceSeleneHexPathCheckpoint,
  loadSurfaceShrineTravelDealCheckpoint,
} from '@run-planner/test-fixtures/checkpoints/surface';
import {
  loadNemesisFieldsCheckpoint,
  loadNemesisPomSeaStarCheckpoint,
  loadNemesisTraitTradeCheckpoint,
  loadUnderworldArachneCocoonsCheckpoint,
  loadUnderworldAutomaticBossCheckpoint,
  loadUnderworldFGCheckpoint,
  loadUnderworldFGHCheckpoint,
  loadUnderworldFGHICheckpoint,
  loadUnderworldFMidshopPomFrontierCheckpoint,
  loadUnderworldFPoolCheckpoint,
  loadUnderworldFStygianWellCheckpoint,
  loadUnderworldFigLeafCheckpoint,
  loadUnderworldGAnomalyRosterCheckpoint,
  loadUnderworldGorgonAthenaCheckpoint,
  loadUnderworldIxionChaosCheckpoint,
  loadUnderworldTwistScyllaCheckpoint,
  loadUnderworldWorldShopTravelDealCheckpoint,
  loadUnderworldZagreusContractCheckpoint,
  underworldCheckpointArtifacts,
} from '@run-planner/test-fixtures/checkpoints/underworld';
import { catalog } from '@run-planner/hades2-catalog';
import {
  liveRoomForProjectEvaluationAssembly,
  roomLayoutAuthoringForProjectEvaluationAssembly,
  roomObjectAnchorSlotsForProjectEvaluationAssembly,
  simulateProject,
  simulateProjectAssembly,
  spawnedLootForProjectEvaluationAssembly,
  type RoomAnchorObjectKind,
} from '@run-planner/engine/simulation';
import { createFreshFileRouteProject } from '@run-planner/test-fixtures/fresh-file';
import { swapEchoAway } from '../removed-actions';
import { createGoldenEchoGiftEmbryoPendingProject } from '@planner-test/fixtures/echoGiftHammer';
import {
  createEchoGoldIAnvilDuplicateProject,
  createCompleteFGProject,
  createGoldenFGHProject,
  createGoldenFGHIProject,
  createUnderworldFWellCheckpoint,
} from '@run-planner/test-fixtures/underworld';
import {
  loadSurfaceNOPProject,
  loadSurfaceNProject,
  placeDueHermesShrineDeliveries,
  surfaceNForfeitHubBoardProject,
  surfaceShrineDeliveriesProject,
  surfaceShrineDeliverySources,
} from '@run-planner/test-fixtures/surface';
import {
  authorLegalPomResolutions,
  authorLegalTraitOffers,
  authorTestTraitsAndRequiredItems,
  collectTestRequiredItems,
  purchaseTestHermesShrineOffer,
  replaceTestPlacedItem,
  stockTestProject,
  supportedTraitOffer,
} from '@run-planner/test-fixtures/shared';
import { createReachableNaturalChaosProject } from '../structured-workspace/interaction-binding.test-support';
import {
  appendRoomAction,
  authoredOccurrence,
  hub,
  occurrenceAddress,
  room,
  withoutRoomActionOrder,
  authoredHubActions,
  localVisitOrder,
  type GalleryCase,
  type GalleryStep,
} from './galleryCase';

const surfaceO = createBiomeAddress('Surface', 'O');

/** A three-phase O room where a Hermes Shrine delivery matures at Combat 1's end. */
function shipNonFinalDeliveryProject() {
  const { oShrine } = surfaceShrineDeliverySources;
  const occurrenceId = createOccurrenceId('surface-o-combat02');
  const occurrence = createOccurrenceAddress(surfaceO, occurrenceId);
  let project = applyProjectCommand(surfaceShrineDeliveriesProject(), catalog, {
    kind: 'ReplaceShipEncounterCount',
    occurrence,
    encounterCount: 3,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'SelectEncounter',
    phase: createEncounterPhaseAddress(surfaceO, occurrence, 'Combat1'),
    encounterKey: 'IcarusCombatO',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceHermesShrineOffer',
    occurrence: oShrine,
    slotKey: 'secondLeft',
    value: { rewardType: 'MaxHealthDrop' },
  });
  project = purchaseTestHermesShrineOffer(project, catalog, oShrine, 'initial:secondLeft', {
    delay: 5,
    rushed: false,
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceRewardWheelStore',
    wheel: createRewardWheelAddress(surfaceO, occurrenceId, 'wheel2'),
    storeKey: 'RunProgress',
  });
  project = authorTestTraitsAndRequiredItems(
    applyProjectCommand(project, catalog, {
      kind: 'ReplaceRewardWheelOffer',
      offer: createRewardWheelOfferAddress(surfaceO, occurrenceId, 'wheel2', 'offer1'),
      value: { rewardType: 'RoomMoneyDrop' },
    }),
  );
  return authorLegalTraitOffers(placeDueHermesShrineDeliveries(project));
}

/** Adds an object on a free anchor through the engine's own placement command. */
function placeAnchorObject(
  biomeKey: string,
  occurrenceId: string,
  kind: RoomAnchorObjectKind,
): GalleryStep {
  return (project) => {
    const place = roomObjectAnchorSlotsForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, project),
      occurrenceAddress(project, biomeKey, occurrenceId),
    )?.objects.find((object) => object.kind === kind)?.place;
    if (place === undefined) throw new Error(`${occurrenceId} cannot place ${kind}`);
    return place;
  };
}

/** Picks up a room's live item from its live row, at the gap the live product names canonical. */
function placeLiveItem(
  biomeKey: string,
  occurrenceId: string,
  reference: RoomActionReference | RoomActionReference['kind'],
): GalleryStep {
  return (project) => {
    const live = liveRoomForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, project),
      occurrenceAddress(project, biomeKey, occurrenceId),
      'placements',
    );
    const placements = (live?.gaps ?? []).flatMap((gap) =>
      gap.items.flatMap((item) =>
        item.verbs.filter(
          (verb) =>
            verb.standing !== true &&
            verb.commands !== undefined &&
            (typeof reference === 'string'
              ? verb.reference?.kind === reference
              : roomActionKey(verb.reference!) === roomActionKey(reference)),
        ),
      ),
    );
    const kind = typeof reference === 'string' ? reference : reference.kind;
    if (placements.length === 0) throw new Error(`${occurrenceId} has no live ${kind}`);
    const canonical = placements.find((verb) => verb.canonical === true);
    if (canonical === undefined)
      throw new Error(`${occurrenceId} names no canonical placement for ${kind}`);
    return canonical.commands![0]!;
  };
}

const TRIAL_ROOM = 'surface-o-devotion';

/** The Trial room's live verbs with their edits, as the engine offers them. */
function trialLiveVerbs(project: ProjectDocument) {
  const live = liveRoomForProjectEvaluationAssembly(
    catalog,
    simulateProjectAssembly(catalog, project),
    occurrenceAddress(project, 'O', TRIAL_ROOM),
  );
  return (live?.gaps ?? []).flatMap((gap) =>
    gap.items.flatMap((item) => item.verbs.filter((verb) => verb.commands !== undefined)),
  );
}

/** One Trial god taken through its live verb. */
function trialCollect(project: ProjectDocument, acquisitionRole: 'lootA' | 'lootB') {
  const verb = trialLiveVerbs(project).find(
    (candidate) =>
      candidate.reference?.kind === 'interactIncomingReward' &&
      candidate.reference.acquisitionRole === acquisitionRole,
  );
  if (verb?.commands === undefined) throw new Error(`${TRIAL_ROOM} offers no ${acquisitionRole}`);
  return verb.commands.reduce(
    (current, command) => applyProjectCommand(current, catalog, command),
    project,
  );
}

/** The Trial room cleared from its entry, then one god taken through its live verb. */
function trialTaken(acquisitionRole: 'lootA' | 'lootB'): ProjectDocument {
  const load = loadSurfaceNOHermesShrineDeliveryCheckpoint();
  return trialCollect(applyProjectCommand(load, catalog, trialReset()(load)), acquisitionRole);
}

/** Deletes the Trial's taken Ares row, as its row's delete does. */
function trialDeleteTaken(project: ProjectDocument): ProjectCommand {
  const reference: RoomActionReference = {
    kind: 'interactIncomingReward',
    producerPoint: 'beforeCombat',
    acquisitionRole: 'lootA',
  };
  return {
    kind: 'RemoveRoomAction',
    action: createRoomActionAddress(
      createBiomeAddress(project.route.routeKey, 'O'),
      createOccurrenceId(TRIAL_ROOM),
      roomActionKey(reference),
    ),
  };
}

/** Clears a Trial room's Timeline from its entry, so neither god is taken. */
function trialReset(): (project: ProjectDocument) => ProjectCommand {
  return (project) => ({
    kind: 'ResetRoomActionsAfter',
    occurrence: occurrenceAddress(project, 'O', 'surface-o-devotion'),
    afterActionKey: null,
  });
}

/** Places a room's last unplaced spawned item through the engine's own placement command. */
function placeLastSpawned(biomeKey: string, occurrenceId: string): GalleryStep {
  return (project) => {
    const spawned = spawnedLootForProjectEvaluationAssembly(
      catalog,
      simulateProjectAssembly(catalog, project),
      occurrenceAddress(project, biomeKey, occurrenceId),
    );
    const command = spawned?.moments
      .flatMap((moment) => moment.items)
      .flatMap((item) =>
        item.placement.kind === 'unplaced' && item.placement.command !== undefined
          ? [item.placement.command]
          : [],
      )
      .at(-1);
    if (command === undefined) throw new Error(`${occurrenceId} has no unplaced spawned item`);
    return command;
  };
}

/**
 * Gives one settled boon offer in a room a rarity its giver cannot offer there, through the
 * engine's own offer command: the room's walk stops at the row collecting it.
 */
function unofferableRarity(
  biomeKey: string,
  occurrenceId: string,
  acquisitionRole: string,
  slotKey?: string,
): GalleryStep {
  return (project) => {
    const evaluation = simulateProject(catalog, project).route.biomes.find(
      (biome) => biome.biomeKey === biomeKey,
    );
    const selected = (
      evaluation !== undefined && 'rewards' in evaluation
        ? evaluation.rewards.selectedTraitOffers
        : []
    ).find((trace) => {
      const owner = trace.address.owner;
      return (
        'occurrenceId' in owner &&
        owner.occurrenceId === occurrenceId &&
        trace.address.acquisitionRole === acquisitionRole &&
        (slotKey === undefined || ('slotKey' in owner && owner.slotKey === slotKey))
      );
    });
    const offer = selected?.offer;
    if (selected === undefined || offer?.kind !== 'traits')
      throw new Error(`${occurrenceId} has no settled ${acquisitionRole} boon offer`);
    const [first, ...rest] = offer.options;
    if (first === undefined) throw new Error(`${occurrenceId} offers no boon`);
    return {
      kind: 'ReplaceTraitOffer',
      trait: selected.address,
      value: {
        ...offer,
        options: [{ ...first, rarity: first.rarity === 'Heroic' ? 'Common' : 'Heroic' }, ...rest],
      },
    };
  };
}

/** A room's object anchors by ascending id, as the Objects line numbers them. */
function anchorIds(gameName: string): readonly number[] {
  return (catalog.rooms.byKey[gameName]?.mapPoints?.challengeSwitchAnchors ?? [])
    .map((anchor) => anchor.id)
    .sort((left, right) => left - right);
}

// The trait-order-checks F rooms carry generated ids.
const loadTraitOrderChecks = underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load;
const traitOrderChecks = {
  artificerCombat: 'e9c1775e-a04b-4ed2-b749-7ef344614cbe',
  preboss: 'e157e3cb-37ae-40d9-92b0-f22621b672c3',
} as const;

// A plain F combat room that Nemesis takes over in the family cases.
const nemesisPhase = createEncounterPhaseAddress(
  createBiomeAddress('Underworld', 'F'),
  { kind: 'occurrence', occurrenceId: createOccurrenceId('golden-f-b5-e1') },
  'Encounter',
);

// The first P combat room, where Aetos and the Gorgon condition share an outcome.
const pCombat03Phase = createEncounterPhaseAddress(
  createBiomeAddress('Surface', 'P'),
  { kind: 'occurrence', occurrenceId: createOccurrenceId('surface-p-1-1-p_combat03') },
  'Combat',
);

const athenaAmulet: GalleryStep = {
  kind: 'ReplaceStartingKeepsake',
  selection: createRouteStartKeepsakeSelectionAddress('Surface'),
  keepsakeKey: 'AthenaEncounterKeepsake',
};

/** One case per Nemesis event family, each with its setup row and end outcome. */
function nemesisFamilyCases(): readonly GalleryCase[] {
  const event = createNemesisRandomEventAddress(nemesisPhase);
  const entry = (
    id: string,
    label: string,
    value: AuthoredNemesisRandomEventOutcome,
    rewardType: string,
  ): GalleryCase => ({
    id,
    label,
    shows: ['Nemesis setup row', 'encounter end outcome'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      { kind: 'SelectEncounter', phase: nemesisPhase, encounterKey: 'NemesisRandomEvent' },
      { kind: 'SelectNemesisRandomEventFamily', event, family: value.kind },
      {
        kind: 'ReplaceNemesisRandomEventInteraction',
        event,
        value: { ...value, reward: { rewardType } },
      },
      // Her interaction is a room action the player places, as the editor does.
      appendRoomAction('F', 'golden-f-b5-e1', { kind: 'interactEncounter', phaseKey: 'Encounter' }),
    ],
    target: room('F', 'golden-f-b5-e1'),
  });
  return [
    entry('nemesis-free-item', 'Nemesis free item', { kind: 'freeItem' }, 'ArmorBoost'),
    entry(
      'nemesis-free-item-death-defiance',
      'Nemesis free item: Death Defiance, offered only while one is missing',
      { kind: 'freeItem' },
      'LastStandDrop',
    ),
    entry(
      'nemesis-gold-trade',
      'Nemesis gold trade, declined',
      { kind: 'goldTrade', response: 'decline' },
      'MaxHealthDropBig',
    ),
    entry(
      'nemesis-damage-trade',
      'Nemesis damage trade',
      { kind: 'damageTrade', response: 'accept' },
      'RoomMoneyDrop',
    ),
    entry(
      'nemesis-damage-contest',
      'Nemesis damage contest',
      { kind: 'damageContest', result: 'success' },
      'MaxHealthDrop',
    ),
    // Losing keeps the planned item; she drops Consolation instead.
    entry(
      'nemesis-damage-contest-failed',
      'Nemesis damage contest, failed',
      { kind: 'damageContest', result: 'failure' },
      'MaxHealthDrop',
    ),
  ];
}

/**
 * Every Timeline gallery case, in page order. Adding a case is one entry: a project builder
 * (a checkpoint or route fixture), optional semantic commands, and the room or Hub it opens.
 */
/**
 * The FGH plan holding Time Piece, the Artificer and Sea Star (from an Oceanus Poseidon boon),
 * with Ashes left in an Oceanus Fields room's optional slot.
 */
function seaStarArtificerFieldsProject() {
  let project = applyProjectCommand(loadUnderworldFGHCheckpoint(), catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
    keepsakeKey: 'GoldifyKeepsake',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: createRouteAddress('Underworld'),
    arcanaKeys: ['MetaToRunUpgrade'],
  });
  for (const [biomeKey, occurrenceId, arcanaKeys] of [
    [
      'F',
      'golden-f-preboss-shop:boss',
      ['ChanneledCast', 'StartingGold', 'HealthRegen', 'BonusDodge', 'SprintShield'],
    ],
    [
      'G',
      'golden-g-preboss-shop:boss',
      ['LowManaDamageBonus', 'CastCount', 'MagicCrit', 'CastBuff', 'BonusHealth'],
    ],
  ] as const)
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceJudgmentArcana',
      judgment: {
        kind: 'judgmentArcana',
        routeKey: 'Underworld',
        biomeKey,
        occurrenceId: createOccurrenceId(occurrenceId),
        phaseKey: 'Encounter',
      },
      arcanaKeys,
    });
  // A god's first boon offers its core boons; Sea Star comes from a second Poseidon boon.
  const boonAt = (id: string) =>
    createIncomingRewardAddress(createBiomeAddress('Underworld', 'G'), createOccurrenceId(id));
  for (const [id, preferred] of [
    ['golden-g-b4-e1', undefined],
    ['golden-g-b6-e1', 'DoubleRewardBoon'],
  ] as const) {
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward: boonAt(id),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
    });
    const trait = createTraitOfferAddress(boonAt(id), 'source');
    const value = supportedTraitOffer(project, trait, 'Poseidon', preferred);
    if (value === undefined) throw new Error(`no supported Poseidon offer in ${id}`);
    project = applyProjectCommand(project, catalog, { kind: 'ReplaceTraitOffer', trait, value });
  }
  // Later boons whose god Poseidon's place takes are Poseidon's too.
  for (const reward of [
    boonAt('golden-g-b7-e1'),
    createIncomingRewardAddress(
      createBiomeAddress('Underworld', 'H'),
      createOccurrenceId('golden-h-miniboss01'),
    ),
  ])
    project = replaceTestPlacedItem(project, {
      kind: 'ReplaceIncomingReward',
      reward,
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
    });
  // Later offers and Pom targets follow the changed boons.
  project = authorLegalPomResolutions(authorTestTraitsAndRequiredItems(project));
  return applyProjectCommand(project, catalog, {
    kind: 'ReplaceLocalReward',
    reward: createLocalRewardAddress(
      createBiomeAddress('Underworld', 'H'),
      createOccurrenceId('golden-h-combat02'),
      'optionalRewards',
      'optional2',
    ),
    value: { rewardType: 'MetaCardPointsCommonDrop' },
  });
}

/** Surface N with Sea Star from the pre-Hub's Poseidon boon and a Pom left on the ground. */
function seaStarPomProject() {
  const nBiome = createBiomeAddress('Surface', 'N');
  const boon = (id: string) =>
    ({
      kind: 'ReplaceIncomingReward',
      reward: createIncomingRewardAddress(nBiome, createOccurrenceId(`surface-n-${id}`)),
      value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
    }) as const;
  let project = replaceTestPlacedItem(loadSurfaceNCheckpoint(), boon('prehub'));
  project = replaceTestPlacedItem(project, boon('combat10'));
  const trait = createTraitOfferAddress(
    createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-prehub')),
    'source',
  );
  const value = supportedTraitOffer(project, trait, 'Poseidon', 'DoubleRewardBoon');
  if (value === undefined) throw new Error('no supported Sea Star offer');
  project = applyProjectCommand(project, catalog, { kind: 'ReplaceTraitOffer', trait, value });
  project = replaceTestPlacedItem(project, {
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(nBiome, createOccurrenceId('surface-n-combat11-sideDoor1')),
    value: { rewardType: 'StackUpgrade' },
  });
  return withoutRoomActionOrder(project, 'N', 'surface-n-combat11-sideDoor1');
}

/** The G Chaos room's picked curse made Enshrouded, so the next doors open under it. */
function enshroudedChaosProject() {
  const project = structuredClone(loadUnderworldIxionChaosCheckpoint());
  const chaos = project.route.biomes
    .find((biome) => biome.biomeKey === 'G')
    ?.topology?.occurrences.find(
      (occurrence) => occurrence.occurrenceId === 'golden-g-intro:chaos',
    );
  const offers = (
    chaos?.state as
      | {
          reward?: {
            traitOffersByAcquisitionRole?: Record<
              string,
              { curseOptions?: { curseKey: string; requirementCount: number }[] }
            >;
          };
        }
      | undefined
  )?.reward?.traitOffersByAcquisitionRole;
  const option = offers?.self?.curseOptions?.[0];
  if (option === undefined) throw new Error('the Chaos room lost its picked curse');
  option.curseKey = 'ChaosHiddenRoomRewardCurse';
  option.requirementCount = 5;
  return project;
}

/** The project under the Vow of Forfeit, its offers and required pickups settled again. */
function underForfeit(project: ProjectDocument, routeKey: string): ProjectDocument {
  const settled = (next: ProjectDocument) =>
    collectTestRequiredItems(authorLegalTraitOffers(collectTestRequiredItems(next)));
  return settled(
    applyProjectCommand(project, catalog, {
      kind: 'ReplaceFearVowRank',
      route: createRouteAddress(routeKey),
      vowKey: 'BoonSkipShrineUpgrade',
      rank: 1,
    }),
  );
}

/** Under Forfeit, a Selene Opening leaves F's first Boon to the second room's doors. */
function forfeitSeleneOpeningProject() {
  return underForfeit(
    applyProjectCommand(createCompleteFGProject(), catalog, {
      kind: 'ReplaceStartingReward',
      reward: createStartingRewardAddress('Underworld'),
      value: { rewardType: 'SpellDrop' },
    }),
    'Underworld',
  );
}

/** Echo's Reward Reward Reward taken on the H bridge, with the rewards it may replay unset. */
const echoReplaySteps: readonly GalleryStep[] = [
  {
    kind: 'SetExitSelection',
    selection: createExitSelectionAddress(createBiomeAddress('Underworld', 'H'), {
      kind: 'occurrence',
      occurrenceId: createOccurrenceId('golden-h-combat09'),
    }),
    value: { kind: 'normal', exitKey: 'exit2' },
  },
  {
    kind: 'ReplaceTraitOffer',
    trait: createTraitOfferAddress(
      createEncounterPhaseAddress(
        createBiomeAddress('Underworld', 'H'),
        { kind: 'occurrence', occurrenceId: createOccurrenceId('golden-h-bridge01') },
        'Encounter',
      ),
      'selection',
    ),
    value: {
      kind: 'traits',
      giverKey: 'Echo',
      options: [
        { traitKey: 'EchoLastReward' },
        { traitKey: 'DiminishingDodgeBoon' },
        { traitKey: 'EchoDoubleLevelBoon', echoPomTarget: null },
      ],
      selectedOptionKey: 'option1',
      rarificationActions: [],
    },
  },
];

export const galleryCases: readonly GalleryCase[] = [
  // The Vow of Forfeit's Onion on the doors, cages and wheel offers it would take.
  {
    id: 'onion-door',
    label: 'Onion: the Boon door Forfeit would take, on its ring, chip and rail',
    shows: ['door marks', 'Onion'],
    project: forfeitSeleneOpeningProject,
    target: room('F', 'golden-f-b1-e1'),
  },
  {
    id: 'onion-doors-open',
    label:
      'Onion: the doors table, the taken Boon and the one Forfeit would take, each with its Onion',
    shows: ['doors table', 'Onion'],
    project: forfeitSeleneOpeningProject,
    target: room('F', 'golden-f-b1-e1'),
    doorsExpanded: true,
  },
  {
    id: 'onion-fields-cage',
    label: 'Onion: a door into a Fields room, its Hermes cage marked',
    shows: ['Fields cages', 'Onion'],
    project: () => stockTestProject(underForfeit(createGoldenFGHProject(), 'Underworld')),
    target: room('H', 'golden-h-combat02'),
  },
  {
    id: 'onion-enshrouded',
    label: 'Onion: Boon doors the Enshrouded curse hides, each with its Onion',
    shows: ['Enshrouded mark', 'Onion'],
    project: () => stockTestProject(underForfeit(enshroudedChaosProject(), 'Underworld')),
    target: room('G', 'golden-g-b5-e1'),
  },
  {
    id: 'onion-start',
    label: 'Onion: the starting Boon Forfeit takes as it spawns, on the rail and its Timeline',
    shows: ['rail', 'Onion'],
    project: () => stockTestProject(underForfeit(createGoldenFGHProject(), 'Underworld')),
    target: room('F', 'golden-f-start'),
  },
  {
    id: 'onion-start-loadout',
    label: 'Onion: the starting reward picker, the Hermes and Boon Forfeit would take marked',
    shows: ['Loadout', 'starting reward picker', 'Onion'],
    project: () => stockTestProject(underForfeit(createGoldenFGHProject(), 'Underworld')),
    target: room('F', 'golden-f-start'),
    panel: 'loadout',
    openPicker: 'Starting reward',
  },
  {
    id: 'onion-board',
    label: 'Onion: the Hub board door whose Hermes Forfeit would take',
    shows: ['Hub board', 'Onion'],
    project: surfaceNForfeitHubBoardProject,
    target: hub('N'),
  },
  {
    id: 'onion-wheel',
    roomTab: 'shipIntroActions',
    label: 'Onion: the Ship wheel offer Forfeit takes, in the offer table',
    shows: ['wheel offers table', 'Onion'],
    project: loadSurfacePSteadyGrowthShrineFrontierCheckpoint,
    target: room('O', 'e2f90be5-7502-486c-9070-33274cc472d7'),
  },
  // Door previews: each door's art in its ring, with its room badge.
  {
    id: 'door-preview-ship',
    label: 'Door preview: a Ship room’s doors, ahead arrows and rewards, by their numbers',
    shows: ['door marks', 'ahead arrow', 'room numbers'],
    roomTab: 'shipCombat1Actions',
    project: loadSurfaceNOPQCheckpoint,
    target: room('O', 'surface-o-combat04'),
  },
  {
    id: 'door-preview-summit',
    label: 'Door preview: a summit room’s doors, up arrows by their numbers',
    shows: ['door marks', 'up arrow'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('Q', 'surface-q-ordinary'),
  },
  {
    id: 'door-preview-q-intro',
    label: 'Door preview: a door the game draws nothing on, its room standing in',
    shows: ['stand-in'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('Q', 'surface-q-intro'),
  },
  {
    id: 'door-preview-f-boss',
    label: 'Door preview: an Underworld boss’s exit into its Postboss, the down arrow',
    shows: ['fixed exit mark', 'down arrow'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-preboss-shop:boss'),
  },
  {
    id: 'door-preview-n-boss',
    label: 'Door preview: a Surface boss’s exit into its Postboss, the ahead arrow',
    shows: ['fixed exit mark', 'ahead arrow'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-preboss:boss'),
  },
  {
    id: 'door-preview-f-preboss',
    label: 'Door preview: an Underworld Preboss’s door into its Boss, the Boss’s drop',
    shows: ['fixed exit mark', 'boss drop'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-preboss-shop'),
  },
  {
    id: 'door-preview-n-preboss',
    label: 'Door preview: a Surface Preboss’s door into its Boss, the Boss’s drop',
    shows: ['fixed exit mark', 'boss drop'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-preboss'),
  },
  {
    id: 'door-preview-f-postboss',
    label: 'Door preview: a Postboss’s exit into the next biome, its room standing in',
    shows: ['fixed exit mark', 'stand-in'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'door-preview-clockwork',
    label: 'Door preview: Clockwork goal doors, their countdowns, and the rail’s',
    shows: ['door marks', 'countdown'],
    project: createGoldenFGHIProject,
    target: room('I', 'golden-i-combat01'),
  },
  {
    id: 'door-preview-chaos-gate',
    label: 'Door preview: a Chaos Gate standing in by its room',
    shows: ['Chaos Gate mark', 'stand-in'],
    project: createGoldenFGHIProject,
    commands: [
      {
        kind: 'AddChaos',
        additional: createAdditionalExitAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b4-e1'),
          'chaos',
        ),
        occurrenceId: createOccurrenceId('gallery-f-chaos'),
      },
    ],
    target: room('F', 'golden-f-b4-e1'),
  },
  {
    id: 'door-preview-enshrouded',
    label: 'Door preview: doors opened under the Enshrouded curse',
    shows: ['door marks', 'Enshrouded mark'],
    project: enshroudedChaosProject,
    target: room('G', 'golden-g-intro:chaos'),
  },
  // Rewards and their offers.
  {
    id: 'boon-offer-picked',
    label: 'Incoming boon with its offer picked',
    shows: [
      'room entered',
      'Encounter, gate row, Combat, Encounter ended',
      'incoming reward',
      'trait offer picked + dimmed',
    ],
    project: loadUnderworldFGCheckpoint,
    target: room('F', 'golden-f-start'),
  },
  {
    id: 'boon-offer-unset',
    label: 'Incoming boon whose offer is not chosen yet',
    shows: ['incoming reward', 'trait offer unset', 'stale repair row', 'later rooms waiting'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b1-e1'),
        ),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
      },
    ],
    target: room('F', 'golden-f-b1-e1'),
  },
  {
    id: 'devotion-door',
    doorsExpanded: true,
    label: 'Trial door with its chosen and spurned gods',
    shows: ['Trial god pair icon', 'door reward picker'],
    project: () => underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
    target: room('F', '4fcb700b-b26a-49bf-8f93-5ec021de7235'),
  },
  {
    id: 'devotion-collect',
    label: 'Trial room: the chosen and spurned gods’ Collect rows',
    shows: ['Collect chosen boon', 'Collect spurned boon'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'stale-incoming-reward',
    label: 'Stale incoming reward kept for repair',
    shows: ['Timeline repairs (stale row)', 'finding'],
    project: loadUnderworldFGCheckpoint,
    target: room('G', 'golden-g-b1-e1'),
  },
  {
    id: 'artificer-transform',
    label: 'Artificer transform beside an incoming reward',
    shows: ['Artificer/Transform outcome', 'generated pickup'],
    project: loadTraitOrderChecks,
    target: room('F', traitOrderChecks.artificerCombat),
  },
  {
    id: 'chaos-offer',
    label: 'Chaos room: Chaos blessing offer',
    shows: ['Chaos offer'],
    project: loadUnderworldIxionChaosCheckpoint,
    target: room('G', 'golden-g-intro:chaos'),
  },
  {
    id: 'chaos-time-piece',
    label: 'Chaos reward taken as Goldify · Time Piece',
    shows: ['Time Piece / Goldify outcome', 'waiting on earlier choice'],
    project: createReachableNaturalChaosProject,
    commands: [
      {
        kind: 'ReplaceStartingKeepsake',
        selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
        keepsakeKey: 'GoldifyKeepsake',
      },
      {
        kind: 'ReplaceAcquisitionDisposition',
        acquisition: createAcquisitionRoleAddress(
          createIncomingRewardAddress(
            createBiomeAddress('Underworld', 'F'),
            createOccurrenceId('fixture-chaos-room'),
          ),
          'self',
        ),
        value: { kind: 'timePiece' },
      },
    ],
    target: room('F', 'fixture-chaos-room'),
  },
  {
    id: 'hex-path-of-stars',
    label: "Selene's Gift: Hex spell offer and Path of Stars",
    shows: ['Hex spell offer', 'Path of Stars'],
    project: loadSurfaceSeleneHexPathCheckpoint,
    target: room('N', 'surface-n-combat09'),
  },
  {
    id: 'gorgon-athena',
    label: 'Gorgon Athena offer',
    shows: ['Gorgon offer', 'Combat with Gorgon'],
    project: loadUnderworldGorgonAthenaCheckpoint,
    target: room('G', 'golden-g-b1-e1'),
  },
  {
    id: 'fig-leaf-skip',
    label: 'Combat with a Fig Leaf skip',
    shows: ['Combat with Fig Leaf'],
    project: loadUnderworldFigLeafCheckpoint,
    target: room('F', 'golden-f-b2-e1'),
  },
  {
    id: 'pom-sea-star-nemesis',
    label: 'Nemesis Pom trade with Sea Star Double Up',
    shows: ['Nemesis event row', 'Pom', 'Double Up'],
    // The traded Pom's level chosen, so the walk collects it and Sea Star copies it.
    project: () => authorLegalPomResolutions(loadNemesisPomSeaStarCheckpoint()),
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'nemesis-trait-trade',
    label: 'Nemesis trait trade',
    shows: ['Nemesis event row', 'generated pickup'],
    project: loadNemesisTraitTradeCheckpoint,
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'nemesis-fields',
    overview: true,
    label: 'Nemesis in a Fields room',
    shows: ['Nemesis event row', 'Fields cages'],
    project: loadNemesisFieldsCheckpoint,
    target: room('H', 'golden-h-combat05'),
  },
  ...nemesisFamilyCases(),
  {
    id: 'nemesis-bet',
    label: 'Nemesis combat with its kill-race bet',
    shows: ['encounter end outcome (bet)'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      {
        kind: 'SelectEncounter',
        phase: nemesisPhase,
        encounterKey: 'NemesisCombatF',
      },
    ],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'anvil-removed',
    label: 'World Shop Anvil purchase with its removed trait',
    shows: ['shop purchase', 'Anvil (removed)'],
    project: loadSurfaceAnvilCheckpoint,
    target: room('Q', 'surface-q-preboss'),
  },
  // Rooms and lifecycle.
  {
    id: 'fields-cages',
    overview: true,
    label: 'Fields room: cage Unlock rows, their encounters and released rewards',
    shows: ['Fields cage Unlock row', 'cage-named encounter markers', 'local reward per cage'],
    project: loadUnderworldFGHICheckpoint,
    target: room('H', 'golden-h-combat09'),
  },
  {
    id: 'fields-doors-table',
    doorsExpanded: true,
    label: 'Fields doors table: each door with its cage rewards',
    shows: ['door table', 'local reward per cage'],
    project: createGoldenFGHIProject,
    target: room('H', 'golden-h-combat02'),
  },
  {
    id: 'fields-doors-table-max',
    doorsExpanded: true,
    label: 'Fields doors table rolled at its maximum: three cage rewards per door',
    shows: ['door table', 'three cage rewards', 'Fields settings line'],
    project: createGoldenFGHIProject,
    commands: [
      // Combat 09 holds two cages; a three-cage room lets the roll reach three.
      {
        kind: 'ReplaceOccurrenceRoom',
        occurrence: createOccurrenceAddress(
          createBiomeAddress('Underworld', 'H'),
          createOccurrenceId('golden-h-combat09'),
        ),
        gameName: 'H_Combat10',
      },
      {
        kind: 'ReplaceFieldsCageOutcome',
        decision: createExitDecisionAddress(createBiomeAddress('Underworld', 'H'), {
          kind: 'occurrence',
          occurrenceId: createOccurrenceId('golden-h-combat02'),
        }),
        cageOutcome: 'max',
      },
    ],
    target: room('H', 'golden-h-combat02'),
  },
  // Fields rooms whose object spots stand by an exit, with three-cage doors open beside them.
  ...(['H_Combat01', 'H_Combat04', 'H_Combat05', 'H_Combat06'] as const).map(
    (gameName): GalleryCase => ({
      id: `fields-doors-by-spots-${gameName.slice(-2)}`,
      doorsExpanded: true,
      label: `Fields doors by object spots: ${gameName} with three-cage doors`,
      shows: ['cage door marks', 'object spots by exits'],
      project: createGoldenFGHIProject,
      commands: [
        {
          kind: 'ReplaceOccurrenceRoom',
          occurrence: createOccurrenceAddress(
            createBiomeAddress('Underworld', 'H'),
            createOccurrenceId('golden-h-combat02'),
          ),
          gameName,
        },
        {
          kind: 'ReplaceOccurrenceRoom',
          occurrence: createOccurrenceAddress(
            createBiomeAddress('Underworld', 'H'),
            createOccurrenceId('golden-h-combat09'),
          ),
          gameName: 'H_Combat10',
        },
        {
          kind: 'ReplaceFieldsCageOutcome',
          decision: createExitDecisionAddress(createBiomeAddress('Underworld', 'H'), {
            kind: 'occurrence',
            occurrenceId: createOccurrenceId('golden-h-combat02'),
          }),
          cageOutcome: 'max',
        },
      ],
      target: room('H', 'golden-h-combat02'),
    }),
  ),
  {
    id: 'fields-doors-no-cage',
    doorsExpanded: true,
    label: 'Fields doors where no offered room uses cages: the cage count and roll notes',
    shows: ['Fields settings line', 'cage count note', 'door roll note'],
    project: createGoldenFGHIProject,
    target: room('H', 'golden-h-combat09'),
  },
  {
    id: 'doors-table',
    doorsExpanded: true,
    label: 'Doors table: one reward per door',
    shows: ['door table', 'door reward chips'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'doors-table-fixed',
    doorsExpanded: true,
    label: 'Doors table with a fixed reward door',
    shows: ['door table', 'fixed door reward chip'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('P', 'surface-p-6-1-p_combat10'),
  },
  {
    id: 'boss-door-fixed-pool',
    doorsExpanded: true,
    label: 'Preboss doors with the boss’s fixed Reward Pool and its note',
    shows: ['fixed boss pool', 'door note marker'],
    project: createGoldenFGHIProject,
    target: room('H', 'golden-h-preboss-shop'),
  },
  {
    id: 'boss-door-ignored-pool',
    doorsExpanded: true,
    label: 'Preboss doors whose boss ignores the carried pool: the effective pool and its note',
    shows: ['effective pool', 'effective pool note'],
    project: createCompleteFGProject,
    target: room('F', 'golden-f-preboss-shop'),
  },
  {
    id: 'side-room-hidden-door',
    doorsExpanded: true,
    label: 'Ephyra side room doors: the hidden return door and its note',
    shows: ['hidden door row', 'door note marker'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-combat05-sideDoor1'),
  },
  {
    id: 'side-room-doors',
    overview: true,
    label: 'Ephyra main room: side doors in Spawns, a Leave room picker per side visit',
    shows: ['side-door spawns', 'side-visit Leave rows', 'side-room returns'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-combat05'),
  },
  {
    id: 'side-door-closed',
    overview: true,
    label: 'Ephyra main room with one side door closed',
    shows: ['closed side door in Spawns'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [
      {
        kind: 'SetLocalVisitGeneration',
        slot: createLocalVisitSlotAddress(
          createBiomeAddress('Surface', 'N'),
          createOccurrenceId('surface-n-combat05'),
          'sideRooms',
          'sideDoor3',
        ),
        generation: 'notGenerated',
      },
    ],
    target: room('N', 'surface-n-combat05'),
  },
  {
    id: 'side-room-page',
    overview: true,
    label: 'Ephyra side room on its calibrated map, leaving back to its main room',
    shows: ['side room map', 'side-room return'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-combat05-sideDoor2'),
  },
  {
    id: 'flipped-ephyra-room',
    overview: true,
    label: 'Ephyra main room that always flips, its map mirrored with its side door',
    shows: ['flipped room map', 'side door'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-combat11'),
  },
  {
    id: 'ephyra-prehub',
    overview: true,
    label: 'Ephyra PreHub on its calibrated map',
    shows: ['PreHub map'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-prehub'),
  },
  {
    id: 'leave-into-hub',
    label: 'Ephyra PreHub left into its Hub: its exit shows the Hub',
    shows: ['leave row', 'Hub exit mark'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-prehub'),
  },
  {
    id: 'side-visit-repeat',
    label: 'Ephyra main room whose later side visit repeats an earlier one',
    shows: ['side-visit Leave rows', 'already visited finding'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [
      (project) => {
        const visits = localVisitOrder(project, 'N', 'surface-n-combat05');
        return {
          kind: 'ReplaceLocalVisitOrder',
          order: createLocalVisitOrderAddress(
            createBiomeAddress('Surface', 'N'),
            createOccurrenceId('surface-n-combat05'),
            'sideRooms',
          ),
          occurrenceIds: [visits[1]!, ...visits.slice(1)],
        };
      },
    ],
    target: room('N', 'surface-n-combat05'),
  },
  {
    id: 'boss-steady-growth',
    label: 'Boss room: required boss reward and Steady Growth',
    shows: ['boss defeated', 'collect required reward (boss)', 'Steady Growth'],
    project: loadSurfaceScheduledLifecycleCheckpoint,
    target: room('O', 'surface-o-preboss:boss'),
  },
  {
    id: 'boss-dream-shiny-stars',
    label: 'Dream boss room: Shiny Stars ramped by route position',
    shows: ['collect required reward (Dream boss)'],
    project: loadDreamMixedHandoffCheckpoint,
    target: room('N', 'dream-n-preboss:boss'),
  },
  {
    id: 'boss-zagreus-gemstones',
    label: 'Zagreus contract room: Gemstones',
    shows: ['collect required reward (Zagreus)'],
    project: loadUnderworldZagreusContractCheckpoint,
    target: room('G', 'zagreus-contract-showcase'),
  },
  {
    id: 'boss-judgment-figurine',
    label: 'Boss room: Judgment and Crystal Figurine',
    shows: ['boss defeated', 'Judgment/Figurine'],
    project: loadUnderworldAutomaticBossCheckpoint,
    target: room('F', 'golden-f-preboss-shop:boss'),
  },
  {
    id: 'transcendent-embryo',
    label: 'Transcendent Embryo outcome',
    shows: ['Transcendent Embryo'],
    project: loadSurfaceScheduledLifecycleCheckpoint,
    target: room('N', 'surface-n-combat03'),
  },
  {
    id: 'echo-embryo-replay',
    label: 'Echo replaying the Transcendent Embryo: its blessing in the biome Details',
    shows: ['Echo keepsake replay'],
    project: createGoldenEchoGiftEmbryoPendingProject,
    target: room('I', 'golden-i-combat01'),
  },
  {
    id: 'wheel-next-phase',
    label: 'Wheel room: Wheels open, select wheel and wheel reward',
    shows: ['Wheels open', 'select wheel', 'wheel reward'],
    project: loadSurfaceEncounterShowcaseCheckpoint,
    target: room('O', 'surface-o-combat04'),
  },
  {
    id: 'spawned-combat-end',
    label: 'Spawned at an encounter end: reward, delivery and Supply Chain drops',
    shows: ['spawn notice', 'unplaced optional spawned item'],
    project: loadSurfaceScheduledLifecycleCheckpoint,
    target: room('P', 'surface-p-1-1-p_combat03'),
  },
  {
    id: 'spawned-combat-end-placed',
    label: 'Spawned at an encounter end: the second Supply Chain drop placed from its chip',
    shows: ['spawn notice'],
    project: loadSurfaceScheduledLifecycleCheckpoint,
    commands: [placeLastSpawned('P', 'surface-p-1-1-p_combat03')],
    target: room('P', 'surface-p-1-1-p_combat03'),
  },
  {
    id: 'spawned-ship-phase',
    roomTab: 'shipCombat1Actions',
    label: 'Ship combat phase: spawned at its end and after its wheel reward',
    shows: ['spawn notice', 'ship phase'],
    project: surfaceShrineDeliveriesProject,
    target: room('O', 'surface-o-combat04'),
  },
  {
    id: 'ship-resource-elsewhere',
    overview: true,
    label: 'Ship room Overview: Earth placed in an earlier Ship room, named by its Location',
    shows: ['Resources', 'placement elsewhere'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [
      {
        kind: 'ReplaceResourcePlacement',
        route: createRouteAddress('Surface'),
        family: 'Pickaxe',
        value: { biomeKey: 'O', occurrenceId: createOccurrenceId('surface-o-combat04') },
      },
    ],
    target: room('O', 'surface-o-combat02'),
  },
  {
    id: 'resource-last-run-note',
    overview: true,
    label: 'Boss room Overview: a Shovel success that holds on the previous run, marked !',
    shows: ['Resources', 'condition mark'],
    project: createCompleteFGProject,
    commands: [
      {
        kind: 'ReplaceResourcePlacement',
        route: createRouteAddress('Underworld'),
        family: 'Pickaxe',
        value: { biomeKey: 'F', occurrenceId: createOccurrenceId('golden-f-preboss-shop') },
      },
      {
        kind: 'ReplaceResourcePlacement',
        route: createRouteAddress('Underworld'),
        family: 'Shovel',
        value: { biomeKey: 'F', occurrenceId: createOccurrenceId('golden-f-preboss-shop:boss') },
      },
    ],
    target: room('F', 'golden-f-preboss-shop:boss'),
  },
  {
    id: 'spawned-fields-entry',
    label: 'Fields room: cage rewards locked on entry, each unlocked at its cage fight’s end',
    shows: ['spawn notice', 'Fields slot marks', 'locked loot', 'unlocks row'],
    project: loadUnderworldFGHCheckpoint,
    target: room('H', 'golden-h-combat02'),
  },
  {
    id: 'spawned-h-miniboss',
    label: 'H miniboss: reward caged as its Encounter begins, unlocked at its end',
    shows: ['spawn notice', 'locked loot', 'unlocks row'],
    project: loadUnderworldFGHCheckpoint,
    target: room('H', 'golden-h-miniboss01'),
  },
  {
    id: 'spawned-quick-buck',
    label: 'Quick Buck’s gold spawned under its boon pickup',
    shows: ['action spawn row'],
    project: loadSurfaceNQuickBuckCheckpoint,
    target: room('N', 'surface-n-opening'),
  },
  {
    id: 'ship-phase-wheel',
    roomTab: 'shipCombat1Actions',
    label: 'Ship room combat phase: its wheel and two offers',
    shows: ['ship phase', 'wheel offers table'],
    project: loadSurfaceEncounterShowcaseCheckpoint,
    commands: [
      {
        kind: 'ReplaceRewardWheelOfferCount',
        wheel: createRewardWheelAddress(
          createBiomeAddress('Surface', 'O'),
          createOccurrenceId('surface-o-combat04'),
          'wheel1',
        ),
        offerCount: 2,
      },
    ],
    target: room('O', 'surface-o-combat04'),
  },
  {
    id: 'ship-phase-combat',
    roomTab: 'shipCombat1Actions',
    label: 'Ship room combat phase with its doors',
    shows: ['ship phase', 'doors'],
    project: loadSurfaceEncounterShowcaseCheckpoint,
    target: room('O', 'surface-o-combat04'),
  },
  {
    id: 'ship-phase-waiting',
    roomTab: 'shipCombat1Actions',
    label: 'Ship room combat phase waiting on its Intro phase',
    shows: ['ship phase', 'phase not reached'],
    project: loadSurfaceEncounterShowcaseCheckpoint,
    commands: [
      {
        kind: 'ReplaceRewardWheelOfferCount',
        wheel: createRewardWheelAddress(
          createBiomeAddress('Surface', 'O'),
          createOccurrenceId('surface-o-combat04'),
          'wheel1',
        ),
        offerCount: 2,
      },
    ],
    target: room('O', 'surface-o-combat04'),
  },
  {
    id: 'ship-select-wheel-open',
    roomTab: 'shipIntroActions',
    label: 'Ship room Intro: Select wheel between two offers, its list open',
    shows: ['ship phase', 'select wheel'],
    project: loadSurfaceEncounterShowcaseCheckpoint,
    commands: [
      {
        kind: 'ReplaceRewardWheelOfferCount',
        wheel: createRewardWheelAddress(
          createBiomeAddress('Surface', 'O'),
          createOccurrenceId('surface-o-combat04'),
          'wheel1',
        ),
        offerCount: 2,
      },
    ],
    target: room('O', 'surface-o-combat04'),
    openPicker: 'Combat 1 reward offer',
  },
  {
    id: 'ship-two-phase-intro',
    roomTab: 'shipIntroActions',
    label: 'Ship room Intro: its fight, then the wheel Combat 1 is chosen at',
    shows: ['ship phase', 'Wheels open', 'select wheel'],
    project: loadSurfaceEncounterShowcaseCheckpoint,
    target: room('O', 'surface-o-combat04'),
  },
  // A three-phase room whose Combat 1 matures a delivery, collected before Combat 2's wheel choice.
  ...(['shipIntroActions', 'shipCombat1Actions', 'shipCombat2Actions'] as const).map(
    (roomTab, index): GalleryCase => ({
      id: `ship-three-phase-${index}`,
      roomTab,
      label: `Three-phase Ship room, tab ${index + 1}: one fight, then what comes next`,
      shows: ['ship phase', 'Wheels open', 'select wheel', 'spawn notice', 'doors'],
      project: shipNonFinalDeliveryProject,
      target: room('O', 'surface-o-combat02'),
    }),
  ),
  {
    id: 'ship-three-phase-unplaced-delivery',
    roomTab: 'shipCombat1Actions',
    label: 'Three-phase Ship room: an unplaced delivery waits on the tab of the fight maturing it',
    shows: ['ship phase', 'required action', 'unplaced delivery'],
    project: shipNonFinalDeliveryProject,
    commands: [
      (project) => {
        const delivery = authoredOccurrence(
          project,
          'O',
          'surface-o-combat02',
        ).roomActions.order.find(
          (reference) =>
            reference.kind === 'interactAcquisitionEntry' &&
            reference.siteKey === 'hermesShrineDelivery',
        );
        if (delivery === undefined) throw new Error('surface-o-combat02 places no delivery');
        return {
          kind: 'UnplaceGeneratedDelivery',
          action: createRoomActionAddress(
            surfaceO,
            createOccurrenceId('surface-o-combat02'),
            roomActionKey(delivery),
          ),
        };
      },
    ],
    target: room('O', 'surface-o-combat02'),
  },
  {
    id: 'outcome-aetos-gorgon',
    label: 'P combat room: Aetos wave and Gorgon condition on its one Encounter marker',
    shows: ['Encounter outcome', 'merged marker', 'Aetos wave', 'Gorgon condition'],
    project: loadSurfaceNOPProject,
    commands: [athenaAmulet],
    target: room('P', 'surface-p-1-1-p_combat03'),
  },
  {
    id: 'outcome-aetos-gorgon-set',
    label: 'P combat room: Aetos wave and Gorgon condition set',
    shows: ['Combat outcome', 'Aetos wave', 'Gorgon condition'],
    project: loadSurfaceNOPProject,
    commands: [
      athenaAmulet,
      {
        kind: 'ReplaceAetosWave',
        phase: pCombat03Phase,
        value: 2,
      },
      {
        kind: 'ReplaceGorgonDeathDefianceCondition',
        phase: pCombat03Phase,
        value: true,
      },
    ],
    target: room('P', 'surface-p-1-1-p_combat03'),
  },
  {
    id: 'outcome-aetos-unavailable',
    label: 'P combat room stopped at its Combat: an Aetos wave the fight cannot field',
    shows: ['stop at Combat', 'Aetos wave', 'Not reached yet'],
    project: loadSurfaceNOPProject,
    commands: [athenaAmulet, { kind: 'ReplaceAetosWave', phase: pCombat03Phase, value: 9 }],
    target: room('P', 'surface-p-1-1-p_combat03'),
  },
  {
    id: 'anomaly-encounter-end',
    label: 'Anomaly encounter end',
    shows: ['encounter end supplement'],
    project: loadUnderworldGAnomalyRosterCheckpoint,
    target: room('G', 'golden-g-b3-e2'),
  },
  {
    id: 'talk-narcissus',
    label: 'Narcissus: Talk with its optional pickup',
    shows: ['Talk (NPC)', 'optional action in the Add area'],
    project: loadUnderworldFGCheckpoint,
    target: room('G', 'golden-g-b3-e1'),
  },
  {
    id: 'talk-circe',
    label: 'Circe story room',
    shows: ['Talk (NPC) with offer'],
    project: loadSurfaceEncounterShowcaseCheckpoint,
    target: room('O', 'surface-o-story'),
  },
  {
    id: 'echo',
    label: 'Echo room',
    shows: ['Echo', 'generated pickup'],
    project: loadDreamHeraArtificerEchoCheckpoint,
    target: room('H', '78369aea-a352-409f-9ab6-0694e96e0339'),
  },
  {
    id: 'chaos-gate-position',
    overview: true,
    label: 'Chaos Gate with a chosen spawn position',
    shows: ['Chaos Gate', 'gate position picker'],
    project: createGoldenFGHIProject,
    commands: [
      {
        kind: 'AddChaos',
        additional: createAdditionalExitAddress(
          createBiomeAddress('Underworld', 'G'),
          createOccurrenceId('golden-g-b2-e1'),
          'chaos',
        ),
        occurrenceId: createOccurrenceId('gallery-chaos'),
      },
      {
        kind: 'SetChaosSpawnPoint',
        additional: createAdditionalExitAddress(
          createBiomeAddress('Underworld', 'G'),
          createOccurrenceId('golden-g-b2-e1'),
          'chaos',
        ),
        spawnPointIndex: 3,
      },
    ],
    target: room('G', 'golden-g-b2-e1'),
  },
  {
    id: 'room-map-f-combat',
    overview: true,
    label: 'F combat room beside its map, with a Chaos Gate',
    shows: ['room map', 'doors', 'Chaos Gate point', 'entries', 'anchors'],
    project: createGoldenFGHIProject,
    commands: [
      {
        kind: 'AddChaos',
        additional: createAdditionalExitAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b4-e1'),
          'chaos',
        ),
        occurrenceId: createOccurrenceId('gallery-f-chaos'),
      },
      {
        kind: 'SetChaosSpawnPoint',
        additional: createAdditionalExitAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b4-e1'),
          'chaos',
        ),
        spawnPointIndex: 1,
      },
    ],
    target: room('F', 'golden-f-b4-e1'),
  },
  {
    id: 'room-map-g-shop-door',
    label: 'G combat room whose doors lead to Charon’s shop and a combat room',
    shows: ['room map', 'shop door', 'combat door'],
    project: createGoldenFGHIProject,
    target: room('G', 'golden-g-b4-e1'),
  },
  {
    id: 'room-map-f-artemis',
    label: 'F combat room with Artemis beside its map',
    shows: ['room map', 'live things', 'field NPC'],
    project: createGoldenFGHIProject,
    commands: [
      {
        kind: 'SelectEncounter',
        phase: createEncounterPhaseAddress(
          createBiomeAddress('Underworld', 'F'),
          { kind: 'occurrence', occurrenceId: createOccurrenceId('golden-f-b4-e1') },
          'Encounter',
        ),
        encounterKey: 'ArtemisCombatF',
      },
    ],
    target: room('F', 'golden-f-b4-e1'),
  },
  {
    id: 'room-map-f-single-chaos-point',
    overview: true,
    label: 'F room whose one Chaos point places its Chaos Gate',
    shows: ['room map', 'Chaos Gate at the only point'],
    project: createGoldenFGHIProject,
    commands: [
      {
        kind: 'AddChaos',
        additional: createAdditionalExitAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b2-e1'),
          'chaos',
        ),
        occurrenceId: createOccurrenceId('gallery-f-chaos'),
      },
    ],
    target: room('F', 'golden-f-b2-e1'),
  },
  {
    id: 'room-map-f-chaos-points',
    overview: true,
    doorsExpanded: true,
    label: 'F room with three Chaos points, its gate at the second',
    shows: ['room map', 'Chaos Gate position picker preview', 'door rows'],
    project: createGoldenFGHIProject,
    commands: [
      {
        kind: 'ReplaceOccurrenceRoom',
        occurrence: createOccurrenceAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b4-e1'),
        ),
        gameName: 'F_Combat17',
      },
      {
        kind: 'AddChaos',
        additional: createAdditionalExitAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b4-e1'),
          'chaos',
        ),
        occurrenceId: createOccurrenceId('gallery-f-chaos'),
      },
      {
        kind: 'SetChaosSpawnPoint',
        additional: createAdditionalExitAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b4-e1'),
          'chaos',
        ),
        spawnPointIndex: 2,
      },
    ],
    target: room('F', 'golden-f-b4-e1'),
  },
  {
    id: 'room-map-f-overview',
    overview: true,
    label: 'F combat room: the Well stood on A2, the switch on the last free spot',
    shows: ['Overview sections', 'Anchors chip row', 'anchor occupants on the map'],
    project: createGoldenFGHIProject,
    commands: [
      placeAnchorObject('F', 'golden-f-b5-e1', 'stygianWell'),
      (project) => ({
        kind: 'ReplaceRoomObjectAnchor',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b5-e1'),
        object: 'stygianWell',
        anchorId: anchorIds('F_Combat06')[1]!,
      }),
      placeAnchorObject('F', 'golden-f-b5-e1', 'challengeSwitch'),
    ],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'room-map-f-postboss-pinned',
    overview: true,
    label: 'F Postboss: the Well on its pinned spot, the Pool on the spot it leaves',
    shows: ['pinned Well chip', 'derived Pool chip', 'derived occupant on the map'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'room-map-f-preboss-shop',
    overview: true,
    label: 'F Preboss holding the Shop: its map with Charon’s stall',
    shows: ['Shop variant map'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-preboss-shop'),
  },
  {
    id: 'room-map-shop-stock',
    overview: true,
    label: 'World Shop stock on its points: as entered on Overview, as left on the Timeline',
    shows: ['Shop items on the map', 'bought item gone'],
    project: loadUnderworldWorldShopTravelDealCheckpoint,
    target: room('F', 'golden-f-preboss-shop'),
  },
  {
    id: 'room-map-shop-stock-pedestal',
    overview: true,
    label: 'Preboss Shop stock beside the Contract pedestal’s item, each marked whose',
    shows: ['Shop items on the map', 'Contract pedestal on its point', 'Shop/Contract badges'],
    project: loadTraitOrderChecks,
    target: room('F', traitOrderChecks.preboss),
  },
  {
    id: 'room-map-boon-collect',
    label: 'Room map at a boon’s collect: its offer’s controls under the map',
    shows: ['moment controls', 'trait offer adjust button'],
    project: loadUnderworldFGCheckpoint,
    target: room('F', 'golden-f-start'),
    mapRow: 0,
  },
  {
    id: 'room-map-fields-moment',
    label: 'Fields room map at a cage’s fight: only what stands in the room',
    shows: ['live map moment', 'cages, rewards and foes', 'map key'],
    project: loadUnderworldFGHICheckpoint,
    target: room('H', 'golden-h-combat09'),
    mapRow: 1,
  },
  {
    id: 'room-map-shop-stock-before-purchase',
    label:
      'Preboss Shop map at its pedestal collect: the pedestal item gone, every Shop item stands',
    shows: ['stock at a Timeline row', 'collected pedestal gone'],
    project: loadTraitOrderChecks,
    target: room('F', traitOrderChecks.preboss),
    mapRow: 0,
  },
  {
    id: 'room-map-shop-stock-restock',
    label:
      'Preboss Shop map at its Travel Deal purchase: the bought item gone, its restock on its point',
    shows: ['stock at a Timeline row', 'bought item gone', 'Travel Deal restock on its point'],
    project: loadTraitOrderChecks,
    target: room('F', traitOrderChecks.preboss),
    mapRow: 1,
  },
  {
    id: 'room-map-shop-stock-restock-bought',
    label: 'Preboss Shop map at the restock’s purchase: the restock gone too',
    shows: ['stock at a Timeline row', 'bought restock gone'],
    project: loadTraitOrderChecks,
    target: room('F', traitOrderChecks.preboss),
    mapRow: 2,
  },
  {
    id: 'room-map-midshop-contract-exit',
    overview: true,
    label: 'Midshop with its Contract door on its point',
    shows: ['Contract exit on the map', 'Shop items on the map'],
    project: loadUnderworldZagreusContractCheckpoint,
    target: room('G', 'golden-g-b5-e1'),
  },
  {
    id: 'room-map-f-preboss-free',
    overview: true,
    label: 'F Preboss holding a free reward: its empty-floor map',
    shows: ['free-reward map'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-preboss-free'),
  },
  {
    id: 'room-map-f-roll-entry',
    overview: true,
    label: 'F room whose flip rolls: each entry with the flip it needs',
    shows: ['Entry pairs', 'unset entry tie on the map'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-b7-e1'),
  },
  {
    id: 'room-map-f-roll-entry-flipped',
    overview: true,
    label: 'F room entered at the entry that flips it: the map mirrored',
    shows: ['Entry chosen', 'Melinoë at the entry', 'flipped map'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => {
        const occurrence = occurrenceAddress(project, 'F', 'golden-f-b7-e1');
        const entry = roomLayoutAuthoringForProjectEvaluationAssembly(
          simulateProjectAssembly(catalog, project),
          occurrence,
        )?.entries.find((choice) => choice.option.flipped === true);
        if (entry === undefined) throw new Error('golden-f-b7-e1 has no entry that flips it');
        return entry.command;
      },
    ],
    target: room('F', 'golden-f-b7-e1'),
  },
  {
    id: 'room-map-f-door-decided',
    overview: true,
    label: 'F room whose door decides its flip and entry: shown, mirrored',
    shows: ['door-decided entry', 'flipped map'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-b1-e1'),
  },
  {
    id: 'room-map-f-stale-entry',
    overview: true,
    label: 'F room holding a flip its door no longer gives: the Entry list clears it',
    shows: ['door-decided entry held unflipped', 'clearing option'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceRoomLayout',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b1-e1'),
        layout: { flipped: false },
      }),
    ],
    target: room('F', 'golden-f-b1-e1'),
    openOverviewPicker: 'Entry',
  },
  {
    id: 'room-map-f-stale-fixed-entry',
    overview: true,
    label: 'F Postboss, one entry, holding the flip it never takes: the Entry list clears it',
    shows: ['fixed entry held with the other flip', 'clearing option'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceRoomLayout',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-preboss-shop:postboss'),
        layout: { flipped: true },
      }),
    ],
    target: room('F', 'golden-f-preboss-shop:postboss'),
    openOverviewPicker: 'Entry',
  },
  {
    id: 'room-map-f-independent-pairs',
    overview: true,
    label: 'F room whose entries allow either flip: two pairs per entry',
    shows: ['Entry pairs', 'unset entry tie on the map'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-b4-e1'),
  },
  {
    id: 'room-map-g-cocoons',
    overview: true,
    label: 'G Arachne combat room beside its map',
    shows: ['room map', 'doors', 'entries', 'anchors', 'Customize encounter'],
    project: loadUnderworldArachneCocoonsCheckpoint,
    target: room('G', 'golden-g-b4-e1'),
  },
  {
    id: 'cocoon-reward-position',
    overview: true,
    label: 'G Arachne room: the cocoon reward position on its map',
    shows: ['cocoon markers', 'Customize encounter'],
    project: loadUnderworldArachneCocoonsCheckpoint,
    target: room('G', 'golden-g-b4-e1'),
    openOverviewPicker: 'Customize encounter',
  },
  {
    id: 'room-map-i-combat',
    overview: true,
    label: 'I combat room beside its map',
    shows: ['room map', 'doors', 'entries', 'anchors'],
    project: createGoldenFGHIProject,
    target: room('I', 'golden-i-combat01'),
  },
  {
    id: 'room-map-p-indoor-outdoor',
    overview: true,
    label: 'P room with an indoor and an outdoor door beside its map',
    shows: ['room map', 'indoor and outdoor doors', 'entries', 'anchors'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('P', 'surface-p-1-1-p_combat03'),
  },
  {
    id: 'room-map-q-fork',
    overview: true,
    label: 'Q fork room beside its map',
    shows: ['room map', 'doors', 'entries', 'anchors'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('Q', 'surface-q-first-fork'),
  },
  {
    id: 'room-map-chaos',
    overview: true,
    label: 'Chaos room beside its map',
    shows: ['room map', 'Chaos exits'],
    project: loadUnderworldIxionChaosCheckpoint,
    target: room('G', 'golden-g-intro:chaos'),
  },
  {
    id: 'room-map-anomaly',
    overview: true,
    label: 'Anomaly room beside its map',
    shows: ['room map', 'automatic exit', 'anchor'],
    project: loadUnderworldGAnomalyRosterCheckpoint,
    target: room('G', 'golden-g-b3-e2'),
  },
  {
    id: 'postboss-next-biome',
    label: 'F Postboss: its way on into Oceanus, shown by the biome',
    shows: ['next-biome exit chip', 'Leave room picker'],
    project: createGoldenFGHIProject,
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'run-complete-exit',
    label: 'Tartarus boss: the run complete as its way on',
    shows: ['run-complete Leave room picker'],
    project: createGoldenFGHIProject,
    target: room('I', 'golden-i-preboss:boss'),
  },
  {
    id: 'room-map-dream-postboss',
    overview: true,
    label: 'Dream Postboss beside its map: the Well on its pinned spot',
    shows: ['room map', 'pinned Well'],
    project: loadDreamHeraArtificerEchoCheckpoint,
    target: room('H', 'dream-user-h-preboss:postboss'),
  },
  {
    id: 'room-map-h-fields-slots',
    overview: true,
    label: 'H Fields room: cage and reward points as chip rows',
    shows: ['Cages chip row', 'Rewards chip row', 'Nemesis'],
    project: loadNemesisFieldsCheckpoint,
    target: room('H', 'golden-h-combat05'),
  },
  {
    id: 'room-map-h-fields-flipped',
    overview: true,
    label: 'H Fields room entered at the entry that flips it: cages mirrored with the map',
    shows: ['flipped map', 'cage and reward occupants'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => {
        const occurrence = occurrenceAddress(project, 'H', 'golden-h-combat02');
        const entry = roomLayoutAuthoringForProjectEvaluationAssembly(
          simulateProjectAssembly(catalog, project),
          occurrence,
        )?.entries.find((choice) => choice.option.flipped === true);
        if (entry === undefined) throw new Error('golden-h-combat02 has no entry that flips it');
        return entry.command;
      },
    ],
    target: room('H', 'golden-h-combat02'),
  },
  {
    id: 'room-map-h-postboss-pinned',
    overview: true,
    label: 'H Postboss: the Well on its pinned spot, the Pool on the spot it leaves',
    shows: ['pinned Well chip', 'derived Pool chip', 'occupants on the map'],
    project: createGoldenFGHIProject,
    target: room('H', 'golden-h-preboss-shop:postboss'),
  },
  {
    id: 'room-map-q-combat05',
    overview: true,
    label: 'Q Combat05 beside its map',
    shows: ['room map', 'doors', 'entries', 'anchors'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [
      {
        kind: 'ReplaceOccurrenceRoom',
        occurrence: createOccurrenceAddress(
          createBiomeAddress('Surface', 'Q'),
          createOccurrenceId('surface-q-ordinary'),
        ),
        gameName: 'Q_Combat05',
      },
    ],
    target: room('Q', 'surface-q-ordinary'),
  },
  {
    id: 'eris',
    label: 'Eris spawned in an entrance',
    shows: ['Eris'],
    project: createFreshFileRouteProject,
    target: room('G', 'golden-g-intro'),
  },
  {
    id: 'challenge-switch',
    overview: true,
    label: 'Challenge switch used after the doors open',
    shows: ['challenge switch'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceChallengeSwitch',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b5-e1'),
        variantKey: 'TimeChallengeSwitch_Money',
      }),
      appendRoomAction('F', 'golden-f-b5-e1', { kind: 'interactChallengeSwitch' }),
    ],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'optional-actions-switch',
    label: 'Optional actions: an unused challenge switch',
    shows: ['Optional actions', 'challenge switch'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceChallengeSwitch',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b5-e1'),
        variantKey: 'TimeChallengeSwitch_Money',
      }),
    ],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'perfect-clear-switch',
    label: 'Unseen Sigil used, succeeding with its Nectar',
    shows: ['challenge switch outcome'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceChallengeSwitch',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b5-e1'),
        variantKey: 'PerfectClearChallengeSwitch_Pom',
      }),
      (project) => ({
        kind: 'ReplaceChallengeSwitchOutcome',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b5-e1'),
        outcome: 'hitless',
        nectarDropped: true,
      }),
      appendRoomAction('F', 'golden-f-b5-e1', { kind: 'interactChallengeSwitch' }),
    ],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'keepsake-rack-swap',
    label: 'Keepsake Rack swapping the held keepsake',
    shows: ['Keepsake Rack'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      (project) => ({
        kind: 'ReplacePostbossKeepsake',
        selection: createPostbossKeepsakeSelectionAddress(
          occurrenceAddress(project, 'F', 'golden-f-preboss-shop:postboss'),
        ),
        keepsakeKey: 'BlockDeathKeepsake',
      }),
    ],
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'anchors-well-switch',
    overview: true,
    label: 'Two anchors holding a Stygian Well and a challenge switch',
    shows: ['anchor slots', 'Well inventory', 'challenge switch'],
    project: createGoldenFGHIProject,
    commands: [
      placeAnchorObject('F', 'golden-f-b5-e1', 'challengeSwitch'),
      placeAnchorObject('F', 'golden-f-b5-e1', 'stygianWell'),
    ],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'anchors-well-empty',
    overview: true,
    label: 'Two anchors: a Stygian Well and an empty spot',
    shows: ['anchor slots', 'empty spot'],
    project: createGoldenFGHIProject,
    commands: [placeAnchorObject('F', 'golden-f-b5-e1', 'stygianWell')],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'anchors-shrine-switch',
    overview: true,
    label: 'Two anchors holding a Hermes Shrine and a challenge switch',
    shows: ['anchor slots', 'Shrine inventory', 'challenge switch'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [
      placeAnchorObject('O', 'surface-o-combat02', 'challengeSwitch'),
      placeAnchorObject('O', 'surface-o-combat02', 'hermesShrine'),
    ],
    target: room('O', 'surface-o-combat02'),
  },
  {
    id: 'anchors-shrine-none',
    overview: true,
    label: 'A room with no anchor: its Hermes Shrine store stands without its object',
    shows: ['anchor slots', 'Shrine on None', 'Shrine inventory'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [placeAnchorObject('O', 'surface-o-combat01', 'hermesShrine')],
    target: room('O', 'surface-o-combat01'),
  },
  {
    id: 'optional-actions-rush-unplaced',
    label: 'Optional actions: a rushed Shrine item left behind beside a challenge switch',
    shows: ['Optional actions', 'Hermes Shrine rush', 'spawned row unplaced chip'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [
      placeAnchorObject('O', 'surface-o-combat02', 'challengeSwitch'),
      placeAnchorObject('O', 'surface-o-combat02', 'hermesShrine'),
      (project) => ({
        kind: 'ReplaceHermesShrineOffer',
        occurrence: occurrenceAddress(project, 'O', 'surface-o-combat02'),
        slotKey: 'first',
        value: { rewardType: 'HealBigDrop' },
      }),
      (project) => ({
        kind: 'ReplaceHermesShrineOffer',
        occurrence: occurrenceAddress(project, 'O', 'surface-o-combat02'),
        slotKey: 'secondLeft',
        value: { rewardType: 'MaxHealthDrop' },
      }),
      (project) => ({
        kind: 'ReplaceHermesShrineOffer',
        occurrence: occurrenceAddress(project, 'O', 'surface-o-combat02'),
        slotKey: 'secondRight',
        value: { rewardType: 'BlindBoxLoot' },
      }),
      (project) => ({
        kind: 'PurchaseHermesShrineOffer',
        occurrence: occurrenceAddress(project, 'O', 'surface-o-combat02'),
        generationKey: 'initial:first',
      }),
      (project) => ({
        kind: 'SetHermesShrineRush',
        occurrence: occurrenceAddress(project, 'O', 'surface-o-combat02'),
        generationKey: 'initial:first',
        rushed: true,
      }),
    ],
    target: room('O', 'surface-o-combat02'),
  },
  {
    id: 'anchors-postboss-shrine',
    overview: true,
    label: 'Postboss: forced Hermes Shrine on its anchor',
    shows: ['fixed anchor object', 'Shrine inventory'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('O', 'surface-o-preboss:postboss'),
  },
  {
    id: 'unlock-exit',
    overview: true,
    doorsExpanded: true,
    label: 'Locked door pressed open',
    shows: ['unlock exit'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceLockedExit',
        occurrence: occurrenceAddress(project, 'G', 'golden-g-b1-e1'),
        exitKey: 'exit2',
        locked: true,
      }),
      appendRoomAction('G', 'golden-g-b1-e1', { kind: 'unlockExit', exitKey: 'exit2' }),
    ],
    target: room('G', 'golden-g-b1-e1'),
  },
  {
    id: 'room-map-locked-door',
    label: 'Locked door not yet pressed: its map mark offers the unlock',
    shows: ['locked door', 'door mark'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceLockedExit',
        occurrence: occurrenceAddress(project, 'G', 'golden-g-b1-e1'),
        exitKey: 'exit2',
        locked: true,
      }),
    ],
    target: room('G', 'golden-g-b1-e1'),
  },
  {
    id: 'room-map-locked-enshrouded',
    label:
      'Locked door opened under the Enshrouded curse: its lock wins the corner, the doors table shows both',
    shows: ['locked door', 'Enshrouded mark', 'door mark', 'door table'],
    project: enshroudedChaosProject,
    commands: [
      (project) => ({
        kind: 'ReplaceLockedExit',
        occurrence: occurrenceAddress(project, 'G', 'golden-g-b2-e1'),
        exitKey: 'exit2',
        locked: true,
      }),
    ],
    doorsExpanded: true,
    target: room('G', 'golden-g-b2-e1'),
  },
  {
    id: 'doors-table-anomaly-locked',
    label: 'Doors table with an Anomaly taken and a locked door: their cells line up',
    shows: ['locked door', 'Anomaly', 'door table'],
    project: loadUnderworldGAnomalyRosterCheckpoint,
    commands: [
      (project) => ({
        kind: 'ReplaceLockedExit',
        occurrence: occurrenceAddress(project, 'G', 'golden-g-b2-e1'),
        exitKey: 'exit3',
        locked: true,
      }),
    ],
    doorsExpanded: true,
    target: room('G', 'golden-g-b2-e1'),
  },
  {
    id: 'door-reroll',
    label: 'Door reroll',
    shows: ['door reroll'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      {
        kind: 'ReplaceManualArcanaSelection',
        route: createRouteAddress('Underworld'),
        arcanaKeys: ['DoorReroll'],
      },
      (project) => ({
        kind: 'InsertReroll',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b2-e1'),
        target: {
          kind: 'door',
          exitKey: 'exit1',
          occurrenceId: createOccurrenceId('golden-f-b3-e1'),
        },
        reward: { rewardType: 'StackUpgrade' },
        index: authoredOccurrence(project, 'F', 'golden-f-b2-e1').roomActions.order.length,
      }),
    ],
    target: room('F', 'golden-f-b2-e1'),
  },
  {
    id: 'door-rerolls-rail',
    label: 'Two rerolls of one door, each its own moment on the rail with its result chip',
    shows: ['door reroll', 'moment rail'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      {
        kind: 'ReplaceManualArcanaSelection',
        route: createRouteAddress('Underworld'),
        arcanaKeys: ['DoorReroll'],
      },
      ...(['StackUpgrade', 'MaxHealthDrop'] as const).map(
        (rewardType): GalleryStep =>
          (project) => ({
            kind: 'InsertReroll',
            occurrence: occurrenceAddress(project, 'F', 'golden-f-b2-e1'),
            target: {
              kind: 'door',
              exitKey: 'exit1',
              occurrenceId: createOccurrenceId('golden-f-b3-e1'),
            },
            reward: { rewardType },
            index: authoredOccurrence(project, 'F', 'golden-f-b2-e1').roomActions.order.length,
          }),
      ),
    ],
    target: room('F', 'golden-f-b2-e1'),
  },
  {
    id: 'plan-end',
    label: 'Plan ends in this room',
    shows: ['leave row', 'End plan'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      {
        kind: 'ReplacePlanEnd',
        route: createRouteAddress('Underworld'),
        planEnd: { biomeKey: 'F', occurrenceId: createOccurrenceId('golden-f-b3-e1') },
      },
    ],
    target: room('F', 'golden-f-b3-e1'),
  },
  {
    id: 'plan-end-past-end-room',
    label: 'Room past the plan end: its Leave room picker moves the end here',
    shows: ['leave row', 'End plan'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      {
        kind: 'ReplacePlanEnd',
        route: createRouteAddress('Underworld'),
        planEnd: { biomeKey: 'F', occurrenceId: createOccurrenceId('golden-f-b3-e1') },
      },
    ],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'plan-end-unentered-room',
    label: 'Room behind a door not taken: its Leave room picker waits',
    shows: ['leave row', 'waiting'],
    project: loadUnderworldFMidshopPomFrontierCheckpoint,
    target: room('F', 'midshop-pom-b4-e2'),
  },
  {
    id: 'plan-end-pending',
    label: 'Saved plan end in a room still to be completed',
    shows: ['leave row', 'End plan'],
    project: loadUnderworldFMidshopPomFrontierCheckpoint,
    commands: [
      {
        kind: 'ReplacePlanEnd',
        route: createRouteAddress('Underworld'),
        planEnd: { biomeKey: 'F', occurrenceId: createOccurrenceId('midshop-pom-b5-e1') },
      },
    ],
    target: room('F', 'midshop-pom-b5-e1'),
  },
  {
    id: 'plan-end-prehub',
    label: 'Plan ends in the Ephyra PreHub, continued through its Hub',
    shows: ['leave row', 'End plan', 'Hub'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [
      {
        kind: 'ReplacePlanEnd',
        route: createRouteAddress('Surface'),
        planEnd: { biomeKey: 'N', occurrenceId: createOccurrenceId('surface-n-prehub') },
      },
    ],
    target: room('N', 'surface-n-prehub'),
  },
  {
    id: 'plan-end-side-visit',
    label: 'Plan ends as the hero leaves a side room: its return is past the end',
    shows: ['side-visit Leave rows', 'side-room returns', 'End plan'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [
      (project) => ({
        kind: 'ReplacePlanEnd',
        route: createRouteAddress('Surface'),
        planEnd: {
          biomeKey: 'N',
          occurrenceId: localVisitOrder(project, 'N', 'surface-n-combat05')[0]!,
        },
      }),
    ],
    target: room('N', 'surface-n-combat05'),
  },
  // The live row.
  {
    id: 'live-row-combat',
    label: 'Live row: a combat room’s optional pickup at the frontier',
    shows: ['live row'],
    project: loadSurfaceScheduledLifecycleCheckpoint,
    target: room('P', 'surface-p-1-1-p_combat03'),
  },
  {
    id: 'timeline-legend',
    label: 'Timeline legend: the row kinds and purchase chances',
    shows: ['legend'],
    project: loadSurfaceScheduledLifecycleCheckpoint,
    target: room('P', 'surface-p-1-1-p_combat03'),
    legendOpen: true,
  },
  {
    id: 'live-row-required',
    label: 'Live row: a room reward not picked up yet',
    shows: ['live row', 'required pickup'],
    project: () => withoutRoomActionOrder(loadUnderworldFGCheckpoint(), 'F', 'golden-f-b1-e1'),
    target: room('F', 'golden-f-b1-e1'),
  },
  {
    id: 'live-row-opening-unplaced',
    label: 'Live row: an opening reward not picked up before the first fight',
    shows: ['live row', 'required pickup', 'no Overview notice'],
    project: () => withoutRoomActionOrder(loadUnderworldFGCheckpoint(), 'F', 'golden-f-start'),
    target: room('F', 'golden-f-start'),
  },
  {
    id: 'live-row-required-menu',
    label: 'Live row: a required pickup’s verbs',
    shows: ['live row', 'pickup menu'],
    project: () => withoutRoomActionOrder(loadUnderworldFGCheckpoint(), 'F', 'golden-f-b1-e1'),
    target: room('F', 'golden-f-b1-e1'),
    openPicker: 'Bones',
  },
  {
    id: 'live-row-fields',
    label: 'Live row: a Fields room’s optional rewards left at the frontier',
    shows: ['live row', 'Fields slot marks'],
    project: loadNemesisFieldsCheckpoint,
    target: room('H', 'golden-h-combat05'),
  },
  {
    id: 'live-row-fields-optional-menu',
    label: 'Live row: a Fields optional reward’s verbs, with Time Piece held',
    shows: ['live row', 'pickup menu', 'Goldify'],
    project: loadUnderworldFGHCheckpoint,
    commands: [
      {
        kind: 'ReplaceStartingKeepsake',
        selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
        keepsakeKey: 'GoldifyKeepsake',
      },
    ],
    target: room('H', 'golden-h-combat02'),
    openPicker: 'Small Max Magick · Optional 1',
  },
  {
    id: 'live-row-pickup-menu-full',
    label: 'Live row: a pickup’s verbs with Sea Star, Time Piece and the Artificer held',
    shows: ['live row', 'pickup menu', 'Sea Star', 'Goldify', 'Transform'],
    project: seaStarArtificerFieldsProject,
    target: room('H', 'golden-h-combat02'),
  },
  {
    id: 'live-row-fields-locked',
    label: 'Live row: a Fields room one cage in, the other cages’ rewards locked',
    shows: ['live row', 'locked chip', 'cage unlock'],
    project: () =>
      withoutRoomActionOrder(loadNemesisFieldsCheckpoint(), 'H', 'golden-h-combat05', 4),
    target: room('H', 'golden-h-combat05'),
  },
  {
    id: 'live-row-fields-empty',
    label: 'Live row: a Fields room with nothing placed',
    shows: ['live row', 'stopped at Overview'],
    project: () => withoutRoomActionOrder(loadNemesisFieldsCheckpoint(), 'H', 'golden-h-combat05'),
    target: room('H', 'golden-h-combat05'),
  },
  {
    id: 'live-row-ship',
    roomTab: 'shipIntroActions',
    label: 'Live row: a Ship room with nothing placed',
    shows: ['live row', 'wheel choice'],
    project: () =>
      withoutRoomActionOrder(loadSurfaceEncounterShowcaseCheckpoint(), 'O', 'surface-o-combat04'),
    target: room('O', 'surface-o-combat04'),
  },
  {
    id: 'live-row-shop',
    label: 'Live row: a World Shop with its Travel Deal',
    shows: ['live row', 'objects'],
    project: loadUnderworldWorldShopTravelDealCheckpoint,
    target: room('F', 'golden-f-preboss-shop'),
  },
  {
    id: 'live-row-shop-travel-deal-first',
    label: 'Live row: a Travel Deal World Shop before its first purchase, which restocks',
    shows: ['live row', 'object menu', 'Travel Deal refill after the purchase'],
    project: () =>
      withoutRoomActionOrder(
        loadUnderworldWorldShopTravelDealCheckpoint(),
        'F',
        'golden-f-preboss-shop',
      ),
    target: room('F', 'golden-f-preboss-shop'),
    openPicker: 'World Shop',
  },
  {
    id: 'live-row-shop-travel-deal-refill',
    label: 'Live row: a World Shop’s stocked Travel Deal item, bought once',
    shows: ['live row', 'object menu', 'Travel Deal refill buy'],
    project: () =>
      withoutRoomActionOrder(
        loadUnderworldWorldShopTravelDealCheckpoint(),
        'F',
        'golden-f-preboss-shop',
        1,
      ),
    target: room('F', 'golden-f-preboss-shop'),
    openPicker: 'World Shop',
  },
  {
    id: 'live-row-postboss',
    label: 'Live row: a Postboss with its fountain, rack and Hermes Shrine',
    shows: ['live row', 'objects'],
    project: () =>
      withoutRoomActionOrder(
        loadSurfaceShrineTravelDealCheckpoint(),
        'N',
        'surface-n-preboss:postboss',
      ),
    target: room('N', 'surface-n-preboss:postboss'),
  },
  {
    id: 'live-row-quick-buck',
    label: 'Live row: Quick Buck’s gold left on the ground under its boon',
    shows: ['live row', 'generated pickup'],
    project: () =>
      withoutRoomActionOrder(loadSurfaceNQuickBuckCheckpoint(), 'N', 'surface-n-opening', 1),
    target: room('N', 'surface-n-opening'),
  },
  {
    id: 'live-row-switch-drops',
    label: 'Live row: a challenge switch’s drops after its use',
    shows: ['live row', 'generated pickup'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceChallengeSwitch',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b5-e1'),
        variantKey: 'TimeChallengeSwitch_Money',
      }),
      appendRoomAction('F', 'golden-f-b5-e1', { kind: 'interactChallengeSwitch' }),
    ],
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'live-row-delivery',
    label: 'Live row: a Hermes Shrine delivery left beside the room reward',
    shows: ['live row', 'generated pickup'],
    project: () =>
      withoutRoomActionOrder(
        loadSurfaceScheduledLifecycleCheckpoint(),
        'P',
        'surface-p-1-1-p_combat03',
        1,
      ),
    target: room('P', 'surface-p-1-1-p_combat03'),
  },
  {
    id: 'live-row-pom-sea-star',
    label: 'Live row: a Pom with Sea Star held, taken with or without its copy',
    shows: ['live row', 'verb picker', 'Sea Star', 'Pom level'],
    project: seaStarPomProject,
    target: room('N', 'surface-n-combat11-sideDoor1'),
  },
  {
    id: 'live-row-nemesis',
    label: 'Live row: Nemesis not talked to yet, her event chosen in the verb picker',
    shows: ['live row', 'verb picker', 'Nemesis event'],
    project: () => withoutRoomActionOrder(loadNemesisTraitTradeCheckpoint(), 'F', 'golden-f-b5-e1'),
    target: room('F', 'golden-f-b5-e1'),
  },
  {
    id: 'live-row-fountain',
    label: 'Live row: the fountain with the Phial held, its target chosen in the verb picker',
    shows: ['live row', 'verb picker', 'Phial target'],
    project: () =>
      withoutRoomActionOrder(
        applyProjectCommand(loadUnderworldTwistScyllaCheckpoint(), catalog, {
          kind: 'ReplaceStartingKeepsake',
          selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
          keepsakeKey: 'FountainRarityKeepsake',
        }),
        'F',
        'golden-f-preboss-shop:postboss',
      ),
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'live-row-door-reroll',
    label: 'Live row: the doors with a reroll held, its target then its result in the verb picker',
    shows: ['live row', 'verb picker', 'door reroll'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      {
        kind: 'ReplaceManualArcanaSelection',
        route: createRouteAddress('Underworld'),
        arcanaKeys: ['DoorReroll'],
      },
    ],
    target: room('F', 'golden-f-b2-e1'),
  },
  // The gap menu.
  {
    id: 'gap-control-hover',
    label: 'Gap menu: the `+` on the spine above a row',
    shows: ['gap menu'],
    project: loadSurfaceScheduledLifecycleCheckpoint,
    target: room('P', 'surface-p-1-1-p_combat03'),
    gap: { index: 1, open: false },
  },
  {
    id: 'gap-menu-combat',
    label: 'Gap menu: what a combat room can insert between two rows, and Reset from here',
    shows: ['gap menu'],
    project: loadSurfaceScheduledLifecycleCheckpoint,
    target: room('P', 'surface-p-1-1-p_combat03'),
    gap: { index: 1, open: true },
  },
  {
    id: 'gap-menu-fields',
    label: 'Gap menu: a Fields room between two rows',
    shows: ['gap menu', 'Fields slot marks'],
    project: loadNemesisFieldsCheckpoint,
    target: room('H', 'golden-h-combat05'),
    gap: { index: 2, open: true },
  },
  {
    id: 'gap-menu-fields-conversions',
    label:
      'Gap menu: an optional reward between two cages, goldified or transformed as it is placed',
    shows: ['gap menu', 'goldify', 'transform'],
    project: loadUnderworldFGHCheckpoint,
    commands: [
      {
        kind: 'ReplaceStartingKeepsake',
        selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
        keepsakeKey: 'GoldifyKeepsake',
      },
      {
        kind: 'ReplaceManualArcanaSelection',
        route: createRouteAddress('Underworld'),
        arcanaKeys: ['MetaToRunUpgrade'],
      },
      ...(
        [
          ['F', ['ChanneledCast', 'StartingGold', 'HealthRegen', 'BonusDodge', 'SprintShield']],
          ['G', ['LowManaDamageBonus', 'CastCount', 'MagicCrit', 'CastBuff', 'BonusHealth']],
        ] as const
      ).map(([biomeKey, arcanaKeys]) => ({
        kind: 'ReplaceJudgmentArcana' as const,
        judgment: {
          kind: 'judgmentArcana' as const,
          routeKey: 'Underworld',
          biomeKey,
          occurrenceId: createOccurrenceId(`golden-${biomeKey.toLowerCase()}-preboss-shop:boss`),
          phaseKey: 'Encounter',
        },
        arcanaKeys,
      })),
      {
        kind: 'ReplaceLocalReward',
        reward: createLocalRewardAddress(
          createBiomeAddress('Underworld', 'H'),
          createOccurrenceId('golden-h-combat02'),
          'optionalRewards',
          'optional2',
        ),
        value: { rewardType: 'MetaCardPointsCommonDrop' },
      },
    ],
    target: room('H', 'golden-h-combat02'),
    gap: { index: 2, open: true },
  },
  {
    id: 'gap-menu-ship',
    roomTab: 'shipCombat1Actions',
    label: 'Gap menu: a Ship phase between two rows',
    shows: ['gap menu', 'ship phase'],
    project: shipNonFinalDeliveryProject,
    target: room('O', 'surface-o-combat02'),
    gap: { index: 1, open: true },
  },
  // Shops and room objects.
  {
    id: 'world-shop-travel-deal',
    overview: true,
    label: 'World Shop purchase with a Travel Deal refill',
    shows: ['shop purchase + affordability', 'Travel Deal continuation'],
    project: loadUnderworldWorldShopTravelDealCheckpoint,
    target: room('F', 'golden-f-preboss-shop'),
  },
  {
    id: 'pedestal-mystery-boon',
    overview: true,
    label: 'Pedestal Mystery Boon and shop purchases',
    shows: ['Pedestal', 'Mystery Boon god picker', 'shop purchase', 'Travel Deal'],
    project: loadTraitOrderChecks,
    target: room('F', traitOrderChecks.preboss),
  },
  {
    id: 'pedestal-contract',
    overview: true,
    label: 'Pedestal after a Zagreus Contract',
    shows: ['Pedestal'],
    project: loadUnderworldZagreusContractCheckpoint,
    target: room('G', 'zagreus-contract-preboss-shop'),
  },
  {
    id: 'resource-placed-elsewhere',
    overview: true,
    label: 'Resources placed in other rooms',
    shows: ['resource placed elsewhere', 'resource unavailable here'],
    project: loadSurfaceNResourcesCheckpoint,
    target: room('N', 'surface-n-opening'),
  },
  {
    id: 'well-twist',
    overview: true,
    label: 'Stygian Well purchases with a Fateful Twist',
    shows: ['Well purchase', 'Fateful Twist', 'fountain + Phial', 'Keepsake Rack'],
    project: loadUnderworldTwistScyllaCheckpoint,
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'postboss-rack-result-unset',
    label: 'Keepsake Rack takes the Jeweled Pom, its equip result not set',
    shows: ['stop at the rack row', 'equip result repair', 'Not reached yet'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      (project) => ({
        kind: 'ReplacePostbossKeepsake',
        selection: createPostbossKeepsakeSelectionAddress(
          occurrenceAddress(project, 'F', 'golden-f-preboss-shop:postboss'),
        ),
        keepsakeKey: 'HadesAndPersephoneKeepsake',
      }),
    ],
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'postboss-rack-embryo',
    label: 'Keepsake Rack takes the Transcendent Embryo, its blessing chosen',
    shows: ['equip result chip'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      (project) => ({
        kind: 'ReplacePostbossKeepsake',
        selection: createPostbossKeepsakeSelectionAddress(
          occurrenceAddress(project, 'F', 'golden-f-preboss-shop:postboss'),
        ),
        keepsakeKey: 'RandomBlessingKeepsake',
      }),
      (project) => ({
        kind: 'ReplaceTranscendentEmbryoEquipResult',
        result: createKeepsakeEquipResultAddress(
          createPostbossKeepsakeSelectionAddress(
            occurrenceAddress(project, 'F', 'golden-f-preboss-shop:postboss'),
          ),
          'transcendentEmbryo',
        ),
        value: {
          blessingKey: 'ChaosExSpeedBlessing',
          blessingValues: { propertySpeed: 0.76, weaponSpeed: 0.79 },
        },
      }),
    ],
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'room-phial-fountain',
    label: 'Room fountain with its Phial target',
    shows: ['fountain + Phial target'],
    project: loadUnderworldTwistScyllaCheckpoint,
    commands: [
      {
        kind: 'ReplaceStartingKeepsake',
        selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
        keepsakeKey: 'FountainRarityKeepsake',
      },
      {
        kind: 'ReplaceFountainRarityTarget',
        outcome: createFountainRarityOutcomeAddress(
          createRoomActionAddress(
            createBiomeAddress('Underworld', 'F'),
            createOccurrenceId('golden-f-preboss-shop:postboss'),
            roomActionKey({ kind: 'useFountain' }),
          ),
        ),
        targetTraitKey: 'ApolloWeaponBoon',
      },
    ],
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'well-pool-rerolls',
    overview: true,
    label: 'Well and Pool rerolls',
    shows: ['Well reroll', 'Pool reroll', 'Well purchase'],
    project: loadUnderworldFStygianWellCheckpoint,
    commands: [
      // The Boss's Judgment holds the screen-reroll card, so both objects can reroll.
      {
        kind: 'ReplaceManualArcanaSelection',
        route: createRouteAddress('Underworld'),
        arcanaKeys: ['DoorReroll'],
      },
      {
        kind: 'ReplaceJudgmentArcana',
        judgment: {
          kind: 'judgmentArcana',
          routeKey: 'Underworld',
          biomeKey: 'F',
          occurrenceId: createOccurrenceId('golden-f-preboss-shop:boss'),
          phaseKey: 'Encounter',
        },
        arcanaKeys: ['ScreenReroll', 'StartingGold', 'HealthRegen', 'BonusDodge', 'TradeOff'],
      },
      (project) => ({
        kind: 'InsertStygianWellReroll',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-preboss-shop:postboss'),
        index: authoredOccurrence(project, 'F', 'golden-f-preboss-shop:postboss').roomActions.order
          .length,
      }),
      (project) => ({
        kind: 'InsertPurgingPoolReroll',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-preboss-shop:postboss'),
        index: authoredOccurrence(project, 'F', 'golden-f-preboss-shop:postboss').roomActions.order
          .length,
      }),
    ],
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'live-row-well-menu',
    label: 'Live row: the Stygian Well’s verbs',
    shows: ['live row', 'object menu'],
    project: loadUnderworldFStygianWellCheckpoint,
    target: room('F', 'golden-f-preboss-shop:postboss'),
    openPicker: 'Stygian Well',
  },
  {
    id: 'live-row-pool-menu',
    label: 'Live row: the Pool of Purging’s verbs',
    shows: ['live row', 'object menu'],
    project: loadUnderworldFPoolCheckpoint,
    target: room('F', 'golden-f-preboss-shop:postboss'),
    openPicker: 'Pool of Purging',
  },
  {
    id: 'live-row-shop-menu',
    label: 'Live row: the World Shop’s verbs',
    shows: ['live row', 'object menu'],
    project: loadTraitOrderChecks,
    target: room('F', traitOrderChecks.preboss),
    openPicker: 'World Shop',
  },
  {
    id: 'live-row-mystery-box-god',
    label: 'Live row: collecting a Mystery Box asks its god in the same picker',
    shows: ['live row', 'Mystery Box god step', 'unavailable gods with reasons'],
    project: () =>
      applyProjectCommand(loadTraitOrderChecks(), catalog, {
        kind: 'ResetRoomActionsAfter',
        occurrence: createOccurrenceAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId(traitOrderChecks.preboss),
        ),
        afterActionKey: null,
      }),
    target: room('F', traitOrderChecks.preboss),
    openPicker: 'Pedestal',
    openVerb: 'Collect',
  },
  {
    id: 'pool-sell',
    overview: true,
    label: 'Purging Pool sales',
    shows: ['Pool sell'],
    project: loadUnderworldFPoolCheckpoint,
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'shrine-rush-travel-deal',
    overview: true,
    label: 'Postboss: Hermes Shrine rush and Travel Deal',
    shows: ['fountain + Phial', 'Keepsake Rack', 'Hermes Shrine rush', 'Travel Deal'],
    project: loadSurfaceShrineTravelDealCheckpoint,
    target: room('N', 'surface-n-preboss:postboss'),
  },
  {
    id: 'live-row-shrine-menu',
    label: 'Live row: the Hermes Shrine’s verbs',
    shows: ['live row', 'object menu'],
    project: loadSurfaceShrineTravelDealCheckpoint,
    target: room('N', 'surface-n-preboss:postboss'),
    openPicker: 'Hermes Shrine',
  },
  {
    id: 'shrine-purchases',
    overview: true,
    label: 'Hermes Shrine purchases in a wheel room',
    shows: ['Hermes Shrine purchase', 'Hermes Shrine rush', 'select wheel'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    target: room('O', 'surface-o-combat07'),
  },
  {
    id: 'shrine-delivery',
    overview: true,
    label: 'Hermes Shrine delivery placed',
    shows: ['Hermes Shrine delivery'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'shrine-delivery-unplaced',
    label: 'Hermes Shrine delivery not placed',
    shows: ['Hermes Shrine delivery', 'required unplaced'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [
      (project) => {
        const delivery = authoredOccurrence(
          project,
          'O',
          'surface-o-devotion',
        ).roomActions.order.find(
          (reference) =>
            reference.kind === 'interactAcquisitionEntry' &&
            reference.siteKey === 'hermesShrineDelivery',
        );
        if (delivery === undefined) throw new Error('O Trial has no Shrine delivery');
        return {
          kind: 'UnplaceGeneratedDelivery',
          action: createRoomActionAddress(
            createBiomeAddress('Surface', 'O'),
            createOccurrenceId('surface-o-devotion'),
            roomActionKey(delivery),
          ),
        };
      },
    ],
    target: room('O', 'surface-o-devotion'),
  },
  // The Hub.
  {
    id: 'hub-timeline',
    label: 'Hub Timeline with its fountain',
    shows: ['Hub segments', 'fountain'],
    project: loadSurfaceShrineTravelDealCheckpoint,
    target: hub('N'),
  },
  {
    id: 'hub-doors',
    overview: true,
    label: 'Hub board doors and their rewards',
    shows: ['Hub door reward chips'],
    project: loadSurfaceNCheckpoint,
    target: hub('N'),
  },
  {
    id: 'hub-phial-fountain',
    label: 'Hub fountain with its Phial target',
    shows: ['fountain + Phial target', 'Hub segments'],
    project: loadSurfaceNPhialIntermediateFountainCheckpoint,
    target: hub('N'),
  },
  {
    id: 'hub-repeat-visit',
    label: 'Hub Timeline whose second visit repeats the first',
    shows: ['Hub segments', 'already visited finding'],
    project: loadSurfaceNCheckpoint,
    commands: [
      (project) => {
        const surfaceHub = createHubDecisionAddress(createBiomeAddress('Surface', 'N'), 'hub');
        const actions = authoredHubActions(project, 'N');
        const visits = actions.flatMap((action) => (action.kind === 'roomVisit' ? [action] : []));
        const first = visits[0];
        const second = visits[1];
        if (first === undefined || second === undefined)
          throw new Error('the N Hub has fewer than two visits');
        return {
          kind: 'ReplaceHubActionOrder',
          hub: surfaceHub,
          actions: actions.map((action) =>
            action === first ? { kind: 'roomVisit', hubSlotKey: second.hubSlotKey } : action,
          ),
        };
      },
    ],
    target: hub('N', 2),
  },
  {
    id: 'hub-reroll',
    label: 'Hub Timeline reroll row',
    shows: ['Hub reroll rows'],
    project: loadSurfaceNCheckpoint,
    commands: [
      {
        kind: 'ReplaceManualArcanaSelection',
        route: createRouteAddress('Surface'),
        arcanaKeys: ['DoorReroll'],
      },
      (project) => {
        const surfaceHub = createHubDecisionAddress(createBiomeAddress('Surface', 'N'), 'hub');
        const index = rerollAppendIndex(project, {
          kind: 'hubStay',
          hub: surfaceHub,
          precedingVisitCount: 1,
        });
        if (index === undefined) throw new Error('the N Hub has no reroll position');
        return {
          kind: 'InsertHubReroll',
          hub: surfaceHub,
          hubSlotKey: 'combat03',
          reward: {
            rewardType: 'Boon',
            payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' },
          },
          index,
        };
      },
    ],
    target: hub('N', 1),
  },
  {
    id: 'hub-board-door-corners',
    label:
      'Hub board after its first visit: each door by its room number, a rerolled door by its die',
    shows: ['Hub board', 'door corners'],
    project: loadSurfaceNProject,
    commands: [
      {
        kind: 'ReplaceManualArcanaSelection',
        route: createRouteAddress('Surface'),
        arcanaKeys: ['DoorReroll'],
      },
      (project) => {
        const surfaceHub = createHubDecisionAddress(createBiomeAddress('Surface', 'N'), 'hub');
        const index = rerollAppendIndex(project, {
          kind: 'hubStay',
          hub: surfaceHub,
          precedingVisitCount: 1,
        });
        if (index === undefined) throw new Error('the N Hub has no reroll position');
        return {
          kind: 'InsertHubReroll',
          hub: surfaceHub,
          hubSlotKey: 'combat03',
          reward: {
            rewardType: 'Boon',
            payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' },
          },
          index,
        };
      },
    ],
    mapRow: 1,
    target: hub('N', 1),
  },
  {
    id: 'hub-rerolls',
    overview: true,
    label: 'Hub Timeline with a visit holding several rerolls, and its Overview',
    shows: ['Hub reroll rows', 'Hub door reward chips'],
    project: loadSurfaceNCheckpoint,
    commands: [
      {
        kind: 'ReplaceManualArcanaSelection',
        route: createRouteAddress('Surface'),
        arcanaKeys: ['DoorReroll'],
      },
      ...(['combat03', 'combat05', 'combat23'] as const).map(
        (hubSlotKey): GalleryStep =>
          (project) => {
            const surfaceHub = createHubDecisionAddress(createBiomeAddress('Surface', 'N'), 'hub');
            const index = rerollAppendIndex(project, {
              kind: 'hubStay',
              hub: surfaceHub,
              precedingVisitCount: 1,
            });
            if (index === undefined) throw new Error('the N Hub has no reroll position');
            return {
              kind: 'InsertHubReroll',
              hub: surfaceHub,
              hubSlotKey,
              reward: {
                rewardType: 'Boon',
                payload: { kind: 'BoonSource', source: 'AphroditeUpgrade' },
              },
              index,
            };
          },
      ),
    ],
    target: hub('N', 1),
  },
  {
    id: 'room-number-doors',
    label: 'Combat room whose doors and way out are combat rooms, each with its number',
    shows: ['Doors opened chips', 'Leave room chip', 'room map door markers'],
    project: loadUnderworldFGCheckpoint,
    target: room('G', 'golden-g-b1-e1'),
  },
  {
    id: 'room-number-doors-editor',
    doorsExpanded: true,
    label: 'Combat room’s doors editor: each door’s room with its number',
    shows: ['door table', 'door room chips'],
    project: loadUnderworldFGCheckpoint,
    target: room('G', 'golden-g-b1-e1'),
  },
  {
    id: 'room-number-leave-picker',
    label: 'Leave room list: each way out with its room’s number',
    shows: ['Leave room picker'],
    project: loadUnderworldFGCheckpoint,
    target: room('G', 'golden-g-b1-e1'),
    openPicker: 'Exit door',
  },
  {
    id: 'room-number-side-leave-picker',
    label: 'Leave room list in an Ephyra main room: each side room by its numbered icon',
    shows: ['side-visit Leave room picker'],
    project: loadSurfaceNOPQCheckpoint,
    target: room('N', 'surface-n-combat05'),
    openPicker: 'Exit door',
  },
  {
    id: 'hub-visit-picker',
    label: 'Hub Timeline: a visit’s room list, each room with its number',
    shows: ['Hub segments', 'visit room picker'],
    project: loadSurfaceNCheckpoint,
    target: hub('N', 2),
    openPicker: 'Visit 2 room',
  },
  // Progressive Timeline: a room's Timeline ends where its walk stops.
  {
    id: 'progressive-stop-at-entry',
    label: 'Room stopped at entry: its Timeline waits on the Overview',
    shows: ['Room entered only', 'Not reached yet'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceRoomLayout',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b1-e1'),
        layout: { flipped: false },
      }),
    ],
    target: room('F', 'golden-f-b1-e1'),
  },
  {
    id: 'progressive-stop-encounter-end',
    label: 'Room stopped at its encounter end: a boon it cannot offer, later rows waiting',
    shows: ['stop at a row', 'Not reached yet', 'no Doors open'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [unofferableRarity('O', 'surface-o-devotion', 'remainingGod')],
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'progressive-stop-encounter-end-expanded',
    notReachedExpanded: true,
    label: 'Room stopped at its encounter end, its waiting rows opened',
    shows: ['stop at a row', 'Not reached yet opened'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [unofferableRarity('O', 'surface-o-devotion', 'remainingGod')],
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'progressive-stop-before-encounter',
    label: 'Room stopped before its encounter: the first pickup cannot be offered',
    shows: ['stop at a row', 'Not reached yet', 'no encounter banners'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [unofferableRarity('O', 'surface-o-devotion', 'lootA')],
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'trial-door',
    label: 'The door into a Trial, its editor opened',
    shows: ['Trial door with both gods'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    doorsExpanded: true,
    target: room('O', 'surface-o-combat01'),
  },
  {
    id: 'trial-before-pick',
    label: 'Trial room before its pick: both entry pickups offered',
    shows: ['live row with both gods', 'two map marks'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [trialReset()],
    target: room('O', 'surface-o-devotion'),
  },
  ...(['Ares', 'Hephaestus'] as const).map((god): GalleryCase => ({
    id: `trial-before-pick-open-${god.toLowerCase()}`,
    label: `Trial room before its pick: the live row's ${god} opened`,
    shows: ['Collect either god'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [trialReset()],
    openPicker: god,
    target: room('O', 'surface-o-devotion'),
  })),
  ...(['lootA', 'lootB'] as const).map((role): GalleryCase => ({
    id: `trial-took-${role.toLowerCase()}`,
    label: `Trial room after taking ${role === 'lootA' ? 'Ares' : 'Hephaestus'}`,
    shows: ['chosen badge', 'other god gone', 'boon screen'],
    project: () => authorLegalTraitOffers(trialTaken(role)),
    target: room('O', 'surface-o-devotion'),
  })),
  {
    id: 'trial-deleted-taken',
    label: 'Trial room after deleting the taken Ares row: both gods offered again',
    shows: ['live row with both gods', 'two map marks'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [trialDeleteTaken],
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'trial-deleted-open-hephaestus',
    label: 'Trial room after deleting the taken Ares row: Hephaestus collected',
    shows: ['Hephaestus boon screen'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [trialDeleteTaken],
    openPicker: 'Hephaestus',
    openVerb: 'Collect',
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'trial-deleted-then-other',
    label: 'Trial room after deleting Ares and taking Hephaestus',
    shows: ['kept screen finding'],
    project: () => {
      const load = loadSurfaceNOHermesShrineDeliveryCheckpoint();
      return authorLegalTraitOffers(
        trialCollect(applyProjectCommand(load, catalog, trialDeleteTaken(load)), 'lootB'),
      );
    },
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'trial-as-saved',
    label: 'Trial room as saved: Ares taken, Hephaestus after combat',
    shows: ['chosen badge', 'spurned badge'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'progressive-stop-fields',
    label: 'Fields room stopped at its first cage reward: later cages waiting',
    shows: ['stop at a row', 'Not reached yet', 'Fields cages'],
    project: loadUnderworldFGHICheckpoint,
    commands: [unofferableRarity('H', 'golden-h-combat05', 'source', 'cage3')],
    target: room('H', 'golden-h-combat05'),
  },
  ...(['shipIntroActions', 'shipCombat1Actions'] as const).map((roomTab): GalleryCase => ({
    id: `progressive-stop-ship-${roomTab.replace('ship', '').replace('Actions', '').toLowerCase()}`,
    roomTab,
    label: `Ship room stopped at its first wheel reward, a boon not offered yet: ${roomTab}`,
    shows: ['stop at a row', 'Not reached yet per phase', 'no later phase banners'],
    project: loadSurfaceEncounterShowcaseCheckpoint,
    commands: [
      (project) => ({
        kind: 'ReplaceRewardWheelOffer',
        offer: createRewardWheelOfferAddress(
          createBiomeAddress(project.route.routeKey, 'O'),
          createOccurrenceId('surface-o-combat04'),
          'wheel1',
          'offer1',
        ),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'ApolloUpgrade' } },
      }),
      // The swap takes the old reward's pickup with it; the new one is picked up again.
      placeLiveItem('O', 'surface-o-combat04', { kind: 'interactWheelReward', wheelKey: 'wheel1' }),
    ],
    target: room('O', 'surface-o-combat04'),
  })),
  {
    id: 'progressive-stop-door-offer',
    label: 'Room stopped at its doors opening: a door reward with no offer chosen',
    shows: ['stop at Doors open', 'doors kept for repair', 'Not reached yet'],
    project: loadUnderworldFGCheckpoint,
    commands: [
      {
        kind: 'ReplaceIncomingReward',
        reward: createIncomingRewardAddress(
          createBiomeAddress('Underworld', 'F'),
          createOccurrenceId('golden-f-b1-e1'),
        ),
        value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
      },
    ],
    target: room('F', 'golden-f-start'),
  },
  {
    id: 'progressive-stop-ephyra',
    label: 'Ephyra main room stopped at its reward: doors and side visits waiting',
    shows: ['stop at a row', 'no Doors open', 'no side-visit Leave rows'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [unofferableRarity('N', 'surface-n-combat05', 'self')],
    target: room('N', 'surface-n-combat05'),
  },
  // Opening a biome holding the walk's stop lands on the stop, as its repair link does.
  {
    id: 'stop-notice-open-biome-overview',
    opensBiome: true,
    label: 'Biome opened with a stop in a room Overview',
    shows: ['opens on the stop'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceRoomLayout',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b1-e1'),
        layout: { flipped: false },
      }),
    ],
    target: room('F', 'golden-f-b1-e1'),
  },
  {
    id: 'stop-notice-open-biome-row',
    opensBiome: true,
    findingPill: true,
    label: 'Biome opened with a stop at a Timeline row',
    shows: ['opens on the stop'],
    project: loadSurfaceNOHermesShrineDeliveryCheckpoint,
    commands: [unofferableRarity('O', 'surface-o-devotion', 'remainingGod')],
    target: room('O', 'surface-o-devotion'),
  },
  {
    id: 'stop-notice-past-hub',
    overview: true,
    label: 'Past the stop: the Hub',
    shows: ['Hub not reached', 'link to the stop'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [unofferableRarity('N', 'surface-n-prehub', 'source')],
    target: hub('N'),
  },
  {
    id: 'echo-replay-unknown',
    label: 'Echo’s replay before the reward it replays is known',
    shows: ['unknown item on the Next chip', 'Echo source badge'],
    project: createGoldenFGHIProject,
    commands: echoReplaySteps,
    target: room('H', 'golden-h-bridge01'),
  },
  {
    id: 'echo-replay-unknown-collected',
    label: 'Echo’s unknown replay collected, the map at its collect',
    shows: ['unknown item on the map mark and moment rail'],
    project: createGoldenFGHIProject,
    commands: [
      ...echoReplaySteps,
      placeLiveItem('H', 'golden-h-bridge01', 'interactAcquisitionEntry'),
    ],
    target: room('H', 'golden-h-bridge01'),
    mapRow: 1,
  },
  {
    id: 'removed-actions-announced',
    label: 'An edit removes a row in another room',
    shows: ['announcement naming the room', 'link to that room', 'Undo'],
    project: createEchoGoldIAnvilDuplicateProject,
    edit: swapEchoAway,
    target: room('H', 'golden-h-bridge01'),
  },
  {
    id: 'stop-notice-loadout',
    label: 'Past the stop: a room while the Loadout stops the plan',
    shows: ['room not reached', 'link to the Loadout'],
    findingPill: true,
    project: createGoldenFGHIProject,
    commands: [
      {
        kind: 'ReplaceStartingKeepsake',
        keepsakeKey: 'HadesAndPersephoneKeepsake',
        selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
      },
    ],
    target: room('F', 'golden-f-b1-e1'),
  },
  {
    id: 'stop-notice-required-first',
    findingPill: true,
    label: 'A Well purchase ordered before the Postboss fountain',
    shows: ['must come first finding', 'stop at a row'],
    project: () => createUnderworldFWellCheckpoint(false),
    commands: [
      (project) => {
        const postboss = 'golden-f-preboss-shop:postboss';
        const purchase = project.route.biomes
          .find((biome) => biome.biomeKey === 'F')
          ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === postboss)
          ?.roomActions.order.find((reference) => reference.kind === 'purchaseStygianWellOffer');
        if (purchase === undefined) throw new Error('missing Well purchase');
        return {
          kind: 'MoveRoomAction',
          action: createRoomActionAddress(
            createBiomeAddress('Underworld', 'F'),
            createOccurrenceId(postboss),
            roomActionKey(purchase),
          ),
          toIndex: 0,
        };
      },
    ],
    target: room('F', 'golden-f-preboss-shop:postboss'),
  },
  {
    id: 'stop-notice-required-first-pickup',
    findingPill: true,
    label: 'A Well purchase ordered before the room reward pickup',
    shows: ['must come first finding', 'stop at a row'],
    project: () => underworldCheckpointArtifacts['underworld-f-trait-order-checks'].load(),
    commands: [
      (project) => {
        const occurrenceId = '8bf76f54-d35c-44dc-a243-4e3d1f37300c';
        const purchase = project.route.biomes
          .find((biome) => biome.biomeKey === 'F')
          ?.topology?.occurrences.find((occurrence) => occurrence.occurrenceId === occurrenceId)
          ?.roomActions.order.find((reference) => reference.kind === 'purchaseStygianWellOffer');
        if (purchase === undefined) throw new Error('missing Well purchase');
        return {
          kind: 'MoveRoomAction',
          action: createRoomActionAddress(
            createBiomeAddress('Underworld', 'F'),
            createOccurrenceId(occurrenceId),
            roomActionKey(purchase),
          ),
          toIndex: 0,
        };
      },
    ],
    target: room('F', '8bf76f54-d35c-44dc-a243-4e3d1f37300c'),
  },
  // Past the walk's stop: rooms stay on the rail, dimmed, and show only that they are not reached.
  ...(
    [
      ['room', 'F', 'golden-f-b2-e1', 'the room after one stopped in its Overview'],
      ['later-biome', 'G', 'golden-g-intro', 'a later biome room'],
    ] as const
  ).map(([id, biomeKey, occurrenceId, what]): GalleryCase => ({
    id: `progressive-past-stop-${id}`,
    overview: true,
    label: `Past the stop: ${what}`,
    shows: ['room not reached', 'link to the stop', 'dimmed rail'],
    project: createGoldenFGHIProject,
    commands: [
      (project) => ({
        kind: 'ReplaceRoomLayout',
        occurrence: occurrenceAddress(project, 'F', 'golden-f-b1-e1'),
        layout: { flipped: false },
      }),
    ],
    target: room(biomeKey, occurrenceId),
  })),
  ...(
    [
      ['visit', 'surface-n-miniBoss01', 'a Hub visit'],
      ['side', 'surface-n-combat05-sideDoor2', 'a side room of the stopped Ephyra room'],
    ] as const
  ).map(([id, occurrenceId, what]): GalleryCase => ({
    id: `progressive-past-stop-${id}`,
    overview: true,
    label: `Past the stop: ${what}`,
    shows: ['room not reached', 'link to the stop', 'dimmed rail'],
    project: loadSurfaceNOPQCheckpoint,
    commands: [unofferableRarity('N', 'surface-n-combat05', 'self')],
    target: room('N', occurrenceId),
  })),
  ...lastStandMarkCases(),
];

/** The warning mark where an item offered only while the hero is missing a Last Stand is decided. */
function lastStandMarkCases(): readonly GalleryCase[] {
  const wellRoom = ['F', 'golden-f-b5-e1'] as const;
  const shrineRoom = ['O', 'surface-o-combat02'] as const;
  const shrinePurchaseRoom = shrineRoom;
  const twistRoom = ['F', 'golden-f-preboss-shop:postboss'] as const;
  return [
    {
      id: 'last-stand-well-row',
      overview: true,
      label: 'Last Stand mark: Kiss of Styx stocked in the Well',
      shows: ['Well inventory mark'],
      project: createGoldenFGHIProject,
      commands: [
        placeAnchorObject(...wellRoom, 'stygianWell'),
        (project) => ({
          kind: 'ReplaceStygianWellOffer',
          occurrence: occurrenceAddress(project, ...wellRoom),
          slotKey: 'healing',
          itemKey: 'LastStandShopItem',
        }),
      ],
      target: room(...wellRoom),
    },
    {
      id: 'last-stand-shrine-row',
      overview: true,
      label: 'Last Stand mark: Death Defiance stocked at the Hermes Shrine',
      shows: ['Shrine inventory mark'],
      project: loadSurfaceNOPQCheckpoint,
      commands: [
        placeAnchorObject(...shrineRoom, 'hermesShrine'),
        (project) => ({
          kind: 'ReplaceHermesShrineOffer',
          occurrence: occurrenceAddress(project, ...shrineRoom),
          slotKey: 'first',
          value: { rewardType: 'LastStandDrop' },
        }),
      ],
      target: room(...shrineRoom),
    },
    {
      id: 'last-stand-shrine-purchase',
      label:
        'Last Stand mark: Death Defiance bought at a Hermes Shrine, unmarked where it is taken',
      shows: ['Shrine purchase row without a mark'],
      project: loadSurfaceNOPQCheckpoint,
      commands: [
        placeAnchorObject(...shrinePurchaseRoom, 'challengeSwitch'),
        placeAnchorObject(...shrinePurchaseRoom, 'hermesShrine'),
        (project) => ({
          kind: 'ReplaceHermesShrineOffer',
          occurrence: occurrenceAddress(project, ...shrinePurchaseRoom),
          slotKey: 'first',
          value: { rewardType: 'LastStandDrop' },
        }),
        (project) => ({
          kind: 'PurchaseHermesShrineOffer',
          occurrence: occurrenceAddress(project, ...shrinePurchaseRoom),
          generationKey: 'initial:first',
        }),
      ],
      target: room(...shrinePurchaseRoom),
      roomTab: 'shipCombat1Actions',
    },
    {
      id: 'last-stand-shop-row',
      overview: true,
      label: 'Last Stand mark: Death Defiance stocked in a Q World Shop slot',
      shows: ['World Shop inventory mark'],
      project: loadSurfaceAnvilCheckpoint,
      commands: [
        {
          kind: 'ReplaceShopOfferOption',
          offer: createShopOfferAddress(
            createBiomeAddress('Surface', 'Q'),
            createOccurrenceId('surface-q-preboss'),
            'Survival',
          ),
          value: { optionKey: 'LastStandDrop', offer: { rewardType: 'LastStandDrop' } },
        },
      ],
      target: room('Q', 'surface-q-preboss'),
    },
    {
      id: 'last-stand-well-twist',
      label: 'Last Stand mark: a Fateful Twist that turns into Kiss of Styx',
      shows: ['Twist result mark'],
      project: loadUnderworldTwistScyllaCheckpoint,
      commands: [
        (project) => ({
          kind: 'ReplaceStygianWellTwistResult',
          occurrence: occurrenceAddress(project, ...twistRoom),
          generationKey: 'initial:secondRight',
          itemKey: 'LastStandShopItem',
        }),
      ],
      target: room(...twistRoom),
    },
    {
      id: 'last-stand-well-travel-deal',
      label: 'Last Stand mark: Kiss of Styx as the Well’s Travel Deal restock',
      shows: ['Travel Deal line mark'],
      project: loadUnderworldTwistScyllaCheckpoint,
      commands: [
        (project) => ({
          kind: 'ReplaceStygianWellTravelDealRefill',
          occurrence: occurrenceAddress(project, ...twistRoom),
          itemKey: 'LastStandShopItem',
        }),
      ],
      target: room(...twistRoom),
    },
  ];
}
