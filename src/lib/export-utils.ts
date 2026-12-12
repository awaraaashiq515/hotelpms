/**
 * OrderMint PMS & Hotel PMS — Export Utilities
 * Universal Excel (XLSX), CSV + PDF export for all hotel report & analytics pages.
 */

import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

// ─── Brand color for PDF headers ──────────────────────────────
const POS_RED: [number, number, number] = [220, 38, 38];
const POS_DARK: [number, number, number] = [15, 23, 42];
const HOTEL_INDIGO: [number, number, number] = [79, 70, 229];

export function sanitizePDFString(str: string | number | null | undefined): string {
  if (str === null || str === undefined) return '';
  const s = String(str);
  return s
    .replace(/₹/g, 'Rs. ')
    .replace(/→/g, ' to ')
    .replace(/➔/g, ' to ')
    .replace(/—/g, ' - ')
    .replace(/•/g, '* ')
    .replace(/[^\x00-\x7F]/g, ''); // strip non-ascii to avoid font glitches
}

/**
 * Export data as an Excel (.xlsx) file.
 */
export function exportToExcel(
  rows: Record<string, string | number | null | undefined>[],
  filename: string,
  sheetName = 'Report'
) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

/**
 * Basic POS PDF export
 */
export function exportToPDF(
  columns: string[],
  rows: (string | number)[][],
  filename: string,
  title: string,
  subtitle?: string
) {
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });

  const cleanTitle = sanitizePDFString(title);
  const cleanSubtitle = subtitle ? sanitizePDFString(subtitle) : undefined;
  const cleanColumns = columns.map((c) => sanitizePDFString(c));
  const cleanRows = rows.map((r) => r.map((cell) => sanitizePDFString(cell)));

  doc.setFillColor(...POS_RED);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('OrderMint PMS', 14, 12);

  doc.setTextColor(...POS_DARK);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(cleanTitle, 14, 30);

  if (cleanSubtitle) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(cleanSubtitle, 14, 37);
  }

  const generatedAt = `Generated: ${new Date().toLocaleString('en-IN')}`;
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(generatedAt, doc.internal.pageSize.getWidth() - 14, 12, { align: 'right' });

  autoTable(doc, {
    startY: cleanSubtitle ? 44 : 38,
    head: [cleanColumns],
    body: cleanRows,
    theme: 'grid',
    headStyles: {
      fillColor: POS_RED,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    bodyStyles: { fontSize: 8 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    styles: { cellPadding: 3 },
  });

  doc.save(`${filename}.pdf`);
}

export interface HotelExportOptions {
  hotelName?: string;
  hotelAddress?: string;
  generatedBy?: string;
  subtitle?: string;
  dateRangeFormatted?: string;
  summaryCards?: { label: string; value: string; subtext?: string }[];
  footerText?: string;
}

/**
 * Enterprise Branded Hotel PMS PDF Exporter
 */
export function exportHotelPDF(
  columns: string[],
  rows: (string | number)[][],
  filename: string,
  title: string,
  optionsOrSubtitle?: string | HotelExportOptions,
  summaryCardsOld?: { label: string; value: string }[]
) {
  let options: HotelExportOptions = {};
  if (typeof optionsOrSubtitle === 'string') {
    options = {
      subtitle: optionsOrSubtitle,
      summaryCards: summaryCardsOld,
    };
  } else if (optionsOrSubtitle) {
    options = optionsOrSubtitle;
  }

  const hotelName = options.hotelName || 'Grand Luxury Hotel & Resort';
  const hotelAddress = options.hotelAddress || 'Executive Hotel PMS & Revenue System';
  const generatedBy = options.generatedBy || 'Admin / General Manager';
  const dateRange = options.dateRangeFormatted || options.subtitle || `Period: ${new Date().toLocaleDateString('en-IN')}`;
  const summaryCards = options.summaryCards || [];

  const isWideTable = columns.length > 12;
  const doc = new jsPDF({
    orientation: columns.length > 6 ? 'landscape' : 'portrait',
    format: isWideTable ? 'a3' : 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const sideMargin = isWideTable ? 10 : 14;
  const usableWidth = pageWidth - sideMargin * 2;

  const cleanTitle = sanitizePDFString(title);
  const cleanHotelName = sanitizePDFString(hotelName);
  const cleanHotelAddress = sanitizePDFString(hotelAddress);
  const cleanGeneratedBy = sanitizePDFString(generatedBy);
  const cleanDateRange = sanitizePDFString(dateRange);
  const cleanColumns = columns.map((c) => sanitizePDFString(c));
  const cleanRows = rows.map((r) => r.map((cell) => sanitizePDFString(cell)));

  // Top Indigo Brand Bar
  doc.setFillColor(...HOTEL_INDIGO);
  doc.rect(0, 0, pageWidth, 24, 'F');

  // Brand Name & Tagline
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(cleanHotelName.toUpperCase(), 14, 11);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(224, 231, 255);
  doc.text(cleanHotelAddress, 14, 18);

  // Right Top Metadata
  const dateNowStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text(`Generated: ${dateNowStr}`, pageWidth - 14, 11, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(224, 231, 255);
  doc.text(`Prepared by: ${cleanGeneratedBy}`, pageWidth - 14, 18, { align: 'right' });

  // Report Title Box
  doc.setTextColor(...POS_DARK);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(cleanTitle, 14, 35);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(`Report Period: ${cleanDateRange}`, 14, 42);

  let startY = 48;

  // Render Metric Summary Cards in a clean multi-row grid (never crammed on one line)
  if (summaryCards.length > 0) {
    const maxCols = isWideTable ? 6 : Math.min(5, summaryCards.length);
    const colsPerRow = Math.max(1, Math.min(maxCols, summaryCards.length));
    const cardGap = 3.5;
    const cardHeight = 16;
    const cardWidth = (usableWidth - (colsPerRow - 1) * cardGap) / colsPerRow;

    summaryCards.forEach((card, idx) => {
      const colIdx = idx % colsPerRow;
      const rowIdx = Math.floor(idx / colsPerRow);
      const cardX = sideMargin + colIdx * (cardWidth + cardGap);
      const cardY = startY + rowIdx * (cardHeight + cardGap);

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(cardX, cardY, cardWidth, cardHeight, 1.8, 1.8, 'FD');

      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'bold');
      const labelText = sanitizePDFString(card.label).toUpperCase();
      doc.text(labelText, cardX + 3, cardY + 5, { maxWidth: cardWidth - 6 });

      doc.setFontSize(isWideTable ? 8.8 : 9.2);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...POS_DARK);
      doc.text(sanitizePDFString(card.value), cardX + 3, cardY + 10.5, { maxWidth: cardWidth - 6 });

      if (card.subtext) {
        doc.setFontSize(5.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text(sanitizePDFString(card.subtext), cardX + 3, cardY + 14, { maxWidth: cardWidth - 6 });
      }
    });

    const totalRows = Math.ceil(summaryCards.length / colsPerRow);
    startY += totalRows * (cardHeight + cardGap) + 2;
  }

  // Right-align numeric money columns automatically
  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
  cleanColumns.forEach((col, idx) => {
    if (/\(INR\)|CGST|SGST|IGST|Cess|Taxable|Total GST|Invoice Total|Amount/i.test(col)) {
      columnStyles[idx] = { halign: 'right' };
    } else if (/^RCM$|^Reverse Charge$|^Supply Type$|^Rate$/i.test(col.trim())) {
      columnStyles[idx] = { halign: 'center' };
    }
  });

  // Draw Data Table
  autoTable(doc, {
    startY,
    head: [cleanColumns],
    body: cleanRows,
    theme: 'grid',
    margin: { left: sideMargin, right: sideMargin, bottom: 16 },
    columnStyles,
    headStyles: {
      fillColor: HOTEL_INDIGO,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: isWideTable ? 7 : 8,
      cellPadding: isWideTable ? 2.4 : 3.5,
      valign: 'middle',
    },
    bodyStyles: {
      fontSize: isWideTable ? 6.8 : 7.5,
      textColor: [30, 41, 59],
      cellPadding: isWideTable ? 2.2 : 3,
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    styles: {
      overflow: 'linebreak',
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    didDrawPage: (data) => {
      // Footer on each page
      const pageCount = doc.getNumberOfPages();
      const pageStr = `Page ${data.pageNumber} of ${pageCount}`;
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Confidential · ${cleanHotelName} · Powered by OrderMint PMS`,
        14,
        pageHeight - 8
      );
      doc.text(pageStr, pageWidth - 14, pageHeight - 8, { align: 'right' });
    },
  });

  doc.save(`${filename}.pdf`);
}

/**
 * Enterprise Branded Hotel PMS CSV Exporter with Metadata Header & Summary
 */
export function exportHotelCSV(
  columns: string[],
  rows: (string | number)[][],
  filename: string,
  title: string,
  options?: HotelExportOptions
) {
  const hotelName = options?.hotelName || 'Grand Luxury Hotel & Resort';
  const generatedBy = options?.generatedBy || 'Admin / General Manager';
  const dateRange = options?.dateRangeFormatted || options?.subtitle || `Period: ${new Date().toLocaleDateString('en-IN')}`;
  const dateNowStr = new Date().toLocaleString('en-IN');

  const metaHeader = [
    `"HOTEL PROPERTY","${hotelName.replace(/"/g, '""')}"`,
    `"REPORT TITLE","${title.replace(/"/g, '""')}"`,
    `"DATE RANGE / PERIOD","${dateRange.replace(/"/g, '""')}"`,
    `"PREPARED BY","${generatedBy.replace(/"/g, '""')}"`,
    `"GENERATED ON","${dateNowStr}"`,
    `""`,
  ];

  const tableHeader = columns.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
  const tableRows = rows.map((row) =>
    row
      .map((cell) => {
        const val = String(cell ?? '');
        return `"${val.replace(/"/g, '""')}"`;
      })
      .join(',')
  );

  const summarySection: string[] = [];
  if (options?.summaryCards && options.summaryCards.length > 0) {
    summarySection.push(
      `""`,
      `"SUMMARY METRICS"`
    );
    options.summaryCards.forEach((sc) => {
      summarySection.push(`"${sc.label}","${sc.value}"`);
    });
  }

  const csvFullContent = [
    ...metaHeader,
    tableHeader,
    ...tableRows,
    ...summarySection,
  ].join('\n');

  const blob = new Blob([csvFullContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Basic CSV Exporter
 */
export function exportToCSV(
  rows: Record<string, string | number | null | undefined>[],
  filename: string
) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csvRows = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = row[h] ?? '';
          return typeof val === 'string' && val.includes(',') ? `"${val}"` : val;
        })
        .join(',')
    ),
  ];
  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/** Auto-compute clean column widths for SheetJS worksheets */
function autoColWidths(data: (string | number)[][]): { wch: number }[] {
  const colCount = Math.max(0, ...data.map((r) => r.length));
  const widths: { wch: number }[] = [];
  for (let c = 0; c < colCount; c++) {
    let maxLen = 10;
    for (let r = 0; r < data.length; r++) {
      const val = String(data[r]?.[c] ?? '');
      if (val.length > maxLen) maxLen = val.length;
    }
    widths.push({ wch: Math.min(40, maxLen + 3) });
  }
  return widths;
}

/** Apply #,##0.00 Excel number format to numeric money columns */
function applyMoneyFormat(ws: XLSX.WorkSheet, colIndices: number[], startRow: number, endRow: number) {
  for (let r = startRow; r <= endRow; r++) {
    for (const c of colIndices) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && typeof cell.v === 'number') {
        cell.t = 'n';
        cell.z = '#,##0.00';
      }
    }
  }
}

/**
 * Real Multi-Sheet CA / GSTR-1 Ready Excel (.xlsx) Exporter.
 * For GST Tax Reports, splits cleanly into Summary (with A/B/C/D/E sections),
 * B2B_Invoices, B2CS_Sales, Restaurant_FB, HSN_Summary (Table 12), and All_Invoices.
 */
export function exportHotelExcel(
  columns: string[],
  rows: (string | number)[][],
  filename: string,
  title: string,
  options?: HotelExportOptions
) {
  const wb = XLSX.utils.book_new();
  const hotelName = options?.hotelName || 'Hotel Property';
  const hotelAddress = options?.hotelAddress || '';
  const generatedBy = options?.generatedBy || 'Admin';
  const dateRange = options?.dateRangeFormatted || options?.subtitle || '';
  const summaryCards = options?.summaryCards || [];
  const round2 = (n: number) => Math.round((n || 0) * 100) / 100;

  const isGstReport = /gst|gstr/i.test(title) && columns.includes('Type') && columns.includes('HSN/SAC');

  if (isGstReport) {
    const idxType = columns.indexOf('Type');
    const idxCat = columns.indexOf('Category');
    const idxHsn = columns.indexOf('HSN/SAC');
    const idxRate = columns.indexOf('Rate');
    const idxTaxable = columns.indexOf('Taxable (INR)');
    const idxCgst = columns.indexOf('CGST (INR)');
    const idxSgst = columns.indexOf('SGST (INR)');
    const idxIgst = columns.indexOf('IGST (INR)');
    const idxCess = columns.indexOf('Cess (INR)');
    const idxTotalGst = columns.indexOf('Total GST (INR)');
    const idxInvTotal = columns.indexOf('Invoice Total (INR)');
    const moneyCols = [idxTaxable, idxCgst, idxSgst, idxIgst, idxCess, idxTotalGst, idxInvTotal].filter((i) => i >= 0);

    const sumOf = (subset: (string | number)[][], colIdx: number) =>
      colIdx < 0 ? 0 : round2(subset.reduce((s, r) => s + (Number(r[colIdx]) || 0), 0));

    const b2bRows = rows.filter((r) => String(r[idxType] || '') === 'B2B');
    const b2cRows = rows.filter((r) => String(r[idxType] || '') !== 'B2B');
    const restRows = rows.filter((r) =>
      /restaurant|f&b|mixed/i.test(String(r[idxCat] || '')) || String(r[idxHsn] || '').includes('99633')
    );
    const roomOnlyRows = rows.filter((r) => !restRows.includes(r));

    // Rate-wise grouping
    const rateMap = new Map<string, { count: number; taxable: number; cgst: number; sgst: number; igst: number; tax: number; total: number }>();
    rows.forEach((r) => {
      const rateKey = String(r[idxRate] || '0%').trim();
      const b = rateMap.get(rateKey) || { count: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0, total: 0 };
      b.count += 1;
      b.taxable = round2(b.taxable + (Number(r[idxTaxable]) || 0));
      b.cgst = round2(b.cgst + (Number(r[idxCgst]) || 0));
      b.sgst = round2(b.sgst + (Number(r[idxSgst]) || 0));
      b.igst = round2(b.igst + (Number(r[idxIgst]) || 0));
      b.tax = round2(b.tax + (Number(r[idxTotalGst]) || 0));
      b.total = round2(b.total + (Number(r[idxInvTotal]) || 0));
      rateMap.set(rateKey, b);
    });

    // Sheet 1: Executive Summary (CA Overview)
    const summaryData: (string | number)[][] = [
      [title.toUpperCase()],
      ['Hotel Property', hotelName],
      ['Address', hotelAddress],
      ['Report Period', dateRange],
      ['Prepared By', generatedBy],
      ['Generated On', new Date().toLocaleString('en-IN')],
      [],
      ['A. OVERALL GST FILING SUMMARY', 'VALUE (INR)', 'DETAILS'],
      ['Total Bills / Invoices', rows.length, 'Hotel + Standalone Restaurant POS'],
      ['Total Taxable Turnover', sumOf(rows, idxTaxable), 'Before GST'],
      ['Total CGST', sumOf(rows, idxCgst), 'Central GST'],
      ['Total SGST', sumOf(rows, idxSgst), 'State GST'],
      ['Total IGST', sumOf(rows, idxIgst), 'Integrated GST'],
      ['Total Cess', sumOf(rows, idxCess), 'Compensation Cess'],
      ['TOTAL OUTPUT GST', sumOf(rows, idxTotalGst), 'CGST + SGST + IGST + Cess'],
      ['GRAND INVOICE TOTAL', sumOf(rows, idxInvTotal), 'Including GST'],
      [],
      ['B. SUPPLY TYPE BREAKDOWN (GSTR-1)', 'BILLS', 'TAXABLE (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'TOTAL GST (INR)', 'INVOICE TOTAL (INR)'],
      ['B2B (With Recipient GSTIN)', b2bRows.length, sumOf(b2bRows, idxTaxable), sumOf(b2bRows, idxCgst), sumOf(b2bRows, idxSgst), sumOf(b2bRows, idxIgst), sumOf(b2bRows, idxTotalGst), sumOf(b2bRows, idxInvTotal)],
      ['B2C / URP (Consumer Sales)', b2cRows.length, sumOf(b2cRows, idxTaxable), sumOf(b2cRows, idxCgst), sumOf(b2cRows, idxSgst), sumOf(b2cRows, idxIgst), sumOf(b2cRows, idxTotalGst), sumOf(b2cRows, idxInvTotal)],
      [],
      ['C. DEPARTMENT BREAKDOWN', 'BILLS', 'TAXABLE (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'TOTAL GST (INR)', 'INVOICE TOTAL (INR)'],
      ['Room Accommodation (SAC 996311)', roomOnlyRows.length, sumOf(roomOnlyRows, idxTaxable), sumOf(roomOnlyRows, idxCgst), sumOf(roomOnlyRows, idxSgst), sumOf(roomOnlyRows, idxIgst), sumOf(roomOnlyRows, idxTotalGst), sumOf(roomOnlyRows, idxInvTotal)],
      ['Restaurant / F&B & Mixed (SAC 996331)', restRows.length, sumOf(restRows, idxTaxable), sumOf(restRows, idxCgst), sumOf(restRows, idxSgst), sumOf(restRows, idxIgst), sumOf(restRows, idxTotalGst), sumOf(restRows, idxInvTotal)],
      [],
      ['D. RATE-WISE TAX SUMMARY', 'BILLS', 'TAXABLE (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'TOTAL GST (INR)', 'INVOICE TOTAL (INR)'],
      ...[...rateMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([rk, b]) => [
        rk, b.count, b.taxable, b.cgst, b.sgst, b.igst, b.tax, b.total,
      ]),
      [],
      ['E. SHEET GUIDE (FOR CA / TAX FILER)', 'WHAT IS INSIDE'],
      ['B2B_Invoices', 'Only GSTIN-registered business invoices (GSTR-1 Table 4A)'],
      ['B2CS_Sales', 'Consumer / Walk-in (URP) sales (GSTR-1 Table 7)'],
      ['Restaurant_FB', 'All Restaurant, Room Service & F&B bills (SAC 996331)'],
      ['HSN_Summary', 'HSN/SAC code-wise totals (GSTR-1 Table 12)'],
      ['All_Invoices', 'Complete combined register with filter & TOTAL row'],
    ];

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
    wsSummary['!cols'] = autoColWidths(summaryData);
    applyMoneyFormat(wsSummary, [1], 9, 15);
    applyMoneyFormat(wsSummary, [2, 3, 4, 5, 6, 7], 18, summaryData.length);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    const withTotals = (subset: (string | number)[][]) => {
      const normalized = subset.map((r) =>
        r.map((val, c) => (moneyCols.includes(c) ? round2(Number(val) || 0) : val))
      );
      if (normalized.length === 0) return [columns];
      const totalRow: (string | number)[] = columns.map((_, i) => (i === 0 ? `TOTAL (${normalized.length} bills)` : ''));
      moneyCols.forEach((colIdx) => {
        totalRow[colIdx] = sumOf(normalized, colIdx);
      });
      return [columns, ...normalized, totalRow];
    };

    const addDataSheet = (name: string, data: (string | number)[][], mCols: number[]) => {
      const ws = XLSX.utils.aoa_to_sheet(data);
      ws['!cols'] = autoColWidths(data);
      if (data.length > 1) {
        const lastCol = XLSX.utils.encode_col(columns.length - 1);
        ws['!autofilter'] = { ref: `A1:${lastCol}${data.length - 1}` };
        applyMoneyFormat(ws, mCols, 1, data.length - 1);
      }
      XLSX.utils.book_append_sheet(wb, ws, name);
    };

    // Sheet 2: B2B Invoices
    addDataSheet('B2B_Invoices', withTotals(b2bRows), moneyCols);

    // Sheet 3: B2CS / Consumer Sales
    addDataSheet('B2CS_Sales', withTotals(b2cRows), moneyCols);

    // Sheet 4: Restaurant / F&B Bills
    addDataSheet('Restaurant_FB', withTotals(restRows), moneyCols);

    // Sheet 5: HSN / SAC Summary (GSTR-1 Table 12)
    const hsnMap = new Map<string, { count: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number; tax: number; total: number }>();
    rows.forEach((r) => {
      const code = String(r[idxHsn] || 'UNCLASSIFIED').trim();
      const b = hsnMap.get(code) || { count: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, tax: 0, total: 0 };
      b.count += 1;
      b.taxable = round2(b.taxable + (Number(r[idxTaxable]) || 0));
      b.cgst = round2(b.cgst + (Number(r[idxCgst]) || 0));
      b.sgst = round2(b.sgst + (Number(r[idxSgst]) || 0));
      b.igst = round2(b.igst + (Number(r[idxIgst]) || 0));
      b.cess = round2(b.cess + (Number(r[idxCess]) || 0));
      b.tax = round2(b.tax + (Number(r[idxTotalGst]) || 0));
      b.total = round2(b.total + (Number(r[idxInvTotal]) || 0));
      hsnMap.set(code, b);
    });
    const hsnHeaders = ['HSN / SAC', 'Description', 'Bill Count', 'Taxable (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'Cess (INR)', 'Total GST (INR)', 'Total Value (INR)'];
    const hsnBody = [...hsnMap.entries()].map(([code, b]) => [
      code,
      code.includes('99631') && code.includes('99633')
        ? 'Mixed (Room + Restaurant)'
        : code.startsWith('99631')
          ? 'Hotel Accommodation Service'
          : code.startsWith('99633')
            ? 'Restaurant / Food & Beverage'
            : 'Other Supply',
      b.count, b.taxable, b.cgst, b.sgst, b.igst, b.cess, b.tax, b.total,
    ]);
    const hsnTotalRow: (string | number)[] = [
      'TOTAL',
      'All HSN / SAC Codes',
      hsnBody.reduce((s, r) => s + Number(r[2] || 0), 0),
      round2(hsnBody.reduce((s, r) => s + Number(r[3] || 0), 0)),
      round2(hsnBody.reduce((s, r) => s + Number(r[4] || 0), 0)),
      round2(hsnBody.reduce((s, r) => s + Number(r[5] || 0), 0)),
      round2(hsnBody.reduce((s, r) => s + Number(r[6] || 0), 0)),
      round2(hsnBody.reduce((s, r) => s + Number(r[7] || 0), 0)),
      round2(hsnBody.reduce((s, r) => s + Number(r[8] || 0), 0)),
      round2(hsnBody.reduce((s, r) => s + Number(r[9] || 0), 0)),
    ];
    const hsnSheetData = [hsnHeaders, ...hsnBody, hsnTotalRow];
    const wsHsn = XLSX.utils.aoa_to_sheet(hsnSheetData);
    wsHsn['!cols'] = autoColWidths(hsnSheetData);
    applyMoneyFormat(wsHsn, [3, 4, 5, 6, 7, 8, 9], 1, hsnSheetData.length - 1);
    XLSX.utils.book_append_sheet(wb, wsHsn, 'HSN_Summary');

    // Sheet 6: All Invoices Combined
    addDataSheet('All_Invoices', withTotals(rows), moneyCols);
  } else {
    const summaryData: (string | number)[][] = [
      [title],
      ['Hotel Property', hotelName],
      ['Address', hotelAddress],
      ['Report Period', dateRange],
      ['Prepared By', generatedBy],
      ['Generated On', new Date().toLocaleString('en-IN')],
      [],
      ['KEY METRIC', 'VALUE'],
      ...summaryCards.map((sc) => [sc.label, sc.value]),
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
    wsSummary['!cols'] = autoColWidths(summaryData);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    const data = [columns, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = autoColWidths(data);
    XLSX.utils.book_append_sheet(wb, ws, 'Report_Data');
  }

  XLSX.writeFile(wb, `${filename}.xlsx`);
}
