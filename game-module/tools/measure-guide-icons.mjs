import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/**
 * Regenerates the drawn size of every room guide icon texture the module's art
 * map names:
 *
 *   npm run game-module:guide-icon-sizes -- <GUI unpack path> [--threshold <alpha>]
 *
 * The GUI unpack path is the unpacked 1080p GUI package: its `manifest/` atlas
 * JSON files and its `textures/` images. Each texture's visible box is the
 * bounding box of its pixels with alpha above the threshold (0-255, default
 * 160): the solid art, so faint glows and rays around it do not widen the gap
 * between an icon and its text. The box and the transparent padding left and
 * right of it are counted in the pixels the game draws: a texture's original
 * size, even where its atlas stores it reduced.
 *
 * Portrait rule: the `npcs` family's keepsake portraits fill their frame edge
 * to edge, so their box is grown to the measured size / 0.85 about the art's
 * centre, as silhouette art's padding would leave it; their padding is then
 * below zero.
 *
 * A texture the unpack lacks (an older unpack than the game's GUI package)
 * keeps its entry from the current table, and is listed; one with no entry
 * fails. Reads images through ImageMagick and the art map and table through Lua.
 */

const moduleRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconsRoot = join(moduleRoot, 'src/mods/presentation/guide_icons');
const artPath = join(iconsRoot, 'art.lua');
const outputPath = join(iconsRoot, 'sizes.lua');

const DEFAULT_THRESHOLD = 160;
const PORTRAIT_FAMILY = 'npcs';
const PORTRAIT_FILL = 0.85;

function parseArguments(argv) {
  let guiRoot;
  let threshold = DEFAULT_THRESHOLD;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--threshold') {
      threshold = Number(argv[(index += 1)]);
      if (!Number.isInteger(threshold) || threshold < 0 || threshold > 254)
        throw new Error('--threshold must be an integer alpha from 0 to 254');
    } else if (guiRoot === undefined) guiRoot = argv[index];
    else throw new Error(`unexpected argument ${argv[index]}`);
  }
  if (guiRoot === undefined)
    throw new Error('usage: measure-guide-icons.mjs <GUI unpack path> [--threshold <alpha>]');
  return { guiRoot: resolve(guiRoot), threshold };
}

/** Each texture the art map names, with the families naming it. */
function artTextures() {
  const lines = execFileSync(
    'lua',
    [
      '-e',
      `local art = dofile(${JSON.stringify(artPath)})
       for family, byIdentity in pairs(art.icons) do
         for _, texture in pairs(byIdentity) do
           if texture then print(family .. "\\t" .. texture) end
         end
       end`,
    ],
    { encoding: 'utf8' },
  )
    .split('\n')
    .filter((line) => line.length > 0);
  const families = new Map();
  for (const line of lines) {
    const [family, texture] = line.split('\t');
    if (!families.has(texture)) families.set(texture, new Set());
    families.get(texture).add(family);
  }
  return families;
}

/** The current table's entries, by texture; none where it does not exist yet. */
/**
 * The current table's notes on entries kept from an earlier table, by texture,
 * and the threshold its header names, which a newly kept entry was measured at.
 */
function currentNotes() {
  if (!existsSync(outputPath)) return { notes: new Map(), threshold: undefined };
  const source = readFileSync(outputPath, 'utf8');
  const notes = new Map();
  for (const [, texture, note] of source.matchAll(/^ {4}\["(.+)"\] = \{[^}]*\}, -- (.*)$/gm))
    notes.set(texture.replaceAll('\\\\', '\\'), note);
  return { notes, threshold: /above alpha (\d+)\/255/.exec(source)?.[1] };
}

function currentSizes() {
  if (!existsSync(outputPath)) return new Map();
  const lines = execFileSync(
    'lua',
    [
      '-e',
      `for texture, size in pairs(dofile(${JSON.stringify(outputPath)})) do
         print(texture .. "\t" .. size.visibleHeight .. "\t" .. size.visibleWidth
           .. "\t" .. size.padLeft .. "\t" .. size.padRight)
       end`,
    ],
    { encoding: 'utf8' },
  )
    .split('\n')
    .filter((line) => line.length > 0);
  return new Map(
    lines.map((line) => {
      const [texture, visibleHeight, visibleWidth, padLeft, padRight] = line.split('\t');
      return [
        texture,
        {
          visibleHeight: Number(visibleHeight),
          visibleWidth: Number(visibleWidth),
          padLeft: Number(padLeft),
          padRight: Number(padRight),
        },
      ];
    }),
  );
}

/**
 * Each texture's full-size (not mip) atlas entry: its original size and the
 * size it is stored at, which may be reduced.
 */
function atlasEntries(guiRoot) {
  const manifest = join(guiRoot, 'manifest');
  const entries = new Map();
  for (const file of readdirSync(manifest).filter((name) => name.endsWith('.json'))) {
    const atlas = JSON.parse(readFileSync(join(manifest, file), 'utf8'));
    for (const entry of atlas.subAtlases ?? [])
      if (!entry.isMip)
        entries.set(entry.name, {
          original: entry.originalSize,
          stored: {
            x: Math.round(entry.originalSize.x / entry.scaleRatio.x),
            y: Math.round(entry.originalSize.y / entry.scaleRatio.y),
          },
        });
  }
  return entries;
}

/**
 * The unpacked image of a texture's full-size entry: the unpack writes each
 * entry of a texture, mips included, as `<name>.png`, `<name>_1.png` and so on
 * in no fixed order, each untrimmed at its stored size.
 */
function imagePath(guiRoot, texture, stored) {
  const base = join(guiRoot, 'textures', ...texture.split('\\'));
  const candidates = [`${base}.png`, `${base}_1.png`, `${base}_2.png`, `${base}_3.png`].filter(
    (path) => existsSync(path) && imageSize(path).join('x') === `${stored.x}x${stored.y}`,
  );
  if (candidates.length === 0)
    throw new Error(`${texture}: no unpacked image at ${stored.x}x${stored.y}`);
  return candidates[0];
}

function imageSize(path) {
  return execFileSync('identify', ['-format', '%w %h', path], { encoding: 'utf8' })
    .trim()
    .split(' ')
    .map(Number);
}

/** The stored image's alpha channel: its width, height and one byte per pixel. */
function alphaOf(path) {
  const [width, height] = imageSize(path);
  const alpha = execFileSync('convert', [path, '-alpha', 'extract', '-depth', '8', 'gray:-'], {
    maxBuffer: 1 << 28,
  });
  if (alpha.length !== width * height) throw new Error(`${path}: unexpected alpha size`);
  return { width, height, alpha };
}

function measure(guiRoot, texture, { original, stored }, threshold, portrait) {
  const { width, height, alpha } = alphaOf(imagePath(guiRoot, texture, stored));
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (alpha[y * width + x] > threshold) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
  if (right < 0) throw new Error(`${texture}: no pixel above alpha ${threshold}`);
  // The game draws the texture at its original size, so the stored box is scaled to it.
  const scaleX = original.x / width;
  const scaleY = original.y / height;
  const drawnLeft = Math.round(left * scaleX);
  const drawnRight = Math.round((right + 1) * scaleX);
  let visibleWidth = drawnRight - drawnLeft;
  let visibleHeight = Math.round((bottom - top + 1) * scaleY);
  let padLeft = drawnLeft;
  let padRight = original.x - drawnRight;
  if (portrait) {
    const grownWidth = Math.round(visibleWidth / PORTRAIT_FILL);
    const grownLeft = Math.floor((grownWidth - visibleWidth) / 2);
    padLeft -= grownLeft;
    padRight -= grownWidth - visibleWidth - grownLeft;
    visibleWidth = grownWidth;
    visibleHeight = Math.round(visibleHeight / PORTRAIT_FILL);
  }
  return { visibleHeight, visibleWidth, padLeft, padRight };
}

const luaString = (value) => `"${value.replaceAll('\\', '\\\\')}"`;

function main() {
  const { guiRoot, threshold } = parseArguments(process.argv.slice(2));
  const textures = artTextures();
  const atlas = atlasEntries(guiRoot);
  const current = currentSizes();
  const previous = currentNotes();
  const kept = [];
  const rows = [...textures.keys()].sort().map((texture) => {
    const entry = atlas.get(texture);
    const families = textures.get(texture);
    const portrait = families.has(PORTRAIT_FAMILY);
    if (portrait && families.size > 1)
      throw new Error(`${texture} is a portrait and another family's art`);
    let size;
    // A kept entry says so, with the threshold it was measured at, which may not be the header's.
    let note = '';
    if (entry === undefined) {
      size = current.get(texture);
      if (size === undefined) throw new Error(`${texture} is not in this GUI unpack`);
      kept.push(texture);
      note = ` -- ${
        previous.notes.get(texture) ?? `kept: not in the unpack, alpha ${previous.threshold}`
      }`;
    } else size = measure(guiRoot, texture, entry, threshold, portrait);
    return `    [${luaString(texture)}] = { visibleHeight = ${size.visibleHeight}, visibleWidth = ${size.visibleWidth}, padLeft = ${size.padLeft}, padRight = ${size.padRight} },${note}`;
  });
  const lines = [
    '-- Generated by `npm run game-module:guide-icon-sizes -- <GUI unpack path>` from art.lua; do not edit.',
    `-- Each texture's drawn size: the box of its pixels above alpha ${threshold}/255 and the frame`,
    '-- pixels left and right of it; a keepsake portrait is boxed as silhouette art, its padding below zero.',
    'return {',
    ...rows,
    '}',
    '',
  ];
  writeFileSync(outputPath, lines.join('\n'));
  process.stdout.write(`${rows.length - kept.length} textures measured at alpha > ${threshold}\n`);
  for (const texture of kept) process.stdout.write(`kept, not in this unpack: ${texture}\n`);
}

main();
