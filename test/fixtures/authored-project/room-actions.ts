import type { Catalog } from '@run-planner/engine/catalog-schema';
import {
  applyProjectCommand,
  createBiomeAddress,
  createAcquisitionEntryAddress,
  createLevelResolutionAddress,
  createOccurrenceAddress,
  createRoomActionAddress,
  createShopOfferAddress,
  createTraitOfferAddress,
  decodeProjectDocument,
  encodeProjectDocument,
  parseProjectDocument,
  roomActionDomainForOccurrence,
  roomActionKey,
  scheduleRequiredRoomActions,
  seaStarDuplicateSiteKey,
  SEA_STAR_DUPLICATE_ENTRY_KEY,
  structurallyActiveOccurrenceIds,
  type AcquisitionRoleAddress,
  type AuthoredRewardState,
  type ProjectDocument,
  type RoomOccurrence,
  type RoomActionReference,
} from '@run-planner/engine/authored-project';
import {
  artificerAcquisitionSite,
  artificerReplacementEntryKey,
} from '@run-planner/engine/authored-project';

/** Test-only aggregate adapter over the closed Room Action membership commands. */
export function replaceTestRoomActionOrder(
  initial: ProjectDocument,
  catalog: Catalog,
  biome: ReturnType<typeof createBiomeAddress>,
  occurrenceId: RoomOccurrence['occurrenceId'],
  references: readonly RoomActionReference[],
): ProjectDocument {
  let document = initial;
  const occurrence = initial.route.biomes
    .find((candidate) => candidate.biomeKey === biome.biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
  if (occurrence === undefined) throw new Error('test room-action occurrence is missing');
  const requestedKeys = references.map(roomActionKey);
  if (new Set(requestedKeys).size !== requestedKeys.length) {
    throw new Error('test room-action order contains duplicate references');
  }
  const topology = initial.route.biomes.find(
    (candidate) => candidate.biomeKey === biome.biomeKey,
  )?.topology;
  const domain = roomActionDomainForOccurrence(initial, catalog, biome, occurrenceId)?.domain;
  if (topology === null || topology === undefined || domain === undefined) {
    throw new Error('test room-action domain is missing');
  }
  if (structurallyActiveOccurrenceIds(topology).has(occurrenceId)) {
    // One pickup of a choice (a Trial's two gods) stands for all of them.
    const answered = new Set(
      domain.contributions.flatMap((entry) =>
        entry.choiceGroup !== undefined && requestedKeys.includes(roomActionKey(entry.reference))
          ? [entry.choiceGroup]
          : [],
      ),
    );
    const requiredKeys = new Set(
      domain.contributions.flatMap((entry) =>
        entry.participation === 'required' &&
        (entry.choiceGroup === undefined || !answered.has(entry.choiceGroup))
          ? [roomActionKey(entry.reference)]
          : [],
      ),
    );
    const omitted = [...requiredKeys].filter((key) => !requestedKeys.includes(key));
    if (omitted.length > 0) {
      throw new Error(
        `test room-action order omits active required references ${omitted.join(', ')}`,
      );
    }
  }
  if (
    occurrence.roomActions.order.length === references.length &&
    occurrence.roomActions.order.every(
      (reference, index) => roomActionKey(reference) === roomActionKey(references[index]!),
    )
  ) {
    return initial;
  }
  const requestedSet = new Set(requestedKeys);
  for (const reference of [...occurrence.roomActions.order].reverse()) {
    if (requestedSet.has(roomActionKey(reference))) continue;
    document = applyProjectCommand(
      document,
      catalog,
      reference.kind === 'interactShopOffer'
        ? {
            kind: 'ReplaceShopPurchaseParticipation',
            offer: createShopOfferAddress(biome, occurrenceId, reference.offerKey),
            purchased: false,
          }
        : {
            kind: 'RemoveRoomAction',
            action: createRoomActionAddress(biome, occurrenceId, roomActionKey(reference)),
          },
    );
  }
  const currentOccurrence = () =>
    document.route.biomes
      .find((candidate) => candidate.biomeKey === biome.biomeKey)
      ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrenceId);
  for (const reference of references) {
    const current = currentOccurrence();
    if (
      current?.roomActions.order.some(
        (candidate) => roomActionKey(candidate) === roomActionKey(reference),
      )
    ) {
      continue;
    }
    const required = domain.contributions.some(
      (entry) =>
        entry.participation === 'required' &&
        roomActionKey(entry.reference) === roomActionKey(reference),
    );
    const index = required
      ? scheduleRequiredRoomActions({
          catalog,
          domain,
          order: current?.roomActions.order ?? [],
          requiredKeys: new Set([roomActionKey(reference)]),
        }).findIndex((candidate) => roomActionKey(candidate) === roomActionKey(reference))
      : (current?.roomActions.order.length ?? 0);
    document = applyProjectCommand(
      document,
      catalog,
      reference.kind === 'interactShopOffer'
        ? {
            kind: 'ReplaceShopPurchaseParticipation',
            offer: createShopOfferAddress(biome, occurrenceId, reference.offerKey),
            purchased: true,
          }
        : {
            kind: 'InsertRoomAction',
            action: createRoomActionAddress(biome, occurrenceId, roomActionKey(reference)),
            reference,
            index,
          },
    );
  }
  for (const [toIndex, reference] of references.entries()) {
    const current = currentOccurrence();
    const fromIndex = current?.roomActions.order.findIndex(
      (candidate) => roomActionKey(candidate) === roomActionKey(reference),
    );
    if (fromIndex === undefined || fromIndex < 0) {
      throw new Error(`test room-action ${roomActionKey(reference)} was not inserted`);
    }
    if (fromIndex === toIndex) continue;
    document = applyProjectCommand(document, catalog, {
      kind: 'MoveRoomAction',
      action: createRoomActionAddress(biome, occurrenceId, roomActionKey(reference)),
      toIndex,
    });
  }
  return document;
}

/** Apply an explicit test-owned transformation to one occurrence's semantic Room Action references. */
export function editTestRoomActionOrder(
  initial: ProjectDocument,
  catalog: Catalog,
  owner: ReturnType<typeof createOccurrenceAddress>,
  edit: (order: readonly RoomActionReference[]) => readonly RoomActionReference[],
): ProjectDocument {
  const biome = createBiomeAddress(owner.routeKey, owner.biomeKey);
  const occurrence = initial.route.biomes
    .find((candidate) => candidate.biomeKey === owner.biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === owner.occurrenceId);
  if (occurrence === undefined) throw new Error('test room-action occurrence is missing');
  return replaceTestRoomActionOrder(
    initial,
    catalog,
    biome,
    owner.occurrenceId,
    edit(occurrence.roomActions.order),
  );
}

/** Select the exact Shop-offer interaction actions that participate in a test. */
export function replaceTestShopOfferActions(
  initial: ProjectDocument,
  catalog: Catalog,
  owner: ReturnType<typeof createOccurrenceAddress>,
  offerKeys: readonly string[],
): ProjectDocument {
  return editTestRoomActionOrder(initial, catalog, owner, (order) => [
    ...order.filter((reference) => reference.kind !== 'interactShopOffer'),
    ...offerKeys.map((offerKey) => ({ kind: 'interactShopOffer' as const, offerKey })),
  ]);
}

/**
 * Saves a Time Piece or Artificer disposition the pickup's acquisition
 * declares no conversion for, as plans saved before the command refused it
 * still hold: the command runs against a catalog declaring that conversion,
 * and the result must load unchanged under the real catalog.
 */
export function retainTestAcquisitionDisposition(
  initial: ProjectDocument,
  catalog: Catalog,
  acquisition: AcquisitionRoleAddress,
  kind: 'timePiece' | 'artificer',
): ProjectDocument {
  const retained = applyProjectCommand(initial, conversionDeclared(catalog, kind), {
    kind: 'ReplaceAcquisitionDisposition',
    acquisition,
    value: { kind },
  });
  const loaded = decodeProjectDocument(JSON.parse(encodeProjectDocument(retained)), catalog);
  if (canonicalJson(loaded) !== canonicalJson(retained)) {
    throw new Error(
      `retained ${kind} disposition does not load as saved under the real catalog; edit the encoded save instead`,
    );
  }
  return retained;
}

/** A plain value's JSON with its object keys sorted, so field order never decides equality. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry !== null && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.entries(entry as Record<string, unknown>).sort(([left], [right]) =>
            left < right ? -1 : left > right ? 1 : 0,
          ),
        )
      : entry,
  );
}

const declaringConversion = {
  timePiece: new WeakMap<Catalog, Catalog>(),
  artificer: new WeakMap<Catalog, Catalog>(),
};

function conversionDeclared(catalog: Catalog, kind: 'timePiece' | 'artificer'): Catalog {
  const cache = declaringConversion[kind];
  const cached = cache.get(catalog);
  if (cached !== undefined) return cached;
  const rewards = catalog.rewards;
  const declared: Catalog = {
    ...catalog,
    rewards: {
      ...rewards,
      acquisitions: mapCollection(rewards.acquisitions, (acquisition) =>
        kind === 'timePiece'
          ? { ...acquisition, goldConversionEligible: true }
          : { ...acquisition, artificerConversionEligible: true },
      ),
    },
  };
  cache.set(catalog, declared);
  return declared;
}

function mapCollection<T extends object>(
  collection: { readonly values: readonly T[]; readonly byKey: Readonly<Record<string, T>> },
  map: (value: T) => T,
): { readonly values: readonly T[]; readonly byKey: Readonly<Record<string, T>> } {
  const mapped = new Map(collection.values.map((value) => [value, map(value)]));
  return {
    values: collection.values.map((value) => mapped.get(value)!),
    byKey: Object.fromEntries(
      Object.entries(collection.byKey).map(([key, value]) => [
        key,
        mapped.get(value) ?? map(value),
      ]),
    ),
  };
}

/** Test-only authoring adapter for the intent/source-produced/pickup split. */
export function authorTestArtificerReplacement(
  initial: ProjectDocument,
  catalog: Catalog,
  acquisition: AcquisitionRoleAddress,
  replacement: AuthoredRewardState,
): ProjectDocument {
  const converted = applyProjectCommand(initial, catalog, {
    kind: 'ReplaceAcquisitionDisposition',
    acquisition,
    value: { kind: 'artificer' },
  });
  return authorReplacementAfterConversion(converted, catalog, acquisition, replacement);
}

/**
 * Authors an Artificer replacement for a source whose acquisition declares no
 * Artificer, as a saved plan may hold.
 */
export function authorRetainedTestArtificerReplacement(
  initial: ProjectDocument,
  catalog: Catalog,
  acquisition: AcquisitionRoleAddress,
  replacement: AuthoredRewardState,
): ProjectDocument {
  const converted = retainTestAcquisitionDisposition(initial, catalog, acquisition, 'artificer');
  return authorReplacementAfterConversion(converted, catalog, acquisition, replacement);
}

function authorReplacementAfterConversion(
  converted: ProjectDocument,
  catalog: Catalog,
  acquisition: AcquisitionRoleAddress,
  replacement: AuthoredRewardState,
): ProjectDocument {
  const source = acquisition.owner;
  const occurrenceId = (() => {
    switch (source.kind) {
      case 'acquisitionEntry':
        return source.site.owner.kind === 'occurrence' ? source.site.owner.occurrenceId : undefined;
      case 'encounterPhase':
        return source.owner.occurrenceId;
      case 'gorgonPhase':
        return source.encounter.owner.occurrenceId;
      case 'incomingReward':
      case 'localReward':
      case 'rewardWheelOffer':
      case 'shopOffer':
        return source.occurrenceId;
    }
  })();
  if (occurrenceId === undefined) throw new Error('test Artificer source is not occurrence-owned');
  const occurrence = createOccurrenceAddress(
    createBiomeAddress(acquisition.routeKey, acquisition.biomeKey),
    occurrenceId,
  );
  let document = converted;
  const site = artificerAcquisitionSite(occurrence, source);
  const entry = createAcquisitionEntryAddress(
    site,
    artificerReplacementEntryKey(source, acquisition.acquisitionRole),
  );
  document = applyProjectCommand(document, catalog, {
    kind: 'ReplaceAcquisitionEntryOffer',
    entry,
    value: replacement.offer,
  });
  for (const [role, offer] of Object.entries(replacement.traitOffersByAcquisitionRole)) {
    if (offer === null) continue;
    document = applyProjectCommand(document, catalog, {
      kind: 'ReplaceTraitOffer',
      trait: createTraitOfferAddress(entry, role),
      value: offer,
    });
  }
  for (const [role, resolution] of Object.entries(
    replacement.levelResolutionsByAcquisitionRole ?? {},
  )) {
    document = applyProjectCommand(document, catalog, {
      kind: 'ReplaceLevelResolution',
      levelResolution: createLevelResolutionAddress(entry, role),
      value: resolution,
    });
  }
  return document;
}

/** Purchases one Shrine generation, or clears it, and rushes it right after when asked. */
export function purchaseTestHermesShrineOffer(
  initial: ProjectDocument,
  catalog: Catalog,
  occurrence: ReturnType<typeof createOccurrenceAddress>,
  generationKey: import('@run-planner/engine/authored-project').HermesShrineGenerationKey,
  purchase: { readonly delay: 2 | 3 | 4 | 5 | 6 | 7 | 8; readonly rushed: boolean } | null,
): ProjectDocument {
  const timed =
    purchase === null
      ? initial
      : applyProjectCommand(initial, catalog, {
          kind: 'SetHermesShrineOfferDelay',
          occurrence,
          generationKey,
          delay: purchase.delay,
        });
  const purchased = applyProjectCommand(timed, catalog, {
    kind: 'SetHermesShrinePurchase',
    occurrence,
    generationKey,
    purchased: purchase !== null,
  });
  if (purchase === null) return purchased;
  return applyProjectCommand(purchased, catalog, {
    kind: 'SetHermesShrineRush',
    occurrence,
    generationKey,
    rushed: purchase.rushed,
  });
}

/** The room-action address of one Shrine generation's purchase. */
export function testHermesShrinePurchaseAction(
  occurrence: ReturnType<typeof createOccurrenceAddress>,
  generationKey: import('@run-planner/engine/authored-project').HermesShrineGenerationKey,
) {
  return createRoomActionAddress(
    createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
    occurrence.occurrenceId,
    roomActionKey({ kind: 'purchaseHermesShrineOffer', generationKey }),
  );
}

/** The room-action address of one Shrine generation's rush. */
export function testHermesShrineRushAction(
  occurrence: ReturnType<typeof createOccurrenceAddress>,
  generationKey: import('@run-planner/engine/authored-project').HermesShrineGenerationKey,
) {
  return createRoomActionAddress(
    createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
    occurrence.occurrenceId,
    roomActionKey({ kind: 'rushHermesShrineOffer', generationKey }),
  );
}

/**
 * Places each structurally active room's unplaced required rows at the
 * engine's deterministic schedule, for fixtures that compose a biome's
 * history directly rather than through the walk.
 */
export function scheduleTestRequiredRoomActions(
  initial: ProjectDocument,
  catalog: Catalog,
  biome: ReturnType<typeof createBiomeAddress>,
): ProjectDocument {
  const topology = initial.route.biomes.find(
    (candidate) => candidate.biomeKey === biome.biomeKey,
  )?.topology;
  if (topology === null || topology === undefined) throw new Error('test biome has no topology');
  let document = initial;
  for (const occurrenceId of structurallyActiveOccurrenceIds(topology)) {
    const located = roomActionDomainForOccurrence(document, catalog, biome, occurrenceId);
    if (located === undefined) continue;
    const order = located.occurrence.roomActions.order;
    const placed = new Set(order.map(roomActionKey));
    // Of a choice's pickups (a Trial's two gods) the test takes the first.
    const chosen = new Set<string>();
    const requiredKeys = new Set(
      located.domain.contributions.flatMap((entry) => {
        if (entry.participation !== 'required') return [];
        if (entry.choiceGroup !== undefined) {
          if (chosen.has(entry.choiceGroup)) return [];
          chosen.add(entry.choiceGroup);
        }
        return [roomActionKey(entry.reference)];
      }),
    );
    const scheduled = scheduleRequiredRoomActions({
      catalog,
      domain: located.domain,
      order,
      requiredKeys,
    });
    for (const [index, reference] of scheduled.entries()) {
      if (placed.has(roomActionKey(reference))) continue;
      document = applyProjectCommand(document, catalog, {
        kind: 'InsertRoomAction',
        action: createRoomActionAddress(biome, occurrenceId, roomActionKey(reference)),
        reference,
        index,
      });
    }
  }
  return document;
}

/**
 * Procs Sea Star on one acquisition and picks up its live duplicate where the
 * room's actions end, as the owner would.
 */
export function procTestSeaStar(
  initial: ProjectDocument,
  catalog: Catalog,
  occurrence: ReturnType<typeof createOccurrenceAddress>,
  acquisition: AcquisitionRoleAddress,
): ProjectDocument {
  const procced = applyProjectCommand(initial, catalog, {
    kind: 'ReplaceSeaStarResult',
    acquisition,
    procced: true,
  });
  const reference: RoomActionReference = {
    kind: 'interactAcquisitionEntry',
    siteKey: seaStarDuplicateSiteKey(acquisition),
    entryKey: SEA_STAR_DUPLICATE_ENTRY_KEY,
  };
  const order =
    procced.route.biomes
      .find((biome) => biome.biomeKey === occurrence.biomeKey)
      ?.topology?.occurrences.find((room) => room.occurrenceId === occurrence.occurrenceId)
      ?.roomActions.order ?? [];
  return applyProjectCommand(procced, catalog, {
    kind: 'InsertRoomAction',
    action: createRoomActionAddress(
      createBiomeAddress(occurrence.routeKey, occurrence.biomeKey),
      occurrence.occurrenceId,
      roomActionKey(reference),
    ),
    reference,
    index: order.length,
  });
}

/**
 * The plan as a save holds one occurrence edited by hand, loaded through the
 * save codec: an authored value its commands now refuse, which an older save
 * may still hold and the editor must still repair.
 */
export function loadTestSavedOccurrenceEdit(
  initial: ProjectDocument,
  catalog: Catalog,
  occurrence: ReturnType<typeof createOccurrenceAddress>,
  edit: (saved: Record<string, unknown>) => void,
): ProjectDocument {
  const saved = JSON.parse(encodeProjectDocument(initial)) as {
    readonly route: {
      readonly biomes: readonly {
        readonly biomeKey: string;
        readonly topology?: { readonly occurrences: readonly Record<string, unknown>[] };
      }[];
    };
  };
  const room = saved.route.biomes
    .find((biome) => biome.biomeKey === occurrence.biomeKey)
    ?.topology?.occurrences.find((candidate) => candidate.occurrenceId === occurrence.occurrenceId);
  if (room === undefined) throw new Error('the saved plan holds no such occurrence');
  edit(room);
  return parseProjectDocument(JSON.stringify(saved), catalog);
}

/** A Sea Star result held on a pickup its command now refuses to copy, as a save holds it. */
export function loadTestSavedSeaStarResult(
  initial: ProjectDocument,
  catalog: Catalog,
  occurrence: ReturnType<typeof createOccurrenceAddress>,
  acquisition: AcquisitionRoleAddress,
  duplicate: unknown,
): ProjectDocument {
  return loadTestSavedOccurrenceEdit(initial, catalog, occurrence, (room) => {
    room.acquisitionSites = {
      ...(room.acquisitionSites as Record<string, unknown> | undefined),
      [seaStarDuplicateSiteKey(acquisition)]: {
        pickupEntries: { [SEA_STAR_DUPLICATE_ENTRY_KEY]: duplicate },
      },
    };
  });
}
