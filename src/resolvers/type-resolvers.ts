import type {
  ContinentResolvers,
  CountryResolvers,
  LanguageResolvers,
} from '../generated/graphql.js';

export const Country: CountryResolvers = {
  continent: (country, _args, { loaders }) => loaders.continentByCountry.load(country.code),
  languages: (country, _args, { loaders }) => loaders.languagesByCountry.load(country.code),
};

export const Continent: ContinentResolvers = {
  countries: (continent, _args, { loaders }) => loaders.countriesByContinent.load(continent.code),
};

export const Language: LanguageResolvers = {
  countries: (language, _args, { loaders }) => loaders.countriesByLanguage.load(language.code),
};
