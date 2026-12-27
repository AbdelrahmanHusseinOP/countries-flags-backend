import neo4j from 'neo4j-driver';

import type { Database, WriteTransaction } from '../db/database.js';
import {
  toContinentRecord,
  toCountryRecord,
  toLanguageRecord,
  type ContinentRecord,
  type CountryRecord,
  type LanguageRecord,
} from '../db/records.js';

type Properties = Record<string, unknown>;

export interface CountrySearch {
  name: string | null;
  continentCode: string | null;
  limit: number;
}

export async function findCountries(db: Database, search: CountrySearch): Promise<CountryRecord[]> {
  const rows = await db.read<{ country: Properties }>(
    `MATCH (c:Country)
     WHERE ($name IS NULL OR toLower(c.name) CONTAINS toLower($name))
       AND ($continentCode IS NULL
            OR EXISTS { (c)-[:IN_CONTINENT]->(:Continent {code: $continentCode}) })
     RETURN c {.*} AS country
     ORDER BY c.name
     LIMIT $limit`,
    { name: search.name, continentCode: search.continentCode, limit: neo4j.int(search.limit) },
  );
  return rows.map((row) => toCountryRecord(row.country));
}

export async function findCountryByCode(db: Database, code: string): Promise<CountryRecord | null> {
  const rows = await db.read<{ country: Properties }>(
    'MATCH (c:Country {code: $code}) RETURN c {.*} AS country',
    { code },
  );
  const row = rows[0];
  return row ? toCountryRecord(row.country) : null;
}

export async function findContinents(db: Database): Promise<ContinentRecord[]> {
  const rows = await db.read<{ continent: Properties }>(
    'MATCH (ct:Continent) RETURN ct {.*} AS continent ORDER BY ct.name',
  );
  return rows.map((row) => toContinentRecord(row.continent));
}

export async function findLanguages(db: Database): Promise<LanguageRecord[]> {
  const rows = await db.read<{ language: Properties }>(
    'MATCH (l:Language) RETURN l {.*} AS language ORDER BY l.name',
  );
  return rows.map((row) => toLanguageRecord(row.language));
}

/** One query for any number of countries: returns each country's continent keyed by country code. */
export async function findContinentsByCountryCodes(
  db: Database,
  countryCodes: readonly string[],
): Promise<Map<string, ContinentRecord>> {
  const rows = await db.read<{ code: string; continent: Properties }>(
    `UNWIND $codes AS code
     MATCH (:Country {code: code})-[:IN_CONTINENT]->(ct:Continent)
     RETURN code, ct {.*} AS continent`,
    { codes: countryCodes },
  );
  return new Map(rows.map((row) => [row.code, toContinentRecord(row.continent)]));
}

/** One query for any number of countries: returns each country's languages sorted by name. */
export async function findLanguagesByCountryCodes(
  db: Database,
  countryCodes: readonly string[],
): Promise<Map<string, LanguageRecord[]>> {
  const rows = await db.read<{ code: string; languages: Properties[] }>(
    `UNWIND $codes AS code
     MATCH (:Country {code: code})-[:SPEAKS]->(l:Language)
     WITH code, l ORDER BY l.name
     RETURN code, collect(l {.*}) AS languages`,
    { codes: countryCodes },
  );
  return new Map(rows.map((row) => [row.code, row.languages.map(toLanguageRecord)]));
}

/** One query for any number of continents: returns their countries sorted by name. */
export async function findCountriesByContinentCodes(
  db: Database,
  continentCodes: readonly string[],
): Promise<Map<string, CountryRecord[]>> {
  const rows = await db.read<{ code: string; countries: Properties[] }>(
    `UNWIND $codes AS code
     MATCH (c:Country)-[:IN_CONTINENT]->(:Continent {code: code})
     WITH code, c ORDER BY c.name
     RETURN code, collect(c {.*}) AS countries`,
    { codes: continentCodes },
  );
  return new Map(rows.map((row) => [row.code, row.countries.map(toCountryRecord)]));
}

/** One query for any number of languages: returns the countries speaking them, sorted by name. */
export async function findCountriesByLanguageCodes(
  db: Database,
  languageCodes: readonly string[],
): Promise<Map<string, CountryRecord[]>> {
  const rows = await db.read<{ code: string; countries: Properties[] }>(
    `UNWIND $codes AS code
     MATCH (c:Country)-[:SPEAKS]->(:Language {code: code})
     WITH code, c ORDER BY c.name
     RETURN code, collect(c {.*}) AS countries`,
    { codes: languageCodes },
  );
  return new Map(rows.map((row) => [row.code, row.countries.map(toCountryRecord)]));
}

export interface CountryProperties {
  code: string;
  name: string;
  native: string;
  capital: string | null;
  emoji: string;
  currency: string | null;
  phone: string;
}

export async function insertCountry(
  tx: WriteTransaction,
  properties: CountryProperties,
): Promise<CountryRecord> {
  const rows = await tx.run<{ country: Properties }>(
    'CREATE (c:Country $properties) RETURN c {.*} AS country',
    { properties },
  );
  return toCountryRecord(rows[0]!.country);
}

/** Applies a partial update. A null value removes the property. Returns null when the code is unknown. */
export async function patchCountry(
  tx: WriteTransaction,
  code: string,
  changes: Partial<Omit<CountryProperties, 'code'>>,
): Promise<CountryRecord | null> {
  const rows = await tx.run<{ country: Properties }>(
    'MATCH (c:Country {code: $code}) SET c += $changes RETURN c {.*} AS country',
    { code, changes },
  );
  const row = rows[0];
  return row ? toCountryRecord(row.country) : null;
}

/** Points the country at a continent, replacing any previous one. Returns false when the continent is unknown. */
export async function setCountryContinent(
  tx: WriteTransaction,
  code: string,
  continentCode: string,
): Promise<boolean> {
  await tx.run('MATCH (:Country {code: $code})-[r:IN_CONTINENT]->() DELETE r', { code });
  const rows = await tx.run<{ linked: number }>(
    `MATCH (c:Country {code: $code}), (ct:Continent {code: $continentCode})
     MERGE (c)-[:IN_CONTINENT]->(ct)
     RETURN count(ct) AS linked`,
    { code, continentCode },
  );
  return (rows[0]?.linked ?? 0) === 1;
}

/** Replaces the country's languages. Returns the codes that do not exist, so the caller can roll back. */
export async function setCountryLanguages(
  tx: WriteTransaction,
  code: string,
  languageCodes: readonly string[],
): Promise<string[]> {
  await tx.run('MATCH (:Country {code: $code})-[r:SPEAKS]->() DELETE r', { code });
  const rows = await tx.run<{ missing: string[] }>(
    `MATCH (c:Country {code: $code})
     UNWIND $languageCodes AS languageCode
     OPTIONAL MATCH (l:Language {code: languageCode})
     FOREACH (_ IN CASE WHEN l IS NULL THEN [] ELSE [1] END | MERGE (c)-[:SPEAKS]->(l))
     WITH languageCode, l WHERE l IS NULL
     RETURN collect(languageCode) AS missing`,
    { code, languageCodes },
  );
  return rows[0]?.missing ?? [];
}

/** Deletes the country and its relationships only. Returns false when the code is unknown. */
export async function removeCountry(tx: WriteTransaction, code: string): Promise<boolean> {
  const rows = await tx.run<{ deleted: number }>(
    `MATCH (c:Country {code: $code})
     DETACH DELETE c
     RETURN count(*) AS deleted`,
    { code },
  );
  return (rows[0]?.deleted ?? 0) > 0;
}
