import { createHash, timingSafeEqual } from 'node:crypto';

import type { Driver } from 'neo4j-driver';

import { Database } from './db/database.js';
import { createLoaders, type Loaders } from './loaders.js';
import type { Logger } from './logger.js';

export interface GraphQLContext {
  driver: Driver;
  db: Database;
  loaders: Loaders;
  /** True when the request carried the configured API key. The key itself is never stored here. */
  apiKeyValid: boolean;
  maxCountries: number;
  log: Logger;
}

export interface ContextDependencies {
  driver: Driver;
  database: string;
  apiKey: string;
  maxCountries: number;
  log: Logger;
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Constant-time comparison. Hashing first makes both buffers the same length. */
export function isApiKeyValid(provided: string | undefined, expected: string): boolean {
  if (!provided) {
    return false;
  }
  return timingSafeEqual(digest(provided), digest(expected));
}

export function createContext(
  deps: ContextDependencies,
  providedApiKey: string | undefined,
): GraphQLContext {
  const db = new Database(deps.driver, deps.database, deps.log);
  return {
    driver: deps.driver,
    db,
    loaders: createLoaders(db),
    apiKeyValid: isApiKeyValid(providedApiKey, deps.apiKey),
    maxCountries: deps.maxCountries,
    log: deps.log,
  };
}
