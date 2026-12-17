#!/usr/bin/env node
/**
 * Builds the active Prisma schema for the selected database provider.
 *
 * DATABASE_PROVIDER = sqlite (default, sandbox / offline development)
 * DATABASE_PROVIDER = postgresql (Supabase-hosted PostgreSQL)
 *
 * Concatenates prisma/datasource.<provider>.prisma + prisma/models.prisma
 * into prisma/db/<provider>/schema.prisma. Each provider keeps its own
 * migrations folder so the two never mix.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'prisma');
const dbUrl = process.env.DATABASE_URL ?? '';
const isPostgres =
  process.env.DATABASE_PROVIDER === 'postgresql' ||
  dbUrl.startsWith('postgres://') ||
  dbUrl.startsWith('postgresql://') ||
  (Boolean(process.env.VERCEL) && process.env.DATABASE_PROVIDER !== 'sqlite');
const provider = isPostgres ? 'postgresql' : 'sqlite';

const header = readFileSync(join(root, `datasource.${provider}.prisma`), 'utf8');
const models = readFileSync(join(root, 'models.prisma'), 'utf8');

const outDir = join(root, 'db', provider);
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'schema.prisma'), header + '\n' + models);

const schemaPath = join('prisma', 'db', provider, 'schema.prisma');
// Emit the schema path so npm scripts can consume it: `--schema $(node scripts/build-schema.mjs)`.
if (process.argv.includes('--print')) {
  console.log(join(root, 'db', provider, 'schema.prisma'));
} else {
  console.log(`Prisma schema built for provider "${provider}": ${schemaPath}`);
}
