import type {
  WorkspaceInteractionCatalog,
  WorkspaceRewardControl,
  WorkspaceRoomLive,
  WorkspaceRoomActionRow,
} from '@planner/projections/structured-workspace';
import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
} from '@planner/projections/structured-workspace';
import { useFindingMark, useFindingTarget } from '@planner/ui/feedback/useFindingTarget';
import { hintProps } from '@planner/ui/controls/hint';
import { IconToggle } from '@planner/ui/controls/IconToggle';
import { traitIcon } from '@planner/ui/artwork/traitArtwork';
import { useCommandIntent } from '@planner/ui/controls/useCommandIntent';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { offerIcon } from '@planner/ui/artwork/rewardIcon';
import { PomResolutionLauncher } from '../rewards/PomResolutionEditor';
import { AnvilResultLauncher } from '../rewards/AnvilResultEditor';
import { HexActivationLauncher } from '../rewards/HexActivationEditor';
import { RewardControlEditor } from '../rewards/RewardControlEditor';
import { TraitOfferLauncher } from '../rewards/TraitOfferEditor';
import { ChallengeSwitchOutcomeControls } from './ChallengeSwitchOutcomeControls';
import { FountainRarityEffectRow } from './FountainRarityEffectRow';
import { RowChoice } from './RowChoice';
import { VerbMenu } from './LiveActions';

/**
 * Sea Star's copy kept as a toggle where the verb menu cannot hold it: on a pickup whose
 * outcome (a Pom's level, a boon's offer) the verb settles, and on a copy the engine marks as no
 * longer possible, whose toggle takes it back. A plain pickup's copy is a verb menu pick.
 */
function SeaStarToggle({
  conversion,
  interactions,
  outcome,
  roleNamed,
}: {
  readonly conversion: NonNullable<WorkspaceRewardControl['conversions']>[number];
  readonly interactions: WorkspaceInteractionCatalog;
  /** The role's pickup settles an outcome of its own. */
  readonly outcome: boolean;
  /** The row has more than one role, so the toggle names its own. */
  readonly roleNamed: boolean;
}) {
  const executeIntent = useCommandIntent();
  const findingMark = useFindingMark();
  const interaction = requireWorkspaceInteraction(
    interactions.acquisitionConversions,
    workspaceInteractionKey(conversion.address),
  );
  const mark = findingMark(conversion.address, 'seaStar');
  const stale = interaction.seaStarProcced && mark['data-has-findings'] === true;
  const shown = interaction.visible && (interaction.seaStarSupported || interaction.seaStarProcced);
  if (!stale && !(outcome && shown)) return null;
  return (
    <IconToggle
      icon={traitIcon('DoubleRewardBoon')}
      name={roleNamed ? `Double Up · ${conversion.acquisitionRoleLabel}` : 'Double Up'}
      onToggle={(next) => executeIntent(interaction.seaStarIntentFor(next))}
      pressed={interaction.seaStarProcced}
      target={mark}
    />
  );
}

type Conversion = NonNullable<WorkspaceRewardControl['conversions']>[number];

const conversionWords = { timePiece: 'Goldify', artificer: 'Transform' } as const;

/** The role the row's verb shows: one already goldified or transformed, else the first. */
function shownConversion(conversions: readonly Conversion[]): Conversion | undefined {
  return conversions.find((candidate) => candidate.value.kind !== 'normal') ?? conversions[0];
}

/**
 * The row's verb. It opens the shared verb menu at the row's own position, its current way
 * checked; a pick replaces the row's verb in place, settled.
 */
export function RoomActionVerb({
  announce,
  biomeKey,
  interactions,
  live,
  row,
  verb,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  /** The room's live product, absent where the walk does not reach it. */
  readonly live?: WorkspaceRoomLive;
  readonly row: WorkspaceRoomActionRow;
  readonly verb: string;
}) {
  const findingMark = useFindingMark();
  const conversions = row.rewardPayload?.control.conversions ?? [];
  const shown = shownConversion(conversions);
  if (live === undefined || row.rank === null) return <strong>{verb}</strong>;
  const current = shown?.value.kind ?? 'normal';
  const name = row.labelParts?.name ?? row.label;
  const procced =
    shown !== undefined &&
    requireWorkspaceInteraction(
      interactions.acquisitionConversions,
      workspaceInteractionKey(shown.address),
    ).seaStarProcced;
  const shownLabel =
    current === 'normal' ? (procced ? `${verb} + Sea Star` : verb) : conversionWords[current];
  const mark = shown === undefined ? undefined : findingMark(shown.address, 'pickupOutcome');
  return (
    <VerbMenu
      announce={announce}
      applied={(label) => `${name}: ${label}.`}
      biomeKey={biomeKey}
      current={shownLabel}
      interactions={interactions}
      label={name}
      menu={live.menuAt({ kind: 'row', rowKey: row.key })}
    >
      <button
        {...(mark?.['data-has-findings'] === true ? mark : {})}
        {...hintProps(undefined, mark?.['aria-description'])}
        aria-label={`How to take ${name}: ${shownLabel}`}
        className="contextual-picker-trigger room-action-verb"
        type="button"
      >
        {shownLabel}
      </button>
    </VerbMenu>
  );
}

/** The row's own source picker, standing in its label where the Mystery Boon's name would be. */
export function RoomActionInlineReward({
  row,
  interactions,
}: {
  readonly row: WorkspaceRoomActionRow;
  readonly interactions: WorkspaceInteractionCatalog;
}) {
  if (row.rewardPayload === undefined) return null;
  return (
    <div className="room-action-inline-reward">
      <RewardControlEditor
        control={row.rewardPayload.control}
        idPrefix={`room-action-inline-${row.rewardPayload.control.marker.focusKey}`}
        interactions={interactions}
        offerSummaryMode="source"
        triggerSize="icon"
        {...(row.rewardPayload.control.offerEditStartStep === undefined
          ? {}
          : { offerStartStep: row.rewardPayload.control.offerEditStartStep })}
      />
    </div>
  );
}

/**
 * The Artificer's result after the transformed pickup: an arrow, then its chip, which opens the
 * row's verb menu where the result is changed.
 */
export function RoomActionArtificerOutput({
  announce,
  biomeKey,
  interactions,
  live,
  row,
}: {
  readonly announce: (message: string) => void;
  readonly biomeKey: string;
  readonly interactions: WorkspaceInteractionCatalog;
  readonly live?: WorkspaceRoomLive;
  readonly row: WorkspaceRoomActionRow;
}) {
  const findingTarget = useFindingTarget();
  const output = row.artificerOutput;
  if (output === undefined) return null;
  const offer = output.control.offer;
  const name = `Artificer ${output.label.toLowerCase()}`;
  const face =
    offer === null ? (
      <span aria-hidden="true">?</span>
    ) : (
      <ArtworkIcon className="artwork-label-icon" source={offerIcon(offer)} />
    );
  const chip = (
    <button
      {...findingTarget(output.control.marker.address)}
      aria-label={name}
      className="timeline-chip room-action-artificer-output"
      type="button"
    >
      {face}
    </button>
  );
  return (
    <>
      <span aria-hidden="true" className="row-reward-arrow">
        →
      </span>
      {live === undefined || row.rank === null ? (
        chip
      ) : (
        <VerbMenu
          announce={announce}
          applied={(label) => `${row.labelParts?.name ?? row.label}: ${label}.`}
          biomeKey={biomeKey}
          interactions={interactions}
          label={row.labelParts?.name ?? row.label}
          menu={live.menuAt({ kind: 'row', rowKey: row.key })}
        >
          {chip}
        </VerbMenu>
      )}
    </>
  );
}

/** The row's decisions in slot order: trait, Pom, Anvil and Path of Stars chips, then the pickup outcome and what follows it. */
export function RoomActionInlineEditors({
  row,
  interactions,
}: {
  readonly row: WorkspaceRoomActionRow;
  readonly interactions: WorkspaceInteractionCatalog;
}) {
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
  return (
    <>
      <RowChoice choice="traitOffer" rowKey={row.key}>
        {traitControls.map((control) => (
          <TraitOfferLauncher
            control={control}
            interactions={interactions}
            key={workspaceInteractionKey(control.address)}
          />
        ))}
      </RowChoice>
      <RowChoice choice="levelResolution" rowKey={row.key}>
        {levels.map((control) => (
          <PomResolutionLauncher
            control={control}
            interactions={interactions}
            key={workspaceInteractionKey(control.address)}
          />
        ))}
      </RowChoice>
      <RowChoice choice="anvilResult" rowKey={row.key}>
        {anvilInteractions.map(({ anvil, owner }) => (
          <AnvilResultLauncher
            interaction={anvil}
            key={workspaceInteractionKey(owner)}
            owner={owner}
          />
        ))}
      </RowChoice>
      <RowChoice choice="hexActivation" rowKey={row.key}>
        {hexActivations.map(({ hexActivation, owner }) => (
          <HexActivationLauncher
            interaction={hexActivation}
            key={workspaceInteractionKey(owner)}
            owner={owner}
          />
        ))}
      </RowChoice>
      {payload === undefined ? null : (
        <RowChoice choice="seaStar" rowKey={row.key}>
          {conversions.map((conversion) => (
            <SeaStarToggle
              conversion={conversion}
              interactions={interactions}
              key={workspaceInteractionKey(conversion.address)}
              outcome={[...levels, ...traitControls].some(
                (control) => control.address.acquisitionRole === conversion.address.acquisitionRole,
              )}
              roleNamed={conversions.length > 1}
            />
          ))}
        </RowChoice>
      )}
      {row.fountainRarity === undefined ? null : (
        <RowChoice choice="fountainRarity" rowKey={row.key}>
          <FountainRarityEffectRow control={row.fountainRarity} interactions={interactions} />
        </RowChoice>
      )}
      {row.challengeSwitchOutcome === undefined ? null : (
        <RowChoice choice="challengeSwitchOutcome" rowKey={row.key}>
          <ChallengeSwitchOutcomeControls
            interactions={interactions}
            outcome={row.challengeSwitchOutcome}
          />
        </RowChoice>
      )}
    </>
  );
}
