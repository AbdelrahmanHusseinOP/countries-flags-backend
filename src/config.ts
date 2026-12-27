export interface Config {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  logLevel: string;
  neo4j: {
    uri: string;
    user: string;
    password: string;
    database: string;
  };
  corsOrigins: string[];
  apiKey: string;
  maxCountries: number;
  maxQueryDepth: number;
}

export const MIN_API_KEY_LENGTH = 16;

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

function required(env: NodeJS.ProcessEnv, key: string, problems: string[]): string {
  const value = env[key]?.trim();
  if (!value) {
    problems.push(`${key} is required`);
    return '';
  }
  return value;
}

function positiveInt(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  problems: string[],
): number {
  const raw = env[key]?.trim();
  if (!raw) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    problems.push(`${key} must be a positive integer`);
    return fallback;
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const problems: string[] = [];

  const nodeEnv = env['NODE_ENV'] ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && nodeEnv !== 'production') {
    problems.push('NODE_ENV must be development, test or production');
  }

  const apiKey = required(env, 'API_KEY', problems);
  if (apiKey && apiKey.length < MIN_API_KEY_LENGTH) {
    problems.push(`API_KEY must be at least ${MIN_API_KEY_LENGTH} characters`);
  }

  const corsOrigins = required(env, 'CORS_ORIGIN', problems)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const config: Config = {
    nodeEnv: nodeEnv as Config['nodeEnv'],
    port: positiveInt(env, 'PORT', 4000, problems),
    logLevel: env['LOG_LEVEL']?.trim() || 'info',
    neo4j: {
      uri: required(env, 'NEO4J_URI', problems),
      user: required(env, 'NEO4J_USER', problems),
      password: required(env, 'NEO4J_PASSWORD', problems),
      database: required(env, 'NEO4J_DATABASE', problems),
    },
    corsOrigins,
    apiKey,
    maxCountries: positiveInt(env, 'MAX_COUNTRIES', 300, problems),
    maxQueryDepth: positiveInt(env, 'MAX_QUERY_DEPTH', 7, problems),
  };

  if (problems.length) {
    throw new ConfigError(`Invalid configuration: ${problems.join('; ')}`);
  }
  return config;
}
