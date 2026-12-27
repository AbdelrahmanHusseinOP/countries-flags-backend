import { describe, expect, it } from 'vitest';

import {
  validateCountryFilterName,
  validateCreateCountry,
  validateUpdateCountry,
} from '../../src/validation.js';

const valid = {
  code: ' de ',
  name: ' Germany ',
  native: 'Deutschland',
  capital: 'Berlin',
  emoji: '🇩🇪',
  currency: 'EUR',
  phone: '49',
  continentCode: 'eu',
  languageCodes: ['DE', 'de'],
};

function fieldsOf(result: ReturnType<typeof validateCreateCountry>): string[] {
  return result.ok ? [] : result.errors.map((error) => error.field);
}

describe('validateCreateCountry', () => {
  it('normalises codes, trims text and de-duplicates languages', () => {
    const result = validateCreateCountry(valid);
    expect(result).toEqual({
      ok: true,
      value: {
        country: {
          code: 'DE',
          name: 'Germany',
          native: 'Deutschland',
          capital: 'Berlin',
          emoji: '🇩🇪',
          currency: 'EUR',
          phone: '49',
        },
        continentCode: 'EU',
        languageCodes: ['de'],
      },
    });
  });

  it('stores an empty capital or currency as null', () => {
    const result = validateCreateCountry({ ...valid, capital: '', currency: '  ' });
    expect(result.ok && result.value.country).toMatchObject({ capital: null, currency: null });
  });

  it.each([
    ['code', { code: 'DEU' }],
    ['code', { code: '1A' }],
    ['phone', { phone: '+49' }],
    ['phone', { phone: '12345' }],
    ['phone', { phone: '1,' }],
    ['currency', { currency: 'euro' }],
    ['name', { name: '   ' }],
    ['name', { name: 'x'.repeat(101) }],
    ['continentCode', { continentCode: 'EUR' }],
    ['languageCodes', { languageCodes: ['english'] }],
  ])('rejects an invalid %s', (field, override) => {
    expect(fieldsOf(validateCreateCountry({ ...valid, ...override }))).toContain(field);
  });

  it('accepts multiple phone and currency codes', () => {
    const result = validateCreateCountry({
      ...valid,
      phone: '1809,1829,1849',
      currency: 'USD,USN',
    });
    expect(result.ok).toBe(true);
  });

  it('reports every problem at once', () => {
    const result = validateCreateCountry({ ...valid, code: '', phone: 'x', emoji: '' });
    expect(fieldsOf(result)).toEqual(expect.arrayContaining(['code', 'phone', 'emoji']));
  });
});

describe('validateUpdateCountry', () => {
  it('keeps only the provided fields', () => {
    expect(validateUpdateCountry({ capital: ' Bonn ' })).toEqual({
      ok: true,
      value: { changes: { capital: 'Bonn' } },
    });
  });

  it('treats null as "clear" for nullable fields', () => {
    expect(validateUpdateCountry({ capital: null, currency: null })).toEqual({
      ok: true,
      value: { changes: { capital: null, currency: null } },
    });
  });

  it('treats an omitted field as "unchanged"', () => {
    expect(validateUpdateCountry({})).toEqual({ ok: true, value: { changes: {} } });
  });

  it.each(['name', 'native', 'emoji', 'phone', 'continentCode', 'languageCodes'] as const)(
    'rejects null for the required field %s',
    (field) => {
      const result = validateUpdateCountry({ [field]: null });
      expect(result.ok ? [] : result.errors.map((error) => error.field)).toEqual([field]);
    },
  );

  it('normalises relationship codes', () => {
    expect(validateUpdateCountry({ continentCode: 'as', languageCodes: ['EN'] })).toEqual({
      ok: true,
      value: { changes: {}, continentCode: 'AS', languageCodes: ['en'] },
    });
  });
});

describe('validateCountryFilterName', () => {
  it('trims, treats blank as no filter and caps the length', () => {
    expect(validateCountryFilterName('  ger ')).toBe('ger');
    expect(validateCountryFilterName('   ')).toBeNull();
    expect(validateCountryFilterName(undefined)).toBeNull();
    expect(validateCountryFilterName('x'.repeat(500))).toHaveLength(100);
  });
});
