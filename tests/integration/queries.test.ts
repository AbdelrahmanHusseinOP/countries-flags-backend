import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHarness, errorCode, type Harness } from './harness.js';

interface CountryData {
  code: string;
  name: string;
  capital: string | null;
  currency: string | null;
  phone: string;
  continent: { code: string; name: string };
  languages: { code: string; name: string }[];
}

const COUNTRIES = /* GraphQL */ `
  query Countries($filter: CountryFilter) {
    countries(filter: $filter) {
      code
      name
      capital
      currency
      phone
      continent {
        code
        name
      }
      languages {
        code
        name
      }
    }
  }
`;

const COUNTRY = /* GraphQL */ `
  query Country($code: ID!) {
    country(code: $code) {
      code
      name
      native
      capital
      emoji
      currency
      phone
      continent {
        code
      }
      languages {
        code
      }
    }
  }
`;

let harness: Harness;

beforeAll(async () => {
  harness = await createHarness();
});

afterAll(async () => {
  await harness?.close();
});

beforeEach(async () => {
  await harness.reset();
});

describe('countries', () => {
  it('returns every seeded country sorted by name', async () => {
    const result = await harness.execute<{ countries: CountryData[] }>(COUNTRIES);

    expect(result.errors).toBeUndefined();
    const names = result.data!.countries.map((country) => country.name);
    expect(names).toHaveLength(252);
    expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  });

  it('resolves continent and languages with a bounded number of Cypher queries (no N+1)', async () => {
    const result = await harness.execute<{ countries: CountryData[] }>(COUNTRIES);

    // 1 for the list, 1 batched continent lookup, 1 batched languages lookup.
    expect(result.cypherQueries).toBe(3);
    const germany = result.data!.countries.find((country) => country.code === 'DE');
    expect(germany?.continent).toEqual({ code: 'EU', name: 'Europe' });
    expect(germany?.languages.map((language) => language.code)).toEqual(['de']);
  });

  it('filters by name case-insensitively', async () => {
    const result = await harness.execute<{ countries: CountryData[] }>(COUNTRIES, {
      filter: { name: 'UNITED' },
    });

    expect(result.data!.countries.map((country) => country.code)).toEqual(
      expect.arrayContaining(['AE', 'GB', 'US']),
    );
    expect(result.data!.countries.every((country) => /united/i.test(country.name))).toBe(true);
  });

  it('filters by continent and combines both filters', async () => {
    const europe = await harness.execute<{ countries: CountryData[] }>(COUNTRIES, {
      filter: { continentCode: 'eu' },
    });
    expect(europe.data!.countries.length).toBeGreaterThan(40);
    expect(europe.data!.countries.every((country) => country.continent.code === 'EU')).toBe(true);

    const both = await harness.execute<{ countries: CountryData[] }>(COUNTRIES, {
      filter: { name: 'united', continentCode: 'EU' },
    });
    expect(both.data!.countries.map((country) => country.code)).toEqual(['GB']);
  });
});

describe('country', () => {
  it('finds a country by code', async () => {
    const result = await harness.execute<{ country: CountryData }>(COUNTRY, { code: 'DE' });
    expect(result.data!.country).toMatchObject({
      code: 'DE',
      name: 'Germany',
      capital: 'Berlin',
      phone: '49',
      continent: { code: 'EU' },
    });
  });

  it('accepts a lowercase code', async () => {
    const result = await harness.execute<{ country: CountryData }>(COUNTRY, { code: 'de' });
    expect(result.data!.country.code).toBe('DE');
  });

  it('returns null for an unknown code', async () => {
    const result = await harness.execute<{ country: CountryData | null }>(COUNTRY, { code: 'ZZ' });
    expect(result.errors).toBeUndefined();
    expect(result.data!.country).toBeNull();
  });

  it('represents Antarctica with null capital and currency, and its phone code', async () => {
    const result = await harness.execute<{ country: CountryData }>(COUNTRY, { code: 'AQ' });
    expect(result.data!.country).toMatchObject({
      code: 'AQ',
      capital: null,
      currency: null,
      phone: '672',
      languages: [],
    });
  });
});

describe('continents and languages', () => {
  it('returns all continents sorted by name', async () => {
    const result = await harness.execute<{ continents: { code: string; name: string }[] }>(
      'query { continents { code name } }',
    );
    expect(result.data!.continents.map((continent) => continent.code)).toEqual([
      'AF',
      'AN',
      'AS',
      'EU',
      'NA',
      'OC',
      'SA',
    ]);
  });

  it('resolves a continent with its countries', async () => {
    const result = await harness.execute<{
      continents: { code: string; countries: { code: string }[] }[];
    }>('query { continents { code countries { code } } }');
    const antarctica = result.data!.continents.find((continent) => continent.code === 'AN');
    expect(antarctica?.countries.map((country) => country.code)).toContain('AQ');
    expect(result.cypherQueries).toBe(2);
  });

  it('returns languages', async () => {
    const result = await harness.execute<{ languages: { code: string }[] }>(
      'query { languages { code } }',
    );
    expect(result.data!.languages).toHaveLength(185);
  });
});

describe('limits', () => {
  it('rejects queries deeper than the configured depth', async () => {
    const result = await harness.execute(
      `query {
        continents { countries { continent { countries { languages { countries { continent { countries { name } } } } } } } }
      }`,
    );
    expect(errorCode(result)).toBe('GRAPHQL_VALIDATION_FAILED');
    expect(result.cypherQueries).toBe(0);
  });
});
