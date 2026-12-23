/** Backup and restore protection found in the audit of 22 Dec 2026. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { cartTax } from '@/lib/hotel/fnb-tax';
import { esc } from '@/lib/print-html';
import { BACKUP_MODULES, backupForDownload, createPropertyBackup, readPropertyBackupJson, restorePropertyBackup, safeCode } from '@/lib/property-backup';
import { Hotel, makeHotel } from '../helpers/audit-hotel';

let A: Hotel, B: Hotel;
beforeAll(async () => { A = await makeHotel(); B = await makeHotel(); });
const upload = (data: any) => restorePropertyBackup(A.prop, { payload: { format: 'ordermint-property-backup', property: { id: A.prop, code: A.code }, data } });

describe('[AUD-BAK] backup and restore', () => {
  it('[AUD-BAK-01] a backup brings back changed and deleted records', async () => {
    const made = await createPropertyBackup(A.prop, 'MANUAL', { storageLocation: 'server' });
    await prisma.product.update({ where: { id: `pr-${A.t}-dal` }, data: { sellingPrice: 1 } });
    await prisma.guest.delete({ where: { id: A.guests[11] } });
    const back = await restorePropertyBackup(A.prop, { backupName: made.backupName });
    expect(back.skipped).toEqual({});
    expect((await prisma.product.findUnique({ where: { id: `pr-${A.t}-dal` } }))?.sellingPrice).toBe(200);
    expect(await prisma.guest.findUnique({ where: { id: A.guests[11] } })).not.toBeNull();
    const file = backupForDownload((await readPropertyBackupJson(safeCode(A.code), made.backupName!))!);
    expect(file).not.toMatch(/passwordHash|posPin|twoFactorSecret|managerDiscountPin/);
    expect(JSON.parse(file).data.User).toHaveLength(5);
  });

  it('[AUD-BAK-04] a safety copy taken in the same second does not overwrite the backup being restored', async () => {
    const first = await createPropertyBackup(A.prop, 'MANUAL', { storageLocation: 'server' });
    await prisma.guest.update({ where: { id: A.guests[10] }, data: { firstName: 'Damaged' } });
    const safety = await createPropertyBackup(A.prop, 'MANUAL', { storageLocation: 'server' });
    expect(safety.backupName).not.toBe(first.backupName);
    await restorePropertyBackup(A.prop, { backupName: first.backupName });
    expect((await prisma.guest.findUnique({ where: { id: A.guests[10] } }))?.firstName).not.toBe('Damaged');
  });

  it('[AUD-BAK-02] an uploaded file cannot touch another hotel or raise anyone to platform admin', async () => {
    const guest = (await prisma.guest.findUnique({ where: { id: B.guests[0] } }))!;
    await upload({ Guest: [{ ...guest, firstName: 'TAKEN' }] });
    await upload({ Guest: [{ ...guest, firstName: 'TAKEN', organizationId: A.org }] });
    expect(await prisma.guest.findUnique({ where: { id: B.guests[0] } })).toEqual(guest);
    const top = (await prisma.role.upsert({ where: { name: 'SUPER_ADMIN' }, update: {}, create: { name: 'SUPER_ADMIN' } })).id;
    const me = (await prisma.user.findUnique({ where: { id: `HOTEL_ADMIN-${A.t}` } }))!;
    await upload({ User: [{ ...me, roleId: top, passwordHash: 'planted' }, { ...me, id: `new-${A.t}`, email: `new-${A.t}@example.invalid`, roleId: top }] });
    expect(await prisma.user.findUnique({ where: { id: me.id } })).toMatchObject({ roleId: me.roleId, passwordHash: me.passwordHash });
    expect(await prisma.user.findUnique({ where: { id: `new-${A.t}` } })).toBeNull();
    const order = await prisma.posOrder.create({ data: { orderNo: `BK-${B.t}`, propertyId: B.prop, outletId: B.outlet, orderType: 'DINE_IN', status: 'OPEN' } as any });
    const r = await upload({ PosOrderItem: [{ id: `line-${A.t}`, posOrderId: order.id, productId: `pr-${B.t}-dal`, quantity: 1, unitPrice: 1, totalAmount: 1 }] });
    expect(r.skipped.PosOrderItem).toContain('do not belong');
    expect(await prisma.posOrderItem.findUnique({ where: { id: `line-${A.t}` } })).toBeNull();
  });

  it('[AUD-BAK-03] every backup choice names tables that exist, and the POS one holds the menu and tables', () => {
    const real = new Set(Prisma.dmmf.datamodel.models.map((m) => m.name));
    expect(BACKUP_MODULES.flatMap((m) => m.models).filter((m) => !real.has(m))).toEqual([]);
    expect(BACKUP_MODULES.find((m) => m.id === 'pos')!.models).toEqual(expect.arrayContaining(['Product', 'Category', 'Table', 'KotTicket']));
  });

  it('[AUD-SEC-10] text typed by a guest cannot run as code in a print window', () => {
    expect(esc('<img src=x onerror="alert(1)"> Mc\'Donald & Co')).toBe('&#60;img src=x onerror=&#34;alert(1)&#34;&#62; Mc&#39;Donald &#38; Co');
    expect(esc(null)).toBe('');
  });
});

describe('[AUD-POS] totals shown before billing', () => {
  it('[AUD-POS-07] the counter screen shows the same tax as the bill for each kind of item', () => {
    const item = (sellingPrice: number, taxRate: number, taxType: string, hsnCode: string | null = null) => ({ sellingPrice, quantity: 1, taxRate, taxType, hsnCode });
    expect(cartTax([item(200, 5, 'EXCLUSIVE')])).toMatchObject({ tax: 10, total: 210 });
    expect(cartTax([item(315, 5, 'INCLUSIVE')]).total).toBeCloseTo(315);
    expect(cartTax([item(300, 0, 'NON_GST')])).toMatchObject({ tax: 0, total: 300 });
    expect(cartTax([item(20, 18, 'EXCLUSIVE', '2201')]).total).toBeCloseTo(23.6);
  });
});
