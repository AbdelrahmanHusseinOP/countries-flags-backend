import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';

import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { expressMiddleware } from '@as-integrations/express5';
import cors from 'cors';
import express, { type Express } from 'express';
import depthLimit from 'graphql-depth-limit';
import type { Driver } from 'neo4j-driver';

import type { Config } from './config.js';
import { createContext, type ContextDependencies, type GraphQLContext } from './context.js';
import { formatError } from './errors.js';
import type { Logger } from './logger.js';
import { loggingPlugin } from './plugins/logging-plugin.js';
import { resolvers } from './resolvers/index.js';

export const typeDefs = readFileSync(new URL('./schema/schema.graphql', import.meta.url), 'utf8');

export interface ApolloOptions {
  introspection: boolean;
  maxQueryDepth: number;
  httpServer?: Server;
}

export function createApolloServer(options: ApolloOptions): ApolloServer<GraphQLContext> {
  return new ApolloServer<GraphQLContext>({
    typeDefs,
    resolvers,
    introspection: options.introspection,
    includeStacktraceInErrorResponses: false,
    validationRules: [depthLimit(options.maxQueryDepth)],
    formatError,
    plugins: [
      loggingPlugin(),
      ...(options.httpServer
        ? [ApolloServerPluginDrainHttpServer({ httpServer: options.httpServer })]
        : []),
    ],
  });
}

export interface AppDependencies {
  config: Config;
  driver: Driver;
  log: Logger;
  apollo: ApolloServer<GraphQLContext>;
}

export function createApp({ config, driver, log, apollo }: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');

  const contextDeps: ContextDependencies = {
    driver,
    database: config.neo4j.database,
    apiKey: config.apiKey,
    maxCountries: config.maxCountries,
    log,
  };

  app.get('/health', async (_req, res) => {
    try {
      await driver.verifyConnectivity({ database: config.neo4j.database });
      res.json({ status: 'ok', neo4j: 'up' });
    } catch (error) {
      log.error({ err: error }, 'Health check failed: Neo4j is unreachable');
      res.status(503).json({ status: 'unavailable', neo4j: 'down' });
    }
  });

  app.use(
    '/graphql',
    cors({
      origin: config.corsOrigins,
      allowedHeaders: ['content-type', 'x-api-key', 'apollo-require-preflight'],
      methods: ['GET', 'POST', 'OPTIONS'],
    }),
    express.json({ limit: '100kb' }),
    expressMiddleware(apollo, {
      context: async ({ req }) => createContext(contextDeps, req.get('x-api-key')),
    }),
  );

  return app;
}
