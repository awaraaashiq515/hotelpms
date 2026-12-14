/**
 * Guards against SQLite/MySQL-only raw SQL reaching PostgreSQL.
 * Several API routes were written with `?` placeholders (SQLite/MySQL); on
 * PostgreSQL the server needs `$1, $2…`. This test pins down that behaviour.
 */
import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import { pgQuery } from '@/lib/pg-raw';

describe('raw SQL dialect on PostgreSQL', () => {
  it('accepts $1-style placeholders', async () => {
    const rows: any[] = await prisma.$queryRawUnsafe('SELECT $1::int AS x', 7);
    expect(Number(rows[0].x)).toBe(7);
  });

  it('rejects ?-style placeholders (SQLite/MySQL syntax)', async () => {
    await expect(prisma.$queryRawUnsafe('SELECT ?::int AS x', 7)).rejects.toBeTruthy();
  });

  it('staff chat works through the Prisma model', async () => {
    const propertyId = 'raw-sql-test-prop';
    const msg = await prisma.staffChatMessage.create({
      data: { propertyId, staffId: 'ADMIN', staffName: 'Hotel Admin', senderRole: 'ADMIN', senderName: 'QA', message: 'hello', channelType: 'GROUP' },
    });
    const groups = await prisma.staffChatMessage.groupBy({
      by: ['channelType', 'staffId', 'recipientId'],
      where: { propertyId, isRead: 0 },
      _count: { _all: true },
    });
    expect(groups[0]._count._all).toBe(1);
    await prisma.staffChatMessage.delete({ where: { id: msg.id } });
  });

  it('pgQuery converts ? placeholders so they run on PostgreSQL', async () => {
    const rows: any[] = await pgQuery(`SELECT ?::int AS x, 'a?b' AS y`, 5);
    expect(Number(rows[0].x)).toBe(5);
    expect(rows[0].y).toBe('a?b');
  });

  it('laundry menu works through the Prisma model', async () => {
    const item = await prisma.laundryMenuItem.create({
      data: { propertyId: 'raw-sql-test-prop', name: 'QA Shirt', price: 60, isActive: 1 },
    });
    const found = await prisma.laundryMenuItem.findMany({ where: { propertyId: 'raw-sql-test-prop' } });
    expect(found.map((f) => f.id)).toContain(item.id);
    await prisma.laundryMenuItem.delete({ where: { id: item.id } });
  });
});
