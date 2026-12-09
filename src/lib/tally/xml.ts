import type { TallyPostingPayload } from './types';

export function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatTallyDate(dateInput: Date | string): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid voucher date: ${String(dateInput)}`);
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function buildListCompaniesXml(): string {
  return `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>List of Companies</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="List of Companies">
            <TYPE>Company</TYPE>
            <FETCH>NAME, STARTINGFROM</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildExportLedgersXml(companyName: string): string {
  return `<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <EXPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>List of Accounts</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
          <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
          <ACCOUNTTYPE>Ledgers</ACCOUNTTYPE>
        </STATICVARIABLES>
      </REQUESTDESC>
    </EXPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export interface CreateLedgerOptions {
  ledgerName: string;
  parentGroup: string;
  countryName?: string;
  stateName?: string;
  gstRegistrationType?: string;
  partyGstin?: string;
  isBillwiseOn?: boolean;
  taxType?: 'CGST' | 'SGST' | 'IGST' | string | null;
}

export function buildCreateLedgerXml(companyName: string, opts: CreateLedgerOptions): string {
  const isDebtor = opts.parentGroup === 'Sundry Debtors';
  const isTax = opts.parentGroup === 'Duties & Taxes';

  const extraTags: string[] = [];
  if (isDebtor) {
    extraTags.push(`<ISBILLWISEON>${opts.isBillwiseOn === false ? 'No' : 'Yes'}</ISBILLWISEON>`);
    extraTags.push(`<COUNTRYNAME>${escapeXml(opts.countryName || 'India')}</COUNTRYNAME>`);
    if (opts.stateName) extraTags.push(`<LEDSTATENAME>${escapeXml(opts.stateName)}</LEDSTATENAME>`);
    if (opts.gstRegistrationType) {
      extraTags.push(`<GSTREGISTRATIONTYPE>${escapeXml(opts.gstRegistrationType)}</GSTREGISTRATIONTYPE>`);
    }
    if (opts.partyGstin) extraTags.push(`<PARTYGSTIN>${escapeXml(opts.partyGstin)}</PARTYGSTIN>`);
  }
  if (isTax && opts.taxType) {
    const dutyHead =
      opts.taxType === 'CGST'
        ? 'Central Tax'
        : opts.taxType === 'SGST'
          ? 'State Tax'
          : opts.taxType === 'IGST'
            ? 'Integrated Tax'
            : opts.taxType;
    extraTags.push(`<TAXTYPE>GST</TAXTYPE>`);
    extraTags.push(`<GSTDUTYHEAD>${escapeXml(dutyHead)}</GSTDUTYHEAD>`);
  }

  return `<ENVELOPE>
  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>All Masters</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <LEDGER NAME="${escapeXml(opts.ledgerName)}" ACTION="Create">
            <NAME.LIST><NAME>${escapeXml(opts.ledgerName)}</NAME></NAME.LIST>
            <PARENT>${escapeXml(opts.parentGroup)}</PARENT>
            ${extraTags.join('\n            ')}
          </LEDGER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export function resolveLedgerName(
  ledgerKey: string | undefined,
  explicitName: string | undefined,
  ledgerMap: Record<string, string>,
): string {
  if (explicitName && explicitName.trim()) return explicitName.trim();
  if (ledgerKey && ledgerMap[ledgerKey]) return ledgerMap[ledgerKey];
  throw new Error(`Missing Tally ledger mapping for key "${ledgerKey || 'unknown'}"`);
}

/**
 * Builds a TallyPrime Voucher Import XML envelope.
 * Enforces Tally's sign rule:
 *  - Debit:  ISDEEMEDPOSITIVE = Yes, AMOUNT = -abs(amount)
 *  - Credit: ISDEEMEDPOSITIVE = No,  AMOUNT = +abs(amount)
 * Automatically balances tiny rounding differences (<= ₹1) via Round Off.
 */
export function buildVoucherXml(
  companyName: string,
  postingId: string,
  payload: TallyPostingPayload,
  ledgerMap: Record<string, string>,
): string {
  const dateStr = formatTallyDate(payload.voucherDate);
  const remoteId = `GF-POST-${postingId}`;

  const resolvedEntries = payload.entries
    .filter((e) => round2(Math.abs(e.amount)) > 0)
    .map((e) => ({
      ledgerName: resolveLedgerName(e.ledgerKey, e.ledgerName, ledgerMap),
      side: e.side,
      amount: round2(Math.abs(e.amount)),
      isPartyLedger: Boolean(e.isPartyLedger),
    }));

  if (resolvedEntries.length < 2) {
    throw new Error(`Voucher ${payload.voucherNumber} must have at least 2 non-zero ledger entries`);
  }

  let debitTotal = round2(resolvedEntries.filter((e) => e.side === 'debit').reduce((s, e) => s + e.amount, 0));
  let creditTotal = round2(resolvedEntries.filter((e) => e.side === 'credit').reduce((s, e) => s + e.amount, 0));
  const diff = round2(debitTotal - creditTotal);

  if (Math.abs(diff) > 1.0) {
    throw new Error(`Unbalanced voucher ${payload.voucherNumber}: debit=${debitTotal}, credit=${creditTotal}`);
  }
  if (Math.abs(diff) > 0) {
    const roundOffLedger = ledgerMap['round_off'] || 'Round Off';
    if (diff > 0) {
      // Debit is larger -> add credit Round Off
      resolvedEntries.push({ ledgerName: roundOffLedger, side: 'credit', amount: diff, isPartyLedger: false });
      creditTotal = round2(creditTotal + diff);
    } else {
      // Credit is larger -> add debit Round Off
      resolvedEntries.push({ ledgerName: roundOffLedger, side: 'debit', amount: Math.abs(diff), isPartyLedger: false });
      debitTotal = round2(debitTotal + Math.abs(diff));
    }
  }

  const partyLedgerName =
    payload.partyLedgerName ||
    (payload.partyLedgerKey ? ledgerMap[payload.partyLedgerKey] : undefined) ||
    resolvedEntries.find((e) => e.isPartyLedger)?.ledgerName;

  const entryXml = resolvedEntries
    .map((e) => {
      const isDebit = e.side === 'debit';
      const signedAmount = isDebit ? (-e.amount).toFixed(2) : e.amount.toFixed(2);
      return `<LEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(e.ledgerName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isDebit ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>${
              e.isPartyLedger ? '\n            <ISPARTYLEDGER>Yes</ISPARTYLEDGER>' : ''
            }
            <AMOUNT>${signedAmount}</AMOUNT>
          </LEDGERENTRIES.LIST>`;
    })
    .join('\n          ');

  return `<ENVELOPE>
  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER REMOTEID="${escapeXml(remoteId)}" VCHTYPE="${escapeXml(payload.voucherType)}" ACTION="Create">
            <DATE>${dateStr}</DATE>
            <VOUCHERTYPENAME>${escapeXml(payload.voucherType)}</VOUCHERTYPENAME>
            <VOUCHERNUMBER>${escapeXml(payload.voucherNumber)}</VOUCHERNUMBER>${
              partyLedgerName ? `\n            <PARTYLEDGERNAME>${escapeXml(partyLedgerName)}</PARTYLEDGERNAME>` : ''
            }
            <NARRATION>${escapeXml(payload.narration)}</NARRATION>
            ${entryXml}
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export interface ParsedTallyResponse {
  ok: boolean;
  created: number;
  altered: number;
  ignored: number;
  errors: number;
  lastVchId: string | null;
  lineError: string | null;
}

function extractTag(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

export function parseTallyResponse(xml: string): ParsedTallyResponse {
  const created = Number(extractTag(xml, 'CREATED') || 0);
  const altered = Number(extractTag(xml, 'ALTERED') || 0);
  const ignored = Number(extractTag(xml, 'IGNORED') || 0);
  const errors = Number(extractTag(xml, 'ERRORS') || 0);
  const lastVchId = extractTag(xml, 'LASTVCHID');
  const lineError = extractTag(xml, 'LINEERROR') || extractTag(xml, 'ERRORMSG');

  const ok = errors === 0 && created + altered > 0;
  return { ok, created, altered, ignored, errors, lastVchId, lineError };
}
