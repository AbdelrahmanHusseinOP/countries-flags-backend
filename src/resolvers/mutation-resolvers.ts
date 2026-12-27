import type { GraphQLContext } from '../context.js';
import {
  badUserInput,
  conflict,
  isConstraintViolation,
  notFound,
  unauthenticated,
} from '../errors.js';
import type { MutationResolvers } from '../generated/graphql.js';
import {
  insertCountry,
  patchCountry,
  removeCountry,
  setCountryContinent,
  setCountryLanguages,
} from '../repositories/country-repository.js';
import type { WriteTransaction } from '../db/database.js';
import {
  normalizeCountryCode,
  validateCreateCountry,
  validateUpdateCountry,
  type ValidationResult,
} from '../validation.js';

function requireApiKey(context: GraphQLContext): void {
  if (!context.apiKeyValid) {
    throw unauthenticated();
  }
}

function unwrap<T>(result: ValidationResult<T>): T {
  if (!result.ok) {
    throw badUserInput('Invalid input', result.errors);
  }
  return result.value;
}

/** Throwing inside the transaction rolls back everything done before, including the created node. */
async function linkRelationships(
  tx: WriteTransaction,
  code: string,
  continentCode: string | undefined,
  languageCodes: readonly string[] | undefined,
): Promise<void> {
  if (continentCode !== undefined && !(await setCountryContinent(tx, code, continentCode))) {
    throw badUserInput(`Continent ${continentCode} does not exist`, [
      { field: 'continentCode', message: `Unknown continent ${continentCode}` },
    ]);
  }
  if (languageCodes !== undefined) {
    const missing = await setCountryLanguages(tx, code, languageCodes);
    if (missing.length) {
      throw badUserInput(`Languages do not exist: ${missing.join(', ')}`, [
        { field: 'languageCodes', message: `Unknown languages: ${missing.join(', ')}` },
      ]);
    }
  }
}

export const Mutation: MutationResolvers = {
  createCountry: async (_parent, { input }, context) => {
    requireApiKey(context);
    const { country, continentCode, languageCodes } = unwrap(validateCreateCountry(input));

    try {
      return await context.db.write(async (tx) => {
        const created = await insertCountry(tx, country);
        await linkRelationships(tx, created.code, continentCode, languageCodes);
        return created;
      });
    } catch (error) {
      if (isConstraintViolation(error)) {
        throw conflict(`A country with code ${country.code} already exists`);
      }
      throw error;
    }
  },

  updateCountry: async (_parent, { code, input }, context) => {
    requireApiKey(context);
    const countryCode = normalizeCountryCode(code);
    const { changes, continentCode, languageCodes } = unwrap(validateUpdateCountry(input));

    return context.db.write(async (tx) => {
      const updated = await patchCountry(tx, countryCode, changes);
      if (!updated) {
        throw notFound(`Country ${countryCode} not found`);
      }
      await linkRelationships(tx, countryCode, continentCode, languageCodes);
      return updated;
    });
  },

  deleteCountry: async (_parent, { code }, context) => {
    requireApiKey(context);
    const countryCode = normalizeCountryCode(code);
    const deleted = await context.db.write((tx) => removeCountry(tx, countryCode));
    if (!deleted) {
      throw notFound(`Country ${countryCode} not found`);
    }
    return true;
  },
};
