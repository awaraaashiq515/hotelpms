'use client';

/**
 * Purchase GST & ITC: supplier tax invoices, how much input tax credit each gives, the monthly
 * ITC register with Rule 42/43 reversal, GSTR-3B working figures, and matching with GSTR-2B.
 * Working data for review by the hotel's CA — nothing is filed from here.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast, Toaster } from 'sonner';

const inr = (n: number) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

const USAGE: Record<string, string> = {
  COMMON: 'Common (rooms + restaurant + other)',
  ROOMS_5: 'Rooms up to ₹7,500 (5%, no ITC)',
  ROOMS_18: 'Rooms above ₹7,500 (18%)',
  RESTAURANT_5: 'Restaurant (5%, no ITC)',
  RESTAURANT_18: 'Restaurant at specified premises (18%)',
  OTHER_TAXABLE: 'Other taxable with ITC (spa, banquet hall…)',
  NON_BUSINESS: 'Personal / non-business',
};
const STATUS: Record<string, [string, string]> = {
  ELIGIBLE: ['Eligible', 'text-emerald-300'], COMMON: ['Common — part reversed', 'text-cyan-300'],
  CAPPED_SAME_LINE: ['Same line — capped 5%', 'text-cyan-300'], NO_ITC_SUPPLY: ['No ITC (5% supply)', 'text-amber-300'],
  BLOCKED: ['Blocked s.17(5)', 'text-red-300'], NON_BUSINESS: ['Not business', 'text-red-300'], NO_GSTIN: ['No supplier GSTIN', 'text-red-300'],
};
const empty = { supplierName: '', supplierGstin: '', billNo: '', billDate: today(), taxable: '', cgst: '', sgst: '', igst: '', cess: '', category: 'GOODS', usage: 'COMMON', sameLine: false, blockedReason: '', notes: '' };

export default function PurchaseGstPage() {
  const [tab, setTab] = useState<'bills' | 'register' | 'twob'>('bills');
  const [bills, setBills] = useState<any[]>([]);
  const [blocked, setBlocked] = useState<Record<string, string>>({});
  const [form, setForm] = useState<any>(empty);
  const [editId, setEditId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const now = new Date(Date.now() + 330 * 60_000);
  const [month, setMonth] = useState(String(now.getUTCMonth() + 1).padStart(2, '0'));
  const [year, setYear] = useState(String(now.getUTCFullYear()));
  const [reg, setReg] = useState<any>(null);
  const [twoB, setTwoB] = useState<any>(null);

  const loadBills = useCallback(async () => {
    const r = await fetch('/api/gst/purchases');
    const d = await r.json();
    if (d.success) { setBills(d.data.bills); setBlocked(d.data.blockedReasons || {}); }
    else toast.error(d.message || 'Could not load bills');
  }, []);
  useEffect(() => { loadBills(); }, [loadBills]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));
  const autoSplit = (rate: number, inter: boolean) => {
    const t = Number(form.taxable) || 0; const tax = Math.round(t * rate) / 100;
    if (inter) setForm((f: any) => ({ ...f, igst: String(tax), cgst: '', sgst: '' }));
    else { const h = Math.round((tax / 2) * 100) / 100; setForm((f: any) => ({ ...f, cgst: String(h), sgst: String(Math.round((tax - h) * 100) / 100), igst: '' })); }
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...form, blockedReason: form.blockedReason || null };
      const r = await fetch(editId ? `/api/gst/purchases?id=${editId}` : '/api/gst/purchases', { method: editId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!d.success) { toast.error(d.message || 'Could not save'); return; }
      toast.success(`${d.message} — ITC: ${STATUS[d.data.itc.status]?.[0] || d.data.itc.status}`);
      (d.data.warnings || []).forEach((w: string) => toast.warning(w));
      setForm({ ...empty, billDate: form.billDate }); setEditId(null); loadBills();
    } finally { setSaving(false); }
  };
  const edit = (b: any) => {
    setEditId(b.id); setTab('bills');
    setForm({ ...empty, ...b, billDate: new Date(new Date(b.billDate).getTime() + 330 * 60_000).toISOString().slice(0, 10), blockedReason: b.blockedReason || '', supplierGstin: b.supplierGstin || '', notes: b.notes || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const remove = async (b: any) => {
    if (!confirm(`Remove bill ${b.billNo} from ${b.supplierName}?`)) return;
    const r = await fetch(`/api/gst/purchases?id=${b.id}`, { method: 'DELETE' });
    const d = await r.json();
    if (d.success) { toast.success('Removed'); loadBills(); } else toast.error(d.message || 'Could not remove');
  };

  const loadRegister = async () => {
    setReg(null);
    const r = await fetch(`/api/gst/itc-register?month=${month}&year=${year}`);
    const d = await r.json();
    if (d.success) setReg(d.data); else toast.error(d.message || 'Could not build the register');
  };
  const upload2b = async (file?: File | null) => {
    if (!file) return;
    setTwoB(null);
    try {
      const text = await file.text();
      const r = await fetch('/api/gst/gstr2b-match', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ json: text, month, year }) });
      const d = await r.json();
      if (d.success) setTwoB(d.data); else toast.error(d.message || 'Could not read the file');
    } catch { toast.error('That file is not GSTR-2B JSON'); }
  };

  const totals = useMemo(() => bills.reduce((a, b) => ({ tax: a.tax + b.cgst + b.sgst + b.igst + b.cess, itc: a.itc + b.itc.cgst + b.itc.sgst + b.itc.igst + b.itc.cess }), { tax: 0, itc: 0 }), [bills]);
  const input = 'mt-1 w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100';

  return (
    <div className="p-4 md:p-6 space-y-6 text-slate-100">
      <Toaster position="top-right" richColors />
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-black">Purchase GST &amp; ITC</h1>
          <p className="text-sm text-slate-400">Supplier bills, input tax credit, GSTR-3B working figures and GSTR-2B matching. Review with your CA before filing.</p>
        </div>
        <Link href="/hotel/billing/invoices" className="text-sm text-cyan-400 underline">Invoices</Link>
      </div>

      <div className="flex gap-2 flex-wrap">
        {([['bills', 'Purchase bills'], ['register', 'ITC register & GSTR-3B'], ['twob', 'Match with GSTR-2B']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 rounded-xl text-sm font-bold ${tab === k ? 'bg-cyan-600' : 'bg-slate-800 text-slate-300'}`}>{l}</button>
        ))}
      </div>

      {tab === 'bills' && (<>
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <h2 className="font-bold">{editId ? 'Edit bill' : 'Add a supplier bill'}</h2>
          <div className="grid md:grid-cols-4 gap-3">
            <label className="text-xs text-slate-400 md:col-span-2">Supplier name<input className={input} value={form.supplierName} onChange={(e) => set('supplierName', e.target.value)} /></label>
            <label className="text-xs text-slate-400">Supplier GSTIN<input className={input} value={form.supplierGstin} onChange={(e) => set('supplierGstin', e.target.value.toUpperCase())} maxLength={15} /></label>
            <label className="text-xs text-slate-400">Bill no.<input className={input} value={form.billNo} onChange={(e) => set('billNo', e.target.value)} /></label>
            <label className="text-xs text-slate-400">Bill date<input type="date" className={input} value={form.billDate} onChange={(e) => set('billDate', e.target.value)} /></label>
            <label className="text-xs text-slate-400">Taxable value<input type="number" className={input} value={form.taxable} onChange={(e) => set('taxable', e.target.value)} /></label>
            <label className="text-xs text-slate-400">CGST<input type="number" className={input} value={form.cgst} onChange={(e) => set('cgst', e.target.value)} /></label>
            <label className="text-xs text-slate-400">SGST<input type="number" className={input} value={form.sgst} onChange={(e) => set('sgst', e.target.value)} /></label>
            <label className="text-xs text-slate-400">IGST<input type="number" className={input} value={form.igst} onChange={(e) => set('igst', e.target.value)} /></label>
            <label className="text-xs text-slate-400">Cess<input type="number" className={input} value={form.cess} onChange={(e) => set('cess', e.target.value)} /></label>
            <div className="text-xs text-slate-400 md:col-span-2">Fill tax from rate
              <div className="mt-1 flex flex-wrap gap-1">{[5, 12, 18, 28, 40].map((r) => (
                <span key={r} className="flex gap-1">
                  <button type="button" onClick={() => autoSplit(r, false)} className="px-2 py-1 rounded-lg bg-slate-800">{r}% same State</button>
                  <button type="button" onClick={() => autoSplit(r, true)} className="px-2 py-1 rounded-lg bg-slate-800">{r}% IGST</button>
                </span>))}
              </div>
            </div>
            <label className="text-xs text-slate-400">What was bought
              <select className={input} value={form.category} onChange={(e) => set('category', e.target.value)}>
                <option value="GOODS">Goods (food stock, linen, supplies)</option><option value="SERVICES">Services</option><option value="CAPITAL_GOODS">Capital goods (equipment, furniture)</option>
              </select></label>
            <label className="text-xs text-slate-400 md:col-span-2">Used for
              <select className={input} value={form.usage} onChange={(e) => set('usage', e.target.value)}>
                {Object.entries(USAGE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
            <label className="text-xs text-slate-400">Blocked credit (s.17(5))
              <select className={input} value={form.blockedReason} onChange={(e) => set('blockedReason', e.target.value)}>
                <option value="">Not blocked</option>
                {Object.entries(blocked).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
            <label className="text-xs text-slate-300 md:col-span-4 flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={form.sameLine} onChange={(e) => set('sameLine', e.target.checked)} />
              Same line of business — e.g. rooms booked from another hotel for your guests (from 1 Nov 2026, a 5% hotel may take credit up to 2.5% + 2.5%).
            </label>
            <label className="text-xs text-slate-400 md:col-span-4">Notes<input className={input} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></label>
          </div>
          <div className="flex gap-2">
            <button disabled={saving} onClick={save} className="px-4 py-2 rounded-xl bg-cyan-600 text-sm font-bold disabled:opacity-50">{saving ? 'Saving…' : editId ? 'Save changes' : 'Add bill'}</button>
            {editId && <button onClick={() => { setEditId(null); setForm(empty); }} className="px-4 py-2 rounded-xl bg-slate-800 text-sm">Cancel</button>}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex justify-between flex-wrap gap-2 mb-3">
            <h2 className="font-bold">Bills ({bills.length})</h2>
            <p className="text-sm text-slate-400">GST on bills {inr(totals.tax)} · credit allowed {inr(totals.itc)}</p>
          </div>
          {bills.length === 0 ? <p className="text-sm text-slate-400">No bills yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-slate-400"><th className="p-2">Date</th><th className="p-2">Supplier</th><th className="p-2">Bill</th><th className="p-2 text-right">Taxable</th><th className="p-2 text-right">GST</th><th className="p-2">Used for</th><th className="p-2">ITC</th><th className="p-2 text-right">Credit</th><th className="p-2"></th></tr></thead>
                <tbody>{bills.map((b) => {
                  const st = STATUS[b.itc.status] || [b.itc.status, ''];
                  return (
                    <tr key={b.id} className="border-t border-slate-800 align-top">
                      <td className="p-2 whitespace-nowrap">{new Date(b.billDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</td>
                      <td className="p-2">{b.supplierName}<div className="text-xs text-slate-500 font-mono">{b.supplierGstin || 'No GSTIN'}</div></td>
                      <td className="p-2 font-mono">{b.billNo}</td>
                      <td className="p-2 text-right">{inr(b.taxable)}</td>
                      <td className="p-2 text-right">{inr(b.cgst + b.sgst + b.igst + b.cess)}</td>
                      <td className="p-2 text-xs">{USAGE[b.usage] || b.usage}</td>
                      <td className={`p-2 text-xs ${st[1]}`} title={b.itc.note}>{st[0]}</td>
                      <td className="p-2 text-right">{inr(b.itc.cgst + b.itc.sgst + b.itc.igst + b.itc.cess)}</td>
                      <td className="p-2 whitespace-nowrap"><button onClick={() => edit(b)} className="text-cyan-400 underline mr-2">Edit</button><button onClick={() => remove(b)} className="text-red-400 underline">Remove</button></td>
                    </tr>);
                })}</tbody>
              </table>
            </div>
          )}
        </section>
      </>)}

      {tab !== 'bills' && (
        <div className="flex gap-2 items-end flex-wrap">
          <label className="text-xs text-slate-400">Month<select className={input} value={month} onChange={(e) => setMonth(e.target.value)}>
            {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => <option key={m} value={m}>{new Date(2000, Number(m) - 1).toLocaleString('en-IN', { month: 'long' })}</option>)}
          </select></label>
          <label className="text-xs text-slate-400">Year<input className={input} value={year} onChange={(e) => setYear(e.target.value)} /></label>
          {tab === 'register' && <button onClick={loadRegister} className="px-4 py-2 rounded-xl bg-cyan-600 text-sm font-bold">Build register</button>}
          {tab === 'twob' && <label className="px-4 py-2 rounded-xl bg-cyan-600 text-sm font-bold cursor-pointer">Upload GSTR-2B JSON<input type="file" accept=".json,application/json" className="hidden" onChange={(e) => upload2b(e.target.files?.[0])} /></label>}
        </div>
      )}

      {tab === 'register' && reg && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="grid md:grid-cols-4 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-slate-950"><div className="text-slate-400 text-xs">Credit available</div><b>{inr(reg.available)}</b></div>
            <div className="p-3 rounded-xl bg-slate-950"><div className="text-slate-400 text-xs">Reversal (Rules 42 + 43) at {(reg.ratio * 100).toFixed(2)}%</div><b>{inr(reg.reversal42 + reg.reversal43)}</b></div>
            <div className="p-3 rounded-xl bg-slate-950"><div className="text-slate-400 text-xs">Net ITC</div><b className="text-emerald-300">{inr(reg.net)}</b></div>
            <div className="p-3 rounded-xl bg-slate-950"><div className="text-slate-400 text-xs">Not claimable</div><b className="text-amber-300">{inr(reg.ineligible)}</b></div>
          </div>
          <p className="text-xs text-slate-400">Turnover this month — with ITC {inr(reg.turnover.withItc)}, 5% without ITC {inr(reg.turnover.noItc)}, exempt / non-GST {inr(reg.turnover.exempt)}. {reg.note}</p>
          <h3 className="font-bold">GSTR-3B working figures</h3>
          <table className="w-full text-sm"><tbody>
            {Object.entries(reg.gstr3b).map(([k, v]: any) => (
              <tr key={k} className="border-t border-slate-800"><td className={`p-2 ${k.startsWith(' ') ? 'pl-6 text-xs text-slate-500' : 'text-slate-300'}`}>{k.trim()}</td>
                <td className="p-2 text-right font-mono">{typeof v === 'number' ? inr(v) : Object.entries(v).map(([a, b]: any) => `${a.toUpperCase()} ${inr(b)}`).join(' · ')}</td></tr>
            ))}
          </tbody></table>
          <h3 className="font-bold">Bills counted</h3>
          <table className="w-full text-sm"><tbody>
            {reg.lines.map((l: any, i: number) => (
              <tr key={i} className="border-t border-slate-800"><td className="p-2">{l.supplierName} · {l.billNo}</td><td className="p-2 text-xs">{STATUS[l.itc.status]?.[0]}</td>
                <td className="p-2 text-right">{inr(l.creditThisPeriod)}</td><td className="p-2 text-right text-amber-300">{l.reversal ? `− ${inr(l.reversal)}` : ''}</td></tr>
            ))}
          </tbody></table>
        </section>
      )}

      {tab === 'twob' && twoB && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <p className="text-sm">Period {twoB.period} · {twoB.invoicesIn2B} invoices in 2B · {twoB.billsInBooks} bills in books — <b className="text-emerald-300">{twoB.summary.matched} matched</b>, <b className="text-amber-300">{twoB.summary.mismatch} amount differs</b>, <b className="text-red-300">{twoB.summary.booksOnly} not in 2B</b>, <b className="text-cyan-300">{twoB.summary.twoBOnly} not entered here</b></p>
          <p className="text-xs text-slate-400">{twoB.note}</p>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-slate-400"><th className="p-2">Status</th><th className="p-2">Supplier GSTIN</th><th className="p-2">Bill</th><th className="p-2 text-right">Tax in books</th><th className="p-2 text-right">Tax in 2B</th></tr></thead>
            <tbody>{twoB.rows.map((r: any, i: number) => {
              const bookTax = r.bill ? r.bill.cgst + r.bill.sgst + r.bill.igst + (r.bill.cess || 0) : null;
              const tbTax = r.twoB ? r.twoB.cgst + r.twoB.sgst + r.twoB.igst + r.twoB.cess : null;
              return (<tr key={i} className="border-t border-slate-800">
                <td className="p-2 text-xs">{({ MATCHED: 'Matched', AMOUNT_MISMATCH: 'Amount differs', IN_BOOKS_ONLY: 'Not in 2B', IN_2B_ONLY: 'Not entered here' } as any)[r.status]}</td>
                <td className="p-2 font-mono text-xs">{r.bill?.supplierGstin || r.twoB?.ctin}</td>
                <td className="p-2 font-mono">{r.bill?.billNo || r.twoB?.inum}</td>
                <td className="p-2 text-right">{bookTax === null ? '—' : inr(bookTax)}</td>
                <td className="p-2 text-right">{tbTax === null ? '—' : inr(tbTax)}</td>
              </tr>);
            })}</tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
