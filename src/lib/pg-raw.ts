/**
 * Raw SQL helpers for the few tables that have no Prisma model.
 *
 * Several routes were written for SQLite: `?` placeholders, DATETIME columns,
 * MAX(a, b). PostgreSQL needs `$1, $2…`, TIMESTAMP and GREATEST(). These helpers
 * convert the placeholders so the same statements run on PostgreSQL.
 */
import { prisma } from '@/lib/prisma';

/** Replace each `?` placeholder (outside quoted strings/identifiers) with `$1`, `$2`… */
export function toPgPlaceholders(sql: string): string {
  let out = '';
  let n = 0;
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      out += ch;
      if (ch === quote) {
        if (sql[i + 1] === quote) {
          out += sql[++i]; // escaped quote ('' or "")
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '?') {
      out += `$${++n}`;
      continue;
    }
    out += ch;
  }
  return out;
}

export function pgQuery<T = any>(sql: string, ...params: unknown[]): Promise<T> {
  return prisma.$queryRawUnsafe<T>(toPgPlaceholders(sql), ...params);
}

export function pgExecute(sql: string, ...params: unknown[]): Promise<number> {
  return prisma.$executeRawUnsafe(toPgPlaceholders(sql), ...params);
}
