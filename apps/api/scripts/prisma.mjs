#!/usr/bin/env node
/**
 * Wrapper around the Prisma CLI that first builds the provider-specific
 * schema (see build-schema.mjs) and then forwards the command.
 *
 * Usage: node scripts/prisma.mjs migrate dev --name init
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const prismaCli = require.resolve('prisma/build/index.js');

const build = spawnSync(process.execPath, [join(here, 'build-schema.mjs'), '--print'], {
  encoding: 'utf8',
});
if (build.status !== 0) {
  console.error(build.stderr || build.stdout);
  process.exit(build.status ?? 1);
}
const schema = build.stdout.trim();
console.log(`Using schema: ${schema}`);

const args = [...process.argv.slice(2), '--schema', schema];
const result = spawnSync(process.execPath, [prismaCli, ...args], {
  stdio: 'inherit',
  cwd: join(here, '..'),
});
process.exit(result.status ?? 1);
