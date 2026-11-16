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
import { afterEach, describe, expect, it } from 'vitest';
import { loadNemesisPomSeaStarCheckpoint } from '@run-planner/test-fixtures/checkpoints/underworld';
import {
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

function seaStarToggles(): HTMLButtonElement[] {
  return within(screen.getByRole('region', { name: 'Room Timeline' })).queryAllByRole('button', {
    name: /^Double Up/,
  }) as HTMLButtonElement[];
}

describe('Pickup outcome controls', () => {
  it('keeps Sea Star as a toggle on a pickup whose outcome its verb settles', () => {
    renderOccurrenceWorkbench(
      loadNemesisPomSeaStarCheckpoint(),
      'Underworld',
      'F',
      occurrenceById(createOccurrenceId('golden-f-b5-e1')),
    );
    openRoomTab('Room Timeline');
    // The traded Pom's verb settles its level, so its copy stays a toggle beside it.
    const [seaStar, ...others] = seaStarToggles();
    expect(others).toHaveLength(0);
    expect(seaStar?.getAttribute('aria-pressed')).toBe('true');
    expect(seaStar?.disabled).toBe(false);
  });

  it('keeps an unsupported authored proc as its own repair toggle', () => {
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
    project = applyProjectCommand(project, catalog, {
      kind: 'ReplaceSeaStarResult',
      acquisition,
      procced: true,
    });
    expect(
      simulateProject(catalog, project).findings.some(
        (finding) =>
          finding.code === 'seaStarDuplicationUnavailable' &&
          semanticAddressKey(finding.origin) === semanticAddressKey(acquisition),
      ),
    ).toBe(true);
    renderOccurrenceWorkbench(project, 'Surface', 'P', occurrenceById(shopId));
    openRoomTab('Room Timeline');
    const [seaStar] = seaStarToggles();
    expect(seaStar?.getAttribute('aria-pressed')).toBe('true');
    expect(seaStar?.disabled).toBe(false);
    // Turning Sea Star off repairs the stale proc; the pickup outcome picker is not marked.
    expect(seaStar?.dataset.hasFindings).toBe('true');
    expect(
      [...document.querySelectorAll<HTMLElement>('[data-has-findings="true"]')].filter(
        (element) => element !== seaStar,
      ),
    ).toEqual([]);
  });
});
