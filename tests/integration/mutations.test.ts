import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createHarness, errorCode, type Harness } from './harness.js';

interface CountryData {
  code: string;
  name: string;
  native: string;
  capital: string | null;
  emoji: string;
  currency: string | null;
  phone: string;
  continent: { code: string };
  languages: { code: string }[];
}

const FIELDS =
  'code name native capital emoji currency phone continent { code } languages { code }';

const CREATE = `mutation Create($input: CreateCountryInput!) { createCountry(input: $input) { ${FIELDS} } }`;
const UPDATE = `mutation Update($code: ID!, $input: UpdateCountryInput!) { updateCountry(code: $code, input: $input) { ${FIELDS} } }`;
const DELETE = 'mutation Delete($code: ID!) { deleteCountry(code: $code) }';
const COUNTRY = `query Country($code: ID!) { country(code: $code) { ${FIELDS} } }`;
const COUNTRIES = 'query Countries($filter: CountryFilter) { countries(filter: $filter) { code } }';

const validInput = {
  code: 'zq',
  name: 'Zedland',
  native: 'Zedlandia',
  capital: 'Zed City',
  emoji: '🏳️',
  currency: 'EUR',
  phone: '999',
  continentCode: 'EU',
  languageCodes: ['en', 'de'],
};

let harness: Harness;
let apiKey: string;

beforeAll(async () => {
  harness = await createHarness();
  apiKey = harness.config.apiKey;
});

afterAll(async () => {
  await harness?.close();
});

beforeEach(async () => {
  await harness.reset();
});

async function countryCount(): Promise<number> {
  const session = harness.driver.session({ database: harness.config.neo4j.database });
  try {
    const result = await session.run('MATCH (c:Country) RETURN count(c) AS total');
    return Number(result.records[0]!.get('total'));
  } finally {
    await session.close();
  }
}

describe('API key', () => {
  it('rejects a mutation without an API key', async () => {
    const result = await harness.execute(CREATE, { input: validInput });
    expect(errorCode(result)).toBe('UNAUTHENTICATED');
    expect(await countryCount()).toBe(252);
  });

  it('rejects a mutation with a wrong API key', async () => {
    const result = await harness.execute(
      DELETE,
      { code: 'DE' },
      { apiKey: 'wrong-key-0123456789' },
    );
    expect(errorCode(result)).toBe('UNAUTHENTICATED');
    expect(JSON.stringify(result)).not.toContain(apiKey);
  });

  it('keeps queries public', async () => {
    const result = await harness.execute(COUNTRY, { code: 'DE' });
    expect(result.errors).toBeUndefined();
  });
});

describe('createCountry', () => {
  it('creates a country with its relationships, visible to country and countries', async () => {
    const created = await harness.execute<{ createCountry: CountryData }>(
      CREATE,
      { input: validInput },
      { apiKey },
    );

    expect(created.errors).toBeUndefined();
    expect(created.data!.createCountry).toMatchObject({
      code: 'ZQ',
      name: 'Zedland',
      continent: { code: 'EU' },
      // Sorted by language name: English, German.
      languages: [{ code: 'en' }, { code: 'de' }],
    });

    const fetched = await harness.execute<{ country: CountryData }>(COUNTRY, { code: 'zq' });
    expect(fetched.data!.country.name).toBe('Zedland');

    const listed = await harness.execute<{ countries: { code: string }[] }>(COUNTRIES, {
      filter: { name: 'zed' },
    });
    expect(listed.data!.countries).toEqual([{ code: 'ZQ' }]);
  });

  it('rejects invalid input with field errors', async () => {
    const result = await harness.execute(
      CREATE,
      { input: { ...validInput, code: 'ZZZ', phone: '+49', name: ' ' } },
      { apiKey },
    );

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    const fields = (result.errors![0]!.extensions!['fields'] as { field: string }[]).map(
      (error) => error.field,
    );
    expect(fields).toEqual(expect.arrayContaining(['code', 'phone', 'name']));
    expect(await countryCount()).toBe(252);
  });

  it('rejects a duplicate code with CONFLICT', async () => {
    const result = await harness.execute(
      CREATE,
      { input: { ...validInput, code: 'DE' } },
      { apiKey },
    );
    expect(errorCode(result)).toBe('CONFLICT');
  });

  it('rolls back the created node when the continent does not exist', async () => {
    const result = await harness.execute(
      CREATE,
      { input: { ...validInput, continentCode: 'XX' } },
      { apiKey },
    );

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    const fetched = await harness.execute<{ country: CountryData | null }>(COUNTRY, { code: 'ZQ' });
    expect(fetched.data!.country).toBeNull();
    expect(await countryCount()).toBe(252);
  });

  it('rolls back when a language does not exist', async () => {
    const result = await harness.execute(
      CREATE,
      { input: { ...validInput, languageCodes: ['en', 'zz'] } },
      { apiKey },
    );

    expect(errorCode(result)).toBe('BAD_USER_INPUT');
    expect(result.errors![0]!.message).toContain('zz');
    expect(await countryCount()).toBe(252);
  });
});

describe('updateCountry', () => {
  it('changes only the provided fields', async () => {
    const result = await harness.execute<{ updateCountry: CountryData }>(
      UPDATE,
      { code: 'de', input: { capital: 'Bonn' } },
      { apiKey },
    );

    expect(result.data!.updateCountry).toMatchObject({
      code: 'DE',
      name: 'Germany',
      capital: 'Bonn',
      phone: '49',
      continent: { code: 'EU' },
      languages: [{ code: 'de' }],
    });
  });

  it('clears a nullable field when it is null, and keeps it when omitted', async () => {
    const cleared = await harness.execute<{ updateCountry: CountryData }>(
      UPDATE,
      { code: 'DE', input: { currency: null } },
      { apiKey },
    );
    expect(cleared.data!.updateCountry.currency).toBeNull();
    expect(cleared.data!.updateCountry.capital).toBe('Berlin');
  });

  it('rejects null for a required field', async () => {
    const result = await harness.execute(UPDATE, { code: 'DE', input: { name: null } }, { apiKey });
    expect(errorCode(result)).toBe('BAD_USER_INPUT');
  });

  it('replaces continent and languages, and rolls back everything on an unknown language', async () => {
    const moved = await harness.execute<{ updateCountry: CountryData }>(
      UPDATE,
      { code: 'DE', input: { continentCode: 'AS', languageCodes: ['en'] } },
      { apiKey },
    );
    expect(moved.data!.updateCountry.continent.code).toBe('AS');
    expect(moved.data!.updateCountry.languages).toEqual([{ code: 'en' }]);

    const failed = await harness.execute(
      UPDATE,
      { code: 'DE', input: { name: 'Changed', languageCodes: ['zz'] } },
      { apiKey },
    );
    expect(errorCode(failed)).toBe('BAD_USER_INPUT');

    const after = await harness.execute<{ country: CountryData }>(COUNTRY, { code: 'DE' });
    expect(after.data!.country.name).toBe('Germany');
    expect(after.data!.country.languages).toEqual([{ code: 'en' }]);
  });

  it('returns NOT_FOUND for an unknown code', async () => {
    const result = await harness.execute(UPDATE, { code: 'ZZ', input: { name: 'X' } }, { apiKey });
    expect(errorCode(result)).toBe('NOT_FOUND');
  });
});

describe('deleteCountry', () => {
  it('deletes the country but keeps the shared continent and language nodes', async () => {
    const result = await harness.execute<{ deleteCountry: boolean }>(
      DELETE,
      { code: 'de' },
      { apiKey },
    );
    expect(result.data!.deleteCountry).toBe(true);
    expect(await countryCount()).toBe(251);

    const fetched = await harness.execute<{ country: CountryData | null }>(COUNTRY, { code: 'DE' });
    expect(fetched.data!.country).toBeNull();

    const continents = await harness.execute<{ continents: { code: string }[] }>(
      'query { continents { code } }',
    );
    expect(continents.data!.continents).toHaveLength(7);
    const languages = await harness.execute<{ languages: { code: string }[] }>(
      'query { languages { code } }',
    );
    expect(languages.data!.languages.map((language) => language.code)).toContain('de');
  });

  it('returns NOT_FOUND for an unknown code', async () => {
    const result = await harness.execute(DELETE, { code: 'ZZ' }, { apiKey });
    expect(errorCode(result)).toBe('NOT_FOUND');
  });
});
