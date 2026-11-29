// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyProjectCommand,
  createOccurrenceAddress,
  createShopOfferAddress,
  semanticAddressKey,
} from '@run-planner/engine/authored-project';
import { replaceTestShopOfferActions } from '@run-planner/test-fixtures/shared';
import {
  loadUnderworldFMidshopPomFrontierProject,
  fMidshopPomShopId,
  goldenFBiome,
} from '@run-planner/test-fixtures/underworld';
import { loadSurfaceNOPProject, pBiome, pOccurrenceIds } from '@run-planner/test-fixtures/surface';

import { createApplication } from '@planner/composition/createApplication';
import { authoredProjectReplaced } from '@planner/state/projectWorkspaceSlice';
import { PomTargetPicker } from '@planner/ui/editor/rewards/PomTargetPicker';

afterEach(cleanup);

describe('Pom resolution product loop', () => {
  it('publishes the purchased Midshop Pom before its next decision is authored', () => {
    const application = createApplication();
    const project = loadUnderworldFMidshopPomFrontierProject();
    const offer = createShopOfferAddress(goldenFBiome, fMidshopPomShopId, 'Minor');
    application.store.dispatch(authoredProjectReplaced(project));
    const workspace = application.selectStructuredWorkspace(application.store.getState());
    if (workspace === undefined) throw new Error('workspace projection is unavailable');
    expect(
      [...workspace.interactions.levelResolutions.values()].find(
        (interaction) => semanticAddressKey(interaction.owner.owner) === semanticAddressKey(offer),
      ),
    ).toMatchObject({ value: { kind: 'random', targetTraitKey: null } });
    // Its navigation names no Pom dialog: the target is picked on its own control.
    const random = [...workspace.interactions.levelResolutions.values()].find(
      (interaction) => interaction.value.kind === 'random',
    )!;
    expect(workspace.focusByOwner.get(random.key)?.ownerAddress).toEqual(random.owner);
    expect(workspace.focusByOwner.get(random.key)?.levelResolutionDialogTarget).toBeUndefined();
    application.dispose();
  });

  it('publishes and picks a purchased random Shop Pom’s target only at its exact offer', async () => {
    const application = createApplication();
    let project = loadSurfaceNOPProject();
    const offer = createShopOfferAddress(pBiome, pOccurrenceIds.prebossShop, 'Minor');
    project = applyProjectCommand(project, application.catalog, {
      kind: 'ReplaceShopOffer',
      offer,
      value: { rewardType: 'StoreRewardRandomStack' },
    });
    project = replaceTestShopOfferActions(
      project,
      application.catalog,
      createOccurrenceAddress(pBiome, pOccurrenceIds.prebossShop),
      ['Minor'],
    );
    application.store.dispatch(authoredProjectReplaced(project));
    const workspace = application.selectStructuredWorkspace(application.store.getState());
    if (workspace === undefined) throw new Error('workspace projection is unavailable');
    const interaction = [...workspace.interactions.levelResolutions.values()].find(
      (candidate) =>
        candidate.owner.owner.kind === 'shopOffer' &&
        semanticAddressKey(candidate.owner.owner) === semanticAddressKey(offer),
    );
    if (interaction?.value.kind !== 'random') {
      throw new Error('purchased random Shop Pom is not projected');
    }
    const control = workspace.route.biomes
      .flatMap((biome) => biome.nodes)
      .flatMap((node) =>
        node.kind === 'occurrenceWorkbench'
          ? [node.room]
          : node.kind === 'ordinaryBatch' ||
              node.kind === 'mixedBatch' ||
              node.kind === 'takeoverBatch'
            ? node.targets.map((target) => target.room)
            : [],
      )
      .flatMap((room) => room.rewardControls)
      .flatMap((reward) => reward.levelResolutions ?? [])
      .find((resolution) => resolution.address === interaction.owner);
    if (control === undefined) throw new Error('random Shop Pom has no control');
    render(
      <Provider store={application.store}>
        <PomTargetPicker control={control} interactions={workspace.interactions} />
      </Provider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Choose Pom target' }));
    const target = (await screen.findAllByRole('option')).find(
      (candidate) => candidate.getAttribute('aria-disabled') !== 'true',
    );
    if (target === undefined) throw new Error('random Shop Pom has no eligible target');
    // A pick commits at once: no dialog and no Save.
    await user.click(target);
    expect(screen.queryByRole('dialog')).toBeNull();
    const saved = application
      .selectStructuredWorkspace(application.store.getState())!
      .interactions.levelResolutions.get(interaction.key)?.value;
    expect(saved).toMatchObject({ kind: 'random' });
    if (saved?.kind !== 'random') throw new Error('random Shop Pom save was not retained');
    expect(saved.targetTraitKey).not.toBeNull();
    application.dispose();
  });
});
