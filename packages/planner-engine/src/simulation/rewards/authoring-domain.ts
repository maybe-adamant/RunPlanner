import { routeInitialProfile } from '../../authored-project/route-profile';
import {
  semanticAddressKey,
  type IncomingRewardAddress,
  type LocalRewardAddress,
  type RewardWheelOfferAddress,
} from '../../authored-project/addresses';
import { sourceOfferPointStoreResolution } from '../../authored-project/batchState';
import type {
  AuthoredBiomePlan,
  ExitDecision,
  ProjectDocument,
  RoomOccurrence,
} from '../../authored-project/model';
import { legalTopologyOccurrenceRoom } from '../../authored-project/topology/room-ownership';
import type { Catalog, RoomDeclaration } from '../../catalog-schema';
import type { CountedRewardBinding } from '../../reward-kernel';
import { requireShipCombatWheels } from '../../authored-project/room-state/declaration';
import { countedRewardBinding } from '../../authored-project/room-state/reward-binding';
import { finalSharedBatchStoreKey } from '../materialization/batch';
import { orderedTargets } from '../../authored-project/topology/query';
import { resolvedStoreKey } from '../materialization/rooms/templates';
import type { RewardProducerCandidateCapability } from './producer-frontiers';

export type CountedRewardOwnerAddress =
  IncomingRewardAddress | LocalRewardAddress | RewardWheelOfferAddress;

/** The draw a counted domain lists rewards for: the producer's own offer, or a reroll press of it. */
export type CountedRewardDraw = 'offer' | 'reroll';

export class RewardAuthoringDomainContractError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'RewardAuthoringDomainContractError';
  }
}

function fail(detail: string): never {
  throw new RewardAuthoringDomainContractError(detail);
}

function planFor(project: ProjectDocument, owner: CountedRewardOwnerAddress): AuthoredBiomePlan {
  const plan =
    project.route.routeKey === owner.routeKey
      ? project.route.biomes.find((biome) => biome.biomeKey === owner.biomeKey)
      : undefined;
  if (plan === undefined) {
    fail(`reward producer ${semanticAddressKey(owner)} has no authored biome`);
  }
  return plan;
}

function occurrenceFor(plan: AuthoredBiomePlan, owner: CountedRewardOwnerAddress): RoomOccurrence {
  const occurrence = plan.topology?.occurrences.find(
    (candidate) => candidate.occurrenceId === owner.occurrenceId,
  );
  if (occurrence === undefined) {
    fail(`reward producer ${semanticAddressKey(owner)} has no authored occurrence`);
  }
  return occurrence;
}

function declarationFor(
  catalog: Catalog,
  plan: AuthoredBiomePlan,
  occurrence: RoomOccurrence,
  owner: CountedRewardOwnerAddress,
): RoomDeclaration {
  const layout = catalog.biomeLayouts.byKey[owner.biomeKey];
  const topology = plan.topology;
  const declaration =
    layout === undefined || topology === null
      ? undefined
      : legalTopologyOccurrenceRoom(catalog, layout, topology, occurrence.occurrenceId);
  if (declaration === undefined) {
    fail(`reward producer ${semanticAddressKey(owner)} has no room declaration`);
  }
  return declaration;
}

/**
 * The store a batch decision carries into its targets. The `sourceOfferPoint`
 * arm delegates to `sourceOfferPointStoreResolution`, the sole owner of the
 * "last active wheel of the ShipCombat source" derivation, so this domain never
 * repeats that wheel selection. (It previously re-derived it through
 * `materializeShipCombatState().rewardWheels.at(-1)`, which reads the same
 * authored `wheels[wheel1|wheel2].storeKey` behind a full room
 * materialization.)
 */
function batchDecisionStoreKey(
  plan: AuthoredBiomePlan,
  decision: ExitDecision,
  owner: IncomingRewardAddress,
): string | undefined {
  if (decision.normal.kind !== 'batch') return undefined;
  switch (decision.normal.rewardStore.kind) {
    case 'authoredBaseStore':
      return decision.normal.rewardStore.baseRewardStoreKey ?? undefined;
    case 'none':
      return undefined;
    case 'sourceOfferPoint': {
      if (decision.source.kind !== 'occurrence') {
        fail(`reward producer ${semanticAddressKey(owner)} has no authored offer-point source`);
      }
      const topology = plan.topology;
      if (topology === null) {
        fail(`reward producer ${semanticAddressKey(owner)} lost its offer-point source`);
      }
      // Resolution reads the authored ship state directly, so this site no
      // longer validates the source's structure. That is deliberate: the
      // encounter-count/wheel-key agreement and the unique-pick invariant are
      // enforced where the ship room materializes
      // (`materializeShipCombatState`), which every reachable route reaches
      // anyway. A malformed source fails there, not here; here it resolves to
      // undefined and reports the missing offer point.
      const resolution = sourceOfferPointStoreResolution(topology, decision.source);
      if (resolution === undefined) {
        fail(`reward producer ${semanticAddressKey(owner)} has no active source offer point`);
      }
      return resolution.storeKey;
    }
  }
}

function incomingStoreKey(
  catalog: Catalog,
  plan: AuthoredBiomePlan,
  occurrence: RoomOccurrence,
  declaration: RoomDeclaration,
  owner: IncomingRewardAddress,
): string | undefined {
  const topology = plan.topology;
  const creatingDecision = topology?.decisions.find(
    (decision): decision is ExitDecision =>
      decision.kind === 'exit' &&
      decision.normal.kind === 'batch' &&
      decision.normal.targets.some((target) => target.occurrenceId === occurrence.occurrenceId),
  );
  if (creatingDecision?.normal.kind !== 'batch' || topology === null) {
    return resolvedStoreKey(declaration, undefined);
  }
  const occurrences = new Map(
    topology.occurrences.map((candidate) => [candidate.occurrenceId, candidate] as const),
  );
  const sharedStore = finalSharedBatchStoreKey(
    catalog,
    occurrences,
    orderedTargets(creatingDecision.normal.targets),
    batchDecisionStoreKey(plan, creatingDecision, owner),
  );
  return resolvedStoreKey(declaration, sharedStore);
}

function localStoreKey(
  declaration: RoomDeclaration,
  owner: LocalRewardAddress,
): string | undefined {
  if (owner.groupKey === declaration.fieldsOptionalRewards?.key) {
    if (!declaration.fieldsOptionalRewards.slotKeys.includes(owner.slotKey)) {
      fail(`reward producer ${semanticAddressKey(owner)} has no optional reward slot`);
    }
    return 'FieldsOptionalRewards';
  }
  const descriptor = declaration.localChildren.find((child) => child.key === owner.groupKey);
  if (descriptor?.kind === 'boundedRewardSlots') {
    if (!descriptor.slotKeys.includes(owner.slotKey)) {
      fail(`reward producer ${semanticAddressKey(owner)} has no bounded reward slot`);
    }
    return declaration.individualRewardStoreKey;
  }
  fail(`reward producer ${semanticAddressKey(owner)} has no local reward declaration`);
}

function authoredStoreKey(
  catalog: Catalog,
  project: ProjectDocument,
  owner: CountedRewardOwnerAddress,
): string | undefined {
  const plan = planFor(project, owner);
  const occurrence = occurrenceFor(plan, owner);
  const declaration = declarationFor(catalog, plan, occurrence, owner);
  switch (owner.kind) {
    case 'incomingReward':
      return incomingStoreKey(catalog, plan, occurrence, declaration, owner);
    case 'localReward':
      return localStoreKey(declaration, owner);
    case 'rewardWheelOffer': {
      if (occurrence.state.kind !== 'shipCombat') {
        fail(`reward producer ${semanticAddressKey(owner)} has no authored reward wheel`);
      }
      const wheel = occurrence.state.wheels[owner.wheelKey];
      if (wheel === undefined || wheel.offers[owner.offerKey] === undefined) {
        fail(`reward producer ${semanticAddressKey(owner)} has no authored wheel offer`);
      }
      return wheel.storeKey;
    }
  }
}

/** The counted binding an owner's room declares for it: the wheel's, the room's incoming reward's or the local group's. */
export function countedRewardOwnerBinding(
  catalog: Catalog,
  project: ProjectDocument,
  owner: CountedRewardOwnerAddress,
): CountedRewardBinding {
  const plan = planFor(project, owner);
  const occurrence = occurrenceFor(plan, owner);
  const declaration = declarationFor(catalog, plan, occurrence, owner);
  const binding =
    owner.kind === 'rewardWheelOffer'
      ? requireShipCombatWheels(catalog, declaration, declaration.gameName).find(
          (wheel) => wheel.key === owner.wheelKey && wheel.offerKeys.includes(owner.offerKey),
        )?.reward
      : countedRewardBinding(declaration, occurrence.state.kind, owner);
  return binding ?? fail(`reward producer ${semanticAddressKey(owner)} has no counted binding`);
}

/**
 * Returns the declaration-ordered reward-type domain for one exact counted
 * producer, or for a reroll press redrawing it from the same store. This is a
 * synchronous authoring fact and never evaluates reward candidates.
 */
export function resolveCountedRewardTypeDomain(
  catalog: Catalog,
  project: ProjectDocument,
  owner: CountedRewardOwnerAddress,
  binding: CountedRewardBinding,
  evaluatedProducer: RewardProducerCandidateCapability | undefined,
  draw: CountedRewardDraw = 'offer',
): readonly string[] {
  const storeKey =
    evaluatedProducer === undefined
      ? authoredStoreKey(catalog, project, owner)
      : (evaluatedProducer.resolvedStoreKey ??
        fail(`evaluated reward producer ${semanticAddressKey(owner)} has no resolved store`));
  if (storeKey === undefined || !binding.storeKeys.includes(storeKey)) {
    fail(`reward producer ${semanticAddressKey(owner)} has no resolved declaration-owned store`);
  }
  const store = catalog.rewards.stores.byKey[storeKey];
  if (store === undefined) {
    fail(`reward producer ${semanticAddressKey(owner)} resolved unknown store ${storeKey}`);
  }
  const seen = new Set<string>();
  const rewardTypes = store.entries.flatMap((entry) => {
    if (!binding.allowedRewardTypes.includes(entry.rewardType) || seen.has(entry.rewardType)) {
      return [];
    }
    seen.add(entry.rewardType);
    return [entry.rewardType];
  });
  if (rewardTypes.length === 0) {
    fail(`reward producer store ${storeKey} has no selectable reward types`);
  }
  // A mature bag never exhausts both appended copies at generation; a fresh
  // profile's can, and so can a reroll, whose peers add every target's current reward.
  const fallback = catalog.rewards.countedStoreFallbackRewardType;
  if (
    (draw === 'reroll' || routeInitialProfile(catalog, owner.routeKey).kind === 'freshFile') &&
    binding.allowedRewardTypes.includes(fallback) &&
    !seen.has(fallback)
  )
    rewardTypes.push(fallback);
  return Object.freeze(rewardTypes);
}
