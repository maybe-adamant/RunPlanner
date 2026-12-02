/**
 * Deliberate trait-simulation entry. New simulation consumers
 * import their nearest semantic owner; this entry preserves the published
 * engine vocabulary.
 */
export * from './history/model';
export * from './history/upgrades';
export * from './history/fold';
export * from './history/transitions';
export * from './offer-domain';
export * from './offers';
export * from './level-effects';
export {
  assessNaturalSelectionTargets,
  assessSelectedTargetedAcquisition,
  assessTraitOffer,
  assessTraitOfferBeforeRarification,
  assessTraitOption,
  traitCandidates,
} from './authoring/assessment';
export type {
  NaturalSelectionFirstPassRow,
  NaturalSelectionStep,
  NaturalSelectionTargetAssessment,
  TraitFindingCode,
} from './authoring/assessment';
export {
  appendTraitOfferDraft,
  removeTraitOfferDraft,
  traitOfferStartingOutcome,
  rerolledTraitScreensGuess,
} from './authoring/drafts';
export { chaosStartingOutcome } from './authoring/chaos-start';
