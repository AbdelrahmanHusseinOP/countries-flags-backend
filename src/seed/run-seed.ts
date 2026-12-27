import type { Driver } from 'neo4j-driver';

import { ensureSchema } from '../db/schema-setup.js';
import type { SeedData } from './seed-data.js';

export interface SeedCounts {
  continents: number;
  languages: number;
  countries: number;
  inContinent: number;
  speaks: number;
}

/**
 * Loads the data with MERGE in one write transaction, so running it again updates values in place
 * instead of duplicating nodes or relationships. Countries created through the API are kept.
 */
export async function runSeed(
  driver: Driver,
  database: string,
  data: SeedData,
): Promise<SeedCounts> {
  await ensureSchema(driver, database);

  const session = driver.session({ database });
  try {
    await session.executeWrite(async (tx) => {
      await tx.run(
        `UNWIND $continents AS row
         MERGE (ct:Continent {code: row.code})
         SET ct.name = row.name`,
        { continents: data.continents },
      );
      await tx.run(
        `UNWIND $languages AS row
         MERGE (l:Language {code: row.code})
         SET l.name = row.name`,
        { languages: data.languages },
      );
      await tx.run(
        `UNWIND $countries AS row
         MERGE (c:Country {code: row.code})
         SET c.name = row.name, c.native = row.native, c.capital = row.capital,
             c.emoji = row.emoji, c.currency = row.currency, c.phone = row.phone
         WITH c, row
         MATCH (ct:Continent {code: row.continentCode})
         OPTIONAL MATCH (c)-[old:IN_CONTINENT]->(previous:Continent) WHERE previous <> ct
         DELETE old
         MERGE (c)-[:IN_CONTINENT]->(ct)`,
        { countries: data.countries },
      );
      await tx.run(
        `UNWIND $countries AS row
         MATCH (c:Country {code: row.code})
         OPTIONAL MATCH (c)-[old:SPEAKS]->(l:Language) WHERE NOT l.code IN row.languageCodes
         DELETE old
         WITH DISTINCT c, row
         UNWIND row.languageCodes AS languageCode
         MATCH (l:Language {code: languageCode})
         MERGE (c)-[:SPEAKS]->(l)`,
        { countries: data.countries },
      );
    });
    return await countGraph(driver, database);
  } finally {
    await session.close();
  }
}

export async function countGraph(driver: Driver, database: string): Promise<SeedCounts> {
  const session = driver.session({ database });
  try {
    const result = await session.run(
      `CALL () { MATCH (n:Continent) RETURN count(n) AS continents }
       CALL () { MATCH (n:Language) RETURN count(n) AS languages }
       CALL () { MATCH (n:Country) RETURN count(n) AS countries }
       CALL () { MATCH ()-[r:IN_CONTINENT]->() RETURN count(r) AS inContinent }
       CALL () { MATCH ()-[r:SPEAKS]->() RETURN count(r) AS speaks }
       RETURN continents, languages, countries, inContinent, speaks`,
    );
    const record = result.records[0]!;
    return {
      continents: Number(record.get('continents')),
      languages: Number(record.get('languages')),
      countries: Number(record.get('countries')),
      inContinent: Number(record.get('inContinent')),
      speaks: Number(record.get('speaks')),
    };
  } finally {
    await session.close();
  }
}
