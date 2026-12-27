import { existsSync } from 'node:fs';

if (existsSync('.env.test')) {
  process.loadEnvFile('.env.test');
}
