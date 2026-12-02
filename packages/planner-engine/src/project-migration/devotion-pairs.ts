/**
 * Schema 105 stores a Trial's two gods as one unordered pair and names its
 * pickups structurally: each god's entry pickup by its place in the pair
 * (`lootA`, `lootB`) and the after-combat pickup as the god that remains
 * (`remainingGod`). A schema 104 plan stored the order it played them in:
 * `chosenSource`, taken before combat, then `spurnedSource`, after it.
 *
 * The lift keeps every pick and outcome: the pair keeps that order, so the
 * god taken first is `lootA`, and its entry row, screen and disposition move
 * to `lootA`; the after-combat ones to `remainingGod`. The entry pickup of the
 * other god, never taken, gets no screen and a normal disposition. Those role
 * names are a Trial's alone, so every stored reference to them (rows, role
 * maps, Sea Star and Artificer site keys, encoded trait-offer addresses) is
 * renamed where it stands. A Trial's stored row content names its pair in
 * sorted order.
 */

type RawRecord = Record<string, unknown>;

const RENAMED_ROLES = Object.freeze([
  ['chosenSource', 'lootA'],
  ['spurnedSource', 'remainingGod'],
] as const);

const TAKEN_ROLE = 'lootA';
const NEVER_TAKEN_ROLE = 'lootB';
const REMAINING_ROLE = 'remainingGod';

function rawRecord(value: unknown): RawRecord | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : undefined;
}

/** Applies `visit` to every object in the value, children first. */
function mapObjects(value: unknown, visit: (record: RawRecord) => RawRecord): unknown {
  if (Array.isArray(value)) return value.map((entry) => mapObjects(entry, visit));
  const record = rawRecord(value);
  if (record === undefined) return value;
  return visit(
    Object.fromEntries(
      Object.entries(record).map(([key, entry]) => [key, mapObjects(entry, visit)]),
    ),
  );
}

function liftPayload(record: RawRecord): RawRecord {
  if (
    record.kind !== 'DevotionPair' ||
    !Object.hasOwn(record, 'chosenSource') ||
    !Object.hasOwn(record, 'spurnedSource')
  )
    return record;
  const { chosenSource, spurnedSource, ...rest } = record;
  return { ...rest, gods: [chosenSource, spurnedSource] };
}

function renameRoleTokens(text: string): string {
  return RENAMED_ROLES.reduce(
    (result, [from, to]) => result.replace(new RegExp(`(?<![A-Za-z])${from}(?![A-Za-z])`, 'g'), to),
    text,
  );
}

/** A Trial's role maps gain the entry pickup of its god never taken: no screen, a normal disposition. */
function addNeverTakenRole(record: RawRecord): RawRecord {
  let next = record;
  for (const [key, value] of [
    ['traitOffersByAcquisitionRole', null],
    ['dispositionByAcquisitionRole', { kind: 'normal' }],
  ] as const) {
    const map = rawRecord(next[key]);
    if (
      map === undefined ||
      !Object.hasOwn(map, TAKEN_ROLE) ||
      !Object.hasOwn(map, REMAINING_ROLE) ||
      Object.hasOwn(map, NEVER_TAKEN_ROLE)
    )
      continue;
    const { [TAKEN_ROLE]: taken, ...rest } = map;
    next = { ...next, [key]: { [TAKEN_ROLE]: taken, [NEVER_TAKEN_ROLE]: value, ...rest } };
  }
  return next;
}

/** A row's content names a Trial's pair, its last two entries, in sorted order. */
function sortPairContent(record: RawRecord): RawRecord {
  const content = record.content;
  if (!Array.isArray(content) || content.length < 3) return record;
  const [type, first, second] = content.slice(-3);
  if (type !== 'Devotion' || typeof first !== 'string' || typeof second !== 'string') return record;
  return first <= second
    ? record
    : { ...record, content: [...content.slice(0, -2), second, first] };
}

/** The schema 104 -> 105 lift of a raw plan's Trials; any other state is left as it is. */
export function liftDevotionPairs(document: unknown): unknown {
  const paired = mapObjects(document, liftPayload);
  const renamed = JSON.parse(renameRoleTokens(JSON.stringify(paired))) as unknown;
  return mapObjects(renamed, (record) => sortPairContent(addNeverTakenRole(record)));
}
