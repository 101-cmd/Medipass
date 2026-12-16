#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const jestPkgDir = dirname(require.resolve('jest/package.json'));
const jestBin = join(jestPkgDir, 'bin', 'jest.js');

const result = spawnSync(
  process.execPath,
  ['--experimental-vm-modules', jestBin, ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    cwd: join(here, '..'),
  },
);
process.exit(result.status ?? 1);
