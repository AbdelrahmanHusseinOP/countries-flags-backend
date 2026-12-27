import neo4j, { type Driver } from 'neo4j-driver';

import type { Config } from '../config.js';

export function createDriver(config: Config['neo4j']): Driver {
  return neo4j.driver(config.uri, neo4j.auth.basic(config.user, config.password), {
    disableLosslessIntegers: true,
  });
}
