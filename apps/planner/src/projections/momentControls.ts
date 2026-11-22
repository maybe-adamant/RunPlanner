import {
  requireWorkspaceInteraction,
  workspaceInteractionKey,
  type WorkspaceAcquisitionConversionInteraction,
  type WorkspaceChallengeSwitchOutcome,
  type WorkspaceEncounterEvents,
  type WorkspaceFountainRarityControl,
  type WorkspaceHexActivationInteraction,
  type WorkspaceInteractionCatalog,
  type WorkspaceLevelResolutionControl,
  type WorkspaceRewardWheelDescriptor,
  type WorkspaceRoomActionRow,
  type WorkspaceRoomActions,
  type WorkspaceRoomRerolls,
  type WorkspaceRoomLifecycleBoundary,
  type WorkspaceRoomLifecycleTimelineEntry,
  type WorkspaceRoomSummary,
  type WorkspaceSteadyGrowthControl,
  type WorkspaceTraitOfferControl,
  type WorkspaceTranscendentEmbryoControl,
} from '@planner/projections/structured-workspace';

type Owner = WorkspaceAcquisitionConversionInteraction['owner'];
type ActionEntry = Extract<WorkspaceRoomLifecycleTimelineEntry, { readonly kind: 'action' }>;
type NemesisInteraction = NonNullable<ActionEntry['supplement']>;

/**
 * One choice a Timeline moment holds, as the Timeline line that hosts it edits it: the same
 * control wherever it is shown.
 */
export type MomentControl = { readonly key: string } &
  /** The reward a door, Fields cage or Ship wheel offer reroll drew, on its surface's list. */
  (
    | {
        readonly kind: 'rerollResult';
        readonly rerolls: WorkspaceRoomRerolls;
        readonly rowKey: string;
      }
    /** The slots a Well or Pool reroll restocked. */
    | {
        readonly kind: 'featureRollSlots';
        readonly featureRoll: NonNullable<WorkspaceRoomActionRow['featureRoll']>;
        readonly label: string;
      }
    /** The item a purchase's Travel Deal restocks, its own decision after the purchase. */
    | {
        readonly kind: 'travelDeal';
        readonly line: NonNullable<WorkspaceRoomActionRow['travelDealLine']>;
      }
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
    | { readonly kind: 'switchOutcome'; readonly outcome: WorkspaceChallengeSwitchOutcome }
    /** Nemesis's answer to her trade, or her contest's result. */
    | { readonly kind: 'nemesisAnswer'; readonly owner: NemesisInteraction['owner'] }
    | { readonly kind: 'wheelPick'; readonly wheel: WorkspaceRewardWheelDescriptor }
    | { readonly kind: 'encounter'; readonly events: WorkspaceEncounterEvents }
    | { readonly kind: 'steadyGrowth'; readonly control: WorkspaceSteadyGrowthControl }
    | { readonly kind: 'transcendentEmbryo'; readonly control: WorkspaceTranscendentEmbryoControl }
    /** The equip result of the keepsake a Postboss rack use takes. */
    | { readonly kind: 'keepsakeEquipResult'; readonly selection: KeepsakeRack }
    | {
        readonly kind: 'judgment';
        readonly judgment: NonNullable<WorkspaceRoomSummary['judgment']>;
      }
    | {
        readonly kind: 'figurine';
        readonly figurine: NonNullable<WorkspaceRoomSummary['figurine']>;
      }
  );

type KeepsakeRack = NonNullable<WorkspaceRoomSummary['keepsakeSelection']>;

/** What a room's moments read their controls from. */
export interface MomentControlRoom {
  readonly interactions: WorkspaceInteractionCatalog;
  readonly judgment?: WorkspaceRoomSummary['judgment'];
  readonly figurine?: WorkspaceRoomSummary['figurine'];
  readonly keepsakeSelection?: WorkspaceRoomSummary['keepsakeSelection'];
  /** The room's reroll lists: its doors' and cages', and its Ship wheels'. */
  readonly rerolls?: readonly WorkspaceRoomRerolls[];
}

/**
 * An action row's own results in reading order: a reroll's drawn reward or restocked slots,
 * its trait offers, Pom levels, Anvil results,
 * Path of Stars screens, the fountain's target, the outcome of a switch it presses, the
 * equip result of the keepsake a rack use takes, then the item its Travel Deal restocks.
 */
export function rowMomentControls(
  row: WorkspaceRoomActionRow,
  room: MomentControlRoom,
): readonly MomentControl[] {
  const { interactions, keepsakeSelection } = room;
  const payload = row.rewardPayload;
  const rerolls =
    row.reference.kind === 'reroll'
      ? room.rerolls?.find((list) => list.rows.some((press) => press.key === row.key))
      : undefined;
  const conversions = (payload?.control.conversions ?? []).map((control) =>
    requireWorkspaceInteraction(
      interactions.acquisitionConversions,
      workspaceInteractionKey(control.address),
    ),
  );
  return [
    ...(rerolls === undefined
      ? []
      : [
          {
            kind: 'rerollResult',
            key: `rerollResult:${row.key}`,
            rerolls,
            rowKey: row.key,
          } as const,
        ]),
    ...(row.featureRoll === undefined
      ? []
      : [
          {
            kind: 'featureRollSlots',
            key: `featureRollSlots:${row.key}`,
            featureRoll: row.featureRoll,
            label: row.label,
          } as const,
        ]),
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
    ...(row.challengeSwitchOutcome === undefined
      ? []
      : [
          {
            kind: 'switchOutcome',
            key: `switchOutcome:${row.challengeSwitchOutcome.interactionKey}`,
            outcome: row.challengeSwitchOutcome,
          } as const,
        ]),
    ...(row.reference.kind !== 'interactKeepsakeRack' ||
    keepsakeSelection?.equipResult === undefined
      ? []
      : [
          {
            kind: 'keepsakeEquipResult',
            key: `keepsakeEquipResult:${workspaceInteractionKey(keepsakeSelection.equipResult.address)}`,
            selection: keepsakeSelection,
          } as const,
        ]),
    ...(row.travelDealLine === undefined
      ? []
      : [{ kind: 'travelDeal', key: `travelDeal:${row.key}`, line: row.travelDealLine } as const]),
  ];
}

/** Nemesis's answer, where her row's sentence asks for it. */
export function nemesisAnswerControl(
  supplement: ActionEntry['supplement'],
): MomentControl | undefined {
  return supplement?.answer === true
    ? {
        kind: 'nemesisAnswer',
        key: `nemesisAnswer:${workspaceInteractionKey(supplement.owner)}`,
        owner: supplement.owner,
      }
    : undefined;
}

/**
 * What an action row's moment holds: the row's own results, Nemesis's answer, then the
 * encounter choices observed as it is taken.
 */
export function actionMomentControls(
  row: WorkspaceRoomActionRow,
  supplement: ActionEntry['supplement'],
  room: MomentControlRoom,
): readonly MomentControl[] {
  const answer = nemesisAnswerControl(supplement);
  return [
    ...rowMomentControls(row, room),
    ...(answer === undefined ? [] : [answer]),
    ...(supplement?.events === undefined ? [] : [encounterMomentControl(supplement.events)]),
  ];
}

/** A Ship wheel's pick among its offers. */
export function wheelPickControl(wheel: WorkspaceRewardWheelDescriptor): MomentControl {
  return { kind: 'wheelPick', key: `wheelPick:${wheel.key}`, wheel };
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
