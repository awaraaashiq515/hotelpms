/**
 * GST Engine for Hotel Accommodation & F&B Services (SAC 9963), Notification 11/2017-CT(R) as amended.
 *
 * Hotel accommodation, by value of supply of a unit per day (the price actually charged):
 *   - from 22 Sep 2025 (Notification 15/2025-CT(R)): up to ₹7,500 → 5% without ITC; above → 18%.
 *   - 18 Jul 2022 – 21 Sep 2025: up to ₹7,500 → 12%; above → 18%. (The ₹1,000 exemption was
 *     withdrawn from 18 Jul 2022 by Notification 04/2022-CT(R), so low tariffs are taxed too.)
 * Restaurant service: 5% without ITC, or 18% at "specified premises" (see fnb-tax.ts).
 * Complimentary / waived stays: no GST.
 */

export const GST_RATE_CHANGE_22_SEP_2025 = new Date('2025-09-21T18:30:00.000Z'); // 22 Sep 2025 00:00 IST

/** Accommodation GST rate (percent) for a value per unit per day, on the date of supply. */
export function accommodationGstRate(valuePerUnitPerDay: number, supplyDate?: Date | string | null): number {
  if (!(valuePerUnitPerDay > 0)) return 0;
  const d = supplyDate ? new Date(supplyDate) : new Date();
  const before22Sep2025 = !isNaN(d.getTime()) && d < GST_RATE_CHANGE_22_SEP_2025;
  if (valuePerUnitPerDay <= 7500) return before22Sep2025 ? 12 : 5;
  return 18;
}

export interface RoomTaxComputation {
  tariffPerNight: number;
  taxRate: number; // e.g. 5 or 18
  cgstRate: number; // e.g. 2.5 or 9
  sgstRate: number; // e.g. 2.5 or 9
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  totalTax: number;
  totalAmountWithTax: number;
  sacCode: string;
}

export function computeRoomGst(
  tariffPerNight: number,
  nights: number = 1,
  isComplimentary: boolean = false,
  supplyDate?: Date | string | null
): RoomTaxComputation {
  if (isComplimentary || tariffPerNight <= 0) {
    return {
      tariffPerNight: 0,
      taxRate: 0,
      cgstRate: 0,
      sgstRate: 0,
      taxableAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      totalTax: 0,
      totalAmountWithTax: 0,
      sacCode: '996311',
    };
  }

  const baseTaxable = tariffPerNight * nights;
  const taxRate = accommodationGstRate(tariffPerNight, supplyDate);

  const halfRate = taxRate / 2;
  const totalTax = Math.round(((baseTaxable * taxRate) / 100) * 100) / 100;
  const cgstAmount = Math.round(((baseTaxable * halfRate) / 100) * 100) / 100;
  const sgstAmount = Math.round((totalTax - cgstAmount) * 100) / 100;

  return {
    tariffPerNight,
    taxRate,
    cgstRate: halfRate,
    sgstRate: halfRate,
    taxableAmount: baseTaxable,
    cgstAmount,
    sgstAmount,
    totalTax,
    totalAmountWithTax: baseTaxable + totalTax,
    sacCode: '996311',
  };
}

export function computeFoodGst(
  amount: number,
  isSpecifiedPremises: boolean = false
) {
  if (amount <= 0) {
    return {
      taxRate: 0,
      cgstRate: 0,
      sgstRate: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      totalTax: 0,
      taxableAmount: 0,
      sacCode: '996331',
    };
  }

  // 18% for specified premises (hotels with room tariff > 7,500), else 5%
  const taxRate = isSpecifiedPremises ? 18 : 5;
  const halfRate = taxRate / 2;
  const totalTax = Math.round(((amount * taxRate) / 100) * 100) / 100;
  const cgstAmount = Math.round(((amount * halfRate) / 100) * 100) / 100;
  const sgstAmount = Math.round((totalTax - cgstAmount) * 100) / 100;

  return {
    taxRate,
    cgstRate: halfRate,
    sgstRate: halfRate,
    cgstAmount,
    sgstAmount,
    totalTax,
    taxableAmount: amount,
    sacCode: '996331',
  };
}

import { financialYear } from '@/lib/time';

/**
 * Returns current Indian Financial Year string (e.g. "2026-27").
 */
export function getCurrentFinancialYear(date: Date = new Date()): string {
  return financialYear(date);
}
