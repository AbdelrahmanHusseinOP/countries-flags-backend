import DataLoader from 'dataloader';

import type { Database } from './db/database.js';
import type { ContinentRecord, CountryRecord, LanguageRecord } from './db/records.js';
import {
  findContinentsByCountryCodes,
  findCountriesByContinentCodes,
  findCountriesByLanguageCodes,
  findLanguagesByCountryCodes,
} from './repositories/country-repository.js';

export interface Loaders {
  continentByCountry: DataLoader<string, ContinentRecord>;
  languagesByCountry: DataLoader<string, LanguageRecord[]>;
  countriesByContinent: DataLoader<string, CountryRecord[]>;
  countriesByLanguage: DataLoader<string, CountryRecord[]>;
}

/**
 * Created once per request. Each loader collects the keys requested while one level of the query
 * resolves and fetches them with a single Cypher statement, so nested fields never cause N+1.
 */
export function createLoaders(db: Database): Loaders {
  return {
    continentByCountry: new DataLoader(async (codes) => {
      const found = await findContinentsByCountryCodes(db, codes);
      return codes.map((code) => found.get(code) ?? new Error(`Country ${code} has no continent`));
    }),
    languagesByCountry: new DataLoader(async (codes) => {
      const found = await findLanguagesByCountryCodes(db, codes);
      return codes.map((code) => found.get(code) ?? []);
    }),
    countriesByContinent: new DataLoader(async (codes) => {
      const found = await findCountriesByContinentCodes(db, codes);
      return codes.map((code) => found.get(code) ?? []);
    }),
    countriesByLanguage: new DataLoader(async (codes) => {
      const found = await findCountriesByLanguageCodes(db, codes);
      return codes.map((code) => found.get(code) ?? []);
    }),
  };
}
