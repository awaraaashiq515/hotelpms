'use client';

import React from 'react';
import { BedDouble, CheckCircle2, Clock, Phone, Plus, Sparkles, Truck } from 'lucide-react';
import {
  CaptainOccupiedRoom,
  CaptainRoomOrder,
  CaptainWaiter,
  formatTimeAgo,
} from '../types';

interface RoomServiceTabProps {
  roomOrders: CaptainRoomOrder[];
  occupiedRooms: CaptainOccupiedRoom[];
  waiters: CaptainWaiter[];
  roomViewMode: 'orders' | 'rooms';
  roomOrderFilter: 'ACTIVE' | 'ALL';
  actionBusy: boolean;
  onChangeViewMode: (mode: 'orders' | 'rooms') => void;
  onChangeOrderFilter: (filter: 'ACTIVE' | 'ALL') => void;
  onAction: (payload: any) => Promise<boolean>;
  onStartRoomOrder: (room: CaptainOccupiedRoom) => void;
}

export default function RoomServiceTab({
  roomOrders,
  occupiedRooms,
  waiters,
  roomViewMode,
  roomOrderFilter,
  actionBusy,
  onChangeViewMode,
  onChangeOrderFilter,
  onAction,
  onStartRoomOrder,
}: RoomServiceTabProps) {
  const filteredRoomOrders =
    roomOrderFilter === 'ALL'
      ? roomOrders
      : roomOrders.filter(
          (o) => !['DELIVERED', 'TRAY_CLEARED', 'COMPLETED', 'SETTLED'].includes(o.status)
        );

  return (
    <div className="space-y-4">
      {roomViewMode === 'orders' ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            {(['ACTIVE', 'ALL'] as const).map((f) => (
              <button
                key={f}
                onClick={() => onChangeOrderFilter(f)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                  roomOrderFilter === f
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-slate-900 text-slate-400 border border-slate-800'
                }`}
              >
                {f === 'ACTIVE' ? 'Active Queue' : 'All Today'}
              </button>
            ))}
          </div>

          {filteredRoomOrders.length === 0 ? (
            <div className="text-center py-14 rounded-3xl bg-slate-900/40 border border-slate-800 text-slate-500">
              <BedDouble size={36} className="mx-auto mb-2 opacity-30" />
              <p className="text-xs font-bold">No room-service orders in queue</p>
            </div>
          ) : (
            filteredRoomOrders.map((order) => (
              <div
                key={order.id}
                className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-300 text-xs font-black">
                        Room {order.roomNumber}
                      </span>
                      <span className="text-xs font-bold text-slate-400">#{order.orderNo}</span>
                      {order.guestMobile && (
                        <a
                          href={`tel:${order.guestMobile}`}
                          className="p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300"
                          title={`Call ${order.guestName}`}
                        >
                          <Phone size={12} />
                        </a>
                      )}
                    </div>
                    <p className="text-xs font-bold text-white mt-1">{order.guestName}</p>
                  </div>
                  <div className="text-right">
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-black uppercase">
                      {order.status.replace(/_/g, ' ')}
                    </span>
                    <p className="text-[11px] text-slate-400 mt-1 flex items-center justify-end gap-1">
                      <Clock size={11} /> {formatTimeAgo(order.createdAt)} ago
                    </p>
                  </div>
                </div>

                <div className="space-y-1 bg-slate-950/60 p-3 rounded-xl border border-slate-800/70">
                  {order.items.map((it) => (
                    <div key={it.id} className="flex items-center justify-between text-xs">
                      <span className="text-slate-200">
                        <span className="font-black text-indigo-400">{it.quantity}×</span> {it.name}
                        {it.variantName ? ` (${it.variantName})` : ''}
                      </span>
                    </div>
                  ))}
                  {order.deliveryInstructions && (
                    <p className="text-[11px] text-amber-300 pt-1 border-t border-slate-800 mt-1">
                      Note: {order.deliveryInstructions}
                    </p>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={order.assignedRunnerId || ''}
                    disabled={actionBusy}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      onAction({
                        action: 'ASSIGN_ROOM_RUNNER',
                        orderId: order.id,
                        runnerUserId: e.target.value,
                      });
                    }}
                    className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-white"
                  >
                    <option value="">Assign Runner / Waiter...</option>
                    {waiters.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.isOnDuty ? '🟢' : '⚪'} {w.name} ({w.role} · {w.isOnDuty ? 'On Duty' : 'Off Duty'})
                      </option>
                    ))}
                  </select>

                  <div className="flex gap-2">
                    {order.status !== 'OUT_FOR_DELIVERY' &&
                      order.status !== 'DELIVERED' &&
                      order.status !== 'TRAY_CLEARED' && (
                        <button
                          disabled={actionBusy}
                          onClick={() =>
                            onAction({
                              action: 'UPDATE_ROOM_ORDER_STATUS',
                              orderId: order.id,
                              status: 'OUT_FOR_DELIVERY',
                            })
                          }
                          className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black flex items-center justify-center gap-1.5"
                        >
                          <Truck size={14} /> Dispatch
                        </button>
                      )}
                    {order.status !== 'DELIVERED' && order.status !== 'TRAY_CLEARED' && (
                      <button
                        disabled={actionBusy}
                        onClick={() =>
                          onAction({
                            action: 'UPDATE_ROOM_ORDER_STATUS',
                            orderId: order.id,
                            status: 'DELIVERED',
                          })
                        }
                        className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 size={14} /> Delivered
                      </button>
                    )}
                    {order.status === 'DELIVERED' && (
                      <button
                        disabled={actionBusy}
                        onClick={() =>
                          onAction({
                            action: 'UPDATE_ROOM_ORDER_STATUS',
                            orderId: order.id,
                            status: 'TRAY_CLEARED',
                          })
                        }
                        className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center justify-center gap-1.5"
                      >
                        <Sparkles size={14} /> Tray Cleared
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {occupiedRooms.map((rm) => (
            <button
              key={rm.checkInId}
              onClick={() => onStartRoomOrder(rm)}
              className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-indigo-500/50 text-left space-y-2 active:scale-[0.98] transition-all"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-sm font-black text-white">Room {rm.roomNumber}</span>
                <div className="flex items-center gap-1">
                  {rm.isVip && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[8px] font-black">
                      VIP
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 text-[9px] font-black">
                    {rm.mealPlan}
                  </span>
                </div>
              </div>
              <p className="text-xs font-bold text-slate-300 truncate">{rm.guestName}</p>
              <div className="flex items-center justify-between text-[10px] pt-1">
                <span className={`font-bold ${rm.housekeepingStatus === 'DIRTY' ? 'text-rose-400' : 'text-slate-400'}`}>
                  {rm.housekeepingStatus}
                </span>
                <span className="text-emerald-400 font-bold flex items-center gap-0.5">
                  Order <Plus size={12} />
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
