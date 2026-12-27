import { cpSync } from 'node:fs';

cpSync('src/schema', 'dist/src/schema', { recursive: true });
