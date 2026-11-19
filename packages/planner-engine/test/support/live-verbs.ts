import { catalog } from '@run-planner/hades2-catalog';
import {
  acquisitionSiteStorageKey,
  applyProjectCommand,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  createBiomeAddress,
  createIncomingRewardAddress,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createAcquisitionSiteAddress,
  createLocalRewardAddress,
  createOccurrenceAddress,
  createRewardWheelOfferAddress,
  hermesShrineDeliveryEntryKey,
  seaStarDuplicateSiteKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  createOccurrenceId,
  createRoomActionAddress,
  createRouteStartKeepsakeSelectionAddress,
  createTraitOfferAddress,
  roomActionKey,
  type AcquisitionRoleAddress,
  type OccurrenceAddress,
  type ProjectCommand,
  type ProjectDocument,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  settleProjectEdits,
  simulateProjectAssembly,
  type ProjectEditsSettlement,
  type ProjectEvaluationAssembly,
} from '@run-planner/engine/simulation';
import { loadUnderworldFGHCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import { loadSurfaceNOHermesShrineDeliveryCheckpoint } from '@run-planner/test-fixtures/checkpoints/surface';
import { nBiome, nOccurrenceId, oBiome, oOccurrenceIds } from '@run-planner/test-fixtures/surface';
import {
  collectTestRequiredItems,
  placeTestLivePickup,
  placeTestRushedShrinePickup,
  purchaseTestHermesShrineOffer,
  replaceTestPlacedItem,
  supportedTraitOffer,
} from '@run-planner/test-fixtures/shared';
import { authorTestArtificerReplacement } from '@run-planner/test-fixtures/underworld';
import { createUnresolvedAcquisitionRewardState } from '../../src/authored-project/traits/state';
import { withArcana, withJudgment } from './rerolls';

export const evaluate = (project: ProjectDocument) => simulateProjectAssembly(catalog, project);

/** Settles a verb's whole edit as the application's history does: one edit, one Undo step. */
export function settleEdit(
  before: ProjectEvaluationAssembly,
  commands: readonly ProjectCommand[],
): Extract<ProjectEditsSettlement, { readonly kind: 'settled' }> {
  const settled = settleProjectEdits({ catalog, before, commands, evaluate });
  if (settled.kind !== 'settled') throw new Error('the edit was refused');
  return settled;
}

export function commit(before: ProjectEvaluationAssembly, commands: readonly ProjectCommand[]) {
  return settleEdit(before, commands).assembly;
}

/** Removes a placed pickup row, so its pickup lies live again. */
export function unplace(
  project: ProjectDocument,
  room: OccurrenceAddress,
  row: RoomActionReference,
) {
  return applyProjectCommand(project, catalog, {
    kind: 'RemoveRoomAction',
    action: createRoomActionAddress(
      createBiomeAddress(room.routeKey, room.biomeKey),
      room.occurrenceId,
      roomActionKey(row),
    ),
  });
}

/** Sea Star from the Surface N pre-Hub's Poseidon boon. */
export function withSeaStar(project: ProjectDocument): ProjectDocument {
  const boon = (id: ReturnType<typeof nOccurrenceId>): ProjectCommand => ({
    kind: 'ReplaceIncomingReward',
    reward: createIncomingRewardAddress(nBiome, id),
    value: { rewardType: 'Boon', payload: { kind: 'BoonSource', source: 'PoseidonUpgrade' } },
  });
  let current = replaceTestPlacedItem(project, boon(nOccurrenceId('prehub')));
  current = replaceTestPlacedItem(current, boon(nOccurrenceId('combat10')));
  const trait = createTraitOfferAddress(
    createIncomingRewardAddress(nBiome, nOccurrenceId('prehub')),
    'source',
  );
  const value = supportedTraitOffer(current, trait, 'Poseidon', 'DoubleRewardBoon');
  if (value === undefined) throw new Error('no supported Sea Star offer');
  return applyProjectCommand(current, catalog, { kind: 'ReplaceTraitOffer', trait, value });
}

/** A Surface N room whose plain reward Sea Star can copy once the plan holds it. */
export const seaStarRoom = createOccurrenceAddress(nBiome, nOccurrenceId('combat11-sideDoor1'));
export const roomReward = {
  kind: 'interactIncomingReward',
  producerPoint: 'roomRewardPickup',
  acquisitionRole: 'self',
} as const;

/** An Underworld H Fields room with Ashes in its second optional slot. */
export const fieldsRoom = createOccurrenceAddress(
  createBiomeAddress('Underworld', 'H'),
  createOccurrenceId('golden-h-combat02'),
);
export const fieldsAshes = {
  kind: 'interactLocalReward',
  groupKey: 'optionalRewards',
  slotKey: 'optional2',
} as const;

/** The FGH plan holding Time Piece and the Artificer, with Ashes in the Fields room's slot. */
export function fieldsArtificerProject(): ProjectDocument {
  const keepsake = applyProjectCommand(loadUnderworldFGHCheckpoint(), catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
    keepsakeKey: 'GoldifyKeepsake',
  });
  return applyProjectCommand(
    withJudgment(
      withJudgment(withArcana(keepsake, ['MetaToRunUpgrade']), 'F', 'golden-f-preboss-shop:boss', [
        'ChanneledCast',
        'StartingGold',
        'HealthRegen',
        'BonusDodge',
        'SprintShield',
      ]),
      'G',
      'golden-g-preboss-shop:boss',
      ['LowManaDamageBonus', 'CastCount', 'MagicCrit', 'CastBuff', 'BonusHealth'],
    ),
    catalog,
    {
      kind: 'ReplaceLocalReward',
      reward: createLocalRewardAddress(
        createBiomeAddress('Underworld', 'H'),
        fieldsRoom.occurrenceId,
        'optionalRewards',
        'optional2',
      ),
      value: { rewardType: 'MetaCardPointsCommonDrop' },
    },
  );
}

/** A Surface O ship room shaped like a Dream O_Combat06 plan: Bones off its wheel, Sea Star, a Shrine. */
export const shipRoom = createOccurrenceAddress(oBiome, oOccurrenceIds.combat07);
export const shipBones = createAcquisitionRoleAddress(
  createRewardWheelOfferAddress(oBiome, oOccurrenceIds.combat07, 'wheel1', 'offer1'),
  'self',
);
export const shipBonesCopy = createAcquisitionRoleAddress(
  createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(shipRoom, seaStarDuplicateSiteKey(shipBones)),
    SEA_STAR_DUPLICATE_ENTRY_KEY,
  ),
  'self',
);
export const shipNectarDelivery = createAcquisitionRoleAddress(
  createAcquisitionEntryAddress(
    createAcquisitionSiteAddress(shipRoom, 'hermesShrineDelivery'),
    hermesShrineDeliveryEntryKey(shipRoom, 'initial:first'),
  ),
  'self',
);

/**
 * The ship room holding Sea Star and the Artificer: its wheel's Bones picked up
 * and Sea Starred, the copy picked up, and a rushed Shrine item (Nectar unless
 * named) delivered.
 */
export function shipRoomSeaStarShrineProject(deliveredRewardType = 'GiftDrop'): ProjectDocument {
  let project = withJudgment(
    withArcana(withSeaStar(loadSurfaceNOHermesShrineDeliveryCheckpoint()), ['MetaToRunUpgrade']),
    'N',
    'surface-n-preboss:boss',
    ['ChanneledCast', 'StartingGold', 'HealthRegen', 'BonusDodge', 'SprintShield'],
  );
  project = purchaseTestHermesShrineOffer(project, catalog, shipRoom, 'initial:first', null);
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceHermesShrineOffer',
    occurrence: shipRoom,
    slotKey: 'first',
    value: { rewardType: deliveredRewardType },
  });
  project = purchaseTestHermesShrineOffer(project, catalog, shipRoom, 'initial:first', {
    delay: 2,
    rushed: true,
  });
  project = placeTestRushedShrinePickup(
    collectTestRequiredItems(project),
    shipRoom,
    'initial:first',
  );
  project = applyProjectCommand(collectTestRequiredItems(project), catalog, {
    kind: 'ReplaceSeaStarResult',
    acquisition: shipBones,
    procced: true,
  });
  return placeTestLivePickup(
    project,
    shipRoom,
    roomActionKey({
      kind: 'interactAcquisitionEntry',
      siteKey: seaStarDuplicateSiteKey(shipBones),
      entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
    }),
  );
}

/** The ship room with the Artificer converting one of its pickups into Max Health, picked up. */
export function shipRoomArtificerProject(acquisition: AcquisitionRoleAddress): ProjectDocument {
  const project = authorTestArtificerReplacement(
    shipRoomSeaStarShrineProject(),
    catalog,
    acquisition,
    createUnresolvedAcquisitionRewardState(
      catalog,
      { rewardType: 'MaxHealthDrop' },
      { kind: 'producerLifecycle', key: 'RoomReward' },
      shipRoom.routeKey,
    ),
  );
  return placeTestLivePickup(
    project,
    shipRoom,
    roomActionKey({
      kind: 'interactAcquisitionEntry',
      siteKey: acquisitionSiteStorageKey(artificerAcquisitionSite(shipRoom, acquisition.owner)),
      entryKey: artificerReplacementEntryKey(acquisition.owner, acquisition.acquisitionRole),
    }),
  );
}

/** The Artificer's replacement of one ship room pickup. */
export function shipRoomReplacement(acquisition: AcquisitionRoleAddress): AcquisitionRoleAddress {
  return createAcquisitionRoleAddress(
    createAcquisitionEntryAddress(
      artificerAcquisitionSite(shipRoom, acquisition.owner),
      artificerReplacementEntryKey(acquisition.owner, acquisition.acquisitionRole),
    ),
    'self',
  );
}
