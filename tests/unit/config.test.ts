import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from '../../src/config.js';

const env = {
  NODE_ENV: 'production',
  NEO4J_URI: 'neo4j://localhost:7687',
  NEO4J_USER: 'neo4j',
  NEO4J_PASSWORD: 'secret',
  NEO4J_DATABASE: 'countries',
  CORS_ORIGIN: 'http://localhost:4200, http://localhost:4300',
  API_KEY: 'a'.repeat(16),
};

describe('loadConfig', () => {
  it('reads the environment and applies defaults', () => {
    const config = loadConfig(env);
    expect(config).toMatchObject({
      nodeEnv: 'production',
      port: 4000,
      corsOrigins: ['http://localhost:4200', 'http://localhost:4300'],
      maxCountries: 300,
      maxQueryDepth: 7,
    });
  });

  it('lists every missing variable without echoing secrets', () => {
    expect(() => loadConfig({ NEO4J_PASSWORD: 'secret' })).toThrow(ConfigError);
    try {
      loadConfig({ NEO4J_PASSWORD: 'secret' });
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('NEO4J_URI is required');
      expect(message).toContain('API_KEY is required');
      expect(message).not.toContain('secret');
    }
  });

  it('rejects a short API key and invalid numbers', () => {
    expect(() => loadConfig({ ...env, API_KEY: 'short' })).toThrow('API_KEY must be at least 16');
    expect(() => loadConfig({ ...env, MAX_COUNTRIES: '-1' })).toThrow('MAX_COUNTRIES');
  });
});
