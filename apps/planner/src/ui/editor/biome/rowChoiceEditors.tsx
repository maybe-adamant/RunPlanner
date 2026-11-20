import { Fragment, type ReactNode } from 'react';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomActionRow,
} from '@planner/projections/structured-workspace';
import { AnvilResultLauncher } from '../rewards/AnvilResultEditor';
import { HexActivationLauncher } from '../rewards/HexActivationEditor';
import { PomResolutionLauncher } from '../rewards/PomResolutionEditor';
import { TraitOfferLauncher } from '../rewards/TraitOfferEditor';
import { FountainRarityEffectRow } from './FountainRarityEffectRow';
import { RowFlowField } from './rowFlow';

/**
 * The row's decisions in slot order: trait, Pom, Anvil and Path of Stars chips, then the
 * fountain's target; only those the row holds.
 */
export function roomActionInlineEditors(
  row: WorkspaceRoomActionRow,
  interactions: WorkspaceInteractionCatalog,
): ReactNode[] {
  const traitControls = [
    ...(row.traitOffer === undefined ? [] : [row.traitOffer]),
    ...(row.rewardPayload?.inlineTraitOffers ?? []),
  ];
  const payload = row.rewardPayload;
  const levels = payload?.inlineLevelResolutions ?? [];
  const conversions = payload?.control.conversions ?? [];
  const conversionInteractions = conversions.map((control) =>
    requireWorkspaceInteraction(
      interactions.acquisitionConversions,
      workspaceInteractionKey(control.address),
    ),
  );
  const anvilInteractions = conversionInteractions.flatMap((interaction) =>
    interaction.anvil === undefined ? [] : [{ anvil: interaction.anvil, owner: interaction.owner }],
  );
  const hexActivations = conversionInteractions.flatMap((interaction) =>
    interaction.hexActivation === undefined
      ? []
      : [{ hexActivation: interaction.hexActivation, owner: interaction.owner }],
  );
  return [
    traitControls.length === 0 ? null : (
      <Fragment key="traitOffer">
        {traitControls.map((control) => (
          <TraitOfferLauncher
            control={control}
            interactions={interactions}
            key={workspaceInteractionKey(control.address)}
          />
        ))}
      </Fragment>
    ),
    levels.length === 0 ? null : (
      <Fragment key="levelResolution">
        {levels.map((control) => (
          <PomResolutionLauncher
            control={control}
            interactions={interactions}
            key={workspaceInteractionKey(control.address)}
          />
        ))}
      </Fragment>
    ),
    anvilInteractions.length === 0 ? null : (
      <Fragment key="anvilResult">
        {anvilInteractions.map(({ anvil, owner }) => (
          <AnvilResultLauncher
            interaction={anvil}
            key={workspaceInteractionKey(owner)}
            owner={owner}
          />
        ))}
      </Fragment>
    ),
    hexActivations.length === 0 ? null : (
      <Fragment key="hexActivation">
        {hexActivations.map(({ hexActivation, owner }) => (
          <HexActivationLauncher
            interaction={hexActivation}
            key={workspaceInteractionKey(owner)}
            owner={owner}
          />
        ))}
      </Fragment>
    ),
    row.fountainRarity === undefined ? null : (
      <Fragment key="fountainRarity">
        <RowFlowField field="target">
          <FountainRarityEffectRow control={row.fountainRarity} interactions={interactions} />
        </RowFlowField>
      </Fragment>
    ),
  ].filter((node) => node !== null);
}
