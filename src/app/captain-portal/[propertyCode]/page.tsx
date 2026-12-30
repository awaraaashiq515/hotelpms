'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast, Toaster } from 'sonner';
import {
  UtensilsCrossed,
  BedDouble,
  ClipboardList,
  Users,
  User,
  RefreshCw,
  LogOut,
  ChefHat,
  Loader2,
  Crown,
  Bell,
  X,
  MessageSquare,
  ArrowLeft,
} from 'lucide-react';
import {
  CaptainOverviewData,
  CaptainTab,
  CaptainTable,
  OrderTarget,
  formatTimeAgo,
} from '../types';
import TablesTab from '../components/TablesTab';
import RoomServiceTab from '../components/RoomServiceTab';
import KotsTab from '../components/KotsTab';
import TeamTab from '../components/TeamTab';
import TeamChatTab from '../components/TeamChatTab';
import ProfileTab from '../components/ProfileTab';
import TableActionModal from '../components/TableActionModal';
import KotOrderDrawer from '../components/KotOrderDrawer';

function playAlertBeep() {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {}
}

export default function CaptainPortalPage() {
  const params = useParams();
  const router = useRouter();
  const propertyCode = String(params?.propertyCode || '');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<CaptainOverviewData | null>(null);
  const [activeTab, setActiveTab] = useState<CaptainTab>('tables');
  const [tabInitialized, setTabInitialized] = useState(false);

  const [selectedFloorId, setSelectedFloorId] = useState<string>('ALL');
  const [roomOrderFilter, setRoomOrderFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');

  const [selectedTable, setSelectedTable] = useState<CaptainTable | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [orderTarget, setOrderTarget] = useState<OrderTarget | null>(null);

  const [showNotifs, setShowNotifs] = useState(false);
  const [chatRecipientId, setChatRecipientId] = useState<string | null>(null);
  const [seenNotifIds, setSeenNotifIds] = useState<Set<string>>(new Set());
  const prevOrderIdsRef = useRef<Set<string> | null>(null);
  const prevReadyKotIdsRef = useRef<Set<string> | null>(null);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const res = await fetch(
          `/api/captain-portal/overview?propertyCode=${encodeURIComponent(propertyCode)}`,
          { cache: 'no-store' }
        );
        if (res.status === 401) {
          router.replace('/staff-app');
          return;
        }
        const json = await res.json();
        if (json.success && json.data) {
          const nextData: CaptainOverviewData = json.data;
          setData(nextData);

          // Detect new orders & newly READY KOTs on background refreshes
          const currentOrderIds = new Set<string>([
            ...nextData.tables.filter((t) => t.activeOrder).map((t) => t.activeOrder!.id),
            ...nextData.roomOrders.map((r) => r.id),
          ]);
          const currentReadyKots = new Set<string>(
            nextData.kots.filter((k) => k.status === 'READY').map((k) => k.id)
          );

          if (prevOrderIdsRef.current !== null) {
            let alerted = false;
            for (const id of currentOrderIds) {
              if (!prevOrderIdsRef.current.has(id)) {
                toast.info('🔔 New Order received!', { duration: 4500 });
                alerted = true;
                break;
              }
            }
            if (!alerted && prevReadyKotIdsRef.current !== null) {
              for (const kid of currentReadyKots) {
                if (!prevReadyKotIdsRef.current.has(kid)) {
                  const kot = nextData.kots.find((k) => k.id === kid);
                  toast.success(`🍽️ KOT #${kot?.kotNo || ''} READY for ${kot?.tableNo || 'pickup'}!`, {
                    duration: 5000,
                  });
                  alerted = true;
                  break;
                }
              }
            }
            if (alerted) playAlertBeep();
          }

          prevOrderIdsRef.current = currentOrderIds;
          prevReadyKotIdsRef.current = currentReadyKots;

          if (!tabInitialized) {
            setActiveTab(
              nextData.user?.captainScope === 'ROOM_SERVICE' ? 'room-orders' : 'tables'
            );
            setTabInitialized(true);
          }
        } else {
          toast.error(json.message || 'Could not load Captain Portal');
        }
      } catch {
        toast.error('Network error while loading data');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [propertyCode, router, tabInitialized]
  );

  useEffect(() => {
    loadOverview(false);
    const interval = setInterval(() => loadOverview(true), 8000);
    return () => clearInterval(interval);
  }, [loadOverview]);

  const handleCaptainAction = async (payload: any) => {
    setActionBusy(true);
    try {
      const res = await fetch('/api/captain-portal/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || 'Updated');
        await loadOverview(true);
        return true;
      } else {
        toast.error(json.message || 'Action failed');
        return false;
      }
    } catch {
      toast.error('Network error');
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    router.replace('/staff-app');
  };

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[#050814] flex flex-col items-center justify-center text-white gap-3">
        <Loader2 className="animate-spin text-indigo-400" size={32} />
        <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
          Loading Captain Portal...
        </p>
      </div>
    );
  }

  const scope = data.user.captainScope || 'RESTAURANT';
  const activeRoomOrdersCount = data.roomOrders.filter(
    (o) => !['DELIVERED', 'TRAY_CLEARED', 'COMPLETED', 'SETTLED'].includes(o.status)
  ).length;
  const activeTablesCount = data.tables.filter((t) => t.activeOrder).length;
  const unreadNotifs = (data.notifications || []).filter((n) => !seenNotifIds.has(n.id));

  const navItems: { id: CaptainTab; label: string; icon: any; badge?: number }[] = [
    ...(scope === 'RESTAURANT' || scope === 'BOTH'
      ? [
          {
            id: 'tables' as CaptainTab,
            label: 'Tables',
            icon: UtensilsCrossed,
            badge: activeTablesCount || undefined,
          },
        ]
      : []),
    ...(scope === 'ROOM_SERVICE' || scope === 'BOTH'
      ? [
          {
            id: 'room-orders' as CaptainTab,
            label: 'Room Orders',
            icon: ClipboardList,
            badge: activeRoomOrdersCount || undefined,
          },
          {
            id: 'occupied-rooms' as CaptainTab,
            label: 'Rooms',
            icon: BedDouble,
            badge: data.occupiedRooms.length || undefined,
          },
        ]
      : []),
    {
      id: 'kots',
      label: 'KOTs',
      icon: ChefHat,
      badge: data.kots.length || undefined,
    },
    { id: 'team', label: 'Team', icon: Users },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const headerSubtitle =
    scope === 'ROOM_SERVICE'
      ? 'In-Room Dining & Room Service'
      : scope === 'BOTH'
      ? 'Restaurant Floor & Room Service'
      : 'Restaurant Floor & Dining';

  return (
    <div className="min-h-screen bg-[#050814] text-slate-100 pb-24 sm:pb-8">
      <Toaster position="top-center" richColors />

      {/* Top Sticky Mobile Header */}
      <header
        className="sticky top-0 z-30 bg-[#080d1e]/95 backdrop-blur-md border-b border-slate-800/80 px-4 pb-3"
        style={{ paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}
      >
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeTab !== (scope === 'ROOM_SERVICE' ? 'room-orders' : 'tables') && (
              <button
                onClick={() => setActiveTab(scope === 'ROOM_SERVICE' ? 'room-orders' : 'tables')}
                aria-label="Back"
                className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/35 text-indigo-300 flex items-center justify-center shrink-0 active:scale-95 transition-all"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shrink-0 shadow-lg shadow-indigo-500/20">
              <Crown size={18} className="text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-black text-white truncate">
                  {data.property.name || 'Captain Portal'}
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-[9px] font-black uppercase text-indigo-300 shrink-0">
                  {data.user.designation || 'Captain'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {data.user.fullName} · {headerSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Live Notifications Bell */}
            <button
              onClick={() => {
                setShowNotifs(true);
                setSeenNotifIds(new Set((data.notifications || []).map((n) => n.id)));
              }}
              className="relative p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white active:scale-95 transition-all"
              aria-label="Notifications"
            >
              <Bell size={16} />
              {unreadNotifs.length > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 min-w-[18px] h-[18px] rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center animate-pulse">
                  {unreadNotifs.length}
                </span>
              )}
            </button>

            <button
              onClick={() => loadOverview(true)}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white active:scale-95 transition-all"
              aria-label="Refresh"
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin text-indigo-400' : ''} />
            </button>

            <button
              onClick={handleLogout}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-bold text-slate-300 hover:text-white"
            >
              <LogOut size={14} /> Logout
            </button>
          </div>
        </div>

        {/* Desktop / Tablet Top Nav */}
        <div className="hidden sm:flex max-w-5xl mx-auto gap-2 mt-3 pt-2 border-t border-slate-800/60">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                    : 'bg-slate-900/70 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <Icon size={15} />
                <span>{item.label}</span>
                {item.badge ? (
                  <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-black">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-3.5 sm:px-4 py-4 space-y-4">
        {activeTab === 'tables' && (scope === 'RESTAURANT' || scope === 'BOTH') && (
          <TablesTab
            floors={data.floors}
            tables={data.tables}
            waiters={data.waiters}
            selectedFloorId={selectedFloorId}
            onSelectFloor={setSelectedFloorId}
            onSelectTable={setSelectedTable}
          />
        )}

        {(activeTab === 'room-orders' || activeTab === 'occupied-rooms') &&
          (scope === 'ROOM_SERVICE' || scope === 'BOTH') && (
            <RoomServiceTab
              roomOrders={data.roomOrders}
              occupiedRooms={data.occupiedRooms}
              waiters={data.waiters}
              roomViewMode={activeTab === 'occupied-rooms' ? 'rooms' : 'orders'}
              roomOrderFilter={roomOrderFilter}
              actionBusy={actionBusy}
              onChangeViewMode={(m) =>
                setActiveTab(m === 'rooms' ? 'occupied-rooms' : 'room-orders')
              }
              onChangeOrderFilter={setRoomOrderFilter}
              onAction={handleCaptainAction}
              onStartRoomOrder={(rm) =>
                setOrderTarget({
                  mode: 'ROOM_SERVICE',
                  room: rm,
                  title: `Room ${rm.roomNumber} — Order`,
                  subtitle: `${rm.guestName} · ${rm.mealPlan}`,
                })
              }
            />
          )}

        {activeTab === 'kots' && <KotsTab kots={data.kots} />}

        {activeTab === 'team' && (
          <TeamTab
            waiters={data.waiters}
            user={data.user}
            property={data.property}
            onOpenChat={(staffId) => {
              setChatRecipientId(staffId);
              setActiveTab('chat');
            }}
          />
        )}

        {activeTab === 'chat' && (
          <TeamChatTab
            user={data.user}
            property={data.property}
            waiters={data.waiters}
            initialRecipientId={chatRecipientId}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileTab user={data.user} property={data.property} onLogout={handleLogout} />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#080d1e]/95 backdrop-blur-lg border-t border-slate-800/90 px-2 py-1.5"
        style={{ paddingBottom: 'max(6px, env(safe-area-inset-bottom))' }}
      >
        <div className="flex items-center justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl min-w-[54px] transition-all ${
                  active ? 'text-indigo-400' : 'text-slate-500'
                }`}
              >
                <Icon size={19} />
                <span className="text-[10px] font-bold whitespace-nowrap">{item.label}</span>
                {item.badge ? (
                  <span className="absolute top-0.5 right-1.5 px-1.5 rounded-full bg-indigo-500 text-white text-[9px] font-black leading-tight">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Notifications Drawer */}
      {showNotifs && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#0a1024] border-t sm:border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-3 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Bell size={16} className="text-indigo-400" /> Live Order &amp; Kitchen Alerts
              </h3>
              <button
                onClick={() => setShowNotifs(false)}
                className="p-1.5 rounded-full bg-slate-900 text-slate-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {(data.notifications || []).length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">No alerts today yet.</p>
              ) : (
                data.notifications.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{n.title}</span>
                      <span className="text-[10px] text-slate-500 shrink-0">
                        {formatTimeAgo(n.createdAt)} ago
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Table Action Modal */}
      {selectedTable && !orderTarget && (
        <TableActionModal
          table={selectedTable}
          allTables={data.tables}
          waiters={data.waiters}
          actionBusy={actionBusy}
          onClose={() => setSelectedTable(null)}
          onAction={handleCaptainAction}
          onOpenOrderDrawer={(target) => setOrderTarget(target)}
        />
      )}

      {/* Mobile KOT Order Drawer */}
      {orderTarget && (
        <KotOrderDrawer
          target={orderTarget}
          propertyId={data.property.id}
          categories={data.categories}
          showRoomBillAmount={data.showRoomBillAmount}
          onClose={() => setOrderTarget(null)}
          onOrderSuccess={async () => {
            setSelectedTable(null);
            await loadOverview(true);
          }}
        />
      )}
    </div>
  );
}
