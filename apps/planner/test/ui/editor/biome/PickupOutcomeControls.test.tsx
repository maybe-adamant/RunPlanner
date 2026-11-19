// @vitest-environment jsdom

import { catalog } from '@run-planner/hades2-catalog';
import {
  applyProjectCommand,
  createAcquisitionRoleAddress,
  createOccurrenceAddress,
  createOccurrenceId,
  createShopOfferAddress,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { simulateProject } from '@run-planner/engine/simulation';
import { cleanup, screen, within } from '@testing-library/react';
import { pickerOptions } from '@planner-test/support/live-row';
import { afterEach, describe, expect, it } from 'vitest';
import { loadNemesisPomSeaStarCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
  loadTestSavedSeaStarResult,
  prepareLegalPomTraitOffers,
  replaceTestShopOfferActions,
} from '@run-planner/test-fixtures/shared';
import {
  createRepresentativeNOPQShopTraitProject,
  pBiome,
  pOccurrenceIds,
} from '@run-planner/test-fixtures/surface';
import { renderOccurrenceWorkbench } from '@planner-test/support/biome-workbench';
import { occurrenceById, openRoomTab } from '@planner-test/support/occurrence-workbench';

afterEach(cleanup);

/** The row verb of the pickup named. */
function verb(name: RegExp): HTMLButtonElement {
  return within(screen.getByRole('region', { name: 'Room Timeline' })).getByRole('button', {
    name,
  }) as HTMLButtonElement;
}

describe('Pickup outcome controls', () => {
  it('offers a Pom’s Sea Star copy as a way to take it, its own way selected', async () => {
    const view = renderOccurrenceWorkbench(
      loadNemesisPomSeaStarCheckpoint(),
      'Underworld',
      'F',
      occurrenceById(createOccurrenceId('golden-f-b5-e1')),
    );
    openRoomTab('Room Timeline');
    const pom = verb(/^How to take .+: Collect \+ Sea Star$/);
    await view.user.click(pom);
    await screen.findAllByRole('option');
    expect(pickerOptions()).toEqual(['Collect', '✓Collect + Sea Star']);
  });

  it('repairs an unsupported authored proc through the row’s verb', async () => {
    const shopId = pOccurrenceIds.prebossShop;
    const offer = createShopOfferAddress(pBiome, shopId, 'Minor');
    const acquisition = createAcquisitionRoleAddress(offer, 'self');
    let project = applyProjectCommand(createRepresentativeNOPQShopTraitProject(), catalog, {
      kind: 'ReplaceShopOffer',
      offer,
      value: { rewardType: 'StackUpgrade' },
    });
    project = replaceTestShopOfferActions(
      project,
      catalog,
      createOccurrenceAddress(pBiome, shopId),
      ['Minor'],
    );
    project = prepareLegalPomTraitOffers(project).project;
    // Its command refuses a bought Pom; an older save may still hold the result.
    project = loadTestSavedSeaStarResult(
      project,
      catalog,
      createOccurrenceAddress(pBiome, shopId),
      acquisition,
      {
        offer: { rewardType: 'StackUpgrade' },
        traitOffersByAcquisitionRole: {},
        levelResolutionsByAcquisitionRole: {
          self: { kind: 'choice', offeredTraitKeys: [], selectedTraitKey: null },
        },
        dispositionByAcquisitionRole: { self: { kind: 'normal' } },
      },
    );
    expect(
      simulateProject(catalog, project).findings.some(
        (finding) =>
          finding.code === 'seaStarDuplicationUnavailable' &&
          semanticAddressKey(finding.origin) === semanticAddressKey(acquisition),
      ),
    ).toBe(true);
    const view = renderOccurrenceWorkbench(project, 'Surface', 'P', occurrenceById(shopId));
    openRoomTab('Room Timeline');
    // The verb carries the stale copy's finding; taking the Pom as is repairs it.
    const pom = verb(/: Buy \+ Sea Star$/);
    expect(pom.dataset.hasFindings).toBe('true');
    await view.user.click(pom);
    await screen.findAllByRole('option');
    expect(pickerOptions()).toEqual(['Buy Pom', '✓Buy Pom + Sea Star']);
  });
});
