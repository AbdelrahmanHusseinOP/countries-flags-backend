import {
  continents as sourceContinents,
  countries as sourceCountries,
  getEmojiFlag,
  languages as sourceLanguages,
  type TCountryCode,
} from 'countries-list';

import type { ContinentRecord, LanguageRecord } from '../db/records.js';
import type { CountryProperties } from '../repositories/country-repository.js';
import { validateCreateCountry } from '../validation.js';

export interface SeedCountry extends CountryProperties {
  continentCode: string;
  languageCodes: string[];
}

export interface SeedData {
  continents: ContinentRecord[];
  languages: LanguageRecord[];
  countries: SeedCountry[];
}

export class SeedValidationError extends Error {
  override readonly name = 'SeedValidationError';

  constructor(readonly problems: string[]) {
    super(`Seed data is invalid:\n${problems.join('\n')}`);
  }
}

export interface SourceCountry {
  name: string;
  native: string;
  phone: readonly number[];
  continent: string;
  capital: string;
  currency: readonly string[];
  languages: readonly string[];
}

export interface SourceData {
  continents: Record<string, string>;
  languages: Record<string, { name: string }>;
  countries: Record<string, SourceCountry>;
  emojiFor: (code: string) => string;
}

export function defaultSource(): SourceData {
  return {
    continents: sourceContinents,
    languages: sourceLanguages,
    countries: sourceCountries,
    emojiFor: (code) => getEmojiFlag(code as TCountryCode),
  };
}

/**
 * Converts the countries-list data into graph records, validating every country with the same
 * rules the API applies to createCountry, plus referential checks (continent and languages exist).
 * Lists become comma-separated strings, matching the format the frontend has always shown.
 */
export function buildSeedData(source: SourceData = defaultSource()): SeedData {
  const problems: string[] = [];

  const continents = Object.entries(source.continents).map(([code, name]) => ({ code, name }));
  const continentCodes = new Set(continents.map((continent) => continent.code));

  const languages = Object.entries(source.languages).map(([code, language]) => ({
    code,
    name: language.name,
  }));
  const languageCodes = new Set(languages.map((language) => language.code));

  const countries: SeedCountry[] = [];
  for (const [code, country] of Object.entries(source.countries)) {
    const result = validateCreateCountry({
      code,
      name: country.name,
      native: country.native,
      capital: country.capital,
      emoji: source.emojiFor(code),
      currency: country.currency.join(','),
      phone: country.phone.join(','),
      continentCode: country.continent,
      languageCodes: country.languages,
    });

    if (!result.ok) {
      problems.push(...result.errors.map((error) => `${code}: ${error.message}`));
      continue;
    }

    const { country: properties, continentCode, languageCodes: codes } = result.value;
    if (!continentCodes.has(continentCode)) {
      problems.push(`${code}: unknown continent ${continentCode}`);
    }
    const unknownLanguages = codes.filter((languageCode) => !languageCodes.has(languageCode));
    if (unknownLanguages.length) {
      problems.push(`${code}: unknown languages ${unknownLanguages.join(', ')}`);
    }

    countries.push({ ...properties, continentCode, languageCodes: codes });
  }

  if (problems.length) {
    throw new SeedValidationError(problems);
  }
  return { continents, languages, countries };
}
