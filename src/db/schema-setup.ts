import type { Driver } from 'neo4j-driver';

export const SCHEMA_STATEMENTS = [
  'CREATE CONSTRAINT country_code_unique IF NOT EXISTS FOR (c:Country) REQUIRE c.code IS UNIQUE',
  'CREATE CONSTRAINT continent_code_unique IF NOT EXISTS FOR (c:Continent) REQUIRE c.code IS UNIQUE',
  'CREATE CONSTRAINT language_code_unique IF NOT EXISTS FOR (l:Language) REQUIRE l.code IS UNIQUE',
  'CREATE INDEX country_name IF NOT EXISTS FOR (c:Country) ON (c.name)',
];

/** Creates the constraints and index. Safe to run on every start. */
export async function ensureSchema(driver: Driver, database: string): Promise<void> {
  const session = driver.session({ database });
  try {
    for (const statement of SCHEMA_STATEMENTS) {
      await session.run(statement);
    }
  } finally {
    await session.close();
  }
}
