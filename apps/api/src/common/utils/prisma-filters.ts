/**
 * Provider-aware Prisma `contains` filter.
 *
 * SQLite's LIKE is ASCII case-insensitive by default and does not accept
 * `mode: 'insensitive'`, whereas PostgreSQL's `contains` is case-sensitive
 * unless `mode: 'insensitive'` is passed.
 */
export function containsFilter(value: string): { contains: string } {
  const explicit = process.env.DATABASE_PROVIDER;
  const dbUrl = process.env.DATABASE_URL ?? '';
  const isPostgres =
    explicit === 'postgresql' ||
    (explicit !== 'sqlite' &&
      (dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://')));

  if (isPostgres) {
    return { contains: value, mode: 'insensitive' } as { contains: string };
  }
  return { contains: value };
}
