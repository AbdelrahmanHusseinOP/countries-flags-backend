import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { countGraph, runSeed } from '../../src/seed/run-seed.js';
import { buildSeedData } from '../../src/seed/seed-data.js';
import { createHarness, type Harness } from './harness.js';

let harness: Harness;

beforeAll(async () => {
  harness = await createHarness();
});

afterAll(async () => {
  await harness?.close();
});

describe('seed', () => {
  it('is idempotent: running it twice leaves the same nodes and relationships', async () => {
    await harness.reset();
    const database = harness.config.neo4j.database;
    const first = await countGraph(harness.driver, database);

    const second = await runSeed(harness.driver, database, buildSeedData());

    expect(second).toEqual(first);
    expect(first).toMatchObject({ continents: 7, languages: 185, countries: 252 });
    expect(first.inContinent).toBe(252);
  });

  it('creates the uniqueness constraints and the name index', async () => {
    const session = harness.driver.session({ database: harness.config.neo4j.database });
    try {
      const constraints = await session.run(
        'SHOW CONSTRAINTS YIELD name RETURN collect(name) AS names',
      );
      expect(constraints.records[0]!.get('names')).toEqual(
        expect.arrayContaining([
          'country_code_unique',
          'continent_code_unique',
          'language_code_unique',
        ]),
      );
      const indexes = await session.run('SHOW INDEXES YIELD name RETURN collect(name) AS names');
      expect(indexes.records[0]!.get('names')).toContain('country_name');
    } finally {
      await session.close();
    }
  });
});
