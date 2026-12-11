'use client';

import React, { useState } from 'react';
import { ArrowRightLeft, Minus, Plus, Receipt, X } from 'lucide-react';
import { CaptainTable, CaptainWaiter, OrderTarget } from '../types';

interface TableActionModalProps {
  table: CaptainTable;
  allTables: CaptainTable[];
  waiters: CaptainWaiter[];
  actionBusy: boolean;
  onClose: () => void;
  onAction: (payload: any) => Promise<boolean>;
  onOpenOrderDrawer: (target: OrderTarget) => void;
}

export default function TableActionModal({
  table,
  allTables,
  waiters,
  actionBusy,
  onClose,
  onAction,
  onOpenOrderDrawer,
}: TableActionModalProps) {
  const [shiftingTable, setShiftingTable] = useState(false);
  const [shiftTargetId, setShiftTargetId] = useState('');

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#0a1024] border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-white">Table {table.name}</h3>
            <p className="text-xs text-slate-400">
              {table.activeOrder
                ? `Order #${table.activeOrder.orderNo} · ${table.activeOrder.guestCount} Pax`
                : `${table.capacity} Seats · Available`}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-slate-900 text-slate-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Waiter Assignment */}
        <div>
          <label className="block text-[10px] font-black uppercase text-slate-400 mb-1.5">
            Assign Waiter / Steward
          </label>
          <select
            value={table.assignedWaiters?.[0]?.id || ''}
            disabled={actionBusy}
            onChange={(e) => {
              if (!e.target.value) return;
              onAction({
                action: 'ASSIGN_TABLE_WAITER',
                tableId: table.id,
                userId: e.target.value,
                orderId: table.activeOrder?.id,
              });
            }}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-white"
          >
            <option value="">Select Waiter...</option>
            {waiters.map((w) => (
              <option key={w.id} value={w.id}>
                {w.isOnDuty ? '🟢' : '⚪'} {w.name} ({w.role} · {w.isOnDuty ? 'On Duty' : 'Off Duty'})
              </option>
            ))}
          </select>
        </div>

        {/* Running Order Items & Pax Editor */}
        {table.activeOrder && (
          <div className="space-y-2">
            <div className="flex items-center justify-between bg-slate-950/70 px-3 py-2 rounded-xl border border-slate-800">
              <span className="text-[11px] font-bold text-slate-400">Guest Count (Pax)</span>
              <div className="flex items-center gap-2">
                <button
                  disabled={actionBusy || table.activeOrder.guestCount <= 1}
                  onClick={() =>
                    onAction({
                      action: 'UPDATE_GUEST_COUNT',
                      orderId: table.activeOrder!.id,
                      guestCount: Math.max(1, table.activeOrder!.guestCount - 1),
                    })
                  }
                  className="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center text-white disabled:opacity-40"
                >
                  <Minus size={13} />
                </button>
                <span className="text-xs font-black text-white w-6 text-center">
                  {table.activeOrder.guestCount}
                </span>
                <button
                  disabled={actionBusy}
                  onClick={() =>
                    onAction({
                      action: 'UPDATE_GUEST_COUNT',
                      orderId: table.activeOrder!.id,
                      guestCount: table.activeOrder!.guestCount + 1,
                    })
                  }
                  className="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center text-white disabled:opacity-40"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs font-bold text-slate-300">
              <span>Running Items</span>
              {table.activeOrder.grandTotal > 0 && (
                <span className="text-white font-black">
                  ₹{Math.round(table.activeOrder.grandTotal).toLocaleString('en-IN')}
                </span>
              )}
            </div>
            <div className="space-y-1.5 bg-slate-950/70 p-3 rounded-xl border border-slate-800 max-h-40 overflow-y-auto">
              {table.activeOrder.items.map((it) => (
                <div key={it.id} className="flex justify-between text-xs text-slate-300">
                  <span>
                    <strong className="text-indigo-400">{it.quantity}×</strong> {it.name}
                    {it.variantName ? ` (${it.variantName})` : ''}
                  </span>
                </div>
              ))}
            </div>

            {shiftingTable && (
              <div className="flex gap-2">
                <select
                  value={shiftTargetId}
                  onChange={(e) => setShiftTargetId(e.target.value)}
                  className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-white"
                >
                  <option value="">Select target free table...</option>
                  {allTables
                    .filter((t) => !t.activeOrder && t.id !== table.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        Table {t.name} ({t.capacity} seats)
                      </option>
                    ))}
                </select>
                <button
                  disabled={!shiftTargetId || actionBusy}
                  onClick={async () => {
                    const ok = await onAction({
                      action: 'SHIFT_TABLE',
                      orderId: table.activeOrder!.id,
                      fromTableId: table.id,
                      toTableId: shiftTargetId,
                    });
                    if (ok) onClose();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black disabled:opacity-50"
                >
                  Move
                </button>
              </div>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            onClick={() =>
              onOpenOrderDrawer({
                mode: 'DINE_IN',
                table,
                existingOrderId: table.activeOrder?.id,
                title: `Table ${table.name} — ${table.activeOrder ? 'Add KOT' : 'New Order'}`,
                subtitle: 'Select items & fire KOT to kitchen',
              })
            }
            className="col-span-2 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25"
          >
            <Plus size={16} />
            {table.activeOrder ? 'Add Items (Fire Add-on KOT)' : 'Take New Order / KOT'}
          </button>

          {table.activeOrder && (
            <>
              <button
                onClick={() => setShiftingTable((v) => !v)}
                className="py-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ArrowRightLeft size={14} /> Shift Table
              </button>
              <button
                disabled={actionBusy}
                onClick={() =>
                  onAction({
                    action: 'REQUEST_BILL',
                    orderId: table.activeOrder!.id,
                  })
                }
                className="py-3 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Receipt size={14} /> Request Bill
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
