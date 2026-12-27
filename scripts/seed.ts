import { loadConfig } from '../src/config.js';
import { createDriver } from '../src/db/driver.js';
import { createLogger } from '../src/logger.js';
import { runSeed } from '../src/seed/run-seed.js';
import { buildSeedData } from '../src/seed/seed-data.js';

const config = loadConfig();
const log = createLogger(config.logLevel, config.nodeEnv === 'development');
const driver = createDriver(config.neo4j);

try {
  const data = buildSeedData();
  log.info(
    {
      continents: data.continents.length,
      languages: data.languages.length,
      countries: data.countries.length,
    },
    'Seed data validated',
  );
  const counts = await runSeed(driver, config.neo4j.database, data);
  log.info({ database: config.neo4j.database, ...counts }, 'Seed complete');
} catch (error) {
  log.fatal({ err: error }, 'Seed failed');
  process.exitCode = 1;
} finally {
  await driver.close();
}
