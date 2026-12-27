import { readFileSync } from 'node:fs';

import { generate } from '@graphql-codegen/cli';
import { buildSchema } from 'graphql';
import { describe, expect, it } from 'vitest';

import codegenConfig from '../../codegen.ts';

const sdl = readFileSync('src/schema/schema.graphql', 'utf8');

describe('schema', () => {
  it('builds from the SDL and exposes the operations the clients use', () => {
    const schema = buildSchema(sdl);
    expect(Object.keys(schema.getQueryType()!.getFields())).toEqual([
      'countries',
      'country',
      'continents',
      'languages',
    ]);
    expect(Object.keys(schema.getMutationType()!.getFields())).toEqual([
      'createCountry',
      'updateCountry',
      'deleteCountry',
    ]);
  });

  it('matches the committed generated resolver types', async () => {
    const outputs = await generate({ ...codegenConfig, silent: true }, false);
    const output = outputs ? outputs[0] : undefined;
    expect(output?.filename).toBe('src/generated/graphql.ts');
    expect(output?.content).toBe(readFileSync('src/generated/graphql.ts', 'utf8'));
  }, 30_000);
});
