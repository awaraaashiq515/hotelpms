/**
 * Test-only fixtures, layered on top of prisma/seed.ts.
 *
 * Everything here is invented. Nothing in this file may reference a real
 * property, guest or reservation — the whole point of the test environment is
 * that no suite ever has to touch the live system.
 *
 * The two room types are deliberately placed either side of the ₹7,500
 * accommodation GST threshold. That is what lets tests/e2e/gst-slab.spec.ts
 * guard the defect that put every room-night at a withdrawn 12%.
 *
 *   npm run db:seed:e2e
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/** Test property seeded by prisma/seed.ts. */
const PROPERTY_CODE = 'MB01';

/** Below the ₹7,500/night threshold → 5% GST, no ITC. */
export const STANDARD_RATE = 4500;

/** Above the ₹7,500/night threshold → 18% GST, with ITC. */
export const SUITE_RATE = 9500;

async function main() {
  const property = await prisma.property.findUnique({
    where: { code: PROPERTY_CODE },
  });

  if (!property) {
    throw new Error(
      `Property ${PROPERTY_CODE} not found. Run "npm run db:seed" before this script.`,
    );
  }

  const roomTypes = [
    {
      id: 'e2e-room-type-standard',
      name: 'E2E Standard',
      code: 'E2ESTD',
      baseRate: STANDARD_RATE,
      rooms: ['E2E-101', 'E2E-102'],
    },
    {
      id: 'e2e-room-type-suite',
      name: 'E2E Suite',
      code: 'E2ESUI',
      baseRate: SUITE_RATE,
      rooms: ['E2E-201'],
    },
  ];

  for (const rt of roomTypes) {
    await prisma.roomType.upsert({
      where: { id: rt.id },
      update: { baseRate: rt.baseRate },
      create: {
        id: rt.id,
        name: rt.name,
        code: rt.code,
        baseRate: rt.baseRate,
        maxOccupancy: 2,
        propertyId: property.id,
      },
    });

    for (const roomNumber of rt.rooms) {
      await prisma.room.upsert({
        where: { id: `e2e-room-${roomNumber}` },
        update: {},
        create: {
          id: `e2e-room-${roomNumber}`,
          roomNumber,
          roomTypeId: rt.id,
          propertyId: property.id,
          status: 'AVAILABLE',
          housekeepingStatus: 'CLEAN',
        },
      });
    }
  }

  // A guest to attach test reservations to. Clearly fictional, and the number
  // is in the reserved 555 range so it can never dial a real person.
  await prisma.guest.upsert({
    where: { id: 'e2e-guest-001' },
    update: {},
    create: {
      id: 'e2e-guest-001',
      organizationId: property.organizationId,
      firstName: 'Testguest',
      lastName: 'Fixture',
      email: 'e2e-guest@example.invalid',
      mobile: '+15550100',
    },
  });

  const roomTypeCount = await prisma.roomType.count({
    where: { propertyId: property.id },
  });
  const roomCount = await prisma.room.count({
    where: { propertyId: property.id },
  });

  console.log(
    `[seed-e2e] property ${PROPERTY_CODE}: ${roomTypeCount} room types, ${roomCount} rooms`,
  );
  console.log(
    `[seed-e2e] GST fixtures: E2E Standard ${STANDARD_RATE} (5% slab), E2E Suite ${SUITE_RATE} (18% slab)`,
  );
}

main()
  .catch((e) => {
    console.error('[seed-e2e] failed', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
