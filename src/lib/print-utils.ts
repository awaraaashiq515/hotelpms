export type PaperSize = 'SMALL' | 'STANDARD' | 'A4';

/**
 * Extracts a clean GSTIN string whether `taxDetails` is stored as plain text or JSON.
 */
export function extractGstin(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'object') {
    const obj = raw as Record<string, any>;
    return String(obj.gstin || obj.gstNo || obj.taxNumber || '').trim();
  }
  const str = String(raw).trim();
  if (!str) return '';
  if (str.startsWith('{')) {
    try {
      const parsed = JSON.parse(str);
      return String(parsed.gstin || parsed.gstNo || parsed.taxNumber || '').trim();
    } catch {
      return str;
    }
  }
  return str;
}

export const PAPER_SIZE_STORAGE_KEY = 'ordermint_paper_size';

export const PAPER_SIZE_OPTIONS: { value: PaperSize; label: string; shortLabel: string }[] = [
  { value: 'SMALL', label: '58mm Small Thermal', shortLabel: '58mm' },
  { value: 'STANDARD', label: '80mm Thermal (Epson)', shortLabel: '80mm' },
  { value: 'A4', label: 'A4 Full Page', shortLabel: 'A4' },
];

export function getSavedPaperSize(defaultSize: PaperSize = 'STANDARD'): PaperSize {
  if (typeof window === 'undefined') return defaultSize;
  try {
    const saved = window.localStorage.getItem(PAPER_SIZE_STORAGE_KEY);
    if (saved === 'SMALL' || saved === 'STANDARD' || saved === 'A4') {
      return saved;
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  return defaultSize;
}

export function savePaperSize(size: PaperSize): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PAPER_SIZE_STORAGE_KEY, size);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns universal print CSS compatible with 58mm, 80mm thermal (e.g. Epson TM series), and A4 printers.
 * Uses `width: 100%; max-width: ...; margin: 0;` and high-contrast `#000` on `#fff` to prevent
 * blank thermal strips or off-roll clipping.
 */
export function getPrintPageStyles(paperSize: PaperSize): string {
  const pageRule =
    paperSize === 'A4'
      ? '@page { size: A4; margin: 12mm; }'
      : paperSize === 'SMALL'
      ? '@page { size: 58mm auto; margin: 0; }'
      : '@page { size: 80mm auto; margin: 0; }';

  const maxWidth =
    paperSize === 'A4' ? '186mm' : paperSize === 'SMALL' ? '52mm' : '74mm';
  const bodyPadding =
    paperSize === 'A4' ? '0' : '2mm 3mm';
  const fontSize =
    paperSize === 'A4' ? '12px' : paperSize === 'SMALL' ? '10px' : '11px';

  return `
    ${pageRule}
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
    }
    body {
      font-family: 'Courier New', Courier, monospace;
      width: 100%;
      max-width: ${maxWidth};
      margin: 0 !important;
      padding: ${bodyPadding} !important;
      font-size: ${fontSize};
      line-height: 1.35;
      color: #000000 !important;
      background: #ffffff !important;
    }
    .print-container, .receipt-container {
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
    }
    @media print {
      html, body {
        width: ${paperSize === 'A4' ? 'auto' : '100%'} !important;
        background: #ffffff !important;
        color: #000000 !important;
      }
    }
  `;
}

/**
 * Prints an HTML document reliably using a hidden iframe (no popup blocker issues, works after async calls),
 * with a fallback to window.open if iframe printing is unavailable.
 */
export function printHtmlDocument(html: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = win?.document;
    if (win && doc) {
      doc.open();
      doc.write(html);
      doc.close();

      let printed = false;
      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        try {
          win.onafterprint = () => {
            setTimeout(() => iframe.remove(), 500);
          };
          win.focus();
          win.print();
        } catch {
          // Ignore focus/print errors
        }
        setTimeout(() => {
          if (iframe.parentNode) iframe.remove();
        }, 60000);
      };

      iframe.onload = triggerPrint;
      setTimeout(triggerPrint, 100);
      return;
    }
    iframe.remove();
  } catch {
    // Fall back to popup window below
  }

  const printWindow = window.open('', '_blank', 'width=450,height=700');
  if (!printWindow) {
    alert('Please allow popups to print.');
    return;
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.onafterprint = () => {
    printWindow.close();
  };
  printWindow.focus();
  printWindow.print();
}
