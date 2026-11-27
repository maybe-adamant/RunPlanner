import type { ActionVerb } from '@run-planner/engine/simulation';

/** Each engine action verb in the planner's words. */
const words: Readonly<Record<ActionVerb, string>> = Object.freeze({
  collect: 'Collect',
  buy: 'Buy',
  rush: 'Rush',
  sell: 'Sell',
  talkTo: 'Talk to',
  use: 'Use',
  unlock: 'Unlock',
  reroll: 'Reroll',
  choose: 'Choose',
  go: 'Go',
  goldify: 'Goldify',
  transform: 'Transform',
});

/** An engine action verb as the Timeline says it. */
export function actionVerbWord(verb: ActionVerb): string {
  return words[verb];
}
