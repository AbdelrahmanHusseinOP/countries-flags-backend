import type { QueryResolvers } from '../generated/graphql.js';
import {
  findContinents,
  findCountries,
  findCountryByCode,
  findLanguages,
} from '../repositories/country-repository.js';
import {
  normalizeContinentCode,
  normalizeCountryCode,
  validateCountryFilterName,
} from '../validation.js';

export const Query: QueryResolvers = {
  countries: (_parent, { filter }, { db, maxCountries }) =>
    findCountries(db, {
      name: validateCountryFilterName(filter?.name),
      continentCode: filter?.continentCode ? normalizeContinentCode(filter.continentCode) : null,
      limit: maxCountries,
    }),

  country: (_parent, { code }, { db }) => findCountryByCode(db, normalizeCountryCode(code)),

  continents: (_parent, _args, { db }) => findContinents(db),

  languages: (_parent, _args, { db }) => findLanguages(db),
};
