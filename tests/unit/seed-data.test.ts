import { describe, expect, it } from 'vitest';

import { buildSeedData, SeedValidationError, type SourceData } from '../../src/seed/seed-data.js';

const source = (overrides: Partial<SourceData['countries'][string]> = {}): SourceData => ({
  continents: { EU: 'Europe' },
  languages: { de: { name: 'German' } },
  countries: {
    DE: {
      name: 'Germany',
      native: 'Deutschland',
      phone: [49],
      continent: 'EU',
      capital: 'Berlin',
      currency: ['EUR'],
      languages: ['de'],
      ...overrides,
    },
  },
  emojiFor: () => '🇩🇪',
});

describe('buildSeedData', () => {
  it('validates and converts the real dataset', () => {
    const data = buildSeedData();
    expect(data.countries).toHaveLength(252);
    expect(data.continents).toHaveLength(7);
    expect(data.countries.find((country) => country.code === 'AQ')).toMatchObject({
      capital: null,
      currency: null,
      phone: '672',
      languageCodes: [],
    });
    expect(data.countries.find((country) => country.code === 'DO')?.phone).toBe('1809,1829,1849');
  });

  it('joins lists into comma-separated strings', () => {
    const data = buildSeedData(source({ phone: [1, 2], currency: ['USD', 'USN'] }));
    expect(data.countries[0]).toMatchObject({ phone: '1,2', currency: 'USD,USN' });
  });

  it('rejects an unknown continent', () => {
    expect(() => buildSeedData(source({ continent: 'AS' }))).toThrow(SeedValidationError);
  });

  it('rejects an unknown language', () => {
    expect(() => buildSeedData(source({ languages: ['xx'] }))).toThrow('unknown languages xx');
  });

  it('rejects a malformed phone code', () => {
    expect(() => buildSeedData(source({ phone: [123456] }))).toThrow('DE: phone');
  });
});
