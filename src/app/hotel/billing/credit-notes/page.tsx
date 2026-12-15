'use client';

/**
 * Credit notes (CGST Act s.34 / Rule 53). Issue a credit note against an issued invoice when
 * its value is reduced after billing (refund, cancellation, post-bill discount), and print it.
 * Full invoice refunds create one automatically. Returning an overpayment is NOT a credit note.
 */
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast, Toaster } from 'sonner';

const inr = (n: number) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string | Date) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export default function CreditNotesPage() {
  const [notes, setNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [found, setFound] = useState<any>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/gst/credit-notes');
      const d = await r.json();
      setNotes(d.success ? d.data : []);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const lookup = async () => {
    setFound(null);
    if (!invoiceNo.trim()) return;
    const r = await fetch(`/api/gst/credit-notes?invoiceNo=${encodeURIComponent(invoiceNo.trim())}`);
    const d = await r.json();
    if (!d.success) { toast.error(d.message || 'Invoice not found'); return; }
    setFound(d.data);
    setAmount(String(d.data.remaining));
  };

  const issue = async () => {
    if (!found) return;
    if (!reason.trim()) { toast.error('Enter the reason'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/gst/credit-notes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId: found.id, amount: Number(amount), reason }),
      });
      const d = await r.json();
      if (!d.success) { toast.error(d.message || 'Could not issue the credit note'); return; }
      toast.success(d.message);
      setFound(null); setInvoiceNo(''); setAmount(''); setReason('');
      load();
    } finally { setBusy(false); }
  };

  const openPrint = async (id: string) => {
    const r = await fetch(`/api/gst/credit-notes/${id}`);
    const d = await r.json();
    if (!d.success) { toast.error(d.message || 'Could not load the credit note'); return; }
    setPrinting(d.data);
    setTimeout(() => window.print(), 300);
  };

  return (
    <div className="p-4 md:p-6 space-y-6 text-slate-100">
      <Toaster position="top-right" />
      <style>{`@media print { body * { visibility: hidden; } #cn-print, #cn-print * { visibility: visible; } #cn-print { position: absolute; inset: 0; background: #fff; color: #000; padding: 24px; } }`}</style>

      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-black">Credit Notes</h1>
          <p className="text-sm text-slate-400">Reduce the value and GST of an invoice already issued. Full refunds create one automatically.</p>
        </div>
        <Link href="/hotel/billing/invoices" className="text-sm text-cyan-400 underline">Back to invoices</Link>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <h2 className="font-bold">Issue a credit note</h2>
        <div className="flex gap-2 flex-wrap">
          <input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && lookup()}
            placeholder="Invoice number, e.g. INV/2026-27/0001" className="flex-1 min-w-[240px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm" />
          <button onClick={lookup} className="px-4 py-2 rounded-xl bg-slate-700 text-sm font-bold">Find</button>
        </div>
        {found && (
          <div className="space-y-3">
            <div className="text-sm text-slate-300">
              <b>{found.invoiceNo}</b> · {day(found.invoiceDate)} · {[found.guest?.firstName, found.guest?.lastName].filter(Boolean).join(' ') || 'Guest'}
              {found.guest?.gstNumber ? ` · GSTIN ${found.guest.gstNumber}` : ''}<br />
              Invoice {inr(found.totalAmount)} · already credited {inr(found.credited)} · can still credit <b>{inr(found.remaining)}</b>
            </div>
            <div className="grid md:grid-cols-3 gap-3">
              <label className="text-xs text-slate-400">Amount incl. GST
                <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100" />
              </label>
              <label className="text-xs text-slate-400 md:col-span-2">Reason (printed on the note)
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Room downgraded after billing / bill cancelled"
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100" />
              </label>
            </div>
            <p className="text-xs text-amber-300">Not for returning an advance or overpayment — that does not change the value of the bill.</p>
            <button disabled={busy} onClick={issue} className="px-4 py-2 rounded-xl bg-cyan-600 text-sm font-bold disabled:opacity-50">
              {busy ? 'Issuing…' : 'Issue credit note'}
            </button>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="font-bold mb-3">Issued credit notes</h2>
        {loading ? <p className="text-sm text-slate-400">Loading…</p> : notes.length === 0 ? <p className="text-sm text-slate-400">None yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-400"><th className="p-2">Credit note</th><th className="p-2">Date</th><th className="p-2">Against</th><th className="p-2 text-right">Amount</th><th className="p-2 text-right">GST</th><th className="p-2">Reason</th><th className="p-2"></th></tr></thead>
              <tbody>
                {notes.map((n) => (
                  <tr key={n.id} className="border-t border-slate-800">
                    <td className="p-2 font-mono">{n.creditNoteNo}</td>
                    <td className="p-2">{day(n.createdAt)}</td>
                    <td className="p-2 font-mono">{n.invoice?.invoiceNo || '—'}</td>
                    <td className="p-2 text-right">{inr(n.amount)}</td>
                    <td className="p-2 text-right">{inr(n.taxAmount)}</td>
                    <td className="p-2">{n.reason}</td>
                    <td className="p-2"><button onClick={() => openPrint(n.id)} className="text-cyan-400 underline">Print</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {printing && (
        <div id="cn-print" className="hidden print:block">
          <h1 style={{ fontSize: 20, fontWeight: 800 }}>CREDIT NOTE</h1>
          <p><b>{printing.supplier.name}</b><br />{printing.supplier.address}<br />GSTIN: {printing.supplier.gstin || 'Not registered'}</p>
          <p>Credit note no.: <b>{printing.note.creditNoteNo}</b> · Date: {day(printing.note.createdAt)}<br />
            Against tax invoice {printing.invoice?.invoiceNo} dated {printing.invoice ? day(printing.invoice.invoiceDate) : '—'}</p>
          <p>Recipient: <b>{printing.recipient.name}</b>{printing.recipient.attention ? ` (Attn: ${printing.recipient.attention})` : ''}<br />
            Address: {printing.recipient.address || '—'}<br />
            GSTIN: {printing.recipient.gstin || 'Unregistered'}</p>
          <p>Place of supply: {printing.supplier.stateCode ? `State code ${printing.supplier.stateCode}` : (printing.supplier.gstin ? `State code ${String(printing.supplier.gstin).slice(0, 2)}` : '—')} (location of the hotel)</p>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
            <thead><tr>{['SAC', 'Rate', 'Taxable value', 'CGST', 'SGST', 'Total'].map((h) => <th key={h} style={{ border: '1px solid #000', padding: 4, textAlign: 'left' }}>{h}</th>)}</tr></thead>
            <tbody>
              {printing.lines.map((l: any, i: number) => (
                <tr key={i}>
                  <td style={{ border: '1px solid #000', padding: 4 }}>{l.sac}</td>
                  <td style={{ border: '1px solid #000', padding: 4 }}>{l.rate ? `${l.rate}%` : 'Non-GST / exempt'}</td>
                  <td style={{ border: '1px solid #000', padding: 4 }}>{inr(l.taxable)}</td>
                  <td style={{ border: '1px solid #000', padding: 4 }}>{inr(l.camt)}</td>
                  <td style={{ border: '1px solid #000', padding: 4 }}>{inr(l.samt)}</td>
                  <td style={{ border: '1px solid #000', padding: 4 }}>{inr(l.taxable + l.tax)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ marginTop: 8 }}>Total credit: <b>{inr(printing.note.amount)}</b> (GST {inr(printing.note.taxAmount)})<br />Reason: {printing.note.reason}</p>
          <p style={{ marginTop: 40 }}>Authorised signatory</p>
        </div>
      )}
    </div>
  );
}
