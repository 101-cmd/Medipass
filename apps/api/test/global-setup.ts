/** Jest global setup: creates and migrates the disposable test database. */
import { spawnSync } from 'node:child_process';
import { rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dbFile = join(__dirname, 'test.db');

export default function globalSetup(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Tests must never run against production.');
  }
  if (existsSync(dbFile)) rmSync(dbFile);
  if (existsSync(dbFile + '-journal')) rmSync(dbFile + '-journal');

  // Rebuild the sqlite schema from the shared model definitions.
  const build = spawnSync(process.execPath, [join(__dirname, '..', 'scripts', 'build-schema.mjs')], {
    cwd: join(__dirname, '..'),
    stdio: 'inherit',
  });
  if (build.status !== 0) throw new Error('Schema build failed');

  const prismaCli = require.resolve('prisma/build/index.js');
  const result = spawnSync(
    process.execPath,
    [prismaCli, 'migrate', 'deploy', '--schema', join(__dirname, '..', 'prisma', 'db', 'sqlite', 'schema.prisma')],
    {
      cwd: join(__dirname, '..'),
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: `file:${dbFile}` },
    },
  );
  if (result.status !== 0) {
    throw new Error('Test database migration failed');
  }
}
