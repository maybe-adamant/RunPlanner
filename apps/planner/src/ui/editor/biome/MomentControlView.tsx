import type { ReactNode } from 'react';
import {
  workspaceInteractionKey,
  type WorkspaceEncounterEvents,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { MomentControl } from '@planner/projections/momentControls';
import { AnvilResultLauncher } from '../rewards/AnvilResultEditor';
import { HexActivationLauncher } from '../rewards/HexActivationEditor';
import { PomResolutionLauncher } from '../rewards/PomResolutionEditor';
import { TraitOfferLauncher } from '../rewards/TraitOfferEditor';
import { FigurineArcanaControl, JudgmentArcanaControl } from './ArcanaDrawControls';
import { ChallengeSwitchOutcomeControls } from './ChallengeSwitchOutcomeControls';
import { WheelPickControl } from './locals/RewardWheelWorkbench';
import { NemesisEventOutcomeControl } from './NemesisEventEditor';
import { FountainRarityEffectRow } from './FountainRarityEffectRow';
import { EncounterOutcomeControls, EncounterStartControls } from './locals/EncounterPhaseControl';
import { AnomalyClearedControl } from './room-features/AnomalyControls';
import { RowFlowField } from './rowFlow';
import { SteadyGrowthEffectRow } from './SteadyGrowthEffectRow';
import { TranscendentEmbryoEffectRow } from './TranscendentEmbryoEffectRow';

/** The encounter choices one Timeline moment settles: its Fig Leaf skip and its outcome's. */
function EncounterEventControls({
  controls,
  interactions,
  room,
}: {
  readonly controls: WorkspaceEncounterEvents;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly room: WorkspaceRoomSummary;
}) {
  return (
    <>
      {controls.start === true ? (
        <EncounterStartControls interactions={interactions} phase={controls.phase} />
      ) : null}
      {controls.choices.length === 0 ? null : (
        <EncounterOutcomeControls
          choices={new Set(controls.choices)}
          interactions={interactions}
          phase={controls.phase}
        />
      )}
      {controls.choices.includes('anomalyCleared') ? (
        <AnomalyClearedControl phase={controls.phase} room={room} />
      ) : null}
    </>
  );
}

/** One choice a moment holds, drawn by the control that edits it. */
export function MomentControlView({
  control,
  interactions,
  room,
}: {
  readonly control: MomentControl;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly room: WorkspaceRoomSummary;
}): ReactNode {
  switch (control.kind) {
    case 'traitOffer':
      return <TraitOfferLauncher control={control.control} interactions={interactions} />;
    case 'levelResolution':
      return <PomResolutionLauncher control={control.control} interactions={interactions} />;
    case 'anvilResult':
      return <AnvilResultLauncher interaction={control.anvil} owner={control.owner} />;
    case 'hexActivation':
      return <HexActivationLauncher interaction={control.hexActivation} owner={control.owner} />;
    case 'fountainRarity':
      return (
        <RowFlowField field="target">
          <FountainRarityEffectRow control={control.control} interactions={interactions} />
        </RowFlowField>
      );
    case 'encounter':
      return (
        <EncounterEventControls controls={control.events} interactions={interactions} room={room} />
      );
    case 'steadyGrowth':
      return <SteadyGrowthEffectRow control={control.control} interactions={interactions} />;
    case 'transcendentEmbryo':
      return <TranscendentEmbryoEffectRow control={control.control} interactions={interactions} />;
    case 'judgment':
      return <JudgmentArcanaControl interactions={interactions} judgment={control.judgment} />;
    case 'figurine':
      return <FigurineArcanaControl figurine={control.figurine} interactions={interactions} />;
    case 'switchOutcome':
      return (
        <RowFlowField field="outcome">
          <ChallengeSwitchOutcomeControls interactions={interactions} outcome={control.outcome} />
        </RowFlowField>
      );
    case 'nemesisAnswer': {
      const interaction = interactions.nemesisEvents.get(workspaceInteractionKey(control.owner));
      return interaction === undefined ? null : (
        <NemesisEventOutcomeControl interaction={interaction} />
      );
    }
    case 'wheelPick':
      return <WheelPickControl interactions={interactions} wheel={control.wheel} />;
  }
}

/** A moment's controls in order, each keyed by what it edits. */
export function MomentControlList({
  controls,
  interactions,
  room,
}: {
  readonly controls: readonly MomentControl[];
  readonly interactions: WorkspaceInteractionCatalog;
  readonly room: WorkspaceRoomSummary;
}) {
  return controls.map((control) => (
    <MomentControlView
      control={control}
      interactions={interactions}
      key={control.key}
      room={room}
    />
  ));
}
