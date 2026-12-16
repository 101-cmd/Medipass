/**
 * Provider-aware Prisma `contains` filter.
 *
 * SQLite's LIKE is ASCII case-insensitive by default and does not accept
 * `mode: 'insensitive'`, whereas PostgreSQL's `contains` is case-sensitive
 * unless `mode: 'insensitive'` is passed.
 */
export function containsFilter(value: string): { contains: string } {
  if (process.env.DATABASE_PROVIDER === 'postgresql') {
    return { contains: value, mode: 'insensitive' } as { contains: string };
  }
  return { contains: value };
}
