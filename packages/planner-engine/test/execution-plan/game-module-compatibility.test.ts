import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { DOOR_GUIDE_POSITIONS, DOOR_GUIDE_PREVIEWS } from '../../src/catalog-schema';
import {
  PROJECT_DOCUMENT_SCHEMA_REVISION,
  PROJECT_DOCUMENT_SCHEMA_VERSION,
} from '../../src/authored-project/model';
import { EXECUTION_PLAN_FORMAT } from '../../src/execution-plan';
import { EXECUTION_CATALOG_VERSION } from '../../src/execution-plan/model';

const moduleSource = join(dirname(fileURLToPath(import.meta.url)), '../../../../game-module/src');

function decoderConstant(source: string, name: string): string | number | undefined {
  const match = new RegExp(`^ {4}${name} = (?:"([^"]*)"|(\\d+)),$`, 'm').exec(source);
  if (match === null) return undefined;
  return match[1] ?? Number(match[2]);
}

/** The keys of the flat Lua table literal opened by `opening`, in source order. */
function luaTableKeys(source: string, opening: string): readonly string[] {
  const start = source.indexOf(opening);
  if (start < 0) throw new Error(`no table opened by ${opening}`);
  const body = source.slice(start + opening.length, source.indexOf('}', start));
  return [...body.matchAll(/(\w+) = /g)].map((match) => match[1]!);
}

function moduleFile(path: string): string {
  return readFileSync(join(moduleSource, path), 'utf8');
}

describe('game module compatibility', () => {
  it('admits exactly the plan header the planner compiles', () => {
    const header = {
      format: EXECUTION_PLAN_FORMAT,
      catalogVersion: EXECUTION_CATALOG_VERSION,
      schemaVersion: PROJECT_DOCUMENT_SCHEMA_VERSION,
      schemaRevision: PROJECT_DOCUMENT_SCHEMA_REVISION,
    };
    expect(EXECUTION_CATALOG_VERSION).toBe(catalog.version);
    expect(
      JSON.parse(readFileSync(join(moduleSource, 'execution-compatibility.json'), 'utf8')),
    ).toEqual(header);
    const decoder = readFileSync(join(moduleSource, 'mods/protocol/decoder.lua'), 'utf8');
    expect({
      format: decoderConstant(decoder, 'FORMAT'),
      catalogVersion: decoderConstant(decoder, 'CATALOG_VERSION'),
      schemaVersion: decoderConstant(decoder, 'SCHEMA_VERSION'),
      schemaRevision: decoderConstant(decoder, 'SCHEMA_REVISION'),
    }).toEqual(header);
  });

  it('decodes, words and draws exactly the door guide positions and previews', () => {
    const decoder = moduleFile('mods/protocol/guide.lua');
    const presentation = moduleFile('mods/presentation/room_guide.lua');
    const art = moduleFile('mods/presentation/guide_icons/art.lua');
    expect(luaTableKeys(decoder, 'guide.DOOR_POSITIONS = {')).toEqual(DOOR_GUIDE_POSITIONS);
    expect(luaTableKeys(presentation, 'local DOOR_POSITIONS = {')).toEqual(DOOR_GUIDE_POSITIONS);
    expect(luaTableKeys(decoder, 'local DOOR_PREVIEWS = {')).toEqual(DOOR_GUIDE_PREVIEWS);
    expect(luaTableKeys(art, 'doorPreviews = {')).toEqual(DOOR_GUIDE_PREVIEWS);
  });
});
