import { actionVerbWord } from '@planner/projections/actionVerbCopy';
import { echoSourceTraitLabel } from '@planner/projections/echoSourceTrait';
import {
  hermesShrineInitialSlotKey,
  pairMemberRoles,
  trialPick,
  type AcquisitionEntrySourceFamily,
} from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  purgingPoolRerollPins,
  stygianWellGenerationItemKey,
  stygianWellGenerationSlot,
} from '@run-planner/engine/authored-project';
import type { ResolvedRewardOffer } from '@run-planner/engine/reward-kernel';
import { roomActionVerb, type ActionPhrase } from '@run-planner/engine/simulation';
import { summarizeRewardOffer } from '@planner/projections/rewards/rewardOfferSummary';
import { featureRollCatalog, featureRollNumber } from './feature-roll-assembly';
import { workspaceAcquisitionRoleLabel } from './occurrence-reward-assembly';
import type { WorkspaceEncounterPhase, WorkspaceRoomLocal } from '../contracts/locals';
import type { WorkspaceRewardControl } from '../contracts/rewards';
import type { WorkspaceDevotionRole, WorkspaceFieldsPlace } from '../contracts/timeline';

/**
 * A room's door or cage press as its row names it: its target as the room's
 * doors do, and the reward it drew; neither while its target holds no result.
 */
export type WorkspaceDoorRerollTargetLabel = (
  press: import('@run-planner/engine/authored-project').RerollRoomAction,
) =>
  | {
      readonly subject?: string;
      /** Absent while the press's result is unset. */
      readonly reward?: import('@run-planner/engine/reward-kernel').ResolvedRewardOffer;
    }
  | undefined;

function timelineRewardName(catalog: Catalog, rewardType: string): string {
  switch (rewardType) {
    case 'StackUpgrade':
      return 'Pom';
    case 'StackUpgradeBig':
      return 'Double Pom';
    case 'StackUpgradeTriple':
      return 'Triple Pom';
    default:
      return catalog.rewards.rewardTypes.byKey[rewardType]?.label ?? rewardType;
  }
}

function timelineRewardLabel(
  catalog: Catalog,
  offer: ResolvedRewardOffer,
  control?: WorkspaceRewardControl,
): string {
  // Mystery's source is edited alongside the action, not repeated in its heading.
  if (offer.rewardType === 'BlindBoxLoot') {
    return timelineRewardName(catalog, offer.rewardType);
  }
  if (offer.rewardType === 'Boon' || offer.rewardType === 'RandomLoot') {
    const name =
      control?.shopOption?.options.find(
        (option) => option.key === control.shopOption?.selectedOptionKey,
      )?.label ?? timelineRewardName(catalog, offer.rewardType);
    if (offer.payload?.kind !== 'BoonSource') return name;
    // "Boosted Hera"; a plain boon is named by its god alone.
    const quality = name.replace(/\s*Boon$/i, '');
    const god = timelineRewardName(catalog, offer.payload.source);
    return quality === '' ? god : `${quality} ${god}`;
  }
  return offer.payload === undefined
    ? timelineRewardName(catalog, offer.rewardType)
    : summarizeRewardOffer(catalog, offer);
}

/** Whether a boon offer is a quality variant (Boosted), shown as a marker on its icon. */
function boonQualityMarked(offer: ResolvedRewardOffer, control?: WorkspaceRewardControl): boolean {
  if (offer.payload?.kind !== 'BoonSource') return false;
  const name = control?.shopOption?.options.find(
    (option) => option.key === control.shopOption?.selectedOptionKey,
  )?.label;
  return name !== undefined && name.replace(/\s*Boon$/i, '') !== '';
}

function wellPurchaseLabel(
  catalog: Catalog,
  occurrence: Pick<import('@run-planner/engine/authored-project').RoomOccurrence, 'stygianWell'> &
    Partial<Pick<import('@run-planner/engine/authored-project').RoomOccurrence, 'roomActions'>>,
  generationKey: import('@run-planner/engine/authored-project').StygianWellGenerationKey,
): {
  readonly name: string;
  readonly suffix?: string;
  readonly slot?: number;
  readonly roll?: number;
  readonly rewardType?: string;
  readonly itemKey?: string;
} {
  const stocked = stygianWellGenerationSlot(
    { roomActions: occurrence.roomActions ?? { order: [] } },
    generationKey,
  );
  const slotKey = stocked?.slotKey;
  const rollNumber = stocked?.rollNumber === 1 ? undefined : stocked?.rollNumber;
  const profile = catalog.rewards.shops.byKey.RoomShop;
  const slotIndex = profile?.slots.values.findIndex((slot) => slot.key === slotKey) ?? -1;
  const subject = slotKey === undefined ? 'Travel Deal Offer' : 'Well Offer';
  const itemKey = stygianWellGenerationItemKey(
    {
      stygianWell: occurrence.stygianWell,
      roomActions: occurrence.roomActions ?? { order: [] },
    },
    generationKey,
  );
  const itemOption =
    itemKey === null || itemKey === undefined
      ? undefined
      : profile?.groups.values
          .flatMap((group) => group.options.values)
          .find((option) => option.key === itemKey);
  const itemLabel = itemOption?.label;
  // The bought item names the row by its reward's icon.
  const reward =
    itemOption === undefined ? {} : { rewardType: itemOption.rewardType, itemKey: itemOption.key };
  const slot = slotIndex < 0 ? {} : { slot: slotIndex + 1 };
  if (rollNumber !== undefined)
    return { name: itemLabel ?? subject, roll: rollNumber, ...slot, ...reward };
  return slotKey === undefined
    ? {
        name: itemLabel ?? subject,
        ...(itemLabel === undefined ? {} : { suffix: subject }),
        ...reward,
      }
    : { name: itemLabel ?? subject, ...slot, ...reward };
}

/** A row label in parts: the verb a Mystery source picker follows, the name it replaces, and the slot badge. */
export interface OccurrenceActionLabelParts {
  readonly label: string;
  readonly verb?: string;
  readonly name?: string;
  /** What the name stands apart from, shown as a tag. */
  readonly suffix?: string;
  /** The Fields slot the reward sits in, marked on its chip ("C1") and named in full on hover. */
  readonly place?: WorkspaceFieldsPlace;
  /** What produced the pickup, told on hover and focus rather than in the label. */
  readonly origin?: string;
  /** The reward the name stands for, which the row can show as an icon. */
  readonly reward?: {
    readonly offer: ResolvedRewardOffer;
    readonly boosted: boolean;
    /** A shop item's own key, whose artwork can differ from its reward type's. */
    readonly itemKey?: string;
    /** A Trial god's side, marked on its icon. */
    readonly devotionRole?: WorkspaceDevotionRole;
  };
  /** The NPC a Talk row names, by NPC key; the row can show the NPC's portrait for the name. */
  readonly npcKey?: string;
  /** The name is not known: the row shows the unknown `?` face for it. */
  readonly unknown?: true;
  /** The trait the name stands for, such as a Pool sale's, which the row can show as a chip. */
  readonly traitKey?: string;
  /** The name is the room object used, which the row can show as its icon chip. */
  readonly object?: true;
  /** The inventory slot the action buys from, shown as a badge rather than in the label. */
  readonly slot?: number;
  /** The Well or Pool roll the action belongs to, shown as the reroll die's badge. */
  readonly roll?: number;
  /** A Travel Deal refill purchase, marked on its icon; `shownLabel` omits the offer name. */
  readonly travelDeal?: true;
  readonly shownLabel?: string;
}

const TRAVEL_DEAL_OFFER = 'Travel Deal Offer';

function labelParts(
  verb: string | undefined,
  name: string,
  suffix?: string,
  slot?: number,
  origin?: string,
): OccurrenceActionLabelParts {
  const head = `${verb === undefined ? '' : `${verb} `}${name}`;
  // A Travel Deal purchase shows the Travel Deal mark instead of naming its offer.
  const travelDeal = suffix === TRAVEL_DEAL_OFFER;
  return Object.freeze({
    label: `${head}${suffix === undefined ? '' : ` · ${suffix}`}`,
    ...(verb === undefined ? {} : { verb }),
    name,
    ...(suffix === undefined || travelDeal ? {} : { suffix }),
    ...(slot === undefined ? {} : { slot }),
    ...(origin === undefined ? {} : { origin }),
    ...(travelDeal ? { travelDeal: true as const, shownLabel: head } : {}),
  });
}

function withRoll(
  parts: OccurrenceActionLabelParts,
  roll: number | undefined,
): OccurrenceActionLabelParts {
  return roll === undefined ? parts : Object.freeze({ ...parts, roll });
}

function talkTo(catalog: Catalog, verb: string, npcKey: string): OccurrenceActionLabelParts {
  return Object.freeze({
    ...labelParts(verb, catalog.npcs.byKey[npcKey]?.label ?? npcKey),
    npcKey,
  });
}

function withReward(
  parts: OccurrenceActionLabelParts,
  offer: ResolvedRewardOffer,
  boosted: boolean,
  itemKey?: string,
): OccurrenceActionLabelParts {
  return Object.freeze({
    ...parts,
    reward: Object.freeze({ offer, boosted, ...(itemKey === undefined ? {} : { itemKey }) }),
  });
}

/** Presentation labels for engine-authored action references. */
export function occurrenceActionLabel(
  catalog: Catalog,
  reference: import('@run-planner/engine/authored-project').RoomActionReference,
  roomLocal: WorkspaceRoomLocal,
  encounterPhases: readonly WorkspaceEncounterPhase[],
  rewardControl: WorkspaceRewardControl | undefined,
  occurrence: Pick<
    import('@run-planner/engine/authored-project').RoomOccurrence,
    'hermesShrine' | 'stygianWell' | 'acquisitionSites' | 'infernalContractPedestal'
  > &
    Partial<
      Pick<
        import('@run-planner/engine/authored-project').RoomOccurrence,
        'roomActions' | 'challengeSwitch' | 'purgingPool'
      >
    >,
  purgingPoolTraitKeyBySlot?: Readonly<Record<'left' | 'middle' | 'right', string | null>>,
  /** What created a generated pickup, as the engine publishes it. */
  sourceFamily?: AcquisitionEntrySourceFamily,
  rerollTargetLabel?: WorkspaceDoorRerollTargetLabel,
  /** The engine's verb and subject for the row; absent for a reference no roster holds yet. */
  phrase?: ActionPhrase,
): string {
  return occurrenceActionLabelParts(
    catalog,
    reference,
    roomLocal,
    encounterPhases,
    rewardControl,
    occurrence,
    purgingPoolTraitKeyBySlot,
    sourceFamily,
    rerollTargetLabel,
    phrase,
  ).label;
}

/** The label of an engine-authored action reference with its verb, name and slot. */
export function occurrenceActionLabelParts(
  catalog: Catalog,
  reference: import('@run-planner/engine/authored-project').RoomActionReference,
  roomLocal: WorkspaceRoomLocal,
  encounterPhases: readonly WorkspaceEncounterPhase[],
  rewardControl: WorkspaceRewardControl | undefined,
  occurrence: Pick<
    import('@run-planner/engine/authored-project').RoomOccurrence,
    'hermesShrine' | 'stygianWell' | 'acquisitionSites' | 'infernalContractPedestal'
  > &
    Partial<
      Pick<
        import('@run-planner/engine/authored-project').RoomOccurrence,
        'roomActions' | 'challengeSwitch' | 'purgingPool'
      >
    >,
  purgingPoolTraitKeyBySlot?: Readonly<Record<'left' | 'middle' | 'right', string | null>>,
  /** What created a generated pickup, as the engine publishes it. */
  sourceFamily?: AcquisitionEntrySourceFamily,
  rerollTargetLabel?: WorkspaceDoorRerollTargetLabel,
  /**
   * The engine's verb and subject for the row; absent for a reference no roster
   * holds yet, which says the verb its kind performs.
   */
  phrase?: ActionPhrase,
): OccurrenceActionLabelParts {
  const verb = actionVerbWord(phrase?.verb ?? roomActionVerb(reference));
  const plain = (label: string): OccurrenceActionLabelParts => Object.freeze({ label, verb });
  const said = phrase?.subject;
  const npc = said?.kind === 'npc' ? said.npcKey : undefined;
  const objectName = (key: import('@run-planner/engine/catalog-schema').RoomObjectKey) => {
    const object = catalog.roomObjects.byKey[key];
    return object?.shortLabel ?? object?.label ?? key;
  };
  const actionLabel = (
    subject: string | undefined,
    includeOfferSummary = true,
    control = rewardControl,
    fallbackSummary?: string,
    slot?: number,
    /** Told instead of the subject once the reward itself names the row. */
    origin?: string,
  ): OccurrenceActionLabelParts => {
    // A forfeited reward is collected as its realized consolation, not as the authored offer;
    // a rerolled one as the reward its rerolls left.
    const collected = control?.rerolledOffer ?? control?.offer;
    const summary =
      !includeOfferSummary || collected === null || collected === undefined
        ? fallbackSummary
        : control?.realizedAcquisition === undefined
          ? timelineRewardLabel(catalog, collected, control)
          : timelineRewardName(catalog, control.realizedAcquisition.rewardType);
    const parts =
      subject === undefined
        ? labelParts(verb, summary ?? 'Reward', undefined, slot)
        : summary === undefined || summary === subject
          ? labelParts(verb, subject, undefined, slot)
          : origin === undefined
            ? labelParts(verb, summary, subject, slot)
            : labelParts(verb, summary, undefined, slot, origin);
    const shown =
      !includeOfferSummary || collected === null || collected === undefined
        ? undefined
        : control?.realizedAcquisition === undefined
          ? collected
          : Object.freeze({ rewardType: control.realizedAcquisition.rewardType });
    return shown === undefined || summary === undefined || parts.name !== summary
      ? parts
      : withReward(parts, shown, boonQualityMarked(shown, control));
  };
  const phase =
    'phaseKey' in reference
      ? encounterPhases.find((candidate) => candidate.address.phaseKey === reference.phaseKey)
      : undefined;
  switch (reference.kind) {
    case 'collectRequiredReward': {
      if (said?.kind !== 'requiredDrop') return plain(`${verb} Boss Reward`);
      const name = catalog.requiredRewardDrops.byKey[said.dropKey]?.label ?? said.dropKey;
      return Object.freeze({
        ...labelParts(verb, name),
        reward: Object.freeze({
          offer: Object.freeze({ rewardType: said.dropKey }),
          boosted: false,
        }),
      });
    }
    case 'completeFieldsCage': {
      // Unlocking a cage's locked reward starts its encounter; the row names that reward.
      const cage =
        roomLocal.kind === 'fields'
          ? roomLocal.cages.find((candidate) => candidate.phaseKey === reference.phaseKey)
          : undefined;
      if (cage === undefined) return plain(`${verb} ${phase?.label ?? reference.phaseKey}`);
      const parts = actionLabel(cage.label, true, cage.control);
      if (parts.suffix !== cage.label) return parts;
      return Object.freeze({
        label: parts.label,
        ...(parts.verb === undefined ? {} : { verb: parts.verb }),
        ...(parts.name === undefined ? {} : { name: parts.name }),
        ...(parts.reward === undefined ? {} : { reward: parts.reward }),
        place: Object.freeze({ badge: cage.badge, label: cage.label, kind: 'cage' as const }),
      });
    }
    case 'interactIncomingReward': {
      const role = reference.acquisitionRole;
      const offer = rewardControl?.offer;
      if (offer?.payload?.kind === 'DevotionPair') {
        // A Trial's row names the god it takes; the engine's pick marks its side.
        const pick = trialPick(catalog, offer, occurrence.roomActions?.order ?? []);
        const member = pairMemberRoles(catalog, offer).includes(role);
        const source = said?.kind === 'reward' ? said.source : undefined;
        if (source !== undefined && (member || pick !== undefined)) {
          const devotionRole =
            pick?.chosen.acquisitionRole === role
              ? ('chosen' as const)
              : pick?.spurned.acquisitionRole === role
                ? ('spurned' as const)
                : undefined;
          return Object.freeze({
            ...labelParts(verb, timelineRewardName(catalog, source)),
            reward: Object.freeze({
              offer: Object.freeze({ rewardType: source }),
              boosted: false,
              ...(devotionRole === undefined ? {} : { devotionRole }),
            }),
          });
        }
      }
      return actionLabel(
        rewardControl?.offer == null ? workspaceAcquisitionRoleLabel(role) : undefined,
      );
    }
    case 'interactLocalReward': {
      const local =
        roomLocal.kind !== 'fields'
          ? undefined
          : [...roomLocal.cages, ...roomLocal.optionalRewards].find(
              (candidate) =>
                candidate.control.owner.address.kind === 'localReward' &&
                candidate.control.owner.address.groupKey === reference.groupKey &&
                candidate.control.owner.address.slotKey === reference.slotKey,
            );
      const parts = actionLabel(local?.label ?? reference.slotKey);
      // A reward names the row; its cage or optional slot marks the reward's chip.
      if (local === undefined || parts.suffix !== local.label) return parts;
      return Object.freeze({
        label: parts.label,
        ...(parts.verb === undefined ? {} : { verb: parts.verb }),
        ...(parts.name === undefined ? {} : { name: parts.name }),
        ...(parts.reward === undefined ? {} : { reward: parts.reward }),
        place: Object.freeze({
          badge: local.badge,
          label: local.label,
          kind:
            roomLocal.kind === 'fields' && roomLocal.cages.some((cage) => cage === local)
              ? ('cage' as const)
              : ('optional' as const),
        }),
      });
    }
    case 'chooseRewardWheel': {
      const wheel =
        roomLocal.kind === 'ship'
          ? roomLocal.wheels.find((candidate) => candidate.key === reference.wheelKey)
          : undefined;
      return plain(
        `${verb} ${wheel?.label.replace(/ reward$/, ' wheel') ?? `${reference.wheelKey} wheel`}`,
      );
    }
    case 'interactWheelReward': {
      const wheel =
        roomLocal.kind === 'ship'
          ? roomLocal.wheels.find((candidate) => candidate.key === reference.wheelKey)
          : undefined;
      return actionLabel(wheel?.label ?? `${reference.wheelKey} reward`);
    }
    case 'interactShopOffer': {
      const slotIndex =
        roomLocal.kind === 'shop'
          ? roomLocal.offers.findIndex((candidate) => candidate.key === reference.offerKey)
          : -1;
      const offer = roomLocal.kind === 'shop' ? roomLocal.offers[slotIndex] : undefined;
      return actionLabel(
        undefined,
        true,
        offer?.rewardControl,
        'Shop Offer',
        slotIndex < 0 ? undefined : slotIndex + 1,
      );
    }
    case 'interactInfernalContractPedestal': {
      // The item names the action; its Mystery source is edited on the row.
      const item = occurrence.infernalContractPedestal?.reward?.offer;
      // The row's icon names the Pedestal; the item is its reward.
      const parts = actionLabel(
        undefined,
        false,
        rewardControl,
        item === undefined ? 'Pedestal item' : timelineRewardLabel(catalog, item),
      );
      return item === undefined ? parts : withReward(parts, item, false);
    }
    case 'purchaseStygianWellOffer': {
      const well = wellPurchaseLabel(catalog, occurrence, reference.generationKey);
      const parts = withRoll(labelParts(verb, well.name, well.suffix, well.slot), well.roll);
      return well.rewardType === undefined
        ? parts
        : withReward(parts, Object.freeze({ rewardType: well.rewardType }), false, well.itemKey);
    }
    case 'purchaseHermesShrineOffer':
    case 'rushHermesShrineOffer': {
      const slotKey = hermesShrineInitialSlotKey(reference.generationKey);
      const slot =
        slotKey === undefined
          ? undefined
          : slotKey === 'first'
            ? 1
            : slotKey === 'secondLeft'
              ? 2
              : 3;
      const offer =
        slotKey === undefined
          ? occurrence.hermesShrine?.travelDealRefill?.offer
          : occurrence.hermesShrine?.offerBySlot[slotKey];
      const item =
        offer === null || offer === undefined
          ? undefined
          : timelineRewardName(catalog, offer.rewardType);
      const shrineParts =
        slot === undefined
          ? labelParts(
              verb,
              item ?? 'Travel Deal Offer',
              item === undefined ? undefined : 'Travel Deal Offer',
            )
          : labelParts(verb, item ?? 'Shrine Offer', undefined, slot);
      return offer === null || offer === undefined
        ? shrineParts
        : withReward(shrineParts, offer, false);
    }
    case 'rerollStygianWell':
    case 'rerollPurgingPool': {
      const feature = reference.kind === 'rerollStygianWell' ? 'stygianWell' : 'purgingPool';
      const rollNumber = featureRollNumber(
        occurrence.roomActions?.order ?? [],
        feature,
        reference.rerollId,
      );
      const object =
        said?.kind === 'object' && said.object !== 'challengeSwitch' ? said.object : feature;
      return withRoll(plain(`${verb} ${objectName(object)}`), rollNumber);
    }
    case 'sellPurgingPoolTrait': {
      // A rerolled list's trait is the one pinned on its reroll.
      const traitKey =
        said?.kind === 'trait'
          ? said.traitKey
          : reference.rollKey === undefined
            ? purgingPoolTraitKeyBySlot?.[reference.slotKey]
            : purgingPoolRerollPins(occurrence.purgingPool, reference.rollKey)[reference.slotKey];
      const traitLabel =
        traitKey === null || traitKey === undefined
          ? undefined
          : (catalog.traits.byKey[traitKey]?.label ?? traitKey);
      // The sold trait names the row as its chip; an unknown one reads plainly.
      const sold = (fallback: string): OccurrenceActionLabelParts =>
        traitKey === null || traitKey === undefined || traitLabel === undefined
          ? plain(`${verb} ${fallback}`)
          : Object.freeze({ ...labelParts(verb, traitLabel), traitKey });
      if (reference.rollKey === undefined) return sold(`${reference.slotKey} Pool trait`);
      const rollNumber = featureRollNumber(
        occurrence.roomActions?.order ?? [],
        'purgingPool',
        reference.rollKey,
      );
      return withRoll(
        sold(featureRollCatalog(catalog, 'purgingPool').slotLabel(reference.slotKey)),
        rollNumber,
      );
    }
    case 'interactEncounter':
      // Until its encounter is known the row names the phase's.
      return npc === undefined
        ? plain(`${verb} ${phase?.selectedEncounter.label ?? `${reference.phaseKey} encounter`}`)
        : talkTo(catalog, verb, npc);
    case 'interactGorgon':
    case 'interactEris':
      return npc === undefined ? plain(verb) : talkTo(catalog, verb, npc);
    case 'interactAcquisitionEntry': {
      const supplemental =
        roomLocal.kind === 'shop'
          ? roomLocal.supplementalOffers.find((candidate) => candidate.key === reference.entryKey)
          : undefined;
      if (sourceFamily?.kind === 'shopTravelDealRefill') {
        return actionLabel(
          'Travel Deal Offer',
          true,
          supplemental?.kind === 'travelDealRefill' ? supplemental.rewardControl : rewardControl,
        );
      }
      const explicitRewardType =
        rewardControl?.offer?.rewardType ??
        (rewardControl?.kind === 'explicitReward' && rewardControl.rewardTypes.length === 1
          ? rewardControl.rewardTypes[0]
          : undefined);
      const authoredOffer =
        occurrence.acquisitionSites?.[reference.siteKey]?.pickupEntries?.[reference.entryKey]
          ?.offer;
      const explicitRewardLabel =
        authoredOffer !== undefined
          ? timelineRewardLabel(catalog, authoredOffer)
          : explicitRewardType === undefined
            ? undefined
            : timelineRewardName(catalog, explicitRewardType);
      const source = sourceFamilyPresentation(catalog, sourceFamily);
      const entryLabel =
        source !== undefined
          ? explicitRewardLabel === undefined
            ? source.unresolvedName
            : source.name
          : rewardControl?.offer != null
            ? undefined
            : // A persisted entry key is never shown; an unnamed pickup reads plainly.
              (explicitRewardLabel ?? 'Pickup');
      const parts = actionLabel(
        entryLabel,
        true,
        rewardControl,
        explicitRewardLabel,
        undefined,
        source?.origin,
      );
      // A reward the source fixes or the entry names is pictured before it is chosen.
      const named =
        authoredOffer ??
        (explicitRewardType === undefined
          ? undefined
          : Object.freeze({ rewardType: explicitRewardType }));
      return parts.reward !== undefined ||
        named === undefined ||
        explicitRewardLabel === undefined ||
        parts.name !== explicitRewardLabel
        ? parts
        : withReward(parts, named, false);
    }
    case 'useFountain':
    case 'interactKeepsakeRack':
      return said?.kind !== 'object' || said.object === 'challengeSwitch'
        ? plain(verb)
        : Object.freeze({ ...labelParts(verb, objectName(said.object)), object: true as const });
    case 'interactChallengeSwitch': {
      const kind = said?.kind === 'object' ? said.switchKind : undefined;
      const switchName =
        kind === undefined ? undefined : catalog.challengeSwitches.kinds.byKey[kind];
      // The observed switch is named by its own art on the row.
      return switchName === undefined
        ? plain(`${verb} switch`)
        : Object.freeze({ ...labelParts(verb, switchName.label), object: true as const });
    }
    case 'unlockExit':
      return plain(
        said?.kind === 'door' && 'index' in said ? `${verb} Door ${said.index}` : `${verb} door`,
      );
    case 'reroll': {
      const pressed = reference.target;
      const press = rerollTargetLabel?.(reference);
      // The row names the door, cage or offer it rerolls, as the room's doors do.
      const target =
        pressed.kind === 'wheelOffer'
          ? roomLocal.kind === 'ship'
            ? roomLocal.wheels
                .find((wheel) => wheel.key === pressed.wheelKey)
                ?.offers.find((offer) => offer.key === pressed.offerKey)?.label
            : undefined
          : press?.subject;
      if (press?.reward === undefined)
        return plain(target === undefined ? verb : `${verb} ${target}`);
      const reward = timelineRewardLabel(catalog, press.reward);
      return plain(target === undefined ? `${verb} → ${reward}` : `${verb} ${target} → ${reward}`);
    }
  }
}

/** How a pickup's source family names its row and tells its origin. */
function sourceFamilyPresentation(
  catalog: Catalog,
  family: AcquisitionEntrySourceFamily | undefined,
):
  | {
      readonly name: string;
      readonly unresolvedName: string;
      readonly origin: string;
    }
  | undefined {
  if (family === undefined) return undefined;
  const source = (name: string, origin: string, unresolvedName = `${name} reward`) =>
    Object.freeze({ name, unresolvedName, origin });
  switch (family.kind) {
    case 'trait': {
      const label = catalog.traits.byKey[family.traitKey]?.label ?? family.traitKey;
      return source(label, `Created by ${label}`, label);
    }
    case 'echo':
      return source('Echo', `Created by ${echoSourceTraitLabel(catalog, family)}`);
    case 'artificer':
      return source('Artificer', 'Created by the Artificer');
    case 'seaStar':
      return source('Sea Star', 'Duplicated by Sea Star');
    case 'nemesisEvent':
      return source('Nemesis', 'From a Nemesis event');
    case 'erisGift':
      return source('Eris', 'A gift from Eris');
    case 'heraclesBounty':
      return source('Heracles', 'Heracles’s bounty');
    case 'hermesShrineDelivery':
      return source('Delivery', 'Delivered from the Hermes Shrine', 'Delivery');
    case 'challengeSwitch':
      return source('Switch reward', 'Claimed from the challenge switch');
    case 'shopTravelDealRefill':
      return source('Travel Deal Offer', 'Restocked by Travel Deal', 'Travel Deal Offer');
  }
}

/** Concise identity for a retained delivery outside evaluated lifecycle coverage. */
export function generatedPickupPlacementRepairLabel(
  catalog: Catalog,
  reference: import('@run-planner/engine/authored-project').RoomActionReference,
  source: import('@run-planner/engine/authored-project').GeneratedPickupSource,
  sourceRoom: import('@run-planner/engine/authored-project').RoomOccurrence | undefined,
  host: import('@run-planner/engine/authored-project').RoomOccurrence | undefined,
): string {
  if (reference.kind !== 'interactAcquisitionEntry' || source.kind !== 'hermesShrineDelivery')
    return 'Delivery';
  const slot = (() => {
    switch (hermesShrineInitialSlotKey(source.generationKey)) {
      case undefined:
        return 'Travel Deal';
      case 'first':
        return 'Slot 1';
      case 'secondLeft':
        return 'Slot 2';
      case 'secondRight':
        return 'Slot 3';
    }
  })();
  const offer =
    host?.acquisitionSites?.[reference.siteKey]?.pickupEntries?.[reference.entryKey]?.offer;
  const roomLabel =
    sourceRoom === undefined
      ? 'Hermes Shrine'
      : (catalog.rooms.byKey[sourceRoom.gameName]?.label ?? sourceRoom.gameName);
  return `${roomLabel} · ${slot}${offer === undefined ? '' : ` · ${timelineRewardLabel(catalog, offer)}`}`;
}
