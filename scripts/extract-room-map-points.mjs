import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import * as prettier from 'prettier';
import { runnerImport } from 'vite';

/**
 * Regenerates the catalog's room map points and orientation facts from an
 * installed Hades II:
 *
 *   npm run catalog:map-points -- [--game <install or Content dir>]
 *
 * The install defaults to $HADES2_GAME_DIR, then the default Steam path. Every
 * declared catalog room's Content/Maps/bin/<room>.thing_bin is read; exit door
 * health fountain and keepsake rack obstacle types come from ObstacleData*.lua; Well pins, Infernal Contract
 * pedestal points, Contract door points and the orientation facts (entrance side, flip chance,
 * direction flags, forced entries) come from RoomData*.lua with InheritFrom
 * resolved. Every room keeps its LootPoints, declared reward point and nearby free-spot pool;
 * story rooms their interactable NPCs, intro rooms their Eris spot, and boss and miniboss rooms
 * where their fight's lead unit stands (EncounterData*.lua). Each room's count of
 * tool-point objects per resource family goes to the catalog tests, which hold the declared
 * families to them.
 * The output is deterministic: rerunning against the same install changes nothing.
 */

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const declarationsPath = join(repositoryRoot, 'packages/hades2-catalog/src/declarations/rooms');
const mapPointsPath = join(declarationsPath, 'map-points.ts');
const orientationPath = join(declarationsPath, 'orientation.ts');
const toolPointsPath = join(
  repositoryRoot,
  'packages/hades2-catalog/test/catalog/support/room-tool-points.ts',
);
const defaultGameDirectory = '/mnt/c/Program Files (x86)/Steam/steamapps/common/Hades II';

export function parseArguments(argv, environment = process.env) {
  let game = environment.HADES2_GAME_DIR ?? defaultGameDirectory;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--game' && index + 1 < argv.length) game = argv[(index += 1)];
    else throw new Error(`Unknown or incomplete argument: ${argv[index]}`);
  }
  const content = existsSync(join(game, 'Content')) ? join(game, 'Content') : game;
  if (!existsSync(join(content, 'Maps/bin')) || !existsSync(join(content, 'Scripts')))
    throw new Error(`No Hades II Content (Maps/bin, Scripts) under ${game}`);
  return { content };
}

const printable = /^[\x20-\x7e]+$/;

/** The length-prefixed string `[0x01][u32 length][chars]` that ends exactly at `end`, if any. */
function stringEndingAt(buffer, end) {
  for (let length = 1; length <= 128; length += 1) {
    const start = end - length - 5;
    if (start < 0) return undefined;
    if (buffer[start] === 1 && buffer.readUInt32LE(start + 1) === length) {
      const text = buffer.toString('latin1', start + 5, end);
      if (printable.test(text)) return text;
    }
  }
  return undefined;
}

/**
 * The counted group list `[u32 count]` then count × `[0x01][u32 length][name]`
 * that ends exactly at `end`; exactly one count must match.
 */
function groupsEndingAt(buffer, end, file, id) {
  const names = [];
  const matches = [];
  for (let at = end; names.length < 64;) {
    const name = stringEndingAt(buffer, at);
    if (name === undefined) break;
    names.unshift(name);
    at -= name.length + 5;
    if (at >= 4 && buffer.readUInt32LE(at - 4) === names.length) matches.push([...names]);
  }
  if (matches.length !== 1)
    throw new Error(`${file}: thing ${id} has ${matches.length} readings of its group list`);
  return matches[0];
}

/**
 * Reads every placed thing of a `.thing_bin` map (magic `SGB1`, u32 version,
 * u32 thing count). Each thing is laid out as
 * `...[u32 count][groups][13 bytes][u32 id][2 bytes][f32 x][f32 y][0x01][u32 length][obstacle name]...`,
 * its groups being counted length-prefixed strings. The scan accepts a name
 * only with a group immediately before its id, and must find exactly the
 * header's thing count with unique ids.
 */
export function readThings(buffer, file) {
  if (buffer.toString('latin1', 0, 4) !== 'SGB1') throw new Error(`${file}: not an SGB1 map`);
  const count = buffer.readUInt32LE(8);
  const things = new Map();
  for (let offset = 27; offset + 5 < buffer.length; offset += 1) {
    if (buffer[offset] !== 1) continue;
    const length = buffer.readUInt32LE(offset + 1);
    if (length < 1 || length > 128 || offset + 5 + length > buffer.length) continue;
    const name = buffer.toString('latin1', offset + 5, offset + 5 + length);
    if (!printable.test(name)) continue;
    const idOffset = offset - 14;
    if (stringEndingAt(buffer, idOffset - 13) === undefined) continue;
    const id = buffer.readUInt32LE(idOffset);
    if (things.has(id)) throw new Error(`${file}: duplicate thing id ${id}`);
    things.set(id, {
      id,
      name,
      groups: groupsEndingAt(buffer, idOffset - 13, file, id),
      x: buffer.readFloatLE(offset - 8),
      y: buffer.readFloatLE(offset - 4),
    });
  }
  if (things.size !== count)
    throw new Error(`${file}: read ${things.size} things, header declares ${count}`);
  return things;
}

/**
 * Top-level entries of Lua data tables: one indent for the key, two for its
 * fields; a field whose table opens on the next line keeps its raw block text.
 */
function readLuaEntries(directory, pattern) {
  const entries = new Map();
  for (const file of readdirSync(directory)
    .filter((name) => pattern.test(name))
    .sort()) {
    const text = readFileSync(join(directory, file), 'latin1')
      .replace(/--\[\[[\s\S]*?\]\]/g, '')
      .replace(/--.*$/gm, '');
    let current;
    let block;
    for (const line of text.split(/\r?\n/)) {
      if (block !== undefined) {
        block.lines.push(line);
        if (/^(?:\t\t| {8})\},?\s*$/.test(line)) {
          current.fields.set(block.field, block.lines.join('\n'));
          block = undefined;
        }
        continue;
      }
      const key = /^(?:\t| {4})([A-Za-z_]\w*)\s*=\s*\{?\s*$/.exec(line);
      if (key !== null) {
        current = entries.get(key[1]) ?? { inheritFrom: [], fields: new Map(), file };
        entries.set(key[1], current);
        continue;
      }
      const field = /^(?:\t\t| {8})([A-Za-z_]\w*)\s*=\s*(.*?),?\s*$/.exec(line);
      if (current === undefined || field === null) continue;
      if (field[1] === 'InheritFrom')
        current.inheritFrom.push(...[...field[2].matchAll(/"([^"]+)"/g)].map((match) => match[1]));
      else if (field[2] === '' || field[2] === '{') block = { field: field[1], lines: [field[2]] };
      else current.fields.set(field[1], field[2]);
    }
  }
  return entries;
}

/**
 * A field resolved through `InheritFrom` (RunData ProcessDataInheritance): the
 * entry's own value wins over its bases, and the string "nil" erases it.
 */
function inheritedField(entries, key, field, seen = new Set()) {
  const entry = entries.get(key);
  if (entry === undefined || seen.has(key)) return undefined;
  seen.add(key);
  if (entry.fields.has(field)) {
    const value = entry.fields.get(field);
    return value === '"nil"' ? undefined : value;
  }
  const values = new Set(
    entry.inheritFrom
      .map((base) => inheritedField(entries, base, field, seen))
      .filter((value) => value !== undefined),
  );
  if (values.size > 1) throw new Error(`${key}.${field} inherits conflicting values`);
  return [...values][0];
}

function inheritsFrom(entries, key, base, seen = new Set()) {
  if (key === base) return true;
  const entry = entries.get(key);
  if (entry === undefined || seen.has(key)) return false;
  seen.add(key);
  return entry.inheritFrom.some((parent) => inheritsFrom(entries, parent, base, seen));
}

/** The object each resource family's point is spawned on (HarvestLogic.lua SetupHarvestPoints). */
const toolPointObjects = {
  Pickaxe: 'PickaxePoint',
  Exorcism: 'ExorcismPoint',
  Shovel: 'ShovelPoint',
  Fishing: 'FishingPoint',
};

const round = (value) => Math.round(value * 100) / 100 + 0;
const point = (thing) => ({ id: thing.id, x: round(thing.x), y: round(thing.y) });
// P_Reprieve01's map lists ChallengeSwitchBase 747525, but the game never places an object on it.
const objectlessAnchorIds = { P_Reprieve01: [747525] };
const byId = (left, right) => left.id - right.id;

function thingsNamed(things, name) {
  return [...things.values()].filter((thing) => thing.name === name).sort(byId);
}

// RoomDataF.lua:2909 names 486418 for F_Shop01, an id on no F map.
const absentRewardPoints = new Map([['F_Shop01', 486418]]);

/** RoomData `SpawnRewardOnId`; any other id absent from the map is an error. */
function rewardPoint(things, roomData, room) {
  const declared = inheritedField(roomData, room, 'SpawnRewardOnId');
  if (declared === undefined) return undefined;
  const id = luaNumber(declared, `${room}.SpawnRewardOnId`);
  if (absentRewardPoints.get(room) === id && !things.has(id)) return undefined;
  return declaredPoints(things, [id], room, 'reward')[0];
}

// The planner assumes a hero standing near the reward or a LootPoint, so a
// replay of the nearest-first pool never needs more than these per anchor.
const freeSpotsPerAnchor = 12;

/**
 * `SelectSurfaceItemSpawnPoint`'s pool (SurfaceShopLogic.lua:583-611): the
 * nearest points to the reward point and each LootPoint, or all where it has neither.
 */
function freeSpotPool(things, anchors) {
  const pool = [...things.values()].filter(
    (thing) =>
      thing.name === 'LootPoint' ||
      thing.name === 'FamiliarPoint' ||
      thing.groups.includes('SpawnPoints') ||
      thing.groups.includes('AltRewardSpawnPoints'),
  );
  if (anchors.length === 0) return pool.sort(byId).map(point);
  const kept = new Map();
  for (const anchor of anchors) {
    const distance = (thing) => Math.hypot(thing.x - anchor.x, thing.y - anchor.y);
    for (const thing of [...pool]
      .sort((left, right) => distance(left) - distance(right) || left.id - right.id)
      .slice(0, freeSpotsPerAnchor))
      kept.set(thing.id, thing);
  }
  return [...kept.values()].sort(byId).map(point);
}

// The NPC each story room's encounter is about; progression extras and guests are left out.
const storyRoomNpcs = {
  F_Story01: ['NPC_Arachne_01'], // Story_Arachne_01
  G_Story01: ['NPC_Narcissus_01'], // Story_Narcissus_01
  H_Bridge01: ['NPC_Echo_01'], // Story_Echo_01
  I_Story01: ['NPC_Hades_Field_01'], // Story_Hades_01; Persephone is PartnerConversationOnly
  N_Story01: ['NPC_Medea_01'], // Story_Medea_01
  O_Story01: ['NPC_Circe_01'], // Story_Circe_01
  P_Story01: ['NPC_Dionysus_01'], // Story_Dionysus_01
};

function npcPoints(things, room) {
  const units = storyRoomNpcs[room];
  if (units === undefined) return undefined;
  return units
    .map((unitName) => {
      const placed = thingsNamed(things, unitName);
      if (placed.length !== 1) throw new Error(`${room}: ${placed.length} ${unitName} things`);
      return { ...point(placed[0]), unitName };
    })
    .sort(byId);
}

/** The `SpawnOnId` of the room's own `SpawnErisForCurse` event (ShrineLogic.lua:755-767). */
function erisPoint(things, roomData, room) {
  const ids = [...(roomData.get(room)?.fields.values() ?? [])].flatMap((text) =>
    [...text.matchAll(/FunctionName\s*=\s*"SpawnErisForCurse"[\s\S]*?SpawnOnId\s*=\s*(\d+)/g)].map(
      (match) => Number(match[1]),
    ),
  );
  if (ids.length > 1) throw new Error(`${room}: ${ids.length} SpawnErisForCurse events`);
  return ids.length === 0 ? undefined : declaredPoints(things, ids, room, 'Eris')[0];
}

/** The encounter definition keys a room can field, by its slot bindings, route overlays and entry rules. */
function roomEncounterKeys(room, encounterSets) {
  const ofBindings = (bindings) =>
    bindings.flatMap((binding) =>
      binding.kind === 'fixed'
        ? [
            binding.encounterDefinitionKey,
            binding.rivalsEncounterDefinitionKey,
            binding.shadowEncounterDefinitionKey,
          ].filter((key) => key !== undefined)
        : (encounterSets.get(binding.encounterSetKey)?.encounterDefinitionKeys ?? []),
    );
  return new Set([
    ...ofBindings(room.encounterSlotBindings ?? []),
    ...(room.routeOverlays ?? []).flatMap((overlay) => ofBindings(overlay.encounterSlotBindings)),
    ...(room.entryContextualEncounterRules ?? []).map((rule) => rule.encounterDefinitionKey),
  ]);
}

/**
 * Where a boss or miniboss encounter's lead unit stands as its fight starts:
 * the one id its first non-Shrine `ForceFirst` spawn names (`SpawnOnId` or a
 * one-id `SpawnOnIds`, EncounterLogic.lua:826), else every unit of the first
 * type a whole `ActivatePrePlaced` wakes (EventLogic.lua:75-145). Undefined
 * where the game picks the spot at random.
 */
function encounterLead(encounters, key) {
  const field = (name) => inheritedField(encounters, key, name);
  const waves = [field('ManualWaveTemplates'), field('SpawnWaves')].join('\n');
  const spawns = waves
    .split(/(?=\bName\s*=\s*")/)
    .slice(1)
    .map((block) => ({
      name: /^Name\s*=\s*"([^"]+)"/.exec(block)[1],
      forced: /\bForceFirst\s*=\s*true/.test(block),
      shrine: /\bRequiredMiniBossShrine\s*=\s*true/.test(block),
      ids: [
        ...(/\bSpawnOnId\s*=\s*(\d+)/.exec(block)?.slice(1) ?? []),
        ...(/\bSpawnOnIds\s*=\s*\{([^}]*)\}/.exec(block)?.[1].match(/\d+/g) ?? []),
      ].map(Number),
    }));
  const spawned = spawns.find((spawn) => spawn.forced && !spawn.shrine);
  if (spawned !== undefined)
    return spawned.ids.length === 1 ? { unit: spawned.name, spotId: spawned.ids[0] } : undefined;
  const events = [field('StartRoomUnthreadedEvents'), field('UnthreadedEvents')].join('\n');
  const preplaced =
    /FunctionName\s*=\s*"ActivatePrePlaced",\s*Args\s*=\s*\{\s*FractionMin\s*=\s*1\.0,\s*FractionMax\s*=\s*1\.0,\s*LegalTypes\s*=\s*\{\s*"([^"]+)"/.exec(
      events,
    );
  return preplaced === null ? undefined : { unit: preplaced[1] };
}

/**
 * Boss and miniboss encounters whose lead the game spawns at no fixed spot, each with why; any
 * other such encounter without a readable lead fails the run. Every one names its spot today.
 */
const randomlyPlacedFoes = {};

/**
 * The room's boss or miniboss lead units as their fight starts, where every
 * such encounter the room fields agrees on them; see `encounterLead`.
 */
function foePoints(things, encounters, declarations, room) {
  const definitions = new Map(declarations.encounterDefinitions.map((entry) => [entry.key, entry]));
  const sets = new Map(declarations.encounterSets.map((entry) => [entry.key, entry]));
  const found = new Map();
  for (const key of [...roomEncounterKeys(room, sets)].sort()) {
    const definition = definitions.get(key);
    if (definition?.kind !== 'boss' && definition?.kind !== 'miniboss') continue;
    if (!encounters.has(key)) throw new Error(`${room.gameName}: no EncounterData ${key}`);
    const lead = encounterLead(encounters, key);
    if (lead === undefined) {
      if (key in randomlyPlacedFoes) continue;
      throw new Error(`${room.gameName}: ${key} has no lead spawn the extractor reads`);
    }
    const rostered = definition.bossRoster?.waves[0]?.[0]?.enemyKey;
    if (rostered !== undefined && rostered !== lead.unit)
      throw new Error(
        `${room.gameName}: ${key} leads with ${lead.unit}, its roster with ${rostered}`,
      );
    const points =
      lead.spotId === undefined
        ? thingsNamed(things, lead.unit).map(point)
        : declaredPoints(things, [lead.spotId], room.gameName, `${key} spawn`);
    if (points.length === 0) throw new Error(`${room.gameName}: ${key} places no ${lead.unit}`);
    found.set(key, points);
  }
  const readings = new Set([...found.values()].map((points) => JSON.stringify(points)));
  if (readings.size > 1)
    throw new Error(
      `${room.gameName}: its fights disagree on the lead's spot ${[...found.keys()]}`,
    );
  return readings.size === 0 ? undefined : JSON.parse([...readings][0]);
}

// RoomLogic.lua ShipsEncounterSetup spawns the two-offer wheels at these offsets from the wheel.
const shipWheelOfferOffsets = { left: { x: -185, y: -105 }, right: { x: 175, y: 80 } };

function shipWheel(things, room) {
  const wheels = thingsNamed(things, 'ShipsSteeringWheel');
  if (wheels.length > 1) throw new Error(`${room}: ${wheels.length} ShipsSteeringWheels`);
  if (wheels.length === 0) return undefined;
  const wheel = point(wheels[0]);
  const offer = (offset) => ({ x: round(wheel.x + offset.x), y: round(wheel.y + offset.y) });
  return {
    ...wheel,
    leftOffer: offer(shipWheelOfferOffsets.left),
    rightOffer: offer(shipWheelOfferOffsets.right),
  };
}

function declaredPoints(things, ids, room, family) {
  return [...ids]
    .sort((left, right) => left - right)
    .map((id) => {
      const thing = things.get(id);
      if (thing === undefined)
        throw new Error(`${room}: declared ${family} point ${id} is not on its map`);
      return point(thing);
    });
}

/**
 * The engine's `GetAngleBetween` from one thing to another: degrees in [0, 360),
 * counterclockwise from screen right, map y growing down the screen.
 */
function angleBetween(from, to) {
  const degrees = (Math.atan2(from.y - to.y, to.x - from.x) * 180) / Math.PI;
  return degrees < 0 ? degrees + 360 : degrees;
}

/** The isometric compass of `CardinalEntranceDirection` rooms (RoomLogic, RoomPresentation). */
function cardinalDirection(angle) {
  if (angle > 0 && angle < 90) return 'North';
  if (angle > 90 && angle < 180) return 'West';
  if (angle > 180 && angle < 270) return 'South';
  return 'East';
}

/** LeaveRoom's ExitDirection from a taken door to its nearest HeroExit. */
function exitDirection(angle, orientation) {
  if (orientation.cardinalEntrance) return cardinalDirection(angle);
  return angle < 90 || angle > 270 ? 'Right' : 'Left';
}

/** GatherRoomPresentationObjects' direction from a HeroStart to its paired HeroEnd. */
function entranceDirection(angle, orientation) {
  if (orientation.cardinalEntrance) return cardinalDirection(angle);
  if (orientation.strictLeftRight) {
    if (angle > 0 && angle < 90) return 'Right';
    if (angle > 90 && angle < 180) return 'Left';
    return undefined;
  }
  return angle < 90 || angle > 270 ? 'Right' : 'Left';
}

/** The engine's `GetClosest`; an exact distance tie would make the pick ambiguous. */
function closest(from, candidates, room) {
  const distance = (thing) => Math.hypot(thing.x - from.x, thing.y - from.y);
  const ranked = [...candidates].sort((left, right) => distance(left) - distance(right));
  if (ranked.length > 1 && distance(ranked[0]) === distance(ranked[1]))
    throw new Error(`${room}: things ${ranked[0].id} and ${ranked[1].id} tie nearest ${from.id}`);
  return ranked[0];
}

const luaString = (value) => (value === undefined ? undefined : /^"(.*)"$/.exec(value)?.[1]);

function luaNumber(value, path) {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${path}: ${value} is not a number`);
  return number;
}

function luaBoolean(value, path) {
  if (value === undefined || value === 'false') return false;
  if (value === 'true') return true;
  throw new Error(`${path}: ${value} is not a boolean`);
}

/** `OnUseSetRunData`: the next room's forced entry per exit door obstacle name. */
function nextRoomEntries(block, room) {
  if (block === undefined) return undefined;
  const entries = [...block.matchAll(/(\w+)\s*=\s*\{([^{}]*)\}/g)].map(([, obstacleName, body]) => {
    const fields = new Map([...body.matchAll(/(\w+)\s*=\s*([^,\s]+)/g)].map((m) => [m[1], m[2]]));
    const keys = [...fields.keys()].sort().join(',');
    if (keys !== 'NextHeroEndPoint,NextHeroStartPoint')
      throw new Error(`${room}.OnUseSetRunData.${obstacleName}: unsupported fields ${keys}`);
    return {
      obstacleName,
      startPointId: luaNumber(fields.get('NextHeroStartPoint'), room),
      endPointId: luaNumber(fields.get('NextHeroEndPoint'), room),
    };
  });
  if (entries.length === 0) throw new Error(`${room}.OnUseSetRunData: no entries read`);
  return entries.sort((left, right) => (left.obstacleName < right.obstacleName ? -1 : 1));
}

const entranceDirections = new Set(['Left', 'Right', 'LeftRight']);

/** The room's resolved RoomData orientation facts; absent fields keep their native defaults. */
export function readRoomOrientation(roomData, room) {
  const field = (name) => inheritedField(roomData, room, name);
  if (!roomData.has(room)) throw new Error(`${room}: no RoomData entry`);
  const entrance = field('EntranceDirection');
  const direction = luaString(entrance);
  if (entrance !== undefined && !entranceDirections.has(direction))
    throw new Error(`${room}.EntranceDirection: unsupported ${entrance}`);
  const flipChance = luaNumber(field('FlipHorizontalChance'), `${room}.FlipHorizontalChance`);
  const start = luaNumber(field('HeroStartPoint'), `${room}.HeroStartPoint`);
  const end = luaNumber(field('HeroEndPoint'), `${room}.HeroEndPoint`);
  if ((start === undefined) !== (end === undefined))
    throw new Error(`${room}: HeroStartPoint and HeroEndPoint must be declared together`);
  for (const unsupported of [
    'Flipped',
    'NextHeroStartPoint',
    'NextHeroEndPoint',
    'DebugHeroStartPoint',
  ])
    if (field(unsupported) !== undefined) throw new Error(`${room}.${unsupported}: not modelled`);
  const nextEntries = nextRoomEntries(field('OnUseSetRunData'), room);
  return {
    ...(direction === undefined ? {} : { entranceDirection: direction }),
    ...(flipChance === undefined ? {} : { flipChance }),
    ignoresExitDirection: luaBoolean(field('IgnoreExitDirection'), `${room}.IgnoreExitDirection`),
    cardinalEntrance: luaBoolean(
      field('CardinalEntranceDirection'),
      `${room}.CardinalEntranceDirection`,
    ),
    strictLeftRight: luaBoolean(field('StrictLeftRight'), `${room}.StrictLeftRight`),
    ...(start === undefined ? {} : { entry: { startPointId: start, endPointId: end } }),
    ...(nextEntries === undefined ? {} : { nextRoomEntries: nextEntries }),
  };
}

export function extractRoomMapPoints(content, declarations) {
  const scripts = join(content, 'Scripts');
  const obstacles = readLuaEntries(scripts, /^ObstacleData\w*\.lua$/);
  const doorNames = new Set(
    [...obstacles.keys()].filter((key) => inheritsFrom(obstacles, key, 'ExitDoor')),
  );
  const fountainNames = new Set(
    [...obstacles.keys()].filter((key) => inheritsFrom(obstacles, key, 'HealthFountain')),
  );
  const rackNames = new Set(
    [...obstacles.keys()].filter((key) => inheritsFrom(obstacles, key, 'GiftRack')),
  );
  const roomData = readLuaEntries(scripts, /^RoomData\w*\.lua$/);
  const encounters = readLuaEntries(scripts, /^EncounterData\w*\.lua$/);
  const rooms = [...declarations.rooms].sort((left, right) =>
    left.gameName < right.gameName ? -1 : left.gameName > right.gameName ? 1 : 0,
  );
  const result = {};
  const orientations = {};
  const toolPoints = {};
  for (const room of rooms) {
    const file = join(content, 'Maps/bin', `${room.gameName}.thing_bin`);
    const things = readThings(readFileSync(file), room.gameName);
    const orientation = readRoomOrientation(roomData, room.gameName);
    orientations[room.gameName] = orientation;
    toolPoints[room.gameName] = Object.fromEntries(
      Object.entries(toolPointObjects).map(([family, name]) => [
        family,
        thingsNamed(things, name).length,
      ]),
    );
    const heroExits = thingsNamed(things, 'HeroExit');
    const heroStarts = thingsNamed(things, 'HeroStart');
    const heroEnds = thingsNamed(things, 'HeroEnd');
    const challengeSwitchAnchors = thingsNamed(things, 'ChallengeSwitchBase')
      .filter((thing) => !objectlessAnchorIds[room.gameName]?.includes(thing.id))
      .map(point);
    const wellPin = inheritedField(roomData, room.gameName, 'WellShopChallengeBaseId');
    const wellAnchorId = wellPin === undefined ? undefined : Number(wellPin);
    if (wellAnchorId !== undefined && !challengeSwitchAnchors.some((a) => a.id === wellAnchorId))
      throw new Error(`${room.gameName}: Well pin ${wellAnchorId} is not a ChallengeSwitchBase`);
    const pedestalPin = inheritedField(roomData, room.gameName, 'ZagContractRewardDestinationId');
    const pedestal =
      pedestalPin === undefined
        ? undefined
        : declaredPoints(things, [Number(pedestalPin)], room.gameName, 'contract pedestal')[0];
    const contractPin = inheritedField(roomData, room.gameName, 'ZagContractDestinationId');
    const contractExit =
      contractPin === undefined
        ? undefined
        : declaredPoints(things, [Number(contractPin)], room.gameName, 'contract exit')[0];
    const spatial = room.fieldsSpatial;
    const wheel = shipWheel(things, room.gameName);
    const fountains = [...things.values()].filter((thing) => fountainNames.has(thing.name));
    const racks = [...things.values()].filter((thing) => rackNames.has(thing.name));
    const lootPoints = thingsNamed(things, 'LootPoint').map(point);
    const reward = rewardPoint(things, roomData, room.gameName);
    const npcs = npcPoints(things, room.gameName);
    const eris = erisPoint(things, roomData, room.gameName);
    const foes = foePoints(things, encounters, declarations, room);
    if (fountains.length > 1)
      throw new Error(`${room.gameName}: ${fountains.length} health fountains`);
    if (racks.length > 1) throw new Error(`${room.gameName}: ${racks.length} keepsake racks`);
    result[room.gameName] = {
      exitDoors: [...things.values()]
        .filter((thing) => doorNames.has(thing.name))
        .sort(byId)
        .map((thing) => {
          const heroExit =
            heroExits.length === 0 ? undefined : closest(thing, heroExits, room.gameName);
          return {
            id: thing.id,
            obstacleName: thing.name,
            x: point(thing).x,
            y: point(thing).y,
            ...(heroExit === undefined
              ? {}
              : {
                  heroExitId: heroExit.id,
                  exitDirection: exitDirection(angleBetween(thing, heroExit), orientation),
                }),
          };
        }),
      heroStarts: heroStarts.map(point),
      heroEnds: heroEnds.map(point),
      heroExits: heroExits.map(point),
      entryPairs:
        heroEnds.length === 0
          ? []
          : heroStarts.map((start) => {
              const end = closest(start, heroEnds, room.gameName);
              const direction = entranceDirection(angleBetween(start, end), orientation);
              return {
                startPointId: start.id,
                endPointId: end.id,
                ...(direction === undefined ? {} : { direction }),
              };
            }),
      secretPoints: thingsNamed(things, 'SecretPoint').map(point),
      challengeSwitchAnchors,
      ...(wellAnchorId === undefined ? {} : { wellAnchorId }),
      ...(spatial === undefined
        ? {}
        : {
            fieldsCagePoints: declaredPoints(things, spatial.cagePointIds, room.gameName, 'cage'),
            fieldsOptionalPoints: declaredPoints(
              things,
              spatial.optionalPointIds,
              room.gameName,
              'optional',
            ),
          }),
      ...(room.cocoonRewardPointIds === undefined
        ? {}
        : {
            cocoonRewardPoints: declaredPoints(
              things,
              room.cocoonRewardPointIds,
              room.gameName,
              'cocoon',
            ),
          }),
      ...(wheel === undefined ? {} : { shipWheel: wheel }),
      lootPoints,
      ...(reward === undefined ? {} : { rewardPoint: reward }),
      freeSpotPool: freeSpotPool(things, [
        ...(reward === undefined ? [] : [reward]),
        ...lootPoints,
      ]),
      ...(npcs === undefined ? {} : { npcPoints: npcs }),
      ...(eris === undefined ? {} : { erisPoint: eris }),
      ...(foes === undefined ? {} : { foePoints: foes }),
      ...(pedestal === undefined ? {} : { contractPedestalPoint: pedestal }),
      ...(contractExit === undefined ? {} : { contractExitPoint: contractExit }),
      ...(fountains.length === 0 ? {} : { healthFountainPoint: point(fountains[0]) }),
      ...(racks.length === 0 ? {} : { keepsakeRackPoint: point(racks[0]) }),
    };
  }
  for (const room of Object.keys(storyRoomNpcs))
    if (result[room] === undefined) throw new Error(`${room}: story room is not declared`);
  return { mapPoints: result, orientations, toolPoints };
}

async function format(source, path) {
  const options = await prettier.resolveConfig(path);
  return prettier.format(source, { ...options, filepath: path });
}

export function renderMapPointsModule(roomMapPoints) {
  return format(
    `// Generated by scripts/extract-room-map-points.mjs from Content/Maps/bin/<room>.thing_bin,
// ObstacleData*.lua (exit door, health fountain and keepsake rack types), RoomLogic.lua (ship wheel offer offsets) and RoomData*.lua (WellShopChallengeBaseId,
// ZagContractRewardDestinationId, ZagContractDestinationId, SpawnRewardOnId, the SpawnErisForCurse SpawnOnId and the direction flags
// naming entry pairs and door exits) and EncounterData*.lua (boss and miniboss lead spawns); do not edit.
import type { RoomMapPoints } from '@run-planner/engine/catalog-schema';

/** Each declared room's map points, by room game name. */
export const roomMapPoints: Readonly<Record<string, RoomMapPoints>> = ${JSON.stringify(roomMapPoints)};
`,
    mapPointsPath,
  );
}

export function renderOrientationModule(roomOrientations) {
  return format(
    `// Generated by scripts/extract-room-map-points.mjs from RoomData*.lua with InheritFrom
// resolved; do not edit.
import type { RoomOrientation } from '@run-planner/engine/catalog-schema';

/** Each declared room's orientation facts, by room game name. */
export const roomOrientations: Readonly<Record<string, RoomOrientation>> = ${JSON.stringify(roomOrientations)};
`,
    orientationPath,
  );
}

export function renderToolPointsModule(roomToolPoints) {
  return format(
    `// Generated by scripts/extract-room-map-points.mjs from Content/Maps/bin/<room>.thing_bin; do not edit.

/** Each declared room's count of placed tool-point objects per resource family, by room game name. */
export const roomToolPoints: Readonly<
  Record<string, Readonly<Record<'Pickaxe' | 'Exorcism' | 'Shovel' | 'Fishing', number>>>
> = ${JSON.stringify(roomToolPoints)};
`,
    toolPointsPath,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let options;
  try {
    options = parseArguments(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(2);
  }
  const { module } = await runnerImport(
    join(repositoryRoot, 'packages/hades2-catalog/src/declarations/index.ts'),
  );
  const { mapPoints, orientations, toolPoints } = extractRoomMapPoints(
    options.content,
    module.declarations,
  );
  writeFileSync(mapPointsPath, await renderMapPointsModule(mapPoints));
  writeFileSync(orientationPath, await renderOrientationModule(orientations));
  writeFileSync(toolPointsPath, await renderToolPointsModule(toolPoints));
  process.stdout.write(
    `Wrote ${Object.keys(mapPoints).length} rooms to ${relative(repositoryRoot, mapPointsPath)}, ${relative(repositoryRoot, orientationPath)} and ${relative(repositoryRoot, toolPointsPath)}\n`,
  );
}
