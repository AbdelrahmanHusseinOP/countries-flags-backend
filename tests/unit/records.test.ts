import { describe, expect, it } from 'vitest';

import { toContinentRecord, toCountryRecord } from '../../src/db/records.js';

describe('toCountryRecord', () => {
  it('maps node properties, turning missing optional properties into null', () => {
    expect(
      toCountryRecord({
        code: 'AQ',
        name: 'Antarctica',
        native: 'Antarctica',
        emoji: '🇦🇶',
        phone: '672',
      }),
    ).toEqual({
      code: 'AQ',
      name: 'Antarctica',
      native: 'Antarctica',
      capital: null,
      emoji: '🇦🇶',
      currency: null,
      phone: '672',
    });
  });

  it('throws when a required property is missing', () => {
    expect(() => toCountryRecord({ code: 'DE', name: 'Germany' })).toThrow('native');
  });
});

describe('toContinentRecord', () => {
  it('maps code and name', () => {
    expect(toContinentRecord({ code: 'EU', name: 'Europe', extra: 1 })).toEqual({
      code: 'EU',
      name: 'Europe',
    });
  });
});
