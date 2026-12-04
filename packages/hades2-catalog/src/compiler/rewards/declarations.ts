import type { CatalogCollection, TraitDeclaration } from '@run-planner/engine/catalog-schema';
import type {
  AcquisitionRoleDeclaration,
  AcquisitionRoleResolution,
  ConcreteAcquisitionDeclaration,
  MaxStatGrant,
  PayloadDomainDeclaration,
  RewardTypeDeclaration,
  SourceResolutionPoint,
} from '@run-planner/engine/reward-kernel';

import { isOrdinarySourcePolicy } from '@run-planner/engine/reward-kernel';

import {
  createCollection,
  optionalShortLabel,
  requireNonEmpty,
  requireObject,
  requirePositiveInteger,
} from '../common';
import { fail } from '../errors';
import {
  normalizeLootRequirement,
  rejectEncounterHistoryRequirements,
  validateRequirementReferences,
} from '../requirements';
import type {
  RawRewardKernelInput,
  RawRewardTypeDeclaration,
} from '../../declarations/rewards/types';

const ACQUISITION_KINDS = ['consumable', 'loot', 'resource'] as const;
const HISTORY_PROJECTIONS = ['consumableAndUse', 'lootAndUse'] as const;
const OFFER_PROJECTIONS = ['devotionSpacing', 'none'] as const;
const PAYLOAD_DOMAIN_KINDS = ['distinctPair', 'oneOf'] as const;
const ROLE_RESOLUTION_KINDS = [
  'fixed',
  'pairMember',
  'pairRemainder',
  'payloadSource',
  'self',
] as const;
const PAYLOAD_SOURCE_FIELDS = ['source'] as const;
const SOURCE_RESOLUTION_KINDS = ['acquisitionRole', 'offer'] as const;
const SOURCE_SUPPORT_POLICIES = [
  'devotionAcquiredPair',
  'ordinaryBoonPeer',
  'ordinaryInteracted',
  'ordinaryNoPeer',
] as const;

const PICKUP_EFFECT_KINDS = ['anvilOfFates'] as const;

/** Whole positive resource quantities keyed by source resource name. */
export function normalizeResourceAmounts(
  raw: Readonly<Record<string, number>>,
  path: string,
): Readonly<Record<string, number>> {
  const entries = Object.entries(requireObject(raw, path));
  if (entries.length === 0) fail(path, 'must grant at least one resource');
  return Object.freeze(
    Object.fromEntries(
      entries.map(([key, amount]) => [
        requireNonEmpty(key, `${path} key`),
        requirePositiveInteger(amount as number, `${path}.${key}`),
      ]),
    ),
  );
}

const MAX_STATS = ['maxHealth', 'maxMana'] as const;

function normalizeMaxStatGrant(raw: MaxStatGrant, path: string): MaxStatGrant {
  const value = requireObject(raw, path);
  if (Object.keys(value).length !== 2) fail(path, 'requires only stat and amount');
  return Object.freeze({
    stat: requireClosedValue(raw.stat, MAX_STATS, `${path}.stat`),
    amount: requirePositiveInteger(raw.amount, `${path}.amount`),
  });
}

function requireClosedValue<const Values extends readonly string[]>(
  value: unknown,
  values: Values,
  path: string,
): Values[number] {
  if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) {
    fail(path, `must be one of ${values.join(', ')}`);
  }
  return value as Values[number];
}

function normalizeRoleResolution(
  resolution: AcquisitionRoleResolution,
  path: string,
): AcquisitionRoleResolution {
  requireClosedValue(resolution.kind, ROLE_RESOLUTION_KINDS, `${path}.kind`);
  switch (resolution.kind) {
    case 'self':
      return Object.freeze({
        kind: 'self',
        acquisitionKind: requireClosedValue(
          resolution.acquisitionKind,
          ACQUISITION_KINDS,
          `${path}.acquisitionKind`,
        ),
      });
    case 'fixed':
      return Object.freeze({
        kind: 'fixed',
        acquisition: Object.freeze({
          kind: requireClosedValue(
            resolution.acquisition.kind,
            ACQUISITION_KINDS,
            `${path}.acquisition.kind`,
          ),
          gameName: requireNonEmpty(
            resolution.acquisition.gameName,
            `${path}.acquisition.gameName`,
          ),
        }),
      });
    case 'payloadSource':
      return Object.freeze({
        kind: 'payloadSource',
        acquisitionKind: requireClosedValue(
          resolution.acquisitionKind,
          ACQUISITION_KINDS,
          `${path}.acquisitionKind`,
        ),
        field: requireClosedValue(resolution.field, PAYLOAD_SOURCE_FIELDS, `${path}.field`),
      });
    case 'pairMember':
      if (resolution.index !== 0 && resolution.index !== 1) fail(`${path}.index`, 'must be 0 or 1');
      return Object.freeze({
        kind: 'pairMember',
        acquisitionKind: requireClosedValue(
          resolution.acquisitionKind,
          ACQUISITION_KINDS,
          `${path}.acquisitionKind`,
        ),
        index: resolution.index,
      });
    case 'pairRemainder': {
      if (!Array.isArray(resolution.of) || resolution.of.length !== 2)
        fail(`${path}.of`, 'must name the two pair-member roles');
      const of = Object.freeze([
        requireNonEmpty(resolution.of[0], `${path}.of[0]`),
        requireNonEmpty(resolution.of[1], `${path}.of[1]`),
      ] as const);
      if (of[0] === of[1]) fail(`${path}.of`, 'must name two distinct roles');
      return Object.freeze({
        kind: 'pairRemainder',
        acquisitionKind: requireClosedValue(
          resolution.acquisitionKind,
          ACQUISITION_KINDS,
          `${path}.acquisitionKind`,
        ),
        of,
      });
    }
  }
}

function normalizeSourceResolution(
  resolution: SourceResolutionPoint,
  path: string,
): SourceResolutionPoint {
  requireClosedValue(resolution.kind, SOURCE_RESOLUTION_KINDS, `${path}.kind`);
  if (resolution.kind === 'offer') {
    return Object.freeze({ kind: 'offer' });
  }
  return Object.freeze({
    kind: 'acquisitionRole',
    role: requireNonEmpty(resolution.role, `${path}.role`),
  });
}

export function normalizePayloadDomains(
  raw: RawRewardKernelInput['payloadDomains'],
): CatalogCollection<PayloadDomainDeclaration> {
  const domains = raw.map((domain, index): PayloadDomainDeclaration => {
    const path = `payloadDomains[${index}]`;
    requireNonEmpty(domain.key, `${path}.key`);
    requireClosedValue(domain.kind, PAYLOAD_DOMAIN_KINDS, `${path}.kind`);
    if (domain.kind === 'oneOf') {
      if (domain.values.length === 0) {
        fail(`${path}.values`, 'must not be empty');
      }
      const values = domain.values.map((value, valueIndex) =>
        requireNonEmpty(value, `${path}.values[${valueIndex}]`),
      );
      if (new Set(values).size !== values.length) {
        fail(`${path}.values`, 'must be unique');
      }
      return Object.freeze({ key: domain.key, kind: 'oneOf', values: Object.freeze(values) });
    }
    return Object.freeze({
      key: domain.key,
      kind: 'distinctPair',
      valueDomain: requireNonEmpty(domain.valueDomain, `${path}.valueDomain`),
    });
  });
  const collection = createCollection(domains, 'payloadDomains', (domain) => domain.key);
  for (const domain of collection.values) {
    if (domain.kind === 'distinctPair' && collection.byKey[domain.valueDomain]?.kind !== 'oneOf') {
      fail(`payloadDomains.${domain.key}.valueDomain`, 'must reference a oneOf domain');
    }
  }
  return collection;
}

export function normalizeAcquisitions(
  raw: RawRewardKernelInput['acquisitions'],
): CatalogCollection<ConcreteAcquisitionDeclaration> {
  const pathPointGrants = new Map([
    ['MinorTalentDrop', 1],
    ['TalentDrop', 3],
    ['TalentBigDrop', 5],
  ]);
  for (const [index, acquisition] of raw.entries()) {
    const expected = pathPointGrants.get(acquisition.gameName);
    if (expected === undefined) {
      if (acquisition.pathPointGrant !== undefined)
        fail(`acquisitions[${index}].pathPointGrant`, 'is reserved to concrete Path rewards');
    } else if (acquisition.pathPointGrant !== expected)
      fail(`acquisitions[${index}].pathPointGrant`, `must equal ${expected}`);
  }
  for (const [index, acquisition] of raw.entries()) {
    if (typeof acquisition.canDuplicate !== 'boolean')
      fail(`acquisitions[${index}].canDuplicate`, 'must be boolean');
  }
  const goldConversionEligible = new Set([
    'AphroditeUpgrade',
    'ApolloUpgrade',
    'AresUpgrade',
    'DemeterUpgrade',
    'HephaestusUpgrade',
    'HeraUpgrade',
    'HestiaUpgrade',
    'PoseidonUpgrade',
    'ZeusUpgrade',
    'HermesUpgrade',
    'StackUpgrade',
    'StackUpgradeBig',
    'StackUpgradeTriple',
    'WeaponUpgrade',
    'TrialUpgrade',
    'SpellDrop',
    'MaxHealthDrop',
    'MaxHealthDropBig',
    'MaxHealthDropSmall',
    'EmptyMaxHealthSmallDrop',
    'EmptyMaxHealthDrop',
    'MaxManaDrop',
    'MaxManaDropBig',
    'MaxManaDropSmall',
    'TalentDrop',
    'TalentBigDrop',
    'MinorTalentDrop',
    'ArmorBoost',
    'ArmorBigBoost',
    'ArmorBoostStore',
    'LastStandDrop',
    'RoomRewardConsolationPrize',
    'GiftDrop',
    'MetaCurrencyDrop',
    'MetaCurrencyBigDrop',
    'MetaCardPointsCommonDrop',
    'MetaCardPointsCommonBigDrop',
    'MemPointsCommonDrop',
  ]);
  const artificerConversionEligible = new Set([
    'GiftDrop',
    'MetaCurrencyDrop',
    'MetaCurrencyBigDrop',
    'MetaCardPointsCommonDrop',
    'MetaCardPointsCommonBigDrop',
    'MemPointsCommonDrop',
  ]);
  const declaredEligible = raw
    .filter((acquisition, index) => {
      if (
        acquisition.goldConversionEligible !== undefined &&
        typeof acquisition.goldConversionEligible !== 'boolean'
      )
        fail(`acquisitions[${index}].goldConversionEligible`, 'must be boolean');
      return acquisition.goldConversionEligible === true;
    })
    .map((acquisition) => acquisition.gameName);
  if (
    declaredEligible.length !== goldConversionEligible.size ||
    declaredEligible.some((gameName) => !goldConversionEligible.has(gameName)) ||
    [...goldConversionEligible].some((gameName) => !declaredEligible.includes(gameName))
  ) {
    fail('acquisitions', 'must declare the exact Time Piece gold-conversion eligibility set');
  }
  const declaredArtificerEligible = raw
    .filter((acquisition, index) => {
      if (
        acquisition.artificerConversionEligible !== undefined &&
        typeof acquisition.artificerConversionEligible !== 'boolean'
      )
        fail(`acquisitions[${index}].artificerConversionEligible`, 'must be boolean');
      return acquisition.artificerConversionEligible === true;
    })
    .map((acquisition) => acquisition.gameName);
  if (
    declaredArtificerEligible.length !== artificerConversionEligible.size ||
    declaredArtificerEligible.some((gameName) => !artificerConversionEligible.has(gameName)) ||
    [...artificerConversionEligible].some(
      (gameName) => !declaredArtificerEligible.includes(gameName),
    )
  ) {
    fail('acquisitions', 'must declare the exact Artificer conversion eligibility set');
  }
  const lastRewardEligible = new Set([
    'AphroditeUpgrade',
    'ApolloUpgrade',
    'AresUpgrade',
    'DemeterUpgrade',
    'HephaestusUpgrade',
    'HeraUpgrade',
    'HestiaUpgrade',
    'PoseidonUpgrade',
    'ZeusUpgrade',
    'HermesUpgrade',
    'StackUpgrade',
    'StackUpgradeBig',
    'StackUpgradeTriple',
    'WeaponUpgrade',
    'TrialUpgrade',
    'MaxHealthDrop',
    'MaxHealthDropBig',
    'MaxManaDrop',
    'MaxManaDropBig',
    'RoomMoneyDrop',
    'RoomMoneySmallDrop',
    'RoomMoneyTripleDrop',
    'TalentDrop',
    'TalentBigDrop',
    'GiftDrop',
    'MetaCurrencyDrop',
    'MetaCurrencyBigDrop',
    'MetaCardPointsCommonDrop',
    'MetaCardPointsCommonBigDrop',
    'MemPointsCommonDrop',
  ]);
  const declaredLastRewardEligible = raw
    .filter((acquisition) => acquisition.lastRewardRecreation !== undefined)
    .map((acquisition) => acquisition.gameName);
  if (
    declaredLastRewardEligible.length !== lastRewardEligible.size ||
    declaredLastRewardEligible.some((gameName) => !lastRewardEligible.has(gameName)) ||
    [...lastRewardEligible].some((gameName) => !declaredLastRewardEligible.includes(gameName))
  ) {
    fail('acquisitions', 'must declare the exact Echo last-reward eligibility set');
  }
  return createCollection(
    raw.map((acquisition, index) =>
      Object.freeze({
        gameName: requireNonEmpty(acquisition.gameName, `acquisitions[${index}].gameName`),
        kind: requireClosedValue(
          acquisition.kind,
          ACQUISITION_KINDS,
          `acquisitions[${index}].kind`,
        ),
        historyProjection: requireClosedValue(
          acquisition.historyProjection,
          HISTORY_PROJECTIONS,
          `acquisitions[${index}].historyProjection`,
        ),
        goldConversionEligible: goldConversionEligible.has(acquisition.gameName),
        artificerConversionEligible: artificerConversionEligible.has(acquisition.gameName),
        canDuplicate: acquisition.canDuplicate,
        ...(acquisition.pickupEffect === undefined
          ? {}
          : {
              pickupEffect: Object.freeze({
                kind: requireClosedValue(
                  acquisition.pickupEffect.kind,
                  PICKUP_EFFECT_KINDS,
                  `acquisitions[${index}].pickupEffect.kind`,
                ),
              }),
            }),
        ...(acquisition.pathPointGrant === undefined
          ? {}
          : { pathPointGrant: acquisition.pathPointGrant }),
        ...(acquisition.lastRewardRecreation === undefined
          ? {}
          : {
              lastRewardRecreation: Object.freeze({
                offer: Object.freeze({
                  rewardType: requireNonEmpty(
                    acquisition.lastRewardRecreation.rewardType,
                    `acquisitions[${index}].lastRewardRecreation.rewardType`,
                  ),
                }),
                producerLifecycleKey: requireClosedValue(
                  acquisition.lastRewardRecreation.producerLifecycleKey,
                  ['EchoLastReward'] as const,
                  `acquisitions[${index}].lastRewardRecreation.producerLifecycleKey`,
                ),
              }),
            }),
        ...(acquisition.levelResolutionEffect === undefined
          ? {}
          : { levelResolutionEffect: Object.freeze(acquisition.levelResolutionEffect) }),
        ...(acquisition.elementContributions === undefined
          ? {}
          : { elementContributions: Object.freeze(acquisition.elementContributions) }),
        ...(acquisition.grantedTraitKey === undefined
          ? {}
          : {
              grantedTraitKey: requireNonEmpty(
                acquisition.grantedTraitKey,
                `acquisitions[${index}].grantedTraitKey`,
              ),
            }),
        ...(acquisition.goldGrant === undefined
          ? {}
          : {
              goldGrant: requirePositiveInteger(
                acquisition.goldGrant,
                `acquisitions[${index}].goldGrant`,
              ),
            }),
        ...((): { readonly goldifyValue?: number } => {
          const eligible = goldConversionEligible.has(acquisition.gameName);
          if (eligible !== (acquisition.goldifyValue !== undefined))
            fail(
              `acquisitions[${index}].goldifyValue`,
              'is required exactly on gold-conversion-eligible acquisitions',
            );
          return acquisition.goldifyValue === undefined
            ? {}
            : {
                goldifyValue: requirePositiveInteger(
                  acquisition.goldifyValue,
                  `acquisitions[${index}].goldifyValue`,
                ),
              };
        })(),
        ...(acquisition.resourceGrant === undefined
          ? {}
          : {
              resourceGrant: normalizeResourceAmounts(
                acquisition.resourceGrant,
                `acquisitions[${index}].resourceGrant`,
              ),
            }),
        ...(acquisition.maxStatGrant === undefined
          ? {}
          : {
              maxStatGrant: normalizeMaxStatGrant(
                acquisition.maxStatGrant,
                `acquisitions[${index}].maxStatGrant`,
              ),
            }),
        ...(acquisition.armorGrant === undefined
          ? {}
          : {
              armorGrant: requirePositiveInteger(
                acquisition.armorGrant,
                `acquisitions[${index}].armorGrant`,
              ),
            }),
        ...(acquisition.rerollGrant === undefined
          ? {}
          : {
              rerollGrant: requirePositiveInteger(
                acquisition.rerollGrant,
                `acquisitions[${index}].rerollGrant`,
              ),
            }),
        ...(acquisition.runProgressMaxStatGrant === undefined
          ? {}
          : {
              runProgressMaxStatGrant: (() => {
                const path = `acquisitions[${index}].runProgressMaxStatGrant`;
                const { excludedRouteKeys, ...grant } = acquisition.runProgressMaxStatGrant;
                if (!Array.isArray(excludedRouteKeys))
                  fail(`${path}.excludedRouteKeys`, 'must be an array');
                return Object.freeze({
                  ...normalizeMaxStatGrant(grant, path),
                  excludedRouteKeys: Object.freeze(
                    excludedRouteKeys.map((key, keyIndex) =>
                      requireNonEmpty(key, `${path}.excludedRouteKeys[${keyIndex}]`),
                    ),
                  ),
                });
              })(),
            }),
        ...(acquisition.lootRequirement === undefined
          ? {}
          : {
              lootRequirement: (() => {
                const path = `acquisitions[${index}].lootRequirement`;
                const requirement = normalizeLootRequirement(acquisition.lootRequirement, path);
                rejectEncounterHistoryRequirements(requirement, path);
                return requirement;
              })(),
            }),
      }),
    ),
    'acquisitions',
    (acquisition) => acquisition.gameName,
    'gameName',
  );
}

/** Resources some declared pickup grants. */
export function grantedResourceKeys(
  acquisitions: CatalogCollection<ConcreteAcquisitionDeclaration>,
): ReadonlySet<string> {
  return new Set(
    acquisitions.values.flatMap((acquisition) => Object.keys(acquisition.resourceGrant ?? {})),
  );
}

/** A trait's resource bonus must scale a resource some declared pickup grants. */
export function validateResourceRewardBonuses(
  acquisitions: CatalogCollection<ConcreteAcquisitionDeclaration>,
  traits: CatalogCollection<TraitDeclaration>,
): void {
  const granted = grantedResourceKeys(acquisitions);
  for (const trait of traits.values)
    for (const resource of Object.keys(trait.resourceRewardBonus ?? {}))
      if (!granted.has(resource))
        fail(
          `traits.${trait.key}.resourceRewardBonus.${resource}`,
          'no declared pickup grants this resource',
        );
}

export function validateFixedAcquisitionTraitGrants(
  acquisitions: CatalogCollection<ConcreteAcquisitionDeclaration>,
  traits: CatalogCollection<TraitDeclaration>,
): void {
  for (const acquisition of acquisitions.values) {
    if (acquisition.gameName === 'InfernalContractBoon') {
      if (
        acquisition.grantedTraitKey !== 'InfernalContractBoon' ||
        traits.byKey.InfernalContractBoon?.rarityDomain.kind !== 'none'
      )
        fail(
          'rewards.acquisitions.InfernalContractBoon',
          'must grant the rarityless contract trait',
        );
    } else if (acquisition.grantedTraitKey !== undefined) {
      fail(
        `rewards.acquisitions.${acquisition.gameName}.grantedTraitKey`,
        'fixed acquisition trait grants are reserved for Infernal Contract',
      );
    }
  }
}

export function normalizeRewardTypes(
  raw: readonly RawRewardTypeDeclaration[],
  domains: CatalogCollection<PayloadDomainDeclaration>,
  acquisitions: CatalogCollection<ConcreteAcquisitionDeclaration>,
): CatalogCollection<RewardTypeDeclaration> {
  const rewardTypes = raw.map((rewardType, index): RewardTypeDeclaration => {
    const path = `rewardTypes[${index}]`;
    const gameName = requireNonEmpty(rewardType.gameName, `${path}.gameName`);
    const roles = createCollection(
      rewardType.acquisitionRoles.map((role, roleIndex): AcquisitionRoleDeclaration => {
        const rolePath = `${path}.acquisitionRoles[${roleIndex}]`;
        if (
          role.blocksGoldConversion !== undefined &&
          typeof role.blocksGoldConversion !== 'boolean'
        )
          fail(`${rolePath}.blocksGoldConversion`, 'must be boolean');
        return Object.freeze({
          key: requireNonEmpty(role.key, `${rolePath}.key`),
          resolution: normalizeRoleResolution(role.resolution, `${rolePath}.resolution`),
          ...(role.traitGiverKey === undefined
            ? {}
            : { traitGiverKey: requireNonEmpty(role.traitGiverKey, `${rolePath}.traitGiverKey`) }),
          ...(role.blocksGoldConversion === true ? { blocksGoldConversion: true as const } : {}),
        });
      }),
      `${path}.acquisitionRoles`,
      (role) => role.key,
    );
    const label = requireNonEmpty(rewardType.label, `${path}.label`);
    return Object.freeze({
      gameName,
      label,
      ...optionalShortLabel(rewardType.shortLabel, label, `${path}.shortLabel`),
      ...(rewardType.payloadDomain === undefined
        ? {}
        : { payloadDomain: requireNonEmpty(rewardType.payloadDomain, `${path}.payloadDomain`) }),
      ...(rewardType.sourceSupport === undefined
        ? {}
        : {
            sourceSupport: requireClosedValue(
              rewardType.sourceSupport,
              SOURCE_SUPPORT_POLICIES,
              `${path}.sourceSupport`,
            ),
          }),
      ...(rewardType.sourceResolution === undefined
        ? {}
        : {
            sourceResolution: normalizeSourceResolution(
              rewardType.sourceResolution,
              `${path}.sourceResolution`,
            ),
          }),
      offerProjection: requireClosedValue(
        rewardType.offerProjection ?? 'none',
        OFFER_PROJECTIONS,
        `${path}.offerProjection`,
      ),
      acquisitionRoles: roles,
      ...(rewardType.blocksDoorReroll === undefined
        ? {}
        : (rewardType.blocksDoorReroll as unknown) === true
          ? { blocksDoorReroll: true as const }
          : fail(`${path}.blocksDoorReroll`, 'must be true when declared')),
      ...(rewardType.screenReroll === undefined
        ? {}
        : (rewardType.screenReroll as unknown) === true
          ? { screenReroll: true as const }
          : fail(`${path}.screenReroll`, 'must be true when declared')),
    });
  });
  const collection = createCollection(
    rewardTypes,
    'rewardTypes',
    (rewardType) => rewardType.gameName,
    'gameName',
  );
  const goldConversionBlockers = collection.values.flatMap((rewardType) =>
    rewardType.acquisitionRoles.values
      .filter((role) => role.blocksGoldConversion === true)
      .map((role) => `${rewardType.gameName}.${role.key}`),
  );
  if (
    goldConversionBlockers.length !== 1 ||
    goldConversionBlockers[0] !== 'BlindBoxLoot.hiddenSource'
  )
    fail(
      'rewardTypes',
      'must declare BlindBoxLoot.hiddenSource as the exact Time Piece role blocker',
    );
  for (const rewardType of collection.values) {
    const path = `rewardTypes.${rewardType.gameName}`;
    const domain =
      rewardType.payloadDomain === undefined ? undefined : domains.byKey[rewardType.payloadDomain];
    if (rewardType.payloadDomain !== undefined && domain === undefined)
      fail(`${path}.payloadDomain`, `unknown payload domain ${rewardType.payloadDomain}`);
    if ((rewardType.sourceSupport === undefined) !== (rewardType.sourceResolution === undefined))
      fail(path, 'sourceSupport and sourceResolution must be declared together');
    if (domain !== undefined && rewardType.sourceSupport === undefined)
      fail(`${path}.sourceSupport`, 'is required by a source-bearing payload domain');
    if (rewardType.sourceSupport !== undefined && domain === undefined)
      fail(`${path}.sourceSupport`, 'requires a payload domain');
    if (isOrdinarySourcePolicy(rewardType.sourceSupport) && domain?.kind !== 'oneOf')
      fail(`${path}.sourceSupport`, 'ordinary source policies require a oneOf payload domain');
    if (rewardType.sourceSupport === 'devotionAcquiredPair' && domain?.kind !== 'distinctPair')
      fail(
        `${path}.sourceSupport`,
        'Devotion source policy requires a distinctPair payload domain',
      );
    if (rewardType.sourceResolution?.kind === 'acquisitionRole') {
      const sourceRole = rewardType.acquisitionRoles.byKey[rewardType.sourceResolution.role];
      if (sourceRole === undefined)
        fail(`${path}.sourceResolution.role`, 'must reference a declared acquisition role');
      if (sourceRole.resolution.kind !== 'payloadSource')
        fail(`${path}.sourceResolution.role`, 'must reference a payloadSource acquisition role');
    }
    for (const role of rewardType.acquisitionRoles.values) {
      const rolePath = `${path}.acquisitionRoles.${role.key}.resolution`;
      if (role.resolution.kind === 'self') {
        const acquisition = acquisitions.byKey[rewardType.gameName];
        if (acquisition?.kind !== role.resolution.acquisitionKind)
          fail(rolePath, 'self role must reference a matching concrete acquisition');
      } else if (role.resolution.kind === 'fixed') {
        const acquisition = acquisitions.byKey[role.resolution.acquisition.gameName];
        if (acquisition?.kind !== role.resolution.acquisition.kind)
          fail(rolePath, 'fixed role must reference a matching concrete acquisition');
      } else if (domain === undefined) {
        fail(rolePath, `${role.resolution.kind} role requires a payload domain`);
      } else if ((domain.kind === 'oneOf') !== (role.resolution.kind === 'payloadSource')) {
        fail(rolePath, `${role.resolution.kind} is incompatible with payload domain ${domain.key}`);
      } else {
        if (role.resolution.kind === 'pairRemainder') {
          // The remainder names the two member roles, one per pair position.
          const members = role.resolution.of.map(
            (key) => rewardType.acquisitionRoles.byKey[key]?.resolution,
          );
          if (
            members.some((member) => member?.kind !== 'pairMember') ||
            new Set(members.map((member) => (member?.kind === 'pairMember' ? member.index : -1)))
              .size !== 2
          )
            fail(`${rolePath}.of`, "must name the reward type's two pairMember roles");
        }
        const acquisitionKind = role.resolution.acquisitionKind;
        const valueDomain = domain.kind === 'oneOf' ? domain : domains.byKey[domain.valueDomain];
        if (
          valueDomain?.kind !== 'oneOf' ||
          valueDomain.values.some((source) => acquisitions.byKey[source]?.kind !== acquisitionKind)
        )
          fail(rolePath, 'payload source domain must resolve matching concrete acquisitions');
      }
    }
  }
  const ordinaryTypes = collection.values.filter((rewardType) =>
    isOrdinarySourcePolicy(rewardType.sourceSupport),
  );
  const ordinaryDomain = ordinaryTypes[0]?.payloadDomain;
  if (ordinaryDomain === undefined)
    fail('rewardTypes', 'must declare at least one ordinary-source policy');
  for (const rewardType of ordinaryTypes)
    if (rewardType.payloadDomain !== ordinaryDomain)
      fail(
        `rewardTypes.${rewardType.gameName}.payloadDomain`,
        `ordinary-source policies must share ${ordinaryDomain}`,
      );
  for (const rewardType of collection.values) {
    if (rewardType.sourceSupport !== 'devotionAcquiredPair') continue;
    const pairDomain =
      rewardType.payloadDomain === undefined ? undefined : domains.byKey[rewardType.payloadDomain];
    if (pairDomain?.kind !== 'distinctPair' || pairDomain.valueDomain !== ordinaryDomain)
      fail(
        `rewardTypes.${rewardType.gameName}.payloadDomain`,
        `Devotion source policy must use the ordinary-source domain ${ordinaryDomain}`,
      );
  }
  // A pair's remainder role reads its static pickup facts before the pick decides its god.
  for (const domain of domains.values) {
    if (domain.kind !== 'distinctPair') continue;
    const values = domains.byKey[domain.valueDomain];
    if (values?.kind !== 'oneOf') continue;
    const facts = (gameName: string) => {
      const acquisition = acquisitions.byKey[gameName];
      return JSON.stringify([
        acquisition?.kind,
        acquisition?.historyProjection,
        acquisition?.canDuplicate,
        acquisition?.artificerConversionEligible,
        acquisition?.goldConversionEligible,
        acquisition?.pickupEffect,
        acquisition?.pathPointGrant,
        acquisition?.resourceGrant,
      ]);
    };
    if (new Set(values.values.map(facts)).size > 1)
      fail(`payloadDomains.${domain.key}`, 'pair gods must share their static pickup facts');
  }
  const ordinaryDomainDeclaration = domains.byKey[ordinaryDomain];
  const ordinarySources =
    ordinaryDomainDeclaration?.kind === 'oneOf' ? ordinaryDomainDeclaration.values : [];
  const resourceKeys = grantedResourceKeys(acquisitions);
  for (const acquisition of acquisitions.values) {
    if (acquisition.lootRequirement === undefined) continue;
    const path = `acquisitions.${acquisition.gameName}.lootRequirement`;
    if (!ordinarySources.includes(acquisition.gameName))
      fail(path, 'loot requirements gate only ordinary god sources');
    validateRequirementReferences(
      acquisition.lootRequirement,
      collection,
      path,
      resourceKeys,
      ordinarySources,
    );
  }
  return collection;
}
