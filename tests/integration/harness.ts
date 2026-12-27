import type { ApolloServer } from '@apollo/server';
import type { Driver } from 'neo4j-driver';

import { loadConfig, type Config } from '../../src/config.js';
import { createContext, type GraphQLContext } from '../../src/context.js';
import { createDriver } from '../../src/db/driver.js';
import { createLogger } from '../../src/logger.js';
import { runSeed } from '../../src/seed/run-seed.js';
import { buildSeedData } from '../../src/seed/seed-data.js';
import { createApolloServer } from '../../src/server.js';

export interface GraphQLResult<TData = Record<string, unknown>> {
  data?: TData | null;
  errors?: readonly { message: string; extensions?: Record<string, unknown> }[];
  cypherQueries: number;
}

export interface Harness {
  config: Config;
  driver: Driver;
  execute<TData = Record<string, unknown>>(
    query: string,
    variables?: Record<string, unknown>,
    options?: { apiKey?: string },
  ): Promise<GraphQLResult<TData>>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Runs GraphQL operations through the real Apollo Server and a real Neo4j test database.
 * Refuses to start unless NEO4J_DATABASE names a test database, because reset() wipes it.
 * ALLOW_TEST_DATABASE must name the database exactly to wipe one without "test" in its name
 * (CI's throwaway Community container only has `neo4j`).
 */
export async function createHarness(): Promise<Harness> {
  const config = loadConfig();
  const database = config.neo4j.database;
  if (!/test/i.test(database) && process.env['ALLOW_TEST_DATABASE'] !== database) {
    throw new Error(
      `Integration tests wipe the database. NEO4J_DATABASE="${config.neo4j.database}" does not look like a test database.`,
    );
  }

  const log = createLogger('silent', false);
  const driver = createDriver(config.neo4j);
  await driver.verifyConnectivity({ database: config.neo4j.database });

  const apollo: ApolloServer<GraphQLContext> = createApolloServer({
    introspection: true,
    maxQueryDepth: config.maxQueryDepth,
  });
  await apollo.start();

  const seedData = buildSeedData();

  return {
    config,
    driver,
    async execute(query, variables, options) {
      const contextValue = createContext(
        {
          driver,
          database: config.neo4j.database,
          apiKey: config.apiKey,
          maxCountries: config.maxCountries,
          log,
        },
        options?.apiKey,
      );
      const response = await apollo.executeOperation(
        { query, ...(variables ? { variables } : {}) },
        { contextValue },
      );
      if (response.body.kind !== 'single') {
        throw new Error('Expected a single GraphQL result');
      }
      const { data, errors } = response.body.singleResult;
      return {
        data: data as never,
        ...(errors ? { errors } : {}),
        cypherQueries: contextValue.db.stats.count,
      };
    },
    async reset() {
      const session = driver.session({ database: config.neo4j.database });
      try {
        await session.run('MATCH (n) DETACH DELETE n');
      } finally {
        await session.close();
      }
      await runSeed(driver, config.neo4j.database, seedData);
    },
    async close() {
      await apollo.stop();
      await driver.close();
    },
  };
}

export function errorCode(result: GraphQLResult<unknown>): unknown {
  return result.errors?.[0]?.extensions?.['code'];
}
