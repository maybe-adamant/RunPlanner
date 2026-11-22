import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceAcquisitionConversionInteraction,
  type WorkspaceEncounterEvents,
  type WorkspaceFountainRarityControl,
  type WorkspaceHexActivationInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspaceLevelResolutionControl,
  type WorkspaceRoomActionRow,
  type WorkspaceRoomActions,
  type WorkspaceRoomLifecycleBoundary,
  type WorkspaceRoomLifecycleTimelineEntry,
  type WorkspaceRoomSummary,
  type WorkspaceSteadyGrowthControl,
  type WorkspaceTraitOfferControl,
  type WorkspaceTranscendentEmbryoControl,
} from '@planner/projections/structured-workspace';

type Owner = WorkspaceAcquisitionConversionInteraction['owner'];

/**
 * One choice a Timeline moment holds, as the Timeline line that hosts it edits it: the same
 * control wherever it is shown.
 */
export type MomentControl = { readonly key: string } & (
  | { readonly kind: 'traitOffer'; readonly control: WorkspaceTraitOfferControl }
  | { readonly kind: 'levelResolution'; readonly control: WorkspaceLevelResolutionControl }
  | {
      readonly kind: 'anvilResult';
      readonly anvil: NonNullable<WorkspaceAcquisitionConversionInteraction['anvil']>;
      readonly owner: Owner;
    }
  | {
      readonly kind: 'hexActivation';
      readonly hexActivation: WorkspaceHexActivationInteraction;
      readonly owner: Owner;
    }
  | { readonly kind: 'fountainRarity'; readonly control: WorkspaceFountainRarityControl }
  | { readonly kind: 'encounter'; readonly events: WorkspaceEncounterEvents }
  | { readonly kind: 'steadyGrowth'; readonly control: WorkspaceSteadyGrowthControl }
  | { readonly kind: 'transcendentEmbryo'; readonly control: WorkspaceTranscendentEmbryoControl }
  | { readonly kind: 'judgment'; readonly judgment: NonNullable<WorkspaceRoomSummary['judgment']> }
  | { readonly kind: 'figurine'; readonly figurine: NonNullable<WorkspaceRoomSummary['figurine']> }
);

/** What a room's moments read their controls from. */
export interface MomentControlRoom {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly judgment?: WorkspaceRoomSummary['judgment'];
  readonly figurine?: WorkspaceRoomSummary['figurine'];
}

/**
 * An action row's own results in reading order: its trait offers, Pom levels, Anvil results,
 * Path of Stars screens, then the fountain's target.
 */
export function rowMomentControls(
  row: WorkspaceRoomActionRow,
  interactions: WorkspaceInteractionCatalog,
): readonly MomentControl[] {
  const payload = row.rewardPayload;
  const conversions = (payload?.control.conversions ?? []).map((control) =>
    requireWorkspaceInteraction(
      interactions.acquisitionConversions,
      workspaceInteractionKey(control.address),
    ),
  );
  return [
    ...[
      ...(row.traitOffer === undefined ? [] : [row.traitOffer]),
      ...(payload?.inlineTraitOffers ?? []),
    ].map((control): MomentControl => ({
      kind: 'traitOffer',
      key: `traitOffer:${workspaceInteractionKey(control.address)}`,
      control,
    })),
    ...(payload?.inlineLevelResolutions ?? []).map((control): MomentControl => ({
      kind: 'levelResolution',
      key: `levelResolution:${workspaceInteractionKey(control.address)}`,
      control,
    })),
    ...conversions.flatMap(({ anvil, owner }): MomentControl[] =>
      anvil === undefined
        ? []
        : [{ kind: 'anvilResult', key: `anvil:${workspaceInteractionKey(owner)}`, anvil, owner }],
    ),
    ...conversions.flatMap(({ hexActivation, owner }): MomentControl[] =>
      hexActivation === undefined
        ? []
        : [
            {
              kind: 'hexActivation',
              key: `hex:${workspaceInteractionKey(owner)}`,
              hexActivation,
              owner,
            },
          ],
    ),
    ...(row.fountainRarity === undefined
      ? []
      : [{ kind: 'fountainRarity', key: 'fountainRarity', control: row.fountainRarity } as const]),
  ];
}

/** The encounter choices a Timeline line settles. */
export function encounterMomentControl(events: WorkspaceEncounterEvents): MomentControl {
  return {
    kind: 'encounter',
    key: `encounter:${workspaceInteractionKey(events.phase.address)}:${events.start === true ? 'start ' : ''}${events.choices.join(' ')}`,
    events,
  };
}

/** The timed growth a Timeline effect line settles, read from the room's own controls. */
export function effectMomentControl(
  entry: Extract<WorkspaceRoomLifecycleTimelineEntry, { readonly kind: 'automaticEffect' }>,
  actions: WorkspaceRoomActions | undefined,
): MomentControl | undefined {
  const key = workspaceInteractionKey(entry.address);
  const same = (candidate: { readonly address: typeof entry.address }) =>
    workspaceInteractionKey(candidate.address) === key;
  if (entry.effect === 'steadyGrowth') {
    const control = actions?.steadyGrowth?.find(same);
    return control === undefined ? undefined : { kind: 'steadyGrowth', key, control };
  }
  const control = actions?.transcendentEmbryo?.find(same);
  return control === undefined ? undefined : { kind: 'transcendentEmbryo', key, control };
}

/** A Boss defeat's draws: each follows the one defeat its phase owns, not every defeat in the room. */
export function boundaryMomentControls(
  boundary: WorkspaceRoomLifecycleBoundary,
  room: Omit<MomentControlRoom, 'interactions'>,
): readonly MomentControl[] {
  if (boundary.kind !== 'bossDefeated') return [];
  const { judgment, figurine } = room;
  const controls: MomentControl[] = [];
  if (judgment !== undefined && judgment.address.phaseKey === boundary.phaseKey)
    controls.push({ kind: 'judgment', key: 'judgment', judgment });
  if (figurine !== undefined && figurine.address.phaseKey === boundary.phaseKey)
    controls.push({ kind: 'figurine', key: 'figurine', figurine });
  return controls;
}
