import type { ReactNode } from 'react';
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
import { ChallengeSwitchOutcomeControls } from './ChallengeSwitchOutcomeControls';
import { FountainRarityEffectRow } from './FountainRarityEffectRow';
import { RowChoice } from './RowChoice';

/**
 * The row's decisions in slot order: trait, Pom, Anvil and Path of Stars chips, then the pickup
 * outcome and what follows it, each marked as its row's choice; only those the row holds.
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
      <RowChoice choice="traitOffer" key="traitOffer" rowKey={row.key}>
        {traitControls.map((control) => (
          <TraitOfferLauncher
            control={control}
            interactions={interactions}
            key={workspaceInteractionKey(control.address)}
          />
        ))}
      </RowChoice>
    ),
    levels.length === 0 ? null : (
      <RowChoice choice="levelResolution" key="levelResolution" rowKey={row.key}>
        {levels.map((control) => (
          <PomResolutionLauncher
            control={control}
            interactions={interactions}
            key={workspaceInteractionKey(control.address)}
          />
        ))}
      </RowChoice>
    ),
    anvilInteractions.length === 0 ? null : (
      <RowChoice choice="anvilResult" key="anvilResult" rowKey={row.key}>
        {anvilInteractions.map(({ anvil, owner }) => (
          <AnvilResultLauncher
            interaction={anvil}
            key={workspaceInteractionKey(owner)}
            owner={owner}
          />
        ))}
      </RowChoice>
    ),
    hexActivations.length === 0 ? null : (
      <RowChoice choice="hexActivation" key="hexActivation" rowKey={row.key}>
        {hexActivations.map(({ hexActivation, owner }) => (
          <HexActivationLauncher
            interaction={hexActivation}
            key={workspaceInteractionKey(owner)}
            owner={owner}
          />
        ))}
      </RowChoice>
    ),
    row.fountainRarity === undefined ? null : (
      <RowChoice choice="fountainRarity" key="fountainRarity" rowKey={row.key}>
        <FountainRarityEffectRow control={row.fountainRarity} interactions={interactions} />
      </RowChoice>
    ),
    row.challengeSwitchOutcome === undefined ? null : (
      <RowChoice choice="challengeSwitchOutcome" key="challengeSwitchOutcome" rowKey={row.key}>
        <ChallengeSwitchOutcomeControls
          interactions={interactions}
          outcome={row.challengeSwitchOutcome}
        />
      </RowChoice>
    ),
  ].filter((node) => node !== null);
}
