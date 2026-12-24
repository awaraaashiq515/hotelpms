/**
 * Short, transaction-scoped locks (PostgreSQL advisory locks).
 *
 * Two people can press the same button at the same moment. Checking first and
 * writing second is not enough: both checks pass before either write lands.
 * Taking the same lock at the start of the transaction makes the second request
 * wait, so it sees what the first one saved. The lock is released on commit or rollback.
 */
export const LOCK_TX = { maxWait: 15_000, timeout: 20_000 };

const isPostgresDb = () => /^postgres(ql)?:\/\//i.test(String(process.env.DATABASE_URL || ''));

export async function lockInTx(tx: any, ...parts: (string | null | undefined)[]): Promise<void> {
  // Unit tests pass plain mocks without raw query support; SQLite serializes writes in transactions.
  if (typeof tx?.$executeRaw !== 'function' || !isPostgresDb()) return;
  const key = parts.filter(Boolean).join(':');
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
