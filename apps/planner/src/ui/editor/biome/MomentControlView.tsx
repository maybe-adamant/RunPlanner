import type { ReactNode } from 'react';
import {
  workspaceInteractionKey,
  type WorkspaceEncounterEvents,
  type WorkspaceInteractionCatalog,
  type WorkspaceRoomSummary,
} from '@planner/projections/structured-workspace';
import type { MomentControl } from '@planner/projections/momentControls';
import type { ControlPresentation } from '@planner/ui/editor/controlPresentation';
import { AnvilResultLauncher } from '../rewards/AnvilResultEditor';
import { HexActivationLauncher } from '../rewards/HexActivationEditor';
import { PomResolutionLauncher } from '../rewards/PomResolutionEditor';
import { PomTargetPicker } from '../rewards/PomTargetPicker';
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
import { KeepsakeEquipResultLauncher } from '../KeepsakePickers';
import { FeatureRollSlots } from './commerce/FeatureRollInteract';
import { RerollResultPicker } from './RoomRerolls';
import { TravelDealLine, TravelDealRestock } from './commerce/PurchaseRowControls';

/** The encounter choices one Timeline moment settles: its Fig Leaf skip and its outcome's. */
function EncounterEventControls({
  controls,
  interactions,
  presentation,
  room,
}: {
  readonly controls: WorkspaceEncounterEvents;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation: ControlPresentation;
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
          presentation={presentation}
        />
      )}
      {controls.choices.includes('anomalyCleared') ? (
        <AnomalyClearedControl phase={controls.phase} room={room} />
      ) : null}
    </>
  );
}

/** A rack use's equip result, which reopens the rack's keepsake screen on that result. */
function KeepsakeRackResult({
  interactions,
  presentation,
  selection,
}: {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation: ControlPresentation;
  readonly selection: NonNullable<WorkspaceRoomSummary['keepsakeSelection']>;
}) {
  const interaction = interactions.keepsakeSelections.get(
    workspaceInteractionKey(selection.address),
  );
  const equipResult =
    selection.equipResult === undefined
      ? undefined
      : interactions.keepsakeEquipResults.get(
          workspaceInteractionKey(selection.equipResult.address),
        );
  return interaction === undefined || equipResult === undefined ? null : (
    <KeepsakeEquipResultLauncher
      equipResult={equipResult}
      {...(selection.heldKeepsake === undefined ? {} : { held: selection.heldKeepsake })}
      id={`postboss-keepsake-${interaction.key}`}
      interaction={interaction}
      label="Choose Keepsake"
      presentation={presentation}
    />
  );
}

/** One choice a moment holds, drawn by the control that edits it, in its presentation. */
export function MomentControlView({
  control,
  interactions,
  presentation = 'row',
  room,
}: {
  readonly control: MomentControl;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation?: ControlPresentation;
  readonly room: WorkspaceRoomSummary;
}): ReactNode {
  switch (control.kind) {
    case 'rerollResult':
      return (
        <RerollResultPicker
          interactions={interactions}
          rerolls={control.rerolls}
          rowKey={control.rowKey}
        />
      );
    case 'featureRollSlots':
      return (
        <FeatureRollSlots
          feature={control.featureRoll.feature}
          interactions={interactions}
          label={control.label}
          slots={control.featureRoll.slots}
        />
      );
    case 'travelDeal':
      return presentation === 'row' ? (
        <TravelDealLine interactions={interactions} line={control.line} />
      ) : (
        <TravelDealRestock
          interactions={interactions}
          line={control.line}
          presentation={presentation}
        />
      );
    case 'traitOffer':
      return (
        <TraitOfferLauncher
          control={control.control}
          interactions={interactions}
          presentation={presentation}
        />
      );
    case 'levelResolution':
      return control.control.value.kind === 'random' ? (
        <RowFlowField field="target">
          <PomTargetPicker
            control={control.control}
            interactions={interactions}
            presentation={presentation}
          />
        </RowFlowField>
      ) : (
        <PomResolutionLauncher
          control={control.control}
          interactions={interactions}
          presentation={presentation}
        />
      );
    case 'anvilResult':
      return (
        <AnvilResultLauncher
          interaction={control.anvil}
          owner={control.owner}
          presentation={presentation}
        />
      );
    case 'hexActivation':
      return (
        <HexActivationLauncher
          interaction={control.hexActivation}
          owner={control.owner}
          presentation={presentation}
        />
      );
    case 'fountainRarity':
      return (
        <RowFlowField field="target">
          <FountainRarityEffectRow
            control={control.control}
            interactions={interactions}
            presentation={presentation}
          />
        </RowFlowField>
      );
    case 'encounter':
      return (
        <EncounterEventControls
          controls={control.events}
          interactions={interactions}
          presentation={presentation}
          room={room}
        />
      );
    case 'steadyGrowth':
      return (
        <SteadyGrowthEffectRow
          control={control.control}
          interactions={interactions}
          presentation={presentation}
        />
      );
    case 'transcendentEmbryo':
      return (
        <TranscendentEmbryoEffectRow
          control={control.control}
          interactions={interactions}
          presentation={presentation}
        />
      );
    case 'keepsakeEquipResult':
      return (
        <KeepsakeRackResult
          interactions={interactions}
          presentation={presentation}
          selection={control.selection}
        />
      );
    case 'judgment':
      return (
        <JudgmentArcanaControl
          interactions={interactions}
          judgment={control.judgment}
          presentation={presentation}
        />
      );
    case 'figurine':
      return (
        <FigurineArcanaControl
          figurine={control.figurine}
          interactions={interactions}
          presentation={presentation}
        />
      );
    case 'switchOutcome':
      return (
        <RowFlowField field="outcome">
          <ChallengeSwitchOutcomeControls
            interactions={interactions}
            outcome={control.outcome}
            presentation={presentation}
          />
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
  presentation = 'row',
  room,
}: {
  readonly controls: readonly MomentControl[];
  readonly interactions: WorkspaceInteractionCatalog;
  readonly presentation?: ControlPresentation;
  readonly room: WorkspaceRoomSummary;
}) {
  return controls.map((control) => (
    <MomentControlView
      control={control}
      interactions={interactions}
      key={control.key}
      presentation={presentation}
      room={room}
    />
  ));
}
