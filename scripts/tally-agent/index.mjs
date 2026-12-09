#!/usr/bin/env node
/**
 * GuestFlow PMS -> TallyPrime Local Sync Agent
 * Zero-dependency Node.js (18+) agent that runs on the hotel's Windows PC,
 * pulls pending postings from GuestFlow over HTTPS, and posts XML to http://localhost:9000.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_DIR = path.join(__dirname, 'logs');
const AGENT_VERSION = '1.0.0';
const TALLY_TIMEOUT_MS = 30_000;

function parseArgs(argv) {
  const out = {};
  for (const arg of argv.slice(2)) {
    if (arg === '--once') {
      out.once = true;
    } else if (arg.startsWith('--')) {
      const [k, ...rest] = arg.slice(2).split('=');
      out[k] = rest.join('=');
    }
  }
  return out;
}

const args = parseArgs(process.argv);
const API_URL = (args['api-url'] || process.env.GUESTFLOW_API_URL || 'http://localhost:3000').replace(/\/+$/, '');
const API_KEY = args['api-key'] || process.env.GUESTFLOW_TALLY_API_KEY || '';
const TALLY_URL = (args['tally-url'] || process.env.TALLY_URL || 'http://localhost:9000').replace(/\/+$/, '');
const INTERVAL_SEC = Math.max(10, Number(args.interval || process.env.SYNC_INTERVAL_SEC || 60));
const RUN_ONCE = Boolean(args.once);

if (!API_KEY) {
  console.error('Missing API key. Pass --api-key=gf_tally_... or set GUESTFLOW_TALLY_API_KEY.');
  process.exit(1);
}

function logLine(level, msg, extra) {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const line = `[${now.toISOString()}] [${level}] ${msg}${extra ? ` ${JSON.stringify(extra)}` : ''}`;
  console.log(line);
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(path.join(LOG_DIR, `${dateStr}.log`), line + '\n', 'utf8');
  } catch {
    // ignore file logging errors
  }
}

function pruneOldLogs() {
  try {
    if (!fs.existsSync(LOG_DIR)) return;
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    for (const file of fs.readdirSync(LOG_DIR)) {
      if (!file.endsWith('.log')) continue;
      const full = path.join(LOG_DIR, file);
      const stat = fs.statSync(full);
      if (stat.mtimeMs < cutoff) fs.unlinkSync(full);
    }
  } catch {
    // ignore
  }
}

function escapeXml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatTallyDate(dateInput) {
  const d = new Date(dateInput);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

async function postTallyXml(xml) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TALLY_TIMEOUT_MS);
  try {
    const res = await fetch(TALLY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml' },
      body: xml,
      signal: controller.signal,
    });
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function callGuestFlow(endpoint, method = 'GET', body = null) {
  const res = await fetch(`${API_URL}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.message || json?.error || `HTTP ${res.status}`);
  }
  return json.data;
}

function parseCompanies(xml) {
  const matches = [...xml.matchAll(/<COMPANY[^>]*NAME="([^"]+)"/gi)];
  if (matches.length > 0) return matches.map((m) => m[1]);
  const nameMatches = [...xml.matchAll(/<NAME[^>]*>([^<]+)<\/NAME>/gi)];
  return nameMatches.map((m) => m[1].trim()).filter(Boolean);
}

function parseTallyResponse(xml) {
  const tag = (t) => {
    const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`, 'i'));
    return m ? m[1].trim() : null;
  };
  const created = Number(tag('CREATED') || 0);
  const altered = Number(tag('ALTERED') || 0);
  const errors = Number(tag('ERRORS') || 0);
  const lastVchId = tag('LASTVCHID');
  const lineError = tag('LINEERROR') || tag('ERRORMSG');
  return { ok: errors === 0 && created + altered > 0, created, altered, errors, lastVchId, lineError };
}

function buildVoucherXml(companyName, postingId, payload, ledgerMap) {
  const dateStr = formatTallyDate(payload.voucherDate);
  const remoteId = `GF-POST-${postingId}`;
  const entries = (payload.entries || [])
    .filter((e) => round2(Math.abs(e.amount)) > 0)
    .map((e) => ({
      ledgerName: e.ledgerName || ledgerMap[e.ledgerKey] || e.ledgerKey,
      side: e.side,
      amount: round2(Math.abs(e.amount)),
      isPartyLedger: Boolean(e.isPartyLedger),
    }));

  const debitTotal = round2(entries.filter((e) => e.side === 'debit').reduce((s, e) => s + e.amount, 0));
  const creditTotal = round2(entries.filter((e) => e.side === 'credit').reduce((s, e) => s + e.amount, 0));
  const diff = round2(debitTotal - creditTotal);
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 1) {
    const roundOffLedger = ledgerMap.round_off || 'Round Off';
    entries.push({
      ledgerName: roundOffLedger,
      side: diff > 0 ? 'credit' : 'debit',
      amount: Math.abs(diff),
      isPartyLedger: false,
    });
  }

  const partyLedger =
    payload.partyLedgerName ||
    (payload.partyLedgerKey ? ledgerMap[payload.partyLedgerKey] : null) ||
    entries.find((e) => e.isPartyLedger)?.ledgerName;

  const entryXml = entries
    .map((e) => {
      const isDebit = e.side === 'debit';
      const amt = isDebit ? (-e.amount).toFixed(2) : e.amount.toFixed(2);
      return `<LEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(e.ledgerName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isDebit ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>${
              e.isPartyLedger ? '\n            <ISPARTYLEDGER>Yes</ISPARTYLEDGER>' : ''
            }
            <AMOUNT>${amt}</AMOUNT>
          </LEDGERENTRIES.LIST>`;
    })
    .join('\n          ');

  return `<ENVELOPE>
  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
  <BODY><IMPORTDATA>
    <REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME>
      <STATICVARIABLES><SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY></STATICVARIABLES>
    </REQUESTDESC>
    <REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER REMOTEID="${escapeXml(remoteId)}" VCHTYPE="${escapeXml(payload.voucherType)}" ACTION="Create">
        <DATE>${dateStr}</DATE>
        <VOUCHERTYPENAME>${escapeXml(payload.voucherType)}</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${escapeXml(payload.voucherNumber)}</VOUCHERNUMBER>${
          partyLedger ? `\n        <PARTYLEDGERNAME>${escapeXml(partyLedger)}</PARTYLEDGERNAME>` : ''
        }
        <NARRATION>${escapeXml(payload.narration)}</NARRATION>
        ${entryXml}
      </VOUCHER>
    </TALLYMESSAGE></REQUESTDATA>
  </IMPORTDATA></BODY>
</ENVELOPE>`;
}

let lastLedgerSyncDay = '';

async function ensureLedgersInTally(config) {
  const today = new Date().toISOString().slice(0, 10);
  if (lastLedgerSyncDay === today) return;

  const exportXml = `<ENVELOPE><HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER><BODY><EXPORTDATA><REQUESTDESC><REPORTNAME>List of Accounts</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${escapeXml(
    config.companyName,
  )}</SVCURRENTCOMPANY><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT><ACCOUNTTYPE>Ledgers</ACCOUNTTYPE></STATICVARIABLES></REQUESTDESC></EXPORTDATA></BODY></ENVELOPE>`;
  const reply = await postTallyXml(exportXml);
  const existing = new Set(parseCompanies(reply).map((n) => n.toLowerCase()));

  for (const def of config.ledgerDefinitions || []) {
    if (existing.has(def.tallyLedgerName.toLowerCase())) continue;
    const createXml = `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>All Masters</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${escapeXml(
      config.companyName,
    )}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="${escapeXml(
      def.tallyLedgerName,
    )}" ACTION="Create"><NAME.LIST><NAME>${escapeXml(def.tallyLedgerName)}</NAME></NAME.LIST><PARENT>${escapeXml(
      def.tallyParentGroup,
    )}</PARENT></LEDGER></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
    const resXml = await postTallyXml(createXml);
    const parsed = parseTallyResponse(resXml);
    logLine(parsed.ok ? 'INFO' : 'WARN', `Auto-create ledger "${def.tallyLedgerName}"`, parsed);
  }
  lastLedgerSyncDay = today;
}

async function runCycle() {
  pruneOldLogs();
  let tallyReachable = false;
  let activeCompany = null;

  try {
    const companiesXml = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>List of Companies</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES><TDL><TDLMESSAGE><COLLECTION NAME="List of Companies"><TYPE>Company</TYPE><FETCH>NAME, STARTINGFROM</FETCH></COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`;
    const reply = await postTallyXml(companiesXml);
    const companies = parseCompanies(reply);
    tallyReachable = true;
    activeCompany = companies[0] || null;
  } catch (err) {
    logLine('WARN', `Tally unreachable at ${TALLY_URL}: ${err.message}`);
  }

  const hb = await callGuestFlow('/api/tally/heartbeat', 'POST', {
    agentVersion: AGENT_VERSION,
    tallyReachable,
    activeCompany,
  });

  if (!hb.syncEnabled) {
    logLine('INFO', 'Sync is disabled in GuestFlow settings. Waiting...');
    return;
  }
  if (!tallyReachable) return;
  if (!hb.companyMatches) {
    logLine('WARN', `Company mismatch. Expected "${hb.expectedCompany}", got "${activeCompany}". Refusing to post.`);
    return;
  }

  const config = await callGuestFlow('/api/tally/config', 'GET');
  await ensureLedgersInTally(config);

  const pendingData = await callGuestFlow('/api/tally/pending?limit=50', 'GET');
  const postings = pendingData.postings || [];
  if (postings.length === 0) return;

  logLine('INFO', `Processing ${postings.length} pending posting(s)...`);

  for (const p of postings) {
    try {
      const xml = buildVoucherXml(config.companyName, p.id, p.payload, config.ledgerMap || {});
      const reply = await postTallyXml(xml);
      const parsed = parseTallyResponse(reply);

      if (parsed.ok) {
        await callGuestFlow('/api/tally/ack', 'POST', {
          postingId: p.id,
          status: 'posted',
          tallyVchId: parsed.lastVchId,
        });
        logLine('INFO', `Posted ${p.voucherNumber} -> Tally VchID ${parsed.lastVchId}`);
      } else {
        const errText = parsed.lineError || `Tally rejected voucher (ERRORS=${parsed.errors})`;
        await callGuestFlow('/api/tally/ack', 'POST', {
          postingId: p.id,
          status: 'failed',
          error: errText,
        });
        logLine('ERROR', `Failed ${p.voucherNumber}: ${errText}`);
      }
    } catch (err) {
      await callGuestFlow('/api/tally/ack', 'POST', {
        postingId: p.id,
        status: 'failed',
        error: err.message,
      });
      logLine('ERROR', `Error posting ${p.voucherNumber}: ${err.message}`);
    }
  }
}

async function main() {
  logLine('INFO', `GuestFlow Tally Sync Agent v${AGENT_VERSION} starting`, { API_URL, TALLY_URL, INTERVAL_SEC });
  do {
    try {
      await runCycle();
    } catch (err) {
      logLine('ERROR', `Cycle error: ${err.message}`);
    }
    if (RUN_ONCE) break;
    await new Promise((r) => setTimeout(r, INTERVAL_SEC * 1000));
  } while (true);
}

main();
