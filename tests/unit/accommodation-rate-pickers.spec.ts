/**
 * No accommodation booking screen may default to, or offer, 12% GST.
 *
 * accommodationGstRate is already well covered in gst-audit.spec.ts and
 * gst-test-cases-2026-12-20.spec.ts, and it is correct. The defect this guards
 * is different: AdminBookRoomModal never called that helper. It carried
 * `useState<number>(12)` and a "12% (Standard GST)" option, computed
 * `gstAmount` itself, folded it into `totalAmount`, and POSTed that to
 * /api/hotel/bookings — which stores the client's figure verbatim and never
 * recomputes tax. So every booking taken through that modal was priced at a
 * rate withdrawn for accommodation on 18 July 2022, no matter how right the
 * server-side engine was.
 *
 * This is a source check rather than a behavioural one because the fault was
 * an initial value and a markup option, neither of which a unit test of the
 * helper can see. It is deliberately narrow: it asserts only that these
 * screens carry no 12% accommodation rate of their own.
 *
 * 12% is a real slab for goods, so CategoryAddModal and the product and
 * supplier screens are intentionally out of scope — only room tariffs are
 * covered here.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

/** Screens that price a room stay. */
const ACCOMMODATION_SCREENS = [
  'src/components/hotel/AdminBookRoomModal.tsx',
  'src/components/hotel/calendar/QuickBookModal.tsx',
  'src/components/hotel/RoomAddModal.tsx',
];

function source(relative: string): string {
  return readFileSync(path.join(ROOT, relative), 'utf8');
}

describe.each(ACCOMMODATION_SCREENS)('%s', (relative) => {
  const text = source(relative);

  it('does not initialise a GST rate to 12', () => {
    // useState<number>(12), useState(12), gstRate = 12 and similar.
    const defaults = [
      /useState<number>\(\s*12\s*\)/,
      /useState\(\s*12\s*\)/,
      /setGstRate\(\s*12\s*\)/,
      /gstRate\s*[:=]\s*12\b/,
    ];
    for (const pattern of defaults) {
      expect(
        pattern.test(text),
        `${relative} initialises a GST rate to 12 (matched ${pattern})`,
      ).toBe(false);
    }
  });

  it('offers no 12% option for a room tariff', () => {
    expect(
      /<option[^>]*value=\{?\s*(?:12|'12'|"12")\s*\}?[^>]*>/.test(text),
      `${relative} offers 12% as a selectable accommodation rate`,
    ).toBe(false);
  });
});

describe('AdminBookRoomModal', () => {
  const text = source('src/components/hotel/AdminBookRoomModal.tsx');

  it('derives its rate from the shared slab helper', () => {
    // The point of the fix: one source of truth with the server, so the two
    // cannot drift apart again.
    expect(text).toContain("from '@/lib/hotel/gst-service'");
    expect(text).toContain('accommodationGstRate(');
  });
});
