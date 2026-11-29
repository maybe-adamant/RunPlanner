import {
  optionIndex,
  type AuthoredAnvilResult,
  type AuthoredLevelResolution,
  type AuthoredTraitOffer,
} from '@run-planner/engine/authored-project';
import type {
  Catalog,
  InRunTraitRarity,
  TraitGiverDeclaration,
} from '@run-planner/engine/catalog-schema';

import type { WorkspaceLauncherPresentation, WorkspaceTimelineChip } from '../contracts/traits';

/**
 * The label names the launcher and its value (`Edit Trait · Ripple Effect`);
 * the chip shows the value alone. The detail appears only when the label
 * cannot show the chosen value in full.
 */
function presentation(
  label: string,
  detail?: string,
  traitKey?: string,
  chips?: readonly WorkspaceTimelineChip[],
): WorkspaceLauncherPresentation {
  const separator = label.indexOf(' · ');
  const value = separator < 0 ? undefined : label.slice(separator + ' · '.length);
  return Object.freeze({
    label,
    // An empty launcher's chip reads Pick; its name says what is picked.
    ...(value === undefined ? {} : { value: value.replace(/^Pick \S+/, 'Pick') }),
    ...(detail === undefined ? {} : { detail }),
    ...(traitKey === undefined ? {} : { traitKey }),
    ...(chips === undefined ? {} : { chips: Object.freeze(chips) }),
  });
}

function traitChip(
  catalog: Catalog,
  traitKey: string,
  state: WorkspaceTimelineChip['state'],
  badge?: string,
): WorkspaceTimelineChip {
  return Object.freeze({
    key: traitKey,
    label: traitLabel(catalog, traitKey),
    icon: traitKey,
    state,
    ...(badge === undefined ? {} : { badge }),
  });
}

function traitLabel(catalog: Catalog, traitKey: string): string {
  return catalog.traits.byKey[traitKey]?.label ?? traitKey;
}

/** `Edit Trait`, `Edit Hex` or `Edit Chaos`, valued by the chosen outcome. */
export function traitOfferLauncherPresentation(
  catalog: Catalog,
  giver: TraitGiverDeclaration,
  offer: AuthoredTraitOffer | null,
): WorkspaceLauncherPresentation {
  if (giver.providerKind === 'chaos') {
    if (offer?.kind !== 'chaos') return presentation('Edit Chaos · Pick outcome');
    const curseKey = offer.curseOptions[optionIndex(offer.selectedOptionKey)]?.curseKey;
    const curse =
      curseKey === undefined
        ? 'no curse'
        : (catalog.chaos.curses.byKey[curseKey]?.label ?? curseKey);
    const blessing = catalog.chaos.blessings.byKey[offer.blessingKey]?.label ?? offer.blessingKey;
    return presentation(`Edit Chaos · ${curse} → ${blessing}`, undefined, curseKey);
  }
  const kind = giver.providerKind === 'spell' ? 'Hex' : 'Trait';
  if (offer?.kind === 'fallbackGold') return presentation(`Edit ${kind} · Fallback Gold`);
  const selected =
    offer?.kind === 'traits' ? offer.options[optionIndex(offer.selectedOptionKey)] : undefined;
  if (selected === undefined)
    return presentation(`Edit ${kind} · Pick ${kind === 'Hex' ? 'Hex' : 'trait'}`);
  const label = traitLabel(catalog, selected.traitKey);
  return presentation(
    `Edit ${kind} · ${label}`,
    kind === 'Hex'
      ? `${giver.label}: ${label}${selected.rarity === undefined ? '' : ` · ${selected.rarity}`}`
      : undefined,
    selected.traitKey,
  );
}

/**
 * `Edit Pom`, valued by its target and the levels it grants, or by how the engine settled a
 * screen with nothing to level.
 */
export function levelResolutionLauncherPresentation(
  catalog: Catalog,
  value: AuthoredLevelResolution,
  levelCount: number | undefined,
  settledEmpty: 'noEligibleTraits' | 'fallbackGold' | undefined,
): WorkspaceLauncherPresentation {
  if (settledEmpty === 'fallbackGold') return presentation('Edit Pom · Fallback Gold');
  if (settledEmpty === 'noEligibleTraits') return presentation('Edit Pom · No eligible traits');
  const target = value.kind === 'choice' ? value.selectedTraitKey : value.targetTraitKey;
  const levels = levelCount === undefined ? '' : ` +${levelCount}`;
  if (target === null) {
    const empty = presentation(`Edit Pom · Pick target${levels}`, undefined, undefined, []);
    // The levels sit on the target's slot before a target is picked, never on the Pom.
    return levelCount === undefined
      ? empty
      : Object.freeze({ ...empty, slotBadge: `+${levelCount}` });
  }
  return presentation(`Edit Pom · ${traitLabel(catalog, target)}${levels}`, undefined, target, [
    traitChip(catalog, target, 'picked', levelCount === undefined ? undefined : `+${levelCount}`),
  ]);
}

/** `Edit Anvil`: its chips show the struck removal, then the additions. */
export function anvilResultLauncherPresentation(
  catalog: Catalog,
  value: AuthoredAnvilResult | null,
): WorkspaceLauncherPresentation {
  if (value === null) return presentation('Edit Anvil · Pick result', undefined, undefined, []);
  const removed =
    value.removedTraitKey === null
      ? 'No removal'
      : `Removes ${traitLabel(catalog, value.removedTraitKey)}`;
  const added = value.addedTraitKeys.map((traitKey) => traitLabel(catalog, traitKey)).join(', ');
  return presentation(
    `Edit Anvil · ${removed} · adds ${added || 'nothing'}`,
    undefined,
    undefined,
    [
      ...(value.removedTraitKey === null
        ? []
        : [traitChip(catalog, value.removedTraitKey, 'removed')]),
      ...value.addedTraitKeys.map((traitKey) => traitChip(catalog, traitKey, 'shown')),
    ],
  );
}

/**
 * `Edit Transcendent Embryo`, valued by the Chaos blessing an Embryo grants: its chip, at the
 * grant's rarity where known, or an empty slot until chosen.
 */
export function transcendentEmbryoLauncherPresentation(
  catalog: Catalog,
  blessingKey: string | undefined,
  rarity?: InRunTraitRarity,
): WorkspaceLauncherPresentation {
  if (blessingKey === undefined)
    return presentation('Edit Transcendent Embryo · Pick blessing', undefined, undefined, []);
  const label = catalog.chaos.blessings.byKey[blessingKey]?.label ?? blessingKey;
  return presentation(`Edit Transcendent Embryo · ${label}`, undefined, blessingKey, [
    Object.freeze({
      key: blessingKey,
      label,
      icon: blessingKey,
      state: 'picked' as const,
      ...(rarity === undefined ? {} : { rarity }),
    }),
  ]);
}

/** `Edit Jeweled Pom` or `Edit Experimental Hammer`, valued by the trait it grants. */
export function keepsakeTraitResultLauncherPresentation(
  catalog: Catalog,
  keepsakeLabel: string,
  traitKey: string | undefined,
  /** The result's value when it names no trait, such as no compatible Hammer. */
  emptyLabel?: string,
): WorkspaceLauncherPresentation {
  if (traitKey === undefined)
    return emptyLabel === undefined
      ? presentation(`Edit ${keepsakeLabel} · Pick trait`, undefined, undefined, [])
      : presentation(`Edit ${keepsakeLabel} · ${emptyLabel}`);
  return presentation(
    `Edit ${keepsakeLabel} · ${traitLabel(catalog, traitKey)}`,
    undefined,
    traitKey,
    [traitChip(catalog, traitKey, 'picked')],
  );
}
