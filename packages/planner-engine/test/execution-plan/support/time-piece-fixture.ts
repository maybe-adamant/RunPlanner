import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
  createAcquisitionEntryAddress,
  createAcquisitionRoleAddress,
  createIncomingRewardAddress,
  createOccurrenceAddress,
  createRouteStartKeepsakeSelectionAddress,
  type ProjectDocument,
} from '@run-planner/engine/authored-project';
import { authorTestTraitsAndRequiredItems } from '@run-planner/test-fixtures/shared';
import {
  authorTestArtificerReplacement,
  createCompleteFGProject,
  goldenFBiome,
  goldenFOccurrenceId,
} from '@run-planner/test-fixtures/underworld';

/**
 * The golden F biome under Time Piece, whose first combat reward the Artificer
 * converts into a Zeus boon that the Time Piece then destroys for Gold.
 */
export function timePieceArtificerChildProject(): ProjectDocument {
  const source = createIncomingRewardAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
  const occurrence = createOccurrenceAddress(goldenFBiome, goldenFOccurrenceId(1, 1));
  let project = applyProjectCommand(createCompleteFGProject(), catalog, {
    kind: 'ReplaceStartingKeepsake',
    selection: createRouteStartKeepsakeSelectionAddress('Underworld'),
    keepsakeKey: 'GoldifyKeepsake',
  });
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceManualArcanaSelection',
    route: { kind: 'route', routeKey: 'Underworld' },
    arcanaKeys: ['ChanneledCast', 'HealthRegen', 'BonusDodge', 'MetaToRunUpgrade'],
  });
  project = authorTestArtificerReplacement(
    project,
    catalog,
    createAcquisitionRoleAddress(source, 'self'),
    Object.freeze({
      offer: Object.freeze({
        rewardType: 'Boon',
        payload: Object.freeze({ kind: 'BoonSource' as const, source: 'ZeusUpgrade' }),
      }),
      traitOffersByAcquisitionRole: Object.freeze({ source: null }),
      dispositionByAcquisitionRole: Object.freeze({
        source: Object.freeze({ kind: 'normal' as const }),
      }),
    }),
  );
  const site = artificerAcquisitionSite(occurrence, source);
  const entry = createAcquisitionEntryAddress(site, artificerReplacementEntryKey(source, 'self'));
  project = applyProjectCommand(project, catalog, {
    kind: 'ReplaceAcquisitionDisposition',
    acquisition: createAcquisitionRoleAddress(entry, 'source'),
    value: { kind: 'timePiece' },
  });
  project = authorTestTraitsAndRequiredItems(project);
  return Object.freeze({
    ...project,
    route: Object.freeze({
      ...project.route,
      biomes: Object.freeze(project.route.biomes.slice(0, 1)),
    }),
  });
}
