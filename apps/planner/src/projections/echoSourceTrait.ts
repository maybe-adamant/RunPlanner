import type { AcquisitionEntrySourceFamily } from '@run-planner/engine/authored-project';
import type { Catalog } from '@run-planner/engine/catalog-schema';

type EchoSourceFamily = Extract<AcquisitionEntrySourceFamily, { readonly kind: 'echo' }>;

/** The Echo trait whose effect made a pickup: Reward Reward Reward replays, Gold Gold Gold duplicates. */
export function echoSourceTraitKey(family: EchoSourceFamily): 'EchoLastReward' | 'EchoDoubleShop' {
  switch (family.effect) {
    case 'lastReward':
      return 'EchoLastReward';
    case 'doubleShop':
      return 'EchoDoubleShop';
  }
}

/** The in-game name of the Echo trait that made a pickup. */
export function echoSourceTraitLabel(catalog: Catalog, family: EchoSourceFamily): string {
  const key = echoSourceTraitKey(family);
  return catalog.traits.byKey[key]?.label ?? key;
}
