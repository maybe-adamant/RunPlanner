import type { Catalog } from '../catalog-schema';
import { parseProjectDocument } from '../authored-project/codec';
import { createBiomeAddress, createOccurrenceAddress } from '../authored-project/addresses';
import type { OccurrenceAddress } from '../authored-project/addresses';
import {
  discardRetainedHermesShrineDelivery,
  HERMES_SHRINE_DELIVERY_SITE_KEY,
  parseHermesShrineDeliveryEntryKey,
  unplaceHermesShrineDeliveriesFromSource,
} from '../authored-project/hermes-shrine-delivery';
import type { OccurrenceId, ProjectDocument } from '../authored-project/model';
import {
  hermesShrineAnchorFree,
  roomObjectAnchorIds,
  type RoomAnchorObjectLeaves,
} from '../authored-project/room-layout';

type RawRecord = Record<string, unknown>;

function rawRecord(value: unknown): RawRecord | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : undefined;
}

/** The rows a Shrine without its object cannot keep in its own room. */
function isShrineSaleRow(action: unknown, source: OccurrenceAddress): boolean {
  const reference = rawRecord(action);
  if (
    reference?.kind === 'purchaseHermesShrineOffer' ||
    reference?.kind === 'rushHermesShrineOffer'
  )
    return true;
  if (
    reference?.kind !== 'interactAcquisitionEntry' ||
    reference.siteKey !== HERMES_SHRINE_DELIVERY_SITE_KEY ||
    typeof reference.entryKey !== 'string'
  )
    return false;
  return isFrom(parseHermesShrineDeliveryEntryKey(reference.entryKey), source);
}

function isFrom(
  parsed: ReturnType<typeof parseHermesShrineDeliveryEntryKey>,
  source: OccurrenceAddress,
): boolean {
  return (
    parsed?.routeKey === source.routeKey &&
    parsed.biomeKey === source.biomeKey &&
    parsed.sourceOccurrenceId === source.occurrenceId
  );
}

/**
 * The occurrence with its Shrine off an anchor its room no longer lists: back
 * to blank where an anchor is free for it, else on None, its own sale rows
 * gone. Undefined when its Shrine stands on a listed anchor or has none.
 */
function releasedOccurrence(
  catalog: Catalog,
  occurrence: RawRecord,
  routeKey: string,
  source: OccurrenceAddress,
): { readonly occurrence: RawRecord; readonly objectless: boolean } | undefined {
  const shrine = rawRecord(occurrence.hermesShrine);
  const room =
    typeof occurrence.gameName === 'string' ? catalog.rooms.byKey[occurrence.gameName] : undefined;
  if (shrine === undefined || room === undefined || typeof shrine.anchorId !== 'number')
    return undefined;
  if (roomObjectAnchorIds(room).includes(shrine.anchorId)) return undefined;
  const { anchorId: _lost, ...blank } = shrine;
  void _lost;
  const leaves = { ...occurrence, hermesShrine: blank } as unknown as RoomAnchorObjectLeaves;
  if (hermesShrineAnchorFree(catalog, leaves, routeKey))
    return { occurrence: { ...occurrence, hermesShrine: blank }, objectless: false };
  const roomActions = rawRecord(occurrence.roomActions);
  const order = roomActions?.order;
  return {
    occurrence: {
      ...occurrence,
      hermesShrine: { ...blank, anchorId: 'none' },
      ...(roomActions === undefined || !Array.isArray(order)
        ? {}
        : {
            roomActions: {
              ...roomActions,
              order: order.filter((action) => !isShrineSaleRow(action, source)),
            },
          }),
    },
    objectless: true,
  };
}

/** Every delivery a source Shrine sold, retained or placed, by entry key and host. */
function deliveriesFrom(
  project: ProjectDocument,
  source: OccurrenceAddress,
): readonly { readonly entryKey: string; readonly host: OccurrenceAddress }[] {
  const route = project.route;
  return route.biomes.flatMap((biome) =>
    (biome.topology?.occurrences ?? []).flatMap((occurrence) =>
      Object.keys(
        occurrence.acquisitionSites?.[HERMES_SHRINE_DELIVERY_SITE_KEY]?.pickupEntries ?? {},
      )
        .filter((entryKey) => isFrom(parseHermesShrineDeliveryEntryKey(entryKey), source))
        .map((entryKey) => ({
          entryKey,
          host: createOccurrenceAddress(
            createBiomeAddress(route.routeKey, biome.biomeKey),
            occurrence.occurrenceId,
          ),
        })),
    ),
  );
}

/**
 * A plan saved before 105.1 can stand a Shrine on an anchor its room no longer
 * lists (P_Reprieve01's, where the game never places one). The Shrine stays:
 * blank where another anchor is free for it, else on None, selling nothing, so
 * its purchases go with every delivery they made and the choices taken from
 * them. Any other plan passes unchanged; one that still does not decode is left
 * for strict decoding to reject.
 */
export function standShrinesOffLostAnchors(raw: unknown, catalog: Catalog): unknown {
  const document = rawRecord(raw);
  const route = rawRecord(document?.route);
  const routeKey = route?.routeKey;
  const biomes = route?.biomes;
  if (document === undefined || route === undefined || typeof routeKey !== 'string') return raw;
  if (!Array.isArray(biomes)) return raw;
  const objectlessSources: OccurrenceAddress[] = [];
  let changed = false;
  const nextBiomes = biomes.map((biome) => {
    const record = rawRecord(biome);
    const topology = rawRecord(record?.topology);
    const occurrences = topology?.occurrences;
    if (
      record === undefined ||
      typeof record.biomeKey !== 'string' ||
      topology === undefined ||
      !Array.isArray(occurrences)
    )
      return biome;
    const biomeAddress = createBiomeAddress(routeKey, record.biomeKey);
    return {
      ...record,
      topology: {
        ...topology,
        occurrences: occurrences.map((value) => {
          const occurrence = rawRecord(value);
          if (occurrence === undefined || typeof occurrence.occurrenceId !== 'string') return value;
          const source = createOccurrenceAddress(
            biomeAddress,
            occurrence.occurrenceId as OccurrenceId,
          );
          const released = releasedOccurrence(catalog, occurrence, routeKey, source);
          if (released === undefined) return value;
          changed = true;
          if (released.objectless) objectlessSources.push(source);
          return released.occurrence;
        }),
      },
    };
  });
  if (!changed) return raw;
  const released = { ...document, route: { ...route, biomes: nextBiomes } };
  if (objectlessSources.length === 0) return released;
  let project: ProjectDocument;
  try {
    project = parseProjectDocument(JSON.stringify(released), catalog);
  } catch {
    return released;
  }
  for (const source of objectlessSources) {
    project = unplaceHermesShrineDeliveriesFromSource(project, source);
    for (const { entryKey, host } of deliveriesFrom(project, source))
      project = discardRetainedHermesShrineDelivery(catalog, project, entryKey, host);
  }
  return project;
}
