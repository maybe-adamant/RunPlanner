import { catalog } from '@run-planner/hades2-catalog';
import type { AuthoredTraitOfferTraits } from '@run-planner/engine/authored-project';
import {
  createTraitHistoryState,
  evaluateReachedTraitOffer,
  recordReachedTraitOffer,
  type TraitHistoryState,
} from '@run-planner/engine/simulation';

import { traitFrontierState } from './simulation-state';

/**
 * Thirteen valid Zeus and Apollo screens after which the exempt Trial Duo
 * `ApolloSecondStageCastBoon` is eligible and Apollo's other boons are spent,
 * so a Trial screen showing it needs the last-resort pass while Duo is blocked.
 */
export function trialDuoHistory(): TraitHistoryState {
  const acquisitions = [
    ['Zeus', ['ZeusSpecialBoon', 'Epic'], 'ZeusWeaponBoon', 'ZeusCastBoon'],
    ['Apollo', 'ApolloWeaponBoon', 'ApolloCastBoon', 'ApolloManaBoon'],
    ['Apollo', 'ApolloCastBoon', 'PerfectDamageBonusBoon', 'ApolloRetaliateBoon'],
    ['Apollo', 'ApolloSprintBoon', 'PerfectDamageBonusBoon', 'ApolloRetaliateBoon'],
    ['Apollo', 'ApolloManaBoon', 'PerfectDamageBonusBoon', 'ApolloRetaliateBoon'],
    ['Apollo', 'ApolloRetaliateBoon', 'PerfectDamageBonusBoon', 'BlindChanceBoon'],
    ['Apollo', 'BlindChanceBoon', 'PerfectDamageBonusBoon', 'ApolloBlindBoon'],
    ['Apollo', 'ApolloBlindBoon', 'PerfectDamageBonusBoon', 'ApolloExCastBoon'],
    ['Apollo', 'ApolloExCastBoon', 'PerfectDamageBonusBoon', 'ApolloCastAreaBoon'],
    ['Apollo', 'ApolloCastAreaBoon', 'PerfectDamageBonusBoon', 'DoubleStrikeChanceBoon'],
    ['Apollo', 'DoubleStrikeChanceBoon', 'PerfectDamageBonusBoon', 'ElementalRallyBoon'],
    ['Apollo', 'ElementalRallyBoon', 'PerfectDamageBonusBoon', ['DoubleExManaBoon', 'Legendary']],
    [
      'Apollo',
      ['DoubleExManaBoon', 'Legendary'],
      'PerfectDamageBonusBoon',
      ['ApolloSpecialBoon', 'Heroic'],
    ],
  ] as const;
  const owner = { kind: 'project' } as const;
  let before = createTraitHistoryState();
  for (const [sequence, [giverKey, ...choices]] of acquisitions.entries()) {
    const value: AuthoredTraitOfferTraits = {
      kind: 'traits',
      giverKey,
      options: choices.map((choice) =>
        typeof choice === 'string'
          ? { traitKey: choice, rarity: 'Common' as const }
          : { traitKey: choice[0], rarity: choice[1] },
      ) as unknown as AuthoredTraitOfferTraits['options'],
      selectedOptionKey: 'option1',
    };
    const reached = evaluateReachedTraitOffer(
      catalog,
      owner,
      'source',
      value,
      traitFrontierState(before),
      {},
      sequence,
    );
    if (reached.generation?.legal !== true) throw new Error(`acquisition ${sequence + 1} illegal`);
    const acquired = recordReachedTraitOffer(catalog, reached, sequence, 'roomRewardPickup');
    if (acquired.event === undefined) throw new Error(`acquisition ${sequence + 1} not acquired`);
    before = acquired.history;
  }
  return before;
}

/** An Apollo Trial screen whose third row is the exempt Duo. */
export const trialDuoScreen: AuthoredTraitOfferTraits = Object.freeze({
  kind: 'traits',
  giverKey: 'Apollo',
  options: [
    { traitKey: 'PerfectDamageBonusBoon', rarity: 'Common' },
    { traitKey: 'ApolloSpecialBoon', rarity: 'Heroic' },
    { traitKey: 'ApolloSecondStageCastBoon', rarity: 'Duo' },
  ] as const,
  selectedOptionKey: 'option3',
});
