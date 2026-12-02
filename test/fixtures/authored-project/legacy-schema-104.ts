type Json = Record<string, unknown>;

function record(value: unknown): Json | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : undefined;
}

/** Each object of the value, children first, as `visit` leaves it. */
function mapObjects(value: unknown, visit: (object: Json) => Json): unknown {
  if (Array.isArray(value)) return value.map((entry) => mapObjects(entry, visit));
  const object = record(value);
  if (object === undefined) return value;
  return visit(
    Object.fromEntries(
      Object.entries(object).map(([key, entry]) => [key, mapObjects(entry, visit)]),
    ),
  );
}

/**
 * A Trial in its schema-104 shape, read with the god its Timeline takes
 * first: the pair as `chosenSource` then `spurnedSource`, the taken pickup as
 * `chosenSource` and the after-combat one as `spurnedSource`, no pickup for
 * the god never taken, and its row content naming the pair in that order.
 * Only a Trial whose `lootA` is the god taken, as every saved 104 plan's is
 * after its lift, reads back.
 */
function legacyTrial(object: Json): Json {
  const payload = record(object.payload);
  let next = object;
  if (payload?.kind === 'DevotionPair' && Array.isArray(payload.gods)) {
    const [chosenSource, spurnedSource] = payload.gods as string[];
    next = { ...next, payload: { kind: 'DevotionPair', chosenSource, spurnedSource } };
  }
  for (const key of ['traitOffersByAcquisitionRole', 'dispositionByAcquisitionRole']) {
    const map = record(next[key]);
    if (map === undefined || !Object.hasOwn(map, 'lootB')) continue;
    const { lootB: _neverTaken, ...rest } = map;
    void _neverTaken;
    next = { ...next, [key]: rest };
  }
  return next;
}

/** A row's content names a Trial's pair in the order its payload stores it. */
function legacyContent(object: Json, pairs: ReadonlyMap<string, readonly string[]>): Json {
  const content = object.content;
  if (!Array.isArray(content) || content.at(-3) !== 'Devotion') return object;
  const tail = [content.at(-2), content.at(-1)].sort().join('\u0000');
  const ordered = pairs.get(tail);
  return ordered === undefined
    ? object
    : { ...object, content: [...content.slice(0, -2), ...ordered] };
}

/**
 * A current document body in its schema-104 shape, for tests that relabel a
 * checkpoint as a plan saved under 104.
 */
export function legacySchema104Body<T>(document: T): T {
  const pairs = new Map<string, readonly string[]>();
  mapObjects(document, (object) => {
    const payload = record(object.payload);
    if (payload?.kind === 'DevotionPair' && Array.isArray(payload.gods)) {
      const gods = payload.gods as string[];
      pairs.set([...gods].sort().join('\u0000'), gods);
    }
    return object;
  });
  const legacy = mapObjects(document, (object) => legacyContent(legacyTrial(object), pairs));
  return JSON.parse(
    JSON.stringify(legacy)
      .replace(/(?<![A-Za-z])lootA(?![A-Za-z])/g, 'chosenSource')
      .replace(/(?<![A-Za-z])remainingGod(?![A-Za-z])/g, 'spurnedSource'),
  ) as T;
}
