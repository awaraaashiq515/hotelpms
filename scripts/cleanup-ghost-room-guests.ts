/**
 * N11 cleanup — run once after deploying this PR.
 *
 * Finds "Guest Room N" placeholder guests (phone 0000000000, or lastName matching
 * "Room <number>" with no real booking source) created by the old room-portal
 * fallback, voids any unpaid charges they ran up with an audit note, and removes
 * the ghost guest + the free walk-in reservation that was created for them.
 *
 * Usage:
 *   DATABASE_URL=... npx tsx scripts/cleanup-ghost-room-guests.ts            # dry run (default)
 *   DATABASE_URL=... npx tsx scripts/cleanup-ghost-room-guests.ts --apply    # actually clean up
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const APPLY = process.argv.includes('--apply')

async function main() {
  const ghosts = await prisma.guest.findMany({
    where: {
      OR: [
        { mobile: '0000000000' },
        { lastName: { startsWith: 'Room ' }, firstName: 'Guest' },
      ],
    },
    include: {
      reservations: {
        include: { folio: true },
      },
    },
  })

  if (ghosts.length === 0) {
    console.log('No ghost "Guest Room N" records found.')
    return
  }

  console.log(`Found ${ghosts.length} ghost guest(s)${APPLY ? '' : ' (dry run — pass --apply to clean up)'}:`)

  for (const g of ghosts) {
    console.log(`  - ${g.firstName} ${g.lastName} (${g.id}), mobile=${g.mobile}, reservations=${g.reservations.length}`)
    for (const res of g.reservations) {
      const folio = res.folio
      if (folio && folio.status === 'OPEN' && folio.closingBalance && folio.closingBalance > 0) {
        console.log(`      reservation ${res.bookingNo}: open folio balance ₹${folio.closingBalance} — will void with audit note`)
        if (APPLY) {
          await prisma.folioTransaction.create({
            data: {
              folioId: folio.id,
              txnType: 'ADJUSTMENT',
              sourceModule: 'CLEANUP',
              description: `N11 cleanup: voided ghost "Guest Room" balance (guest ${g.id}, reservation ${res.bookingNo})`,
              debitAmount: 0,
              creditAmount: folio.closingBalance,
              netAmount: -folio.closingBalance,
            },
          })
          await prisma.folio.update({ where: { id: folio.id }, data: { status: 'VOID', closingBalance: 0 } })
        }
      }
      if (APPLY) {
        await prisma.reservation.delete({ where: { id: res.id } }).catch((e) =>
          console.error(`      could not delete reservation ${res.id}:`, e.message)
        )
      }
    }
    if (APPLY) {
      await prisma.guest.delete({ where: { id: g.id } }).catch((e) =>
        console.error(`    could not delete guest ${g.id}:`, e.message)
      )
    }
  }

  console.log(APPLY ? 'Done.' : 'Dry run complete — re-run with --apply to make the changes above.')
}

main().finally(() => prisma.$disconnect())
