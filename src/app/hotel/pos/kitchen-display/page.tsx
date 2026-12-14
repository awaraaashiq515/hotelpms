'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Utensils, Clock, RefreshCw, Wifi, Bell, ChefHat,
  Layers, CheckCircle, Play, Send, AlertTriangle,
  User, ArrowRight, Flame, EyeOff, Volume2, VolumeX, ChevronLeft
} from 'lucide-react';
import { kotsApi, KotTicket } from '@/lib/api/kots';
import { useToast } from '@/components/ui/Toast';
import Link from 'next/link';
import { useParams } from 'next/navigation';

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const POLL_INTERVAL = 10; // seconds

const COLUMNS: {
  status: KotTicket['status'];
  label: string;
  next: KotTicket['status'] | null;
  nextLabel: string;
  icon: React.ElementType;
  headerCls: string;
  borderCls: string;
  badgeCls: string;
  btnCls: string;
  bgCls: string;
  dotColor: string;
}[] = [
  {
    status: 'NEW',
    label: 'New Orders',
    next: 'PREPARING',
    nextLabel: 'Accept & Start',
    icon: Flame,
    headerCls: 'bg-pos-primary-dark',
    borderCls: 'border-pos-primary/40',
    badgeCls: 'bg-pos-primary',
    btnCls: 'bg-pos-primary hover:bg-pos-primary-dark shadow-pos-primary/40',
    bgCls: 'bg-pos-primary/5',
    dotColor: 'bg-pos-primary',
  },
  {
    status: 'PREPARING',
    label: 'In Kitchen',
    next: 'READY',
    nextLabel: 'Mark Ready',
    icon: ChefHat,
    headerCls: 'bg-orange-700',
    borderCls: 'border-orange-500/40',
    badgeCls: 'bg-orange-600',
    btnCls: 'bg-orange-600 hover:bg-orange-500 shadow-orange-800/40',
    bgCls: 'bg-orange-950/40',
    dotColor: 'bg-orange-400',
  },
  {
    status: 'READY',
    label: 'Ready to Serve',
    next: 'SERVED',
    nextLabel: 'Mark Served',
    icon: Bell,
    headerCls: 'bg-emerald-700',
    borderCls: 'border-emerald-500/40',
    badgeCls: 'bg-emerald-600',
    btnCls: 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-800/40',
    bgCls: 'bg-emerald-950/40',
    dotColor: 'bg-emerald-400',
  },
  {
    status: 'SERVED',
    label: 'Served',
    next: null,
    nextLabel: '',
    icon: CheckCircle,
    headerCls: 'bg-slate-700',
    borderCls: 'border-slate-600/30',
    badgeCls: 'bg-slate-600',
    btnCls: '',
    bgCls: 'bg-slate-900/30',
    dotColor: 'bg-slate-500',
  },
];

const ITEM_STATUS_DOT: Record<string, string> = {
  NEW: 'bg-pos-primary',
  PREPARING: 'bg-orange-400',
  READY: 'bg-emerald-400',
  SERVED: 'bg-slate-500',
  CANCELLED: 'bg-red-500',
};

// ─── UTILS ────────────────────────────────────────────────────────────────────
function getAgeSeconds(createdAt: string) {
  if (!createdAt) return 0;
  const createdTime = new Date(createdAt).getTime();
  if (isNaN(createdTime)) return 0;
  // Ensure we don't return negative seconds due to clock skew
  return Math.max(0, Math.floor((Date.now() - createdTime) / 1000));
}

function getWaitMinutes(createdAt: string) {
  return Math.floor(getAgeSeconds(createdAt) / 60);
}

function getUrgency(minutes: number): 'low' | 'medium' | 'high' {
  if (minutes >= 20) return 'high';
  if (minutes >= 10) return 'medium';
  return 'low';
}

const URGENCY_STYLES = {
  low: 'text-emerald-400 bg-emerald-900/40 border-emerald-700/30',
  medium: 'text-orange-400 bg-orange-900/40 border-orange-700/30',
  high: 'text-red-400 bg-red-900/40 border-red-700/30 animate-pulse',
};

// ─── HIGH VISIBILITY ORDER LOCATION RESOLVER (Room Service / Dine-in / Takeaway) ─
function getLocationBadgeInfo(kot: KotTicket) {
  const rawTable = String(kot.tableNo || kot.order?.tableNo || '').trim();
  const rawRoomNum = String(
    (kot as any).room?.roomNumber ||
    (kot as any).order?.room?.roomNumber ||
    ''
  ).trim();
  const rawRoomId = String(kot.roomId || (kot as any).order?.roomId || '').trim();
  const orderType = String(kot.order?.orderType || '').toUpperCase();

  const isRoomService =
    orderType === 'ROOM_SERVICE' ||
    Boolean(rawRoomNum) ||
    Boolean(rawRoomId) ||
    rawTable.toUpperCase().startsWith('ROOM');

  if (isRoomService) {
    let roomNum = rawRoomNum;
    if (!roomNum && rawTable) {
      roomNum = rawTable.replace(/table/i, '').replace(/room/i, '').trim();
    }
    if (roomNum && /^c[a-z0-9]{20,}$/i.test(roomNum)) {
      roomNum = '';
    }
    return {
      type: 'ROOM' as const,
      title: roomNum ? `ROOM ${roomNum}` : 'ROOM SERVICE',
      badgeLabel: 'Room Service',
      icon: '🛏️',
      colorClass: 'bg-indigo-600/35 text-indigo-100 border-indigo-400/60 shadow-lg shadow-indigo-950/60 font-black',
      pillClass: 'bg-indigo-900/70 text-indigo-200 border-indigo-500/50',
      bgGlow: 'from-indigo-950/50 via-slate-900/20 to-transparent',
    };
  }

  const isTakeaway =
    orderType === 'TAKEAWAY' ||
    orderType === 'PICKUP' ||
    rawTable.toUpperCase().includes('TAKEAWAY') ||
    rawTable.toUpperCase().includes('PICKUP') ||
    (!rawTable && !(kot as any).table?.name && !rawRoomNum && !rawRoomId && orderType !== 'DELIVERY');
  if (isTakeaway) {
    return {
      type: 'TAKEAWAY' as const,
      title: 'TAKEAWAY',
      badgeLabel: 'Parcel / Pick-up',
      icon: '🛍️',
      colorClass: 'bg-amber-600/35 text-amber-100 border-amber-400/60 shadow-lg shadow-amber-950/60 font-black',
      pillClass: 'bg-amber-900/70 text-amber-200 border-amber-500/50',
      bgGlow: 'from-amber-950/50 via-slate-900/20 to-transparent',
    };
  }

  const isDelivery = orderType === 'DELIVERY' || rawTable.toUpperCase().includes('DELIVERY');
  if (isDelivery) {
    return {
      type: 'DELIVERY' as const,
      title: 'DELIVERY',
      badgeLabel: 'Home Delivery',
      icon: '🛵',
      colorClass: 'bg-sky-600/35 text-sky-100 border-sky-400/60 shadow-lg shadow-sky-950/60 font-black',
      pillClass: 'bg-sky-900/70 text-sky-200 border-sky-500/50',
      bgGlow: 'from-sky-950/50 via-slate-900/20 to-transparent',
    };
  }

  // Restaurant Dine-In Table
  let tableNum = rawTable;
  if (tableNum.toLowerCase().startsWith('table')) {
    tableNum = tableNum.replace(/table/i, '').trim();
  }
  return {
    type: 'DINE_IN' as const,
    title: tableNum ? `TABLE ${tableNum}` : 'DINE-IN',
    badgeLabel: 'Restaurant Dine-In',
    icon: '🍽️',
    colorClass: 'bg-emerald-600/35 text-emerald-100 border-emerald-400/60 shadow-lg shadow-emerald-950/60 font-black',
    pillClass: 'bg-emerald-900/70 text-emerald-200 border-emerald-500/50',
    bgGlow: 'from-emerald-950/50 via-slate-900/20 to-transparent',
  };
}

const AUTO_ACCEPT_OPTIONS = [
  { label: 'Manual', value: 0 },
  { label: '5s', value: 5 },
  { label: '30s', value: 30 },
  { label: '1m', value: 60 },
  { label: '2m', value: 120 },
  { label: '5m', value: 300 },
];

const AUTO_READY_OPTIONS = [
  { label: 'Manual', value: 0 },
  { label: '5m', value: 300 },
  { label: '10m', value: 600 },
  { label: '15m', value: 900 },
  { label: '20m', value: 1200 },
  { label: '30m', value: 1800 },
];

const READY_PICKUP_OPTIONS = [
  { label: 'No Limit', value: 0 },
  { label: '1m', value: 1 },
  { label: '2m', value: 2 },
  { label: '3m', value: 3 },
  { label: '5m', value: 5 },
  { label: '10m', value: 10 },
];

// ─── SERVED HIDE OPTIONS ──────────────────────────────────────────────────────
// value = minutes after which served order is hidden; 0 = keep all day; -1 = today only (no timer)
const SERVED_HIDE_OPTIONS = [
  { label: 'All Day', value: 0 },       // show served all day, next day hide
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '1 hour', value: 60 },
  { label: '2 hours', value: 120 },
  { label: '4 hours', value: 240 },
];

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
export default function KitchenDisplayPage() {
  const params = useParams();
  const propertyCode = params?.propertyCode as string | undefined;
  const p = propertyCode ? `/${propertyCode}` : '';

  const { showToast } = useToast();
  const [kots, setKots] = useState<KotTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [countdown, setCountdown] = useState(POLL_INTERVAL);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [mounted, setMounted] = useState(false);

  // Voice Settings
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const prevKotsRef = useRef<KotTicket[]>([]);
  const initialLoadRef = useRef(true);

  // Auto-Accept Settings
  const [autoAcceptTime, setAutoAcceptTime] = useState<number>(0); // 0 = Manual
  // Auto-Ready Settings
  const [autoReadyTime, setAutoReadyTime] = useState<number>(0); // 0 = Manual
  // Served-Hide Settings (minutes; 0 = show all day, hide next day only)
  const [servedHideMinutes, setServedHideMinutes] = useState<number>(0);

  // Ready to Pickup Time Limit Settings (minutes)
  const [readyPickupLimit, setReadyPickupLimit] = useState<number>(0);

  // Refs for current settings to avoid localStorage in interval
  const settingsRef = useRef({
    autoAccept: 0,
    autoReady: 0,
    servedHide: 0,
    readyPickupLimit: 0
  });

  const countdownRef = useRef<NodeJS.Timeout | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>('');
  const [language, setLanguage] = useState<'en' | 'pa'>('en');

  // Use refs to keep track of current state for the interval without stale closures
  const kotsRef = useRef<KotTicket[]>([]);
  const updatingIdsRef = useRef<Set<string>>(new Set());

  // Update refs whenever state changes
  useEffect(() => {
    kotsRef.current = kots;
  }, [kots]);

  useEffect(() => {
    updatingIdsRef.current = updatingIds;
  }, [updatingIds]);

  // Load settings from localStorage
  useEffect(() => {
    const savedAccept = localStorage.getItem('kds_auto_accept_time');
    const acceptVal = savedAccept ? parseInt(savedAccept, 10) : 0;
    setAutoAcceptTime(acceptVal);
    
    const savedReady = localStorage.getItem('kds_auto_ready_time');
    const readyVal = savedReady ? parseInt(savedReady, 10) : 0;
    setAutoReadyTime(readyVal);
    
    const savedHide = localStorage.getItem('kds_served_hide_minutes');
    const hideVal = savedHide ? parseInt(savedHide, 10) : 0;
    setServedHideMinutes(hideVal);
    
    const savedPickupLimit = localStorage.getItem('kds_ready_pickup_time');
    const pickupVal = savedPickupLimit ? parseInt(savedPickupLimit, 10) : 5; // Default 5 mins
    setReadyPickupLimit(pickupVal);

    settingsRef.current = {
      autoAccept: acceptVal,
      autoReady: readyVal,
      servedHide: hideVal,
      readyPickupLimit: pickupVal
    };

    const savedVoice = localStorage.getItem('kds_voice_enabled');
    if (savedVoice === 'true') setVoiceEnabled(true);
    const savedVoiceName = localStorage.getItem('kds_selected_voice');
    if (savedVoiceName) setSelectedVoiceName(savedVoiceName);
    const savedLang = localStorage.getItem('kds_language');
    if (savedLang === 'pa' || savedLang === 'en') setLanguage(savedLang);
  }, []);

  // Load system voices
  useEffect(() => {
    const loadVoices = () => {
      const availableVoices = window.speechSynthesis.getVoices();
      setVoices(availableVoices);
      
      // Default to first English voice if none selected
      if (!selectedVoiceName && availableVoices.length > 0) {
        const defaultVoice = availableVoices.find(v => v.lang.startsWith('en')) || availableVoices[0];
        setSelectedVoiceName(defaultVoice.name);
      }
    };

    loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, [selectedVoiceName]);

  const handleAutoAcceptChange = (val: number) => {
    setAutoAcceptTime(val);
    settingsRef.current.autoAccept = val;
    localStorage.setItem('kds_auto_accept_time', val.toString());
    showToast(`Auto-Accept: ${val === 0 ? 'Disabled' : `${val}s`}`, 'success');
  };

  const handleAutoReadyChange = (val: number) => {
    setAutoReadyTime(val);
    settingsRef.current.autoReady = val;
    localStorage.setItem('kds_auto_ready_time', val.toString());
    const label = AUTO_READY_OPTIONS.find(o => o.value === val)?.label || 'Manual';
    showToast(`Auto-Ready: ${label}`, 'success');
  };

  const handleServedHideChange = (val: number) => {
    setServedHideMinutes(val);
    settingsRef.current.servedHide = val;
    localStorage.setItem('kds_served_hide_minutes', val.toString());
    const label = SERVED_HIDE_OPTIONS.find(o => o.value === val)?.label || 'All Day';
    showToast(`Served Hide: ${label}`, 'success');
  };

  const handleReadyPickupChange = (val: number) => {
    setReadyPickupLimit(val);
    settingsRef.current.readyPickupLimit = val;
    localStorage.setItem('kds_ready_pickup_time', val.toString());
  };

  const playVoice = useCallback((text: string) => {
    if (!voiceEnabled) return;
    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.9;
      
      // Set language for the utterance
      if (language === 'pa') {
        utterance.lang = 'hi-IN'; // Most engines use Hindi voice for Punjabi text if pa-IN is missing
      } else {
        utterance.lang = 'en-US';
      }
      
      const voice = voices.find(v => v.name === selectedVoiceName);
      if (voice) {
        utterance.voice = voice;
        // If we found a voice, use its specific language
        utterance.lang = voice.lang;
      }
      
      // Fix for Chrome garbage collection bug that stops speech early
      const w = window as any;
      w._utterances = w._utterances || [];
      w._utterances.push(utterance);
      utterance.onend = () => {
        const index = w._utterances.indexOf(utterance);
        if (index > -1) w._utterances.splice(index, 1);
      };

      window.speechSynthesis.speak(utterance);
    }
  }, [voiceEnabled, voices, selectedVoiceName, language]);

  const handleVoiceChange = (name: string) => {
    setSelectedVoiceName(name);
    localStorage.setItem('kds_selected_voice', name);
    
    // Play test sound
    if ('speechSynthesis' in window) {
      const voice = voices.find(v => v.name === name);
      const testText = language === 'pa' ? "ਆਵਾਜ਼ ਸੈੱਟ ਹੋ ਗਈ ਹੈ" : "Voice Selected";
      const utterance = new SpeechSynthesisUtterance(testText);
      if (voice) utterance.voice = voice;
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  };

  const toggleLanguage = () => {
    const newLang = language === 'en' ? 'pa' : 'en';
    setLanguage(newLang);
    localStorage.setItem('kds_language', newLang);
    
    // Auto-select a suitable voice if switching to Punjabi
    if (newLang === 'pa') {
      const paVoice = voices.find(v => v.lang.includes('pa') || v.lang.includes('hi'));
      if (paVoice) {
        setSelectedVoiceName(paVoice.name);
        localStorage.setItem('kds_selected_voice', paVoice.name);
      }
    }
    
    showToast(`Language set to ${newLang === 'pa' ? 'Punjabi' : 'English'}`, 'success');
  };

  const toggleVoice = () => {
    const newVal = !voiceEnabled;
    setVoiceEnabled(newVal);
    localStorage.setItem('kds_voice_enabled', String(newVal));
    if (newVal) {
      showToast('Voice notifications enabled', 'success');
      if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance("Voice enabled");
        utterance.rate = 0.9;
        window.speechSynthesis.speak(utterance);
      }
    } else {
      showToast('Voice notifications disabled', 'success');
    }
  };

  // Effect for voice notifications
  useEffect(() => {
    if (initialLoadRef.current) {
      if (!loading) {
        prevKotsRef.current = kots;
        initialLoadRef.current = false;
      }
      return;
    }

    const prevMap = new Map(prevKotsRef.current.map(k => [k.id, k.status]));
    const newOrdersList: any[] = [];
    const statusChanges: { kotNo: string, status: string, itemsString: string }[] = [];

    kots.forEach(kot => {
      const prevStatus = prevMap.get(kot.id);
      
      const activeItems = kot.items ? kot.items.filter((i: any) => i.status !== 'CANCELLED') : [];
      let itemsString = activeItems.map((i: any) => {
        const name = i.product?.name || i.itemName || 'Unknown Item';
        const qty = i.quantity || 1;
        return `${qty} ${name}`;
      }).join(', and ');

      if (!itemsString) {
        itemsString = "some items";
      }

      if (!prevStatus) {
        if (kot.status === 'NEW') {
          newOrdersList.push({ ...kot, itemsString });
        }
      } else if (prevStatus !== kot.status) {
        statusChanges.push({ kotNo: kot.kotNo, status: kot.status, itemsString });
      }
    });

    if (newOrdersList.length > 0) {
      if (newOrdersList.length === 1) {
        let textToSay = "";
        if (language === 'pa') {
          textToSay = `ਧਿਆਨ ਦਿਓ! ਨਵਾਂ ਆਰਡਰ ਆਇਆ ਹੈ: ${newOrdersList[0].itemsString}`;
        } else {
          textToSay = `Attention! New order received for ${newOrdersList[0].itemsString}`;
        }
        console.log('Voice Announcing:', textToSay);
        playVoice(textToSay);
      } else {
        let textToSay = "";
        if (language === 'pa') {
          textToSay = `ਧਿਆਨ ਦਿਓ! ${newOrdersList.length} ਨਵੇਂ ਆਰਡਰ ਆਏ ਹਨ।`;
        } else {
          textToSay = `Attention! ${newOrdersList.length} new orders received`;
        }
        console.log('Voice Announcing:', textToSay);
        playVoice(textToSay);
        newOrdersList.forEach(kot => {
          const itemText = language === 'pa' ? `ਆਰਡਰ ਵਿੱਚ ${kot.itemsString} ਹਨ` : `Order has ${kot.itemsString}`;
          playVoice(itemText);
        });
      }
    }

    statusChanges.forEach(change => {
      let statusText = "";
      if (language === 'pa') {
        statusText = change.status === 'PREPARING' ? 'ਕਿਚਨ ਵਿੱਚ' 
                   : change.status === 'READY' ? 'ਤਿਆਰ ਹੈ' 
                   : change.status === 'SERVED' ? 'ਸਰਵ ਹੋ ਗਿਆ' 
                   : change.status;
      } else {
        statusText = change.status === 'PREPARING' ? 'In Kitchen' 
                   : change.status === 'READY' ? 'Ready to Serve' 
                   : change.status === 'SERVED' ? 'Served' 
                   : change.status;
      }
      
      const updateText = language === 'pa' ? `Update: ${change.itemsString} ${statusText}` : `Update: ${statusText} for ${change.itemsString}`;
      console.log('Voice Announcing:', updateText);
      playVoice(updateText);
    });

    prevKotsRef.current = kots;
  }, [kots, loading, playVoice, language]);

  // ─── Filter helper for SERVED orders ──────────────────────────────────────
  // - Always hide SERVED orders from previous days (today only on KDS)
  // - If servedHideMinutes > 0, also hide after that many minutes post-serving
  const filterServedOrders = useCallback((data: KotTicket[]): KotTicket[] => {
    const hideMinutes = settingsRef.current.servedHide;
    const now = Date.now();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayStartTime = todayStart.getTime();

    return data.filter((k) => {
      if (!['NEW', 'PREPARING', 'READY', 'SERVED'].includes(k.status)) return false;
      if (k.status !== 'SERVED') return true;

      // Must be from today
      const servedAtDate = new Date(k.updatedAt || k.createdAt);
      const servedAtTime = servedAtDate.getTime();
      if (servedAtTime < todayStartTime) return false;

      // If a hide timer is set, check elapsed time since updatedAt
      if (hideMinutes > 0) {
        const minutesElapsed = (now - servedAtTime) / 60000;
        if (minutesElapsed >= hideMinutes) return false;
      }

      return true;
    });
  }, []);

  const fetchKots = useCallback(async (silent = true) => {
    if (!silent) setRefreshing(true);
    try {
      const data = await kotsApi.list({ excludeMenuType: 'BAR', includeServed: true });
      
      // Filter out BAR items from kitchen display
      const processedTickets = (data || []).map(kot => ({
        ...kot,
        items: (kot.items || []).filter(item => item.product?.menuType !== 'BAR')
      }));

      // Only show KOTs that have at least one kitchen item left
      const kitchenTickets = processedTickets.filter(kot => kot.items.length > 0);

      const active = filterServedOrders(kitchenTickets);
      setKots(active);
      setLastRefresh(new Date());
    } catch {
      // silent fail on auto-poll
    } finally {
      if (!silent) {
        setRefreshing(false);
      }
      setLoading(false);
    }
  }, [filterServedOrders]);

  const handleStatusUpdate = useCallback(async (kotId: string, nextStatus: KotTicket['status']) => {
    // Prevent double updates using the ref (which is always fresh)
    if (updatingIdsRef.current.has(kotId)) return;

    setUpdatingIds((prev) => {
      const next = new Set(prev);
      next.add(kotId);
      return next;
    });

    try {
      await kotsApi.updateStatus(kotId, nextStatus);
      showToast(`Updated → ${nextStatus}`, 'success');
      // After update, refresh immediately
      fetchKots(true);
    } catch (err) {
      console.error('[KDS] Update failed:', err);
      showToast('Update failed', 'error');
    } finally {
      setUpdatingIds((prev) => {
        const s = new Set(prev);
        s.delete(kotId);
        return s;
      });
    }
  }, [fetchKots, showToast]);

  const startCountdown = useCallback(() => {
    if (countdownRef.current) clearInterval(countdownRef.current);
    setCountdown(POLL_INTERVAL);

    countdownRef.current = setInterval(() => {
      const now = Date.now();
      
      // 1. Update countdown
      setCountdown((prev) => {
        if (prev <= 1) {
          fetchKots(true);
          return POLL_INTERVAL;
        }
        return prev - 1;
      });

      // 2. Heavy checks (Auto Accept/Ready) - Every 3 seconds
      if (now % 3000 < 1000) {
        const { autoAccept, autoReady } = settingsRef.current;
        const currentKots = kotsRef.current;

        // Process only ONE KOT candidate per tick to prevent SQLite transaction collisions
        for (const kot of currentKots) {
          // Auto Accept: NEW -> PREPARING
          if (autoAccept > 0 && kot.status === 'NEW') {
            const age = getAgeSeconds(kot.createdAt);
            if (age >= autoAccept) {
              handleStatusUpdate(kot.id, 'PREPARING');
              break; // Only one per tick
            }
          }
          // Auto Ready: PREPARING -> READY
          if (autoReady > 0 && kot.status === 'PREPARING') {
            const timeSinceUpdate = getAgeSeconds(kot.updatedAt || kot.createdAt);
            if (timeSinceUpdate >= autoReady) {
              handleStatusUpdate(kot.id, 'READY');
              break; // Only one per tick
            }
          }
        }
      }

      // 3. Re-apply served hide filter every 5 seconds
      if (now % 5000 < 1000) {
        const currentKots = kotsRef.current;
        const filtered = filterServedOrders(currentKots);
        if (filtered.length !== currentKots.length) {
          setKots(filtered);
        }
      }
    }, 1000);
  }, [fetchKots, filterServedOrders, handleStatusUpdate]);

  useEffect(() => {
    setMounted(true);
    fetchKots(false);
    startCountdown();

    // Listen for storage events (e.g. from Front Desk Accept or order placed)
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'kds_order_updated' || e.key === 'hotel_room_service_order_placed') {
        fetchKots(true);
      }
    };
    window.addEventListener('storage', handleStorage);

    // Instant cross-tab BroadcastChannel for 0ms Kitchen Display sync
    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      bc = new BroadcastChannel('kds_orders_sync');
      bc.onmessage = () => {
        fetchKots(true);
      };
    }

    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
      window.removeEventListener('storage', handleStorage);
      if (bc) bc.close();
    };
  }, [fetchKots, startCountdown]);

  const handleManualRefresh = () => {
    fetchKots(false);
    startCountdown();
  };

  const handleItemStatus = async (kotId: string, itemId: string, nextStatus: string) => {
    try {
      await kotsApi.updateItemStatus(kotId, itemId, nextStatus);
      fetchKots(true);
    } catch {
      showToast('Item update failed', 'error');
    }
  };

  const totalActive = kots.filter((k) => k.status !== 'SERVED').length;

  // ─── Column sort ───────────────────────────────────────────────────────────
  // NEW column: newest first (so new order appears at top)
  // All other columns: oldest first (kitchen works top-to-bottom)
  function getSortedColKots(status: KotTicket['status'], allKots: KotTicket[]) {
    const filtered = allKots.filter((k) => k.status === status);
    if (status === 'NEW') {
      return [...filtered].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return [...filtered].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }

  if (!mounted) {
    return (
      <div className="h-screen w-screen bg-[#080d1a] flex flex-col items-center justify-center">
        <RefreshCw size={40} className="animate-spin text-pos-primary mb-4" />
        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-600">
          Initializing System...
        </p>
      </div>
    );
  }

  return (
    <div className="h-full bg-[#080d1a] text-white flex flex-col overflow-hidden">

      {/* ── TOP BAR ───────────────────────────────────────────────── */}
      <div className="shrink-0 flex items-center justify-between px-6 py-3 border-b border-slate-800 bg-[#0c1221]">
        <div className="flex items-center gap-4">
          <Link
            href="/hotel"
            className="p-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl border border-slate-700 text-slate-400 hover:text-white transition-all shadow-sm"
          >
            <ChevronLeft size={20} />
          </Link>
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-pos-primary to-pos-primary-dark flex items-center justify-center shadow-lg">
            <Utensils size={19} className="text-white" />
          </div>
          <div>
            <h1 className="text-lg font-black uppercase tracking-[0.15em] leading-none">
              Kitchen Display
            </h1>
            <p className="text-[9px] font-bold text-slate-500 uppercase tracking-[0.3em] mt-0.5">
              {totalActive} active · {kots.filter((k) => k.status === 'SERVED').length} served today
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap justify-end">

          {/* Auto Accept Settings */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-pos-primary/10 rounded-xl border border-pos-primary/20">
            <div className="flex flex-col">
              <span className="text-[8px] font-black uppercase tracking-widest text-pos-primary">Auto Accept</span>
              <select
                value={autoAcceptTime}
                onChange={(e) => handleAutoAcceptChange(parseInt(e.target.value, 10))}
                className="bg-transparent text-[10px] font-black text-white outline-none cursor-pointer focus:text-pos-primary"
              >
                {AUTO_ACCEPT_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value} className="bg-slate-900">{opt.label}</option>
                ))}
              </select>
            </div>
            {autoAcceptTime > 0 && (
              <div className="w-1.5 h-1.5 rounded-full bg-pos-primary animate-pulse mt-3" />
            )}
          </div>

          {/* Auto Ready Settings */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-orange-500/10 rounded-xl border border-orange-500/20">
            <div className="flex flex-col">
              <span className="text-[8px] font-black uppercase tracking-widest text-orange-500">Auto Ready</span>
              <select
                value={autoReadyTime}
                onChange={(e) => handleAutoReadyChange(parseInt(e.target.value, 10))}
                className="bg-transparent text-[10px] font-black text-white outline-none cursor-pointer focus:text-orange-500"
              >
                {AUTO_READY_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value} className="bg-slate-900">{opt.label}</option>
                ))}
              </select>
            </div>
            {autoReadyTime > 0 && (
              <div className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse mt-3" />
            )}
          </div>

          {/* Served Hide Settings */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-700/30 rounded-xl border border-slate-600/30">
            <EyeOff size={11} className="text-slate-400 shrink-0" />
            <div className="flex flex-col">
              <span className="text-[8px] font-black uppercase tracking-widest text-slate-400">Served Hide</span>
              <select
                value={servedHideMinutes}
                onChange={(e) => handleServedHideChange(parseInt(e.target.value, 10))}
                className="bg-transparent text-[10px] font-black text-white outline-none cursor-pointer focus:text-slate-300"
              >
                {SERVED_HIDE_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value} className="bg-slate-900">{opt.label}</option>
                ))}
              </select>
            </div>
            {servedHideMinutes > 0 && (
              <div className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse mt-3" />
            )}
          </div>

          {/* Ready Pickup Settings */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-blue-900/20 rounded-xl border border-blue-500/20">
            <Clock size={11} className="text-blue-400 shrink-0" />
            <div className="flex flex-col">
              <span className="text-[8px] font-black uppercase tracking-widest text-blue-400">Pickup Limit</span>
              <select
                value={readyPickupLimit}
                onChange={(e) => handleReadyPickupChange(parseInt(e.target.value, 10))}
                className="bg-transparent text-[10px] font-black text-white outline-none cursor-pointer focus:text-blue-300"
              >
                {READY_PICKUP_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value} className="bg-slate-900">{opt.label}</option>
                ))}
              </select>
            </div>
            {readyPickupLimit > 0 && (
              <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse mt-3" />
            )}
          </div>

          {/* Last refresh */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-2 bg-slate-800/60 rounded-lg border border-slate-700 text-[9px] font-bold text-slate-500 uppercase tracking-widest">
            <Clock size={10} />
            {mounted && lastRefresh.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>

          {/* Live dot */}
          <div className="flex items-center gap-1.5 px-3 py-2 bg-slate-800/60 rounded-lg border border-slate-700">
            <Wifi size={11} className="text-emerald-400" />
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Live</span>
          </div>

          {/* Countdown ring */}

          <div className="flex items-center gap-2 px-3 py-2 bg-slate-800/60 rounded-lg border border-slate-700">
            <div className="relative w-5 h-5">
              <svg viewBox="0 0 24 24" className="w-5 h-5 -rotate-90">
                <circle cx="12" cy="12" r="10" fill="none" stroke="#1e293b" strokeWidth="3" />
                <circle
                  cx="12" cy="12" r="10"
                  fill="none" stroke="#e8a0a0" strokeWidth="3"
                  strokeDasharray={62.83}
                  strokeDashoffset={62.83 * (1 - countdown / POLL_INTERVAL)}
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <span className="text-[11px] font-black text-slate-400 tabular-nums w-5">{countdown}s</span>
          </div>

          {/* Voice Settings */}
          <div className="flex items-center gap-2 px-3 py-1.5 bg-indigo-500/10 rounded-xl border border-indigo-500/20">
            <Volume2 size={11} className="text-indigo-400 shrink-0" />
            <div className="flex flex-col">
              <span className="text-[8px] font-black uppercase tracking-widest text-indigo-400">Select Voice</span>
              <select
                value={selectedVoiceName}
                onChange={(e) => handleVoiceChange(e.target.value)}
                className="bg-transparent text-[10px] font-black text-white outline-none cursor-pointer focus:text-indigo-400 w-24 truncate"
              >
                {voices.map((v, i) => (
                  <option key={i} value={v.name} className="bg-slate-900">
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Voice Toggle button */}
          <button
            onClick={toggleVoice}
            className={`p-2.5 rounded-lg border transition-all ${
              voiceEnabled 
                ? 'bg-pos-primary/10 border-pos-primary/30 text-pos-primary' 
                : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700'
            }`}
            title={voiceEnabled ? 'Disable Voice Alerts' : 'Enable Voice Alerts'}
          >
            {voiceEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          {/* Refresh button */}
          <button
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="p-2.5 bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 transition-all disabled:opacity-50"
            title="Refresh Now"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin text-pos-primary' : 'text-slate-400'} />
          </button>
        </div>
      </div>

      {/* ── COLUMNS ───────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center space-y-4">
            <RefreshCw size={40} className="animate-spin text-pos-primary mx-auto" />
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-600">
              Syncing Kitchen…
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-2 xl:grid-cols-4 gap-0 min-h-0 h-full overflow-hidden">
          {COLUMNS.map((col) => {
            const ColIcon = col.icon;
            const colKots = getSortedColKots(col.status, kots);

            return (
              <div key={col.status} className={`flex flex-col h-full min-h-0 border-r border-slate-800 last:border-r-0 touch-pan-y overscroll-contain ${col.bgCls}`}>

                {/* Column Header */}
                <div className={`shrink-0 ${col.headerCls} px-4 py-3 flex items-center justify-between`}>
                  <div className="flex items-center gap-2">
                    <ColIcon size={16} className="text-white/80" />
                    <span className="text-sm font-black uppercase tracking-wider text-white">
                      {col.label}
                    </span>
                    {col.status === 'NEW' && colKots.length > 0 && (
                      <span className="text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 bg-white/20 text-white rounded-full animate-pulse">
                        NEW↑
                      </span>
                    )}
                  </div>
                  <span className="text-2xl font-black text-white/90 tabular-nums">
                    {colKots.length}
                  </span>
                </div>

                {/* KOT Cards */}
                <div className="flex-1 overflow-y-auto p-3 space-y-3">
                  {colKots.length === 0 && (
                    <div className="flex items-center justify-center h-32">
                      <p className="text-[10px] font-black text-slate-700 uppercase tracking-widest">
                        No tickets
                      </p>
                    </div>
                  )}

                  {colKots.map((kot) => {
                    const waitMin = getWaitMinutes(kot.createdAt);
                    const urgency = getUrgency(waitMin);
                    const isUpdating = updatingIds.has(kot.id);
                    const activeItems = kot.items.filter((i) => i.status !== 'CANCELLED');
                    const readyItems = activeItems.filter((i) => i.status === 'READY' || i.status === 'SERVED');
                    const allReady = activeItems.length > 0 && readyItems.length === activeItems.length;
                    
                    // High visibility location resolver (Room Service vs Table vs Takeaway)
                    const loc = getLocationBadgeInfo(kot);

                    const prepLimit = kot.order?.preparationTime || 15;
                    const isLate = (kot.status === 'PREPARING' || kot.status === 'NEW') && waitMin >= prepLimit;
                    
                    const readyWaitMin = Math.floor((new Date().getTime() - new Date(kot.updatedAt).getTime()) / 60000);
                    const isPickupLate = kot.status === 'READY' && readyPickupLimit > 0 && readyWaitMin >= readyPickupLimit;

                    return (
                      <div
                        key={kot.id}
                        className={`relative border-2 rounded-2xl overflow-hidden transition-all ${
                          isLate 
                            ? 'bg-black border-rose-600 animate-blink-late shadow-[0_0_20px_rgba(225,29,72,0.5)]' 
                            : isPickupLate
                            ? 'bg-black border-blue-500 animate-blink-ready shadow-[0_0_20px_rgba(59,130,246,0.5)]'
                            : `bg-slate-800/80 ${col.borderCls}`
                        } ${isUpdating ? 'opacity-60' : ''}`}
                      >
                        {kot.status === 'NEW' && (
                          <div className="absolute top-2.5 right-2.5 flex h-3.5 w-3.5 items-center justify-center z-10">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-600"></span>
                          </div>
                        )}
                        {/* Card Header with Prominent BADA BADA Room / Table info */}
                        <div className={`px-4 py-3.5 border-b border-slate-700/60 flex items-start gap-2.5 bg-gradient-to-r ${loc.bgGlow}`}>
                          <div className={`w-2.5 h-2.5 rounded-full shrink-0 mt-2 ${isLate ? 'bg-rose-500 animate-pulse shadow-rose-450/50' : isPickupLate ? 'bg-blue-500 animate-pulse shadow-blue-450/50' : col.dotColor}`} />
                          <div className="flex-1 min-w-0">
                            {/* TOP ROW: KOT number + BADA BADA Room Number / Table highlight */}
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-base sm:text-lg font-black tracking-tight text-white font-mono shrink-0">
                                {kot.kotNo}
                              </span>

                              {/* 🌟 BADA BADA ROOM NUMBER / TABLE HIGHLIGHT 🌟 */}
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider border shadow-md ${loc.colorClass}`}>
                                <span className="text-base">{loc.icon}</span>
                                <span>{loc.title}</span>
                              </span>

                              {/* Source Sublabel */}
                              <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-lg border ${loc.pillClass}`}>
                                {loc.badgeLabel}
                              </span>

                              {allReady && col.status === 'PREPARING' && (
                                <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 bg-emerald-600 text-white rounded-xl shadow-md animate-pulse">
                                  All Ready!
                                </span>
                              )}
                              {isLate && (
                                <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 bg-rose-600 text-white rounded-xl animate-pulse">
                                  Late Kitchen
                                </span>
                              )}
                              {isPickupLate && (
                                <span className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 bg-blue-600 text-white rounded-xl animate-pulse">
                                  Late Pickup
                                </span>
                              )}
                            </div>

                            {/* Guest Name if available */}
                            {Boolean((kot as any).order?.guest || (kot as any).customerName) && (
                              <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-300 font-semibold">
                                <span className="text-slate-400">👤 Guest:</span>
                                <span className="text-white font-bold">
                                  {(kot as any).order?.guest?.firstName
                                    ? `${(kot as any).order.guest.firstName} ${(kot as any).order.guest.lastName || ''}`.trim()
                                    : (kot as any).customerName}
                                </span>
                              </div>
                            )}
                            
                            {/* Prep Limit Selector */}
                            {kot.status === 'PREPARING' && (
                              <div className="flex items-center gap-1.5 mt-2">
                                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Prep Limit:</span>
                                <input
                                  type="number"
                                  min="1"
                                  max="180"
                                  value={prepLimit}
                                  onChange={async (e) => {
                                    const val = parseInt(e.target.value, 10) || 15;
                                    if (!kot.orderId) return;
                                    try {
                                      const response = await fetch(`/api/pos-orders/${kot.orderId}`, {
                                        method: 'PUT',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ preparationTime: val })
                                      });
                                      const result = await response.json();
                                      if (result.success) {
                                        showToast(`Prep limit set to ${val}m`, 'success');
                                        fetchKots(true);
                                      }
                                    } catch (e) {
                                      console.error('Failed to update prep limit', e);
                                    }
                                  }}
                                  className="w-10 h-5 bg-slate-900 border border-slate-700 rounded text-center text-[9px] font-bold text-white outline-none focus:border-pos-primary"
                                />
                                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">mins</span>
                              </div>
                            )}
                          </div>
                          {/* Wait time badge */}
                          <div className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[10px] sm:text-xs font-black shrink-0 ${
                            isLate 
                              ? 'text-rose-400 bg-rose-950/60 border-rose-600/40 animate-pulse' 
                              : URGENCY_STYLES[urgency]
                          }`}>
                            {(isLate || urgency === 'high') && <AlertTriangle size={11} />}
                            <Clock size={11} />
                            {waitMin}m / {prepLimit}m
                          </div>
                        </div>

                        {/* Items */}
                        <div className="px-4 py-3 space-y-2 max-h-[260px] overflow-y-auto">
                          {activeItems.map((item) => {
                            const itemDone = item.status === 'READY' || item.status === 'SERVED';
                            const nextItemStatus =
                              item.status === 'NEW' ? 'PREPARING'
                              : item.status === 'PREPARING' ? 'READY'
                              : null;

                            return (
                              <div key={item.id} className={`flex items-start gap-2 group ${itemDone ? 'opacity-50' : ''}`}>
                                {/* Item status dot */}
                                <button
                                  disabled={!nextItemStatus || col.status === 'SERVED'}
                                  onClick={() => nextItemStatus && handleItemStatus(kot.id, item.id, nextItemStatus)}
                                  className={`w-5 h-5 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center transition-all ${
                                    itemDone
                                      ? 'border-emerald-500 bg-emerald-900/50'
                                      : 'border-slate-600 hover:border-orange-400 bg-transparent cursor-pointer'
                                  }`}
                                  title={nextItemStatus ? `Mark ${nextItemStatus}` : undefined}
                                >
                                  {itemDone && <CheckCircle size={11} className="text-emerald-400" />}
                                </button>

                                <div className="flex-1 min-w-0">
                                  <div className="flex items-baseline gap-2">
                                    <span className="text-base font-black text-white tabular-nums shrink-0">
                                      {item.quantity}×
                                    </span>
                                    <span className={`text-sm font-bold text-gray-200 leading-snug ${itemDone ? 'line-through text-slate-500' : ''}`}>
                                      {item.product?.name || item.itemName}
                                    </span>
                                  </div>
                                  {item.notes && (
                                    <p className="text-[10px] text-orange-400 font-bold italic mt-0.5 leading-tight">
                                      ⚠ {item.notes}
                                    </p>
                                  )}
                                </div>

                                {/* Item status tag */}
                                <div className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${ITEM_STATUS_DOT[item.status] || 'bg-slate-500'}`} />
                              </div>
                            );
                          })}
                        </div>

                        {/* Captain + Action Footer */}
                        <div className="px-4 pt-2 pb-3 border-t border-slate-700/50 space-y-2">
                          {/* Captain info */}
                          {(kot.createdBy || (kot as any).order?.createdBy) && (
                            <div className="flex items-center gap-1.5 text-[9px] font-bold text-slate-600 uppercase tracking-widest">
                              <User size={9} />
                              {kot.createdBy || (kot as any).order?.createdBy}
                            </div>
                          )}

                          {/* Item progress bar */}
                          {activeItems.length > 0 && (
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1 bg-slate-700 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                                  style={{ width: `${(readyItems.length / activeItems.length) * 100}%` }}
                                />
                              </div>
                              <span className="text-[8px] font-black text-slate-500">
                                {readyItems.length}/{activeItems.length}
                              </span>
                            </div>
                          )}

                          {/* Action button */}
                          {col.next && (
                            <button
                              disabled={isUpdating}
                              onClick={() => handleStatusUpdate(kot.id, col.next!)}
                              className={`w-full py-3 rounded-xl flex items-center justify-center gap-2 font-black uppercase tracking-widest text-[11px] text-white transition-all active:scale-95 shadow-lg disabled:opacity-40 ${col.btnCls}`}
                            >
                              {col.status === 'NEW' && <Play size={14} fill="currentColor" />}
                              {col.status === 'PREPARING' && <CheckCircle size={14} />}
                              {col.status === 'READY' && <Send size={14} />}
                              {col.nextLabel}
                              <ArrowRight size={12} className="opacity-60" />
                            </button>
                          )}

                          {/* View link */}
                          <Link
                            href={propertyCode ? `${p}/kots/${kot.id}` : `/hotel/pos/kots`}
                            className="block text-center text-[8px] font-black uppercase tracking-[0.2em] text-slate-700 hover:text-slate-500 transition-colors"
                          >
                            View Details
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── ALL CLEAR ─────────────────────────────────────────────── */}
      {!loading && kots.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center space-y-4">
            <div className="w-24 h-24 rounded-[2rem] bg-slate-800/60 border-2 border-slate-700 flex items-center justify-center mx-auto">
              <Layers size={44} className="text-slate-700" />
            </div>
            <h2 className="text-xl font-black text-slate-600 uppercase tracking-widest">
              Kitchen Clear
            </h2>
            <p className="text-[10px] font-bold text-slate-700 uppercase tracking-widest">
              No active orders
            </p>
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes blink-late-glow {
          0%, 100% {
            border-color: rgba(225, 29, 72, 0.4);
            box-shadow: 0 0 10px rgba(225, 29, 72, 0.2);
            opacity: 0.9;
          }
          50% {
            border-color: rgba(244, 63, 94, 1);
            box-shadow: 0 0 25px rgba(244, 63, 94, 0.8), inset 0 0 10px rgba(244, 63, 94, 0.3);
            opacity: 1;
          }
        }
        .animate-blink-late {
          animation: blink-late-glow 1.2s infinite ease-in-out;
        }
      `}</style>
    </div>
  );
}
