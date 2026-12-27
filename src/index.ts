import { createServer } from 'node:http';

import { loadConfig } from './config.js';
import { createDriver } from './db/driver.js';
import { ensureSchema } from './db/schema-setup.js';
import { createLogger } from './logger.js';
import { createApolloServer, createApp } from './server.js';

const config = loadConfig();
const log = createLogger(config.logLevel, config.nodeEnv === 'development');
const driver = createDriver(config.neo4j);

async function main(): Promise<void> {
  await driver.verifyConnectivity({ database: config.neo4j.database });
  await ensureSchema(driver, config.neo4j.database);

  const httpServer = createServer();
  const apollo = createApolloServer({
    introspection: config.nodeEnv !== 'production',
    maxQueryDepth: config.maxQueryDepth,
    httpServer,
  });
  await apollo.start();
  httpServer.on('request', createApp({ config, driver, log, apollo }));

  await new Promise<void>((resolve) => httpServer.listen(config.port, resolve));
  log.info(
    {
      port: config.port,
      database: config.neo4j.database,
      introspection: config.nodeEnv !== 'production',
    },
    `Countries API ready at http://localhost:${config.port}/graphql`,
  );

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info({ signal }, 'Shutting down');
    try {
      await apollo.stop();
    } catch (error) {
      log.error({ err: error }, 'Error while stopping Apollo Server');
    } finally {
      await driver.close();
      process.exit(0);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch(async (error: unknown) => {
  log.fatal({ err: error }, 'Failed to start the Countries API');
  await driver.close();
  process.exit(1);
});
